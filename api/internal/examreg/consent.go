package examreg

import (
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A guardian's consent to an exam application (School Connect mockup 07) comes from a parent linked to the learner,
// who is asked in their own account and answers there. The learner types their guardian's contact details, but can
// never record the consent themself.
const (
	pathConsents      = pathExams + "guardian-consents/"
	consentNone       = "none"
	consentRequested  = "requested"
	consentApproved   = "approved"
	consentDeclined   = "declined"
	parentConsentLink = "/family/approvals"
	maxDetail         = 120
	dateLayout        = "2006-01-02"
)

// linkedParent is SQL true when $parent is an approved parent of the application's learner (alias a).
const linkedParent = `EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
	JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
	JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
	WHERE sp.user_id = a.learner_id AND pp.user_id = $1 AND l.consent_status = 'approved')`

// guardianConsent is where the consent stands, as both the learner and the school read it.
type guardianConsent struct {
	Status      string     `json:"status"`
	By          string     `json:"by"`
	At          *time.Time `json:"at"`
	RequestedAt *time.Time `json:"requested_at"`
}

func consentStatus(requested *time.Time, decision string) string {
	switch {
	case decision != "":
		return decision
	case requested != nil:
		return consentRequested
	default:
		return consentNone
	}
}

// details checks a candidate's typed details: each is a single value, text at most maxDetail characters, a date of birth is a
// past calendar date, an email is an address, and a guardian's consent is not the learner's to give.
func details(raw []byte, part string) (any, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	m, err := objectOf(raw)
	if err != nil {
		return nil, err
	}
	delete(m, "consent")
	for k, v := range m {
		switch v.(type) {
		case string, float64, bool, nil:
		default:
			return nil, bad(fmt.Sprintf("The %s detail %q is a single value.", part, k))
		}
		if s, _ := v.(string); len([]rune(s)) > maxDetail {
			return nil, bad(fmt.Sprintf("Keep each %s detail under %d characters.", part, maxDetail))
		}
	}
	if dob, _ := m["date_of_birth"].(string); dob != "" {
		at, err := time.Parse(dateLayout, dob)
		if err != nil || !at.Before(time.Now()) {
			return nil, bad("Give the date of birth as a past date, year first (2010-03-14).")
		}
	}
	if email, _ := m["email"].(string); email != "" {
		if a, err := mail.ParseAddress(email); err != nil || a.Address != email {
			return nil, bad("That email address doesn't look right.")
		}
	}
	return m, nil
}

// askConsent asks the learner's linked parents to consent to the application.
func (h *Handler) askConsent(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		status, _, err := lockOwn(ctx, tx, app, me)
		if err != nil {
			return err
		}
		if !slices.Contains(editable, status) {
			return conflict("This application has already been sent.")
		}
		var parents int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM parent_portal_parentstudentlink l
			JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
			WHERE sp.user_id = $1 AND l.consent_status = 'approved'`, me).Scan(&parents); err != nil {
			return fmt.Errorf("parents: %w", err)
		}
		if parents == 0 {
			return conflict("Link a parent or guardian to your Maple account first, so they can consent.")
		}
		tag, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET guardian_consent_requested_at = now(),
			guardian_consent_decision = NULL, guardian_consent_by = NULL, guardian_consent_at = NULL, updated_at = now()
			WHERE id = $1 AND guardian_consent_decision IS DISTINCT FROM 'approved'`, app)
		if err != nil {
			return fmt.Errorf("ask consent: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil
		}
		a, err := load(ctx, tx, "a.id = $1", app)
		if err != nil {
			return err
		}
		return inbox.NotifyParents(ctx, dbgen.New(tx), me, inbox.Note{Kind: noteKind, Title: "Consent to an exam application",
			Body: fmt.Sprintf("%s asks for your consent to sit %s %d at %s.", a.LearnerName, a.Exam, a.Year, a.SchoolName),
			Link: parentConsentLink})
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeApp(w, r, http.StatusOK, "a.id = $1", app)
}

// parent is the signed-in parent; consent is theirs to give.
func parent(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	u := identity.UserFrom(r.Context())
	if u.Role != "parent" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "A parent or guardian gives this consent.")
		return identity.User{}, false
	}
	return u, true
}

