package main

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	learneraccount "github.com/O-Mario88/maple-online-School/api/internal/account"
	"github.com/O-Mario88/maple-online-School/api/internal/classsquads"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// The learner's Squad page sample, as far as its squads' classes go. Edwin, 24 December 2026: the sample squads
// "should belong to a class and discover squad should only show study squads for the class the learner is in".

// sampleSquad is one of the design learner's squads: it belongs to the learner's class of that level and subject,
// which the moderator teaches.
type sampleSquad struct {
	Slug      string   `json:"id"`
	Name      string   `json:"name"`
	Level     string   `json:"level"`
	Subject   string   `json:"subject"`
	Moderator string   `json:"moderator"`
	Members   []string `json:"members"`
	// FromClass is the live class the squad was made from, if it was.
	FromClass *squadCameFrom `json:"from_class"`
}

// discoveredSquad is one row of the page's list of the squads of the learner's classes.
type discoveredSquad struct {
	Slug    string `json:"id"`
	Name    string `json:"name"`
	Level   string `json:"level"`
	Subject string `json:"subject"`
	Members int    `json:"members"`
	Max     int    `json:"max"`
	Mine    bool   `json:"mine"`
}

type squadSample struct {
	Squads   []sampleSquad     `json:"squads"`
	Discover []discoveredSquad `json:"discover"`
}

// others are the squads of the learner's classes that the learner is not in.
func (s squadSample) others() []discoveredSquad {
	var out []discoveredSquad
	for _, d := range s.Discover {
		if !d.Mine {
			out = append(out, d)
		}
	}
	return out
}

