package institutions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const settingsPrefix = "/api/v1/institutions/settings/"

type SettingsMe struct {
	Name          string `json:"name"`
	Role          string `json:"role"`
	Avatar        string `json:"avatar"`
	Initial       string `json:"initial"`
	Notifications int    `json:"notifications"`
}

type SettingsStaffUser struct {
	ID     int64  `json:"id"`
	N      int    `json:"n"`
	Name   string `json:"name"`
	Email  string `json:"email"`
	Role   string `json:"role"`
	Status string `json:"status"`
	Last   string `json:"last"`
	Avatar string `json:"avatar"`
}

type SettingsPermissionItem struct {
	Label   string `json:"label"`
	Allowed bool   `json:"allowed"`
}

type SettingsPlan struct {
	Name     string   `json:"name"`
	Until    string   `json:"until"`
	Price    string   `json:"price"`
	Students int      `json:"students"`
	Limit    int      `json:"limit"`
	Features []string `json:"features"`
	Next     string   `json:"next"`
	Amount   string   `json:"amount"`
	Method   string   `json:"method"`
}

type SettingsProfile struct {
	SchoolName      string `json:"school_name"`
	CurriculumLabel string `json:"curriculum_label"`
	Address         string `json:"address"`
	TimeZone        string `json:"time_zone"`
	Languages       string `json:"languages"`
	DataRetention   string `json:"data_retention"`
	PaymentMethod   string `json:"payment_method"`
}

type SettingsAuditEntry struct {
	ID     int64  `json:"id"`
	N      int    `json:"n"`
	When   string `json:"when"`
	User   string `json:"user"`
	Action string `json:"action"`
	Detail string `json:"detail"`
	IP     string `json:"ip"`
}

type SchoolSettingsResponse struct {
	InstitutionID    int64                                          `json:"institution_id"`
	Me               SettingsMe                                     `json:"me"`
	Roles            []string                                       `json:"roles"`
	PermissionAreas  []string                                       `json:"permission_areas"`
	Users            []SettingsStaffUser                            `json:"users"`
	Permissions      map[string]map[string][]SettingsPermissionItem `json:"permissions"`
	Plan             SettingsPlan                                   `json:"plan"`
	Profile          SettingsProfile                                `json:"profile"`
	Log              []SettingsAuditEntry                           `json:"log"`
	TotalUsersOffset int                                            `json:"total_users_offset"`
	PendingOffset    int                                            `json:"pending_offset"`
}