type consentItem struct {
	Application int64      `json:"application"`
	Reference   string     `json:"reference"`
	LearnerName string     `json:"learner_name"`
	Exam        string     `json:"exam"`
	Year        int        `json:"year"`
	SchoolName  string     `json:"school_name"`
	Status      string     `json:"status"`
	RequestedAt *time.Time `json:"requested_at"`
	DecidedAt   *time.Time `json:"decided_at"`
}

const consentSelect = `SELECT a.id, u.full_name, a.exam_code, a.exam_year, i.name, a.guardian_consent_requested_at,
	COALESCE(a.guardian_consent_decision, ''), a.guardian_consent_at
	FROM exam_registration_applications a
	JOIN accounts_user u ON u.id = a.learner_id
	JOIN institutions_institution i ON i.id = a.school_id
	WHERE a.guardian_consent_requested_at IS NOT NULL AND ` + linkedParent

func scanConsent(row pgx.Row) (consentItem, error) {
	var c consentItem
	var decision string
	if err := row.Scan(&c.Application, &c.LearnerName, &c.Exam, &c.Year, &c.SchoolName, &c.RequestedAt, &decision, &c.DecidedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return c, errNotFound
		}
		return c, fmt.Errorf("consent: %w", err)
	}
	c.Reference = reference(c.Exam, c.Year, c.Application)
	c.Status = consentStatus(c.RequestedAt, decision)
	return c, nil
}

// consents lists the exam applications the parent's children asked them to consent to, newest first.
func (h *Handler) consents(w http.ResponseWriter, r *http.Request) {
	u, ok := parent(w, r)
	if !ok {
		return
	}
	rows, err := h.pool.Query(r.Context(), consentSelect+" ORDER BY a.guardian_consent_requested_at DESC LIMIT 50", u.ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	defer rows.Close()
	out := []consentItem{}
	for rows.Next() {
		c, err := scanConsent(rows)
		if err != nil {
			fail(w, r, err)
			return
		}
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

// decideConsent records the parent's answer while the application can still change; a sent one's consent stands.
func (h *Handler) decideConsent(w http.ResponseWriter, r *http.Request) {
	u, ok := parent(w, r)
	var in struct {
		Decision string `json:"decision"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	if in.Decision != consentApproved && in.Decision != consentDeclined {
		fail(w, r, bad("Choose approved or declined."))
		return
	}
	app := pathID(r, "app")
	ctx := r.Context()
	var item consentItem
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var status string
		var learnerID int64
		err := tx.QueryRow(ctx, `SELECT a.status, a.learner_id FROM exam_registration_applications a
			WHERE a.id = $2 AND a.guardian_consent_requested_at IS NOT NULL AND `+linkedParent+` FOR UPDATE`, u.ID, app).Scan(&status, &learnerID)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("consent: %w", err)
		}
		if !slices.Contains(editable, status) {
			return conflict("This application has been sent, so its consent stands.")
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET guardian_consent_decision = $2,
			guardian_consent_by = $3, guardian_consent_at = now(), updated_at = now() WHERE id = $1`, app, in.Decision, u.ID); err != nil {
			return fmt.Errorf("decide consent: %w", err)
		}
		if item, err = scanConsent(tx.QueryRow(ctx, consentSelect+" AND a.id = $2", u.ID, app)); err != nil {
			return err
		}
		verb := "gave their consent to"
		if in.Decision == consentDeclined {
			verb = "declined"
		}
		return tellLearner(ctx, tx, learnerID, app, "Guardian consent",
			fmt.Sprintf("%s %s your %s %d application.", u.FullName, verb, item.Exam, item.Year), false)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, item)
}

// consentOf reads the application's consent for scanApp.
func consentOf(requested *time.Time, decision, by string, at *time.Time) guardianConsent {
	return guardianConsent{Status: consentStatus(requested, decision), By: by, At: at, RequestedAt: requested}
}
