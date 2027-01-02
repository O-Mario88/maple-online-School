package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	// maxPlaced is how many learners one request places in a squad.
	maxPlaced = 60
)

var (
	errNoSubject  = errors.New("the class teaches no one subject")
	errNotInClass = errors.New("a learner is not in the class")
	notSlug       = regexp.MustCompile(`[^a-z0-9]+`)
)

// refused is a request the API turns down, with the words the teacher reads.
type refused struct {
	status    int
	code, why string
}

func (r refused) Error() string { return r.why }

func invalid(why string) refused  { return refused{http.StatusBadRequest, "invalid", why} }
func conflict(why string) refused { return refused{http.StatusConflict, "conflict", why} }

// NewSquad is what a teacher sends to make a squad: one of their classes, a topic of its curriculum with the outcomes
// the squad works towards, how the squad runs, and who starts in it.
type NewSquad struct {
	Class    int64   `json:"class_id"`
	Topic    int64   `json:"topic_id"`
	Outcomes []int64 `json:"outcome_ids"`
	Learners []int64 `json:"learner_ids"`
	Settings
}

// taught is the squad's class as its teacher's own: only they make its squads and place learners in them.
type taught struct {
	class, school  int64
	title, subject string
	level, teacher string
}

// classTaughtBy is the class when teacher teaches it, held for the rest of the transaction so two requests cannot
// make two of its squads by one name.
func classTaughtBy(ctx context.Context, tx pgx.Tx, class, teacher int64) (taught, error) {
	var c taught
	err := tx.QueryRow(ctx, `
		SELECT c.id, COALESCE(c.institution_id, 0), c.title, COALESCE(u.full_name, ''), COALESCE(l.name, ''),
		       `+subjectName+`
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
		sq, err = makeIn(ctx, tx, c, teacher, in)
		return err
	})
	if err != nil {
		return Detail{}, err
	}
	return s.detail(ctx, sq, teacher)
}

// makeIn stores one new squad of the class, whose row the transaction holds.
func makeIn(ctx context.Context, tx pgx.Tx, c taught, teacher int64, in NewSquad) (squadRef, error) {
	if c.subject == "" {
		return squadRef{}, errNoSubject
	}
	if len(in.Learners) < squadMin {
		return squadRef{}, invalid(fmt.Sprintf("Choose at least %d learners.", squadMin))
	}
	if in.Max > squadMax {
		return squadRef{}, invalid(fmt.Sprintf("A squad has from %d to %d learners.", squadMin, squadMax))
	}
	if len(in.Learners) > in.Max {
		return squadRef{}, invalid(fmt.Sprintf("Choose at most %d learners, or raise the maximum.", in.Max))
	}
	if err := nameFree(ctx, tx, c.class, 0, in.Name); err != nil {
		return squadRef{}, err
	}
	if err := coModeratorOK(ctx, tx, c, teacher, in.CoModerator); err != nil {
		return squadRef{}, err
	}
	if err := studiesOK(ctx, tx, c.class, in.Topic, in.Outcomes); err != nil {
		return squadRef{}, err
	}
	sq := squadRef{class: c.class, school: c.school, name: in.Name, title: c.title, subject: c.subject}
	stem := strings.Trim(notSlug.ReplaceAllString(strings.ToLower(in.Name), "-"), "-")
	if stem == "" {
		stem = "squad"
	}
	if err := tx.QueryRow(ctx, `
		WITH n AS (SELECT nextval(pg_get_serial_sequence('study_squads', 'id')) AS id)
		INSERT INTO study_squads (id, slug, name, level_label, subject, moderator_name, class_id, created_by, topic_id)
		SELECT n.id, $1 || '-' || n.id, $2, $3, $4, $5, $6, $7, $8 FROM n RETURNING id, slug`,
		stem, in.Name, c.level, c.subject, c.teacher, c.class, teacher, in.Topic).Scan(&sq.id, &sq.slug); err != nil {
		return squadRef{}, fmt.Errorf("store the squad: %w", err)
	}
	if err := in.store(ctx, tx, sq.id); err != nil {
		return squadRef{}, err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO study_squad_outcomes (squad_id, competency_id) SELECT $1, unnest($2::bigint[])`, sq.id, in.Outcomes); err != nil {
		return squadRef{}, fmt.Errorf("store the squad's outcomes: %w", err)
	}
	if _, err := place(ctx, tx, sq, in.Learners, false); err != nil {
		return squadRef{}, err
	}
	if err := (event{kind: "squad_created"}).write(ctx, tx, sq.id, teacher); err != nil {
		return squadRef{}, err
	}
	return sq, record(ctx, tx, sq, teacher, "Made a study squad", fmt.Sprintf("%s · %s · %d learners", c.title, in.Name, len(in.Learners)))
}