type StaffCreateInput struct {
	Name  string `json:"name"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

type StaffPatchInput struct {
	Role   *string `json:"role"`
	Status *string `json:"status"`
}

type PermissionToggleInput struct {
	Role    string `json:"role"`
	Area    string `json:"area"`
	Label   string `json:"label"`
	Allowed bool   `json:"allowed"`
}

type ProfilePatchInput struct {
	SchoolName      *string `json:"school_name"`
	CurriculumLabel *string `json:"curriculum_label"`
	Address         *string `json:"address"`
	TimeZone        *string `json:"time_zone"`
	Languages       *string `json:"languages"`
	DataRetention   *string `json:"data_retention"`
	PaymentMethod   *string `json:"payment_method"`
}

var (
	defaultRoleNames       = []string{"Bursar", "Principal", "Deputy Head (DOS)", "Teacher", "Safeguarding Lead", "Accounts Assistant"}
	defaultPermissionAreas = []string{"Academic", "Finance", "Students", "Reports", "Communication", "Settings"}
)

func schoolAssetPath(key string) string {
	if key == "" {
		return ""
	}
	if strings.HasPrefix(key, "/") || strings.HasPrefix(key, "http://") || strings.HasPrefix(key, "https://") {
		return key
	}
	return "/api/v1/site/assets/" + strings.TrimPrefix(key, "/")
}

func clientIP(r *http.Request) string {
	if fwd := r.Header.Get("X-Forwarded-For"); fwd != "" {
		return strings.TrimSpace(strings.Split(fwd, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	if r.RemoteAddr != "" {
		return r.RemoteAddr
	}
	return "127.0.0.1"
}

func shortActorName(full string) string {
	parts := strings.Fields(strings.TrimSpace(full))
	if len(parts) == 0 {
		return "Admin"
	}
	if len(parts) == 1 {
		return parts[0]
	}
	return parts[0] + " " + parts[1][:1] + "."
}

func (s *PostgresStore) resolveAdminInstitution(ctx context.Context, user identity.User) (int64, error) {
	leaders, err := s.LeaderSchools(ctx, user.ID)
	if err != nil {
		return 0, err
	}
	if len(leaders) > 0 {
		return leaders[0], nil
	}
	if user.Role == "admin" {
		var id int64
		if err := s.pool.QueryRow(ctx, `SELECT id FROM institutions_institution ORDER BY id LIMIT 1`).Scan(&id); err == nil {
			return id, nil
		}
	}
	return 0, ErrForbidden
}

var ErrForbidden = errors.New("forbidden")

func (s *PostgresStore) appendAudit(ctx context.Context, instID int64, actor, action, detail, ip string) {
	whenLbl := time.Now().Format("Jan 2, 3:04 PM")
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO school_audit_log (institution_id, when_label, actor_name, action, detail, ip_address)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		instID, whenLbl, shortActorName(actor), action, detail, ip,
	)
}

func (s *PostgresStore) SchoolSettings(ctx context.Context, user identity.User) (SchoolSettingsResponse, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return SchoolSettingsResponse{}, err
	}

	initial := "A"
	if t := strings.TrimSpace(user.FullName); len(t) > 0 {
		initial = strings.ToUpper(t[:1])
	}
	resp := SchoolSettingsResponse{
		InstitutionID: instID,
		Me: SettingsMe{
			Name:          user.FullName,
			Role:          "School Administrator",
			Avatar:        schoolAssetPath("school/pp-mary.png"),
			Initial:       initial,
			Notifications: 3,
		},
		Roles:           defaultRoleNames,
		PermissionAreas: defaultPermissionAreas,
		Users:           []SettingsStaffUser{},
		Permissions:     map[string]map[string][]SettingsPermissionItem{},
		Plan: SettingsPlan{
			Name:     "Maple Growth",
			Until:    "Renews Dec 10, 2026",
			Price:    "UGX 3,500,000 / term",
			Students: 486,
			Limit:    700,
			Features: []string{
				"Up to 700 learners (486 used)",
				"Complete digital school, live classes and library",
				"Full double-entry accounting",
				"Admissions campaigns & analytics",
				"School Network listing",
				"Priority support",
			},
			Next:   "Dec 10, 2026",
			Amount: "UGX 3,500,000",
			Method: "MTN Mobile Money (****3456)",
		},
		Profile: SettingsProfile{
			SchoolName:      "Kampala Hill School",
			CurriculumLabel: "UNEB (Uganda National Curriculum)",
			Address:         "Plot 12, Kampala Road, Kampala",
			TimeZone:        "East Africa Time (UTC+3)",
			Languages:       "English, Luganda",
			DataRetention:   "7 years (Uganda Data Protection Act)",
			PaymentMethod:   "MTN Mobile Money (****3456)",
		},
		Log:              []SettingsAuditEntry{},
		TotalUsersOffset: 18,
		PendingOffset:    3,
	}

	// Load school settings profile if present.
	var featRaw []byte
	err = s.pool.QueryRow(ctx, `
		SELECT school_name, curriculum_label, address, time_zone, languages, data_retention,
		       plan_name, plan_until, plan_price, plan_students, plan_limit, plan_features_json,
		       billing_next_date, billing_amount, payment_method,
		       extra_users_brought_forward, extra_pending_brought_forward
		  FROM school_settings_profile
		 WHERE institution_id = $1`, instID).Scan(
		&resp.Profile.SchoolName, &resp.Profile.CurriculumLabel, &resp.Profile.Address,
		&resp.Profile.TimeZone, &resp.Profile.Languages, &resp.Profile.DataRetention,
		&resp.Plan.Name, &resp.Plan.Until, &resp.Plan.Price, &resp.Plan.Students, &resp.Plan.Limit, &featRaw,
		&resp.Plan.Next, &resp.Plan.Amount, &resp.Plan.Method,
		&resp.TotalUsersOffset, &resp.PendingOffset,
	)
	if err == nil {
		resp.Profile.PaymentMethod = resp.Plan.Method
		var feats []string
		if json.Unmarshal(featRaw, &feats) == nil && len(feats) > 0 {
			resp.Plan.Features = feats
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return resp, fmt.Errorf("load settings profile: %w", err)
	}

	// Load staff users.
	uRows, err := s.pool.Query(ctx, `
		SELECT id, name, email, role_name, status, last_active, avatar_asset
		  FROM school_staff_directory
		 WHERE institution_id = $1
		 ORDER BY sort_order, id`, instID)
	if err != nil {
		return resp, fmt.Errorf("load staff directory: %w", err)
	}
	defer uRows.Close()
	n := 0
	for uRows.Next() {
		n++
		var u SettingsStaffUser
		var avatar string
		if err := uRows.Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.Status, &u.Last, &avatar); err != nil {
			return resp, err
		}
		u.N = n
		u.Avatar = schoolAssetPath(avatar)
		resp.Users = append(resp.Users, u)
	}
	if err := uRows.Err(); err != nil {
		return resp, err
	}

	// Load role permissions matrix.
	pRows, err := s.pool.Query(ctx, `
		SELECT role_name, area, label, allowed
		  FROM school_role_permissions
		 WHERE institution_id = $1
		 ORDER BY role_name, area, sort_order, id`, instID)
	if err != nil {
		return resp, fmt.Errorf("load permissions: %w", err)
	}
	defer pRows.Close()
	for pRows.Next() {
		var role, area, label string
		var allowed bool
		if err := pRows.Scan(&role, &area, &label, &allowed); err != nil {
			return resp, err
		}
		if resp.Permissions[role] == nil {
			resp.Permissions[role] = map[string][]SettingsPermissionItem{}
		}
		resp.Permissions[role][area] = append(resp.Permissions[role][area], SettingsPermissionItem{
			Label:   label,
			Allowed: allowed,
		})
	}
	if err := pRows.Err(); err != nil {
		return resp, err
	}

	// Load immutable audit log (newest first).
	lRows, err := s.pool.Query(ctx, `
		SELECT id, when_label, actor_name, action, detail, ip_address
		  FROM school_audit_log
		 WHERE institution_id = $1
		 ORDER BY id DESC
		 LIMIT 50`, instID)
	if err != nil {
		return resp, fmt.Errorf("load audit log: %w", err)
	}
	defer lRows.Close()
	ln := 0
	for lRows.Next() {
		ln++
		var e SettingsAuditEntry
		if err := lRows.Scan(&e.ID, &e.When, &e.User, &e.Action, &e.Detail, &e.IP); err != nil {
			return resp, err
		}
		e.N = ln
		resp.Log = append(resp.Log, e)
	}
	if err := lRows.Err(); err != nil {
		return resp, err
	}

	return resp, nil
}

func (s *PostgresStore) AddStaffUser(ctx context.Context, user identity.User, in StaffCreateInput, ip string) (SettingsStaffUser, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return SettingsStaffUser{}, err
	}
	name := strings.TrimSpace(in.Name)
	email := strings.ToLower(strings.TrimSpace(in.Email))
	role := strings.TrimSpace(in.Role)
	if role == "" {
		role = "Teacher"
	}

	var u SettingsStaffUser
	var avatar string
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_staff_directory (institution_id, name, email, role_name, status, last_active, avatar_asset, sort_order)
		VALUES ($1, $2, $3, $4, 'Pending', 'Invited today', '',
		        COALESCE((SELECT MAX(sort_order) + 1 FROM school_staff_directory WHERE institution_id = $1), 1))
		ON CONFLICT (institution_id, email) DO UPDATE SET
			name = EXCLUDED.name, role_name = EXCLUDED.role_name, updated_at = NOW()
		RETURNING id, name, email, role_name, status, last_active, avatar_asset`,
		instID, name, email, role,
	).Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.Status, &u.Last, &avatar)
	if err != nil {
		return SettingsStaffUser{}, fmt.Errorf("add staff user: %w", err)
	}
	u.Avatar = schoolAssetPath(avatar)
	s.appendAudit(ctx, instID, user.FullName, "Invited staff member", fmt.Sprintf("%s (%s)", u.Name, u.Role), ip)
	return u, nil
}

