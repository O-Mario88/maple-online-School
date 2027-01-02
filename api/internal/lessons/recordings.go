package lessons

import (
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/lessoncompletion"
	"github.com/O-Mario88/maple-online-School/api/internal/recordingfile"
)

const (
	// maxSaved is how many saved recordings the list holds, the newest first: a few years of a teacher's classes.
	maxSaved = 300
	// sendingAtMost is how long a film may take to arrive, over a slow connection.
	sendingAtMost = 3 * time.Hour
)

// SavedRecording is a film kept on Maple that a teacher can put with another of their classes.
type SavedRecording struct {
	ID      int64     `json:"id"`
	Title   string    `json:"title"`
	Class   string    `json:"class"`
	Subject string    `json:"subject"`
	HeldAt  time.Time `json:"held_at"`
	Seconds int32     `json:"seconds"`
}

// savedRecordings lists the films a lesson can take: those of the same teacher's classes in the same school.
func (h *Handler) savedRecordings(w http.ResponseWriter, r *http.Request) {
	l, _, ok := h.lessonAsked(w, r)
	if !ok {
		return
	}
	saved, err := h.store.SavedRecordings(r.Context(), l)
	if err != nil {
		serverError(w, "list saved recordings", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"recordings": saved, "uploads": h.recordings != ""})
}

