package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The learner's side of a published course: the course page and its lessons, in the shapes the learner's own course
// and lesson pages already draw, and what the learner has done in them. The course's teacher reads the same pages as a
// preview, whatever the course's status, and nothing is kept for them.
const (
	learnerPath       = "/api/v1/learner/teacher-courses/"
	learnerCoursePath = learnerPath + "{id}/"
	learnerLessonPath = learnerPath + "lessons/{id}/"

	learnerRole = "student"
	watched80   = 80
	// watchedAll allows for a player that stops just short of a video's end.
	watchedAll = 98
)

var (
	errNotOpen    = refusal{http.StatusNotFound, "not_found", "We couldn't find that subject."}
	errNotInvited = refusal{http.StatusForbidden, "invite_only", "This subject is only for learners its teacher invites."}
	errPreview    = refusal{http.StatusForbidden, "preview", "This is a preview, so nothing is kept."}
)

type learnerCourse struct {
	ID           int64           `json:"id"`
	Title        string          `json:"title"`
	Subject      string          `json:"subject"`
	Level        string          `json:"level"`
	Description  string          `json:"description"`
	EndsOn       *string         `json:"ends_on"`
	ClassAverage *int            `json:"class_average"`
	Cohort       learnerCohort   `json:"cohort"`
	Badges       []struct{}      `json:"badges"`
	Photos       learnerPhotos   `json:"photos"`
	Modules      []learnerModule `json:"modules"`
}

type learnerCohort struct {
	Learners int      `json:"learners"`
	Squad    *string  `json:"squad"`
	Joined   bool     `json:"joined"`
	Members  int      `json:"members"`
	Faces    []string `json:"faces"`
}

type learnerPhotos struct {
	Hero      *string  `json:"hero"`
	HeroPhone *string  `json:"hero_phone"`
	Lessons   []string `json:"lessons"`
}

type learnerModule struct {
	id          int64
	Topic       *int64            `json:"topic"`
	Name        string            `json:"name"`
	Icon        *struct{}         `json:"icon"`
	Description string            `json:"description"`
	Skills      []string          `json:"skills"`
	Outcomes    []string          `json:"outcomes"`
	Resources   []learnerResource `json:"resources"`
	Lessons     []learnerRow      `json:"lessons"`
}

type learnerResource struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Kind        string `json:"kind"`
	ContentType string `json:"content_type"`
	Size        int64  `json:"size_bytes"`
	URL         string `json:"url"`
}

type learnerRow struct {
	ID        int64   `json:"id"`
	Title     string  `json:"title"`
	Kind      string  `json:"kind"`
	Questions *int    `json:"questions"`
	Domain    *string `json:"domain"`
	Seconds   int     `json:"seconds"`
	Watched   int     `json:"watched"`
	Done      bool    `json:"done"`
	Started   bool    `json:"started"`
}

// viewer is who opens the course: a learner it is open to, or its own teacher previewing it.
type viewer struct {
	id      int64
	preview bool
}

// asked is the course a request names, as admit weighs it.
type asked struct {
	course, teacher, price int64
	enrol                  string
	// live is a course learners may take: published, and so while a later change to its words is checked.
	live bool
	// curriculum is the code of the one its listing is for; neutral is for any.
	curriculum string
	neutral    bool
}

func findAsked(ctx context.Context, tx pgx.Tx, what string, id int64) (asked, error) {
	course := `$1`
	if what == "lesson" {
		course = `(SELECT m.course_id FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id WHERE l.id = $1)`
	}
	var a asked
	err := tx.QueryRow(ctx, `SELECT c.id, c.teacher_id, c.price_ugx, (c.status = 'published' OR c.status = 'review' AND c.approved IS NOT NULL), c.enrol, COALESCE(t.code, ''), COALESCE(i.curriculum_neutral, false)
		FROM teacher_courses c LEFT JOIN catalogue_items i ON i.id = c.item_id LEFT JOIN curriculum_curriculumtrack t ON t.id = i.curriculum_id
		WHERE c.id = `+course, id).Scan(&a.course, &a.teacher, &a.price, &a.live, &a.enrol, &a.curriculum, &a.neutral)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, errNotOpen
	}
	if err != nil {
		return a, fmt.Errorf("find the course: %w", err)
	}
	return a, nil
}

