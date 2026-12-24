package classsquads

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	// maxName is the longest name a teacher gives a squad; maxPlaced how many learners one request places in it.
	maxName   = 80
	maxPlaced = 60
)

var (
	errNoSubject  = errors.New("the class teaches no one subject")
	errNotInClass = errors.New("a learner is not in the class")
	notSlug       = regexp.MustCompile(`[^a-z0-9]+`)
)

// errElsewhere is a learner who is already in another squad of the class.
type errElsewhere struct{ learner, squad string }

func (e errElsewhere) Error() string {
	return fmt.Sprintf("%s is already in %s. A learner is in one study squad of a class at a time.", e.learner, e.squad)
}

// NewSquad is what a teacher sends to make a squad: one of their classes, the squad's name and who starts in it.
type NewSquad struct {
	Class    int64   `json:"class_id"`
	Name     string  `json:"name"`
	Learners []int64 `json:"learner_ids"`
}

// taught is the squad's class as its teacher's own: only they make its squads and place learners in them.
type taught struct {
	class, school  int64
	title, subject string
	level, teacher string
}

// classTaughtBy is the class when teacher teaches it, held for the rest of the transaction so two requests cannot
// place one learner in two of its squads. The subject is the school's own name for it, then the curriculum's, then
// the one a teacher's own class space names.
func classTaughtBy(ctx context.Context, tx pgx.Tx, class, teacher int64) (taught, error) {
	var c taught
	err := tx.QueryRow(ctx, `
		SELECT c.id, COALESCE(c.institution_id, 0), c.title, COALESCE(u.full_name, ''), COALESCE(l.name, ''),
		       COALESCE(NULLIF(i.custom_name, ''), cs.name,
		                (SELECT NULLIF(sp.subject, '') FROM teacher_class_spaces sp WHERE sp.class_id = c.id ORDER BY sp.id LIMIT 1), '')
		  FROM classes_class c
		  JOIN accounts_user u ON u.id = c.teacher_id
		  LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
		  LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		  LEFT JOIN curriculum_subject cs ON cs.id = i.subject_id
		 WHERE c.id = $1 AND c.teacher_id = $2 FOR UPDATE OF c`, class, teacher).
		Scan(&c.class, &c.school, &c.title, &c.teacher, &c.level, &c.subject)
	if errors.Is(err, pgx.ErrNoRows) {
		return taught{}, errNotFound
	}
	if err != nil {
		return taught{}, fmt.Errorf("find the teacher's class: %w", err)
	}
	return c, nil
}

// create makes a squad for one of the teacher's classes. Its subject is the class's, never typed by the teacher.
func (s *store) create(ctx context.Context, teacher int64, in NewSquad) (Detail, error) {
	var sq squadRef
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		c, err := classTaughtBy(ctx, tx, in.Class, teacher)
		if err != nil {
			return err
		}
		if c.subject == "" {
			return errNoSubject
		}
		sq = squadRef{class: c.class, school: c.school, name: in.Name, title: c.title, subject: c.subject}
		stem := strings.Trim(notSlug.ReplaceAllString(strings.ToLower(in.Name), "-"), "-")
		if stem == "" {
			stem = "squad"
		}
		if err := tx.QueryRow(ctx, `
			WITH n AS (SELECT nextval(pg_get_serial_sequence('study_squads', 'id')) AS id)
			INSERT INTO study_squads (id, slug, name, level_label, subject, moderator_name, class_id, created_by)
			SELECT n.id, $1 || '-' || n.id, $2, $3, $4, $5, $6, $7 FROM n RETURNING id, slug`,
			stem, in.Name, c.level, c.subject, c.teacher, c.class, teacher).Scan(&sq.id, &sq.slug); err != nil {
			return fmt.Errorf("store the squad: %w", err)
		}
		if err := place(ctx, tx, sq, in.Learners); err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Made a study squad", fmt.Sprintf("%s · %s · %d learners", c.title, in.Name, len(in.Learners)))
	})
	if err != nil {
		return Detail{}, err
	}
	return s.detail(ctx, sq)
}

