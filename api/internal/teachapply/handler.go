package teachapply

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	mineURL   = "/api/v1/teacher-application/"
	docsPath  = mineURL + "documents/"
	queuePath = "/api/v1/teacher-applications/"
	maxReason = 500
	noteKind  = "teacher_application"
)

// statuses an application moves through.
var statuses = []string{"draft", "submitted", "approved", "declined"}

// Photos gives the signed link to each person's profile photo.
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Handler serves a teacher's own application and the administrators' review of everyone's.
type Handler struct {
	pool        *pgxpool.Pool
	q           *dbgen.Queries
	files       Files
	photos      Photos
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, files Files, photos Photos, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, q: dbgen.New(pool), files: files, photos: photos, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	// A document opens by its signed link alone, so the app can show it in a new tab or a web view.
	r.Get(docsPath+"{id}/file/", h.serveDocument)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(mineURL, h.mine)
		r.Put(mineURL, h.save)
		r.Post(mineURL+"submit/", h.submit)
		r.Post(docsPath, h.upload)
		r.Delete(docsPath+"{id}/", h.removeDocument)
		r.Get(queuePath, h.queue)
		r.Get(queuePath+"{user}/", h.review)
		r.Post(queuePath+"{user}/documents/{id}/open/", h.openDocument)
		r.Post(queuePath+"{user}/approve/", h.approve)
		r.Post(queuePath+"{user}/decline/", h.decline)
	})
}

// Document is one document an application carries, with a signed link that opens it for a few minutes.
type Document struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	FileName    string    `json:"file_name"`
	ContentType string    `json:"content_type"`
	Size        int       `json:"size"`
	UploadedAt  time.Time `json:"uploaded_at"`
	URL         string    `json:"url"`
}

// Application is an application as its teacher and Maple's administrators see it. Missing lists what is
// still needed before it can be submitted.
type Application struct {
	User          int64      `json:"user"`
	FullName      string     `json:"full_name"`
	Email         string     `json:"email"`
	Status        string     `json:"status"`
	Answers       Answers    `json:"answers"`
	Documents     []Document `json:"documents"`
	PhotoURL      *string    `json:"photo_url"`
	Missing       []string   `json:"missing"`
	SubmittedAt   *time.Time `json:"submitted_at"`
	DecidedAt     *time.Time `json:"decided_at"`
	DeclineReason string     `json:"decline_reason"`
}

func timeOf(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time
	return &v
}

func decodeAnswers(raw []byte) (Answers, error) {
	var a Answers
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &a); err != nil {
			return Answers{}, fmt.Errorf("application answers: %w", err)
		}
	}
	return a.Tidy(), nil
}

var errNoApplication = errors.New("no application")

// load is user's application, or errNoApplication when they have never started one.
func (h *Handler) load(ctx context.Context, user int64) (Application, error) {
	row, err := h.q.TeacherApplication(ctx, user)
	if errors.Is(err, pgx.ErrNoRows) {
		return Application{}, errNoApplication
	}
	if err != nil {
		return Application{}, fmt.Errorf("application: %w", err)
	}
	answers, err := decodeAnswers(row.Answers)
	if err != nil {
		return Application{}, err
	}
	documents, counts, err := h.documents(ctx, user)
	if err != nil {
		return Application{}, err
	}
	photos, err := h.photos.Links(ctx, []int64{user})
	if err != nil {
		return Application{}, fmt.Errorf("application photo: %w", err)
	}
	app := Application{User: user, FullName: row.FullName, Email: row.Email, Status: row.Status, Answers: answers,
		Documents: documents, SubmittedAt: timeOf(row.SubmittedAt), DecidedAt: timeOf(row.DecidedAt), DeclineReason: row.DeclineReason}
	if link, ok := photos[user]; ok {
		app.PhotoURL = &link
	}
	app.Missing = answers.Missing(counts, app.PhotoURL != nil, h.now())
	if app.Missing == nil {
		app.Missing = []string{}
	}
	return app, nil
}

