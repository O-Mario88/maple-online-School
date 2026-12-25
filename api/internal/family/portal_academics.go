package family

import (
	"context"
	"net/http"
	"strings"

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
	// ID is the assignment's, or minus the activity's.
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Topic   string `json:"topic"`
	Subject string `json:"subject"`
	Due     string `json:"due"`
	Date    string `json:"date"`
	Status  string `json:"status"`
	Tone    string `json:"tone"`
	Icon    string `json:"icon"`
	// Teacher set the work, with these instructions.
	Teacher      string `json:"teacher"`
	Instructions string `json:"instructions"`
}

type AcademicGrade struct {
	// ID is the assignment's, or minus the activity's.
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

	resp := ParentAcademicsResponse{
		Me:              me,
		Children:        children,
		SelectedChildID: selected.ID,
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

	if selected.StudentUserID == nil {
		return resp, nil
	}
	return s.academicsFromRecords(ctx, userID, selected, term, resp)
}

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