func (s *PostgresStore) UpdateStaffUser(ctx context.Context, user identity.User, staffID int64, patch StaffPatchInput, ip string) (SettingsStaffUser, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return SettingsStaffUser{}, err
	}
	var u SettingsStaffUser
	var avatar string
	err = s.pool.QueryRow(ctx, `
		UPDATE school_staff_directory
		   SET role_name = COALESCE($3, role_name),
		       status = COALESCE($4, status),
		       updated_at = NOW()
		 WHERE id = $1 AND institution_id = $2
		 RETURNING id, name, email, role_name, status, last_active, avatar_asset`,
		staffID, instID, patch.Role, patch.Status,
	).Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.Status, &u.Last, &avatar)
	if errors.Is(err, pgx.ErrNoRows) {
		return SettingsStaffUser{}, ErrNotFound
	}
	if err != nil {
		return SettingsStaffUser{}, fmt.Errorf("update staff user: %w", err)
	}
	u.Avatar = schoolAssetPath(avatar)
	s.appendAudit(ctx, instID, user.FullName, "Updated staff account", fmt.Sprintf("%s → %s (%s)", u.Name, u.Role, u.Status), ip)
	return u, nil
}

func (s *PostgresStore) DeleteStaffUser(ctx context.Context, user identity.User, staffID int64, ip string) error {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return err
	}
	var name string
	err = s.pool.QueryRow(ctx, `
		DELETE FROM school_staff_directory
		 WHERE id = $1 AND institution_id = $2
		 RETURNING name`, staffID, instID).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("delete staff user: %w", err)
	}
	s.appendAudit(ctx, instID, user.FullName, "Removed staff member", name, ip)
	return nil
}

