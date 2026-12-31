package classsquads

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// lookedAfterEver is the squads a person ($1) looks after or looked after until they ended: those of the classes they
// teach, those of every class at a school they lead ($2 is the leaders' roles), and those a teacher made them the
// co-moderator of, while they work at the school.
const lookedAfterEver = `
	  FROM study_squads s
	  JOIN classes_class c ON c.id = s.class_id
	 WHERE (c.teacher_id = $1 OR EXISTS (
	          SELECT 1 FROM institutions_institutionmembership m
	           WHERE m.user_id = $1 AND m.institution_id = c.institution_id AND m.status = 'active'
	             AND (m.role = ANY($2) OR s.co_moderator_id = $1)))`

// lookedAfterBy is those of them that have not ended.
const lookedAfterBy = lookedAfterEver + ` AND s.ended_at IS NULL`

// squadRef is a squad the caller looks after, with what a change to it needs.
type squadRef struct {
	id, class, school int64
	slug, name, title string
	subject           string
}

// changeFunc is one thing staff do to a squad: sq is the squad, staff who does it, id the message, learner or report
// and words the reason or answer.
type changeFunc func(ctx context.Context, sq squadRef, staff, id int64, words string) error

type store struct {
	pool *pgxpool.Pool
	// squadChat is whether this API was started with squad chat on (see WithSquadChat).
	squadChat bool
}

// standing is a message (g) the squad can read.
const standing = `g.removed_at IS NULL AND g.held_at IS NULL`

