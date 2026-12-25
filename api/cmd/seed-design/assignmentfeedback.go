package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// sampleFeedback is the sample of a learner's marked assignment (mobile/src/mock/assignment-feedback.ts).
type sampleFeedback struct {
	Ref      string  `json:"ref"`
	Title    string  `json:"title"`
	Subject  string  `json:"subject"`
	Score    float64 `json:"score"`
	MaxScore float64 `json:"max_score"`
	Summary  string  `json:"summary"`
	Comment  string  `json:"comment"`
	Criteria []struct {
		Key   string  `json:"key"`
		Score float64 `json:"score"`
		Max   float64 `json:"max"`
		Note  string  `json:"note"`
	} `json:"criteria"`
	Skills  json.RawMessage `json:"skills"`
	Teacher struct {
		Name  string    `json:"name"`
		Photo workAsset `json:"photo"`
	} `json:"teacher"`
	Voice struct {
		Recording workAsset `json:"recording"`
		Seconds   int       `json:"seconds"`
	} `json:"voice"`
	Video struct {
		Recording  workAsset       `json:"recording"`
		Frame      workAsset       `json:"frame"`
		Seconds    int             `json:"seconds"`
		Title      string          `json:"title"`
		Text       string          `json:"text"`
		Chapters   json.RawMessage `json:"chapters"`
		Transcript json.RawMessage `json:"transcript"`
	} `json:"video"`
	Pages []struct {
		Image workAsset `json:"image"`
		Note  string    `json:"note"`
	} `json:"pages"`
	NextSteps string `json:"next_steps"`
	Practice  struct {
		Topic     string          `json:"topic"`
		Questions json.RawMessage `json:"questions"`
	} `json:"practice"`
}

// seedFeedbackTeacher adds the sample's marking teacher before the pages' figures count Maple's people.
func seedFeedbackTeacher(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) error {
	f, err := feedbackFromExport(pages.Pages["learner"])
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		_, err := upsertPerson(ctx, tx, f.Teacher.Name, "teacher")
		return err
	})
}

func feedbackFromExport(raw json.RawMessage) (sampleFeedback, error) {
	var export struct {
		Feedback sampleFeedback `json:"assignmentFeedback"`
	}
	if err := json.Unmarshal(raw, &export); err != nil {
		return sampleFeedback{}, fmt.Errorf("read the sample feedback: %w", err)
	}
	f := export.Feedback
	if f.Title == "" || f.Teacher.Name == "" || len(f.Criteria) == 0 || len(f.Pages) == 0 {
		return sampleFeedback{}, errors.New("the export has no sample feedback")
	}
	score, total := 0.0, 0.0
	for _, c := range f.Criteria {
		score, total = score+c.Score, total+c.Max
	}
	if math.Abs(score-f.Score) > 0 || math.Abs(total-f.MaxScore) > 0 {
		return sampleFeedback{}, fmt.Errorf("the sample's criteria add up to %g of %g, not %g of %g", score, total, f.Score, f.MaxScore)
	}
	return f, nil
}