func (s *PostgresStore) ToggleRolePermission(ctx context.Context, user identity.User, in PermissionToggleInput, ip string) (PermissionToggleInput, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return PermissionToggleInput{}, err
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO school_role_permissions (institution_id, role_name, area, label, allowed, sort_order)
		VALUES ($1, $2, $3, $4, $5, 99)
		ON CONFLICT (institution_id, role_name, area, label) DO UPDATE SET
			allowed = EXCLUDED.allowed, updated_at = NOW()`,
		instID, in.Role, in.Area, in.Label, in.Allowed,
	)
	if err != nil {
		return PermissionToggleInput{}, fmt.Errorf("toggle permission: %w", err)
	}
	verb := "removed"
	if in.Allowed {
		verb = "allowed"
	}
	s.appendAudit(ctx, instID, user.FullName, "Changed role permission", fmt.Sprintf("%s: %s (%s)", in.Role, in.Label, verb), ip)
	return in, nil
}

func (s *PostgresStore) UpdateSettingsProfile(ctx context.Context, user identity.User, patch ProfilePatchInput, ip string) (SettingsProfile, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return SettingsProfile{}, err
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO school_settings_profile (institution_id) VALUES ($1)
		ON CONFLICT (institution_id) DO NOTHING`, instID)
	if err != nil {
		return SettingsProfile{}, err
	}
	var out SettingsProfile
	err = s.pool.QueryRow(ctx, `
		UPDATE school_settings_profile
		   SET school_name      = COALESCE($2, school_name),
		       curriculum_label = COALESCE($3, curriculum_label),
		       address          = COALESCE($4, address),
		       time_zone        = COALESCE($5, time_zone),
		       languages        = COALESCE($6, languages),
		       data_retention   = COALESCE($7, data_retention),
		       payment_method   = COALESCE($8, payment_method),
		       updated_at       = NOW()
		 WHERE institution_id = $1
		 RETURNING school_name, curriculum_label, address, time_zone, languages, data_retention, payment_method`,
		instID, patch.SchoolName, patch.CurriculumLabel, patch.Address,
		patch.TimeZone, patch.Languages, patch.DataRetention, patch.PaymentMethod,
	).Scan(&out.SchoolName, &out.CurriculumLabel, &out.Address, &out.TimeZone, &out.Languages, &out.DataRetention, &out.PaymentMethod)
	if err != nil {
		return SettingsProfile{}, fmt.Errorf("update settings profile: %w", err)
	}
	detail := out.SchoolName
	if patch.PaymentMethod != nil {
		detail = "Payment method: " + out.PaymentMethod
	}
	s.appendAudit(ctx, instID, user.FullName, "Updated school settings", detail, ip)
	return out, nil
}

