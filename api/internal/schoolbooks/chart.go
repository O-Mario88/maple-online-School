package schoolbooks

import (
	"context"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxName        = 120
	maxSub         = 80
	maxDescription = 500
	maxOpening     = 1_000_000_000_000_000
)

var codeShape = regexp.MustCompile(`^[1-6][0-9]{3}$`)

// codeRanges: 1xxx assets, 2xxx liabilities, 3xxx equity, 4xxx income, 5xxx–6xxx expenses.
var codeRanges = map[string][2]int{
	"asset": {1000, 1999}, "liability": {2000, 2999}, "equity": {3000, 3999}, "income": {4000, 4999}, "expense": {5000, 6999},
}

type accountOut struct {
	ID           int64     `json:"id"`
	Code         string    `json:"code"`
	Name         string    `json:"name"`
	Type         string    `json:"type"`
	Sub          string    `json:"sub"`
	Status       string    `json:"status"`
	Parent       *string   `json:"parent"`
	Description  string    `json:"description"`
	IsBank       bool      `json:"is_bank"`
	Role         string    `json:"role"`
	OpeningMinor int64     `json:"opening_minor"`
	BalanceMinor int64     `json:"balance_minor"`
	Used         bool      `json:"used"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	CreatedBy    string    `json:"created_by"`
}

type groupOut struct {
	Type string `json:"type"`
	Name string `json:"name"`
}

type activityOut struct {
	Line    string    `json:"line"`
	Actor   string    `json:"actor"`
	At      time.Time `json:"at"`
	Account string    `json:"account"` // the account's code; empty for the chart as a whole or a deleted account
}

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// chart lists the school's accounts with their balances, the sub-categories it has named, and the latest changes.
func (h *Handler) chart(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	ctx := r.Context()
	if err := h.q.EnsureSchoolAccounts(ctx, school); err != nil {
		serverError(w, "default accounts", err)
		return
	}
	params := dbgen.ChartAccountsParams{SchoolID: school}
	if day := r.URL.Query().Get("as_of"); day != "" {
		at, err := time.Parse(dateLayout, day)
		if err != nil {
			badRequest(w, "as_of is a day, like 2026-12-31.")
			return
		}
		params.AsOf = pgtype.Date{Time: at, Valid: true}
	}
	rows, err := h.q.ChartAccounts(ctx, params)
	if err != nil {
		serverError(w, "chart", err)
		return
	}
	groups, err := h.q.AccountGroups(ctx, school)
	if err != nil {
		serverError(w, "groups", err)
		return
	}
	log, err := h.q.AccountLog(ctx, school)
	if err != nil {
		serverError(w, "activity", err)
		return
	}
	out := struct {
		Accounts []accountOut  `json:"accounts"`
		Groups   []groupOut    `json:"groups"`
		Activity []activityOut `json:"activity"`
	}{Accounts: make([]accountOut, 0, len(rows)), Groups: make([]groupOut, 0, len(groups)), Activity: make([]activityOut, 0, len(log))}
	for _, a := range rows {
		out.Accounts = append(out.Accounts, accountOut{
			ID: a.ID, Code: a.Code, Name: a.Name, Type: a.Kind, Sub: a.Sub, Status: a.Status, Parent: optional(a.Parent),
			Description: a.Description, IsBank: a.IsBank, Role: a.Role, OpeningMinor: a.OpeningMinor,
			BalanceMinor: balance(a.Kind, a.OpeningMinor, a.DebitMinor, a.CreditMinor), Used: a.Used,
			CreatedAt: a.CreatedAt.Time, UpdatedAt: a.UpdatedAt.Time, CreatedBy: a.CreatedBy,
		})
	}
	for _, g := range groups {
		out.Groups = append(out.Groups, groupOut{Type: g.Kind, Name: g.Name})
	}
	for _, l := range log {
		out.Activity = append(out.Activity, activityOut{Line: l.Line, Actor: l.Actor, At: l.At.Time, Account: l.Account})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

type accountRequest struct {
	Code         string `json:"code"`
	Name         string `json:"name"`
	Type         string `json:"type"`
	Sub          string `json:"sub"`
	Parent       string `json:"parent"`
	Description  string `json:"description"`
	OpeningMinor int64  `json:"opening_minor"`
	IsBank       bool   `json:"is_bank"`
}

func checkCode(code, kind string) string {
	span, ok := codeRanges[kind]
	if !ok {
		return "Choose the account's type: asset, liability, equity, income or expense."
	}
	n, err := strconv.Atoi(code)
	if !codeShape.MatchString(code) || err != nil || n < span[0] || n > span[1] {
		return fmt.Sprintf("A %s account's code is a number from %d to %d.", kind, span[0], span[1])
	}
	return ""
}

func checkWords(name, sub, description string) string {
	switch {
	case name == "" || len(name) > maxName:
		return "Give the account a name of up to 120 characters."
	case sub == "" || len(sub) > maxSub:
		return "File the account under a sub-category of up to 80 characters."
	case len(description) > maxDescription:
		return "Keep the description to 500 characters."
	}
	return ""
}

// parentFor finds the parent account by its code: one of the school's accounts of the same type.
func parentFor(ctx context.Context, q *dbgen.Queries, school int64, code, kind string) (pgtype.Int8, string) {
	if code == "" {
		return pgtype.Int8{}, ""
	}
	p, err := q.AccountByCode(ctx, dbgen.AccountByCodeParams{SchoolID: school, Code: code})
	if err != nil || p.Kind != kind {
		return pgtype.Int8{}, "The parent must be one of the school's " + kind + " accounts."
	}
	return pgtype.Int8{Int64: p.ID, Valid: true}, ""
}

// checkNew validates an account to add; the parent is looked up through q so an import sees its own earlier rows.
func checkNew(ctx context.Context, q *dbgen.Queries, school int64, in *accountRequest) (pgtype.Int8, string) {
	in.Code, in.Name, in.Sub, in.Description = strings.TrimSpace(in.Code), strings.TrimSpace(in.Name), strings.TrimSpace(in.Sub), strings.TrimSpace(in.Description)
	in.Parent = strings.TrimSpace(in.Parent)
	if msg := checkCode(in.Code, in.Type) + checkWords(in.Name, in.Sub, in.Description); msg != "" {
		return pgtype.Int8{}, msg
	}
	if in.OpeningMinor < 0 || in.OpeningMinor > maxOpening {
		return pgtype.Int8{}, "The balance brought forward is an amount of zero or more."
	}
	return parentFor(ctx, q, school, in.Parent, in.Type)
}

// insertAccount adds a checked account; ok is false when the code is taken.
func insertAccount(ctx context.Context, q *dbgen.Queries, school int64, in accountRequest, parent, by pgtype.Int8) (int64, bool, error) {
	id, err := q.CreateBookAccount(ctx, dbgen.CreateBookAccountParams{
		SchoolID: school, Code: in.Code, Name: in.Name, Kind: in.Type, Sub: in.Sub, ParentID: parent,
		Description: in.Description, OpeningMinor: in.OpeningMinor, IsBank: in.IsBank, CreatedBy: by,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("add account: %w", err)
	}
	return id, true, nil
}

func (h *Handler) addAccount(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	var in accountRequest
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the account's code, name, type and sub-category.")
		return
	}
	parent, msg := checkNew(r.Context(), h.q, school, &in)
	if msg != "" {
		badRequest(w, msg)
		return
	}
	id, added, err := insertAccount(r.Context(), h.q, school, in, parent, actor(r))
	if err != nil {
		serverError(w, "add account", err)
		return
	}
	if !added {
		conflict(w, "The school already has an account "+in.Code+".")
		return
	}
	h.logChange(r, school, id, "added "+in.Code+" "+in.Name)
	h.record(r, school, "account_created", "account", id, in.Code, nil, map[string]any{"code": in.Code, "name": in.Name, "type": in.Type, "sub": in.Sub, "opening_minor": in.OpeningMinor})
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id": id, "code": in.Code, "name": in.Name, "type": in.Type, "sub": in.Sub, "parent": optional(in.Parent),
		"description": in.Description, "status": "active", "opening_minor": in.OpeningMinor,
	})
}

type accountEdit struct {
	Name        *string `json:"name"`
	Sub         *string `json:"sub"`
	Parent      *string `json:"parent"`
	Description *string `json:"description"`
	Status      *string `json:"status"`
}

func (h *Handler) editAccount(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var in accountEdit
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send what to change: name, sub-category, parent, description or status.")
		return
	}
	a, err := h.q.SchoolAccount(r.Context(), dbgen.SchoolAccountParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "account", err)
		return
	}
	next := dbgen.UpdateBookAccountParams{SchoolID: school, ID: id, Name: a.Name, Sub: a.Sub, ParentID: a.ParentID, Description: a.Description, Status: a.Status}
	if in.Name != nil {
		next.Name = strings.TrimSpace(*in.Name)
	}
	if in.Sub != nil {
		next.Sub = strings.TrimSpace(*in.Sub)
	}
	if in.Description != nil {
		next.Description = strings.TrimSpace(*in.Description)
	}
	if msg := checkWords(next.Name, next.Sub, next.Description); msg != "" {
		badRequest(w, msg)
		return
	}
	if in.Status != nil {
		if *in.Status != "active" && *in.Status != "inactive" {
			badRequest(w, "An account is active or inactive.")
			return
		}
		if *in.Status == "inactive" && a.Role != "" {
			conflict(w, a.Code+" takes the school's fees and payments, so it stays active.")
			return
		}
		next.Status = *in.Status
	}
	if in.Parent != nil {
		parent, msg := parentFor(r.Context(), h.q, school, strings.TrimSpace(*in.Parent), a.Kind)
		if msg == "" && parent.Valid && h.below(r.Context(), school, parent.Int64, id) {
			msg = "An account can't sit under itself or one of its own sub-accounts."
		}
		if msg != "" {
			badRequest(w, msg)
			return
		}
		next.ParentID = parent
	}
	if err := h.q.UpdateBookAccount(r.Context(), next); err != nil {
		serverError(w, "edit account", err)
		return
	}
	switch {
	case next.Status != a.Status && next.Status == "inactive":
		h.logChange(r, school, id, "deactivated "+a.Code)
	case next.Status != a.Status:
		h.logChange(r, school, id, "reactivated "+a.Code)
	}
	if next.Name != a.Name || next.Sub != a.Sub || next.Description != a.Description || next.ParentID != a.ParentID {
		h.logChange(r, school, id, "edited "+a.Code)
	}
	h.record(r, school, "account_changed", "account", id, a.Code,
		map[string]any{"name": a.Name, "sub": a.Sub, "description": a.Description, "status": a.Status},
		map[string]any{"name": next.Name, "sub": next.Sub, "description": next.Description, "status": next.Status})
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "code": a.Code, "name": next.Name, "type": a.Kind, "sub": next.Sub, "description": next.Description, "status": next.Status})
}

// below reports whether account is ancestor itself or sits somewhere under it.
func (h *Handler) below(ctx context.Context, school, account, ancestor int64) bool {
	const maxDepth = 20
	for range maxDepth {
		if account == ancestor {
			return true
		}
		a, err := h.q.SchoolAccount(ctx, dbgen.SchoolAccountParams{SchoolID: school, ID: account})
		if err != nil || !a.ParentID.Valid {
			return false
		}
		account = a.ParentID.Int64
	}
	return true
}

func (h *Handler) deleteAccount(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	ctx := r.Context()
	a, err := h.q.SchoolAccount(ctx, dbgen.SchoolAccountParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "account", err)
		return
	}
	use, err := h.q.AccountInUse(ctx, id)
	if err != nil {
		serverError(w, "account use", err)
		return
	}
	switch {
	case a.Role != "":
		conflict(w, a.Code+" takes the school's fees and payments, so it can't be deleted.")
		return
	case use.HasChildren:
		conflict(w, a.Code+" has sub-accounts. Move them first.")
		return
	case use.Used:
		conflict(w, a.Code+" has entries. Make it inactive instead: it keeps its history and takes no new entries.")
		return
	}
	h.logChange(r, school, id, "deleted "+a.Code+" "+a.Name)
	if err := h.q.DeleteBookAccount(ctx, dbgen.DeleteBookAccountParams{SchoolID: school, ID: id}); err != nil {
		serverError(w, "delete account", err)
		return
	}
	h.record(r, school, "account_deleted", "account", id, a.Code, map[string]any{"code": a.Code, "name": a.Name}, nil)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"deleted": a.Code})
}

func (h *Handler) addGroup(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Post)
	if !ok {
		return
	}
	var in struct {
		Type string `json:"type"`
		Name string `json:"name"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the sub-category's type and name.")
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if _, ok := codeRanges[in.Type]; !ok || in.Name == "" || len(in.Name) > maxSub {
		badRequest(w, "Name the sub-category (up to 80 characters) under assets, liabilities, equity, income or expenses.")
		return
	}
	if err := h.q.AddAccountGroup(r.Context(), dbgen.AddAccountGroupParams{SchoolID: school, Kind: in.Type, Name: in.Name}); err != nil {
		serverError(w, "add group", err)
		return
	}
	h.logChange(r, school, 0, "added the sub-category "+in.Name)
	httpx.WriteJSON(w, http.StatusCreated, groupOut{Type: in.Type, Name: in.Name})
}

// logChange records a change to the chart; a failure to log doesn't undo the change.
func (h *Handler) logChange(r *http.Request, school, account int64, line string) {
	err := h.q.LogAccountChange(r.Context(), dbgen.LogAccountChangeParams{
		SchoolID: school, AccountID: pgtype.Int8{Int64: account, Valid: account > 0}, ActorID: actor(r), Line: line,
	})
	if err != nil {
		slog.Error("school books: log change", "err", err)
	}
}
