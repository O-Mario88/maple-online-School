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

var errChildNotLinked = errors.New("child is not linked to this parent")

// ---- DTOs --------------------------------------------------------------------

type PortalApprovalItem struct {
	ID            int64      `json:"id"`
	RefKey        string     `json:"ref_key"`
	Item          string     `json:"item"`
	ChildUserID   int64      `json:"child_user_id"`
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
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type AttendanceFeedDay struct {
	ID          int64  `json:"id"`
	ChildUserID int64  `json:"child_user_id"`
	Day         string `json:"day"`
	Detail      string `json:"detail"`
	Status      string `json:"status"`
}

type AbsenceExcuseRecord struct {
	ID          int64     `json:"id"`
	ChildUserID int64     `json:"child_user_id"`
	ChildName   string    `json:"child_name"`
	Reason      string    `json:"reason"`
	Note        string    `json:"note"`
	ExcuseDate  string    `json:"excuse_date"`
	CreatedAt   time.Time `json:"created_at"`
}

type ParentAttendanceResponse struct {
	Children []AttendanceChildOption `json:"children"`
	Feed     []AttendanceFeedDay     `json:"feed"`
	Excuses  []AbsenceExcuseRecord   `json:"excuses"`
}

type ExcuseAbsenceInput struct {
	ChildUserID int64  `json:"child_user_id"`
	Reason      string `json:"reason"`
	Note        string `json:"note"`
}

// ---- Helpers -----------------------------------------------------------------

func (s *PostgresStore) linkedChildren(ctx context.Context, parentUserID int64) ([]AttendanceChildOption, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT su.id, su.full_name
		  FROM parent_portal_parentstudentlink l
		  JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		  JOIN accounts_user su ON su.id = sp.user_id
		 WHERE pp.user_id = $1 AND l.consent_status = 'approved'
		 ORDER BY l.id ASC`, parentUserID)
	if err != nil {
		return nil, fmt.Errorf("load linked children: %w", err)
	}
	defer rows.Close()
	children := []AttendanceChildOption{}
	seen := map[int64]bool{}
	for rows.Next() {
		var c AttendanceChildOption
		if err := rows.Scan(&c.ID, &c.Name); err != nil {
			return nil, err
		}
		if !seen[c.ID] {
			seen[c.ID] = true
			children = append(children, c)
		}
	}
	return children, rows.Err()
}

func (s *PostgresStore) linkedChildName(ctx context.Context, parentUserID, childUserID int64) (string, error) {
	var name string
	err := s.pool.QueryRow(ctx, `
		SELECT su.full_name
		  FROM parent_portal_parentstudentlink l
		  JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		  JOIN accounts_user su ON su.id = sp.user_id
		 WHERE pp.user_id = $1
		   AND sp.user_id = $2
		   AND l.consent_status = 'approved'
		 LIMIT 1`, parentUserID, childUserID).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errChildNotLinked
	}
	if err != nil {
		return "", fmt.Errorf("verify child link: %w", err)
	}
	return name, nil
}

// ---- Store methods -----------------------------------------------------------

func (s *PostgresStore) ParentApprovals(ctx context.Context, userID int64) (ParentApprovalsResponse, error) {
	out := ParentApprovalsResponse{
		Approvals:   []PortalApprovalItem{},
		OfficeHours: []PortalOfficeHour{},
	}
	rows, err := s.pool.Query(ctx, `
		SELECT a.id, a.ref_key, a.item_title, a.child_user_id, cu.full_name, a.requested_label, a.teacher_name,
		       a.verified, a.rating_label, a.price_ugx, a.status, a.payment_method, a.decided_at
		  FROM family_booking_approvals a
		  JOIN accounts_user cu ON cu.id = a.child_user_id
		 WHERE a.parent_user_id = $1
		   AND EXISTS (
		       SELECT 1
		         FROM parent_portal_parentstudentlink l
		         JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		         JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		        WHERE pp.user_id = a.parent_user_id
		          AND sp.user_id = a.child_user_id
		          AND l.consent_status = 'approved'
		   )
		 ORDER BY a.id ASC`, userID)
	if err != nil {
		return out, fmt.Errorf("load family approvals: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var it PortalApprovalItem
		if err := rows.Scan(&it.ID, &it.RefKey, &it.Item, &it.ChildUserID, &it.Child, &it.Requested, &it.Teacher,
			&it.Verified, &it.Rating, &it.PriceUGX, &it.Status, &it.PaymentMethod, &it.DecidedAt); err != nil {
			return out, err
		}
		out.Approvals = append(out.Approvals, it)
	}
	if err := rows.Err(); err != nil {
		return out, err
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
	return out, ohRows.Err()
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
		UPDATE family_booking_approvals a
		   SET status = $3,
		       payment_method = $4,
		       decided_at = now()
		  FROM accounts_user cu
		 WHERE a.id = $1
		   AND a.parent_user_id = $2
		   AND cu.id = a.child_user_id
		   AND EXISTS (
		       SELECT 1
		         FROM parent_portal_parentstudentlink l
		         JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		         JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		        WHERE pp.user_id = a.parent_user_id
		          AND sp.user_id = a.child_user_id
		          AND l.consent_status = 'approved'
		   )
		RETURNING a.id, a.ref_key, a.item_title, a.child_user_id, cu.full_name, a.requested_label, a.teacher_name,
		          a.verified, a.rating_label, a.price_ugx, a.status, a.payment_method, a.decided_at`,
		approvalID, userID, decision, paymentMethod).Scan(
		&it.ID, &it.RefKey, &it.Item, &it.ChildUserID, &it.Child, &it.Requested, &it.Teacher,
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

func (s *PostgresStore) ParentAttendance(ctx context.Context, userID int64, requestedChildID int64) (ParentAttendanceResponse, error) {
	out := ParentAttendanceResponse{
		Children: []AttendanceChildOption{},
		Feed:     []AttendanceFeedDay{},
		Excuses:  []AbsenceExcuseRecord{},
	}

	children, err := s.linkedChildren(ctx, userID)
	if err != nil {
		return out, err
	}
	out.Children = children

	var activeChildID int64
	if requestedChildID > 0 {
		found := false
		for _, c := range children {
			if c.ID == requestedChildID {
				found = true
				activeChildID = c.ID
				break
			}
		}
		if !found {
			return out, errChildNotLinked
		}
	} else if len(children) > 0 {
		activeChildID = children[0].ID
	} else {
		return out, nil
	}

	fRows, err := s.pool.Query(ctx, `
		SELECT id, child_user_id, day_label, detail, status
		  FROM family_attendance_records
		 WHERE parent_user_id = $1 AND child_user_id = $2
		 ORDER BY sort_order ASC, id ASC`, userID, activeChildID)
	if err != nil {
		return out, fmt.Errorf("load attendance feed: %w", err)
	}
	defer fRows.Close()
	for fRows.Next() {
		var d AttendanceFeedDay
		if err := fRows.Scan(&d.ID, &d.ChildUserID, &d.Day, &d.Detail, &d.Status); err != nil {
			return out, err
		}
		out.Feed = append(out.Feed, d)
	}
	if err := fRows.Err(); err != nil {
		return out, err
	}

	eRows, err := s.pool.Query(ctx, `
		SELECT e.id, e.child_user_id, cu.full_name, e.reason, e.note, to_char(e.excuse_date, 'YYYY-MM-DD'), e.created_at
		  FROM family_absence_excuses e
		  JOIN accounts_user cu ON cu.id = e.child_user_id
		 WHERE e.parent_user_id = $1 AND e.child_user_id = $2
		 ORDER BY e.created_at DESC LIMIT 20`, userID, activeChildID)
	if err != nil {
		return out, fmt.Errorf("load absence excuses: %w", err)
	}
	defer eRows.Close()
	for eRows.Next() {
		var rec AbsenceExcuseRecord
		if err := eRows.Scan(&rec.ID, &rec.ChildUserID, &rec.ChildName, &rec.Reason, &rec.Note, &rec.ExcuseDate, &rec.CreatedAt); err != nil {
			return out, err
		}
		out.Excuses = append(out.Excuses, rec)
	}
	return out, eRows.Err()
}

func (s *PostgresStore) ExcuseAbsence(ctx context.Context, userID int64, in ExcuseAbsenceInput) (AbsenceExcuseRecord, error) {
	if in.ChildUserID <= 0 {
		return AbsenceExcuseRecord{}, errChildNotLinked
	}
	childName, err := s.linkedChildName(ctx, userID, in.ChildUserID)
	if err != nil {
		return AbsenceExcuseRecord{}, err
	}

	reason := strings.TrimSpace(in.Reason)
	if reason == "" {
		reason = "Sick"
	}
	note := strings.TrimSpace(in.Note)

	var rec AbsenceExcuseRecord
	err = s.pool.QueryRow(ctx, `
		INSERT INTO family_absence_excuses (parent_user_id, child_user_id, reason, note)
		VALUES ($1, $2, $3, $4)
		RETURNING id, child_user_id, reason, note, to_char(excuse_date, 'YYYY-MM-DD'), created_at`,
		userID, in.ChildUserID, reason, note).Scan(
		&rec.ID, &rec.ChildUserID, &rec.Reason, &rec.Note, &rec.ExcuseDate, &rec.CreatedAt)
	if err != nil {
		return rec, err
	}
	rec.ChildName = childName

	detail := fmt.Sprintf("Excused (%s)", reason)
	if note != "" {
		detail = fmt.Sprintf("Excused (%s) · %s", reason, note)
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO family_attendance_records (parent_user_id, child_user_id, day_label, detail, status, sort_order)
		VALUES ($1, $2, 'Today', $3, 'excused', 0)
		ON CONFLICT (parent_user_id, child_user_id, day_label)
		DO UPDATE SET detail = EXCLUDED.detail, status = 'excused'`,
		userID, in.ChildUserID, detail); err != nil {
		return rec, fmt.Errorf("update attendance register for excuse: %w", err)
	}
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
	var childID int64
	if raw := strings.TrimSpace(r.URL.Query().Get("child")); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || parsed <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_child", "Child parameter must be a linked learner user id.")
			return
		}
		childID = parsed
	}
	resp, err := h.store.ParentAttendance(r.Context(), user.ID, childID)
	if errors.Is(err, errChildNotLinked) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "That child is not linked to your account.")
		return
	}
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
	if in.ChildUserID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_child", "Select a linked child before excusing an absence.")
		return
	}
	rec, err := h.store.ExcuseAbsence(r.Context(), user.ID, in)
	if errors.Is(err, errChildNotLinked) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "That child is not linked to your account.")
		return
	}
	if err != nil {
		serverError(w, "record absence excuse", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}
