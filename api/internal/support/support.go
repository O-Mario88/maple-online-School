// Package support is a teacher acting on what a learner's marked work shows, so that it reaches the learner: study
// Maple holds on their gap, set in their plan, or the teacher's own words. The class heatmap, a class's learners and a
// support case all act through it (acceptance audit of 25 December 2026, A12).
package support

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

const (
	daysToDo           = 7
	minutesPerQuestion = 3
	leastMinutes       = 10
	usualVideoMinutes  = 15
	secondsPerMinute   = 60
	mostMinutes        = 600
)

// Pack is what a teacher sends from the gaps in one of their classes.
type Pack struct {
	Teacher identity.User
	Class   int64
	// Topic is the topic to send on; 0 is each learner's own gap.
	Topic int64
	// Video and Questions are what to send where Maple has it. Required is whether the learner has to do it.
	Video, Questions, Required bool
	// Note is the teacher's own words to the learner.
	Note string
}

// Offer is what Maple holds on a learner's gap and hasn't been set them yet. An empty title is nothing of that kind.
type Offer struct {
	Topic        string
	TopicID      int64
	Subject      string
	Video        string
	VideoMinutes int
	Exercise     string
	Questions    int
	video        string
	exercise     int64
	learnerName  string
	HasGap       bool
}

// Sent is one learner's pack: what was set, or why nothing was.
type Sent struct {
	Learner int64
	Topic   string
	Titles  []string
	Reason  string
}

// Summary says what was set, for the teacher's record.
func (s Sent) Summary() string {
	return "Set " + strings.Join(s.Titles, " and ") + " on " + s.Topic + "."
}

// gapsFirst finds each learner's gaps in the class's subject, the weakest first as the class heatmap has it, and on
// each the first video and exercise the learner hasn't been set or got fully right. $1 class, $2 teacher, $3 learners,
// $4 topic or 0, $5 and $6 whether videos and exercises count.
const gapsFirst = `
WITH taught AS (
    SELECT c.id, c.institution_id, c.class_level_id, i.subject_id, s.name AS subject
    FROM classes_class c
    JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
    JOIN curriculum_subject s ON s.id = i.subject_id
    WHERE c.id = $1 AND c.teacher_id = $2
), weak AS (
    SELECT u.id AS learner, u.full_name, t.id AS topic, t.name, t."order" AS place, taught.subject, taught.institution_id,
           CASE WHEN m.score_so_far IS NULL OR COALESCE(m.weighted_mastery_score, 0) > 0 THEN
                CASE WHEN m.status NOT IN ('not_yet_assessed', 'not_started') THEN m.weighted_mastery_score END END AS percent,
           EXISTS (SELECT 1 FROM learner_learning_gaps g WHERE g.learner_id = u.id AND g.resolved_at IS NULL
                     AND g.skill_code = 'skill-subject-' || t.subject_id || '-t' || t.id
                     AND g.category NOT IN ('insufficient_assessment_evidence', 'practical_competency_gap')) AS named,
           EXISTS (SELECT 1 FROM curriculum_topiccompetency o JOIN LATERAL (
                       SELECT e.level FROM competency_evidence_work e
                       WHERE e.learner_id = u.id AND e.competency_id = o.id AND e.superseded_at IS NULL
                       ORDER BY e.recorded_at DESC, e.id DESC LIMIT 1) last ON last.level <> 'demonstrating'
                   WHERE o.topic_id = t.id) AS missed
    FROM taught
    JOIN classes_classenrollment n ON n.enrolled_class_id = taught.id AND n.status = 'active' AND n.student_id = ANY($3)
    JOIN accounts_user u ON u.id = n.student_id
    JOIN curriculum_topic t ON t.subject_id = taught.subject_id AND t.class_level_id = taught.class_level_id
    LEFT JOIN learner_skill_mastery m ON m.learner_id = u.id AND m.skill_code = 'skill-subject-' || t.subject_id || '-t' || t.id
    WHERE $4::bigint IN (0, t.id)
)
SELECT DISTINCT ON (w.learner) w.learner, w.full_name, w.topic, w.name, w.subject,
       COALESCE(v.id, ''), COALESCE(v.title, ''), COALESCE(v.seconds, 0), COALESCE(x.id, 0), COALESCE(x.title, ''), COALESCE(x.questions, 0)
FROM weak w
LEFT JOIN LATERAL (
    SELECT i.id::text AS id, i.title::text AS title, COALESCE(i.duration_seconds, 0)::int AS seconds
    FROM resources_contentitem i
    WHERE $5 AND i.topic_id = w.topic AND i.content_type = 'video' AND i.publication_status = 'published' AND i.archived_at IS NULL
      AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id = w.institution_id) OR i.uploaded_by_id = $2)
      AND NOT EXISTS (SELECT 1 FROM library_files f WHERE f.item_id = i.id AND f.content_type <> 'application/pdf')
      AND NOT EXISTS (SELECT 1 FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
                      WHERE rr.learner_id = w.learner AND r.content_item_id = i.id AND r.status = 'active' AND rr.state <> 'removed')
    ORDER BY i.duration_seconds NULLS LAST, i.title, i.id LIMIT 1) v ON true
LEFT JOIN LATERAL (
    SELECT e.id, e.title, (SELECT count(*) FROM exercise_questions q WHERE q.exercise_id = e.id)::int AS questions
    FROM exercises e
    WHERE $6 AND e.topic_id = w.topic AND e.status = 'published' AND (e.origin = 'maple' OR e.institution_id = w.institution_id)
      AND NOT EXISTS (SELECT 1 FROM exercise_attempts a WHERE a.exercise_id = e.id AND a.learner_id = w.learner AND a.checked AND a.score = a.max_score)
      AND NOT EXISTS (SELECT 1 FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
                      WHERE rr.learner_id = w.learner AND r.resource_ref = 'exercise:' || e.id AND r.status = 'active' AND rr.state <> 'removed')
    ORDER BY array_position(ARRAY['foundation', 'standard', 'advanced'], e.difficulty), e.id LIMIT 1) x ON true
WHERE $4::bigint <> 0 OR w.named OR w.missed OR w.percent < $7
ORDER BY w.learner, (v.id IS NULL AND x.id IS NULL), w.percent NULLS LAST, w.place, w.topic`

