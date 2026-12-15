package family

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	approvalsPrefix  = "/api/v1/family/portal/approvals/"
	officeHourPrefix = "/api/v1/family/portal/office-hours/"
	attendancePrefix = "/api/v1/family/portal/attendance/"
)

// ---- DTOs --------------------------------------------------------------------

type PortalApprovalItem struct {
	ID            int64      `json:"id"`
	RefKey        string     `json:"ref_key"`
	Item          string     `json:"item"`
	Child         string     `json:"child"`
	Requested     string     `json:"requested"`
	Teacher       string     `json:"teacher"`
	Verified      bool       `json:"verified"`
	Rating        string     `json:"rating"`
	PriceUGX      int64      `json:"price_ugx"`
	Status        string     `json:"status"`
	PaymentMethod string     `json:"payment_method"`
	DecidedAt     *time.Time `json:"decided_at,omitempty"`
}

type PortalOfficeHour struct {
	ID       int64      `json:"id"`
	Slot     string     `json:"slot"`
	Teacher  string     `json:"teacher"`
	Place    string     `json:"place"`
	Booked   bool       `json:"booked"`
	BookedAt *time.Time `json:"booked_at,omitempty"`
}

type ParentApprovalsResponse struct {
	Approvals   []PortalApprovalItem `json:"approvals"`
	OfficeHours []PortalOfficeHour   `json:"office_hours"`
}

type AttendanceChildOption struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type AttendanceFeedDay struct {
	ID       int64  `json:"id"`
	ChildKey string `json:"child_key"`
	Day      string `json:"day"`
	Detail   string `json:"detail"`
	Status   string `json:"status"`
}

type AbsenceExcuseRecord struct {
	ID         int64     `json:"id"`
	ChildKey   string    `json:"child_key"`
	ChildName  string    `json:"child_name"`
	Reason     string    `json:"reason"`
	Note       string    `json:"note"`
	ExcuseDate string    `json:"excuse_date"`
	CreatedAt  time.Time `json:"created_at"`
}

type ParentAttendanceResponse struct {
	Children []AttendanceChildOption `json:"children"`
	Feed     []AttendanceFeedDay     `json:"feed"`
	Excuses  []AbsenceExcuseRecord   `json:"excuses"`
}

type ExcuseAbsenceInput struct {
	ChildKey  string `json:"child_key"`
	ChildName string `json:"child_name"`
	Reason    string `json:"reason"`
	Note      string `json:"note"`
}

// ---- Store methods -----------------------------------------------------------

