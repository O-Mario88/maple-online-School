package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// What the design digest's week holds besides the records other pages already seed: the learner's register for the
// school days so far, the voice note their teacher left the family, and photos of their classes. The sample
// (publicPages.parentDigest) names the teacher, their words, the recording and its length, and each photo's caption
// and class.

type digestWeekSeed struct {
	Voice struct {
		Teacher    string `json:"teacher"`
		Seconds    int    `json:"seconds"`
		Transcript string `json:"transcript"`
		Recording  string `json:"recording"`
	} `json:"voice"`
	Highlights []struct {
		Caption string   `json:"caption"`
		Subject string   `json:"subject"`
		Photo   assetRef `json:"photo"`
	} `json:"highlights"`
}

const (
	digestVoiceType = "audio/mp4"
	msPerSecond     = 1000
)

func digestWeekSample(pages pagesExport) (digestWeekSeed, error) {
	var public struct {
		ParentDigest *digestWeekSeed `json:"parentDigest"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return digestWeekSeed{}, fmt.Errorf("the sample's public pages: %w", err)
	}
	d := public.ParentDigest
	if d == nil || d.Voice.Teacher == "" || d.Voice.Recording == "" || d.Voice.Seconds <= 0 {
		return digestWeekSeed{}, errors.New("the sample digest has no voice note with a teacher, a recording and its length (publicPages.parentDigest.voice)")
	}
	return *d, nil
}

// schoolDaysSoFar are the week's school days from Monday up to today (all five once the week is over).
func schoolDaysSoFar(monday, now time.Time) []string {
	today := now.In(schoolZone).Format("2006-01-02")
	days := make([]string, 0, schoolDays)
	for i := range schoolDays {
		d := monday.AddDate(0, 0, i).Format("2006-01-02")
		if d > today {
			break
		}
		days = append(days, d)
	}
	return days
}

// seedDigestWeek stores the design learner's week for the digest from the sample.
func seedDigestWeek(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) error {
	w, err := digestWeekSample(pages)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		return storeDigestWeek(ctx, tx, mediaBlobs(), appRoot, w, learnerEmail, now)
	})
}

// storeDigestWeek stores the learner's register, the teacher's voice note and the class photos for the week.
func storeDigestWeek(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot string, w digestWeekSeed, learnerEmail string, now time.Time) error {
	var learner int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learner); err != nil {
		return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
	}
	monday := mondayOf(now)
	if err := storeDigestRegister(ctx, tx, learner, schoolDaysSoFar(monday, now)); err != nil {
		return err
	}
	if err := storeDigestVoice(ctx, tx, blobs, appRoot, w, learner, monday); err != nil {
		return err
	}
	return storeDigestPhotos(ctx, tx, blobs, appRoot, w, learner, monday)
}

// storeDigestRegister marks the learner present on each school day so far that has no mark, as their school's
// register last recorded them (its school, term and teacher).
func storeDigestRegister(ctx context.Context, tx pgx.Tx, learner int64, days []string) error {
	if _, err := tx.Exec(ctx, `
		INSERT INTO attendance_dailyregister (record_date, status, notes, created_at, institution_id, recorded_by_id, student_id, term_id)
		SELECT d::date, 'present', '', now(), r.institution_id, r.recorded_by_id, r.student_id, r.term_id
		FROM unnest($2::text[]) AS d,
		     (SELECT institution_id, recorded_by_id, student_id, term_id FROM attendance_dailyregister
		      WHERE student_id = $1 ORDER BY record_date DESC, id DESC LIMIT 1) r
		ON CONFLICT (student_id, record_date) DO NOTHING`, learner, days); err != nil {
		return fmt.Errorf("the digest week's register: %w", err)
	}
	var marked int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM attendance_dailyregister WHERE student_id = $1 AND record_date = ANY($2::date[])`,
		learner, days).Scan(&marked); err != nil {
		return err
	}
	if marked != len(days) {
		return fmt.Errorf("the design learner has no register mark to follow (%d of %d school days marked)", marked, len(days))
	}
	return nil
}