// ---- HTTP handlers for School Admin Settings --------------------------------

func (h *Handler) getSchoolSettings(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	resp, err := h.store.SchoolSettings(r.Context(), user)
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can manage school settings.")
	case err != nil:
		serverError(w, "load school settings", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, resp)
	}
}

func (h *Handler) postStaffUser(w http.ResponseWriter, r *http.Request) {
	var in StaffCreateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide staff details.")
		return
	}
	if strings.TrimSpace(in.Name) == "" || strings.TrimSpace(in.Email) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_staff", "Name and email are required.")
		return
	}
	user := identity.UserFrom(r.Context())
	u, err := h.store.AddStaffUser(r.Context(), user, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can invite staff.")
	case err != nil:
		serverError(w, "add staff user", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, u)
	}
}

func (h *Handler) patchStaffUser(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Staff member not found.")
		return
	}
	var in StaffPatchInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid staff updates.")
		return
	}
	if in.Status != nil && *in.Status != "Active" && *in.Status != "Pending" && *in.Status != "Suspended" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_status", "Status must be Active, Pending, or Suspended.")
		return
	}
	user := identity.UserFrom(r.Context())
	u, err := h.store.UpdateStaffUser(r.Context(), user, id, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can update staff.")
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Staff member not found.")
	case err != nil:
		serverError(w, "update staff user", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, u)
	}
}

func (h *Handler) deleteStaffUser(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Staff member not found.")
		return
	}
	user := identity.UserFrom(r.Context())
	err = h.store.DeleteStaffUser(r.Context(), user, id, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can remove staff.")
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Staff member not found.")
	case err != nil:
		serverError(w, "delete staff user", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) putRolePermission(w http.ResponseWriter, r *http.Request) {
	var in PermissionToggleInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid permission fields.")
		return
	}
	if strings.TrimSpace(in.Role) == "" || strings.TrimSpace(in.Area) == "" || strings.TrimSpace(in.Label) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_permission", "Role, area, and label are required.")
		return
	}
	user := identity.UserFrom(r.Context())
	saved, err := h.store.ToggleRolePermission(r.Context(), user, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can change permissions.")
	case err != nil:
		serverError(w, "toggle role permission", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, saved)
	}
}

func (h *Handler) patchSettingsProfile(w http.ResponseWriter, r *http.Request) {
	var in ProfilePatchInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid settings updates.")
		return
	}
	user := identity.UserFrom(r.Context())
	saved, err := h.store.UpdateSettingsProfile(r.Context(), user, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can update school settings.")
	case err != nil:
		serverError(w, "update settings profile", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, saved)
	}
}
