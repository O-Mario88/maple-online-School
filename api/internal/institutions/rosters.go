package institutions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const rostersPrefix = "/api/v1/institutions/rosters/"

type RosterFileMeta struct {
	Name string `json:"name"`
	Size string `json:"size"`
	Rows int    `json:"rows"`
}

type RosterSummary struct {
	Total      int `json:"total"`
	Ready      int `json:"ready"`
	Review     int `json:"review"`
	Duplicates int `json:"duplicates"`
	Missing    int `json:"missing"`
}

type RosterRowItem struct {
	ID     int64  `json:"id"`
	N      int    `json:"n"`
	First  string `json:"first"`
	Last   string `json:"last"`
	Cls    string `json:"cls"`
	Dob    string `json:"dob"`
	Gender string `json:"gender"`
	Phone  string `json:"phone"`
	Email  string `json:"email"`
	Status string `json:"status"`
}

type RosterRecentItem struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	When   string `json:"when"`
	Status string `json:"status"`
	Detail string `json:"detail"`
}

type SchoolRostersResponse struct {
	InstitutionID int64              `json:"institution_id"`
	Me            SettingsMe         `json:"me"`
	Audience      string             `json:"audience"`
	File          RosterFileMeta     `json:"file"`
	Mapping       [][]string         `json:"mapping"`
	Summary       RosterSummary      `json:"summary"`
	Rows          []RosterRowItem    `json:"rows"`
	Recent        []RosterRecentItem `json:"recent"`
}

type RosterRowCreateInput struct {
	Audience string `json:"audience"`
	First    string `json:"first"`
	Last     string `json:"last"`
	Cls      string `json:"cls"`
	Dob      string `json:"dob"`
	Gender   string `json:"gender"`
	Phone    string `json:"phone"`
	Email    string `json:"email"`
}

type RosterRowPatchInput struct {
	First  *string `json:"first"`
	Last   *string `json:"last"`
	Cls    *string `json:"cls"`
	Phone  *string `json:"phone"`
	Email  *string `json:"email"`
	Status *string `json:"status"`
}

type RosterIDsInput struct {
	Audience string  `json:"audience"`
	IDs      []int64 `json:"ids"`
}

type RosterDispatchInput struct {
	Channel string `json:"channel"`
	Count   int    `json:"count"`
}

var defaultRosterMapping = [][]string{
	{"First Name", "First Name"},
	{"Last Name", "Last Name"},
	{"Date of Birth", "Date of Birth"},
	{"Gender", "Gender"},
	{"Class", "Class / Grade"},
	{"Parent Phone", "Parent Phone"},
	{"Parent Email", "Parent Email"},
}

func isValidEmail(v string) bool {
	s := strings.TrimSpace(v)
	if s == "" || !strings.Contains(s, "@") {
		return false
	}
	_, err := mail.ParseAddress(s)
	return err == nil
}

func normalizeAudience(a string) string {
	switch strings.TrimSpace(a) {
	case "Teachers", "Parents":
		return strings.TrimSpace(a)
	default:
		return "Students"
	}
}

