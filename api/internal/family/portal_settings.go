package family

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	settingsPrefix  = "/api/v1/family/settings/"
	academicsPrefix = "/api/v1/family/academics/"
)

type PortalMe struct {
	Name           string `json:"name"`
	Email          string `json:"email"`
	Phone          string `json:"phone"`
	Mode           string `json:"mode"`
	Avatar         string `json:"avatar"`
	Notifications  int    `json:"notifications"`
	UnreadMessages int    `json:"unread_messages"`
}

type PortalChild struct {
	ID            string `json:"id"`
	StudentUserID *int64 `json:"student_user_id,omitempty"`
	Name          string `json:"name"`
	Level         string `json:"level"`
	School        string `json:"school"`
	Avatar        string `json:"avatar"`
	ActiveTerm    string `json:"active_term"`
}

type PortalGuardian struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Role     string `json:"role"`
	Contact  string `json:"contact"`
	Access   string `json:"access"`
	You      bool   `json:"you"`
	Verified bool   `json:"verified"`
	Avatar   string `json:"avatar"`
}

type ParentPreferences struct {
	Photos        bool   `json:"photos"`
	Names         bool   `json:"names"`
	Contact       bool   `json:"contact"`
	Digest        bool   `json:"digest"`
	WhatsAppPhone string `json:"whatsapp_phone"`
	DigestNote    string `json:"digest_note"`
	Announcements bool   `json:"announcements"`
	Reminders     bool   `json:"reminders"`
	Grades        bool   `json:"grades"`
	Messages      bool   `json:"messages"`
}

type PortalSettingsAssets struct {
	QRPhone  string `json:"qr_phone"`
	WhatsApp string `json:"whatsapp"`
	Flag     string `json:"flag"`
}

type ParentSettingsResponse struct {
	Me          PortalMe             `json:"me"`
	Children    []PortalChild        `json:"children"`
	Guardians   []PortalGuardian     `json:"guardians"`
	Preferences ParentPreferences    `json:"preferences"`
	Assets      PortalSettingsAssets `json:"assets"`
}

type AccountPatch struct {
	Name  *string `json:"name"`
	Phone *string `json:"phone"`
}

type AccountInfo struct {
	Name  string `json:"name"`
	Email string `json:"email"`
	Phone string `json:"phone"`
}

type GuardianInput struct {
	Name    string `json:"name"`
	Role    string `json:"role"`
	Contact string `json:"contact"`
	Access  string `json:"access"`
}

type GuardianPatch struct {
	Role   *string `json:"role"`
	Access *string `json:"access"`
}

func assetPath(key string) string {
	if key == "" {
		return ""
	}
	if strings.HasPrefix(key, "/") || strings.HasPrefix(key, "http://") || strings.HasPrefix(key, "https://") {
		return key
	}
	return "/api/v1/site/assets/" + strings.TrimPrefix(key, "/")
}