func (h *Handler) documents(ctx context.Context, user int64) ([]Document, map[string]int, error) {
	rows, err := h.q.TeacherApplicationDocuments(ctx, user)
	if err != nil {
		return nil, nil, fmt.Errorf("application documents: %w", err)
	}
	out := make([]Document, 0, len(rows))
	counts := map[string]int{}
	now := h.now()
	for _, d := range rows {
		id := uuidString(d.ID)
		counts[d.Kind]++
		out = append(out, Document{ID: id, Kind: d.Kind, FileName: d.FileName, ContentType: d.ContentType, Size: int(d.SizeBytes),
			UploadedAt: d.CreatedAt.Time, URL: h.documentLink(id, now)})
	}
	return out, counts, nil
}

// teacher is the signed-in person when their account is a teacher's; otherwise it answers and returns false.
func teacher(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != "teacher" {
		httpx.WriteError(w, http.StatusForbidden, "not_teacher", "Applications to teach are made from a teacher account. Create one, or sign in with yours.")
		return user, false
	}
	return user, true
}

// administrator is the signed-in person when they are a Maple administrator.
func administrator(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != "admin" {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only Maple administrators review applications to teach.")
		return user, false
	}
	return user, true
}

// mine is the teacher's application; one who hasn't started gets an empty draft.
func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	user, ok := teacher(w, r)
	if !ok {
		return
	}
	if err := h.q.StartTeacherApplication(r.Context(), user.ID); err != nil {
		serverError(w, "start application", err)
		return
	}
	h.answer(w, r.Context(), user.ID, http.StatusOK)
}

func (h *Handler) answer(w http.ResponseWriter, ctx context.Context, user int64, status int) {
	app, err := h.load(ctx, user)
	if errors.Is(err, errNoApplication) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This person hasn't applied to teach.")
		return
	}
	if err != nil {
		serverError(w, "load application", err)
		return
	}
	httpx.WriteJSON(w, status, app)
}

// notChangeable is why an application in this status can't be changed.
func notChangeable(status string) string {
	if status == "approved" {
		return "Maple has approved your application, so it can't be changed here. Contact support if a document needs replacing."
	}
	return "Your application has been submitted, so it can't be changed while Maple reviews it."
}

// unlisted is a subject among the answers that Maple's curricula don't have, unless the application held it already.
func (h *Handler) unlisted(ctx context.Context, answers Answers, app dbgen.TeacherApplicationRow) (string, error) {
	kept, err := decodeAnswers(app.Answers)
	if err != nil {
		return "", err
	}
	unknown, err := h.q.UnknownTeachingSubjects(ctx, answers.Subjects)
	if err != nil {
		return "", fmt.Errorf("teaching subjects: %w", err)
	}
	for _, s := range unknown {
		if !slices.Contains(kept.Subjects, s) {
			return s, nil
		}
	}
	return "", nil
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	user, ok := teacher(w, r)
	if !ok {
		return
	}
	var in struct {
		Answers Answers `json:"answers"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send your answers as JSON.")
		return
	}
	answers := in.Answers.Tidy()
	if problem := answers.Problem(h.now()); problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	app, err := h.q.TeacherApplication(r.Context(), user.ID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		serverError(w, "load application", err)
		return
	}
	unlisted, err := h.unlisted(r.Context(), answers, app)
	if err != nil {
		serverError(w, "check subjects", err)
		return
	}
	if unlisted != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose each subject from the list: Maple has no subject called "+unlisted+".")
		return
	}
	raw, err := json.Marshal(answers)
	if err != nil {
		serverError(w, "encode answers", err)
		return
	}
	n, err := h.q.SaveTeacherApplication(r.Context(), dbgen.SaveTeacherApplicationParams{UserID: user.ID, Answers: raw})
	if err != nil {
		serverError(w, "save application", err)
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusConflict, "submitted", notChangeable(app.Status))
		return
	}
	h.answer(w, r.Context(), user.ID, http.StatusOK)
}

func (h *Handler) submit(w http.ResponseWriter, r *http.Request) {
	user, ok := teacher(w, r)
	if !ok {
		return
	}
	var in struct {
		ConfirmAccurate bool `json:"confirm_accurate"`
		AcceptTerms     bool `json:"accept_terms"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !in.ConfirmAccurate || !in.AcceptTerms {
		httpx.WriteError(w, http.StatusBadRequest, "unconfirmed", "Confirm your information is accurate and accept Maple's terms to submit.")
		return
	}
	app, err := h.load(r.Context(), user.ID)
	if errors.Is(err, errNoApplication) {
		httpx.WriteError(w, http.StatusBadRequest, "incomplete", "Fill in your application before you submit it.")
		return
	}
	if err != nil {
		serverError(w, "load application", err)
		return
	}
	if len(app.Missing) > 0 {
		httpx.WriteError(w, http.StatusBadRequest, "incomplete", "Before you submit, add "+strings.Join(app.Missing, "; ")+".")
		return
	}
	n, err := h.q.SubmitTeacherApplication(r.Context(), user.ID)
	if err != nil {
		serverError(w, "submit application", err)
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusConflict, "submitted", "Your application has already been submitted.")
		return
	}
	slog.Info("teachapply: submitted", "user", user.ID)
	h.answer(w, r.Context(), user.ID, http.StatusOK)
}

