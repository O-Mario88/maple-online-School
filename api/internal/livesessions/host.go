package livesessions

import (
	"context"
	"fmt"
	"net/http"
	"path"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// HostLearner is one learner of the session's class, as the host console shows them. Avatar is a link to
// their own profile photo, else to the picture their account or their teacher's list holds; null when there is none. VideoOff is a parent or guardian's choice on /consent that the learner
// joins with video off by default: classes run on Teams, so the teacher is told rather than a camera switched.
type HostLearner struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	Avatar   *string `json:"avatar"`
	Joined   bool    `json:"joined"`
	VideoOff bool    `json:"video_off"`
}

// HostMaterial is one of the lesson's files the host can present.
type HostMaterial struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
	URL   string `json:"url"`
}

// HostConsole is what the teacher's host console draws for one session.
type HostConsole struct {
	Session Session `json:"session"`
	// Class is the class's title, such as O-Level Mathematics: the console's heading.
	Class     string         `json:"class"`
	Level     string         `json:"level"`
	Learners  []HostLearner  `json:"learners"`
	Materials []HostMaterial `json:"materials"`
}

// hostConsole serves the host console of a session to the teacher who runs it (or the school's leaders).
func (h *Handler) hostConsole(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	s, ok := h.runSession(w, r, v, pathID(r))
	if !ok {
		return
	}
	console, err := h.store.HostConsole(r.Context(), s)
	if err != nil {
		serverError(w, "host console", err)
		return
	}
	if console.Learners, err = h.withPhotos(r.Context(), console.Learners); err != nil {
		serverError(w, "host console", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, console)
}

// withPhotos puts the photo a learner uploaded ahead of any other picture of them.
func (h *Handler) withPhotos(ctx context.Context, learners []HostLearner) ([]HostLearner, error) {
	if h.photos == nil || len(learners) == 0 {
		return learners, nil
	}
	ids := make([]int64, len(learners))
	for i, l := range learners {
		ids[i] = l.ID
	}
	links, err := h.photos.Links(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("learners' photos: %w", err)
	}
	out := make([]HostLearner, len(learners))
	for i, l := range learners {
		if link, ok := links[l.ID]; ok {
			l.Avatar = &link
		}
		out[i] = l
	}
	return out, nil
}

// HostConsole loads the class's title and level, the class's active learners (by name, with whether they have joined the
// lesson) and the lesson's files.
func (s *PostgresStore) HostConsole(ctx context.Context, sess Session) (HostConsole, error) {
	out := HostConsole{Session: sess, Learners: []HostLearner{}, Materials: []HostMaterial{}}
	if err := s.pool.QueryRow(ctx, `SELECT c.title, COALESCE(cl.name, '') FROM classes_class c
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, sess.class).Scan(&out.Class, &out.Level); err != nil {
		return out, fmt.Errorf("class and level: %w", err)
	}
	learners, err := s.hostLearners(ctx, sess)
	if err != nil {
		return out, err
	}
	out.Learners = learners
	materials, err := s.hostMaterials(ctx, sess.Lesson)
	if err != nil {
		return out, err
	}
	out.Materials = materials
	return out, nil
}

func (s *PostgresStore) hostLearners(ctx context.Context, sess Session) ([]HostLearner, error) {
	rows, err := s.pool.Query(ctx, `SELECT u.id, u.full_name,
		  COALESCE(NULLIF(u.photo_key, ''), (SELECT cs.avatar_key FROM teacher_cohort_students cs WHERE cs.student_id = u.id AND cs.avatar_key <> '' LIMIT 1)),
		  EXISTS (SELECT 1 FROM live_class_register r WHERE r.session_id = $3 AND r.student_id = u.id AND r.joined_at IS NOT NULL)
		    OR EXISTS (SELECT 1 FROM lessons_lessonattendance a WHERE a.lesson_id = $2 AND a.student_id = u.id AND a.status IN ('present', 'late')),
		  COALESCE((SELECT gp.video_off FROM guardian_permissions gp WHERE gp.learner_id = u.id), false)
		FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
		WHERE e.enrolled_class_id = $1 AND e.status = 'active'
		ORDER BY u.full_name, u.id`, sess.class, sess.Lesson, sess.ID)
	if err != nil {
		return nil, fmt.Errorf("learners: %w", err)
	}
	defer rows.Close()
	out := []HostLearner{}
	for rows.Next() {
		var l HostLearner
		var avatar *string
		if err := rows.Scan(&l.ID, &l.Name, &avatar, &l.Joined, &l.VideoOff); err != nil {
			return nil, fmt.Errorf("scan learner: %w", err)
		}
		if avatar != nil {
			link := avatarLink(*avatar)
			l.Avatar = &link
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (s *PostgresStore) hostMaterials(ctx context.Context, lesson int64) ([]HostMaterial, error) {
	rows, err := s.pool.Query(ctx, `SELECT id::text, title, mime_type, COALESCE(NULLIF(file, ''), external_url, '')
		FROM resources_contentitem WHERE lesson_id = $1 AND archived_at IS NULL ORDER BY created_at, title`, lesson)
	if err != nil {
		return nil, fmt.Errorf("materials: %w", err)
	}
	defer rows.Close()
	out := []HostMaterial{}
	for rows.Next() {
		var m HostMaterial
		var mime string
		if err := rows.Scan(&m.ID, &m.Title, &mime, &m.URL); err != nil {
			return nil, fmt.Errorf("scan material: %w", err)
		}
		m.Kind = materialKind(mime, m.URL)
		out = append(out, m)
	}
	return out, rows.Err()
}

// materialKind sorts a file into the console's three looks: pdf, video or other.
func materialKind(mime, url string) string {
	ext := strings.ToLower(path.Ext(url))
	switch {
	case mime == "application/pdf" || ext == ".pdf":
		return "pdf"
	case strings.HasPrefix(mime, "video/") || ext == ".mp4" || ext == ".mov" || ext == ".webm":
		return "video"
	default:
		return "other"
	}
}

// avatarLink is where the site serves a stored picture (site_assets) by its key; no key, no link.
func avatarLink(key string) string {
	if key == "" {
		return ""
	}
	return "/api/v1/site/assets/" + strings.TrimPrefix(key, "/")
}
