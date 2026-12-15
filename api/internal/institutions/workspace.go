package institutions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const workspacePrefix = "/api/v1/institutions/workspace/"

var validWorkspaceModules = []string{
	"attendance", "timetable", "report_cards", "library",
	"ledger", "accounting", "admissions", "growth",
	"profile", "subscription", "onboarding",
}

type WorkspaceResponse struct {
	InstitutionID int64           `json:"institution_id"`
	Module        string          `json:"module"`
	Me            SettingsMe      `json:"me"`
	Section       json.RawMessage `json:"section"`
	Shared        json.RawMessage `json:"shared"`
	LiveRecords   []any           `json:"live_records"`
}

type WorkspaceSaveInput struct {
	Section json.RawMessage `json:"section"`
}

type GateScanInput struct {
	StudentName string `json:"student_name"`
	ClassLabel  string `json:"class_label"`
	ScanMode    string `json:"scan_mode"`
	Status      string `json:"status"`
	BadgeCode   string `json:"badge_code"`
}

type GateScanRecord struct {
	ID          int64     `json:"id"`
	StudentName string    `json:"student_name"`
	ClassLabel  string    `json:"class_label"`
	ScanMode    string    `json:"scan_mode"`
	Status      string    `json:"status"`
	BadgeCode   string    `json:"badge_code"`
	ScannedAt   time.Time `json:"scanned_at"`
}

type TimetableSlotInput struct {
	DayLabel    string `json:"day_label"`
	TimeLabel   string `json:"time_label"`
	ClassLabel  string `json:"class_label"`
	Subject     string `json:"subject"`
	TeacherName string `json:"teacher_name"`
	Room        string `json:"room"`
	Status      string `json:"status"`
}

type TimetableSlotRecord struct {
	ID          int64  `json:"id"`
	DayLabel    string `json:"day_label"`
	TimeLabel   string `json:"time_label"`
	ClassLabel  string `json:"class_label"`
	Subject     string `json:"subject"`
	TeacherName string `json:"teacher_name"`
	Room        string `json:"room"`
	Status      string `json:"status"`
}

type ReportCardPublishInput struct {
	StudentName string `json:"student_name"`
	ClassLabel  string `json:"class_label"`
	TermLabel   string `json:"term_label"`
	Status      string `json:"status"`
}

