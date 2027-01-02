package videolessons

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	recordingsPageSize = 20
	maxRecordingDays   = 3660
	maxRecordingSearch = 100
	// campKey starts the key of a bootcamp's recording.
	campKey = "camp-"
)

// Recordings is GET …/video-lessons/recordings/: one page of the learner's recorded live lessons, newest first.
type Recordings struct {
	Recordings []Recording `json:"recordings"`
	Total      int64       `json:"total"`
	Page       int         `json:"page"`
	PageSize   int         `json:"page_size"`
	// The subjects of all of them, whatever was asked for.
	Subjects []string `json:"subjects"`
	// Hero is the page's picture; nil when Maple keeps none.
	Hero *string `json:"hero"`
}

// Recording is a live class the learner may watch again. One kept on a lesson opens on that lesson's page, which keeps
// their place; one that is only a link has URL; one taken down has neither.
type Recording struct {
	Key       string    `json:"key"`
	Title     string    `json:"title"`
	Subject   string    `json:"subject"`
	Teacher   string    `json:"teacher"`
	HeldAt    time.Time `json:"held_at"`
	Seconds   int64     `json:"seconds"`
	Watched   int64     `json:"watched"`
	Done      bool      `json:"done"`
	Available bool      `json:"available"`
	// Locked is whether the learner needs a plan to open URL, which is then nil. A lesson's page answers for itself, and
	// a bootcamp is paid for by itself.
	Locked bool    `json:"locked"`
	Lesson *int64  `json:"lesson"`
	URL    *string `json:"url"`
}

// recordingsAsked is what the address asks for.
type recordingsAsked struct {
	page    int
	days    int
	subject string
	words   string
}

// learnerRecordings is every live class learner $1 may watch again, and those whose recording is gone: of their classes,
// once over and not cancelled, and of their bootcamps. A class never recorded isn't one of them; a recording is known to
// have been there when Teams delivered it or the learner has a place in it.
const learnerRecordings = `
	SELECT 'class-' || s.id AS key, l.title::text AS title,
	       COALESCE(NULLIF(isub.custom_name, ''), cs.name, c.title)::text AS subject, teacher.full_name::text AS teacher,
	       s.scheduled_start AS held_at, COALESCE(r.seconds, s.duration_minutes * 60)::bigint AS seconds,
	       COALESCE(wp.seconds, 0)::bigint AS watched, COALESCE(wp.completed, false) AS done,
	       CASE WHEN r.seconds IS NOT NULL THEN l.id END AS lesson,
	       CASE WHEN r.seconds IS NULL THEN NULLIF(s.replay_url, '') END::text AS url
	FROM classes_classenrollment e
	JOIN classes_class c ON c.id = e.enrolled_class_id
	JOIN lessons_lesson l ON l.parent_class_id = c.id AND l.access_mode <> 'draft'
	JOIN live_sessions_livesession s ON s.lesson_id = l.id AND s.status <> 'cancelled' AND s.scheduled_start IS NOT NULL
	JOIN accounts_user teacher ON teacher.id = c.teacher_id
	LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
	LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
	LEFT JOIN LATERAL (SELECT NULLIF(sum(rec.duration), 0) AS seconds FROM lessons_lessonrecording rec WHERE rec.lesson_id = l.id) r ON true
	LEFT JOIN lesson_watch_progress wp ON wp.lesson_id = l.id AND wp.user_id = $1
	WHERE e.student_id = $1 AND e.status = 'active'
	  AND (s.status = 'completed' OR s.ended_at IS NOT NULL OR s.scheduled_start + make_interval(mins => s.duration_minutes) < now())
	  AND (r.seconds IS NOT NULL OR NULLIF(s.replay_url, '') IS NOT NULL OR wp.seconds > 0
	       OR (s.artifact_sync_status = 'completed' AND s.recording_synced_at IS NOT NULL))
	UNION ALL
	SELECT '` + campKey + `' || s.id, b.title || ': ' || s.title, b.subject, host.full_name::text, s.starts_at, (s.minutes * 60)::bigint,
	       0::bigint, false, NULL::bigint, s.replay_url
	FROM bootcamp_enrolments e
	JOIN bootcamps b ON b.id = e.bootcamp_id
	JOIN bootcamp_sessions s ON s.bootcamp_id = b.id
	JOIN accounts_user host ON host.id = b.host_id
	WHERE e.learner_id = $1 AND NULLIF(s.replay_url, '') IS NOT NULL AND s.starts_at + make_interval(mins => s.minutes) < now()`

