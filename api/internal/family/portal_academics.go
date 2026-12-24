package family

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

type AcademicSubjectScore struct {
	Subject string `json:"subject"`
	Score   int    `json:"score"`
	// Delta is the change since the term before; nil when that term has no marks in the subject.
	Delta *int   `json:"delta"`
	Tone  string `json:"tone"`
	Icon  string `json:"icon"`
}

type AcademicHomework struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Topic   string `json:"topic"`
	Subject string `json:"subject"`
	Due     string `json:"due"`
	Date    string `json:"date"`
	Status  string `json:"status"`
	Tone    string `json:"tone"`
	Icon    string `json:"icon"`
	// Teacher set the work, with these instructions; empty on the design's stored rows.
	Teacher      string `json:"teacher"`
	Instructions string `json:"instructions"`
}

type AcademicGrade struct {
	ID         int64  `json:"id"`
	Assessment string `json:"assessment"`
	Title      string `json:"title"`
	Topic      string `json:"topic"`
	Subject    string `json:"subject"`
	Score      int    `json:"score"`
	Grade      string `json:"grade"`
	Date       string `json:"date"`
	Tone       string `json:"tone"`
	Icon       string `json:"icon"`
	// What the teacher sent back with the mark; empty where they sent nothing.
	Teacher      string `json:"teacher"`
	Comment      string `json:"comment"`
	Paper        string `json:"paper"`
	Voice        string `json:"voice"`
	VoiceSeconds int    `json:"voice_seconds"`
}

type AcademicTeacherNote struct {
	ID       int64  `json:"id"`
	Teacher  string `json:"teacher"`
	Role     string `json:"role"`
	Avatar   string `json:"avatar"`
	Duration string `json:"duration"`
	Text     string `json:"text"`
	Date     string `json:"date"`
}

type AcademicFeedback struct {
	// GradeID is the mark in grades the feedback is on; 0 when nothing is marked yet.
	GradeID  int64  `json:"grade_id"`
	Title    string `json:"title"`
	Topic    string `json:"topic"`
	Status   string `json:"status"`
	Score    string `json:"score"`
	Date     string `json:"date"`
	Duration string `json:"duration"`
	Text     string `json:"text"`
	Paper    string `json:"paper"`
	// Voice is the teacher's recording, when they sent one.
	Voice        string `json:"voice"`
	VoiceSeconds int    `json:"voice_seconds"`
}

type AcademicReportCard struct {
	ID     int64  `json:"id"`
	Title  string `json:"title"`
	Year   string `json:"year"`
	Status string `json:"status"`
	Date   string `json:"date"`
	Size   string `json:"size"`
	// File is the path of the card's file; empty until the card is published.
	File string `json:"file"`
}

type AcademicPastReport struct {
	ID   int64  `json:"id"`
	Term string `json:"term"`
	Size string `json:"size"`
	File string `json:"file"`
}

type ParentAcademicsResponse struct {
	Me              PortalMe               `json:"me"`
	Children        []PortalChild          `json:"children"`
	SelectedChildID string                 `json:"selected_child_id"`
	Term            string                 `json:"term"`
	AvailableTerms  []string               `json:"available_terms"`
	Subjects        []AcademicSubjectScore `json:"subjects"`
	Homework        []AcademicHomework     `json:"homework"`
	Grades          []AcademicGrade        `json:"grades"`
	TeacherNotes    []AcademicTeacherNote  `json:"teacher_notes"`
	Feedback        AcademicFeedback       `json:"feedback"`
	ReportCard      AcademicReportCard     `json:"report_card"`
	PastReports     []AcademicPastReport   `json:"past_reports"`
}

type ReportCardDownload struct {
	Filename string
	Content  string
}