type ReportCardApprovalRecord struct {
	ID          int64     `json:"id"`
	StudentName string    `json:"student_name"`
	ClassLabel  string    `json:"class_label"`
	TermLabel   string    `json:"term_label"`
	Status      string    `json:"status"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type LibraryItemInput struct {
	Title      string `json:"title"`
	Subject    string `json:"subject"`
	Grade      string `json:"grade"`
	Kind       string `json:"kind"`
	Visibility string `json:"visibility"`
	FolderName string `json:"folder_name"`
}

type LibraryItemRecord struct {
	ID         int64     `json:"id"`
	Title      string    `json:"title"`
	Subject    string    `json:"subject"`
	Grade      string    `json:"grade"`
	Kind       string    `json:"kind"`
	Visibility string    `json:"visibility"`
	FolderName string    `json:"folder_name"`
	CreatedAt  time.Time `json:"created_at"`
}

type AccountingJournalInput struct {
	EntryRef      string `json:"entry_ref"`
	EntryDate     string `json:"entry_date"`
	Description   string `json:"description"`
	DebitAccount  string `json:"debit_account"`
	CreditAccount string `json:"credit_account"`
	AmountUGX     int64  `json:"amount_ugx"`
	Status        string `json:"status"`
}

type AccountingJournalRecord struct {
	ID            int64     `json:"id"`
	EntryRef      string    `json:"entry_ref"`
	EntryDate     string    `json:"entry_date"`
	Description   string    `json:"description"`
	DebitAccount  string    `json:"debit_account"`
	CreditAccount string    `json:"credit_account"`
	AmountUGX     int64     `json:"amount_ugx"`
	Status        string    `json:"status"`
	CreatedAt     time.Time `json:"created_at"`
}

type AdmissionsInquiryInput struct {
	ApplicantName string `json:"applicant_name"`
	GradeApplying string `json:"grade_applying"`
	ParentContact string `json:"parent_contact"`
	Stage         string `json:"stage"`
	Source        string `json:"source"`
	Notes         string `json:"notes"`
}

type AdmissionsInquiryRecord struct {
	ID            int64     `json:"id"`
	ApplicantName string    `json:"applicant_name"`
	GradeApplying string    `json:"grade_applying"`
	ParentContact string    `json:"parent_contact"`
	Stage         string    `json:"stage"`
	Source        string    `json:"source"`
	Notes         string    `json:"notes"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type OnboardingCompleteInput struct {
	SchoolName string `json:"school_name"`
	Motto      string `json:"motto"`
	Curriculum string `json:"curriculum"`
	Published  bool   `json:"published"`
}

type OnboardingRevisionRecord struct {
	ID         int64     `json:"id"`
	SchoolName string    `json:"school_name"`
	Motto      string    `json:"motto"`
	Curriculum string    `json:"curriculum"`
	Published  bool      `json:"published"`
	UpdatedAt  time.Time `json:"updated_at"`
}

func (s *PostgresStore) buildAdminMe(user identity.User) SettingsMe {
	initial := "A"
	if t := strings.TrimSpace(user.FullName); len(t) > 0 {
		initial = strings.ToUpper(t[:1])
	}
	return SettingsMe{
		Name:          user.FullName,
		Role:          "School Administrator",
		Avatar:        schoolAssetPath("school/pp-mary.png"),
		Initial:       initial,
		Notifications: 3,
	}
}

func (s *PostgresStore) loadModuleLiveRecords(ctx context.Context, instID int64, module string) []any {
	out := []any{}
	switch module {
	case "attendance":
		rows, err := s.pool.Query(ctx, `
			SELECT id, student_name, class_label, scan_mode, status, badge_code, scanned_at
			  FROM school_admin_gate_scans WHERE institution_id = $1 ORDER BY scanned_at DESC LIMIT 30`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r GateScanRecord
				if rows.Scan(&r.ID, &r.StudentName, &r.ClassLabel, &r.ScanMode, &r.Status, &r.BadgeCode, &r.ScannedAt) == nil {
					out = append(out, r)
				}
			}
		}
	case "timetable":
		rows, err := s.pool.Query(ctx, `
			SELECT id, day_label, time_label, class_label, subject, teacher_name, room, status
			  FROM school_timetable_slots WHERE institution_id = $1 ORDER BY id DESC LIMIT 30`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r TimetableSlotRecord
				if rows.Scan(&r.ID, &r.DayLabel, &r.TimeLabel, &r.ClassLabel, &r.Subject, &r.TeacherName, &r.Room, &r.Status) == nil {
					out = append(out, r)
				}
			}
		}
	case "report_cards":
		rows, err := s.pool.Query(ctx, `
			SELECT id, student_name, class_label, term_label, status, updated_at
			  FROM school_report_card_approvals WHERE institution_id = $1 ORDER BY updated_at DESC LIMIT 30`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r ReportCardApprovalRecord
				if rows.Scan(&r.ID, &r.StudentName, &r.ClassLabel, &r.TermLabel, &r.Status, &r.UpdatedAt) == nil {
					out = append(out, r)
				}
			}
		}
	case "library":
		rows, err := s.pool.Query(ctx, `
			SELECT id, title, subject, grade, kind, visibility, folder_name, created_at
			  FROM school_library_items WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 30`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r LibraryItemRecord
				if rows.Scan(&r.ID, &r.Title, &r.Subject, &r.Grade, &r.Kind, &r.Visibility, &r.FolderName, &r.CreatedAt) == nil {
					out = append(out, r)
				}
			}
		}
	case "accounting", "ledger":
		rows, err := s.pool.Query(ctx, `
			SELECT id, entry_ref, entry_date, description, debit_account, credit_account, amount_ugx, status, created_at
			  FROM school_accounting_journals WHERE institution_id = $1 ORDER BY id DESC LIMIT 30`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r AccountingJournalRecord
				if rows.Scan(&r.ID, &r.EntryRef, &r.EntryDate, &r.Description, &r.DebitAccount, &r.CreditAccount, &r.AmountUGX, &r.Status, &r.CreatedAt) == nil {
					out = append(out, r)
				}
			}
		}
	case "admissions":
		rows, err := s.pool.Query(ctx, `
			SELECT id, applicant_name, grade_applying, parent_contact, stage, source, notes, updated_at
			  FROM school_admissions_inquiries WHERE institution_id = $1 ORDER BY updated_at DESC LIMIT 30`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r AdmissionsInquiryRecord
				if rows.Scan(&r.ID, &r.ApplicantName, &r.GradeApplying, &r.ParentContact, &r.Stage, &r.Source, &r.Notes, &r.UpdatedAt) == nil {
					out = append(out, r)
				}
			}
		}
	case "profile", "onboarding":
		rows, err := s.pool.Query(ctx, `
			SELECT id, school_name, motto, curriculum, published, updated_at
			  FROM school_public_profile_revisions WHERE institution_id = $1 ORDER BY id DESC LIMIT 10`, instID)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var r OnboardingRevisionRecord
				if rows.Scan(&r.ID, &r.SchoolName, &r.Motto, &r.Curriculum, &r.Published, &r.UpdatedAt) == nil {
					out = append(out, r)
				}
			}
		}
	}
	return out
}

