package admissions

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// next is the stage an inquiry moves to, or why it can't move.
func next(i dbgen.SchoolInquiry) (string, error) {
	if i.ConsentStatus.String != "granted" {
		return "", refusal{http.StatusConflict, "no_consent", "The family hasn't authorised contact, so this inquiry stays where it is until they do."}
	}
	at := slices.Index(Pipeline, i.Stage)
	switch {
	case at < 0:
		return "", refusal{http.StatusConflict, "closed", "This inquiry is closed."}
	case at == len(Pipeline)-1:
		return "", refusal{http.StatusConflict, "enrolled", "This family has already enrolled."}
	}
	return Pipeline[at+1], nil
}

// advance moves an inquiry to the next stage of the pipeline.
func (h *Handler) advance(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return
	}
	var moved dbgen.SchoolInquiry
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := h.q.WithTx(tx)
		i, err := q.InquiryOfSchool(r.Context(), dbgen.InquiryOfSchoolParams{ID: id, SchoolID: school})
		if errors.Is(err, pgx.ErrNoRows) {
			return refusal{http.StatusNotFound, "not_found", "Not found."}
		}
		if err != nil {
			return err
		}
		stage, err := next(i)
		if err != nil {
			return err
		}
		if err := q.MoveInquiry(r.Context(), dbgen.MoveInquiryParams{ID: id, SchoolID: school, Stage: stage, MovedBy: userRef(identity.UserFrom(r.Context()).ID)}); err != nil {
			return err
		}
		i.Stage = stage
		moved = i
		return nil
	})
	if err != nil {
		answer(w, "advance", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, inquiry(moved))
}

const (
	minPurpose = 3
	maxPurpose = 200
	maxTitle   = 120
	maxSub     = 160
	defaultSub = "Admissions announcement"
)

// exportRow is one inquiry as exported: contact details only where the family authorised them.
type exportRow struct {
	Ref     string `json:"ref"`
	Name    string `json:"name"`
	Level   string `json:"level"`
	Program string `json:"program"`
	Date    string `json:"date"`
	Stage   string `json:"stage"`
	Phone   string `json:"phone"`
	Email   string `json:"email"`
}

// export hands the school the term's inquiries for a purpose it states, and logs who exported what and why.
func (h *Handler) export(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in struct {
		Purpose string `json:"purpose"`
		Term    int64  `json:"term"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	purpose := strings.TrimSpace(in.Purpose)
	if n := utf8.RuneCountInString(purpose); n < minPurpose || n > maxPurpose {
		httpx.WriteError(w, http.StatusBadRequest, "purpose_required", "Say why you are exporting these inquiries (3 to 200 characters).")
		return
	}
	list, err := h.exportList(r.Context(), school, in.Term)
	if err != nil {
		answer(w, "export", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	name, err := h.q.AdmissionsPersonName(r.Context(), me)
	if err != nil {
		serverError(w, "exporter", err)
		return
	}
	rows := make([]exportRow, len(list))
	for i, q := range list {
		c := released(q)
		rows[i] = exportRow{Ref: q.Ref, Name: q.Name, Level: q.Level, Program: q.Program, Stage: q.Stage,
			Date: q.CreatedAt.Time.Format("2006-01-02"), Phone: c["phone"], Email: c["email"]}
	}
	if err := h.q.LogInquiryExport(r.Context(), dbgen.LogInquiryExportParams{SchoolID: school, ExportedBy: userRef(me), ByName: name,
		Purpose: purpose, Count: int32(len(rows))}); err != nil { //nolint:gosec // at most 500 inquiries
		serverError(w, "log export", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"by": name, "purpose": purpose, "count": len(rows), "rows": rows})
}

// exportList is the inquiries of the term asked for, or of the term the page opens on.
func (h *Handler) exportList(ctx context.Context, school, termID int64) ([]dbgen.SchoolInquiry, error) {
	terms, err := h.q.AdmissionsTerms(ctx, school)
	if err != nil {
		return nil, err
	}
	if len(terms) == 0 {
		return nil, refusal{http.StatusConflict, "no_term", "Add the school's terms first: admissions are counted by term."}
	}
	at := slices.IndexFunc(terms, func(t dbgen.AdmissionsTermsRow) bool { return t.ID == termID })
	if termID == 0 {
		if at = slices.IndexFunc(terms, func(t dbgen.AdmissionsTermsRow) bool { return t.IsActive }); at < 0 {
			at = 0
		}
	}
	if at < 0 {
		return nil, refusal{http.StatusNotFound, "not_found", "Not found."}
	}
	_, list, err := Records(ctx, h.q, school, terms[at])
	return list, err
}

// createCampaign schedules an admissions campaign for the school's School Network profile.
func (h *Handler) createCampaign(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in struct {
		Title string `json:"title"`
		Sub   string `json:"sub"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	title, sub := strings.TrimSpace(in.Title), strings.TrimSpace(in.Sub)
	if title == "" || utf8.RuneCountInString(title) > maxTitle {
		httpx.WriteError(w, http.StatusBadRequest, "title_required", "Give the campaign a title (up to 120 characters).")
		return
	}
	if sub == "" {
		sub = defaultSub
	}
	if utf8.RuneCountInString(sub) > maxSub {
		httpx.WriteError(w, http.StatusBadRequest, "sub_too_long", "Keep what it's about to 160 characters.")
		return
	}
	c, err := h.q.CreateCampaign(r.Context(), dbgen.CreateCampaignParams{SchoolID: school, Title: title, Sub: sub, CreatedBy: userRef(identity.UserFrom(r.Context()).ID)})
	if err != nil {
		serverError(w, "create campaign", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, campaign(c))
}
