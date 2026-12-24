// Package squadstudy is what a study squad may study from, and what its teacher gave it (Edwin's Study Squad
// Management specification of 24 December 2026: "Assign books, videos, previous lessons and past papers"). The
// teacher's page and the learner's read it here, so a learner is never shown what the squad may no longer open.
package squadstudy

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// offered is how many things the library offers one squad.
const offered = 100

// Resource is one thing a squad studies from. Ref names it: item: or lesson: and its id, or paper: and its board,
// subject and year, which is how a past paper opens.
type Resource struct {
	Ref    string `json:"ref"`
	Kind   string `json:"kind"`
	Title  string `json:"title"`
	Detail string `json:"detail"`
}

// Given is a resource the squad has, with the teacher who gave it (0 and "" for a file named before resources were
// linked, whose AuthorKey says which member added it). Shared is its kind as the learner's page draws it: pdf, video,
// sheet or link.
type Given struct {
	Resource
	Shared    string
	AuthorKey string
	By        int64
	ByName    string
}

// DB is a pool or a transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// fits is everything squad $1 may be given: the library's published items for its class's subject and level, Maple's
// own or the school's; the class's own lessons that were held and recorded; and past papers mapped to the subject and
// level. Never a teacher's guide, nor what somebody keeps to themselves or for one class.
const fits = `
	WITH sq AS (
	  SELECT s.topic_id, c.id AS class, c.institution_id AS school, c.class_level_id AS level, i.subject_id AS subject
	    FROM study_squads s JOIN classes_class c ON c.id = s.class_id
	    LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
	   WHERE s.id = $1
	), fits AS (
	  SELECT 'item:' || i.id AS ref, CASE i.content_type WHEN 'video' THEN 'video' WHEN 'mock_exam' THEN 'paper' ELSE 'book' END AS kind, i.title::text AS title,
	         CASE WHEN i.content_type = 'video' AND i.duration_seconds > 0
	              THEN ceil(i.duration_seconds / 60.0)::int || CASE WHEN i.duration_seconds <= 60 THEN ' minute' ELSE ' minutes' END
	              ELSE concat_ws(', ', cs.name, cl.name, t.name) END AS detail,
	         COALESCE(i.topic_id = sq.topic_id, false) AS on_topic, i.published_at AS since
	    FROM sq JOIN resources_contentitem i ON i.subject_id = sq.subject AND i.class_level_id = sq.level
	    JOIN curriculum_subject cs ON cs.id = i.subject_id
	    JOIN curriculum_classlevel cl ON cl.id = i.class_level_id
	    LEFT JOIN curriculum_topic t ON t.id = i.topic_id
	   WHERE i.publication_status = 'published' AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
	     AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id = sq.school))
	     AND NOT EXISTS (SELECT 1 FROM library_files nf WHERE nf.item_id = i.id AND nf.content_type <> 'application/pdf')
	  UNION ALL
	  SELECT 'lesson:' || l.id, 'lesson', l.title, 'Recorded on ' || to_char(r.recorded AT TIME ZONE 'Africa/Kampala', 'FMDD Mon'),
	         COALESCE(l.topic_id = sq.topic_id, false), l.scheduled_at
	    FROM sq JOIN lessons_lesson l ON l.parent_class_id = sq.class AND l.access_mode <> 'draft' AND l.scheduled_at <= now()
	    JOIN LATERAL (SELECT max(rec.created_at) AS recorded, sum(rec.duration) AS seconds FROM lessons_lessonrecording rec WHERE rec.lesson_id = l.id) r ON r.seconds > 0
	  UNION ALL
	  SELECT 'paper:' || p.board || '/' || p.subject || '/' || p.year, 'paper', p.title, concat_ws(', ', p.board_name, p.year), m.on_topic, make_timestamptz(p.year, 1, 1, 0, 0, 0)
	    FROM sq
	    JOIN LATERAL (SELECT m.past_paper_id, bool_or(COALESCE(m.topic_id = sq.topic_id, false)) AS on_topic FROM resource_curriculum_mappings m
	                   WHERE m.past_paper_id IS NOT NULL AND m.subject_id = sq.subject AND m.class_level_id = sq.level GROUP BY 1) m ON true
	    JOIN past_papers p ON p.id = m.past_paper_id AND p.published
	   WHERE NOT EXISTS (SELECT 1 FROM resource_alignments a WHERE a.past_paper_id = p.id AND a.status IN ('misclassified', 'archived'))
	)`