// queueItem is one application in the administrators' list.
type queueItem struct {
	User        int64      `json:"user"`
	FullName    string     `json:"full_name"`
	Email       string     `json:"email"`
	Status      string     `json:"status"`
	Subjects    []string   `json:"subjects"`
	Levels      []string   `json:"levels"`
	Country     string     `json:"country"`
	PhotoURL    *string    `json:"photo_url"`
	Documents   []string   `json:"documents"`
	SubmittedAt *time.Time `json:"submitted_at"`
	DecidedAt   *time.Time `json:"decided_at"`
}

func (h *Handler) queue(w http.ResponseWriter, r *http.Request) {
	if _, ok := administrator(w, r); !ok {
		return
	}
	status := r.URL.Query().Get("status")
	if status == "" {
		status = "submitted"
	}
	if !oneOf(status, statuses) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "status is one of draft, submitted, approved or declined.")
		return
	}
	rows, err := h.q.TeacherApplicationQueue(r.Context(), status)
	if err != nil {
		serverError(w, "application queue", err)
		return
	}
	out, err := h.queueItems(r.Context(), rows)
	if err != nil {
		serverError(w, "application queue", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(out), "results": out})
}

// queueItems turns the listed applications into rows, with each one's photo and the kinds of document it
// carries, looked up for the whole list at once.
func (h *Handler) queueItems(ctx context.Context, rows []dbgen.TeacherApplicationQueueRow) ([]queueItem, error) {
	users := make([]int64, len(rows))
	for i, row := range rows {
		users[i] = row.UserID
	}
	photos, err := h.photos.Links(ctx, users)
	if err != nil {
		return nil, fmt.Errorf("queue photos: %w", err)
	}
	found, err := h.q.TeacherApplicationDocumentKinds(ctx, users)
	if err != nil {
		return nil, fmt.Errorf("queue documents: %w", err)
	}
	kinds := make(map[int64][]string, len(rows))
	for _, k := range found {
		kinds[k.UserID] = append(kinds[k.UserID], k.Kind)
	}
	out := make([]queueItem, 0, len(rows))
	for _, row := range rows {
		a, err := decodeAnswers(row.Answers)
		if err != nil {
			return nil, err
		}
		item := queueItem{User: row.UserID, FullName: row.FullName, Email: row.Email, Status: row.Status, Subjects: a.Subjects, Levels: a.Levels,
			Country: a.Country, Documents: kinds[row.UserID], SubmittedAt: timeOf(row.SubmittedAt), DecidedAt: timeOf(row.DecidedAt)}
		if item.Documents == nil {
			item.Documents = []string{}
		}
		if link, ok := photos[row.UserID]; ok {
			item.PhotoURL = &link
		}
		out = append(out, item)
	}
	return out, nil
}