// teachersSquad is a squad of a class this teacher teaches, with the class held for the rest of the transaction.
func teachersSquad(ctx context.Context, tx pgx.Tx, squad, teacher int64) (squadRef, taught, error) {
	var sq squadRef
	err := tx.QueryRow(ctx, `SELECT s.id, s.slug, s.name, s.subject, s.class_id FROM study_squads s
		JOIN classes_class c ON c.id = s.class_id WHERE s.id = $1 AND c.teacher_id = $2 AND s.ended_at IS NULL`, squad, teacher).
		Scan(&sq.id, &sq.slug, &sq.name, &sq.subject, &sq.class)
	if errors.Is(err, pgx.ErrNoRows) {
		return squadRef{}, taught{}, errNotFound
	}
	if err != nil {
		return squadRef{}, taught{}, fmt.Errorf("find the teacher's squad: %w", err)
	}
	c, err := classTaughtBy(ctx, tx, sq.class, teacher)
	if err != nil {
		return squadRef{}, taught{}, err
	}
	sq.school, sq.title = c.school, c.title
	return sq, c, nil
}

// addMembers places more of the class's learners in a squad of a class this teacher teaches.
func (s *store) addMembers(ctx context.Context, teacher, squad int64, learners []int64) (Detail, error) {
	var sq squadRef
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		if sq, _, err = teachersSquad(ctx, tx, squad, teacher); err != nil {
			return err
		}
		_, err = joinSquad(ctx, tx, sq, teacher, learners)
		return err
	})
	if err != nil {
		return Detail{}, err
	}
	return s.detail(ctx, sq, teacher)
}

// joinSquad places learners in a squad that is already running, and writes down those who were not in it.
func joinSquad(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64, learners []int64) ([]int64, error) {
	added, err := place(ctx, tx, sq, learners, false)
	if err != nil || len(added) == 0 {
		return nil, err
	}
	for _, learner := range added {
		if err := (event{kind: "member_added", learner: learner}).write(ctx, tx, sq.id, teacher); err != nil {
			return nil, err
		}
	}
	return added, record(ctx, tx, sq, teacher, "Added learners to a study squad", fmt.Sprintf("%s · %s · %d learners", sq.title, sq.name, len(added)))
}

// place puts learners in the squad, up to its maximum, and returns those who were not in it before. Each has a place
// in the class today. One already in the squad stays as they are; one who was taken out is put back. chosen is whether
// they come by their own choice, and so may leave.
func place(ctx context.Context, tx pgx.Tx, sq squadRef, learners []int64, chosen bool) ([]int64, error) {
	var inClass int
	if err := tx.QueryRow(ctx, `SELECT count(DISTINCT e.student_id)::int FROM classes_classenrollment e
		WHERE e.enrolled_class_id = $1 AND e.status = 'active' AND e.student_id = ANY($2)`, sq.class, learners).Scan(&inClass); err != nil {
		return nil, fmt.Errorf("check the learners' places: %w", err)
	}
	if inClass != len(learners) {
		return nil, errNotInClass
	}
	// In the order the teacher chose them, which is the order the squad lists them in.
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name, COALESCE(u.photo_key, '') FROM unnest($1::bigint[]) WITH ORDINALITY AS chosen(id, place)
		JOIN accounts_user u ON u.id = chosen.id
		WHERE NOT EXISTS (SELECT 1 FROM study_squad_members m WHERE m.squad_id = $2 AND m.user_id = u.id AND m.removed_at IS NULL)
		ORDER BY chosen.place`, learners, sq.id)
	if err != nil {
		return nil, fmt.Errorf("read the learners: %w", err)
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
		return nil, fmt.Errorf("read the learners: %w", err)
	}
	added := make([]int64, 0, len(people))
	for _, p := range people {
		photo := ""
		if p.photo != "" {
			photo = site.AssetPrefix + p.photo
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, optional, sort_order)
			VALUES ($1, $2, 'u' || $2::bigint, $3, $4, $5,
			        COALESCE((SELECT max(m.sort_order) + 1 FROM study_squad_members m WHERE m.squad_id = $1), 0))
			ON CONFLICT (squad_id, user_id) DO UPDATE SET removed_at = NULL, removed_by = NULL, removed_reason = '',
			    optional = EXCLUDED.optional`,
			sq.id, p.id, schoolperm.ShortName(p.name), photo, chosen); err != nil {
			return nil, fmt.Errorf("place a learner: %w", err)
		}
		added = append(added, p.id)
	}
	if len(added) == 0 {
		return added, nil
	}
	if !chosen {
		if err := tellPlaced(ctx, tx, sq, added); err != nil {
			return nil, err
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squad_invitations SET status = 'withdrawn', answered_at = now()
		WHERE squad_id = $1 AND learner_id = ANY($2) AND status = 'open'`, sq.id, added); err != nil {
		return nil, fmt.Errorf("settle the learners' invitations: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squad_join_requests SET status = 'accepted', answered_at = now()
		WHERE squad_id = $1 AND learner_id = ANY($2) AND status = 'open'`, sq.id, added); err != nil {
		return nil, fmt.Errorf("settle the learners' requests: %w", err)
	}
	return added, roomFor(ctx, tx, sq)
}

// roomFor refuses a squad that now holds more learners than its maximum.
func roomFor(ctx context.Context, tx pgx.Tx, sq squadRef) error {
	var in, most int
	if err := tx.QueryRow(ctx, `SELECT (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id), s.max_members
		FROM study_squads s WHERE s.id = $1`, sq.id).Scan(&in, &most); err != nil {
		return fmt.Errorf("count the squad's learners: %w", err)
	}
	if in > most {
		return conflict(fmt.Sprintf("%s holds at most %d learners. Raise its maximum in Settings to add more.", sq.name, most))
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