func (s *PostgresStore) loadPortalMeAndPrefs(ctx context.Context, userID int64) (PortalMe, ParentPreferences, error) {
	var me PortalMe
	var userFullName, userEmail, userPhone string
	var prefDisplayName, prefAvatar, waPhone, digestNote string
	prefs := ParentPreferences{
		Photos:        true,
		Names:         true,
		Contact:       true,
		Digest:        true,
		DigestNote:    "Weekly digest will be sent every Sunday at 7:00 PM.",
		Announcements: true,
		Reminders:     true,
		Grades:        true,
		Messages:      true,
	}

	err := s.pool.QueryRow(ctx, `
		SELECT u.full_name, u.email, COALESCE(u.phone, ''),
		       COALESCE(p.display_name, ''), COALESCE(p.avatar_asset, ''),
		       COALESCE(p.allow_photos, TRUE), COALESCE(p.allow_names, TRUE), COALESCE(p.allow_contact, TRUE),
		       COALESCE(p.digest_enabled, TRUE), COALESCE(p.whatsapp_phone, ''),
		       COALESCE(p.digest_schedule_note, 'Weekly digest will be sent every Sunday at 7:00 PM.'),
		       COALESCE(p.alert_announcements, TRUE), COALESCE(p.alert_reminders, TRUE),
		       COALESCE(p.alert_grades, TRUE), COALESCE(p.alert_messages, TRUE)
		  FROM accounts_user u
		  LEFT JOIN parent_portal_preferences p ON p.user_id = u.id
		 WHERE u.id = $1`, userID).Scan(
		&userFullName, &userEmail, &userPhone,
		&prefDisplayName, &prefAvatar,
		&prefs.Photos, &prefs.Names, &prefs.Contact,
		&prefs.Digest, &waPhone, &digestNote,
		&prefs.Announcements, &prefs.Reminders, &prefs.Grades, &prefs.Messages,
	)
	if err != nil {
		return me, prefs, fmt.Errorf("load parent profile: %w", err)
	}

	displayName := prefDisplayName
	if displayName == "" {
		displayName = userFullName
	}
	if waPhone == "" {
		waPhone = userPhone
	}
	prefs.WhatsAppPhone = waPhone
	if digestNote != "" {
		prefs.DigestNote = digestNote
	}

	// The top bar's bell and messages badges are the parent's own unread notifications and messages.
	unreadNotes, err := s.unreadNotifications(ctx, userID)
	if err != nil {
		return me, prefs, err
	}
	unreadMessages, err := s.unreadMessages(ctx, userID)
	if err != nil {
		return me, prefs, err
	}

	avatar := assetPath(prefAvatar)
	if avatar == "" {
		photos, err := s.photosOf(ctx, userID)
		if err != nil {
			return me, prefs, err
		}
		avatar = photos[userID]
	}

	me = PortalMe{
		Name:           displayName,
		Email:          userEmail,
		Phone:          userPhone,
		Mode:           "Parent Mode",
		Avatar:         avatar,
		Notifications:  unreadNotes,
		UnreadMessages: unreadMessages,
	}
	return me, prefs, nil
}

// portalChildStands is true of a parent_portal_children row c while the parent may still see that child: a stored child
// with no learner behind them (the sample family, a claimed sample profile), or a learner the parent has an approved
// link to. A link that was declined, or never approved, takes the learner off every page of the portal, with the
// rows stored for them (audit of 24 Dec 2026, F-38).
const portalChildStands = `(c.student_user_id IS NULL OR EXISTS (
		SELECT 1 FROM parent_portal_parentstudentlink l
		  JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		 WHERE pp.user_id = c.parent_user_id AND sp.user_id = c.student_user_id AND l.consent_status = 'approved'))`

// childKeyStands is true of a row r stored under a parent and a child key (a home profile, a report card) unless the
// key names a portal child whose link no longer stands.
const childKeyStands = `NOT EXISTS (SELECT 1 FROM parent_portal_children c
		 WHERE c.parent_user_id = r.parent_user_id AND c.child_key = r.child_key AND NOT ` + portalChildStands + `)`

func (s *PostgresStore) loadPortalChildren(ctx context.Context, userID int64) ([]PortalChild, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT c.child_key, c.student_user_id, c.display_name, c.level_label, c.school_name, c.avatar_asset, c.active_term
		  FROM parent_portal_children c
		 WHERE c.parent_user_id = $1 AND `+portalChildStands+`
		 ORDER BY c.sort_order, c.id`, userID)
	if err != nil {
		return nil, fmt.Errorf("load portal children: %w", err)
	}
	defer rows.Close()

	children := make([]PortalChild, 0)
	seenStudent := map[int64]bool{}
	for rows.Next() {
		var c PortalChild
		var avatar string
		if err := rows.Scan(&c.ID, &c.StudentUserID, &c.Name, &c.Level, &c.School, &avatar, &c.ActiveTerm); err != nil {
			return nil, fmt.Errorf("scan portal child: %w", err)
		}
		c.Avatar = assetPath(avatar)
		if c.StudentUserID != nil {
			seenStudent[*c.StudentUserID] = true
		}
		children = append(children, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	linked, err := s.childrenFromLinks(ctx, userID)
	if err != nil {
		return nil, err
	}
	for _, c := range linked {
		if seenStudent[*c.StudentUserID] {
			continue
		}
		children = append(children, c)
	}
	return s.withOwnPhotos(ctx, children)
}

// childrenFromLinks are the learners the parent has an approved family link to, with their class level and their
// school's active term as the records have them; what the records don't say is left empty.
func (s *PostgresStore) childrenFromLinks(ctx context.Context, userID int64) ([]PortalChild, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT su.id, su.full_name, COALESCE(i.name, 'Maple Online School'),
		       COALESCE((SELECT l.name FROM classes_classenrollment e
		                   JOIN classes_class c ON c.id = e.enrolled_class_id JOIN curriculum_classlevel l ON l.id = c.class_level_id
		                  WHERE e.student_id = su.id AND e.status = 'active' ORDER BY e.id DESC LIMIT 1), 'Learner'),
		       COALESCE((SELECT t.name FROM scheduling_academicterm t WHERE t.institution_id = i.id AND t.is_active
		                  ORDER BY t.start_date LIMIT 1), '')
		  FROM parent_portal_parentstudentlink l
		  JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		  JOIN accounts_user su ON su.id = sp.user_id
		  LEFT JOIN institutions_institution i ON i.id = COALESCE(sp.default_institution_id, (
		         SELECT m.institution_id FROM institutions_institutionmembership m
		          WHERE m.user_id = su.id AND m.role = 'student' AND m.status = 'active'
		          ORDER BY m.id DESC LIMIT 1))
		 WHERE pp.user_id = $1 AND l.consent_status = 'approved'
		 ORDER BY l.id`, userID)
	if err != nil {
		return nil, fmt.Errorf("load linked children: %w", err)
	}
	children, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (PortalChild, error) {
		var c PortalChild
		var learner int64
		var term string
		err := row.Scan(&learner, &c.Name, &c.School, &c.Level, &term)
		c.ID, c.StudentUserID, c.ActiveTerm = "student-"+strconv.FormatInt(learner, 10), &learner, termLabel(term)
		return c, err
	})
	if err != nil {
		return nil, fmt.Errorf("load linked children: %w", err)
	}
	return children, nil
}

