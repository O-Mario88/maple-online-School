// Package account serves a learner's account page (/learn/account): what their school's records say
// about them, read-only, and the name and study preferences they set themselves. Their curriculum,
// class and subjects are their set-up (internal/curriculum/setup.go).
package account

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	learnerRole = "student"
	minName     = 2
	maxName     = 255
	phoneShown  = 3
	phoneHidden = "••••"
	phoneMiddle = "•••"
	// An international number's national part, after its country code (Uganda's is 9 digits).
	nationalDigits = 9
	pathAccount    = "/api/v1/learner/account/"
	pathSettings   = pathAccount + "settings/"
	badSave        = "invalid"
)

// DailyGoals are the minutes a day a learner can aim for; StudyTimes are when they like to study.
var (
	DailyGoals = []int32{15, 30, 45, 60}
	StudyTimes = []string{"before_school", "after_school", "evening", "weekends"}
)

// Account is GET /api/v1/learner/account/. School records are null when the learner has none.
type Account struct {
	FullName         string   `json:"full_name"`
	School           *string  `json:"school"`
	LearnerID        *string  `json:"learner_id"`
	Guardian         *string  `json:"guardian"`
	Phone            *string  `json:"phone"`
	DailyGoalMinutes *int32   `json:"daily_goal_minutes"`
	StudyTime        *string  `json:"study_time"`
	Settings         Settings `json:"settings"`
}

// Settings are the learner's switches. Every one is sent when they are saved.
type Settings struct {
	LowData           bool `json:"low_data"`
	WifiOnlyDownloads bool `json:"wifi_only_downloads"`
	StudyReminders    bool `json:"study_reminders"`
	SquadLeaderboard  bool `json:"squad_leaderboard"`
	SmsFromTeachers   bool `json:"sms_from_teachers"`
}

// settingsIn is a save: a missing switch is nil, so it can be refused rather than read as off.
type settingsIn struct {
	LowData           *bool `json:"low_data"`
	WifiOnlyDownloads *bool `json:"wifi_only_downloads"`
	StudyReminders    *bool `json:"study_reminders"`
	SquadLeaderboard  *bool `json:"squad_leaderboard"`
	SmsFromTeachers   *bool `json:"sms_from_teachers"`
}

