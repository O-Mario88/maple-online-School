package signup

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

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	maxEmail = 254
	maxName  = 255
	// Counted by address, which a whole school or a phone company's customers share.
	signupLimit = 100
	linkLimit   = 200
	// Links sent to one person's email in a window: anyone can type anyone's address.
	linksAnAddress = 3
	limitWindow    = 10 * time.Minute
	resetMessage   = "If an account with that email exists, we have sent a link to reset the password."
)

// Roles people may pick for themselves; a parent needs the claim code from their child's school. Administrators are
// made by hand.
var selfServiceRoles = []string{"student", "teacher", "institution", "parent"}

var relationships = []string{"mother", "father", "guardian", "other"}

// Store is what the handler needs from the database.
type Store interface {
	CreateAccount(ctx context.Context, a NewAccount) (Account, error)
	OnboardStudent(ctx context.Context, student NewAccount, parent ParentInput) (Onboarded, error)
	Account(ctx context.Context, id int64) (Account, error)
	AccountByEmail(ctx context.Context, email string) (Account, error)
	MarkVerified(ctx context.Context, id int64) error
	SetPassword(ctx context.Context, id int64, hash string) error
	AcceptInvitations(ctx context.Context, id int64) error
	AskGuardian(ctx context.Context, learner int64, email, note string, tokenHash []byte, expires time.Time) (time.Time, error)
	LatestConsentRequest(ctx context.Context, learner int64) (ConsentRequest, error)
	ConsentLink(ctx context.Context, tokenHash []byte) (ConsentLink, error)
	DecideConsent(ctx context.Context, link ConsentLink, decision string, allowed Permissions) error
}

// Handler serves sign-up, email verification and password reset.
type Handler struct {
	store  Store
	links  Signer
	mail   Mailer
	appURL string
	now    func() time.Time
	sent   *httpx.Tries
}

// NewHandler wires the routes. appURL is where emailed links point (the app).
func NewHandler(store Store, links Signer, mailer Mailer, appURL string) *Handler {
	return &Handler{store: store, links: links, mail: mailer, appURL: strings.TrimRight(appURL, "/"), now: time.Now, sent: httpx.NewTries(linksAnAddress, limitWindow)}
}

// Mount registers the routes. These are open to anyone, so each is rate limited.
func (h *Handler) Mount(r chi.Router) {
	r.With(httpx.RateLimit(signupLimit, limitWindow)).Post("/api/v1/auth/register/", h.register)
	r.With(httpx.RateLimit(signupLimit, limitWindow)).Post("/api/v1/auth/onboard-student/", h.onboardStudent)
	r.With(httpx.RateLimit(signupLimit, limitWindow)).Post("/api/v1/auth/forgot-password/", h.forgotPassword)
	r.With(httpx.RateLimit(signupLimit, limitWindow)).Post("/api/v1/auth/resend-activation/", h.resendActivation)
	r.With(httpx.RateLimit(linkLimit, limitWindow)).Post("/api/v1/auth/activate/", h.activate)
	r.With(httpx.RateLimit(linkLimit, limitWindow)).Post("/api/v1/auth/reset-password/", h.resetPassword)
}

// ---- sign-up --------------------------------------------------------------------

type signupInput struct {
	Email       string `json:"email"`
	FullName    string `json:"full_name"`
	CountryCode string `json:"country_code"`
	Password    string `json:"password"`
	Role        string `json:"role"`
	DateOfBirth string `json:"date_of_birth"`
	// Journey is the app's id for the visit (PUT /signup-journeys/{id}/), if it sent one.
	Journey string `json:"journey"`
	// ClaimCode is the code on the school's Parent Claim card; a parent account needs one that is still open.
	ClaimCode string `json:"claim_code"`
}

// account checks the fields and hashes the password. It returns a message for a 400.
func (in signupInput) account(role string) (NewAccount, string) {
	email := strings.TrimSpace(in.Email)
	name := strings.TrimSpace(in.FullName)
	country := strings.ToUpper(strings.TrimSpace(in.CountryCode))
	switch {
	case !validEmail(email):
		return NewAccount{}, "Enter a valid email address."
	case name == "" || len(name) > maxName:
		return NewAccount{}, "Enter your full name."
	case len(country) < 2 || len(country) > 10:
		return NewAccount{}, "Choose your country."
	}
	var dob *time.Time
	rawDob := strings.TrimSpace(in.DateOfBirth)
	if role == "student" && rawDob == "" {
		return NewAccount{}, "Enter your date of birth."
	}
	if rawDob != "" {
		parsed, err := time.Parse("2006-01-02", rawDob)
		if err != nil || parsed.After(time.Now().UTC()) || parsed.Year() <= 1900 {
			return NewAccount{}, "Enter a valid date of birth (YYYY-MM-DD)."
		}
		dob = &parsed
	}
	if msg := passwordProblem(in.Password, email); msg != "" {
		return NewAccount{}, msg
	}
	hash, err := identity.HashPassword(in.Password)
	if err != nil {
		return NewAccount{}, "Something went wrong. Please try again."
	}
	return NewAccount{Email: strings.ToLower(email), FullName: name, CountryCode: country, Role: role, PasswordHash: hash, DateOfBirth: dob, Journey: in.Journey, ClaimCode: in.ClaimCode}, ""
}