func (s *PostgresStore) ensureStagingBatch(ctx context.Context, instID int64, audience string) (int64, error) {
	var batchID int64
	err := s.pool.QueryRow(ctx, `
		SELECT id FROM school_roster_batches
		 WHERE institution_id = $1 AND status = 'Staging'
		 ORDER BY id DESC LIMIT 1`, instID).Scan(&batchID)
	if err == nil {
		return batchID, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, err
	}
	mapJSON, _ := json.Marshal(defaultRosterMapping)
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_roster_batches (institution_id, audience, file_name, file_size, total_rows, status, when_label, mapping_json)
		VALUES ($1, $2, 'School Roster.csv', '0 KB', 0, 'Staging', 'Today', $3)
		RETURNING id`, instID, normalizeAudience(audience), mapJSON).Scan(&batchID)
	return batchID, err
}

func (s *PostgresStore) SchoolRosters(ctx context.Context, user identity.User, audience string) (SchoolRostersResponse, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return SchoolRostersResponse{}, err
	}
	aud := normalizeAudience(audience)
	batchID, err := s.ensureStagingBatch(ctx, instID, aud)
	if err != nil {
		return SchoolRostersResponse{}, fmt.Errorf("ensure staging batch: %w", err)
	}

	var unread int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND read_at IS NULL`, user.ID).Scan(&unread); err != nil {
		return SchoolRostersResponse{}, fmt.Errorf("count unread notifications: %w", err)
	}
	initial := "A"
	if t := strings.TrimSpace(user.FullName); len(t) > 0 {
		initial = strings.ToUpper(t[:1])
	}
	resp := SchoolRostersResponse{
		InstitutionID: instID,
		Me: SettingsMe{
			Name:          user.FullName,
			Role:          "School Administrator",
			Initial:       initial,
			Notifications: unread,
		},
		Audience: aud,
		Mapping:  defaultRosterMapping,
		Rows:     []RosterRowItem{},
		Recent:   []RosterRecentItem{},
	}

	var readyOff, reviewOff, dupOff, missingCnt int
	var mapRaw []byte
	if err := s.pool.QueryRow(ctx, `
		SELECT file_name, file_size, ready_offset, review_offset, duplicates_offset, missing_count, mapping_json
		  FROM school_roster_batches
		 WHERE id = $1`, batchID).
		Scan(&resp.File.Name, &resp.File.Size, &readyOff, &reviewOff, &dupOff, &missingCnt, &mapRaw); err != nil {
		return resp, fmt.Errorf("load staging batch: %w", err)
	}
	var parsedMap [][]string
	if json.Unmarshal(mapRaw, &parsedMap) == nil && len(parsedMap) > 0 {
		resp.Mapping = parsedMap
	}

	rows, err := s.pool.Query(ctx, `
		SELECT id, row_num, first_name, last_name, class_label, dob, gender, parent_phone, parent_email, status
		  FROM school_roster_rows
		 WHERE batch_id = $1 AND status <> 'Imported'
		 ORDER BY sort_order, id`, batchID)
	if err != nil {
		return resp, fmt.Errorf("load roster rows: %w", err)
	}
	defer rows.Close()

	var readyCnt, reviewCnt, dupCnt int
	for rows.Next() {
		var r RosterRowItem
		if err := rows.Scan(&r.ID, &r.N, &r.First, &r.Last, &r.Cls, &r.Dob, &r.Gender, &r.Phone, &r.Email, &r.Status); err != nil {
			return resp, err
		}
		switch r.Status {
		case "Ready":
			readyCnt++
		case "Missing email":
			reviewCnt++
		case "Duplicate":
			dupCnt++
		}
		resp.Rows = append(resp.Rows, r)
	}
	if err := rows.Err(); err != nil {
		return resp, err
	}

	resp.Summary = RosterSummary{
		Ready:      readyOff + readyCnt,
		Review:     reviewOff + reviewCnt,
		Duplicates: dupOff + dupCnt,
		Missing:    missingCnt,
	}
	resp.Summary.Total = resp.Summary.Ready + resp.Summary.Review + resp.Summary.Duplicates + resp.Summary.Missing
	resp.File.Rows = resp.Summary.Total

	recRows, err := s.pool.Query(ctx, `
		SELECT id, file_name, when_label, status, detail_label
		  FROM school_roster_batches
		 WHERE institution_id = $1 AND status <> 'Staging'
		 ORDER BY id DESC
		 LIMIT 10`, instID)
	if err != nil {
		return resp, fmt.Errorf("load recent imports: %w", err)
	}
	defer recRows.Close()
	for recRows.Next() {
		var rec RosterRecentItem
		if err := recRows.Scan(&rec.ID, &rec.Name, &rec.When, &rec.Status, &rec.Detail); err != nil {
			return resp, err
		}
		resp.Recent = append(resp.Recent, rec)
	}
	if err := recRows.Err(); err != nil {
		return resp, err
	}

	return resp, nil
}

