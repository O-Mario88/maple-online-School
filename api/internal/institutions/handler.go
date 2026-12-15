package institutions

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/mail"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	maxName    = 255
	maxInvites = 100
)

// SchoolRoles are the roles a membership can have (Django's choices).
var SchoolRoles = []string{
	"headteacher", "deputy", "registrar", "dos", "class_teacher", "subject_teacher",
	"librarian", "counselor", "exam_officer", "ict_admin", "parent", "student",
}

var (
	countries = []string{"UG", "KE", "RW"}
	levels    = []string{"primary", "secondary"}
	hexColor  = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
)

// Store is what the handler needs from the database.
type Store interface {
	LeaderSchools(ctx context.Context, userID int64) ([]int64, error)
	MySchools(ctx context.Context, userID int64) ([]School, error)
	CreateSchool(ctx context.Context, founder int64, name, country, level string, byMaple bool) (int64, error)
	UpdateSchool(ctx context.Context, id int64, name, color *string) error
	Invite(ctx context.Context, school int64, emails []string, role string) ([]Invitee, string, error)
	Memberships(ctx context.Context, leader []int64, viewer int64, school *int64) ([]Membership, error)
	Membership(ctx context.Context, id int64) (MembershipRef, error)
	UpdateMembership(ctx context.Context, m MembershipRef, role, status *string) error
	UserVerified(ctx context.Context, userID int64) (bool, error)
	SchoolVerified(ctx context.Context, schoolID int64) (bool, error)
	VerifyUser(ctx context.Context, userID, adminID int64) error
	VerifySchool(ctx context.Context, schoolID, adminID int64) error
	SchoolSettings(ctx context.Context, user identity.User) (SchoolSettingsResponse, error)
	AddStaffUser(ctx context.Context, user identity.User, in StaffCreateInput, ip string) (SettingsStaffUser, error)
	UpdateStaffUser(ctx context.Context, user identity.User, staffID int64, patch StaffPatchInput, ip string) (SettingsStaffUser, error)
	DeleteStaffUser(ctx context.Context, user identity.User, staffID int64, ip string) error
	ToggleRolePermission(ctx context.Context, user identity.User, in PermissionToggleInput, ip string) (PermissionToggleInput, error)
	UpdateSettingsProfile(ctx context.Context, user identity.User, patch ProfilePatchInput, ip string) (SettingsProfile, error)
	SchoolRosters(ctx context.Context, user identity.User, audience string) (SchoolRostersResponse, error)
	AddRosterRow(ctx context.Context, user identity.User, in RosterRowCreateInput, ip string) (RosterRowItem, error)
	UpdateRosterRow(ctx context.Context, user identity.User, rowID int64, patch RosterRowPatchInput) (RosterRowItem, error)
	RemoveRosterRows(ctx context.Context, user identity.User, ids []int64) (int64, error)
	ImportRosterRows(ctx context.Context, user identity.User, in RosterIDsInput, ip string) (int64, error)
	DispatchRosterCodes(ctx context.Context, user identity.User, in RosterDispatchInput, ip string) (int, error)
	GetSchoolWorkspace(ctx context.Context, user identity.User, module string) (WorkspaceResponse, error)
	SaveSchoolWorkspace(ctx context.Context, user identity.User, module string, section json.RawMessage, ip string) (WorkspaceResponse, error)
	RecordGateScan(ctx context.Context, user identity.User, in GateScanInput, ip string) (GateScanRecord, error)
	SaveTimetableSlot(ctx context.Context, user identity.User, in TimetableSlotInput, ip string) (TimetableSlotRecord, error)
	PublishReportCard(ctx context.Context, user identity.User, in ReportCardPublishInput, ip string) (ReportCardApprovalRecord, error)
	CreateLibraryItem(ctx context.Context, user identity.User, in LibraryItemInput, ip string) (LibraryItemRecord, error)
	CreateAccountingJournal(ctx context.Context, user identity.User, in AccountingJournalInput, ip string) (AccountingJournalRecord, error)
	SaveAdmissionsInquiry(ctx context.Context, user identity.User, in AdmissionsInquiryInput, ip string) (AdmissionsInquiryRecord, error)
	CompleteOnboarding(ctx context.Context, user identity.User, in OnboardingCompleteInput, ip string) (OnboardingRevisionRecord, error)
}