// Offers is what a pack would give each of the learners. A learner with no gap, or outside the class, isn't in it.
func Offers(ctx context.Context, db dbgen.DBTX, p Pack, learners []int64) (map[int64]Offer, error) {
	rows, err := db.Query(ctx, gapsFirst, p.Class, p.Teacher.ID, learners, p.Topic, p.Video, p.Questions, bands.CarryOnFrom)
	if err != nil {
		return nil, fmt.Errorf("what there is for the learners' gaps: %w", err)
	}
	defer rows.Close()
	out := map[int64]Offer{}
	for rows.Next() {
		var learner int64
		var seconds int
		o := Offer{HasGap: true}
		if err := rows.Scan(&learner, &o.learnerName, &o.TopicID, &o.Topic, &o.Subject, &o.video, &o.Video, &seconds, &o.exercise, &o.Exercise, &o.Questions); err != nil {
			return nil, fmt.Errorf("what there is for the learners' gaps: %w", err)
		}
		if o.video != "" {
			o.VideoMinutes = (seconds + secondsPerMinute - 1) / secondsPerMinute
		}
		out[learner] = o
	}
	return out, rows.Err()
}

// SetPack puts a pack in each learner's plan, in the caller's transaction, and answers for every learner. The learner is
// told of each piece once, and what is already set for them isn't set again.
func SetPack(ctx context.Context, tx pgx.Tx, p Pack, learners []int64) ([]Sent, error) {
	offers, err := Offers(ctx, tx, p, learners)
	if err != nil {
		return nil, err
	}
	out := make([]Sent, 0, len(learners))
	for _, learner := range learners {
		o, ok := offers[learner]
		if !ok {
			out = append(out, Sent{Learner: learner, Reason: "No gap has shown in their marked work yet."})
			continue
		}
		s := Sent{Learner: learner, Topic: o.Topic}
		for _, in := range o.studies(p, learner) {
			if _, err := studyrecs.SetWithin(ctx, tx, p.Teacher.ID, p.Teacher.FullName, key(in, learner), in); err != nil {
				var refusal studyrecs.Refusal
				if !errors.As(err, &refusal) {
					return nil, err
				}
				s.Reason = string(refusal)
				continue
			}
			s.Titles = append(s.Titles, o.titleOf(in))
		}
		if len(s.Titles) == 0 && s.Reason == "" {
			s.Reason = "Maple has nothing more to set on " + o.Topic + ". Give them an assignment on it instead."
		}
		out = append(out, s)
	}
	return out, nil
}