func (s *PostgresStore) AddRosterRow(ctx context.Context, user identity.User, in RosterRowCreateInput, ip string) (RosterRowItem, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return RosterRowItem{}, err
	}
	batchID, err := s.ensureStagingBatch(ctx, instID, in.Audience)
	if err != nil {
		return RosterRowItem{}, err
	}
	first := strings.TrimSpace(in.First)
	last := strings.TrimSpace(in.Last)
	email := strings.TrimSpace(in.Email)
	status := "Ready"
	if !isValidEmail(email) {
		status = "Missing email"
	}

	var r RosterRowItem
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_roster_rows (
			batch_id, institution_id, row_num, first_name, last_name,
			class_label, dob, gender, parent_phone, parent_email, status, sort_order
		) VALUES (
			$1, $2,
			COALESCE((SELECT MAX(row_num) + 1 FROM school_roster_rows WHERE batch_id = $1), 1),
			$3, $4, $5, $6, $7, $8, $9, $10,
			COALESCE((SELECT MAX(sort_order) + 1 FROM school_roster_rows WHERE batch_id = $1), 1)
		)
		RETURNING id, row_num, first_name, last_name, class_label, dob, gender, parent_phone, parent_email, status`,
		batchID, instID, first, last, strings.TrimSpace(in.Cls), strings.TrimSpace(in.Dob),
		strings.TrimSpace(in.Gender), strings.TrimSpace(in.Phone), email, status,
	).Scan(&r.ID, &r.N, &r.First, &r.Last, &r.Cls, &r.Dob, &r.Gender, &r.Phone, &r.Email, &r.Status)
	if err != nil {
		return RosterRowItem{}, fmt.Errorf("insert roster row: %w", err)
	}
	s.appendAudit(ctx, instID, user.FullName, "Added roster record", fmt.Sprintf("%s %s (%s)", r.First, r.Last, r.Cls), ip)
	return r, nil
}

func (s *PostgresStore) UpdateRosterRow(ctx context.Context, user identity.User, rowID int64, patch RosterRowPatchInput) (RosterRowItem, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return RosterRowItem{}, err
	}

	var curStatus, curEmail string
	err = s.pool.QueryRow(ctx, `SELECT status, parent_email FROM school_roster_rows WHERE id = $1 AND institution_id = $2`, rowID, instID).
		Scan(&curStatus, &curEmail)
	if errors.Is(err, pgx.ErrNoRows) {
		return RosterRowItem{}, ErrNotFound
	}
	if err != nil {
		return RosterRowItem{}, err
	}

	nextEmail := curEmail
	if patch.Email != nil {
		nextEmail = strings.TrimSpace(*patch.Email)
	}
	nextStatus := curStatus
	if patch.Status != nil && *patch.Status != "" {
		nextStatus = *patch.Status
	} else if curStatus == "Missing email" && isValidEmail(nextEmail) {
		nextStatus = "Ready"
	}

	var r RosterRowItem
	err = s.pool.QueryRow(ctx, `
		UPDATE school_roster_rows
		   SET first_name = COALESCE($3, first_name),
		       last_name = COALESCE($4, last_name),
		       class_label = COALESCE($5, class_label),
		       parent_phone = COALESCE($6, parent_phone),
		       parent_email = $7,
		       status = $8,
		       updated_at = NOW()
		 WHERE id = $1 AND institution_id = $2
		 RETURNING id, row_num, first_name, last_name, class_label, dob, gender, parent_phone, parent_email, status`,
		rowID, instID, patch.First, patch.Last, patch.Cls, patch.Phone, nextEmail, nextStatus,
	).Scan(&r.ID, &r.N, &r.First, &r.Last, &r.Cls, &r.Dob, &r.Gender, &r.Phone, &r.Email, &r.Status)
	if err != nil {
		return RosterRowItem{}, fmt.Errorf("update roster row: %w", err)
	}
	return r, nil
}

func (s *PostgresStore) RemoveRosterRows(ctx context.Context, user identity.User, ids []int64) (int64, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return 0, err
	}
	if len(ids) == 0 {
		return 0, nil
	}
	tag, err := s.pool.Exec(ctx, `DELETE FROM school_roster_rows WHERE institution_id = $1 AND id = ANY($2)`, instID, ids)
	if err != nil {
		return 0, fmt.Errorf("remove roster rows: %w", err)
	}
	return tag.RowsAffected(), nil
}

func (s *PostgresStore) ImportRosterRows(ctx context.Context, user identity.User, in RosterIDsInput, ip string) (int64, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return 0, err
	}
	aud := normalizeAudience(in.Audience)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var imported int64
	if len(in.IDs) > 0 {
		tag, err := tx.Exec(ctx, `
			UPDATE school_roster_rows
			   SET status = 'Imported', updated_at = NOW()
			 WHERE institution_id = $1 AND id = ANY($2) AND status <> 'Imported'`, instID, in.IDs)
		if err != nil {
			return 0, err
		}
		imported = tag.RowsAffected()
	} else {
		tag, err := tx.Exec(ctx, `
			UPDATE school_roster_rows
			   SET status = 'Imported', updated_at = NOW()
			 WHERE institution_id = $1 AND status = 'Ready'`, instID)
		if err != nil {
			return 0, err
		}
		imported = tag.RowsAffected()
	}

	if imported > 0 {
		whenLbl := schoolday.Now().Format("Today, 3:04 PM")
		detail := fmt.Sprintf("%d records", imported)
		fileName := fmt.Sprintf("%s Roster Import.csv", aud)
		if _, err := tx.Exec(ctx, `
			INSERT INTO school_roster_batches (institution_id, audience, file_name, file_size, total_rows, status, when_label, detail_label)
			VALUES ($1, $2, $3, '', $4, 'Completed', $5, $6)`,
			instID, aud, fileName, imported, whenLbl, detail); err != nil {
			return 0, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	if imported > 0 {
		s.appendAudit(ctx, instID, user.FullName, "Imported roster batch", fmt.Sprintf("%d %s imported", imported, strings.ToLower(aud)), ip)
	}
	return imported, nil
}

func (s *PostgresStore) DispatchRosterCodes(ctx context.Context, user identity.User, in RosterDispatchInput, ip string) (int, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return 0, err
	}
	cnt := in.Count
	if cnt <= 0 {
		cnt = 1
	}
	label := "Printed Parent Claim QR codes"
	if strings.EqualFold(in.Channel, "sms") {
		label = "Sent Parent Claim codes via SMS"
	}
	s.appendAudit(ctx, instID, user.FullName, label, fmt.Sprintf("%d families", cnt), ip)
	return cnt, nil
}

// ---- HTTP handlers for School Rosters ---------------------------------------

func (h *Handler) getSchoolRosters(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	resp, err := h.store.SchoolRosters(r.Context(), user, r.URL.Query().Get("audience"))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can manage rosters.")
	case err != nil:
		serverError(w, "load school rosters", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, resp)
	}
}

func (h *Handler) postRosterRow(w http.ResponseWriter, r *http.Request) {
	var in RosterRowCreateInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide roster row fields.")
		return
	}
	if strings.TrimSpace(in.First) == "" || strings.TrimSpace(in.Last) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_name", "First and last name are required.")
		return
	}
	user := identity.UserFrom(r.Context())
	row, err := h.store.AddRosterRow(r.Context(), user, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can add roster rows.")
	case err != nil:
		serverError(w, "add roster row", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, row)
	}
}

func (h *Handler) patchRosterRow(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Roster row not found.")
		return
	}
	var in RosterRowPatchInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide valid updates.")
		return
	}
	user := identity.UserFrom(r.Context())
	row, err := h.store.UpdateRosterRow(r.Context(), user, id, in)
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can edit roster rows.")
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Roster row not found.")
	case err != nil:
		serverError(w, "update roster row", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, row)
	}
}

func (h *Handler) postRemoveRosterRows(w http.ResponseWriter, r *http.Request) {
	var in RosterIDsInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please specify rows to remove.")
		return
	}
	user := identity.UserFrom(r.Context())
	removed, err := h.store.RemoveRosterRows(r.Context(), user, in.IDs)
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can remove roster rows.")
	case err != nil:
		serverError(w, "remove roster rows", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"removed": removed})
	}
}

func (h *Handler) postImportRosterRows(w http.ResponseWriter, r *http.Request) {
	var in RosterIDsInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please specify rows to import.")
		return
	}
	user := identity.UserFrom(r.Context())
	imported, err := h.store.ImportRosterRows(r.Context(), user, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can import rosters.")
	case err != nil:
		serverError(w, "import roster rows", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"imported": imported})
	}
}

func (h *Handler) postDispatchRosterCodes(w http.ResponseWriter, r *http.Request) {
	var in RosterDispatchInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please specify dispatch channel.")
		return
	}
	ch := strings.ToLower(strings.TrimSpace(in.Channel))
	if ch != "qr" && ch != "sms" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_channel", "Channel must be qr or sms.")
		return
	}
	user := identity.UserFrom(r.Context())
	cnt, err := h.store.DispatchRosterCodes(r.Context(), user, in, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can issue claim codes.")
	case err != nil:
		serverError(w, "dispatch roster codes", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"channel": ch, "count": cnt})
	}
}