// Invitee is someone a school just invited, with what an invitation link
// needs to be signed for them.
type Invitee struct {
	ID            int64
	Email         string
	FullName      string
	PasswordHash  string
	EmailVerified bool
	IsActive      bool
	// New is true when the invitation created their account (no password yet).
	New bool
}

// Inviter sends the invitation emails.
type Inviter interface {
	SendInvite(ctx context.Context, who Invitee, school, roleLabel string)
}

type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
	invites     Inviter
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler, invites Inviter) *Handler {
	return &Handler{store: store, requireUser: requireUser, invites: invites}
}

// roleLabel turns "class_teacher" into "class teacher".
func roleLabel(role string) string { return strings.ReplaceAll(role, "_", " ") }

// invitedSentence is the reply after inviting, such as "Invited 2 people as class teachers."
func invitedSentence(n int, role string) string {
	label := roleLabel(role)
	if n == 1 {
		return "Invited 1 person as a " + label + "."
	}
	return "Invited " + strconv.Itoa(n) + " people as " + label + "s."
}

// Mount registers the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get("/api/v1/institutions/", h.listSchools)
		r.Post("/api/v1/institutions/", h.createSchool)
		r.Get(settingsPrefix, h.getSchoolSettings)
		r.Post(settingsPrefix+"users/", h.postStaffUser)
		r.Patch(settingsPrefix+"users/{id}/", h.patchStaffUser)
		r.Delete(settingsPrefix+"users/{id}/", h.deleteStaffUser)
		r.Put(settingsPrefix+"permissions/", h.putRolePermission)
		r.Patch(settingsPrefix+"profile/", h.patchSettingsProfile)
		r.Get(rostersPrefix, h.getSchoolRosters)
		r.Post(rostersPrefix+"rows/", h.postRosterRow)
		r.Patch(rostersPrefix+"rows/{id}/", h.patchRosterRow)
		r.Post(rostersPrefix+"rows/remove/", h.postRemoveRosterRows)
		r.Post(rostersPrefix+"import/", h.postImportRosterRows)
		r.Post(rostersPrefix+"dispatch-codes/", h.postDispatchRosterCodes)
		r.Get(workspacePrefix+"{module}/", h.getWorkspace)
		r.Put(workspacePrefix+"{module}/", h.putWorkspace)
		r.Post("/api/v1/institutions/attendance/scans/", h.postGateScan)
		r.Post("/api/v1/institutions/timetable/slots/", h.postTimetableSlot)
		r.Post("/api/v1/institutions/report-cards/publish/", h.postReportCardPublish)
		r.Post("/api/v1/institutions/library/items/", h.postLibraryItem)
		r.Post("/api/v1/institutions/accounting/journals/", h.postAccountingJournal)
		r.Post("/api/v1/institutions/admissions/inquiries/", h.postAdmissionsInquiry)
		r.Post("/api/v1/institutions/onboarding/complete/", h.postOnboardingComplete)
		r.Patch("/api/v1/institutions/{id}/", h.updateSchool)
		r.Post("/api/v1/institutions/{id}/bulk_invite/", h.invite)
		r.Post("/api/v1/institutions/{id}/verify/", h.verifySchool)
		r.Post("/api/v1/accounts/{id}/verify/", h.verifyAccount)
		r.Get("/api/v1/institution-memberships/", h.listMemberships)
		r.Patch("/api/v1/institution-memberships/{id}/", h.updateMembership)
		r.Post("/api/v1/institution-memberships/{id}/accept/", h.accept)
	})
	r.HandleFunc("/api/v1/institution-memberships/*", func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This action isn't available.")
	})
}