// adultAge is the age from which a learner may sign up alone (D5).
const adultAge = 18

// under18 reports whether a learner's account is for someone under adultAge on now's date.
func (a NewAccount) under18(now time.Time) bool {
	return a.Role == "student" && a.DateOfBirth != nil && schoolday.AgeOn(*a.DateOfBirth, now) < adultAge
}

// under18 refuses a learner's onboarding by someone else when they are under 18: they sign up themselves and
// ask a parent or guardian, or join through their school (D5).
func under18(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusForbidden, "under_18_invite_required", "Learners under 18 join through an invitation from their school or a parent account.")
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	var in signupInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send email, full_name, country_code, password and role.")
		return
	}
	if !slices.Contains(selfServiceRoles, in.Role) {
		badRequest(w, "Choose student, parent, teacher or institution.")
		return
	}
	a, msg := in.account(in.Role)
	if msg != "" {
		badRequest(w, msg)
		return
	}
	// A learner under 18 signs up and waits for a parent or guardian to agree (guardian consent, T-44).
	a.GuardianPending = a.under18(h.now())
	acct, err := h.store.CreateAccount(r.Context(), a)
	if errors.Is(err, ErrEmailTaken) {
		badRequest(w, "An account with this email already exists. Sign in or reset your password.")
		return
	}
	if err != nil && a.Role == "parent" {
		family.WriteClaimError(w, "create a parent's account", err)
		return
	}
	if err != nil {
		serverError(w, "create account", err)
		return
	}
	if a.Role == "parent" {
		h.send(r.Context(), parentActivation(acct, h.appURL, h.links, h.now()))
	} else {
		h.sendActivation(r.Context(), acct)
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"id": acct.ID, "email": acct.Email, "full_name": acct.FullName, "role": a.Role,
		"country_code": a.CountryCode, "email_verified": false, "guardian_status": guardianStatus(a),
	})
}

func guardianStatus(a NewAccount) string {
	if a.GuardianPending {
		return identity.GuardianPending
	}
	return "not_required"
}

func (h *Handler) onboardStudent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Student signupInput `json:"student"`
		Parent  struct {
			Email        string `json:"email"`
			FullName     string `json:"full_name"`
			Phone        string `json:"phone"`
			Relationship string `json:"relationship"`
		} `json:"parent"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the student's and the parent's details.")
		return
	}
	student, msg := in.Student.account("student")
	if msg != "" {
		badRequest(w, msg)
		return
	}
	if student.under18(h.now()) {
		under18(w)
		return
	}
	parent := ParentInput{
		Email: strings.ToLower(strings.TrimSpace(in.Parent.Email)), FullName: strings.TrimSpace(in.Parent.FullName),
		Relationship: strings.ToLower(strings.TrimSpace(in.Parent.Relationship)),
	}
	if parent.Relationship == "" {
		parent.Relationship = "guardian"
	}
	switch {
	case !validEmail(parent.Email):
		badRequest(w, "Enter the parent's email address so they can sign in.")
		return
	case parent.Email == student.Email:
		badRequest(w, "The parent needs a different email address from the student.")
		return
	case parent.FullName == "" || len(parent.FullName) > maxName:
		badRequest(w, "Enter the parent's full name.")
		return
	case !slices.Contains(relationships, parent.Relationship):
		badRequest(w, "Relationship must be mother, father, guardian or other.")
		return
	}
	done, err := h.store.OnboardStudent(r.Context(), student, parent)
	if errors.Is(err, ErrEmailTaken) {
		badRequest(w, "One of these email addresses already has an account that isn't a parent account.")
		return
	}
	if err != nil {
		serverError(w, "onboard student", err)
		return
	}
	h.sendActivation(r.Context(), done.Student)
	if done.NewParent != nil {
		h.sendParentWelcome(r.Context(), *done.NewParent, done.Student.FullName)
	}
	link := "pending" // an existing parent approves the link from their account
	if done.NewParent != nil {
		link = "approved"
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"message":     "Account created. Check your email to activate it.",
		"student":     map[string]any{"id": done.Student.ID, "email": done.Student.Email},
		"parent_link": link,
	})
}

// ---- links ----------------------------------------------------------------------

func (h *Handler) activate(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token string `json:"token"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the token from the email.")
		return
	}
	acct, ok := h.checkLink(w, r, in.Token, Activate)
	if !ok {
		return
	}
	if err := h.store.MarkVerified(r.Context(), acct.ID); err != nil {
		serverError(w, "verify email", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"message": "Email verified. You can now sign in.", "email": acct.Email})
}

func (h *Handler) resendActivation(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email string `json:"email"`
	}
	_ = httpx.DecodeJSON(r, &in)
	acct, err := h.store.AccountByEmail(r.Context(), strings.TrimSpace(in.Email))
	if err == nil && acct.IsActive && !acct.EmailVerified && h.maySend(acct) {
		h.sendActivation(r.Context(), acct)
	} else if err != nil && !errors.Is(err, ErrNotFound) {
		slog.Error("signup: resend activation", "err", err)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"message": "If that account still needs activating, we have sent a new link."})
}