// squadSampleFromExport reads the Squad page's squads and refuses a sample no class could hold: a squad with no
// level, subject or teacher, two of the learner's squads in one class (a learner stands in one squad of a class at a
// time), or a list that leaves one out, gives it another size, or names another squad of a class none of them is in.
func squadSampleFromExport(pages pagesExport) (squadSample, error) {
	var learner struct {
		SquadRoom *squadSample `json:"squadRoom"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return squadSample{}, fmt.Errorf("the squad sample: %w", err)
	}
	if learner.SquadRoom == nil || len(learner.SquadRoom.Squads) == 0 {
		return squadSample{}, errors.New("the sample pages have no study squads (run npm run design:export in mobile/)")
	}
	s := *learner.SquadRoom
	classes := map[string]string{}
	listed := map[string]discoveredSquad{}
	for _, d := range s.Discover {
		listed[d.Slug] = d
	}
	for _, q := range s.Squads {
		if strings.TrimSpace(q.Slug) == "" || strings.TrimSpace(q.Level) == "" || strings.TrimSpace(q.Subject) == "" || strings.TrimSpace(q.Moderator) == "" {
			return s, fmt.Errorf("the sample squad %q needs a level, one subject and the teacher who moderates it", q.Name)
		}
		class := q.Level + " " + q.Subject
		if other, taken := classes[class]; taken {
			return s, fmt.Errorf("the sample squads %q and %q are both of the %s class: a learner is in one squad of a class", other, q.Name, class)
		}
		classes[class] = q.Name
		d, ok := listed[q.Slug]
		if !ok || !d.Mine || d.Members != len(q.Members) || d.Level != q.Level || d.Subject != q.Subject || d.Name != q.Name {
			return s, fmt.Errorf("the sample's list of squads must name %q as the learner's own with its %d members", q.Name, len(q.Members))
		}
	}
	for _, d := range s.Discover {
		if d.Members < 1 || d.Members > d.Max {
			return s, fmt.Errorf("the sample squad %q lists %d of %d members", d.Name, d.Members, d.Max)
		}
		if _, held := classes[d.Level+" "+d.Subject]; !held {
			return s, fmt.Errorf("the sample squad %q is of a class none of the learner's squads is in", d.Name)
		}
	}
	if len(s.Discover) != len(s.Squads)+len(s.others()) {
		return s, errors.New("the sample's list of squads marks a squad as the learner's that is not among their squads")
	}
	return s, nil
}

// seedSquadClasses puts each sample squad under the design learner's class for its subject, with that class's teacher
// as the one who made it, and gives the squad's other members a place in the class: a class squad's members are the
// learners of the class. It then reads the learner's squads back through the API and refuses to finish unless each
// squad has its members and the page's list is the sample's.
func (s *seeder) seedSquadClasses() error {
	sample, err := squadSampleFromExport(s.pages)
	if err != nil {
		return err
	}
	learner, err := s.scalar(`SELECT id FROM accounts_user WHERE email = $1`, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("the design learner: %w", err)
	}
	for _, q := range sample.Squads {
		if err := s.squadClass(learner, q); err != nil {
			return err
		}
	}
	for _, d := range sample.Discover {
		if _, err := s.pool.Exec(s.ctx, `UPDATE study_squads SET max_members = $2 WHERE slug = $1`, d.Slug, d.Max); err != nil {
			return fmt.Errorf("the size of the squad %s: %w", d.Name, err)
		}
	}
	for i, d := range sample.others() {
		if err := s.otherSquad(sample, d, len(sample.Squads)+i+1); err != nil {
			return err
		}
	}
	return s.checkSquadClasses(learner, sample)
}

// otherSquad makes a squad of one of the learner's classes that the learner is not in: the class, its teacher and the
// picture are those of the learner's own squad of that subject, and its members are learners of the class who are in
// none of its squads.
func (s *seeder) otherSquad(sample squadSample, d discoveredSquad, order int) error {
	var own string
	for _, q := range sample.Squads {
		if q.Level == d.Level && q.Subject == d.Subject {
			own = q.Slug
		}
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		var squad int64
		if err := tx.QueryRow(s.ctx, `
			INSERT INTO study_squads (slug, name, join_code, class_id, subject, level_label, icon_asset, max_members, rules,
			                          created_by, moderator_id, moderator_name, sort_order)
			SELECT $1, $2, $1, class_id, subject, level_label, icon_asset, $3, rules, created_by, moderator_id, moderator_name, $4
			  FROM study_squads WHERE slug = $5
			ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, class_id = EXCLUDED.class_id, subject = EXCLUDED.subject,
			   max_members = EXCLUDED.max_members, sort_order = EXCLUDED.sort_order
			RETURNING id`, d.Slug, d.Name, d.Max, order, own).Scan(&squad); err != nil {
			return fmt.Errorf("the squad %s: %w", d.Name, err)
		}
		if _, err := tx.Exec(s.ctx, `
			INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, sort_order)
			SELECT $1, u.id, 'u' || u.id, u.full_name, row_number() OVER (ORDER BY u.id)
			  FROM study_squads s
			  JOIN classes_classenrollment e ON e.enrolled_class_id = s.class_id AND e.status = 'active'
			  JOIN accounts_user u ON u.id = e.student_id
			 WHERE s.id = $1 AND NOT EXISTS (SELECT 1 FROM study_squad_members m JOIN study_squads o ON o.id = m.squad_id
			                                  WHERE m.user_id = u.id AND o.class_id = s.class_id)
			 ORDER BY u.id LIMIT $2`, squad, d.Members); err != nil {
			return fmt.Errorf("the members of the squad %s: %w", d.Name, err)
		}
		return nil
	})
}

func (s *seeder) squadClass(learner int64, q sampleSquad) error {
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(s.ctx, `
			SELECT c.id, c.teacher_id FROM classes_class c
			  JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $1 AND e.status = 'active'
			  JOIN curriculum_classlevel l ON l.id = c.class_level_id
			  JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
			  JOIN curriculum_subject cs ON cs.id = i.subject_id
			  JOIN accounts_user t ON t.id = c.teacher_id
			 WHERE NOT c.is_stream AND l.name = $2 AND COALESCE(NULLIF(i.custom_name, ''), cs.name) = $3 AND t.full_name = $4
			 ORDER BY c.id`, learner, q.Level, q.Subject, q.Moderator)
		if err != nil {
			return fmt.Errorf("the class of the squad %s: %w", q.Name, err)
		}
		type class struct{ id, teacher int64 }
		found, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (class, error) {
			var c class
			return c, r.Scan(&c.id, &c.teacher)
		})
		if err != nil {
			return fmt.Errorf("the class of the squad %s: %w", q.Name, err)
		}
		if len(found) != 1 {
			return fmt.Errorf("the squad %s needs the design learner's one %s %s class taught by %s; there are %d",
				q.Name, q.Level, q.Subject, q.Moderator, len(found))
		}
		var squad int64
		if err := tx.QueryRow(s.ctx, `UPDATE study_squads SET class_id = $2, created_by = $3, moderator_name = $4,
			       moderator_id = $3, rules = $5, chat = 'open' WHERE slug = $1 RETURNING id`,
			q.Slug, found[0].id, found[0].teacher, q.Moderator, classsquads.UsualRules).Scan(&squad); err != nil {
			return fmt.Errorf("the squad %s (the learner suite stores it): %w", q.Name, err)
		}
		if _, err := tx.Exec(s.ctx, `
			INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id)
			SELECT 'active', now(), $2, m.user_id FROM study_squad_members m
			 WHERE m.squad_id = $1 AND NOT EXISTS (SELECT 1 FROM classes_classenrollment e
			                                       WHERE e.enrolled_class_id = $2 AND e.student_id = m.user_id)`, squad, found[0].id); err != nil {
			return fmt.Errorf("the places of %s's members in their class: %w", q.Name, err)
		}
		if q.FromClass != nil {
			return s.squadFromClass(tx, squad, found[0].id, *q.FromClass)
		}
		return nil
	})
}

// checkSquadClasses reads the learner's squads as the learner does.
func (s *seeder) checkSquadClasses(learner int64, sample squadSample) error {
	got, err := s.learnerSquads(learner)
	if err != nil {
		return err
	}
	members := map[string]int{}
	for _, one := range anyList(got["squads"]) {
		q, _ := one.(map[string]any)
		members[asString(q["id"])] = len(anyList(q["members"]))
	}
	discovered := map[string]map[string]any{}
	for _, one := range anyList(got["discover"]) {
		d, _ := one.(map[string]any)
		discovered[asString(d["id"])] = d
	}
	var wrong []string
	for _, d := range sample.Discover {
		if g := discovered[d.Slug]; g == nil || asInt(g["members"]) != d.Members || asInt(g["max"]) != d.Max || g["mine"] != d.Mine ||
			asString(g["level"]) != d.Level || asString(g["subject"]) != d.Subject || asString(g["name"]) != d.Name {
			wrong = append(wrong, fmt.Sprintf("%s is listed as %v", d.Name, g))
		}
	}
	for _, q := range sample.Squads {
		if members[q.Slug] != len(q.Members) {
			wrong = append(wrong, fmt.Sprintf("%s has %d members with a place in its class, the sample %d", q.Name, members[q.Slug], len(q.Members)))
		}
	}
	if len(discovered) != len(sample.Discover) {
		wrong = append(wrong, fmt.Sprintf("the learner's classes hold %d squads, the sample lists %d", len(discovered), len(sample.Discover)))
	}
	if len(wrong) > 0 {
		return fmt.Errorf("the seeded squads are not the sample's: %s", strings.Join(wrong, "; "))
	}
	fmt.Printf("Put the %d sample squads, and %d others, under the design learner's classes; the page's list of squads reads as the sample's.\n", len(sample.Squads), len(sample.others()))
	return nil
}

// squadStandIns are the accounts that stand in for the sample squads' other members (the learner suite makes them).
func (s *seeder) squadStandIns() (map[int64]bool, error) {
	rows, err := s.pool.Query(s.ctx, `SELECT id FROM accounts_user WHERE email LIKE 'squad.%@`+designEmailDomain+`'`)
	if err != nil {
		return nil, fmt.Errorf("the squads' stand-in members: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("the squads' stand-in members: %w", err)
	}
	out := make(map[int64]bool, len(ids))
	for _, id := range ids {
		out[id] = true
	}
	return out, nil
}

// standInsLast keeps the learners in order and moves the squads' stand-ins behind them. The stand-ins join the
// learner's classes for the Squad page only; the other samples were written with the learners the level already had,
// so those are picked first and a stand-in only where the others run out.
func standInsLast(learners []int64, standIns map[int64]bool) []int64 {
	out := make([]int64, 0, len(learners))
	var last []int64
	for _, id := range learners {
		if standIns[id] {
			last = append(last, id)
			continue
		}
		out = append(out, id)
	}
	return append(out, last...)
}

// anyList is a JSON list, or none.
func anyList(v any) []any {
	l, _ := v.([]any)
	return l
}

// learnerSquads asks the API for the learner's squads, behind its own sign-in check. The signing key is made here and
// never leaves this run.
func (s *seeder) learnerSquads(learner int64) (map[string]any, error) {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, fmt.Errorf("a signing key for the squads check: %w", err)
	}
	ids := identity.NewPostgresStore(s.pool)
	tokens := &identity.TokenIssuer{SigningKey: key, AccessTTL: time.Hour, RefreshTTL: time.Hour}
	r := chi.NewRouter()
	learneraccount.NewHandler(s.pool, identity.NewHandler(ids, ids, ids, tokens, false).RequireUser).Mount(r)
	pair, err := tokens.IssuePair(learner)
	if err != nil {
		return nil, fmt.Errorf("sign in for the squads check: %w", err)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/v1/learner/squads/", nil).WithContext(s.ctx)
	req.Header.Set("Authorization", "Bearer "+pair.Access)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		return nil, fmt.Errorf("the learner's squads answered %d: %s", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		return nil, fmt.Errorf("the learner's squads: %w", err)
	}
	return out, nil
}