func (s *PostgresStore) GetSchoolWorkspace(ctx context.Context, user identity.User, module string) (WorkspaceResponse, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return WorkspaceResponse{}, err
	}
	resp := WorkspaceResponse{
		InstitutionID: instID,
		Module:        module,
		Me:            s.buildAdminMe(user),
		Section:       json.RawMessage(`{}`),
		Shared:        json.RawMessage(`{}`),
		LiveRecords:   s.loadModuleLiveRecords(ctx, instID, module),
	}

	var payloadRaw []byte
	err = s.pool.QueryRow(ctx, `
		SELECT payload_json FROM school_admin_workspace_modules
		 WHERE institution_id = $1 AND module_key = $2`, instID, module).Scan(&payloadRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		// Fall back to primary seeded institution template if a brand-new school hasn't customized this module yet.
		err = s.pool.QueryRow(ctx, `
			SELECT payload_json FROM school_admin_workspace_modules
			 WHERE module_key = $1 ORDER BY institution_id ASC LIMIT 1`, module).Scan(&payloadRaw)
		if errors.Is(err, pgx.ErrNoRows) {
			return resp, nil
		}
	}
	if err != nil {
		return resp, fmt.Errorf("load workspace %s: %w", module, err)
	}

	var wrapper struct {
		Section json.RawMessage `json:"section"`
		Shared  json.RawMessage `json:"shared"`
	}
	if json.Unmarshal(payloadRaw, &wrapper) == nil {
		if len(wrapper.Section) > 0 {
			resp.Section = wrapper.Section
		}
		if len(wrapper.Shared) > 0 {
			resp.Shared = wrapper.Shared
		}
	}
	// Admissions and Growth cross-reference each other's latest section; inject the live companion module.
	companionKey, companionProp := "", ""
	switch module {
	case "admissions":
		companionKey, companionProp = "growth", "schoolGrowth"
	case "growth":
		companionKey, companionProp = "admissions", "admissionsHub"
	}
	if companionKey != "" {
		var compRaw []byte
		if err := s.pool.QueryRow(ctx, `
			SELECT payload_json FROM school_admin_workspace_modules
			 WHERE institution_id = $1 AND module_key = $2`, instID, companionKey).Scan(&compRaw); err == nil {
			var compWrap struct {
				Section json.RawMessage `json:"section"`
			}
			sharedMap := map[string]json.RawMessage{}
			if json.Unmarshal(compRaw, &compWrap) == nil && len(compWrap.Section) > 0 && json.Unmarshal(resp.Shared, &sharedMap) == nil {
				sharedMap[companionProp] = compWrap.Section
				if merged, err := json.Marshal(sharedMap); err == nil {
					resp.Shared = merged
				}
			}
		}
	}
	return resp, nil
}

