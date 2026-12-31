package schoollearners

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/institutions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
)

const (
	invitePath = "/api/v1/schools/{school}/learner-invitations/"
	minePath   = "/api/v1/learner-invitations/"
	answerPath = minePath + "{invitation}/answer/"

	ageOfConsent = 18
	inviteDays   = 14
	// inviteLimit an hour is plenty for a school, and too few to try addresses with.
	inviteLimit  = 60
	inviteWindow = time.Hour
	maxMessage   = 1000

	noteInvite = "school_invite"
	noteAnswer = "school_invite_answer"
	invitesURL = "/invitations"

	stillWaiting = "waiting"
	joinedSchool = "joined"
	turnedDown   = "declined"
)

// WithMail sends the invitations' emails, whose links open the app at appURL.
func (h *Handler) WithMail(m signup.Mailer, appURL string) *Handler {
	h.mail, h.appURL = m, appURL
	return h
}

func (h *Handler) send(ctx context.Context, m signup.Message) {
	if h.mail == nil {
		return
	}
	if err := h.mail.Send(ctx, m); err != nil {
		// The school can invite again, and the notice in Maple stands.
		slog.ErrorContext(ctx, "schoollearners: send an invitation", "err", err)
	}
}

type inviteInput struct {
	Email    string `json:"email"`
	StreamID int64  `json:"stream_id"`
	Message  string `json:"message"`
}

func (in inviteInput) clean() (inviteInput, error) {
	addr, err := mail.ParseAddress(strings.TrimSpace(in.Email))
	if err != nil || addr.Name != "" {
		return in, invalid("%s", "Write the learner's email address.")
	}
	out := inviteInput{Email: strings.ToLower(addr.Address), StreamID: in.StreamID, Message: strings.TrimSpace(in.Message)}
	if len([]rune(out.Message)) > maxMessage {
		return out, invalid("Keep the message under %d characters.", maxMessage)
	}
	return out, nil
}

// invitee is the learner invited, and who has to agree for them.
type invitee struct {
	id          int64
	name        string
	needsParent bool
	// guardian is where the private link goes when no parent is linked on Maple.
	guardian string
}

// invite asks a learner who has a Maple account to join the school. Nothing about them changes until they agree.
func (h *Handler) invite(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in inviteInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("%s", "Send the learner's email and the class they would join, as JSON."))
		return
	}
	in, err := in.clean()
	if err != nil {
		fail(w, r, err)
		return
	}
	var who invitee
	var schoolName, token string
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		who, schoolName, token, err = invite(r.Context(), tx, school, identity.UserFrom(r.Context()).ID, in, time.Now())
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.send(r.Context(), signup.Message{To: in.Email, Subject: "You're invited to " + schoolName + " on Maple",
		Body: fmt.Sprintf("Hi %s,\n\n%s has invited you to join it on Maple Online School. You keep your own work.\n\n%sSign in and accept or decline it here:\n\n%s%s\n\n"+
			"If you weren't expecting this, ignore this email.\n", who.name, schoolName, quoted(in.Message), h.appURL, invitesURL)})
	if token != "" {
		h.send(r.Context(), signup.Message{To: who.guardian, Subject: schoolName + " has invited " + first(who.name) + " to join it on Maple",
			Body: fmt.Sprintf("Hello,\n\n%s has invited %s to join it on Maple Online School. You approved %s's account, so Maple asks you first.\n\n%s"+
				"Open this link within %d days to agree or decline:\n\n%s/consent?invitation=%s\n\n%s keeps their own work either way.\n",
				schoolName, first(who.name), first(who.name), quoted(in.Message), inviteDays, h.appURL, token, first(who.name))})
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"needs_parent": who.needsParent})
}

func quoted(message string) string {
	if message == "" {
		return ""
	}
	return "Their message:\n\n" + message + "\n\n"
}

func first(name string) string {
	if f := strings.Fields(name); len(f) > 0 {
		return f[0]
	}
	return "The learner"
}

