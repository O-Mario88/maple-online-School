package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// The app's form has the same limits (mobile/src/features/teacher/squads/squad-forms.ts).
const (
	maxName  = 80
	maxText  = 500
	maxRules = 2000
	squadMin = 2
	squadMax = 12
)

// eastAfrica is where the schools live: a squad's days are days there.
var eastAfrica = time.FixedZone("EAT", 3*60*60)

// Settings is how a squad runs, as its teacher sets it. Dates are YYYY-MM-DD; the end may be "".
type Settings struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Objective   string `json:"objective"`
	Max         int    `json:"max_members"`
	Starts      string `json:"starts_on"`
	Ends        string `json:"ends_on"`
	CoModerator *int64 `json:"co_moderator_id"`
	Rules       string `json:"rules"`
	Files       bool   `json:"allow_files"`
	Video       bool   `json:"allow_video"`
	GroupWork   bool   `json:"allow_group_work"`
}

// Shown is the settings as they are read back, with the co-moderator's name.
type Shown struct {
	Settings
	CoModeratorName string `json:"co_moderator"`
}

// Topic is the topic of the class's curriculum the squad studies.
type Topic struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Setup is what a squad needs before its chat may open (Edwin's list of 24 December 2026), as the server finds it on
// each read. Reporting and permissions hold for every squad of a class: a member's report reaches the class's teacher,
// and only the squad's learners and the people who look after it are served it. Server moderation is whether this API
// takes squad messages at all, each held to the safety rule before it is stored.
type Setup struct {
	ClassActive      bool   `json:"class_active"`
	LearnersVerified bool   `json:"learners_verified"`
	Moderator        string `json:"moderator"`
	RulesSet         bool   `json:"rules_set"`
	Reporting        bool   `json:"reporting"`
	ServerModeration bool   `json:"server_moderation"`
	Permissions      bool   `json:"permissions"`
}

// setup reads the list for a squad with this many learners who are in it and in its class today.
func (s *store) setup(chat squadchat.State, learners int) Setup {
	return Setup{
		ClassActive: chat.ClassActive && !chat.Over, LearnersVerified: learners >= squadMin, Moderator: chat.Moderator,
		RulesSet: chat.RulesSet, Reporting: chat.HasClass, ServerModeration: s.squadChat, Permissions: chat.HasClass,
	}
}

// missing is the first thing still to do before the chat may open, "" when it may.
func (s Setup) missing() string {
	switch {
	case !s.ClassActive:
		return "The class or the squad has ended. Change its last day first."
	case !s.LearnersVerified:
		return fmt.Sprintf("A chat needs at least %d learners who are in the class.", squadMin)
	case !s.RulesSet:
		return "Write the discussion rules first."
	case !s.Reporting, !s.ServerModeration, !s.Permissions:
		return "Squad chat is not switched on for Maple yet."
	case s.Moderator == "":
		return "Assign a moderator first."
	}
	return ""
}

func (s Settings) trimmed() Settings {
	s.Name = strings.Join(strings.Fields(s.Name), " ")
	s.Description, s.Objective, s.Rules = strings.TrimSpace(s.Description), strings.TrimSpace(s.Objective), strings.TrimSpace(s.Rules)
	return s
}

// problem is the first thing wrong with trimmed settings, in the order of the form, or "".
func (s Settings) problem() string {
	long := func(text string, most int) bool { return utf8.RuneCountInString(text) > most }
	starts, startErr := time.Parse(time.DateOnly, s.Starts)
	ends, endErr := time.Parse(time.DateOnly, s.Ends)
	switch {
	case s.Name == "" || long(s.Name, maxName):
		return "Give the squad a name of up to 80 characters."
	case long(s.Description, maxText):
		return "Describe the squad in up to 500 characters."
	case s.Objective == "" || long(s.Objective, maxText):
		return "Say what the squad is for, in up to 500 characters."
	case s.Max < squadMin || s.Max > maxPlaced:
		return fmt.Sprintf("A squad has from %d to %d learners.", squadMin, squadMax)
	case startErr != nil:
		return "Give the day the squad starts."
	case s.Ends != "" && (endErr != nil || !ends.After(starts)):
		return "The squad ends after it starts."
	case s.Rules == "" || long(s.Rules, maxRules):
		return "Write the discussion rules, in up to 2,000 characters."
	}
	return safety.Check(s.Name)
}

// store writes the settings to the squad.
func (s Settings) store(ctx context.Context, tx pgx.Tx, squad int64) error {
	if _, err := tx.Exec(ctx, `
		UPDATE study_squads SET name = $2, description = $3, objective = $4, max_members = $5, starts_on = $6::text::date,
		       ends_on = NULLIF($7, '')::date, co_moderator_id = $8, rules = $9, allow_files = $10, allow_video = $11,
		       allow_group_work = $12
		 WHERE id = $1`, squad, s.Name, s.Description, s.Objective, s.Max, s.Starts, s.Ends, s.CoModerator, s.Rules,
		s.Files, s.Video, s.GroupWork); err != nil {
		return fmt.Errorf("store the squad's settings: %w", err)
	}
	return nil
}

// nameFree refuses a name another running squad of the class has (squad is the one being named, 0 for a new one).
func nameFree(ctx context.Context, tx pgx.Tx, class, squad int64, name string) error {
	var taken bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM study_squads
		WHERE class_id = $1 AND id <> $2 AND ended_at IS NULL AND lower(name) = lower($3))`, class, squad, name).Scan(&taken); err != nil {
		return fmt.Errorf("check the squad's name: %w", err)
	}
	if taken {
		return conflict("There is already a squad called " + name + ".")
	}
	return nil
}

// coModerators are the people of the class's school who may help moderate its squads.
var coModerators = slices.Concat(roles.Teachers, roles.Leaders)

func coModeratorOK(ctx context.Context, tx pgx.Tx, c taught, teacher int64, who *int64) error {
	if who == nil {
		return nil
	}
	var ok bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE user_id = $1 AND institution_id = $2 AND status = 'active' AND role = ANY($3))`, *who, c.school, coModerators).Scan(&ok); err != nil {
		return fmt.Errorf("check the co-moderator: %w", err)
	}
	if !ok || *who == teacher {
		return invalid("Choose another teacher of the school as the co-moderator.")
	}
	return nil
}