func (s *store) list(ctx context.Context, staff int64) ([]Squad, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT s.id, s.slug, s.name, s.subject, c.id, c.title,
		       COALESCE((SELECT t.name FROM curriculum_topic t WHERE t.id = s.topic_id), ''),
		       (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id),
		       (SELECT count(*)::int FROM study_squad_messages g WHERE g.squad_id = s.id AND g.removed_at IS NULL),
		       (SELECT count(*)::int FROM study_squad_cases k WHERE k.squad_id = s.id AND k.decided_at IS NULL AND `+notOwn+`),
		       (SELECT count(*)::int FROM study_squad_messages g WHERE g.squad_id = s.id AND g.kind = 'question' AND g.answered_at IS NULL AND `+standing+`),
		       (SELECT count(*)::int FROM study_squad_messages g WHERE g.squad_id = s.id AND `+standing+` AND `+squadchat.Disputed+`),
		       (SELECT jsonb_build_object('id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'way', e.way) FROM study_squad_sessions e
		         WHERE e.squad_id = s.id AND e.status = 'planned' AND e.starts_at IS NOT NULL AND e.ends_at > now() ORDER BY e.starts_at, e.id LIMIT 1),
		       `+squadchat.Columns+
		lookedAfterBy+` ORDER BY c.title, s.id`, staff, roles.Leaders)
	if err != nil {
		return nil, fmt.Errorf("list squads: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Squad, error) {
		var q Squad
		var chat squadchat.State
		err := r.Scan(append([]any{&q.ID, &q.Slug, &q.Name, &q.Subject, &q.Class, &q.ClassTitle, &q.Topic, &q.Members, &q.Messages, &q.OpenCases,
			&q.Questions, &q.Disputes, &q.Next}, chat.Dest()...)...)
		q.Chat, q.Setup, q.People = chat.Chat, s.setup(chat, q.Members), []Face{}
		return q, err
	})
	if err != nil {
		return nil, fmt.Errorf("list squads: %w", err)
	}
	return s.withPeople(ctx, out)
}

// withPeople adds to each squad the learners who are in it today, in the squad's own order.
func (s *store) withPeople(ctx context.Context, squads []Squad) ([]Squad, error) {
	at, ids := make(map[int64]int, len(squads)), make([]int64, len(squads))
	for i, q := range squads {
		at[q.ID], ids[i] = i, q.ID
	}
	rows, err := s.pool.Query(ctx, `SELECT squad_id, user_id, display_name, avatar_asset FROM study_squad_standing_members
		WHERE squad_id = ANY($1) ORDER BY squad_id, sort_order, user_id`, ids)
	if err != nil {
		return nil, fmt.Errorf("read the squads' learners: %w", err)
	}
	var squad int64
	var f Face
	if _, err := pgx.ForEachRow(rows, []any{&squad, &f.Learner, &f.Name, &f.Photo}, func() error {
		squads[at[squad]].People = append(squads[at[squad]].People, f)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read the squads' learners: %w", err)
	}
	return squads, nil
}

// lookedAfter is the squad with this id when staff looks after it, or errNotFound. everLookedAfter finds an ended
// one too.
func (s *store) lookedAfter(ctx context.Context, staff, squad int64) (squadRef, error) {
	return squadIn(ctx, s.pool, lookedAfterBy, staff, squad)
}

func everLookedAfter(ctx context.Context, db dbgen.DBTX, staff, squad int64) (squadRef, error) {
	return squadIn(ctx, db, lookedAfterEver, staff, squad)
}

func squadIn(ctx context.Context, db dbgen.DBTX, scope string, staff, squad int64) (squadRef, error) {
	var q squadRef
	err := db.QueryRow(ctx, `SELECT s.id, s.slug, s.name, s.subject, c.id, c.title, c.institution_id`+scope+` AND s.id = $3`,
		staff, roles.Leaders, squad).Scan(&q.id, &q.slug, &q.name, &q.subject, &q.class, &q.title, &q.school)
	if errors.Is(err, pgx.ErrNoRows) {
		return squadRef{}, errNotFound
	}
	if err != nil {
		return squadRef{}, fmt.Errorf("find squad: %w", err)
	}
	return q, nil
}

func (s *store) detail(ctx context.Context, sq squadRef, reader int64) (Detail, error) {
	out := Detail{ID: sq.id, Slug: sq.slug, Name: sq.name, Subject: sq.subject, Class: sq.class, ClassTitle: sq.title}
	if err := s.purpose(ctx, sq, &out); err != nil {
		return Detail{}, err
	}
	var err error
	if out.Members, err = s.members(ctx, sq); err != nil {
		return Detail{}, err
	}
	if out.Messages, err = s.messages(ctx, sq.id, reader); err != nil {
		return Detail{}, err
	}
	return out, nil
}

// removal is a Removal when at is set.
func removal(at *time.Time, by, reason string) *Removal {
	if at == nil {
		return nil
	}
	return &Removal{At: *at, By: by, Reason: reason}
}

func (s *store) members(ctx context.Context, sq squadRef) ([]Member, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT m.user_id, COALESCE(NULLIF(u.full_name, ''), m.display_name), m.joined_at,
		       EXISTS (SELECT 1 FROM classes_classenrollment e
		                WHERE e.enrolled_class_id = $2 AND e.student_id = m.user_id AND e.status = 'active'),
		       m.avatar_asset, m.role,
		       COALESCE(CASE WHEN m.muted_until >= (now() AT TIME ZONE 'Africa/Kampala')::date THEN to_char(m.muted_until, 'YYYY-MM-DD') END, ''),
		       m.removed_at, COALESCE(rb.full_name, ''), m.removed_reason
		  FROM study_squad_members m
		  JOIN accounts_user u ON u.id = m.user_id
		  LEFT JOIN accounts_user rb ON rb.id = m.removed_by
		 WHERE m.squad_id = $1 ORDER BY m.sort_order, m.user_id`, sq.id, sq.class)
	if err != nil {
		return nil, fmt.Errorf("read members: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Member, error) {
		var m Member
		var at *time.Time
		var by, reason string
		err := r.Scan(&m.Learner, &m.Name, &m.Joined, &m.InClass, &m.Photo, &m.Role, &m.Muted, &at, &by, &reason)
		m.Removed = removal(at, by, reason)
		return m, err
	})
	if err != nil {
		return nil, fmt.Errorf("read members: %w", err)
	}
	return out, nil
}

