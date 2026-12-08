package dryrun

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Statuses are §64's categories in the specification's order and words, by the status the review records
// (phase 3). A resource never reviewed is unverified.
var Statuses = []struct{ Key, Label string }{
	{"aligned", "Fully aligned"},
	{"partially_aligned", "Partially aligned"},
	{"supplementary", "Supplementary"},
	{"legacy", "Legacy curriculum"},
	{"unverified", "Unverified"},
	{"misclassified", "Incorrectly classified"},
	{"archived", "Archived"},
}

// LevelStatus is how many resources a level's review covers in each status.
type LevelStatus struct {
	Level  string
	Counts map[string]int
}

// Ambiguous is a resource whose place in the curriculum needs a reviewer before anything relies on it.
type Ambiguous struct {
	Kind, Ref, Title, Reason string
}

// ambiguousLimit is how many ambiguous resources the report lists; it always gives the total.
const ambiguousLimit = 200

// classify counts the resources by status for each level and lists the ambiguous ones, from the review
// scope phase 3 made. A build without it has nothing to classify.
func classify(ctx context.Context, pool *pgxpool.Pool, rep *Report) error {
	var present bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('public.resource_alignment_scope') IS NOT NULL").Scan(&present); err != nil {
		return fmt.Errorf("look for the review scope: %w", err)
	}
	if !present {
		return nil
	}
	if err := levelCounts(ctx, pool, rep); err != nil {
		return err
	}
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM past_papers WHERE paper_label = 'unclassified'").Scan(&rep.Unlabelled); err != nil {
		return fmt.Errorf("count unlabelled papers: %w", err)
	}
	return ambiguous(ctx, pool, rep)
}

func levelCounts(ctx context.Context, pool *pgxpool.Pool, rep *Report) error {
	rows, err := pool.Query(ctx, `SELECT l.name::text, s.status, count(DISTINCT (s.kind, s.ref))::int
		FROM resource_alignment_scope s JOIN curriculum_educationlevel l ON l.id = s.level_id
		GROUP BY l.name, s.status ORDER BY l.name, s.status`)
	if err != nil {
		return fmt.Errorf("count resources by status: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var level, status string
		var n int
		if err := rows.Scan(&level, &status, &n); err != nil {
			return fmt.Errorf("read a status count: %w", err)
		}
		if len(rep.Levels) == 0 || rep.Levels[len(rep.Levels)-1].Level != level {
			rep.Levels = append(rep.Levels, LevelStatus{Level: level, Counts: map[string]int{}})
		}
		rep.Levels[len(rep.Levels)-1].Counts[status] = n
	}
	return rows.Err()
}

// ambiguous lists resources marked incorrectly classified, those a review places under more than one level,
// and those marked aligned with no mapping to show for it.
func ambiguous(ctx context.Context, pool *pgxpool.Pool, rep *Report) error {
	rows, err := pool.Query(ctx, `WITH s AS (SELECT * FROM resource_alignment_scope), amb AS (
		SELECT DISTINCT ON (kind, ref) kind, ref, title, 'Marked incorrectly classified' AS reason
		FROM s WHERE status = 'misclassified'
		UNION ALL
		SELECT s.kind, s.ref, min(s.title),
		       'Falls under more than one level: ' || string_agg(DISTINCT l.name::text, ', ' ORDER BY l.name::text)
		FROM s JOIN curriculum_educationlevel l ON l.id = s.level_id
		GROUP BY s.kind, s.ref HAVING count(DISTINCT s.level_id) > 1
		UNION ALL
		SELECT DISTINCT ON (kind, ref) kind, ref, title, 'Marked aligned with no curriculum mapping'
		FROM s WHERE status IN ('aligned', 'partially_aligned') AND mappings = 0)
		SELECT kind, ref, title, reason, (count(*) OVER ())::int FROM amb ORDER BY kind, title, ref LIMIT $1`, ambiguousLimit)
	if err != nil {
		return fmt.Errorf("list ambiguous resources: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var a Ambiguous
		if err := rows.Scan(&a.Kind, &a.Ref, &a.Title, &a.Reason, &rep.AmbiguousN); err != nil {
			return fmt.Errorf("read an ambiguous resource: %w", err)
		}
		rep.Ambiguous = append(rep.Ambiguous, a)
	}
	return rows.Err()
}