func (s *PostgresStore) ParentApprovals(ctx context.Context, userID int64) (ParentApprovalsResponse, error) {
	out := ParentApprovalsResponse{
		Approvals:   []PortalApprovalItem{},
		OfficeHours: []PortalOfficeHour{},
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, ref_key, item_title, child_name, requested_label, teacher_name,
		       verified, rating_label, price_ugx, status, payment_method, decided_at
		  FROM family_booking_approvals
		 WHERE parent_user_id = $1
		 ORDER BY id ASC`, userID)
	if err != nil {
		return out, fmt.Errorf("load family approvals: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var it PortalApprovalItem
		if err := rows.Scan(&it.ID, &it.RefKey, &it.Item, &it.Child, &it.Requested, &it.Teacher,
			&it.Verified, &it.Rating, &it.PriceUGX, &it.Status, &it.PaymentMethod, &it.DecidedAt); err != nil {
			return out, err
		}
		out.Approvals = append(out.Approvals, it)
	}

	ohRows, err := s.pool.Query(ctx, `
		SELECT id, slot_label, teacher_name, place_label, booked, booked_at
		  FROM family_office_hours
		 WHERE parent_user_id = $1
		 ORDER BY id ASC`, userID)
	if err != nil {
		return out, fmt.Errorf("load office hours: %w", err)
	}
	defer ohRows.Close()
	for ohRows.Next() {
		var oh PortalOfficeHour
		if err := ohRows.Scan(&oh.ID, &oh.Slot, &oh.Teacher, &oh.Place, &oh.Booked, &oh.BookedAt); err != nil {
			return out, err
		}
		out.OfficeHours = append(out.OfficeHours, oh)
	}
	return out, nil
}

func (s *PostgresStore) DecidePortalApproval(ctx context.Context, userID, approvalID int64, decision, paymentMethod string) (PortalApprovalItem, error) {
	if decision != "approved" && decision != "declined" {
		return PortalApprovalItem{}, fmt.Errorf("invalid decision %q", decision)
	}
	if decision == "approved" && strings.TrimSpace(paymentMethod) == "" {
		paymentMethod = "MTN MoMo"
	}
	var it PortalApprovalItem
	err := s.pool.QueryRow(ctx, `
		UPDATE family_booking_approvals
		   SET status = $3,
		       payment_method = $4,
		       decided_at = now()
		 WHERE id = $1 AND parent_user_id = $2
		RETURNING id, ref_key, item_title, child_name, requested_label, teacher_name,
		          verified, rating_label, price_ugx, status, payment_method, decided_at`,
		approvalID, userID, decision, paymentMethod).Scan(
		&it.ID, &it.RefKey, &it.Item, &it.Child, &it.Requested, &it.Teacher,
		&it.Verified, &it.Rating, &it.PriceUGX, &it.Status, &it.PaymentMethod, &it.DecidedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return PortalApprovalItem{}, pgx.ErrNoRows
	}
	return it, err
}

func (s *PostgresStore) BookOfficeHour(ctx context.Context, userID, slotID int64) (PortalOfficeHour, error) {
	var oh PortalOfficeHour
	err := s.pool.QueryRow(ctx, `
		UPDATE family_office_hours
		   SET booked = true, booked_at = now()
		 WHERE id = $1 AND parent_user_id = $2
		RETURNING id, slot_label, teacher_name, place_label, booked, booked_at`,
		slotID, userID).Scan(&oh.ID, &oh.Slot, &oh.Teacher, &oh.Place, &oh.Booked, &oh.BookedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return PortalOfficeHour{}, pgx.ErrNoRows
	}
	return oh, err
}

func (s *PostgresStore) ParentAttendance(ctx context.Context, userID int64, childKey string) (ParentAttendanceResponse, error) {
	out := ParentAttendanceResponse{
		Children: []AttendanceChildOption{},
		Feed:     []AttendanceFeedDay{},
		Excuses:  []AbsenceExcuseRecord{},
	}
	childSeen := map[string]bool{}
	cRows, err := s.pool.Query(ctx, `
		SELECT DISTINCT child_key, child_name
		  FROM family_attendance_records
		 WHERE parent_user_id = $1
		 ORDER BY child_key ASC`, userID)
	if err != nil {
		return out, fmt.Errorf("load attendance children: %w", err)
	}
	defer cRows.Close()
	for cRows.Next() {
		var c AttendanceChildOption
		if err := cRows.Scan(&c.ID, &c.Name); err != nil {
			return out, err
		}
		if !childSeen[c.ID] {
			childSeen[c.ID] = true
			out.Children = append(out.Children, c)
		}
	}

	// Fallback to parent_portal_children if attendance records only seeded one default child.
	pcRows, err := s.pool.Query(ctx, `
		SELECT child_key, full_name
		  FROM parent_portal_children
		 WHERE parent_user_id = $1
		 ORDER BY id ASC`, userID)
	if err == nil {
		defer pcRows.Close()
		for pcRows.Next() {
			var c AttendanceChildOption
			if pcRows.Scan(&c.ID, &c.Name) == nil && !childSeen[c.ID] {
				childSeen[c.ID] = true
				out.Children = append(out.Children, c)
			}
		}
	}

	activeChild := strings.TrimSpace(childKey)
	if activeChild == "" && len(out.Children) > 0 {
		activeChild = out.Children[0].ID
	}

	fRows, err := s.pool.Query(ctx, `
		SELECT id, child_key, day_label, detail, status
		  FROM family_attendance_records
		 WHERE parent_user_id = $1 AND ($2 = '' OR child_key = $2)
		 ORDER BY sort_order ASC, id ASC`, userID, activeChild)
	if err != nil {
		return out, fmt.Errorf("load attendance feed: %w", err)
	}
	defer fRows.Close()
	for fRows.Next() {
		var d AttendanceFeedDay
		if err := fRows.Scan(&d.ID, &d.ChildKey, &d.Day, &d.Detail, &d.Status); err != nil {
			return out, err
		}
		out.Feed = append(out.Feed, d)
	}

	// If this specific child has no rows yet, fall back to the parent's primary child feed.
	if len(out.Feed) == 0 && activeChild != "" {
		fRows2, err2 := s.pool.Query(ctx, `
			SELECT id, child_key, day_label, detail, status
			  FROM family_attendance_records
			 WHERE parent_user_id = $1
			 ORDER BY sort_order ASC, id ASC LIMIT 7`, userID)
		if err2 == nil {
			defer fRows2.Close()
			for fRows2.Next() {
				var d AttendanceFeedDay
				if fRows2.Scan(&d.ID, &d.ChildKey, &d.Day, &d.Detail, &d.Status) == nil {
					out.Feed = append(out.Feed, d)
				}
			}
		}
	}

	eRows, err := s.pool.Query(ctx, `
		SELECT id, child_key, child_name, reason, note, to_char(excuse_date, 'YYYY-MM-DD'), created_at
		  FROM family_absence_excuses
		 WHERE parent_user_id = $1
		 ORDER BY created_at DESC LIMIT 20`, userID)
	if err != nil {
		return out, fmt.Errorf("load absence excuses: %w", err)
	}
	defer eRows.Close()
	for eRows.Next() {
		var rec AbsenceExcuseRecord
		if err := eRows.Scan(&rec.ID, &rec.ChildKey, &rec.ChildName, &rec.Reason, &rec.Note, &rec.ExcuseDate, &rec.CreatedAt); err != nil {
			return out, err
		}
		out.Excuses = append(out.Excuses, rec)
	}
	return out, nil
}

func (s *PostgresStore) ExcuseAbsence(ctx context.Context, userID int64, in ExcuseAbsenceInput) (AbsenceExcuseRecord, error) {
	childKey := strings.TrimSpace(in.ChildKey)
	if childKey == "" {
		childKey = "k1"
	}
	childName := strings.TrimSpace(in.ChildName)
	if childName == "" {
		childName = "Child"
	}
	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		reason = "Sick"
	}
	note := strings.TrimSpace(in.Note)

	var rec AbsenceExcuseRecord
	err := s.pool.QueryRow(ctx, `
		INSERT INTO family_absence_excuses (parent_user_id, child_key, child_name, reason, note)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, child_key, child_name, reason, note, to_char(excuse_date, 'YYYY-MM-DD'), created_at`,
		userID, childKey, childName, reason, note).Scan(
		&rec.ID, &rec.ChildKey, &rec.ChildName, &rec.Reason, &rec.Note, &rec.ExcuseDate, &rec.CreatedAt)
	if err != nil {
		return rec, err
	}

	detail := fmt.Sprintf("Excused (%s)", reason)
	if note != "" {
		detail = fmt.Sprintf("Excused (%s) · %s", reason, note)
	}
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO family_attendance_records (parent_user_id, child_key, child_name, day_label, detail, status, sort_order)
		VALUES ($1, $2, $3, 'Today', $4, 'excused', 0)
		ON CONFLICT (parent_user_id, child_key, day_label)
		DO UPDATE SET detail = EXCLUDED.detail, status = 'excused'`,
		userID, childKey, childName, detail)
	return rec, nil
}