// storeDigestVoice stores the sample recording as the teacher's upload and their voice note for the week.
func storeDigestVoice(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot string, w digestWeekSeed, learner int64, monday time.Time) error {
	var teacher int64
	err := tx.QueryRow(ctx, `SELECT c.teacher_id FROM classes_class c
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active'
		JOIN accounts_user t ON t.id = c.teacher_id
		WHERE t.full_name = $2 ORDER BY c.id LIMIT 1`, learner, w.Voice.Teacher).Scan(&teacher)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%s teaches none of the design learner's classes", w.Voice.Teacher)
	}
	if err != nil {
		return err
	}
	upload, err := storeUpload(ctx, tx, blobs, appRoot, teacher, w.Voice.Recording, digestVoiceType)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO digest_voice_notes (teacher_id, learner_id, week_start, media_id, duration_ms, transcript)
		VALUES ($1, $2, $3, $4::uuid, $5, $6)
		ON CONFLICT (teacher_id, learner_id, week_start) DO UPDATE
		SET media_id = EXCLUDED.media_id, duration_ms = EXCLUDED.duration_ms, transcript = EXCLUDED.transcript`,
		teacher, learner, monday, upload, w.Voice.Seconds*msPerSecond, w.Voice.Transcript)
	if err != nil {
		return fmt.Errorf("the digest voice note: %w", err)
	}
	return nil
}

// storeDigestPhotos stores each sample photo as posted on the Monday by the teacher of the learner's class in its
// subject, the last first so the first is the newest. Photos stored for the week before are replaced.
func storeDigestPhotos(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot string, w digestWeekSeed, learner int64, monday time.Time) error {
	if _, err := tx.Exec(ctx, `DELETE FROM class_photos p USING classes_classenrollment e
		WHERE e.enrolled_class_id = p.class_id AND e.student_id = $1 AND p.taken_on >= $2`, learner, monday); err != nil {
		return fmt.Errorf("clear the week's class photos: %w", err)
	}
	for i := len(w.Highlights) - 1; i >= 0; i-- {
		h := w.Highlights[i]
		var class, teacher int64
		err := tx.QueryRow(ctx, `SELECT c.id, c.teacher_id FROM classes_class c
			JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active'
			WHERE c.title = $2 ORDER BY c.id LIMIT 1`, learner, h.Subject).Scan(&class, &teacher)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("the design learner has no %s class for the photo %q", h.Subject, h.Caption)
		}
		if err != nil {
			return err
		}
		upload, err := storeUpload(ctx, tx, blobs, appRoot, teacher, h.Photo.Path, "")
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO class_photos (class_id, teacher_id, media_id, caption, taken_on) VALUES ($1, $2, $3::uuid, $4, $5)`,
			class, teacher, upload, h.Caption, monday); err != nil {
			return fmt.Errorf("the class photo %q: %w", h.Caption, err)
		}
	}
	return nil
}

// storeUpload keeps a sample file as the owner's upload and returns its media id; an empty contentType is sniffed.
// The same file stored again is the upload already stored under its key.
func storeUpload(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot string, owner int64, path, contentType string) (string, error) {
	data, err := readAsset(appRoot, path)
	if err != nil {
		return "", err
	}
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}
	return storeBytes(ctx, tx, blobs, owner, data, contentType)
}

// readAsset reads a sample file bundled with the app.
func readAsset(appRoot, path string) ([]byte, error) {
	file, err := assetFile(appRoot, path)
	if err != nil {
		return nil, err
	}
	return os.ReadFile(file) // #nosec G304 -- a sample file inside the app folder (assetFile)
}

// storeBytes keeps a sample file's bytes as the owner's upload and returns its media id, the same one each time.
func storeBytes(ctx context.Context, tx pgx.Tx, blobs media.Blobs, owner int64, data []byte, contentType string) (string, error) {
	sum := sha256.Sum256(data)
	key := "design-" + hex.EncodeToString(sum[:16])
	if err := blobs.Put(ctx, key, data); err != nil {
		return "", err
	}
	var id string
	err := tx.QueryRow(ctx, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (storage_key) DO UPDATE SET storage_key = EXCLUDED.storage_key
		RETURNING id::text`, owner, contentType, len(data), hex.EncodeToString(sum[:]), key).Scan(&id)
	return id, err
}
