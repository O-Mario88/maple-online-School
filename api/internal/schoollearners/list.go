package schoollearners

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolacademics"
)

const (
	pageSize     = 25
	statusLeft   = "left"
	classNone    = "none"
	statusActive = "active"
)

// Page is the learners the search and filters find, with the school's counts and the classes one can be put in.
// Counts are of every learner at the school now, whatever is searched.
type Page struct {
	Counts   Counts    `json:"counts"`
	Streams  []Stream  `json:"streams"`
	Learners []Learner `json:"learners"`
	Count    int64     `json:"count"`
	Page     int       `json:"page"`
	PageSize int       `json:"page_size"`
}

// Counts are the learners at the school, those in no class and those with no sign-in badge.
type Counts struct {
	Learners int `json:"learners"`
	NoClass  int `json:"no_class"`
	NoBadge  int `json:"no_badge"`
}

// Stream is a class a learner can be put in, with the subject classes made for it.
type Stream struct {
	ID             int64          `json:"id"`
	Name           string         `json:"name"`
	ClassLevel     string         `json:"-"`
	Teacher        string         `json:"teacher"`
	Capacity       *int           `json:"capacity"`
	Enrolled       int            `json:"enrolled"`
	SubjectClasses []SubjectClass `json:"subject_classes"`

	levelID int64
}

// SubjectClass is one subject's class of a stream. Core says every learner of the class takes it.
type SubjectClass struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Teacher string `json:"teacher"`
	Core    bool   `json:"core"`
}

// Learner is a row of the list. Class is empty while they are in none. SubjectClasses are the ones they are in.
type Learner struct {
	ID             int64    `json:"id"`
	Name           string   `json:"name"`
	Admission      string   `json:"admission"`
	ClassID        *int64   `json:"class_id"`
	Class          string   `json:"class"`
	SubjectClasses []int64  `json:"subject_classes"`
	Parents        []Parent `json:"parents"`
	Badge          bool     `json:"badge"`
	Active         bool     `json:"active"`
	// Departure is their last day where the school has recorded one: still to come, or for one who has left, past.
	Departure *Departure `json:"departure"`
}

// Parent is a parent linked to the learner, with the link the school can end.
type Parent struct {
	LinkID       int64     `json:"link_id"`
	Name         string    `json:"name"`
	Relationship string    `json:"relationship"`
	LinkedAt     time.Time `json:"linked_at"`
}