// withOwnPhotos gives each child without a stored picture their own profile photo, when they have one.
func (s *PostgresStore) withOwnPhotos(ctx context.Context, children []PortalChild) ([]PortalChild, error) {
	learners := []int64{}
	for _, c := range children {
		if c.Avatar == "" && c.StudentUserID != nil {
			learners = append(learners, *c.StudentUserID)
		}
	}
	photos, err := s.photosOf(ctx, learners...)
	if err != nil {
		return nil, err
	}
	out := make([]PortalChild, len(children))
	for i, c := range children {
		if c.Avatar == "" && c.StudentUserID != nil {
			c.Avatar = photos[*c.StudentUserID]
		}
		out[i] = c
	}
	return out, nil
}

var yearAtEnd = regexp.MustCompile(`^(.*[^,\s])\s+(\d{4})$`)

// termLabel names a school's term as the parent pages do: "Term 3 2026" is "Term 3, 2026".
func termLabel(name string) string {
	return yearAtEnd.ReplaceAllString(strings.TrimSpace(name), "$1, $2")
}

func (s *PostgresStore) ParentSettings(ctx context.Context, userID int64) (ParentSettingsResponse, error) {
	me, prefs, err := s.loadPortalMeAndPrefs(ctx, userID)
	if err != nil {
		return ParentSettingsResponse{}, err
	}
	children, err := s.loadPortalChildren(ctx, userID)
	if err != nil {
		return ParentSettingsResponse{}, err
	}

	guardians := []PortalGuardian{
		{
			ID:       0,
			Name:     me.Name + " (You)",
			Role:     "Parent (Primary)",
			Contact:  me.Phone,
			Access:   "Full Access",
			You:      true,
			Verified: true,
			Avatar:   me.Avatar,
		},
	}

	rows, err := s.pool.Query(ctx, `
		SELECT id, name, role_label, contact, access_level, verified, avatar_asset
		  FROM parent_portal_guardians
		 WHERE parent_user_id = $1
		 ORDER BY sort_order, id`, userID)
	if err != nil {
		return ParentSettingsResponse{}, fmt.Errorf("load guardians: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var g PortalGuardian
		var avatar string
		if err := rows.Scan(&g.ID, &g.Name, &g.Role, &g.Contact, &g.Access, &g.Verified, &avatar); err != nil {
			return ParentSettingsResponse{}, fmt.Errorf("scan guardian: %w", err)
		}
		g.Avatar = assetPath(avatar)
		guardians = append(guardians, g)
	}
	if err := rows.Err(); err != nil {
		return ParentSettingsResponse{}, err
	}

	return ParentSettingsResponse{
		Me:          me,
		Children:    children,
		Guardians:   guardians,
		Preferences: prefs,
		Assets: PortalSettingsAssets{
			QRPhone:  assetPath("parent/pp-qr-phone.png"),
			WhatsApp: assetPath("parent/consent-whatsapp.png"),
			Flag:     assetPath("parent/consent-flag-ug.png"),
		},
	}, nil
}

func (s *PostgresStore) SaveParentPreferences(ctx context.Context, userID int64, p ParentPreferences) (ParentPreferences, error) {
	p.WhatsAppPhone = strings.TrimSpace(p.WhatsAppPhone)
	note := strings.TrimSpace(p.DigestNote)
	if note == "" {
		note = "Weekly digest will be sent every Sunday at 7:00 PM."
	}
	p.DigestNote = note

	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return saveParentPreferences(ctx, tx, userID, p) })
	if err != nil {
		return ParentPreferences{}, fmt.Errorf("save preferences: %w", err)
	}
	return p, nil
}

