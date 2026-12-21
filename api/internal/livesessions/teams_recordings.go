package livesessions

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/lessoncompletion"
)

const (
	// teamsRecordingDelay gives Teams time to finish processing a recording after the class.
	teamsRecordingDelay = 15 * time.Minute
	// teamsRecordingWait is how long Maple keeps looking for a class's recording before it stops.
	teamsRecordingWait = 48 * time.Hour
	// maxRecordingBytes caps one stored recording (a few hours of meeting video).
	maxRecordingBytes = 8 << 30
	recordingsPath    = prefix + "recordings/"
)

// recordingFile is a stored recording's name: 128 random bits, so its link can't be guessed.
var recordingFile = regexp.MustCompile(`^[0-9a-f]{32}\.mp4$`)

// WithRecordings keeps Teams classes' recordings in dir and saves them as the lessons' recorded lessons.
func WithRecordings(dir string) Option { return func(h *Handler) { h.recordings = dir } }

// SyncTeamsRecordings saves the recordings of Teams classes that have ended as their lessons' recorded lessons
// (docs/live-classes-teams.md, TM4) and says how many classes it finished. A class whose recording Teams is still
// processing is looked at again next time, for up to two days.
func (h *Handler) SyncTeamsRecordings(ctx context.Context, now time.Time) (int, error) {
	if h.teams == nil || !h.teams.Enabled() || h.recordings == "" {
		return 0, nil
	}
	classes, err := h.store.TeamsRecordingsToSync(ctx, now)
	if err != nil {
		return 0, err
	}
	done := 0
	for _, c := range classes {
		saved, err := h.fetchRecordings(ctx, c)
		if err != nil {
			slog.ErrorContext(ctx, "teams recordings", "session", c.SessionID, "err", err)
			continue
		}
		if len(saved) == 0 && now.Sub(c.Ended) <= teamsRecordingWait {
			continue
		}
		if err := h.store.SaveTeamsRecordings(ctx, c, saved); err != nil {
			removeRecordings(h.recordings, saved)
			return done, err
		}
		done++
	}
	return done, nil
}

// fetchRecordings downloads the class's finished recordings into the recordings folder.
func (h *Handler) fetchRecordings(ctx context.Context, c TeamsClass) ([]SavedRecording, error) {
	recs, err := h.teams.Recordings(ctx, c.MeetingID)
	if err != nil {
		return nil, err
	}
	saved := make([]SavedRecording, 0, len(recs))
	for _, rec := range recs {
		name, err := h.storeRecording(ctx, c.MeetingID, rec.ID)
		if err != nil {
			removeRecordings(h.recordings, saved)
			return nil, err
		}
		saved = append(saved, SavedRecording{File: name, Seconds: int32(rec.Length().Seconds())})
	}
	return saved, nil
}

// storeRecording downloads one recording to a new file and returns its name.
func (h *Handler) storeRecording(ctx context.Context, meetingID, recordingID string) (string, error) {
	if err := os.MkdirAll(h.recordings, 0o750); err != nil {
		return "", fmt.Errorf("recordings folder: %w", err)
	}
	token := make([]byte, 16)
	if _, err := rand.Read(token); err != nil {
		return "", fmt.Errorf("recording name: %w", err)
	}
	name := hex.EncodeToString(token) + ".mp4"
	part, err := os.CreateTemp(h.recordings, "incoming-*")
	if err != nil {
		return "", fmt.Errorf("recording file: %w", err)
	}
	defer os.Remove(part.Name()) // gone once renamed; removes what's left after a failure
	_, err = h.teams.DownloadRecording(ctx, meetingID, recordingID, part, maxRecordingBytes)
	if closeErr := part.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return "", err
	}
	if err := os.Rename(part.Name(), filepath.Join(h.recordings, name)); err != nil {
		return "", fmt.Errorf("keep recording: %w", err)
	}
	return name, nil
}

func removeRecordings(dir string, saved []SavedRecording) {
	for _, s := range saved {
		_ = os.Remove(filepath.Join(dir, s.File))
	}
}

// playRecording serves a stored recording, with ranges so players can seek. The link itself is the key, as with a
// Teams or Zoom recording link: anyone who has it can watch.
func (h *Handler) playRecording(w http.ResponseWriter, r *http.Request) {
	name := chi.URLParam(r, "file")
	if h.recordings == "" || !recordingFile.MatchString(name) {
		notFound(w)
		return
	}
	f, err := os.Open(filepath.Join(h.recordings, name))
	if errors.Is(err, os.ErrNotExist) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "open recording", err)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		serverError(w, "stat recording", err)
		return
	}
	w.Header().Set("Content-Type", "video/mp4")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	http.ServeContent(w, r, name, info.ModTime(), f)
}

// SavedRecording is a recording Maple stored, by file name, and how long it runs.
type SavedRecording struct {
	File    string
	Seconds int32
}

func (s *PostgresStore) TeamsRecordingsToSync(ctx context.Context, now time.Time) ([]TeamsClass, error) {
	rows, err := s.pool.Query(ctx, `SELECT ls.id, ls.lesson_id, l.parent_class_id, ls.provider_event_id,
		  ls.scheduled_start + make_interval(mins => ls.duration_minutes)
		FROM live_sessions_livesession ls JOIN lessons_lesson l ON l.id = ls.lesson_id
		WHERE ls.provider = 'microsoft_teams' AND ls.provider_event_id IS NOT NULL AND ls.recording_synced_at IS NULL
		  AND ls.status <> 'cancelled' AND l.parent_class_id IS NOT NULL
		  AND ls.scheduled_start + make_interval(mins => ls.duration_minutes) < $1
		ORDER BY ls.scheduled_start LIMIT $2`, now.Add(-teamsRecordingDelay), teamsSyncBatch)
	if err != nil {
		return nil, fmt.Errorf("teams recordings to sync: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (TeamsClass, error) {
		var c TeamsClass
		err := r.Scan(&c.SessionID, &c.Lesson, &c.Class, &c.MeetingID, &c.Ended)
		return c, err
	})
}

// SaveTeamsRecordings adds the stored recordings to the lesson's recorded lessons and marks the class done (with none,
// when Maple stopped waiting for one). Recordings that run long enough complete the lesson.
func (s *PostgresStore) SaveTeamsRecordings(ctx context.Context, c TeamsClass, saved []SavedRecording) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		for _, rec := range saved {
			if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, measured)
				VALUES ($1, $2, now(), $3, true)`, recordingsPath+rec.File, rec.Seconds, c.Lesson); err != nil {
				return fmt.Errorf("save recorded lesson: %w", err)
			}
		}
		status := "completed"
		if len(saved) == 0 {
			status = "failed"
		}
		if _, err := tx.Exec(ctx, `UPDATE live_sessions_livesession SET recording_synced_at = now(),
			artifact_sync_status = $2 WHERE id = $1`, c.SessionID, status); err != nil {
			return fmt.Errorf("mark teams recordings synced: %w", err)
		}
		if len(saved) == 0 {
			return nil
		}
		return lessoncompletion.Refresh(ctx, tx, c.Lesson)
	})
}