// Library is what the squad may be given, what is on its topic first.
func Library(ctx context.Context, db DB, squad int64) ([]Resource, error) {
	rows, err := db.Query(ctx, fits+` SELECT ref, kind, title, detail FROM fits ORDER BY on_topic DESC, since DESC NULLS LAST, title, ref LIMIT $2`, squad, offered)
	if err != nil {
		return nil, fmt.Errorf("read what a squad may study from: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Resource])
	if err != nil {
		return nil, fmt.Errorf("read what a squad may study from: %w", err)
	}
	return out, nil
}

// Of is what the squad has been given and may still open, in the order it was given.
func Of(ctx context.Context, db DB, squad int64) ([]Given, error) {
	rows, err := db.Query(ctx, fits+`
		SELECT g.ref_key, CASE COALESCE(f.kind, '') WHEN '' THEN g.kind WHEN 'book' THEN 'pdf' WHEN 'paper' THEN 'sheet' ELSE 'video' END,
		       COALESCE(f.kind, CASE g.kind WHEN 'video' THEN 'video' ELSE 'book' END), COALESCE(f.title, g.title), COALESCE(f.detail, g.meta),
		       g.author_key, COALESCE(u.id, 0), COALESCE(NULLIF(u.full_name, ''), CASE WHEN g.given_at IS NULL THEN '' ELSE 'Your teacher' END)
		  FROM study_squad_resources g
		  LEFT JOIN fits f ON f.ref = g.ref_key
		  LEFT JOIN accounts_user u ON u.id = g.given_by
		 WHERE g.squad_id = $1 AND (f.ref IS NOT NULL OR g.given_at IS NULL)
		 ORDER BY g.sort_order, g.given_at NULLS FIRST, g.id`, squad)
	if err != nil {
		return nil, fmt.Errorf("read a squad's resources: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Given, error) {
		var g Given
		err := r.Scan(&g.Ref, &g.Shared, &g.Kind, &g.Title, &g.Detail, &g.AuthorKey, &g.By, &g.ByName)
		return g, err
	})
	if err != nil {
		return nil, fmt.Errorf("read a squad's resources: %w", err)
	}
	return out, nil
}

// Give adds one thing the squad may study from. found is whether it may have it, and added whether it is new to it.
func Give(ctx context.Context, tx DB, squad, teacher int64, ref string) (title string, found, added bool, err error) {
	rows, err := tx.Query(ctx, fits+` SELECT kind, title, detail FROM fits WHERE ref = $2`, squad, ref)
	if err != nil {
		return "", false, false, fmt.Errorf("find a resource: %w", err)
	}
	type row struct{ Kind, Title, Detail string }
	r, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[row])
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, false, nil
	}
	if err != nil {
		return "", false, false, fmt.Errorf("find a resource: %w", err)
	}
	tag, err := tx.Exec(ctx, `INSERT INTO study_squad_resources (squad_id, ref_key, title, meta, kind, sort_order, given_by, given_at)
		SELECT $1, $2, $3, $4, $5, COALESCE((SELECT max(sort_order) FROM study_squad_resources WHERE squad_id = $1), 0) + 1, $6, now()
		ON CONFLICT (squad_id, ref_key) DO NOTHING`, squad, ref, r.Title, r.Detail, r.Kind, teacher)
	if err != nil {
		return "", false, false, fmt.Errorf("give a squad a resource: %w", err)
	}
	return r.Title, true, tag.RowsAffected() == 1, nil
}