func (s *PostgresStore) SaveSchoolWorkspace(ctx context.Context, user identity.User, module string, section json.RawMessage, ip string) (WorkspaceResponse, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return WorkspaceResponse{}, err
	}
	// Preserve existing shared metadata when updating section.
	var existingRaw []byte
	shared := json.RawMessage(`{}`)
	if err := s.pool.QueryRow(ctx, `
		SELECT payload_json FROM school_admin_workspace_modules
		 WHERE institution_id = $1 AND module_key = $2`, instID, module).Scan(&existingRaw); err == nil {
		var w struct {
			Shared json.RawMessage `json:"shared"`
		}
		if json.Unmarshal(existingRaw, &w) == nil && len(w.Shared) > 0 {
			shared = w.Shared
		}
	}

	payloadBytes, err := json.Marshal(map[string]json.RawMessage{
		"section": section,
		"shared":  shared,
	})
	if err != nil {
		return WorkspaceResponse{}, err
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO school_admin_workspace_modules (institution_id, module_key, payload_json, updated_at)
		VALUES ($1, $2, $3, NOW())
		ON CONFLICT (institution_id, module_key) DO UPDATE SET
			payload_json = EXCLUDED.payload_json,
			updated_at = NOW()`, instID, module, payloadBytes); err != nil {
		return WorkspaceResponse{}, fmt.Errorf("save workspace %s: %w", module, err)
	}
	s.appendAudit(ctx, instID, user.FullName, "Updated "+module+" workspace", "Saved changes in School Admin", ip)
	return s.GetSchoolWorkspace(ctx, user, module)
}

func (s *PostgresStore) RecordGateScan(ctx context.Context, user identity.User, in GateScanInput, ip string) (GateScanRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return GateScanRecord{}, err
	}
	mode := strings.TrimSpace(in.ScanMode)
	if mode != "Gate Entry" && mode != "Gate Exit" && mode != "Lesson Check" {
		mode = "Gate Entry"
	}
	status := strings.TrimSpace(in.Status)
	if status == "" {
		status = "On time"
	}
	var rec GateScanRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_admin_gate_scans (institution_id, student_name, class_label, scan_mode, status, badge_code, recorded_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, student_name, class_label, scan_mode, status, badge_code, scanned_at`,
		instID, strings.TrimSpace(in.StudentName), strings.TrimSpace(in.ClassLabel), mode, status, strings.TrimSpace(in.BadgeCode), user.ID,
	).Scan(&rec.ID, &rec.StudentName, &rec.ClassLabel, &rec.ScanMode, &rec.Status, &rec.BadgeCode, &rec.ScannedAt)
	if err != nil {
		return GateScanRecord{}, err
	}
	s.appendAudit(ctx, instID, user.FullName, "Recorded "+mode, fmt.Sprintf("%s (%s)", rec.StudentName, rec.Status), ip)
	return rec, nil
}