func (s *PostgresStore) ParentAcademics(ctx context.Context, userID int64, childKey, term string) (ParentAcademicsResponse, error) {
	me, _, err := s.loadPortalMeAndPrefs(ctx, userID)
	if err != nil {
		return ParentAcademicsResponse{}, err
	}
	children, err := s.loadPortalChildren(ctx, userID)
	if err != nil {
		return ParentAcademicsResponse{}, err
	}

	selected := PortalChild{}
	for _, c := range children {
		if c.ID == childKey {
			selected = c
			break
		}
	}
	if selected.ID == "" && len(children) > 0 {
		selected = children[0]
	}

	requested := term
	if term == "" {
		term = selected.ActiveTerm
	}

	resp := ParentAcademicsResponse{
		Me:              me,
		Children:        children,
		SelectedChildID: selected.ID,
		Term:            term,
		AvailableTerms:  []string{},
		Subjects:        []AcademicSubjectScore{},
		Homework:        []AcademicHomework{},
		Grades:          []AcademicGrade{},
		TeacherNotes:    []AcademicTeacherNote{},
		PastReports:     []AcademicPastReport{},
		Feedback: AcademicFeedback{
			Title: "No marked work yet",
			Topic: "Marked work and what the teacher says about it appear here.",
		},
		ReportCard: AcademicReportCard{Title: "Term Report Card", Status: statusPending},
	}

	if term != "" {
		resp.AvailableTerms = append(resp.AvailableTerms, term)
	}
	if selected.ID == "" {
		return resp, nil
	}
	if stored, err := s.academicsStored(ctx, userID, selected.ID); err != nil {
		return resp, err
	} else if !stored && selected.StudentUserID != nil {
		return s.academicsFromRecords(ctx, userID, selected, requested, resp)
	}

	// Collect available terms from subjects & report cards.
	termSeen := map[string]bool{term: true}
	termRows, err := s.pool.Query(ctx, `
		SELECT DISTINCT term_label FROM (
			SELECT term_label FROM parent_child_subject_scores WHERE parent_user_id = $1 AND child_key = $2
			UNION
			SELECT term_label FROM parent_child_report_cards WHERE parent_user_id = $1 AND child_key = $2
		) t ORDER BY term_label DESC`, userID, selected.ID)
	if err == nil {
		defer termRows.Close()
		for termRows.Next() {
			var t string
			if err := termRows.Scan(&t); err == nil && t != "" && !termSeen[t] {
				termSeen[t] = true
				resp.AvailableTerms = append(resp.AvailableTerms, t)
			}
		}
	}

	// Subjects
	subRows, err := s.pool.Query(ctx, `
		SELECT subject, score, delta, tone, icon
		  FROM parent_child_subject_scores
		 WHERE parent_user_id = $1 AND child_key = $2 AND term_label = $3
		 ORDER BY sort_order, id`, userID, selected.ID, term)
	if err != nil {
		return resp, fmt.Errorf("load subjects: %w", err)
	}
	defer subRows.Close()
	for subRows.Next() {
		var r AcademicSubjectScore
		if err := subRows.Scan(&r.Subject, &r.Score, &r.Delta, &r.Tone, &r.Icon); err != nil {
			return resp, err
		}
		resp.Subjects = append(resp.Subjects, r)
	}
	if err := subRows.Err(); err != nil {
		return resp, err
	}

	// Homework
	hwRows, err := s.pool.Query(ctx, `
		SELECT id, title, topic, subject, due_label, date_label, status, tone, icon
		  FROM parent_child_homework
		 WHERE parent_user_id = $1 AND child_key = $2 AND term_label = $3
		 ORDER BY sort_order, id`, userID, selected.ID, term)
	if err != nil {
		return resp, fmt.Errorf("load homework: %w", err)
	}
	defer hwRows.Close()
	for hwRows.Next() {
		var r AcademicHomework
		if err := hwRows.Scan(&r.ID, &r.Title, &r.Topic, &r.Subject, &r.Due, &r.Date, &r.Status, &r.Tone, &r.Icon); err != nil {
			return resp, err
		}
		resp.Homework = append(resp.Homework, r)
	}
	if err := hwRows.Err(); err != nil {
		return resp, err
	}

	// Grades + featured annotated feedback
	grRows, err := s.pool.Query(ctx, `
		SELECT id, assessment, title, topic, subject, score, grade, date_label, tone, icon,
		       feedback_status, feedback_duration, feedback_text, feedback_paper_asset, is_featured_feedback
		  FROM parent_child_grades
		 WHERE parent_user_id = $1 AND child_key = $2 AND term_label = $3
		 ORDER BY sort_order, id`, userID, selected.ID, term)
	if err != nil {
		return resp, fmt.Errorf("load grades: %w", err)
	}
	defer grRows.Close()
	hasFeatured := false
	for grRows.Next() {
		var r AcademicGrade
		var fbStatus, fbDur, fbText, fbPaper string
		var featured bool
		if err := grRows.Scan(&r.ID, &r.Assessment, &r.Title, &r.Topic, &r.Subject, &r.Score, &r.Grade, &r.Date, &r.Tone, &r.Icon,
			&fbStatus, &fbDur, &fbText, &fbPaper, &featured); err != nil {
			return resp, err
		}
		r.Comment, r.Paper = fbText, assetPath(fbPaper)
		resp.Grades = append(resp.Grades, r)
		if featured && !hasFeatured {
			hasFeatured = true
			fbTopic := r.Topic
			if fbTopic == "Algebra" {
				fbTopic = "Algebra – Fractions"
			}
			resp.Feedback = AcademicFeedback{
				GradeID:  r.ID,
				Title:    r.Assessment,
				Topic:    fbTopic,
				Status:   fbStatus,
				Score:    fmt.Sprintf("%d%%", r.Score),
				Date:     r.Date,
				Duration: fbDur,
				Text:     fbText,
				Paper:    assetPath(fbPaper),
			}
		}
	}
	if err := grRows.Err(); err != nil {
		return resp, err
	}

	// Teacher voice notes
	noteRows, err := s.pool.Query(ctx, `
		SELECT id, teacher_name, teacher_role, avatar_asset, duration, body, date_label
		  FROM parent_child_teacher_notes
		 WHERE parent_user_id = $1 AND child_key = $2 AND term_label = $3
		 ORDER BY sort_order, id`, userID, selected.ID, term)
	if err != nil {
		return resp, fmt.Errorf("load teacher notes: %w", err)
	}
	defer noteRows.Close()
	for noteRows.Next() {
		var n AcademicTeacherNote
		var avatar string
		if err := noteRows.Scan(&n.ID, &n.Teacher, &n.Role, &avatar, &n.Duration, &n.Text, &n.Date); err != nil {
			return resp, err
		}
		n.Avatar = assetPath(avatar)
		resp.TeacherNotes = append(resp.TeacherNotes, n)
	}
	if err := noteRows.Err(); err != nil {
		return resp, err
	}

	// Report cards (current + past)
	rcRows, err := s.pool.Query(ctx, `
		SELECT id, term_label, title, academic_year, status, published_date, file_size, is_current
		  FROM parent_child_report_cards
		 WHERE parent_user_id = $1 AND child_key = $2
		 ORDER BY sort_order, id`, userID, selected.ID)
	if err != nil {
		return resp, fmt.Errorf("load report cards: %w", err)
	}
	defer rcRows.Close()
	for rcRows.Next() {
		var id int64
		var termLbl, title, year, status, pubDate, size string
		var isCurrent bool
		if err := rcRows.Scan(&id, &termLbl, &title, &year, &status, &pubDate, &size, &isCurrent); err != nil {
			return resp, err
		}
		if isCurrent {
			resp.ReportCard = AcademicReportCard{
				ID:     id,
				Title:  title,
				Year:   year,
				Status: status,
				Date:   pubDate,
				Size:   size,
				File:   storedCardPath(id),
			}
		} else {
			resp.PastReports = append(resp.PastReports, AcademicPastReport{
				ID:   id,
				Term: termLbl,
				Size: size,
				File: storedCardPath(id),
			})
		}
	}
	if err := rcRows.Err(); err != nil {
		return resp, err
	}

	return resp, nil
}