func saveParentPreferences(ctx context.Context, tx pgx.Tx, userID int64, p ParentPreferences) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO parent_portal_preferences (
			user_id, allow_photos, allow_names, allow_contact,
			digest_enabled, whatsapp_phone, digest_schedule_note,
			alert_announcements, alert_reminders, alert_grades, alert_messages, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
		ON CONFLICT (user_id) DO UPDATE SET
			allow_photos = EXCLUDED.allow_photos,
			allow_names = EXCLUDED.allow_names,
			allow_contact = EXCLUDED.allow_contact,
			digest_enabled = EXCLUDED.digest_enabled,
			whatsapp_phone = EXCLUDED.whatsapp_phone,
			digest_schedule_note = EXCLUDED.digest_schedule_note,
			alert_announcements = EXCLUDED.alert_announcements,
			alert_reminders = EXCLUDED.alert_reminders,
			alert_grades = EXCLUDED.alert_grades,
			alert_messages = EXCLUDED.alert_messages,
			updated_at = NOW()`,
		userID, p.Photos, p.Names, p.Contact,
		p.Digest, p.WhatsAppPhone, p.DigestNote,
		p.Announcements, p.Reminders, p.Grades, p.Messages,
	)
	if err != nil {
		return err
	}
	// The Sunday digest goes by WhatsApp, so it needs the parent's leave to be contacted there as well.
	_, err = tx.Exec(ctx, `UPDATE accounts_user SET whatsapp_opt_in = $2 WHERE id = $1`, userID, p.Digest && p.Contact)
	return err
}

func (s *PostgresStore) UpdateParentAccount(ctx context.Context, userID int64, patch AccountPatch) (AccountInfo, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return AccountInfo{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if patch.Name != nil {
		name := strings.TrimSpace(*patch.Name)
		if name != "" {
			if _, err := tx.Exec(ctx, `UPDATE accounts_user SET full_name = $2 WHERE id = $1`, userID, name); err != nil {
				return AccountInfo{}, err
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO parent_portal_preferences (user_id, display_name)
				VALUES ($1, $2)
				ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = NOW()`,
				userID, name); err != nil {
				return AccountInfo{}, err
			}
		}
	}
	if patch.Phone != nil {
		phone := strings.TrimSpace(*patch.Phone)
		if _, err := tx.Exec(ctx, `UPDATE accounts_user SET phone = $2 WHERE id = $1`, userID, phone); err != nil {
			return AccountInfo{}, err
		}
	}

	var out AccountInfo
	if err := tx.QueryRow(ctx, `SELECT full_name, email, COALESCE(phone, '') FROM accounts_user WHERE id = $1`, userID).
		Scan(&out.Name, &out.Email, &out.Phone); err != nil {
		return AccountInfo{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return AccountInfo{}, err
	}
	return out, nil
}

