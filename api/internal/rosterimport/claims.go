package rosterimport

// Parent claim codes for the learners an import added: printed on the Parent Claim cards, or texted to the parent's
// phone from the roster. Texts are recorded in sms_outbox (provider "sandbox"); Maple has no SMS provider yet.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	sendPrint      = "print"
	sendSMS        = "sms"
	smsPurpose     = "claim_code"
	maxSchoolInSMS = 60
)

type codeCard struct {
	N         int32     `json:"n"`
	Learner   string    `json:"learner"`
	Class     string    `json:"class"`
	Phone     string    `json:"phone"`
	Email     string    `json:"email"`
	Code      string    `json:"code"`
	ExpiresAt time.Time `json:"expires_at"`
}

func (h *Handler) issueCodes(ctx context.Context, school, id, user int64, in rowsRequest) (map[string]any, error) {
	if in.Send != sendPrint && in.Send != sendSMS {
		return nil, badRequest("Print the codes or send them by SMS.")
	}
	learners, err := h.importedLearners(ctx, school, id, in.Rows)
	if err != nil {
		return nil, err
	}
	viewer, err := h.claims.Viewer(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("viewer: %w", err)
	}
	issue := h.claims.IssueClaimCode
	if in.Send == sendPrint {
		issue = h.claims.ReplaceClaimCode
	}
	var ended int64
	cards := make([]codeCard, 0, len(learners))
	for _, r := range learners {
		issued, err := issue(ctx, viewer, r.PersonID.Int64)
		if errors.Is(err, family.ErrForbidden) || errors.Is(err, family.ErrNotFound) {
			return nil, refusal{http.StatusForbidden, "permission_denied", "Only the school's leaders or registrar can issue claim codes."}
		}
		if err != nil {
			return nil, fmt.Errorf("claim code for row %d: %w", r.N, err)
		}
		ended += issued.Ended
		p := r.person
		cards = append(cards, codeCard{N: r.N, Learner: p.FullName(), Class: p.Class, Phone: p.Phone, Email: p.Email, Code: issued.Code, ExpiresAt: issued.ExpiresAt})
	}
	if in.Send == sendPrint {
		detail := fmt.Sprintf("Parent Claim cards ready for %s.", map[bool]string{true: "1 family", false: fmt.Sprintf("%d families", len(cards))}[len(cards) == 1])
		if ended > 0 {
			detail += " The codes they had before no longer work."
		}
		return map[string]any{"codes": cards, "detail": detail}, nil
	}
	return h.text(ctx, school, user, cards)
}

// importedLearners are the learners the import added, those in rows when any are named.
func (h *Handler) importedLearners(ctx context.Context, school, id int64, ns []int32) ([]row, error) {
	imp, err := h.q.RosterImportOfSchool(ctx, dbgen.RosterImportOfSchoolParams{ID: id, SchoolID: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, refusal{http.StatusNotFound, "not_found", "Not found."}
	}
	if err != nil {
		return nil, fmt.Errorf("import: %w", err)
	}
	if imp.Audience != AudienceStudents {
		return nil, refusal{http.StatusConflict, "not_learners", "Claim codes are for the parents of learners."}
	}
	read, err := readImport(ctx, h.q, imp)
	if err != nil {
		return nil, err
	}
	var out []row
	for _, r := range read.rows {
		if r.State == "imported" && r.PersonID.Valid && (len(ns) == 0 || slices.Contains(ns, r.N)) {
			out = append(out, r)
		}
	}
	if len(out) == 0 {
		return nil, refusal{http.StatusConflict, "not_imported", "Import these learners first: claim codes are issued for learners already on Maple."}
	}
	return out, nil
}

// text records a claim code message to each parent phone the roster has.
func (h *Handler) text(ctx context.Context, school, user int64, cards []codeCard) (map[string]any, error) {
	name, err := h.q.SchoolName(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("school name: %w", err)
	}
	if utf8.RuneCountInString(name) > maxSchoolInSMS {
		name = string([]rune(name)[:maxSchoolInSMS])
	}
	var sent, skipped int
	for _, c := range cards {
		if c.Phone == "" {
			skipped++
			continue
		}
		body := fmt.Sprintf("%s: the Maple claim code for %s is %s. Enter it in the Maple app to link your child's account. It works once, for 30 days.",
			name, c.Learner, c.Code)
		if err := h.q.RecordSMS(ctx, dbgen.RecordSMSParams{
			SchoolID: pgtype.Int8{Int64: school, Valid: true}, ToPhone: c.Phone, Body: body, Purpose: smsPurpose,
			SentBy: pgtype.Int8{Int64: user, Valid: true},
		}); err != nil {
			return nil, fmt.Errorf("record the text for row %d: %w", c.N, err)
		}
		sent++
	}
	detail := fmt.Sprintf("Parent claim codes sent by SMS to %s.", plural(sent, "parent"))
	if skipped > 0 {
		detail += map[bool]string{true: " 1 row has no phone number.", false: fmt.Sprintf(" %d rows have no phone number.", skipped)}[skipped == 1]
	}
	return map[string]any{"sent": sent, "skipped": skipped, "detail": detail}, nil
}