// addMembers places more of the class's learners in a squad its teacher made or looks after as the class's teacher.
func (s *store) addMembers(ctx context.Context, teacher, squad int64, learners []int64) (Detail, error) {
	var sq squadRef
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var class int64
		err := tx.QueryRow(ctx, `SELECT s.id, s.slug, s.name, s.subject, s.class_id FROM study_squads s
			JOIN classes_class c ON c.id = s.class_id WHERE s.id = $1 AND c.teacher_id = $2`, squad, teacher).
			Scan(&sq.id, &sq.slug, &sq.name, &sq.subject, &class)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the teacher's squad: %w", err)
		}
		c, err := classTaughtBy(ctx, tx, class, teacher)
		if err != nil {
			return err
		}
		sq.class, sq.school, sq.title = c.class, c.school, c.title
		if err := place(ctx, tx, sq, learners); err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Added learners to a study squad", fmt.Sprintf("%s · %s · %d learners", c.title, sq.name, len(learners)))
	})
	if err != nil {
		return Detail{}, err
	}
	return s.detail(ctx, sq)
}

// place puts learners in the squad. Each has a place in the class today and is in no other squad of the class; one
// already in this squad stays as they are (a learner who was taken out is put back by the restore route).
func place(ctx context.Context, tx pgx.Tx, sq squadRef, learners []int64) error {
	if len(learners) == 0 {
		return nil
	}
	var inClass int
	if err := tx.QueryRow(ctx, `SELECT count(DISTINCT e.student_id)::int FROM classes_classenrollment e
		WHERE e.enrolled_class_id = $1 AND e.status = 'active' AND e.student_id = ANY($2)`, sq.class, learners).Scan(&inClass); err != nil {
		return fmt.Errorf("check the learners' places: %w", err)
	}
	if inClass != len(learners) {
		return errNotInClass
	}
	var who, where string
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(NULLIF(u.full_name, ''), m.display_name), o.name
		  FROM study_squad_members m
		  JOIN study_squads o ON o.id = m.squad_id AND o.class_id = $1 AND o.id <> $2
		  JOIN accounts_user u ON u.id = m.user_id
		 WHERE m.user_id = ANY($3) AND m.removed_at IS NULL ORDER BY m.user_id LIMIT 1`, sq.class, sq.id, learners).Scan(&who, &where)
	if err == nil {
		return errElsewhere{learner: who, squad: where}
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("check the learners' other squads: %w", err)
	}
	// In the order the teacher chose them, which is the order the squad lists them in.
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name, COALESCE(u.photo_key, '') FROM unnest($1::bigint[]) WITH ORDINALITY AS chosen(id, place)
		JOIN accounts_user u ON u.id = chosen.id ORDER BY chosen.place`, learners)
	if err != nil {
		return fmt.Errorf("read the learners: %w", err)
	}
	type person struct {
		id          int64
		name, photo string
	}
	people, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (person, error) {
		var p person
		return p, r.Scan(&p.id, &p.name, &p.photo)
	})
	if err != nil {
		return fmt.Errorf("read the learners: %w", err)
	}
	for _, p := range people {
		photo := ""
		if p.photo != "" {
			photo = site.AssetPrefix + p.photo
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, sort_order)
			VALUES ($1, $2, 'u' || $2::bigint, $3, $4,
			        COALESCE((SELECT max(m.sort_order) + 1 FROM study_squad_members m WHERE m.squad_id = $1), 0))
			ON CONFLICT (squad_id, user_id) DO NOTHING`, sq.id, p.id, schoolperm.ShortName(p.name), photo); err != nil {
			return fmt.Errorf("place a learner: %w", err)
		}
	}
	return nil
}

// record writes what the teacher did to the school's log; a teacher's own class outside a school has no log.
func record(ctx context.Context, tx pgx.Tx, sq squadRef, staff int64, action, detail string) error {
	if sq.school == 0 {
		return nil
	}
	return schoolperm.RecordIn(ctx, tx, schoolperm.Entry{School: sq.school, User: staff, Kind: "records", Action: action, Detail: detail})
}