func (s *PostgresStore) AddGuardian(ctx context.Context, userID int64, in GuardianInput) (PortalGuardian, error) {
	name := strings.TrimSpace(in.Name)
	role := strings.TrimSpace(in.Role)
	contact := strings.TrimSpace(in.Contact)
	access := strings.TrimSpace(in.Access)
	if role == "" {
		role = "Guardian"
	}
	if access != "Full Access" && access != "View Only" {
		access = "View Only"
	}
	var avatar string
	var g PortalGuardian
	err := s.pool.QueryRow(ctx, `
		INSERT INTO parent_portal_guardians (parent_user_id, name, role_label, contact, access_level, verified, avatar_asset, sort_order)
		VALUES ($1, $2, $3, $4, $5, FALSE, '',
		        COALESCE((SELECT MAX(sort_order) + 1 FROM parent_portal_guardians WHERE parent_user_id = $1), 1))
		ON CONFLICT (parent_user_id, name) DO UPDATE SET
			role_label = EXCLUDED.role_label,
			contact = EXCLUDED.contact,
			access_level = EXCLUDED.access_level,
			updated_at = NOW()
		RETURNING id, name, role_label, contact, access_level, verified, avatar_asset`,
		userID, name, role, contact, access,
	).Scan(&g.ID, &g.Name, &g.Role, &g.Contact, &g.Access, &g.Verified, &avatar)
	if err != nil {
		return PortalGuardian{}, fmt.Errorf("add guardian: %w", err)
	}
	g.Avatar = assetPath(avatar)
	return g, nil
}

func (s *PostgresStore) UpdateGuardian(ctx context.Context, userID, guardianID int64, patch GuardianPatch) (PortalGuardian, error) {
	var g PortalGuardian
	var avatar string
	err := s.pool.QueryRow(ctx, `
		UPDATE parent_portal_guardians
		   SET role_label = COALESCE($3, role_label),
		       access_level = COALESCE($4, access_level),
		       updated_at = NOW()
		 WHERE id = $1 AND parent_user_id = $2
		 RETURNING id, name, role_label, contact, access_level, verified, avatar_asset`,
		guardianID, userID, patch.Role, patch.Access,
	).Scan(&g.ID, &g.Name, &g.Role, &g.Contact, &g.Access, &g.Verified, &avatar)
	if errors.Is(err, pgx.ErrNoRows) {
		return PortalGuardian{}, ErrNotFound
	}
	if err != nil {
		return PortalGuardian{}, fmt.Errorf("update guardian: %w", err)
	}
	g.Avatar = assetPath(avatar)
	return g, nil
}

func (s *PostgresStore) DeleteGuardian(ctx context.Context, userID, guardianID int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM parent_portal_guardians WHERE id = $1 AND parent_user_id = $2`, guardianID, userID)
	if err != nil {
		return fmt.Errorf("delete guardian: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- HTTP handlers for Parent Settings --------------------------------------

func (h *Handler) getSettings(w http.ResponseWriter, r *http.Request) {
	userID := identity.UserFrom(r.Context()).ID
	resp, err := h.store.ParentSettings(r.Context(), userID)
	if err != nil {
		serverError(w, "load parent settings", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) putPreferences(w http.ResponseWriter, r *http.Request) {
	var in ParentPreferences
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid preferences.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	saved, err := h.store.SaveParentPreferences(r.Context(), userID, in)
	if err != nil {
		serverError(w, "save parent preferences", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, saved)
}

func (h *Handler) patchAccount(w http.ResponseWriter, r *http.Request) {
	var in AccountPatch
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid account fields.")
		return
	}
	if in.Name != nil && strings.TrimSpace(*in.Name) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_name", "Name cannot be blank.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	acct, err := h.store.UpdateParentAccount(r.Context(), userID, in)
	if err != nil {
		serverError(w, "update parent account", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, acct)
}

func (h *Handler) postGuardian(w http.ResponseWriter, r *http.Request) {
	var in GuardianInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid guardian details.")
		return
	}
	if strings.TrimSpace(in.Name) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_name", "Guardian name is required.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	g, err := h.store.AddGuardian(r.Context(), userID, in)
	if err != nil {
		serverError(w, "add guardian", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, g)
}

func (h *Handler) patchGuardian(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Guardian not found.")
		return
	}
	var in GuardianPatch
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid guardian updates.")
		return
	}
	if in.Access != nil && *in.Access != "Full Access" && *in.Access != "View Only" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_access", "Access must be Full Access or View Only.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	g, err := h.store.UpdateGuardian(r.Context(), userID, id, in)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Guardian not found.")
	case err != nil:
		serverError(w, "update guardian", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, g)
	}
}

func (h *Handler) deleteGuardian(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Guardian not found.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	err = h.store.DeleteGuardian(r.Context(), userID, id)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Guardian not found.")
	case err != nil:
		serverError(w, "delete guardian", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