func (s *PostgresStore) SaveTimetableSlot(ctx context.Context, user identity.User, in TimetableSlotInput, ip string) (TimetableSlotRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return TimetableSlotRecord{}, err
	}
	status := strings.TrimSpace(in.Status)
	if status == "" {
		status = "Scheduled"
	}
	var rec TimetableSlotRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_timetable_slots (institution_id, day_label, time_label, class_label, subject, teacher_name, room, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, day_label, time_label, class_label, subject, teacher_name, room, status`,
		instID, strings.TrimSpace(in.DayLabel), strings.TrimSpace(in.TimeLabel), strings.TrimSpace(in.ClassLabel),
		strings.TrimSpace(in.Subject), strings.TrimSpace(in.TeacherName), strings.TrimSpace(in.Room), status,
	).Scan(&rec.ID, &rec.DayLabel, &rec.TimeLabel, &rec.ClassLabel, &rec.Subject, &rec.TeacherName, &rec.Room, &rec.Status)
	if err != nil {
		return TimetableSlotRecord{}, err
	}
	s.appendAudit(ctx, instID, user.FullName, "Scheduled timetable slot", fmt.Sprintf("%s %s · %s (%s)", rec.DayLabel, rec.TimeLabel, rec.Subject, rec.ClassLabel), ip)
	return rec, nil
}

func (s *PostgresStore) PublishReportCard(ctx context.Context, user identity.User, in ReportCardPublishInput, ip string) (ReportCardApprovalRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return ReportCardApprovalRecord{}, err
	}
	status := strings.TrimSpace(in.Status)
	if status != "Draft" && status != "Moderated" && status != "Approved" && status != "Published" {
		status = "Published"
	}
	term := strings.TrimSpace(in.TermLabel)
	if term == "" {
		term = "Term 2, 2026"
	}
	var rec ReportCardApprovalRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_report_card_approvals (institution_id, student_name, class_label, term_label, status, decided_by)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, student_name, class_label, term_label, status, updated_at`,
		instID, strings.TrimSpace(in.StudentName), strings.TrimSpace(in.ClassLabel), term, status, user.ID,
	).Scan(&rec.ID, &rec.StudentName, &rec.ClassLabel, &rec.TermLabel, &rec.Status, &rec.UpdatedAt)
	if err != nil {
		return ReportCardApprovalRecord{}, err
	}
	s.appendAudit(ctx, instID, user.FullName, "Report card "+strings.ToLower(status), fmt.Sprintf("%s (%s)", rec.StudentName, rec.ClassLabel), ip)
	return rec, nil
}

func (s *PostgresStore) CreateLibraryItem(ctx context.Context, user identity.User, in LibraryItemInput, ip string) (LibraryItemRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return LibraryItemRecord{}, err
	}
	vis := strings.TrimSpace(in.Visibility)
	if vis != "Private" && vis != "Network" && vis != "Public" {
		vis = "Private"
	}
	var rec LibraryItemRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_library_items (institution_id, title, subject, grade, kind, visibility, folder_name, uploaded_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, title, subject, grade, kind, visibility, folder_name, created_at`,
		instID, strings.TrimSpace(in.Title), strings.TrimSpace(in.Subject), strings.TrimSpace(in.Grade),
		strings.TrimSpace(in.Kind), vis, strings.TrimSpace(in.FolderName), user.ID,
	).Scan(&rec.ID, &rec.Title, &rec.Subject, &rec.Grade, &rec.Kind, &rec.Visibility, &rec.FolderName, &rec.CreatedAt)
	if err != nil {
		return LibraryItemRecord{}, err
	}
	s.appendAudit(ctx, instID, user.FullName, "Added library resource", fmt.Sprintf("%s (%s)", rec.Title, rec.Visibility), ip)
	return rec, nil
}

func (s *PostgresStore) CreateAccountingJournal(ctx context.Context, user identity.User, in AccountingJournalInput, ip string) (AccountingJournalRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return AccountingJournalRecord{}, err
	}
	ref := strings.TrimSpace(in.EntryRef)
	if ref == "" {
		ref = fmt.Sprintf("JE-%d", time.Now().Unix()%100000)
	}
	dt := strings.TrimSpace(in.EntryDate)
	if dt == "" {
		dt = time.Now().Format("Jan 2, 2006")
	}
	status := strings.TrimSpace(in.Status)
	if status != "Draft" && status != "Posted" && status != "Reversed" {
		status = "Posted"
	}
	var rec AccountingJournalRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_accounting_journals (institution_id, entry_ref, entry_date, description, debit_account, credit_account, amount_ugx, status, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING id, entry_ref, entry_date, description, debit_account, credit_account, amount_ugx, status, created_at`,
		instID, ref, dt, strings.TrimSpace(in.Description), strings.TrimSpace(in.DebitAccount), strings.TrimSpace(in.CreditAccount), in.AmountUGX, status, user.ID,
	).Scan(&rec.ID, &rec.EntryRef, &rec.EntryDate, &rec.Description, &rec.DebitAccount, &rec.CreditAccount, &rec.AmountUGX, &rec.Status, &rec.CreatedAt)
	if err != nil {
		return AccountingJournalRecord{}, err
	}
	s.appendAudit(ctx, instID, user.FullName, "Posted journal "+rec.EntryRef, fmt.Sprintf("%s (UGX %d)", rec.Description, rec.AmountUGX), ip)
	return rec, nil
}