// studiesOK refuses a topic that is not the class's subject at its level, and an outcome that is not the topic's.
func studiesOK(ctx context.Context, tx pgx.Tx, class, topic int64, outcomes []int64) error {
	var ofClass bool
	var known int
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM curriculum_topic t
		                 JOIN classes_class c ON c.class_level_id = t.class_level_id
		                 JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id AND i.subject_id = t.subject_id
		                WHERE c.id = $1 AND t.id = $2 AND curriculum_topic_in_use(t.id)),
		       (SELECT count(*)::int FROM curriculum_topiccompetency o WHERE o.topic_id = $2 AND o.id = ANY($3)
		           AND curriculum_outcome_in_use(o.id))`,
		class, topic, outcomes).Scan(&ofClass, &known); err != nil {
		return fmt.Errorf("check what the squad studies: %w", err)
	}
	switch {
	case !ofClass:
		return invalid("Choose the topic the squad studies, from the class's curriculum.")
	case len(outcomes) == 0:
		return invalid("Choose at least one learning outcome.")
	case known != len(outcomes):
		return invalid("Choose learning outcomes of the squad's topic, each once.")
	}
	return nil
}

// purpose reads what the squad is for and how it runs.
func (s *store) purpose(ctx context.Context, sq squadRef, out *Detail) error {
	var chat squadchat.State
	var topic *int64
	var topicName string
	var learners int
	set := &out.Settings
	dest := append(chat.Dest(), &set.Name, &set.Description, &set.Objective, &set.Max, &set.Starts, &set.Ends, &set.CoModerator,
		&set.CoModeratorName, &set.Rules, &set.Files, &set.Video, &set.GroupWork, &topic, &topicName, &learners, &out.Outcomes)
	if err := s.pool.QueryRow(ctx, `
		SELECT `+squadchat.Columns+`, s.name, s.description, s.objective, s.max_members, COALESCE(to_char(s.starts_on, 'YYYY-MM-DD'), ''),
		       COALESCE(to_char(s.ends_on, 'YYYY-MM-DD'), ''), s.co_moderator_id,
		       COALESCE((SELECT co.full_name FROM accounts_user co WHERE co.id = s.co_moderator_id), ''),
		       s.rules, s.allow_files, s.allow_video, s.allow_group_work, t.id, COALESCE(t.name, ''),
		       (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id),
		       COALESCE((SELECT array_agg(o.description ORDER BY o.position, o.id) FROM study_squad_outcomes so
		                   JOIN curriculum_topiccompetency o ON o.id = so.competency_id WHERE so.squad_id = s.id), '{}')::text[]
		  FROM study_squads s
		  JOIN classes_class c ON c.id = s.class_id
		  LEFT JOIN curriculum_topic t ON t.id = s.topic_id
		 WHERE s.id = $1`, sq.id).Scan(dest...); err != nil {
		return fmt.Errorf("read the squad's settings: %w", err)
	}
	out.Name, out.Chat, out.Setup = set.Name, chat.Chat, s.setup(chat, learners)
	if topic != nil {
		out.Topic = &Topic{ID: *topic, Name: topicName}
	}
	return nil
}

// saveSettings is the class's teacher changing how one of its squads runs.
func (h *Handler) saveSettings(w http.ResponseWriter, r *http.Request) {
	var in Settings
	h.run(w, r, &in, "Send the squad's settings.", func(ctx context.Context, tx pgx.Tx, sq squadRef, c taught, teacher int64) error {
		set := in.trimmed()
		if why := set.problem(); why != "" {
			return invalid(why)
		}
		if err := nameFree(ctx, tx, c.class, sq.id, set.Name); err != nil {
			return err
		}
		if err := coModeratorOK(ctx, tx, c, teacher, set.CoModerator); err != nil {
			return err
		}
		var learners, most int
		if err := tx.QueryRow(ctx, `SELECT (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id), s.max_members
			FROM study_squads s WHERE s.id = $1`, sq.id).Scan(&learners, &most); err != nil {
			return fmt.Errorf("count the squad's learners: %w", err)
		}
		// A squad that was already larger than a new one may be keeps its size.
		if set.Max > max(squadMax, most) {
			return invalid(fmt.Sprintf("A squad has from %d to %d learners.", squadMin, squadMax))
		}
		if set.Max < learners {
			return invalid(fmt.Sprintf("The squad has %d learners. Its maximum can't be less.", learners))
		}
		if err := set.store(ctx, tx, sq.id); err != nil {
			return err
		}
		if err := (event{kind: "settings_changed"}).write(ctx, tx, sq.id, teacher); err != nil {
			return err
		}
		return record(ctx, tx, sq, teacher, "Changed a study squad's settings", c.title+" · "+set.Name)
	})
}

// run does one of the things only the class's teacher does to a squad, in one transaction, and answers with the
// squad as it then is. in is where the request's body goes; nil for none.
func (h *Handler) run(w http.ResponseWriter, r *http.Request, in any, ask string, do func(ctx context.Context, tx pgx.Tx, sq squadRef, c taught, teacher int64) error) {
	squad, ok := pathID(r, "squad")
	if !ok {
		notFound(w)
		return
	}
	if in != nil {
		if err := httpx.DecodeJSON(r, in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", ask)
			return
		}
	}
	teacher := callerOf(r)
	var sq squadRef
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		var c taught
		var err error
		if sq, c, err = teachersSquad(r.Context(), tx, squad, teacher); err != nil {
			return err
		}
		return do(r.Context(), tx, sq, c, teacher)
	})
	if errors.Is(err, errNotFound) {
		notFound(w)
		return
	}
	var out Detail
	if err == nil {
		out, err = h.store.detail(r.Context(), sq, callerOf(r))
	}
	h.made(w, http.StatusOK, out, err)
}