// admit finds the course (by its own id, or by a lesson's) and says who is looking at it. A course a learner may not
// know about is errNotOpen; one they may see but not take says why.
func admit(ctx context.Context, tx pgx.Tx, what string, id int64) (int64, viewer, error) {
	user := identity.UserFrom(ctx)
	who := viewer{id: user.ID}
	a, err := findAsked(ctx, tx, what, id)
	if err != nil {
		return 0, who, err
	}
	if a.teacher == user.ID {
		who.preview = true
		return a.course, who, nil
	}
	if user.Role != learnerRole || !a.live {
		return 0, who, errNotOpen
	}
	if a.enrol == "invite" {
		return 0, who, errNotInvited
	}
	open, err := openTo(ctx, tx, a, user.ID)
	if err != nil {
		return 0, who, err
	}
	if !open {
		return 0, who, errNotOpen
	}
	if a.price > 0 {
		return 0, who, refusal{http.StatusPaymentRequired, "payment_required",
			fmt.Sprintf("This subject costs UGX %s. Maple can't take payment for a teacher's subject yet.", thousands(a.price))}
	}
	return a.course, who, nil
}

// openTo reports whether the course is for this learner: one in its teacher's classes, or, open to anyone, a learner
// of its curriculum.
func openTo(ctx context.Context, tx pgx.Tx, a asked, learner int64) (bool, error) {
	if a.enrol == "my_classes" {
		var taught bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class k ON k.id = e.enrolled_class_id
			WHERE e.student_id = $1 AND e.status = 'active' AND k.teacher_id = $2)`, learner, a.teacher).Scan(&taught); err != nil {
			return false, fmt.Errorf("the teacher's classes: %w", err)
		}
		return taught, nil
	}
	if a.neutral {
		return true, nil
	}
	c, err := academic.Resolve(ctx, dbgen.New(tx), learner, "")
	if err != nil && !errors.Is(err, academic.ErrChooseCurriculum) {
		return false, fmt.Errorf("the learner's curricula: %w", err)
	}
	return a.curriculum != "" && slices.ContainsFunc(c.Curricula, func(k academic.Curriculum) bool { return k.Code == a.curriculum }), nil
}

func thousands(n int64) string {
	s := fmt.Sprint(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

func (h *Handler) learnerCourse(w http.ResponseWriter, r *http.Request) {
	var out learnerCourse
	err := h.read(r.Context(), func(tx pgx.Tx) error {
		id, who, err := admit(r.Context(), tx, "course", pathID(r))
		if err != nil {
			return err
		}
		out, err = h.coursePage(r.Context(), tx, id, who)
		return err
	})
	if err != nil {
		answer(w, "learner's course", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) coursePage(ctx context.Context, tx pgx.Tx, course int64, who viewer) (learnerCourse, error) {
	out := learnerCourse{ID: course, Cohort: learnerCohort{Faces: []string{}}, Badges: []struct{}{}, Photos: learnerPhotos{Lessons: []string{}}, Modules: []learnerModule{}}
	var cover *int64
	outcomes := []string{}
	if err := tx.QueryRow(ctx, `SELECT CASE WHEN $2 THEN c.title ELSE COALESCE(c.approved->>'title', c.title) END, CASE WHEN $2 THEN c.subject ELSE COALESCE(c.approved->>'subject', c.subject) END,
		COALESCE(cl.name, CASE WHEN $2 THEN c.board ELSE COALESCE(c.approved->>'board', c.board) END),
		CASE WHEN $2 THEN c.description ELSE COALESCE(c.approved->>'description', c.description) END, c.cover_file_id,
		ARRAY(SELECT text FROM teacher_course_objectives o WHERE o.course_id = c.id ORDER BY o.position, o.id)
		FROM teacher_courses c LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, course, who.preview).
		Scan(&out.Title, &out.Subject, &out.Level, &out.Description, &cover, &outcomes); err != nil {
		return out, fmt.Errorf("the course: %w", err)
	}
	if cover != nil {
		link := h.sign(fileJSON{ID: *cover}).URL
		out.Photos.Hero, out.Photos.HeroPhone = &link, &link
	}
	rows, err := tx.Query(ctx, `SELECT id, title FROM teacher_course_modules WHERE course_id = $1 ORDER BY position, id`, course)
	if err != nil {
		return out, fmt.Errorf("the modules: %w", err)
	}
	modules, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (learnerModule, error) {
		m := learnerModule{Skills: []string{}, Outcomes: outcomes, Resources: []learnerResource{}, Lessons: []learnerRow{}}
		return m, row.Scan(&m.id, &m.Name)
	})
	if err != nil {
		return out, fmt.Errorf("the modules: %w", err)
	}
	at := map[int64]int{}
	for i, m := range modules {
		at[m.id] = i
	}
	list, err := lessonFacts(ctx, tx, course, who.id)
	if err != nil {
		return out, err
	}
	for _, f := range list {
		m := &modules[at[f.module]]
		m.Lessons = append(m.Lessons, f.row())
	}
	out.Modules = append(out.Modules, modules...)
	return out, h.addResources(ctx, tx, course, at, out.Modules)
}