// Changes is PUT /api/v1/learner/account/: what the learner sets themselves. The daily goal and study
// time come together, or are both left null to save only the name.
type Changes struct {
	FullName         string  `json:"full_name"`
	DailyGoalMinutes *int32  `json:"daily_goal_minutes"`
	StudyTime        *string `json:"study_time"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	// squadChat is whether learners may write in a study squad at all; off until WithSquadChat turns it on.
	squadChat bool
	// testPayments is whether money is simulated here; off until WithTestPayments turns it on.
	testPayments bool
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

// WithSquadChat opens (or keeps closed) the chat of study squads. It starts closed: a squad's chat is children
// writing to each other, so it opens only where the people who look after a squad can read it.
func (h *Handler) WithSquadChat(open bool) *Handler {
	h.squadChat = open
	return h
}

// WithTestPayments lets the shared checkout finish without a provider, where every payment is simulated. Elsewhere it
// refuses: it asks nobody for the money, so it must not say that it came.
func (h *Handler) WithTestPayments(on bool) *Handler {
	h.testPayments = on
	return h
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathAccount, h.get)
		r.Put(pathAccount, h.put)
		r.Put(pathSettings, h.putSettings)
	})
	h.mountSharedPages(r)
	h.mountLearnerRecords(r)
	h.mountSidebarNavigation(r)
}

func orNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// maskPhone hides the middle of a phone: an international number keeps its country code, first and last digits
// ("+256 772 ••• 418"), any other its last digits ("•••• 418"); nil without a phone.
func maskPhone(phone string) *string {
	digits := strings.Map(func(r rune) rune {
		if unicode.IsDigit(r) {
			return r
		}
		return -1
	}, phone)
	if len(digits) <= phoneShown {
		return nil
	}
	last := digits[len(digits)-phoneShown:]
	if strings.HasPrefix(strings.TrimSpace(phone), "+") && len(digits) > nationalDigits {
		national := digits[len(digits)-nationalDigits:]
		shown := "+" + digits[:len(digits)-nationalDigits] + " " + national[:phoneShown] + " " + phoneMiddle + " " + last
		return &shown
	}
	shown := phoneHidden + " " + last
	return &shown
}

// relationshipNames are how a family calls the guardians the records name by relationship.
var relationshipNames = map[string]string{"mother": "Mum", "father": "Dad"}

// guardianLine names the learner's approved guardian with their relationship, as the account shows it.
func guardianLine(name, relationship string) string {
	if relationship != "" {
		called, ok := relationshipNames[strings.ToLower(relationship)]
		if !ok {
			called = strings.ToUpper(relationship[:1]) + relationship[1:]
		}
		name += " (" + called + ")"
	}
	return name + " · approved"
}

func accountOf(row dbgen.LearnerAccountRow) Account {
	a := Account{FullName: row.FullName, School: orNil(row.School), LearnerID: orNil(row.LearnerID), Phone: maskPhone(row.Phone)}
	if row.GuardianName != "" {
		g := guardianLine(row.GuardianName, row.GuardianRelationship)
		a.Guardian = &g
	}
	if row.DailyGoalMinutes.Valid {
		a.DailyGoalMinutes = &row.DailyGoalMinutes.Int32
	}
	if row.StudyTime.Valid {
		a.StudyTime = &row.StudyTime.String
	}
	return a
}

// learner is the signed-in learner, or false after answering 403 for anyone else.
func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only learners have a learner account.")
		return identity.User{}, false
	}
	return user, true
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	q := dbgen.New(h.pool)
	row, err := q.LearnerAccount(r.Context(), user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("learner account: %w", err))
		return
	}
	set, err := q.LearnerSettings(r.Context(), user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("learner settings: %w", err))
		return
	}
	a := accountOf(row)
	a.Settings = Settings(set)
	httpx.WriteJSON(w, http.StatusOK, a)
}

func (h *Handler) putSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in settingsIn
	err := httpx.DecodeJSON(r, &in)
	if err != nil || in.LowData == nil || in.WifiOnlyDownloads == nil || in.StudyReminders == nil || in.SquadLeaderboard == nil || in.SmsFromTeachers == nil {
		httpx.WriteError(w, http.StatusBadRequest, badSave, "Send every switch: low_data, wifi_only_downloads, study_reminders, squad_leaderboard and sms_from_teachers.")
		return
	}
	err = dbgen.New(h.pool).SaveLearnerSettings(r.Context(), dbgen.SaveLearnerSettingsParams{
		AccountID: user.ID, LowData: *in.LowData, WifiOnlyDownloads: *in.WifiOnlyDownloads,
		StudyReminders: *in.StudyReminders, SquadLeaderboard: *in.SquadLeaderboard, SmsFromTeachers: *in.SmsFromTeachers,
	})
	if err != nil {
		serverError(w, fmt.Errorf("save learner settings: %w", err))
		return
	}
	h.get(w, r)
}

// check returns the problem with a save, or "" when it can be saved.
func check(c Changes) string {
	switch n := utf8.RuneCountInString(c.FullName); {
	case n < minName || n > maxName:
		return "Your name needs 2 to 255 letters."
	case c.DailyGoalMinutes == nil && c.StudyTime == nil:
		return ""
	case c.DailyGoalMinutes == nil || !slices.Contains(DailyGoals, *c.DailyGoalMinutes):
		return "Choose a daily goal of 15, 30, 45 or 60 minutes."
	case c.StudyTime == nil || !slices.Contains(StudyTimes, *c.StudyTime):
		return "Choose when you like to study."
	}
	return ""
}

func (h *Handler) put(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	var in Changes
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, badSave, "Send full_name, daily_goal_minutes and study_time.")
		return
	}
	in.FullName = strings.TrimSpace(in.FullName)
	if problem := check(in); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, badSave, problem)
		return
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := q.SaveAccountName(r.Context(), dbgen.SaveAccountNameParams{ID: user.ID, FullName: in.FullName}); err != nil {
			return fmt.Errorf("name: %w", err)
		}
		if in.DailyGoalMinutes == nil {
			return nil
		}
		return q.SaveLearnerPreferences(r.Context(), dbgen.SaveLearnerPreferencesParams{AccountID: user.ID, DailyGoalMinutes: *in.DailyGoalMinutes, StudyTime: *in.StudyTime})
	})
	if err != nil {
		serverError(w, fmt.Errorf("save learner account: %w", err))
		return
	}
	h.get(w, r)
}

func serverError(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("account", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