// theirClass is the class of learner m at the school: the stream they are in, or where the school has no streams the
// class of no one subject.
const theirClass = ` LEFT JOIN LATERAL (
	SELECT c.id, c.title FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
	 WHERE e.student_id = m.user_id AND e.status = 'active' AND c.institution_id = m.institution_id
	   AND (c.is_stream OR c.institution_subject_id IS NULL)
	 ORDER BY c.is_stream DESC, c.id LIMIT 1) cl ON true
 LEFT JOIN LATERAL (
	SELECT true AS ready FROM learner_badges b WHERE b.learner_id = m.user_id AND b.institution_id = m.institution_id AND b.revoked_at IS NULL LIMIT 1) bg ON true`

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	out, err := h.read(r.Context(), school, r)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) read(ctx context.Context, school int64, r *http.Request) (Page, error) {
	q := r.URL.Query()
	page, err := strconv.Atoi(q.Get("page"))
	if err != nil || page < 1 {
		page = 1
	}
	out := Page{Page: page, PageSize: pageSize, Learners: []Learner{}}
	if err := h.pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE cl.id IS NULL), count(*) FILTER (WHERE bg.ready IS NULL)
		FROM institutions_institutionmembership m`+theirClass+`
		WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = 'active'`, school).
		Scan(&out.Counts.Learners, &out.Counts.NoClass, &out.Counts.NoBadge); err != nil {
		return out, fmt.Errorf("count learners: %w", err)
	}
	if out.Streams, err = Streams(ctx, h.pool, school); err != nil {
		return out, err
	}
	statuses := []string{statusActive}
	if q.Get("status") == statusLeft {
		statuses = []string{"inactive", "suspended"}
	}
	class, _ := strconv.ParseInt(q.Get("class"), 10, 64)
	rows, err := h.pool.Query(ctx, `
		SELECT m.user_id, u.full_name, COALESCE(p.student_id_number, ''), cl.id, COALESCE(cl.title, ''), m.status = 'active', bg.ready IS NOT NULL,
		       ARRAY(SELECT c.id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		              WHERE e.student_id = m.user_id AND e.status = 'active' AND c.institution_id = m.institution_id
		                AND NOT c.is_stream AND c.institution_subject_id IS NOT NULL ORDER BY c.id)::bigint[],
		       COALESCE((SELECT json_agg(json_build_object('link_id', l.id, 'name', pu.full_name, 'relationship', l.relationship_type, 'linked_at', l.linked_at) ORDER BY l.linked_at, l.id)
		                   FROM parent_portal_parentstudentlink l
		                   JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		                   JOIN accounts_user pu ON pu.id = pp.user_id
		                  WHERE l.student_profile_id = p.id AND l.consent_status = 'approved'), '[]')::text,
		       (SELECT json_build_object('kind', d.kind, 'new_school', d.new_school, 'last_day', d.last_day, 'class', d.class_name, 'ended', d.ended_at IS NOT NULL)
		          FROM learner_departures d WHERE d.school_id = m.institution_id AND d.learner_id = m.user_id AND d.cancelled_at IS NULL
		           AND (d.ended_at IS NULL OR m.status <> 'active'))::text,
		       count(*) OVER ()
		  FROM institutions_institutionmembership m
		  JOIN accounts_user u ON u.id = m.user_id
		  LEFT JOIN accounts_studentprofile p ON p.user_id = m.user_id`+theirClass+`
		 WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = ANY($2::text[])
		   AND ($3 = '' OR position(lower($3) IN lower(u.full_name)) > 0 OR position(lower($3) IN lower(COALESCE(p.student_id_number, ''))) > 0)
		   AND ($4::bigint = 0 OR cl.id = $4::bigint) AND (NOT $5::boolean OR cl.id IS NULL)
		 ORDER BY u.full_name, m.user_id LIMIT $6 OFFSET $7`,
		school, statuses, strings.TrimSpace(q.Get("q")), class, q.Get("class") == classNone, pageSize, (page-1)*pageSize)
	if err != nil {
		return out, fmt.Errorf("learners: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var l Learner
		var parents string
		var departure *string
		if err := rows.Scan(&l.ID, &l.Name, &l.Admission, &l.ClassID, &l.Class, &l.Active, &l.Badge, &l.SubjectClasses, &parents, &departure, &out.Count); err != nil {
			return out, fmt.Errorf("learner: %w", err)
		}
		if err := json.Unmarshal([]byte(parents), &l.Parents); err != nil {
			return out, fmt.Errorf("learner's parents: %w", err)
		}
		if departure != nil {
			if err := json.Unmarshal([]byte(*departure), &l.Departure); err != nil {
				return out, fmt.Errorf("learner's last day: %w", err)
			}
		}
		out.Learners = append(out.Learners, l)
	}
	return out, rows.Err()
}

// Streams are the classes a learner can be put in, each with its subject classes.
func Streams(ctx context.Context, db dbgen.DBTX, school int64) ([]Stream, error) {
	all, err := schoolacademics.Streams(ctx, db, school)
	if err != nil {
		return nil, err
	}
	taught, err := schoolacademics.SubjectClasses(ctx, db, school)
	if err != nil {
		return nil, err
	}
	out := []Stream{}
	for _, s := range all {
		if !s.IsActive {
			continue
		}
		one := Stream{ID: s.ID, Name: s.Name, ClassLevel: s.ClassLevel, Teacher: s.Teacher, Capacity: s.Capacity, Enrolled: s.Enrolled, SubjectClasses: []SubjectClass{}, levelID: s.ClassLevelID}
		for _, c := range taught {
			if c.StreamID != nil && *c.StreamID == s.ID {
				one.SubjectClasses = append(one.SubjectClasses, SubjectClass{ID: c.ID, Name: c.Name, Teacher: c.Teacher, Core: c.Core})
			}
		}
		out = append(out, one)
	}
	return out, nil
}