// key names one setting of a piece of study. What stops a second is that it is already set, not the key.
func key(in studyrecs.Input, learner int64) string {
	return fmt.Sprintf("support-%d-%s%s-%d", learner, in.Resource.Ref, in.Resource.ContentItem, time.Now().UnixNano())
}

// studies is the offer as study for the learner's plan, due in a week.
func (o Offer) studies(p Pack, learner int64) []studyrecs.Input {
	first, _, _ := strings.Cut(o.learnerName, " ")
	base := studyrecs.Input{Learners: []int64{learner}, Subject: o.Subject, Skill: o.Topic, Goal: "Close the gap in " + o.Topic, Purpose: "support",
		Required: p.Required, DueOn: time.Now().In(schoolday.Zone).AddDate(0, 0, daysToDo).Format(time.DateOnly), TeacherNote: p.Note}
	var out []studyrecs.Input
	if o.video != "" {
		in := base
		in.Resource, in.Criterion = studyrecs.Resource{Kind: "video", ContentItem: o.video}, "Watched to the end, with the main steps written down."
		in.EffortMinutes = min(max(o.VideoMinutes, 1), mostMinutes)
		if o.VideoMinutes == 0 {
			in.EffortMinutes = usualVideoMinutes
		}
		in.ParentPrompt = "Ask " + first + " to tell you what the video showed, in their own words."
		out = append(out, in)
	}
	if o.exercise != 0 {
		in := base
		in.Resource, in.Criterion = studyrecs.Resource{Kind: "exercise", Ref: fmt.Sprintf("exercise:%d", o.exercise)}, "Every question answered correctly."
		in.EffortMinutes = min(max(o.Questions*minutesPerQuestion, leastMinutes), mostMinutes)
		in.ParentPrompt = "Ask " + first + " to show you one question and how they worked it out."
		out = append(out, in)
	}
	return out
}

func (o Offer) titleOf(in studyrecs.Input) string {
	if in.Resource.Kind == "video" {
		return "the video \u201c" + o.Video + "\u201d"
	}
	if o.Questions == 1 {
		return "\u201c" + o.Exercise + "\u201d (1 question)"
	}
	return fmt.Sprintf("\u201c%s\u201d (%d questions)", o.Exercise, o.Questions)
}

// CatchUp gives a learner work on their gap in the class, with the teacher's words. Where Maple holds nothing to set,
// the words themselves reach the learner as a message, which their parents can read. It says what was done.
func CatchUp(ctx context.Context, tx pgx.Tx, p Pack, learner int64) (string, error) {
	sent, err := SetPack(ctx, tx, p, []int64{learner})
	if err != nil {
		return "", err
	}
	if len(sent[0].Titles) > 0 {
		return sent[0].Summary(), nil
	}
	if p.Note == "" {
		return "", Refusal("Write what they should do: Maple has no work of its own to set for them here.")
	}
	if err := messages.WriteLearner(ctx, tx, p.Teacher, learner, "Catch-up work", p.Note); err != nil {
		var held messages.HeldBack
		if errors.As(err, &held) {
			return "", Refusal(held.Reason)
		}
		return "", err
	}
	return "Sent to them as a message.", nil
}

// Refusal is why nothing could be done, in words for the teacher.
type Refusal string

func (r Refusal) Error() string { return string(r) }
