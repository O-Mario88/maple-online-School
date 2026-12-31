package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The learner's Explore & Learn sample (learner.explore in the sample pages), stored as what the real page reads
// (migration 00297): its courses as catalogue items listed only for learners, with their class, stage, size, learners
// from before Maple's records and the day they were added; the design learner's progress and the courses his teachers
// set him; reviews from other design learners that make each course's rating; his goals for the sample's day and for
// the day of seeding; and the sample's live classes as Maple's open classes at the sample's Kampala times.

// reviewsPerCourse is how many reviews make a course's rating: ten fours and fives give any rating from 4.0 to 5.0.
const reviewsPerCourse = 10

// exploreKinds maps the design's kinds to the catalogue's.
var exploreKinds = map[string]string{"Subjects": "course", "Past Papers": "paper", "Live Classes": "live", "Practice": "practice"}

// renamedExploreItems are the sample papers that once carried the examination board's name, old address to new: they are
// Maple's own practice, so a database that holds one renames it and keeps its learners' progress and reviews.
var renamedExploreItems = map[string]string{
	"uneb-uce-chemistry-past-papers-cbc-constructs": "uce-chemistry-practice-papers-cbc-constructs",
	"uneb-uce-physics-past-papers-2015-2025":        "uce-physics-practice-papers-by-maple",
	"uneb-uce-biology-past-papers-2015-2025":        "uce-biology-practice-papers-by-maple",
	"uneb-ple-mathematics-past-papers-2018-2025":    "ple-mathematics-practice-papers-by-maple",
}

type sampleExploreCourse struct {
	Title      string   `json:"title"`
	Kind       string   `json:"kind"`
	Curriculum string   `json:"curriculum"`
	Subject    string   `json:"subject"`
	Level      string   `json:"level"`
	Teacher    string   `json:"teacher"`
	Rating     float64  `json:"rating"`
	Learners   int32    `json:"learners"`
	Progress   float64  `json:"progress"`
	Lessons    int32    `json:"lessons"`
	Photo      assetRef `json:"photo"`
	Face       assetRef `json:"face"`
	AssignedBy string   `json:"assignedBy"`
	Added      string   `json:"added"`
	Popularity int32    `json:"popularity"`
}

type sampleExplore struct {
	Now       string                `json:"NOW"`
	Catalogue []sampleExploreCourse `json:"catalogue"`
	Goals     []struct {
		Label string `json:"label"`
		Done  bool   `json:"done"`
	} `json:"goals"`
	Sessions []struct {
		Title     string   `json:"title"`
		Subject   string   `json:"subject"`
		Teacher   string   `json:"teacher"`
		Start     string   `json:"start"`
		Minutes   int      `json:"minutes"`
		Attendees int      `json:"attendees"`
		Photo     assetRef `json:"photo"`
	} `json:"sessions"`
}

type exploreItem struct {
	slug, kind, title, subject, class, stage, teacher, photo, face, added, assignedBy string
	size, popularity, learnersBefore                                                  int32
	progress                                                                          float64
	ratings                                                                           []int
}

type exploreGoal struct {
	label string
	done  bool
}

type exploreClass struct {
	title, subject, host, level, photo string
	starts                             time.Time
	minutes                            int
	watching                           int // learners in its room, joined by the design's other learners
}

type learnerExploreSeed struct {
	items   []exploreItem
	day     string // the sample's day, YYYY-MM-DD
	goals   []exploreGoal
	classes []exploreClass
	assets  map[string]string
}

// reviewsFor is ten fours and fives whose mean is rating.
func reviewsFor(rating float64) ([]int, error) {
	fives := int(math.Round(rating*reviewsPerCourse)) - 4*reviewsPerCourse
	if fives < 0 || fives > reviewsPerCourse {
		return nil, fmt.Errorf("a rating of %v can't be made of fours and fives", rating)
	}
	out := make([]int, 0, reviewsPerCourse)
	for i := 0; i < reviewsPerCourse; i++ {
		if i < fives {
			out = append(out, 5)
		} else {
			out = append(out, 4)
		}
	}
	return out, nil
}

