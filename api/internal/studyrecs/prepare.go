package studyrecs

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// prepared is a recommendation checked against the records: what it opens and what checks it, and which of the chosen
// learners can receive it.
type prepared struct {
	title, check string
	ok, excluded []recipient
}

// prepare checks a recommendation the same way whether it is being previewed or set.
func prepare(ctx context.Context, db dbgen.DBTX, teacher int64, in Input) (prepared, error) {
	var p prepared
	var err error
	if p.title, err = resolveTitle(ctx, db, teacher, in.Resource); err != nil {
		return p, err
	}
	if in.CompetencyID != nil {
		var known bool
		if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM curriculum_topiccompetency WHERE id = $1)`, *in.CompetencyID).Scan(&known); err != nil {
			return p, fmt.Errorf("outcome: %w", err)
		}
		if !known {
			return p, inputError("Choose a learning outcome from the curriculum.")
		}
	}
	if p.check, err = checkWork(ctx, db, teacher, in); err != nil {
		return p, err
	}
	allowed, excluded, err := eligibility(ctx, db, teacher, in)
	if err != nil {
		return p, err
	}
	reasons, err := unsuited(ctx, db, in, allowed)
	if err != nil {
		return p, err
	}
	p.excluded = excluded
	for _, r := range allowed {
		if r.Reason = reasons[r.Learner]; r.Reason != "" {
			p.excluded = append(p.excluded, r)
			continue
		}
		p.ok = append(p.ok, r)
	}
	return p, nil
}

// unsuited is why each of the learners can't be given this study, for those who can't. It also fills in the level and
// the work the study answers.
func unsuited(ctx context.Context, db dbgen.DBTX, in Input, to []recipient) (map[int64]string, error) {
	out := map[int64]string{}
	if len(to) == 0 {
		return out, nil
	}
	ids := make([]int64, len(to))
	for i, r := range to {
		ids[i] = r.Learner
	}
	// The latest reason written stands, so the checks run from the least to the most telling.
	if in.CompetencyID != nil {
		if err := answering(ctx, db, in, ids, to, out); err != nil {
			return nil, err
		}
	}
	if in.Purpose == purposeDiagnostic {
		if err := seen(ctx, db, in.Resource, ids, out); err != nil {
			return nil, err
		}
	}
	places, err := opens(ctx, db, in.Resource, ids, in.above())
	if err != nil {
		return nil, err
	}
	for learner, o := range places {
		if o.link == "" {
			out[learner] = o.reason
		}
	}
	if in.Check == "" {
		return out, nil
	}
	checks, err := opens(ctx, db, resource{Ref: in.Check}, ids, in.above())
	if err != nil {
		return nil, err
	}
	for learner, o := range checks {
		if o.link == "" && out[learner] == "" {
			out[learner] = noCheck
		}
	}
	return out, nil
}

// answering reads each learner's standing on the outcome, and refuses study that doesn't fit it.
func answering(ctx context.Context, db dbgen.DBTX, in Input, ids []int64, to []recipient, out map[int64]string) error {
	rows, err := db.Query(ctx, `
		SELECT u.id, COALESCE(b.id, 0), COALESCE(b.level, ''), COALESCE(b.title, ''), learner_level_suits(u.id, t.class_level_id, $4),
		       EXISTS (SELECT 1 FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
		               WHERE rr.learner_id = u.id AND r.competency_id = c.id AND rr.result_id IS NOT NULL
		                 AND COALESCE(r.content_item_id::text, '') = $5 AND r.resource_ref = $6)
		FROM accounts_user u
		JOIN curriculum_topiccompetency c ON c.id = $1
		JOIN curriculum_topic t ON t.id = c.topic_id
		LEFT JOIN LATERAL (
		    SELECT e.id, e.level, e.title FROM competency_evidence_work e
		    WHERE e.learner_id = u.id AND e.competency_id = c.id AND e.superseded_at IS NULL AND (e.source_kind <> 'project' OR e.work = $3)
		    ORDER BY e.work = $3 DESC NULLS LAST, e.worked_at DESC, e.id DESC LIMIT 1) b ON true
		WHERE u.id = ANY($2)`, *in.CompetencyID, ids, in.Answers, in.above(), in.Resource.ContentItem, in.Resource.Ref)
	if err != nil {
		return fmt.Errorf("what the study answers: %w", err)
	}
	defer rows.Close()
	at := make(map[int64]int, len(to))
	for i, r := range to {
		at[r.Learner] = i
	}
	tried := []int64{}
	for rows.Next() {
		var learner, evidence int64
		var level, title string
		var suits, before bool
		if err := rows.Scan(&learner, &evidence, &level, &title, &suits, &before); err != nil {
			return fmt.Errorf("what the study answers: %w", err)
		}
		r := &to[at[learner]]
		r.Before, r.Answers = level, title
		if evidence != 0 {
			r.evidence = &evidence
		}
		if before {
			tried = append(tried, learner)
		}
		switch {
		case in.Purpose == "support" && level == demonstrating:
			out[learner] = alreadySecure
		case !suits:
			out[learner] = outcomeAbove
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("what the study answers: %w", err)
	}
	rows.Close()
	for _, learner := range tried {
		r, err := roundsFailed(ctx, db, learner, *in.CompetencyID)
		if err != nil {
			return err
		}
		if r.failed >= failedRounds && out[learner] == "" {
			out[learner] = alreadyTried
		}
	}
	return nil
}

// takeBack removes a withdrawn library item from each learner's assigned reading, unless another study of this
// teacher's or another teacher still sets it. A reading the teacher assigned on its own carries its own note, and stays.
func takeBack(ctx context.Context, tx pgx.Tx, id int64) error {
	var teacher int64
	var item *string
	var note string
	err := tx.QueryRow(ctx, `SELECT author_id, content_item_id::text, 'Study for ' || skill FROM study_recommendations WHERE id = $1`, id).Scan(&teacher, &item, &note)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("withdrawn study: %w", err)
	}
	if err != nil || item == nil {
		return nil
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM study_assignment_attributions x USING resources_contentassignment a, study_recommendation_recipients rr
		WHERE a.id = x.assignment_id AND a.content_item_id = $2::uuid AND x.teacher_id = $3 AND x.note = $4
		  AND rr.recommendation_id = $1 AND rr.learner_id = a.student_id
		  AND NOT EXISTS (SELECT 1 FROM study_recommendation_recipients o JOIN study_recommendations r ON r.id = o.recommendation_id
		                  WHERE o.learner_id = a.student_id AND r.id <> $1 AND r.author_id = $3 AND r.content_item_id = $2::uuid
		                    AND r.status = 'active' AND o.state <> 'removed')`, id, *item, teacher, note); err != nil {
		return fmt.Errorf("take back the reading: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE resources_contentassignment a SET is_active = false, updated_at = now()
		FROM study_recommendation_recipients rr
		WHERE rr.recommendation_id = $1 AND a.student_id = rr.learner_id AND a.content_item_id = $2::uuid AND a.assigned_by_type = 'teacher'
		  AND a.is_active AND NOT EXISTS (SELECT 1 FROM study_assignment_attributions x WHERE x.assignment_id = a.id)`, id, *item); err != nil {
		return fmt.Errorf("take back the reading: %w", err)
	}
	return nil
}