func (s *PostgresStore) SaveAdmissionsInquiry(ctx context.Context, user identity.User, in AdmissionsInquiryInput, ip string) (AdmissionsInquiryRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return AdmissionsInquiryRecord{}, err
	}
	stage := strings.TrimSpace(in.Stage)
	if !slices.Contains([]string{"Inquiry", "Application", "Assessment", "Offer", "Enrolled"}, stage) {
		stage = "Inquiry"
	}
	var rec AdmissionsInquiryRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_admissions_inquiries (institution_id, applicant_name, grade_applying, parent_contact, stage, source, notes)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, applicant_name, grade_applying, parent_contact, stage, source, notes, updated_at`,
		instID, strings.TrimSpace(in.ApplicantName), strings.TrimSpace(in.GradeApplying), strings.TrimSpace(in.ParentContact),
		stage, strings.TrimSpace(in.Source), strings.TrimSpace(in.Notes),
	).Scan(&rec.ID, &rec.ApplicantName, &rec.GradeApplying, &rec.ParentContact, &rec.Stage, &rec.Source, &rec.Notes, &rec.UpdatedAt)
	if err != nil {
		return AdmissionsInquiryRecord{}, err
	}
	s.appendAudit(ctx, instID, user.FullName, "Admissions "+stage, fmt.Sprintf("%s (%s)", rec.ApplicantName, rec.GradeApplying), ip)
	return rec, nil
}

func (s *PostgresStore) CompleteOnboarding(ctx context.Context, user identity.User, in OnboardingCompleteInput, ip string) (OnboardingRevisionRecord, error) {
	instID, err := s.resolveAdminInstitution(ctx, user)
	if err != nil {
		return OnboardingRevisionRecord{}, err
	}
	name := strings.TrimSpace(in.SchoolName)
	curr := strings.TrimSpace(in.Curriculum)
	if curr == "" {
		curr = "UNEB"
	}
	var rec OnboardingRevisionRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO school_public_profile_revisions (institution_id, school_name, motto, curriculum, published, updated_by)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, school_name, motto, curriculum, published, updated_at`,
		instID, name, strings.TrimSpace(in.Motto), curr, in.Published, user.ID,
	).Scan(&rec.ID, &rec.SchoolName, &rec.Motto, &rec.Curriculum, &rec.Published, &rec.UpdatedAt)
	if err != nil {
		return OnboardingRevisionRecord{}, err
	}
	if name != "" {
		_, _ = s.pool.Exec(ctx, `UPDATE school_settings_profile SET school_name = $2, updated_at = NOW() WHERE institution_id = $1`, instID, name)
	}
	s.appendAudit(ctx, instID, user.FullName, "Saved school onboarding/profile", fmt.Sprintf("%s (%s)", rec.SchoolName, rec.Curriculum), ip)
	return rec, nil
}