// ---- HTTP Handlers -----------------------------------------------------------

func (h *Handler) getPortalApprovals(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	resp, err := h.store.ParentApprovals(r.Context(), user.ID)
	if err != nil {
		serverError(w, "load parent approvals", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) postDecidePortalApproval(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_id", "Invalid approval id.")
		return
	}
	var body struct {
		Decision      string `json:"decision"`
		PaymentMethod string `json:"payment_method"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid decision JSON body.")
		return
	}
	if body.Decision != "approved" && body.Decision != "declined" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_decision", "Decision must be approved or declined.")
		return
	}
	item, err := h.store.DecidePortalApproval(r.Context(), user.ID, id, body.Decision, body.PaymentMethod)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Approval request not found.")
		return
	}
	if err != nil {
		serverError(w, "decide parent approval", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, item)
}

func (h *Handler) postBookOfficeHour(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_id", "Invalid office hour id.")
		return
	}
	oh, err := h.store.BookOfficeHour(r.Context(), user.ID, id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Office hour slot not found.")
		return
	}
	if err != nil {
		serverError(w, "book office hour", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, oh)
}

func (h *Handler) getPortalAttendance(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	childKey := r.URL.Query().Get("child")
	resp, err := h.store.ParentAttendance(r.Context(), user.ID, childKey)
	if err != nil {
		serverError(w, "load parent attendance", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) postExcuseAbsence(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in ExcuseAbsenceInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid excuse payload.")
		return
	}
	rec, err := h.store.ExcuseAbsence(r.Context(), user.ID, in)
	if err != nil {
		serverError(w, "record absence excuse", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}
