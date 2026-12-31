package studyrecs

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
)

// A past paper a teacher sets (audit F-26). Maple marks it, so handing it in is what finishes it. Set to be timed, it is
// sat once against the clock: practice, which opens each solution as it is answered, is closed until it has been sat,
// and its solutions wait for the due date, so nobody who sat it first can pass them on.

const kindPaper = "past_paper"

func paperRef(id int64) string { return refPrefix[kindPaper] + ":" + strconv.FormatInt(id, 10) }

// PaperRule is how a teacher has said the learner is to sit a paper.
type PaperRule struct {
	// Sat is whether the learner has handed in the timed sitting it asks for.
	Sat bool `json:"sat"`
	// SolutionsOpenOn is the day the solutions open, null where nothing is left to wait for but handing it in.
	SolutionsOpenOn *string `json:"solutions_open_on"`
	// Assignment is the set paper they are to sit, or have sat, before it closes; null where a study set it.
	Assignment *setpapers.Assigned `json:"assignment"`
}

// PaperRuleFor is the rule the learner is under on the paper today, nil when they may practise it: no teacher has set it
// to be timed or for their class, or they have sat it and it is over.
func PaperRuleFor(ctx context.Context, db dbgen.DBTX, learner, paper int64) (*PaperRule, error) {
	rule, err := studyRule(ctx, db, learner, paper)
	if err != nil {
		return nil, err
	}
	set, err := setpapers.For(ctx, db, learner, paper)
	if err != nil || len(set) == 0 {
		return rule, err
	}
	if rule == nil {
		rule = &PaperRule{Sat: true}
	}
	for _, a := range set {
		if !a.Sat {
			rule.Sat = false
		}
		if rule.Assignment == nil || rule.Assignment.Sat || rule.Assignment.Closed && !a.Sat {
			rule.Assignment = &a
		}
		if day := a.ClosesAt.In(schoolday.Zone).Format(time.DateOnly); rule.SolutionsOpenOn == nil || *rule.SolutionsOpenOn < day {
			rule.SolutionsOpenOn = &day
		}
	}
	return rule, nil
}

// studyRule is the rule of the studies that set the paper to be timed.
func studyRule(ctx context.Context, db dbgen.DBTX, learner, paper int64) (*PaperRule, error) {
	var rule PaperRule
	err := db.QueryRow(ctx, `
		SELECT sat, opens::text FROM (
		    SELECT bool_and(rr.own_state = 'attempted' OR rr.state = 'attempted') AS sat,
		           max(r.due_on + 1) FILTER (WHERE r.due_on >= (now() AT TIME ZONE 'Africa/Kampala')::date) AS opens
		    FROM study_recommendations r JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id
		    WHERE rr.learner_id = $1 AND r.resource_kind = 'past_paper' AND r.resource_ref = $2 AND r.timed AND r.status = 'active'
		      AND rr.state <> 'removed') s
		WHERE NOT sat OR opens IS NOT NULL`, learner, paperRef(paper)).Scan(&rule.Sat, &rule.SolutionsOpenOn)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("how the paper is to be sat: %w", err)
	}
	return &rule, nil
}

// PaperSat finishes the study that set the paper, in the transaction that keeps the learner's sheet: the whole paper once
// it is handed in, one of its questions once that is answered, and a timed one only by a timed sitting. A section Maple
// does not mark stays the learner's to say.
func PaperSat(ctx context.Context, tx pgx.Tx, learner, paper int64, answered []string, handedIn, timed bool) error {
	_, err := finishStudy(ctx, tx, learner, kindPaper, paperRef(paper), `
		  AND COALESCE(r.segment ->> 'section', '') = '' AND (NOT r.timed OR $4)
		  AND CASE WHEN COALESCE(r.segment ->> 'question', '') = '' THEN $5 ELSE btrim(r.segment ->> 'question') = ANY($6::text[]) END`,
		timed, handedIn, answered)
	return err
}

// paperSittings is how a learner did on a set paper since it was set. SeenBefore says they had opened its answers before
// that, so the first percentage is not of an unseen paper.
type paperSittings struct {
	Sittings     int  `json:"sittings"`
	FirstPercent *int `json:"first_percent"`
	BestPercent  *int `json:"best_percent"`
	SeenBefore   bool `json:"seen_before"`
}

func (s *Store) sittingsOf(ctx context.Context, rec int64) (map[int64]paperSittings, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT a.user_id, (count(*) FILTER (WHERE a.counts))::int,
		       (array_agg(a.percent ORDER BY a.id) FILTER (WHERE a.counts))[1], max(a.percent) FILTER (WHERE a.counts), bool_or(a.before)
		FROM (SELECT x.id, x.user_id, round(x.correct * 100.0 / NULLIF(x.total, 0))::int AS percent, x.created_at < r.created_at AS before,
		             x.completed AND x.created_at >= r.created_at AND (NOT r.timed OR x.mode = 'mock') AS counts
		      FROM study_recommendations r JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id
		      JOIN practice_attempts x ON x.user_id = rr.learner_id AND 'paper:' || x.paper_id = r.resource_ref
		      WHERE r.id = $1) a
		GROUP BY a.user_id`, rec)
	if err != nil {
		return nil, fmt.Errorf("sittings of the paper: %w", err)
	}
	defer rows.Close()
	out := map[int64]paperSittings{}
	for rows.Next() {
		var learner int64
		var p paperSittings
		if err := rows.Scan(&learner, &p.Sittings, &p.FirstPercent, &p.BestPercent, &p.SeenBefore); err != nil {
			return nil, fmt.Errorf("sittings of the paper: %w", err)
		}
		out[learner] = p
	}
	return out, rows.Err()
}