func invite(ctx context.Context, tx pgx.Tx, school, staff int64, in inviteInput, now time.Time) (who invitee, schoolName, token string, err error) {
	var staffOK, schoolOK bool
	if err = tx.QueryRow(ctx, `SELECT i.name, i.verified_at IS NOT NULL, u.verified_at IS NOT NULL OR u.role = 'admin'
		FROM institutions_institution i, accounts_user u WHERE i.id = $1 AND u.id = $2`, school, staff).Scan(&schoolName, &schoolOK, &staffOK); err != nil {
		return who, "", "", fmt.Errorf("who invites: %w", err)
	}
	if !staffOK || !schoolOK {
		return who, "", "", refusal{http.StatusForbidden, "verification_required", institutions.CheckWaiting(staffOK)}
	}
	streams, err := Streams(ctx, tx, school)
	if err != nil {
		return who, "", "", err
	}
	if !slices.ContainsFunc(streams, func(s Stream) bool { return s.ID == in.StreamID }) {
		return who, "", "", invalid("%s", "Choose the class they would join.")
	}
	if who, err = findInvitee(ctx, tx, school, in.Email, now); err != nil {
		return who, "", "", err
	}
	var hash []byte
	if who.guardian != "" {
		if token, err = signup.NewConsentToken(); err != nil {
			return who, "", "", fmt.Errorf("the guardian's link: %w", err)
		}
		hash = signup.HashConsentToken(token)
	}
	// One that ran out unanswered makes way for this one.
	if _, err = tx.Exec(ctx, `UPDATE learner_invitations SET status = 'expired', settled_at = now()
		WHERE school_id = $1 AND learner_id = $2 AND status = 'open' AND expires_at <= $3`, school, who.id, now); err != nil {
		return who, "", "", fmt.Errorf("close the last invitation: %w", err)
	}
	tag, err := tx.Exec(ctx, `INSERT INTO learner_invitations (school_id, learner_id, stream_id, message, needs_parent, guardian_email, guardian_token, invited_by, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (school_id, learner_id) WHERE status = 'open' DO NOTHING`,
		school, who.id, in.StreamID, in.Message, who.needsParent, who.guardian, hash, staff, now.AddDate(0, 0, inviteDays))
	if err != nil {
		return who, "", "", fmt.Errorf("keep the invitation: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return who, "", "", refusal{http.StatusConflict, "already_invited", "Your school has already invited this learner. They haven't all answered yet."}
	}
	q := dbgen.New(tx)
	if err = inbox.Notify(ctx, q, who.id, inbox.Note{Kind: noteInvite, Title: "Invitation from " + schoolName, Body: schoolName + " invited you to join it. You keep your own work.", Link: invitesURL}); err != nil {
		return who, "", "", err
	}
	if who.needsParent && who.guardian == "" {
		err = inbox.NotifyParents(ctx, q, who.id, inbox.Note{Kind: noteInvite, Title: schoolName + " has invited " + who.name,
			Body: "They join when you and " + first(who.name) + " have both agreed.", Link: invitesURL})
	}
	return who, schoolName, token, err
}

// findInvitee is the learner whose account has this email, with who agrees for them. A learner whose age Maple doesn't
// know is taken to be under 18, unless they said they weren't when they signed up.
func findInvitee(ctx context.Context, tx pgx.Tx, school int64, email string, now time.Time) (invitee, error) {
	var who invitee
	var born *time.Time
	var guardian string
	var here, linked bool
	err := tx.QueryRow(ctx, `SELECT u.id, u.full_name, u.date_of_birth, u.guardian_status,
		EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = u.id AND m.institution_id = $2 AND m.role = 'student' AND m.status = 'active'),
		EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l JOIN accounts_studentprofile p ON p.id = l.student_profile_id
		         WHERE p.user_id = u.id AND l.consent_status = 'approved'),
		COALESCE((SELECT g.guardian_email FROM guardian_consent_requests g WHERE g.learner_id = u.id AND g.decision = 'approved' ORDER BY g.decided_at DESC, g.id DESC LIMIT 1), '')
		FROM accounts_user u WHERE lower(u.email) = $1 AND u.role = 'student' AND u.is_active`, email, school).
		Scan(&who.id, &who.name, &born, &guardian, &here, &linked, &who.guardian)
	if errors.Is(err, pgx.ErrNoRows) {
		return who, refusal{http.StatusNotFound, "not_found", "No learner on Maple signs in with that email. Check it with them, or add them from your roster."}
	}
	if err != nil {
		return who, fmt.Errorf("find the learner: %w", err)
	}
	if here {
		return who, refusal{http.StatusConflict, "already_here", who.name + " is already at your school."}
	}
	who.needsParent = guardian != "not_required"
	if born != nil {
		who.needsParent = schoolday.AgeOn(*born, now.In(kampala)) < ageOfConsent
	}
	if !who.needsParent || linked {
		who.guardian = ""
	}
	if who.needsParent && !linked && who.guardian == "" {
		return who, refusal{http.StatusConflict, "no_parent", "This learner is under 18 and no parent is linked to them on Maple, so nobody can agree for them. Ask their parent to link to them first."}
	}
	return who, nil
}

// Invitation is one waiting for the learner, or for their parent.
type Invitation struct {
	ID      int64  `json:"id"`
	School  string `json:"school"`
	Class   string `json:"class"`
	Message string `json:"message"`
	Learner string `json:"learner"`
	// Yours says the reader is the learner invited, not a parent of theirs.
	Yours         bool      `json:"yours"`
	NeedsParent   bool      `json:"needs_parent"`
	LearnerAgreed bool      `json:"learner_agreed"`
	ParentAgreed  bool      `json:"parent_agreed"`
	ExpiresAt     time.Time `json:"expires_at"`
}

// asked picks the invitations v that person $1 answers: their own, and those of a child under 18 they are linked to.
const asked = `(v.learner_id = $1 OR (v.needs_parent AND EXISTS (
	SELECT 1 FROM parent_portal_parentstudentlink l
	JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
	JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
	WHERE pp.user_id = $1 AND sp.user_id = v.learner_id AND l.consent_status = 'approved')))`

func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT v.id, i.name, COALESCE(c.title, ''), v.message, u.full_name, v.learner_id = $1,
		v.needs_parent, v.learner_agreed_at IS NOT NULL, v.parent_agreed_at IS NOT NULL, v.expires_at
		FROM learner_invitations v JOIN institutions_institution i ON i.id = v.school_id JOIN accounts_user u ON u.id = v.learner_id
		LEFT JOIN classes_class c ON c.id = v.stream_id
		WHERE v.status = 'open' AND v.expires_at > now() AND `+asked+` ORDER BY v.invited_at DESC, v.id DESC`, identity.UserFrom(r.Context()).ID)
	if err != nil {
		fail(w, r, fmt.Errorf("my invitations: %w", err))
		return
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Invitation])
	if err != nil {
		fail(w, r, fmt.Errorf("my invitations: %w", err))
		return
	}
	if list == nil {
		list = []Invitation{}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"invitations": list})
}

type answerInput struct {
	Accept *bool `json:"accept"`
}

func readAnswer(r *http.Request) (bool, error) {
	var in answerInput
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Accept == nil {
		return false, invalid("%s", "Say whether you accept, as JSON.")
	}
	return *in.Accept, nil
}

// answer is the learner's own yes or no, or their parent's.
func (h *Handler) answer(w http.ResponseWriter, r *http.Request) {
	accept, err := readAnswer(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	var status string
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		v, err := lockInvitation(r.Context(), tx, `v.id = $2 AND `+asked, me, pathID(r, "invitation"))
		if errors.Is(err, pgx.ErrNoRows) {
			return refusal{http.StatusNotFound, "not_found", "That invitation isn't yours to answer."}
		}
		if err != nil {
			return err
		}
		if !v.open {
			return refusal{http.StatusConflict, "settled", "This invitation has been answered or has run out."}
		}
		var parent *int64
		if v.learner != me {
			parent = &me
		}
		status, err = settleInvitation(r.Context(), tx, v, parent != nil, parent, accept)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": status})
}

// invitation is one being answered, its row locked.
type invitation struct {
	id, school, learner            int64
	stream, invitedBy              *int64
	open, needsParent              bool
	learnerAgreed, parentAgreed    bool
	schoolName, learnerName, class string
}

func lockInvitation(ctx context.Context, tx pgx.Tx, where string, args ...any) (invitation, error) {
	var v invitation
	err := tx.QueryRow(ctx, `SELECT v.id, v.school_id, v.learner_id, v.stream_id, v.invited_by, v.status = 'open' AND v.expires_at > now(), v.needs_parent,
		v.learner_agreed_at IS NOT NULL, v.parent_agreed_at IS NOT NULL, i.name, u.full_name, COALESCE((SELECT c.title FROM classes_class c WHERE c.id = v.stream_id), '')
		FROM learner_invitations v JOIN institutions_institution i ON i.id = v.school_id JOIN accounts_user u ON u.id = v.learner_id
		WHERE `+where+` FOR UPDATE OF v`, args...).
		Scan(&v.id, &v.school, &v.learner, &v.stream, &v.invitedBy, &v.open, &v.needsParent, &v.learnerAgreed, &v.parentAgreed, &v.schoolName, &v.learnerName, &v.class)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return v, fmt.Errorf("the invitation: %w", err)
	}
	return v, err
}

// settleInvitation keeps one answer. A no ends it; once everyone who must has said yes, the learner joins.
func settleInvitation(ctx context.Context, tx pgx.Tx, v invitation, asParent bool, parent *int64, accept bool) (string, error) {
	if !accept {
		if _, err := tx.Exec(ctx, `UPDATE learner_invitations SET status = 'declined', settled_at = now(), parent_id = COALESCE($2, parent_id) WHERE id = $1`, v.id, parent); err != nil {
			return "", fmt.Errorf("turn it down: %w", err)
		}
		return turnedDown, tellInviter(ctx, tx, v, v.learnerName+" won't be joining", "The invitation to "+v.schoolName+" was declined.")
	}
	if _, err := tx.Exec(ctx, `UPDATE learner_invitations SET
		learner_agreed_at = CASE WHEN $2 THEN learner_agreed_at ELSE COALESCE(learner_agreed_at, now()) END,
		parent_agreed_at = CASE WHEN $2 THEN COALESCE(parent_agreed_at, now()) ELSE parent_agreed_at END,
		parent_id = COALESCE($3, parent_id) WHERE id = $1`, v.id, asParent, parent); err != nil {
		return "", fmt.Errorf("keep the yes: %w", err)
	}
	learnerAgreed, parentAgreed := v.learnerAgreed || !asParent, v.parentAgreed || asParent
	if !learnerAgreed || (v.needsParent && !parentAgreed) {
		return stillWaiting, nil
	}
	return joinedSchool, join(ctx, tx, v)
}

// join makes the learner one of the school's, in the class they were invited to. When that class has filled up or is
// gone they are in none, and the school is told to choose another.
func join(ctx context.Context, tx pgx.Tx, v invitation) error {
	if _, err := tx.Exec(ctx, `UPDATE learner_invitations SET status = 'joined', settled_at = now() WHERE id = $1`, v.id); err != nil {
		return fmt.Errorf("settle the invitation: %w", err)
	}
	if err := settle(ctx, tx, v.school, v.learner, v.invitedBy); err != nil {
		return err
	}
	// The school they come from, if any, is read before they are here too.
	if _, err := tx.Exec(ctx, `INSERT INTO learner_transitions (learner_id, school_id, from_kind, from_school_id, intake_year, confirmed_by)
		SELECT $1, $2, CASE WHEN f.id IS NULL THEN 'independent' ELSE 'school' END, f.id, $3, $4
		  FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT institution_id AS id FROM institutions_institutionmembership
		         WHERE user_id = $1 AND role = 'student' AND status = 'active' AND institution_id <> $2 ORDER BY joined_at DESC, id DESC LIMIT 1) f ON true
		ON CONFLICT (learner_id, school_id, intake_year) DO NOTHING`, v.learner, v.school, time.Now().In(kampala).Year(), v.invitedBy); err != nil {
		return fmt.Errorf("record the move: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('student', 'active', now(), $1, $2) ON CONFLICT (user_id, institution_id, role) DO UPDATE SET status = 'active'`, v.school, v.learner); err != nil {
		return fmt.Errorf("join the school: %w", err)
	}
	placed, err := placeInvited(ctx, tx, v)
	if err != nil {
		return err
	}
	if err := inbox.NotifyParents(ctx, dbgen.New(tx), v.learner, inbox.Note{Kind: "school_joined", Title: v.learnerName + " has joined " + v.schoolName,
		Body: "The school can now set them work and share their progress with you.", Link: "/"}); err != nil {
		return err
	}
	if placed {
		return tellInviter(ctx, tx, v, v.learnerName+" has joined your school", "They are in "+v.class+".")
	}
	return tellInviter(ctx, tx, v, v.learnerName+" has joined your school", "They are in no class yet: the one they were invited to is full or closed. Put them in a class on Rosters.")
}

// placeInvited puts the learner in the class they were invited to and what every learner of it takes, and says whether
// it could.
func placeInvited(ctx context.Context, tx pgx.Tx, v invitation) (bool, error) {
	if v.stream == nil {
		return false, nil
	}
	all, err := Streams(ctx, tx, v.school)
	if err != nil {
		return false, err
	}
	at := slices.IndexFunc(all, func(s Stream) bool { return s.ID == *v.stream })
	if at < 0 {
		return false, nil
	}
	core := []int64{}
	for _, c := range all[at].SubjectClasses {
		if c.Core {
			core = append(core, c.ID)
		}
	}
	err = Place(ctx, tx, v.school, v.learner, *v.stream, core)
	var no refusal
	if errors.As(err, &no) {
		return false, nil
	}
	return err == nil, err
}

func tellInviter(ctx context.Context, tx pgx.Tx, v invitation, title, body string) error {
	if v.invitedBy == nil {
		return nil
	}
	return inbox.Notify(ctx, dbgen.New(tx), *v.invitedBy, inbox.Note{Kind: noteAnswer, Title: title, Body: body, Link: "/admin/rosters"})
}