// stageName is the curriculum stage a sample label names: "Lower Secondary (S1–S4)" is Lower Secondary.
func stageName(label string) string {
	if i := strings.Index(label, " ("); i > 0 {
		return label[:i]
	}
	return label
}

func learnerExploreFromExport(raw json.RawMessage) (learnerExploreSeed, error) {
	var s sampleExplore
	if err := json.Unmarshal(raw, &s); err != nil {
		return learnerExploreSeed{}, fmt.Errorf("read the sample Explore: %w", err)
	}
	if len(s.Now) < len("2006-01-02") {
		return learnerExploreSeed{}, fmt.Errorf("the sample Explore has no day (NOW %q)", s.Now)
	}
	e := learnerExploreSeed{day: s.Now[:10], assets: map[string]string{}}
	image := func(a assetRef) string {
		key := "explore/" + strings.ToLower(path.Base(a.Path))
		e.assets[key] = a.Path
		return key
	}
	for _, c := range s.Catalogue {
		item, err := exploreCourse(c, image)
		if err != nil {
			return learnerExploreSeed{}, err
		}
		e.items = append(e.items, item)
	}
	for _, g := range s.Goals {
		e.goals = append(e.goals, exploreGoal{label: g.Label, done: g.Done})
	}
	for _, x := range s.Sessions {
		starts, err := time.ParseInLocation("2006-01-02T15:04", x.Start, kampala)
		if err != nil {
			return learnerExploreSeed{}, fmt.Errorf("the live class %s starts at %q: %w", x.Title, x.Start, err)
		}
		e.classes = append(e.classes, exploreClass{title: x.Title, subject: x.Subject, host: x.Teacher, level: strings.Fields(x.Title)[0],
			photo: image(x.Photo), starts: starts, minutes: x.Minutes, watching: x.Attendees})
	}
	return e, nil
}

func exploreCourse(c sampleExploreCourse, image func(assetRef) string) (exploreItem, error) {
	kind, ok := exploreKinds[c.Kind]
	if !ok {
		return exploreItem{}, fmt.Errorf("the course %s is of a kind the catalogue has no place for: %q", c.Title, c.Kind)
	}
	ratings, err := reviewsFor(c.Rating)
	if err != nil {
		return exploreItem{}, fmt.Errorf("the course %s: %w", c.Title, err)
	}
	before := c.Learners
	if c.Progress > 0 {
		before-- // the design learner, counted by the API from his progress
	}
	return exploreItem{
		slug: slugify(c.Title), kind: kind, title: c.Title, subject: c.Subject, class: c.Level, stage: stageName(c.Curriculum),
		teacher: c.Teacher, photo: image(c.Photo), face: image(c.Face), added: c.Added, assignedBy: c.AssignedBy,
		size: c.Lessons, popularity: c.Popularity, learnersBefore: before, progress: c.Progress, ratings: ratings,
	}, nil
}

// seedLearnerExplore stores the sample Explore for the design learner; it returns how many courses it stored.
func seedLearnerExplore(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		Explore json.RawMessage `json:"explore"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.Explore) == 0 {
		return 0, fmt.Errorf("the export has no sample Explore (learner.explore): %v", err)
	}
	e, err := learnerExploreFromExport(learner.Explore)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, e.assets); err != nil {
			return err
		}
		var who int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&who); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		if err := storeExploreItems(ctx, tx, e.items, who); err != nil {
			return err
		}
		if err := storeExploreGoals(ctx, tx, e, who, now); err != nil {
			return err
		}
		return storeExploreClasses(ctx, tx, e.classes, who)
	})
	if err != nil {
		return 0, err
	}
	return len(e.items), nil
}

// renameExploreItems moves each renamed paper to its new address, or takes the old one off Explore where both are stored.
func renameExploreItems(ctx context.Context, tx pgx.Tx) error {
	for before, after := range renamedExploreItems {
		if _, err := tx.Exec(ctx, `UPDATE catalogue_items SET slug = $2
			WHERE slug = $1 AND NOT EXISTS (SELECT 1 FROM catalogue_items n WHERE n.slug = $2)`, before, after); err != nil {
			return fmt.Errorf("rename the Explore item %s: %w", before, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE catalogue_items SET published = false WHERE slug = $1`, before); err != nil {
			return fmt.Errorf("take the Explore item %s off: %w", before, err)
		}
	}
	return nil
}

