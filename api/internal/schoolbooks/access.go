package schoolbooks

import (
	"net/http"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

type profileOut struct {
	Key      string            `json:"key"`
	Name     string            `json:"name"`
	Rights   []finaccess.Right `json:"rights"`
	Defaults []finaccess.Right `json:"defaults"`
	Custom   bool              `json:"custom"`
}

type memberOut struct {
	User     int64    `json:"user"`
	Name     string   `json:"name"`
	Profiles []string `json:"profiles"`
}

func profileView(p finaccess.Profile, custom map[string][]finaccess.Right) profileOut {
	out := profileOut{Key: p.Key, Name: p.Name, Rights: p.Defaults, Defaults: p.Defaults}
	if rs, ok := custom[p.Key]; ok {
		out.Rights, out.Custom = rs, true
	}
	return out
}

// isStaff answers whether the person works at the school.
func (h *Handler) isStaff(r *http.Request, school, user int64) (bool, error) {
	held, err := h.q.AttendanceViewerRoles(r.Context(), dbgen.AttendanceViewerRolesParams{InstitutionID: school, UserID: user})
	if err != nil {
		return false, err
	}
	return slices.ContainsFunc(held, func(role string) bool { return slices.Contains(roles.Staff, role) }), nil
}

// myAccess answers what the signed-in member of staff may do with the school's money, so the app shows only that.
func (h *Handler) myAccess(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	staff, err := h.isStaff(r, school, user)
	if err != nil {
		serverError(w, "roles", err)
		return
	}
	if !staff {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's staff have finance rights there.")
		return
	}
	a, err := finaccess.Load(r.Context(), h.q, school, user)
	if err != nil {
		serverError(w, "finance access", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, a)
}

// access answers the profiles, what each allows at this school, and who holds them.
func (h *Handler) access(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Policies)
	if !ok {
		return
	}
	h.writeAccess(w, r, school)
}

func (h *Handler) writeAccess(w http.ResponseWriter, r *http.Request, school int64) {
	custom, err := finaccess.Custom(r.Context(), h.q, school)
	if err != nil {
		serverError(w, "profile rights", err)
		return
	}
	profiles := make([]profileOut, 0, len(finaccess.Profiles))
	for _, p := range finaccess.Profiles {
		profiles = append(profiles, profileView(p, custom))
	}
	rows, err := h.q.FinanceTeam(r.Context(), school)
	if err != nil {
		serverError(w, "finance team", err)
		return
	}
	staff := []memberOut{}
	for _, row := range rows {
		if n := len(staff); n > 0 && staff[n-1].User == row.UserID {
			staff[n-1].Profiles = append(staff[n-1].Profiles, row.Profile)
			continue
		}
		staff = append(staff, memberOut{User: row.UserID, Name: row.FullName, Profiles: []string{row.Profile}})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"rights": finaccess.AllRights, "profiles": profiles, "staff": staff})
}

// setProfile changes what a profile allows at this school. Every profile lets its holders see the books.
func (h *Handler) setProfile(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Policies)
	if !ok {
		return
	}
	p, known := finaccess.ProfileOf(chi.URLParam(r, "profile"))
	if !known {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Maple's finance profiles are Director, Finance Manager, Accountant, Bursar, Cashier, Financial Approver and Auditor.")
		return
	}
	var in struct {
		Rights []string `json:"rights"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the rights the profile allows.")
		return
	}
	rs, err := finaccess.ParseRights(append(in.Rights, string(finaccess.View)))
	if err != nil {
		badRequest(w, "Choose rights from view, create, edit, approve, post, refund, reconcile, close, payroll, export and policies.")
		return
	}
	names := make([]string, 0, len(rs))
	for _, r := range rs {
		names = append(names, string(r))
	}
	custom, err := finaccess.Custom(r.Context(), h.q, school)
	if err != nil {
		serverError(w, "profile rights", err)
		return
	}
	if err := h.q.SetFinanceProfileRights(r.Context(), dbgen.SetFinanceProfileRightsParams{SchoolID: school, Profile: p.Key, Rights: names, UpdatedBy: actor(r)}); err != nil {
		serverError(w, "set profile", err)
		return
	}
	h.record(r, school, "profile_changed", "profile", 0, p.Key, map[string]any{"rights": profileView(p, custom).Rights}, map[string]any{"rights": rs})
	httpx.WriteJSON(w, http.StatusOK, profileView(p, map[string][]finaccess.Right{p.Key: rs}))
}

// setStaff gives a member of staff the profiles sent, replacing those they held; none takes them all away.
func (h *Handler) setStaff(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Policies)
	if !ok {
		return
	}
	user, err := strconv.ParseInt(chi.URLParam(r, "user"), 10, 64)
	if err != nil || user <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var in struct {
		Profiles []string `json:"profiles"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the profiles the member of staff holds.")
		return
	}
	for _, key := range in.Profiles {
		if _, known := finaccess.ProfileOf(key); !known {
			badRequest(w, "Choose from director, finance_manager, accountant, bursar, cashier, approver and auditor.")
			return
		}
	}
	staff, err := h.isStaff(r, school, user)
	if err != nil {
		serverError(w, "roles", err)
		return
	}
	if !staff {
		badRequest(w, "Only the school's own staff are given a finance profile.")
		return
	}
	held, err := h.q.FinanceProfilesOf(r.Context(), dbgen.FinanceProfilesOfParams{SchoolID: school, UserID: user})
	if err != nil {
		serverError(w, "finance profiles", err)
		return
	}
	_, _, err = h.inTx(r.Context(), func(q *dbgen.Queries) (string, int, error) {
		if err := q.ClearFinanceProfiles(r.Context(), dbgen.ClearFinanceProfilesParams{SchoolID: school, UserID: user}); err != nil {
			return "", 0, err
		}
		for _, key := range in.Profiles {
			if err := q.GiveFinanceProfile(r.Context(), dbgen.GiveFinanceProfileParams{SchoolID: school, UserID: user, Profile: key, GrantedBy: actor(r)}); err != nil {
				return "", 0, err
			}
		}
		return "", 0, nil
	})
	if err != nil {
		serverError(w, "set staff profiles", err)
		return
	}
	given := append([]string{}, in.Profiles...)
	h.record(r, school, "permissions_changed", "staff", user, "", map[string]any{"profiles": held}, map[string]any{"profiles": given})
	h.writeAccess(w, r, school)
}