// listRecordings is GET …/video-lessons/recordings/.
func (h *Handler) listRecordings(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Recorded live lessons are for learners.")
		return
	}
	asked, problem := recordingsFrom(r)
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	out, err := h.recordings(r.Context(), user.ID, asked)
	if err != nil {
		serverError(w, "recorded live lessons", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func recordingsFrom(r *http.Request) (recordingsAsked, string) {
	q := r.URL.Query()
	asked := recordingsAsked{page: 1, subject: q.Get("subject"), words: strings.TrimSpace(q.Get("q"))}
	if len([]rune(asked.words)) > maxRecordingSearch {
		return asked, fmt.Sprintf("Search with %d characters or fewer.", maxRecordingSearch)
	}
	if v := q.Get("page"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 1_000_000 {
			return asked, "The page must be a number from 1."
		}
		asked.page = n
	}
	if v := q.Get("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > maxRecordingDays {
			return asked, fmt.Sprintf("The days must be a number from 1 to %d.", maxRecordingDays)
		}
		asked.days = n
	}
	return asked, ""
}

func (h *Handler) recordings(ctx context.Context, learner int64, asked recordingsAsked) (Recordings, error) {
	out := Recordings{Recordings: []Recording{}, Page: asked.page, PageSize: recordingsPageSize, Subjects: []string{}}
	covered, err := h.gate.Covered(ctx, learner)
	if err != nil {
		return out, err
	}
	if out.Hero, err = heroPicture(ctx, dbgen.New(h.pool)); err != nil {
		return out, err
	}
	if err := h.pool.QueryRow(ctx, `SELECT COALESCE(array_agg(DISTINCT subject ORDER BY subject), '{}') FROM (`+learnerRecordings+`) x`, learner).Scan(&out.Subjects); err != nil {
		return out, fmt.Errorf("read the recordings' subjects: %w", err)
	}
	const matching = `FROM (` + learnerRecordings + `) x
		WHERE ($2 = '' OR subject = $2) AND ($3 = 0 OR held_at >= now() - make_interval(days => $3))
		  AND ($4 = '' OR strpos(lower(title || ' ' || subject || ' ' || teacher), lower($4)) > 0)`
	args := []any{learner, asked.subject, asked.days, asked.words}
	if err := h.pool.QueryRow(ctx, `SELECT count(*) `+matching, args...).Scan(&out.Total); err != nil {
		return out, fmt.Errorf("count the recordings: %w", err)
	}
	rows, err := h.pool.Query(ctx, `SELECT key, title, subject, teacher, held_at, seconds, watched, done, lesson, url `+matching+`
		ORDER BY held_at DESC, key LIMIT $5 OFFSET $6`, append(args, recordingsPageSize, (asked.page-1)*recordingsPageSize)...)
	if err != nil {
		return out, fmt.Errorf("read the recordings: %w", err)
	}
	found, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Recording, error) {
		var x Recording
		err := row.Scan(&x.Key, &x.Title, &x.Subject, &x.Teacher, &x.HeldAt, &x.Seconds, &x.Watched, &x.Done, &x.Lesson, &x.URL)
		x.Available = x.Lesson != nil || x.URL != nil
		if !covered && x.URL != nil && !strings.HasPrefix(x.Key, campKey) {
			x.Locked, x.URL = true, nil
		}
		x.Watched = watchedOf(Lesson{Done: x.Done, Watched: x.Watched, Seconds: x.Seconds})
		return x, err
	})
	if err != nil {
		return out, fmt.Errorf("read the recordings: %w", err)
	}
	out.Recordings = found
	return out, nil
}
