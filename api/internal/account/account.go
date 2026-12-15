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
	badSave        = "invalid"
)

// DailyGoals are the minutes a day a learner can aim for; StudyTimes are when they like to study.
var (
	DailyGoals = []int32{15, 30, 45, 60}
	StudyTimes = []string{"before_school", "after_school", "evening", "weekends"}
)

// Account is GET /api/v1/learner/account/. School records are null when the learner has none.
type Account struct {
	FullName         string  `json:"full_name"`
	School           *string `json:"school"`
	LearnerID        *string `json:"learner_id"`
	Guardian         *string `json:"guardian"`
	Phone            *string `json:"phone"`
	DailyGoalMinutes *int32  `json:"daily_goal_minutes"`
	StudyTime        *string `json:"study_time"`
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
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathAccount, h.get)
		r.Put(pathAccount, h.put)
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
	row, err := dbgen.New(h.pool).LearnerAccount(r.Context(), user.ID)
	if err != nil {
		serverError(w, fmt.Errorf("learner account: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusOK, accountOf(row))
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