func (f lessonFact) row() learnerRow {
	row := learnerRow{ID: f.id, Title: f.title, Kind: "video", Seconds: f.seconds, Watched: min(f.furthest, f.seconds), Done: f.done, Started: f.opened && !f.done}
	if f.kind == "quiz" {
		row.Kind = "practice"
		if f.questions > 0 {
			row.Questions = &f.questions
		}
	}
	if f.done {
		row.Watched = f.seconds
	}
	return row
}

// resourcesOf is what course $1's teacher put there to read, by module: listed files (a lesson's only while its
// downloads are on), the files its lessons show, and links. Videos play in their lessons and the cover is the page's.
const resourcesOf = `SELECT COALESCE(l.module_id, f.module_id, bl.module_id, 0), f.id, f.title, f.content_type, f.size_bytes, '' FROM teacher_course_resources f
	LEFT JOIN teacher_course_lessons l ON l.id = f.lesson_id
	LEFT JOIN LATERAL (SELECT x.module_id FROM teacher_course_blocks b JOIN teacher_course_lessons x ON x.id = b.lesson_id
	  WHERE b.file_id = f.id AND b.kind <> 'video' AND x.in_nav ORDER BY b.id LIMIT 1) bl ON true
	WHERE f.course_id = $1 AND f.id IS DISTINCT FROM (SELECT cover_file_id FROM teacher_courses WHERE id = $1)
	  AND f.content_type NOT LIKE 'video/%' AND (bl.module_id IS NOT NULL OR (f.listed AND COALESCE(l.downloads AND l.in_nav, true)))
	UNION ALL
	SELECT x.module_id, b.id, b.title, '', 0, b.url FROM teacher_course_blocks b JOIN teacher_course_lessons x ON x.id = b.lesson_id
	JOIN teacher_course_modules m ON m.id = x.module_id
	WHERE m.course_id = $1 AND x.in_nav AND b.kind IN ('youtube', 'drive', 'link') AND b.url <> '' ORDER BY 1, 6, 2`

// addResources gives each module what there is to read in it; a file tied to no module is in the first.
func (h *Handler) addResources(ctx context.Context, tx pgx.Tx, course int64, at map[int64]int, modules []learnerModule) error {
	if len(modules) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, resourcesOf, course)
	if err != nil {
		return fmt.Errorf("the resources: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var module, id int64
		res := learnerResource{Kind: "document"}
		if err := rows.Scan(&module, &id, &res.Title, &res.ContentType, &res.Size, &res.URL); err != nil {
			return fmt.Errorf("the resources: %w", err)
		}
		if res.URL == "" {
			res.ID, res.URL = fmt.Sprintf("file-%d", id), h.sign(fileJSON{ID: id}).URL
		} else {
			res.ID = fmt.Sprintf("link-%d", id)
		}
		m := &modules[at[module]]
		m.Resources = append(m.Resources, res)
	}
	return rows.Err()
}