// storedCardPath is where a report card the design's rows describe is downloaded.
func storedCardPath(id int64) string {
	return academicsPrefix + "report-cards/" + strconv.FormatInt(id, 10) + "/download/"
}

func (s *PostgresStore) ReportCardFile(ctx context.Context, userID, reportID int64) (ReportCardDownload, error) {
	var childKey, termLbl, title, year, status, pubDate string
	err := s.pool.QueryRow(ctx, `
		SELECT r.child_key, r.term_label, r.title, r.academic_year, r.status, r.published_date
		  FROM parent_child_report_cards r
		 WHERE r.id = $1 AND r.parent_user_id = $2 AND `+childKeyStands, reportID, userID).
		Scan(&childKey, &termLbl, &title, &year, &status, &pubDate)
	if errors.Is(err, pgx.ErrNoRows) {
		return ReportCardDownload{}, ErrNotFound
	}
	if err != nil {
		return ReportCardDownload{}, fmt.Errorf("load report card: %w", err)
	}

	var childName, level, school string
	_ = s.pool.QueryRow(ctx, `
		SELECT display_name, level_label, school_name
		  FROM parent_portal_children
		 WHERE parent_user_id = $1 AND child_key = $2`, userID, childKey).
		Scan(&childName, &level, &school)
	if childName == "" {
		childName = childKey
	}

	var b strings.Builder
	b.WriteString("MAPLE ONLINE SCHOOL — OFFICIAL TERM REPORT CARD\n")
	b.WriteString("=================================================\n")
	fmt.Fprintf(&b, "Report:        %s\n", title)
	if year != "" {
		fmt.Fprintf(&b, "Academic Year: %s\n", year)
	}
	fmt.Fprintf(&b, "Term:          %s\n", termLbl)
	fmt.Fprintf(&b, "Learner:       %s (%s)\n", childName, level)
	fmt.Fprintf(&b, "School:        %s\n", school)
	fmt.Fprintf(&b, "Status:        %s", status)
	if pubDate != "" {
		fmt.Fprintf(&b, " (%s)", pubDate)
	}
	b.WriteString("\n\nSUBJECT PERFORMANCE\n-------------------\n")

	rows, err := s.pool.Query(ctx, `
		SELECT subject, score, delta
		  FROM parent_child_subject_scores
		 WHERE parent_user_id = $1 AND child_key = $2
		 ORDER BY sort_order, id`, userID, childKey)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var sub string
			var score, delta int
			if err := rows.Scan(&sub, &score, &delta); err == nil {
				fmt.Fprintf(&b, "- %-20s %3d%% (+%d%%)\n", sub, score, delta)
			}
		}
	}

	slug := strings.ToLower(strings.ReplaceAll(strings.ReplaceAll(childName+"-"+title, " ", "-"), ",", ""))
	return ReportCardDownload{
		Filename: slug + ".txt",
		Content:  b.String(),
	}, nil
}

// ---- HTTP handlers for Parent Academics -------------------------------------

func (h *Handler) getAcademics(w http.ResponseWriter, r *http.Request) {
	userID := identity.UserFrom(r.Context()).ID
	childKey := strings.TrimSpace(r.URL.Query().Get("child_id"))
	term := strings.TrimSpace(r.URL.Query().Get("term"))
	resp, err := h.store.ParentAcademics(r.Context(), userID, childKey, term)
	if err != nil {
		serverError(w, "load parent academics", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) downloadReportCard(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Report card not found.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	doc, err := h.store.ReportCardFile(r.Context(), userID, id)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Report card not found.")
	case err != nil:
		serverError(w, "download report card", err)
	default:
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, doc.Filename))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(doc.Content))
	}
}