func applicant(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "user"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	return id, true
}

func (h *Handler) review(w http.ResponseWriter, r *http.Request) {
	if _, ok := administrator(w, r); !ok {
		return
	}
	if id, ok := applicant(w, r); ok {
		h.answer(w, r.Context(), id, http.StatusOK)
	}
}

func (h *Handler) approve(w http.ResponseWriter, r *http.Request) {
	admin, ok := administrator(w, r)
	if !ok {
		return
	}
	id, ok := applicant(w, r)
	if !ok {
		return
	}
	note := inbox.Note{Kind: noteKind, Title: "You're now a verified teacher on Maple",
		Body: "Maple approved your application to teach. Set up your storefront and publish your first subject.", Link: "/teach/verification"}
	h.decide(w, r, admin.ID, id, "approved", "", note)
}

func (h *Handler) decline(w http.ResponseWriter, r *http.Request) {
	admin, ok := administrator(w, r)
	if !ok {
		return
	}
	id, ok := applicant(w, r)
	if !ok {
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	_ = httpx.DecodeJSON(r, &in)
	reason := strings.TrimSpace(in.Reason)
	if reason == "" || utf8.RuneCountInString(reason) > maxReason {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the teacher a reason, up to 500 characters.")
		return
	}
	note := inbox.Note{Kind: noteKind, Title: "Your application to teach on Maple was declined",
		Body: reason + " You can update your application and submit it again.", Link: "/teachers/apply"}
	h.decide(w, r, admin.ID, id, "declined", reason, note)
}

// errUnchecked is an approval of an application whose ID or certificates nobody has opened.
var errUnchecked = errors.New("papers not opened")

// decide approves or declines a submitted application, tells the teacher in their inbox and, on approval,
// verifies their account, all at once.
func (h *Handler) decide(w http.ResponseWriter, r *http.Request, admin, user int64, status, reason string, note inbox.Note) {
	ctx := r.Context()
	if _, err := h.q.TeacherApplication(ctx, user); errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This person hasn't applied to teach.")
		return
	}
	decided, unchecked := false, false
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if status == "approved" {
			unopened, err := q.UnopenedApplicationPapers(ctx, user)
			if err != nil {
				return fmt.Errorf("papers nobody opened: %w", err)
			}
			unchecked = unopened > 0
		}
		n, err := q.DecideTeacherApplication(ctx, dbgen.DecideTeacherApplicationParams{Status: status, DecidedBy: pgtype.Int8{Int64: admin, Valid: true}, DeclineReason: reason, UserID: user})
		if err != nil || n == 0 {
			return err
		}
		if unchecked {
			return errUnchecked
		}
		decided = true
		if status == "approved" {
			if _, err := q.VerifyUserAccount(ctx, dbgen.VerifyUserAccountParams{VerifiedBy: pgtype.Int8{Int64: admin, Valid: true}, ID: user}); err != nil {
				return fmt.Errorf("verify account: %w", err)
			}
		}
		return inbox.Notify(ctx, q, user, note)
	})
	if errors.Is(err, errUnchecked) {
		httpx.WriteError(w, http.StatusConflict, "unchecked", "Open the ID and every academic certificate before you approve. At least one hasn't been looked at yet.")
		return
	}
	if err != nil {
		serverError(w, "decide application", err)
		return
	}
	if !decided {
		httpx.WriteError(w, http.StatusConflict, "not_submitted", "Only a submitted application can be approved or declined.")
		return
	}
	slog.Info("teachapply: decided", "user", user, "status", status, "by", admin)
	h.answer(w, ctx, user, http.StatusOK)
}

func serverError(w http.ResponseWriter, what string, err error) {
	slog.Error("teachapply: "+what, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Try again in a moment.")
}