// maySend reports whether this account may be sent another link now, counting this one.
func (h *Handler) maySend(acct Account) bool {
	return h.sent.Take(strings.ToLower(acct.Email))
}

// forgotPassword always gives the same answer, so it can't be used to find
// out who has an account.
func (h *Handler) forgotPassword(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email string `json:"email"`
	}
	_ = httpx.DecodeJSON(r, &in)
	acct, err := h.store.AccountByEmail(r.Context(), strings.TrimSpace(in.Email))
	switch {
	case err == nil && acct.IsActive && h.maySend(acct):
		link := fmt.Sprintf("%s/reset-password?token=%s", h.appURL, h.links.Make(Reset, acct, h.now()))
		h.send(r.Context(), Message{To: acct.Email, Subject: "Reset your Maple Online School password", Body: fmt.Sprintf(
			"Hi %s,\n\nSomeone asked to reset the password for your Maple Online School account. "+
				"To choose a new password, open this link within 2 hours:\n\n%s\n\nIf it wasn't you, ignore this email.\n",
			acct.FullName, link)})
	case err != nil && !errors.Is(err, ErrNotFound):
		slog.Error("signup: forgot password", "err", err)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"message": resetMessage})
}

func (h *Handler) resetPassword(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token    string `json:"token"`
		Password string `json:"password"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the token from the email and the new password.")
		return
	}
	// A reset link, or a school's invitation to choose a first password.
	purpose := Reset
	if _, err := h.links.Read(in.Token, Invite); err == nil {
		purpose = Invite
	}
	acct, ok := h.checkLink(w, r, in.Token, purpose)
	if !ok {
		return
	}
	if msg := passwordProblem(in.Password, acct.Email); msg != "" {
		badRequest(w, msg)
		return
	}
	hash, err := identity.HashPassword(in.Password)
	if err != nil {
		serverError(w, "hash password", err)
		return
	}
	if err := h.store.SetPassword(r.Context(), acct.ID, hash); err != nil {
		serverError(w, "set password", err)
		return
	}
	// Opening the invitation proves the person reads that inbox.
	if purpose == Invite && !acct.EmailVerified {
		if err := h.store.MarkVerified(r.Context(), acct.ID); err != nil {
			serverError(w, "verify email", err)
			return
		}
	}
	// Choosing a password from a school's invitation is how the invitee accepts it (Edwin, 22 Dec 2026): they join
	// every school that is waiting for them.
	if purpose == Invite {
		if err := h.store.AcceptInvitations(r.Context(), acct.ID); err != nil {
			serverError(w, "accept invitations", err)
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"message": "Password changed. You can now sign in.", "email": acct.Email})
}

// checkLink loads the account a token names and checks the token, writing
// 400 for any bad link without saying why.
func (h *Handler) checkLink(w http.ResponseWriter, r *http.Request, token string, p Purpose) (Account, bool) {
	id, err := h.links.Read(token, p)
	if err != nil {
		badRequest(w, "This link is invalid or has expired. Ask for a new one.")
		return Account{}, false
	}
	acct, err := h.store.Account(r.Context(), id)
	if err != nil && !errors.Is(err, ErrNotFound) {
		serverError(w, "load account", err)
		return Account{}, false
	}
	if err != nil || !acct.IsActive || h.links.Check(token, p, acct, h.now()) != nil {
		badRequest(w, "This link is invalid or has expired. Ask for a new one.")
		return Account{}, false
	}
	return acct, true
}

// ---- email ----------------------------------------------------------------------

func (h *Handler) sendActivation(ctx context.Context, acct Account) {
	h.send(ctx, activation(acct, h.appURL, h.links, h.now()))
}

func (h *Handler) sendParentWelcome(ctx context.Context, parent Account, studentName string) {
	link := fmt.Sprintf("%s/reset-password?token=%s", h.appURL, h.links.Make(Reset, parent, h.now()))
	h.send(ctx, Message{To: parent.Email, Subject: "Your Maple Online School parent account", Body: fmt.Sprintf(
		"Hi %s,\n\n%s has joined Maple Online School and named you as their parent or guardian. "+
			"Choose a password to follow their progress (this link works for 2 hours; after that use \"Forgot password\"):\n\n%s\n\n"+
			"If you don't know this student, ignore this email.\n", parent.FullName, studentName, link)})
}

// send delivers an email; a failure is logged, not shown, because the person
// can always ask for the link again.
func (h *Handler) send(ctx context.Context, m Message) {
	if err := h.mail.Send(ctx, m); err != nil {
		slog.Error("signup: send email", "subject", m.Subject, "err", err)
	}
}

// ---- helpers ------------------------------------------------------------------

func validEmail(s string) bool {
	if s == "" || len(s) > maxEmail {
		return false
	}
	addr, err := mail.ParseAddress(s)
	return err == nil && addr.Address == s && addr.Name == ""
}

func badRequest(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("signup: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