// ---- HTTP handlers for School Admin Workspace & Actions ---------------------

func (h *Handler) getWorkspace(w http.ResponseWriter, r *http.Request) {
	mod := strings.TrimSpace(chi.URLParam(r, "module"))
	if !slices.Contains(validWorkspaceModules, mod) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_module", "Unknown school workspace module.")
		return
	}
	user := identity.UserFrom(r.Context())
	resp, err := h.store.GetSchoolWorkspace(r.Context(), user, mod)
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can access this workspace.")
	case err != nil:
		serverError(w, "load workspace "+mod, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, resp)
	}
}

func (h *Handler) putWorkspace(w http.ResponseWriter, r *http.Request) {
	mod := strings.TrimSpace(chi.URLParam(r, "module"))
	if !slices.Contains(validWorkspaceModules, mod) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_module", "Unknown school workspace module.")
		return
	}
	var in WorkspaceSaveInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || len(in.Section) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please provide module section data.")
		return
	}
	user := identity.UserFrom(r.Context())
	resp, err := h.store.SaveSchoolWorkspace(r.Context(), user, mod, in.Section, clientIP(r))
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can save this workspace.")
	case err != nil:
		serverError(w, "save workspace "+mod, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, resp)
	}
}

func (h *Handler) postGateScan(w http.ResponseWriter, r *http.Request) {
	var in GateScanInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.StudentName) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_scan", "Student name is required.")
		return
	}
	rec, err := h.store.RecordGateScan(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "record gate scan", rec, err)
}

func (h *Handler) postTimetableSlot(w http.ResponseWriter, r *http.Request) {
	var in TimetableSlotInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Subject) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_slot", "Subject and slot details are required.")
		return
	}
	rec, err := h.store.SaveTimetableSlot(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "save timetable slot", rec, err)
}

func (h *Handler) postReportCardPublish(w http.ResponseWriter, r *http.Request) {
	var in ReportCardPublishInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.StudentName) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_report", "Student name is required.")
		return
	}
	rec, err := h.store.PublishReportCard(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "publish report card", rec, err)
}

func (h *Handler) postLibraryItem(w http.ResponseWriter, r *http.Request) {
	var in LibraryItemInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Title) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_item", "Resource title is required.")
		return
	}
	rec, err := h.store.CreateLibraryItem(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "create library item", rec, err)
}

func (h *Handler) postAccountingJournal(w http.ResponseWriter, r *http.Request) {
	var in AccountingJournalInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.Description) == "" || in.AmountUGX <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_journal", "Description and positive UGX amount are required.")
		return
	}
	rec, err := h.store.CreateAccountingJournal(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "create accounting journal", rec, err)
}

func (h *Handler) postAdmissionsInquiry(w http.ResponseWriter, r *http.Request) {
	var in AdmissionsInquiryInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.ApplicantName) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_inquiry", "Applicant name is required.")
		return
	}
	rec, err := h.store.SaveAdmissionsInquiry(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "save admissions inquiry", rec, err)
}

func (h *Handler) postOnboardingComplete(w http.ResponseWriter, r *http.Request) {
	var in OnboardingCompleteInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || strings.TrimSpace(in.SchoolName) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_onboarding", "School name is required.")
		return
	}
	rec, err := h.store.CompleteOnboarding(r.Context(), identity.UserFrom(r.Context()), in, clientIP(r))
	writeActionResult(w, "complete onboarding", rec, err)
}

func writeActionResult(w http.ResponseWriter, action string, body any, err error) {
	switch {
	case errors.Is(err, ErrForbidden):
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only school leaders can perform this action.")
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	case err != nil:
		serverError(w, action, err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, body)
	}
}