func (h *Handler) verifyAccount(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only Maple administrators can verify accounts.")
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	err = h.store.VerifyUser(r.Context(), id, user.ID)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "verify account", err)
		return
	}
	slog.Info("institutions: account verified", "account", id, "by", user.ID)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "verified": true})
}

func (h *Handler) verifySchool(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only Maple administrators can verify schools.")
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	err = h.store.VerifySchool(r.Context(), id, user.ID)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "verify school", err)
		return
	}
	slog.Info("institutions: school verified", "school", id, "by", user.ID)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id, "verified": true})
}

func (h *Handler) listSchools(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	schools, err := h.store.MySchools(r.Context(), user.ID)
	if err != nil {
		serverError(w, "list schools", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(schools), "results": schools})
}

type schoolRequest struct {
	Name         *string `json:"name"`
	CountryCode  string  `json:"country_code"`
	SchoolLevel  string  `json:"school_level"`
	PrimaryColor *string `json:"primary_color"`
}

func (h *Handler) createSchool(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "institution" && user.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school or Maple administrator accounts can create a school.")
		return
	}
	if user.Role != "admin" {
		verified, err := h.store.UserVerified(r.Context(), user.ID)
		if err != nil {
			serverError(w, "check user verification", err)
			return
		}
		if !verified {
			httpx.WriteError(w, http.StatusForbidden, "verification_required", "Your account must be verified by Maple before you can create a school.")
			return
		}
	}
	var req schoolRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	name := ""
	if req.Name != nil {
		name = strings.TrimSpace(*req.Name)
	}
	level := req.SchoolLevel
	if level == "" {
		level = "secondary"
	}
	if name == "" || len(name) > maxName || !slices.Contains(countries, req.CountryCode) || !slices.Contains(levels, level) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A school name, a country (UG, KE or RW) and a level (primary or secondary) are required.")
		return
	}
	id, err := h.store.CreateSchool(r.Context(), user.ID, name, req.CountryCode, level, user.Role == "admin")
	if err != nil {
		serverError(w, "create school", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "name": name, "country_code": req.CountryCode, "school_level": level})
}

func (h *Handler) updateSchool(w http.ResponseWriter, r *http.Request) {
	id, ok := h.ledSchool(w, r)
	if !ok {
		return
	}
	var req schoolRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if req.Name != nil {
		trimmed := strings.TrimSpace(*req.Name)
		if trimmed == "" || len(trimmed) > maxName {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "A school name of up to 255 characters is required.")
			return
		}
		req.Name = &trimmed
	}
	if req.PrimaryColor != nil && !hexColor.MatchString(*req.PrimaryColor) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Colours look like #B4402A.")
		return
	}
	if err := h.store.UpdateSchool(r.Context(), id, req.Name, req.PrimaryColor); err != nil {
		serverError(w, "update school", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": id})
}

type inviteRequest struct {
	Emails []string `json:"emails"`
	Role   string   `json:"role"`
}

func (h *Handler) invite(w http.ResponseWriter, r *http.Request) {
	id, ok := h.ledSchool(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context())
	if user.Role != "admin" {
		uOK, err := h.store.UserVerified(r.Context(), user.ID)
		if err != nil {
			serverError(w, "check user verification", err)
			return
		}
		sOK, err := h.store.SchoolVerified(r.Context(), id)
		if err != nil {
			serverError(w, "check school verification", err)
			return
		}
		if !uOK || !sOK {
			httpx.WriteError(w, http.StatusForbidden, "verification_required", "Only verified schools and leaders can send invitations.")
			return
		}
	}
	var req inviteRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if !slices.Contains(SchoolRoles, req.Role) || len(req.Emails) == 0 || len(req.Emails) > maxInvites {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send 1 to 100 email addresses and a school role.")
		return
	}
	emails := make([]string, 0, len(req.Emails))
	for _, e := range req.Emails {
		addr, err := mail.ParseAddress(strings.TrimSpace(e))
		if err != nil || addr.Name != "" {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "This isn't a valid email address: "+e)
			return
		}
		if lower := strings.ToLower(addr.Address); !slices.Contains(emails, lower) {
			emails = append(emails, lower)
		}
	}
	invited, school, err := h.store.Invite(r.Context(), id, emails, req.Role)
	if err != nil {
		serverError(w, "invite", err)
		return
	}
	for _, who := range invited {
		h.invites.SendInvite(r.Context(), who, school, roleLabel(req.Role))
	}
	n := len(invited)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"invited": n, "role": req.Role, "detail": invitedSentence(n, req.Role)})
}