// messages are the squad's latest messages, oldest first, with the ones taken out. Why somebody else took out what
// the reader wrote as staff is not said: a learner may have reported it.
func (s *store) messages(ctx context.Context, squad, reader int64) ([]Message, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT * FROM (
		  SELECT g.id, g.sender_user_id, COALESCE(NULLIF(u.full_name, ''), mm.display_name, g.sender_key) AS name,
		         COALESCE(NULLIF(mm.avatar_asset, ''), $4 || NULLIF(u.photo_key, ''), '') AS photo, g.created_at, g.body, g.activity_id, g.from_staff,
		         `+stateOf+` AS state, g.pinned_at IS NOT NULL AS pinned, g.verified_at IS NOT NULL AS verified, g.correction, g.removed_at, COALESCE(rb.full_name, '') AS removed_by,
		         CASE WHEN g.from_staff AND g.sender_user_id = $3 AND g.removed_by IS DISTINCT FROM $3 THEN '' ELSE g.removed_reason END AS reason, `+squadchat.ThreadColumns+`
		    FROM study_squad_messages g
		    LEFT JOIN accounts_user u ON u.id = g.sender_user_id
		    LEFT JOIN study_squad_members mm ON mm.squad_id = g.squad_id AND mm.member_key = g.sender_key
		    LEFT JOIN accounts_user rb ON rb.id = g.removed_by
		   WHERE g.squad_id = $1 ORDER BY g.id DESC LIMIT $2) latest
		ORDER BY id`, squad, messagesShown, reader, site.AssetPrefix)
	if err != nil {
		return nil, fmt.Errorf("read messages: %w", err)
	}
	var ids []int64
	var threads []squadchat.Thread
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Message, error) {
		var m Message
		var t squadchat.Thread
		var at *time.Time
		var by, reason string
		err := r.Scan(append([]any{&m.ID, &m.Learner, &m.Name, &m.Photo, &m.Sent, &m.Text, &m.Activity, &m.Staff, &m.State, &m.Pinned, &m.Verified,
			&m.Correction, &at, &by, &reason}, t.Dest()...)...)
		m.Removed = removal(at, by, reason)
		ids, threads = append(ids, m.ID), append(threads, t)
		return m, err
	})
	if err != nil {
		return nil, fmt.Errorf("read messages: %w", err)
	}
	parts, err := squadchat.Parts(ctx, s.pool, squad, ids, threads, func(message int64) string { return messageFilePath(squad, message) })
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Part = parts[i]
	}
	return out, nil
}

// change makes one change to a squad and writes it to the school's activity log in the same transaction. apply is
// the UPDATE: it returns no row when the thing is already as asked. exists says whether the thing is in the squad at
// all, so a second ask changes and records nothing while a wrong id is Not found. The log names the class and the
// id only: no learner's name, no message and none of the words staff gave. What happened, with those words, goes to
// the squad's own log.
func (s *store) change(ctx context.Context, sq squadRef, staff int64, action, thing string, id int64, e event, apply, exists string, args ...any) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var changed int64
		err := tx.QueryRow(ctx, apply, args...).Scan(&changed)
		if errors.Is(err, pgx.ErrNoRows) {
			var there bool
			if err := tx.QueryRow(ctx, exists, sq.id, id).Scan(&there); err != nil {
				return fmt.Errorf("%s: %w", action, err)
			}
			if !there {
				return errNotFound
			}
			return nil
		}
		if err != nil {
			return fmt.Errorf("%s: %w", action, err)
		}
		if e.kind == "member_added" {
			if err := roomFor(ctx, tx, sq); err != nil {
				return err
			}
		}
		if err := e.write(ctx, tx, sq.id, staff); err != nil {
			return err
		}
		return schoolperm.RecordIn(ctx, tx, schoolperm.Entry{School: sq.school, User: staff, Kind: "records", Action: action,
			Detail: fmt.Sprintf("%s · %s %d", sq.title, thing, id)})
	})
}

func (s *store) removeMember(ctx context.Context, sq squadRef, staff, learner int64, reason string) error {
	return s.change(ctx, sq, staff, "Removed a learner from a study squad", "learner", learner, event{kind: "member_removed", learner: learner, reason: reason}, `
		UPDATE study_squad_members SET removed_at = now(), removed_by = $3, removed_reason = $4
		 WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NULL RETURNING user_id`,
		`SELECT EXISTS (SELECT 1 FROM study_squad_members WHERE squad_id = $1 AND user_id = $2)`, sq.id, learner, staff, reason)
}

func (s *store) restoreMember(ctx context.Context, sq squadRef, staff, learner int64, _ string) error {
	return s.change(ctx, sq, staff, "Put a learner back in a study squad", "learner", learner, event{kind: "member_added", learner: learner}, `
		UPDATE study_squad_members SET removed_at = NULL, removed_by = NULL, removed_reason = ''
		 WHERE squad_id = $1 AND user_id = $2 AND removed_at IS NOT NULL RETURNING user_id`,
		`SELECT EXISTS (SELECT 1 FROM study_squad_members WHERE squad_id = $1 AND user_id = $2)`, sq.id, learner)
}

// report stores what a member reports (message 0 is the squad itself) and tells the squad's moderators that
// there is something to read; the notice carries neither the report nor the message. A report of what staff wrote goes
// to the school's safeguarding leads instead, and its writer is not told. A member's second report of the same thing
// while the first is open is the first: it returns that id and created false. told is whether there is somebody to
// tell.
func (s *store) report(ctx context.Context, reporter int64, slug string, message int64, reason string) (id int64, created, told bool, err error) {
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var squad, teacher, school, author int64
		var title string
		err := tx.QueryRow(ctx, `
			SELECT s.id, COALESCE(c.teacher_id, 0), COALESCE(c.title, ''), COALESCE(c.institution_id, 0)
			  FROM study_squads s
			  JOIN study_squad_standing_members m ON m.squad_id = s.id AND m.user_id = $2
			  LEFT JOIN classes_class c ON c.id = s.class_id
			 WHERE s.slug = $1 FOR UPDATE OF s`, slug, reporter).Scan(&squad, &teacher, &title, &school)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotMember
		}
		if err != nil {
			return fmt.Errorf("find the reporter's squad: %w", err)
		}
		told = teacher != 0
		var about *int64
		if message != 0 {
			err := tx.QueryRow(ctx, `SELECT CASE WHEN from_staff THEN COALESCE(sender_user_id, 0) ELSE 0 END FROM study_squad_messages
				WHERE squad_id = $1 AND id = $2 AND removed_at IS NULL AND held_at IS NULL`, squad, message).Scan(&author)
			if errors.Is(err, pgx.ErrNoRows) {
				return errNotFound
			}
			if err != nil {
				return fmt.Errorf("find the reported message: %w", err)
			}
			about = &message
		}
		var leads []int64
		if author != 0 {
			if leads, err = leadsOf(ctx, tx, school, author); err != nil {
				return err
			}
			told = len(leads) > 0
		}
		err = tx.QueryRow(ctx, `SELECT id FROM study_squad_reports
			WHERE squad_id = $1 AND reporter_id = $2 AND message_id IS NOT DISTINCT FROM $3 AND resolved_at IS NULL
			ORDER BY id LIMIT 1`, squad, reporter, about).Scan(&id)
		if err == nil {
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("find an open report: %w", err)
		}
		inCase, err := squadchat.OpenCase(ctx, tx, squad, about, squadchat.CaseReport)
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `INSERT INTO study_squad_reports (squad_id, reporter_id, message_id, reason, case_id)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`, squad, reporter, about, reason, inCase).Scan(&id); err != nil {
			return fmt.Errorf("store the report: %w", err)
		}
		created = true
		if !told {
			return nil
		}
		if author != 0 {
			if _, err := tx.Exec(ctx, `UPDATE study_squad_cases SET escalated_at = COALESCE(escalated_at, now()) WHERE id = $1`, inCase); err != nil {
				return fmt.Errorf("send the report to the safeguarding leads: %w", err)
			}
			return tellLeads(ctx, tx, leads, title+": a learner has reported a message that staff wrote.")
		}
		_, err = squadchat.TellModerators(ctx, tx, squad, "A learner reported a problem in a study squad",
			title+": a member of the class's study squad has asked you to look at something.")
		return err
	})
	return id, created, told, err
}