// useRecording puts a saved recording with a lesson.
func (h *Handler) useRecording(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in struct {
		Lesson    int64 `json:"lesson"`
		Recording int64 `json:"recording"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Recording <= 0 {
		badRequest(w, "Choose one of your saved recordings.")
		return
	}
	l, ok := h.managedLesson(w, r, v, in.Lesson)
	if !ok {
		return
	}
	rec, err := h.store.UseSaved(r.Context(), l, v.UserID, in.Recording)
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "use a saved recording", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}

// uploadRecording keeps a film the teacher sends and puts it with the lesson.
func (h *Handler) uploadRecording(w http.ResponseWriter, r *http.Request) {
	l, v, ok := h.lessonAsked(w, r)
	if !ok {
		return
	}
	if h.recordings == "" {
		httpx.WriteError(w, http.StatusServiceUnavailable, "uploads_closed", "Maple can't take a video now. Try again later.")
		return
	}
	// A film takes longer to arrive than the server gives an ordinary request, and is not given up half way.
	ctx := context.WithoutCancel(r.Context())
	c, until := http.NewResponseController(w), time.Now().Add(sendingAtMost)
	_, _ = c.SetReadDeadline(until), c.SetWriteDeadline(until)

	src, err := filePart(r)
	if err != nil {
		badRequest(w, "Choose a video to upload.")
		return
	}
	film, err := recordingfile.Keep(h.recordings, src, recordingfile.MaxUpload)
	if refused(w, err) {
		return
	}
	rec, err := h.store.AddFilm(ctx, l, v.UserID, film)
	if err != nil {
		recordingfile.Remove(h.recordings, film.Name)
		serverError(w, "keep an uploaded recording", err)
		return
	}
	if rec.URL != recordingfile.Path+film.Name { // the same film was kept before
		recordingfile.Remove(h.recordings, film.Name)
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}

// refused answers a film Maple does not keep, and says whether it did.
func refused(w http.ResponseWriter, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, recordingfile.ErrTooLarge):
		httpx.WriteError(w, http.StatusRequestEntityTooLarge, "too_large", "This video is larger than 4 GB. Save it at a lower quality, such as 720p, and try again.")
	case errors.Is(err, recordingfile.ErrCodec):
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "codec", "Many phones and computers can't play this kind of video. On an iPhone, choose Settings, Camera, Formats, Most Compatible before filming. Or save the video as MP4 (H.264).")
	case errors.Is(err, recordingfile.ErrNotFilm), errors.Is(err, recordingfile.ErrNoLength):
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "not_a_film", "Maple can't read this video. Choose an MP4 or MOV file that plays on your own device.")
	default:
		serverError(w, "receive a recording", err)
	}
	return true
}

// filePart is the file in a form, read as it arrives and never held whole.
func filePart(r *http.Request) (*multipart.Part, error) {
	form, err := r.MultipartReader()
	if err != nil {
		return nil, fmt.Errorf("read the form: %w", err)
	}
	for {
		part, err := form.NextPart()
		if errors.Is(err, io.EOF) {
			return nil, ErrNotFound
		}
		if err != nil {
			return nil, fmt.Errorf("read the form: %w", err)
		}
		if part.FormName() == "file" {
			return part, nil
		}
	}
}

// lessonAsked is the lesson in the address, for somebody who plans it.
func (h *Handler) lessonAsked(w http.ResponseWriter, r *http.Request) (Lesson, Viewer, bool) {
	v, ok := h.viewer(w, r)
	if !ok {
		return Lesson{}, Viewer{}, false
	}
	id := queryID(r.URL.Query().Get("lesson"))
	if id == nil {
		badRequest(w, "Choose a lesson (?lesson=).")
		return Lesson{}, Viewer{}, false
	}
	l, ok := h.managedLesson(w, r, v, *id)
	return l, v, ok
}

// ofTheTeacher are the films kept on Maple from the classes of one teacher ($1) in one school ($2). A class's film shows
// its learners, so another school, and another teacher, never finds it in a list.
const ofTheTeacher = ` FROM lessons_lessonrecording r
	JOIN lessons_lesson l ON l.id = r.lesson_id
	JOIN classes_class c ON c.id = l.parent_class_id
	WHERE c.teacher_id = $1 AND c.institution_id = $2 AND starts_with(r.url, '` + recordingfile.Path + `')`

func (s *PostgresStore) SavedRecordings(ctx context.Context, l Lesson) ([]SavedRecording, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT f.id, f.title, f.class, COALESCE(sub.name, ''), f.held, f.duration FROM (
			SELECT DISTINCT ON (r.url) r.id, l.title, c.title AS class, c.institution_subject_id AS subject,
			       COALESCE((SELECT min(ls.scheduled_start) FROM live_sessions_livesession ls WHERE ls.lesson_id = l.id), l.scheduled_at) AS held, r.duration`+
		ofTheTeacher+` AND NOT EXISTS (SELECT 1 FROM lessons_lessonrecording own WHERE own.lesson_id = $3 AND own.url = r.url)
			 ORDER BY r.url, r.created_at, r.id) f
		LEFT JOIN institutions_institutionsubject i ON i.id = f.subject
		LEFT JOIN curriculum_subject sub ON sub.id = i.subject_id
		ORDER BY f.held DESC, f.id DESC LIMIT $4`, l.teacher, l.school, l.ID, maxSaved)
	if err != nil {
		return nil, fmt.Errorf("list saved recordings: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[SavedRecording])
	if err != nil {
		return nil, fmt.Errorf("read saved recordings: %w", err)
	}
	return out, nil
}

// UseSaved puts a saved recording with another lesson. It is the film of another class, so it does not say that this
// class was held, and its length is not counted for that.
func (s *PostgresStore) UseSaved(ctx context.Context, l Lesson, user, recording int64) (Recording, error) {
	return scanRecording(s.pool.QueryRow(ctx, `
		INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, poster_key, board, sha256, uploaded_by_id, measured)
		SELECT r.url, r.duration, now(), $3, r.poster_key, r.board, r.sha256, $4, false`+ofTheTeacher+` AND r.id = $5 AND r.lesson_id <> $3
		RETURNING id, url, duration, created_at, lesson_id`, l.teacher, l.school, l.ID, user, recording))
}

// AddFilm puts a film that has just arrived with its lesson, which it may complete. One the teacher sent before is put
// with the lesson from where it is kept.
func (s *PostgresStore) AddFilm(ctx context.Context, l Lesson, user int64, film recordingfile.Film) (Recording, error) {
	var rec Recording
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// One at a time for a teacher, so that the same film sent twice at once is still kept once.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM accounts_user WHERE id = $1 FOR UPDATE`, l.teacher); err != nil {
			return fmt.Errorf("wait for the teacher's other films: %w", err)
		}
		var err error
		rec, err = scanRecording(tx.QueryRow(ctx, `SELECT r.id, r.url, r.duration, r.created_at, r.lesson_id`+ofTheTeacher+`
			AND r.sha256 = $3 ORDER BY r.lesson_id = $4 DESC, r.id LIMIT 1`, l.teacher, l.school, film.SHA256, l.ID))
		kept := err == nil
		if err != nil && !errors.Is(err, ErrNotFound) {
			return err
		}
		if kept && rec.Lesson == l.ID {
			return nil
		}
		url := recordingfile.Path + film.Name
		if kept {
			url = rec.URL
		}
		rec, err = scanRecording(tx.QueryRow(ctx, `
			INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, sha256, uploaded_by_id, measured)
			VALUES ($1, $2, now(), $3, $4, $5, $6) RETURNING id, url, duration, created_at, lesson_id`,
			url, film.Seconds, l.ID, film.SHA256, user, !kept))
		if err != nil || kept {
			return err
		}
		return lessoncompletion.Refresh(ctx, tx, l.ID)
	})
	return rec, err
}

func scanRecording(row pgx.Row) (Recording, error) {
	var r Recording
	err := row.Scan(&r.ID, &r.URL, &r.Duration, &r.CreatedAt, &r.Lesson)
	if errors.Is(err, pgx.ErrNoRows) {
		return Recording{}, ErrNotFound
	}
	if err != nil {
		return Recording{}, fmt.Errorf("recording: %w", err)
	}
	return r, nil
}