func storeExploreItems(ctx context.Context, tx pgx.Tx, items []exploreItem, learner int64) error {
	if err := renameExploreItems(ctx, tx); err != nil {
		return err
	}
	reviewers, err := exploreReviewers(ctx, tx, learner)
	if err != nil {
		return err
	}
	for _, it := range items {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO catalogue_items (slug, kind, title, board, country, level, subject, teacher_name,
				teacher_photo_asset, photo_asset, meta, popularity, education_level_id, class_level, size_count, learners_before, added_on, listing)
			VALUES ($1, $2, $3, 'UNEB', 'Uganda', $4, $5, $6, $7, $8, $4, $9,
				(SELECT l.id FROM curriculum_educationlevel l JOIN curriculum_curriculumtrack t ON t.id = l.track_id
				 WHERE t.code = 'UG_CBC' AND l.name = $10), $4, $11, $12, NULLIF($13, '')::date, 'learners')
			ON CONFLICT (slug) DO UPDATE SET kind = EXCLUDED.kind, title = EXCLUDED.title, board = EXCLUDED.board, country = EXCLUDED.country,
				level = EXCLUDED.level, subject = EXCLUDED.subject, teacher_name = EXCLUDED.teacher_name,
				teacher_photo_asset = EXCLUDED.teacher_photo_asset, photo_asset = EXCLUDED.photo_asset, meta = EXCLUDED.meta,
				popularity = EXCLUDED.popularity, education_level_id = EXCLUDED.education_level_id, class_level = EXCLUDED.class_level,
				size_count = EXCLUDED.size_count, learners_before = EXCLUDED.learners_before, added_on = EXCLUDED.added_on, listing = EXCLUDED.listing
			RETURNING id`,
			it.slug, it.kind, it.title, it.class, it.subject, it.teacher, it.face, it.photo, it.popularity, it.stage, it.size,
			it.learnersBefore, it.added).Scan(&id); err != nil {
			return fmt.Errorf("the Explore course %s: %w", it.title, err)
		}
		if err := storeExploreLearner(ctx, tx, id, it, learner); err != nil {
			return err
		}
		for i, stars := range it.ratings {
			if _, err := tx.Exec(ctx, `INSERT INTO catalogue_reviews (item_id, learner_id, rating) VALUES ($1, $2, $3)
				ON CONFLICT (item_id, learner_id) DO UPDATE SET rating = EXCLUDED.rating`, id, reviewers[i], stars); err != nil {
				return fmt.Errorf("a review of %s: %w", it.title, err)
			}
		}
	}
	return nil
}

// storeExploreLearner keeps the design learner's progress through a course and the teacher who set it him.
func storeExploreLearner(ctx context.Context, tx pgx.Tx, item int64, it exploreItem, learner int64) error {
	if _, err := tx.Exec(ctx, `DELETE FROM catalogue_progress WHERE item_id = $1 AND learner_id = $2`, item, learner); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM catalogue_assignments WHERE item_id = $1 AND learner_id = $2`, item, learner); err != nil {
		return err
	}
	if it.progress > 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO catalogue_progress (learner_id, item_id, progress) VALUES ($1, $2, $3)`, learner, item, it.progress); err != nil {
			return fmt.Errorf("progress in %s: %w", it.title, err)
		}
	}
	if it.assignedBy != "" {
		if _, err := tx.Exec(ctx, `INSERT INTO catalogue_assignments (learner_id, item_id, assigned_by) VALUES ($1, $2, $3)`, learner, item, it.assignedBy); err != nil {
			return fmt.Errorf("%s set by %s: %w", it.title, it.assignedBy, err)
		}
	}
	return nil
}

// exploreReviewers are the design learners other than the design learner who review the courses, the same ones each run.
func exploreReviewers(ctx context.Context, tx pgx.Tx, learner int64) ([]int64, error) {
	rows, err := tx.Query(ctx, `SELECT id FROM accounts_user WHERE role = 'student' AND id <> $1 ORDER BY id LIMIT $2`, learner, reviewsPerCourse)
	if err != nil {
		return nil, fmt.Errorf("reviewers: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("reviewers: %w", err)
	}
	if len(ids) < reviewsPerCourse {
		return nil, fmt.Errorf("the courses' ratings need %d other learners to review them; there are %d", reviewsPerCourse, len(ids))
	}
	return ids, nil
}

// storeExploreGoals gives the design learner the sample's goals on the sample's day and on the day of seeding.
func storeExploreGoals(ctx context.Context, tx pgx.Tx, e learnerExploreSeed, learner int64, now time.Time) error {
	for _, day := range []string{e.day, now.In(kampala).Format("2006-01-02")} {
		if _, err := tx.Exec(ctx, `DELETE FROM learner_day_goals WHERE learner_id = $1 AND day = $2`, learner, day); err != nil {
			return fmt.Errorf("the goals for %s: %w", day, err)
		}
		for i, g := range e.goals {
			if _, err := tx.Exec(ctx, `INSERT INTO learner_day_goals (learner_id, day, position, label, done) VALUES ($1, $2, $3, $4, $5)`,
				learner, day, i+1, g.label, g.done); err != nil {
				return fmt.Errorf("the goal %s: %w", g.label, err)
			}
		}
	}
	return nil
}

// storeExploreClasses stores the sample's live classes as Uganda open classes, once each, with the design's other
// learners in the room of one that has people watching.
func storeExploreClasses(ctx context.Context, tx pgx.Tx, classes []exploreClass, learner int64) error {
	for _, c := range classes {
		if _, err := tx.Exec(ctx, `INSERT INTO open_classes (title, subject, kind, host_label, starts_at, minutes, meeting_link, board, level, photo_asset)
			SELECT $1, $2, 'class', $3, $4, $5, $6, 'UNEB', $7, $8
			WHERE NOT EXISTS (SELECT 1 FROM open_classes WHERE title = $1 AND starts_at = $4)`,
			c.title, c.subject, c.host, c.starts, c.minutes, hubRoom, c.level, c.photo); err != nil {
			return fmt.Errorf("the live class %s: %w", c.title, err)
		}
		if c.watching == 0 {
			continue
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO open_class_joins (class_id, learner_id)
			SELECT o.id, u.id FROM open_classes o
			CROSS JOIN (SELECT id FROM accounts_user WHERE role = 'student' AND id <> $3 ORDER BY id LIMIT $4) u
			WHERE o.title = $1 AND o.starts_at = $2
			ON CONFLICT (class_id, learner_id) DO NOTHING`, c.title, c.starts, learner, c.watching)
		if err != nil {
			return fmt.Errorf("the learners watching %s: %w", c.title, err)
		}
		var joined int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM open_class_joins j JOIN open_classes o ON o.id = j.class_id
			WHERE o.title = $1 AND o.starts_at = $2`, c.title, c.starts).Scan(&joined); err != nil {
			return fmt.Errorf("the learners watching %s: %w", c.title, err)
		}
		if joined != c.watching {
			return fmt.Errorf("%s has %d watching in the sample, but %d other learners joined (%d new)", c.title, c.watching, joined, tag.RowsAffected())
		}
	}
	return nil
}