// seedAssignmentFeedback keeps what the sample's teacher sent with the mark (stored by seedLearnerWork) with that mark:
// the marks under each criterion, their notes, the pages they wrote on, their voice note, video and practice.
func seedAssignmentFeedback(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string) error {
	f, err := feedbackFromExport(pages.Pages["learner"])
	if err != nil {
		return err
	}
	blobs := mediaBlobs()
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var grade, teacher, learner int64
		var score float64
		if err := tx.QueryRow(ctx, `SELECT g.id, a.created_by_id, s.student_id, g.score::float8 FROM grading_graderecord g
			JOIN assessments_submission s ON s.id = g.submission_id
			JOIN assessments_assessment a ON a.id = s.assessment_id
			JOIN accounts_user t ON t.id = a.created_by_id
			JOIN accounts_user l ON l.id = s.student_id
			WHERE lower(l.email) = lower($1) AND a.title = $2 AND t.full_name = $3`, learnerEmail, f.Title, f.Teacher.Name).Scan(&grade, &teacher, &learner, &score); err != nil {
			return fmt.Errorf("%s's mark on %q: %w", f.Teacher.Name, f.Title, err)
		}
		if math.Abs(score-f.Score) > 0 {
			return fmt.Errorf("the sample assignments mark %q %g but its feedback says %g", f.Title, score, f.Score)
		}
		// The learner's own copy keeps the reference the sample's pages link to.
		if _, err := tx.Exec(ctx, `INSERT INTO learner_assignment_briefs (learner_user_id, ref_key, title, subject_name, status, assessment_id)
			SELECT $1, $2, a.title, $4, 'graded', a.id FROM assessments_assessment a JOIN assessments_submission s ON s.assessment_id = a.id
			JOIN grading_graderecord g ON g.submission_id = s.id WHERE g.id = $3
			ON CONFLICT (learner_user_id, ref_key) DO UPDATE SET title = EXCLUDED.title, subject_name = EXCLUDED.subject_name, status = 'graded', assessment_id = EXCLUDED.assessment_id`,
			learner, f.Ref, grade, f.Subject); err != nil {
			return fmt.Errorf("the learner's copy: %w", err)
		}
		return f.store(ctx, tx, blobs, appRoot, teacher, grade)
	})
}

func (f sampleFeedback) store(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot string, teacher, grade int64) error {
	scores, notes := map[string]float64{}, map[string]string{}
	for _, c := range f.Criteria {
		scores[c.Key], notes[c.Key] = c.Score, c.Note
	}
	if _, err := tx.Exec(ctx, `UPDATE grading_graderecord SET teacher_feedback = $2, rubric_scores = $3 WHERE id = $1`, grade, f.Comment, scores); err != nil {
		return fmt.Errorf("the marks under each criterion: %w", err)
	}
	upload := func(a workAsset, kind string) (string, error) {
		id, err := storeUpload(ctx, tx, blobs, appRoot, teacher, a.Path, kind)
		if err != nil {
			return "", fmt.Errorf("store %s: %w", a.Path, err)
		}
		return id, nil
	}
	photo, err := upload(f.Teacher.Photo, "")
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO profile_photos (user_id, media_id) VALUES ($1, $2::uuid)
		ON CONFLICT (user_id) DO UPDATE SET media_id = EXCLUDED.media_id, updated_at = now()`, teacher, photo); err != nil {
		return fmt.Errorf("the teacher's photo: %w", err)
	}
	voice, err := upload(f.Voice.Recording, "audio/mp4")
	if err != nil {
		return err
	}
	video, err := upload(f.Video.Recording, "video/mp4")
	if err != nil {
		return err
	}
	frame, err := upload(f.Video.Frame, "")
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO grade_feedback (grade_id, summary, criterion_notes, skills, next_steps, voice_media, voice_seconds,
		video_media, video_frame, video_seconds, video_title, video_text, video_chapters, video_transcript, practice_topic, practice)
		VALUES ($1, $2, $3, $4, $5, $6::uuid, $7, $8::uuid, $9::uuid, $10, $11, $12, $13, $14, $15, $16)`,
		grade, f.Summary, notes, f.Skills, f.NextSteps, voice, f.Voice.Seconds, video, frame, f.Video.Seconds, f.Video.Title, f.Video.Text,
		f.Video.Chapters, f.Video.Transcript, f.Practice.Topic, f.Practice.Questions); err != nil {
		return fmt.Errorf("the feedback: %w", err)
	}
	for i, p := range f.Pages {
		page, err := upload(p.Image, "")
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO grade_feedback_pages (grade_id, position, media_id, note) VALUES ($1, $2, $3::uuid, $4)`, grade, i+1, page, p.Note); err != nil {
			return fmt.Errorf("page %d: %w", i+1, err)
		}
	}
	return nil
}