func (h *Handler) listMemberships(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	leader, err := h.store.LeaderSchools(r.Context(), user.ID)
	if err != nil {
		serverError(w, "load schools", err)
		return
	}
	var school *int64
	if id, err := strconv.ParseInt(r.URL.Query().Get("institution"), 10, 64); err == nil {
		school = &id
	}
	list, err := h.store.Memberships(r.Context(), leader, user.ID, school)
	if err != nil {
		serverError(w, "list memberships", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "results": list})
}

type membershipPatch struct {
	Role   *string `json:"role"`
	Status *string `json:"status"`
}

func (h *Handler) updateMembership(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	m, ok := h.membership(w, r)
	if !ok {
		return
	}
	leader, err := h.store.LeaderSchools(r.Context(), user.ID)
	if err != nil {
		serverError(w, "load schools", err)
		return
	}
	if !slices.Contains(leader, m.Institution) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	var req membershipPatch
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	if (req.Role != nil && !slices.Contains(SchoolRoles, *req.Role)) || (req.Status != nil && *req.Status != "active" && *req.Status != "suspended") {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Role must be a school role and status active or suspended.")
		return
	}
	if m.Status == "pending" && req.Status != nil && *req.Status == "active" {
		httpx.WriteError(w, http.StatusForbidden, "consent_required", "The invited person must accept the invitation themselves.")
		return
	}
	h.saveMembership(w, r, m, req.Role, req.Status)
}

func (h *Handler) accept(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	m, ok := h.membership(w, r)
	if !ok {
		return
	}
	if m.User != user.ID || m.Status != "pending" {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There's no pending invitation for you here.")
		return
	}
	active := "active"
	h.saveMembership(w, r, m, nil, &active)
}

func (h *Handler) saveMembership(w http.ResponseWriter, r *http.Request, m MembershipRef, role, status *string) {
	err := h.store.UpdateMembership(r.Context(), m, role, status)
	if errors.Is(err, ErrLastLeader) {
		httpx.WriteError(w, http.StatusConflict, "last_leader", "A school needs at least one active leader. Add another leader first.")
		return
	}
	if err != nil {
		serverError(w, "update membership", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": m.ID})
}

// ledSchool reads {id} and checks the user leads that school.
func (h *Handler) ledSchool(w http.ResponseWriter, r *http.Request) (int64, bool) {
	user := identity.UserFrom(r.Context())
	id, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	leader, err := h.store.LeaderSchools(r.Context(), user.ID)
	if err != nil {
		serverError(w, "load schools", err)
		return 0, false
	}
	if !slices.Contains(leader, id) {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only this school's leaders can do that.")
		return 0, false
	}
	return id, true
}

func (h *Handler) membership(w http.ResponseWriter, r *http.Request) (MembershipRef, bool) {
	id, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	m, err := h.store.Membership(r.Context(), id)
	if errors.Is(err, ErrNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return MembershipRef{}, false
	}
	if err != nil {
		serverError(w, "load membership", err)
		return MembershipRef{}, false
	}
	return m, true
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("institutions: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
