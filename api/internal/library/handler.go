package library

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	prefix      = "/api/v1/library/"
	itemsPrefix = prefix + "items/"
	maxSearch   = 100
)

// Store is what the handler needs from the database.
type Store interface {
	Viewer(ctx context.Context, userID int64, role string) (Viewer, error)
	List(ctx context.Context, v Viewer, f Filter, page httpx.Page) ([]Item, int64, error)
	Get(ctx context.Context, v Viewer, id pgtype.UUID) (Item, error)
	Create(ctx context.Context, by int64, d Draft) (pgtype.UUID, error)
	Update(ctx context.Context, by int64, before Item, d Draft, action, notes string) error
	Archive(ctx context.Context, by int64, item Item) error
	SaveProgress(ctx context.Context, studentID int64, p ProgressInput) (Progress, error)
	ItemProgress(ctx context.Context, studentID int64, item pgtype.UUID) (Progress, error)
	Continue(ctx context.Context, v Viewer) ([]Continue, error)
	ClassOwner(ctx context.Context, classID int64) (school, teacher int64, err error)
	ShareWithClass(ctx context.Context, sh Share) (int64, error)
	UnshareFromClass(ctx context.Context, item Item, classID, by int64) error
	ReadingList(ctx context.Context, classID int64) ([]ReadingRow, error)
	AssignedReading(ctx context.Context, learners []int64) ([]Assigned, error)
	StudyNext(ctx context.Context, student int64, asOf time.Time) ([]StudyTopic, error)
	SaveFile(ctx context.Context, item pgtype.UUID, by int64, f StoredFile) error
	File(ctx context.Context, item pgtype.UUID) (StoredFile, error)
	SaveThumbnail(ctx context.Context, item pgtype.UUID, key string) error
	ThumbnailKey(ctx context.Context, item pgtype.UUID) (string, error)
	Notes(ctx context.Context, user int64, item pgtype.UUID) ([]Note, error)
	AddNote(ctx context.Context, user int64, item pgtype.UUID, page int32, body string) (Note, error)
	EditNote(ctx context.Context, user int64, note pgtype.UUID, body string) (Note, error)
	DeleteNote(ctx context.Context, user int64, note pgtype.UUID) error
	Bookmarks(ctx context.Context, user int64, item pgtype.UUID) ([]Bookmark, error)
	AddBookmark(ctx context.Context, user int64, item pgtype.UUID, page int32) (Bookmark, error)
	DeleteBookmark(ctx context.Context, user int64, item pgtype.UUID, page int32) error
	Highlights(ctx context.Context, user int64, item pgtype.UUID) ([]Highlight, error)
	AddHighlight(ctx context.Context, user int64, item pgtype.UUID, h Highlight) (Highlight, error)
	DeleteHighlight(ctx context.Context, user int64, highlight pgtype.UUID) error
	ClassQuestions(ctx context.Context, item pgtype.UUID, class int64) (BookQuestions, error)
	SetClassQuestions(ctx context.Context, item pgtype.UUID, class, writer int64, saw string, questions []BookQuestionInput) error
	ReaderQuestions(ctx context.Context, item pgtype.UUID, user int64) ([]ReaderQuestion, error)
	AskedOf(ctx context.Context, question, user int64) (string, error)
	AnswerQuestion(ctx context.Context, question, user int64, answer string) (ReaderQuestion, error)
	Related(ctx context.Context, v Viewer, item pgtype.UUID) ([]Item, error)
	Place(ctx context.Context, d Draft) (Draft, string, error)
	SchoolReviewsLibrary(ctx context.Context, school int64) (bool, error)
	Decide(ctx context.Context, by int64, before Item, d Draft, as string, dec Decision) error
	ReviewQueue(ctx context.Context, v Viewer) (ReviewQueue, error)
	SetSchoolReview(ctx context.Context, by, school int64, required bool) (ReviewSchool, error)
	SetSaved(ctx context.Context, userID int64, item pgtype.UUID, saved bool) error
	Shelf(ctx context.Context, v Viewer) (Shelf, error)
}

// Handler serves the library.
type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
	files       Files
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler, files Files) *Handler {
	return &Handler{store: store, requireUser: requireUser, files: files}
}

// Mount registers the routes. Everything under /api/v1/library/ is Go's.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(itemsPrefix, h.list)
		r.Post(itemsPrefix, h.create)
		r.Get(itemsPrefix+"{id}/", h.get)
		r.Patch(itemsPrefix+"{id}/", h.update)
		r.Delete(itemsPrefix+"{id}/", h.archive)
		r.Post(itemsPrefix+"{id}/moderate/", h.moderate)
		r.Get(prefix+"reviews/", h.reviewQueue)
		r.Put(prefix+"schools/{school}/review/", h.setSchoolReview)
		r.Post(prefix+"progress/", h.progress)
		r.Get(itemsPrefix+"{id}/progress/", h.itemProgress)
		r.Get(prefix+"continue/", h.continueList)
		r.Post(itemsPrefix+"{id}/share/", h.share)
		r.Delete(itemsPrefix+"{id}/share/{class}/", h.unshare)
		r.Get(prefix+"classes/{class}/reading-list/", h.readingList)
		r.Get(prefix+"assigned/", h.assigned)
		r.Get(prefix+"study-next/", h.studyNext)
		r.Put(itemsPrefix+"{id}/file/", h.putFile)
		r.Put(itemsPrefix+"{id}/thumbnail/", h.putThumbnail)
		h.mountNotes(r)
		h.mountHighlights(r)
		h.mountQuestions(r)
		h.mountRelated(r)
		h.mountShelf(r)
	})
	// The signed link is the key to a file, so a browser can open it without a session.
	r.Get(itemsPrefix+"{id}/file/", h.serveFile)
	r.Get(itemsPrefix+"{id}/thumbnail/", h.serveThumbnail)
	r.HandleFunc(prefix+"*", func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This action isn't available.")
	})
}

func (h *Handler) viewer(w http.ResponseWriter, r *http.Request) (Viewer, bool) {
	user := identity.UserFrom(r.Context())
	v, err := h.store.Viewer(r.Context(), user.ID, user.Role)
	if err != nil {
		serverError(w, "load viewer", err)
		return Viewer{}, false
	}
	return v, true
}

// visible loads an item the viewer can see, writing 404 otherwise.
func (h *Handler) visible(w http.ResponseWriter, r *http.Request, v Viewer, raw string) (Item, bool) {
	itemID, err := parseID(raw)
	if err == nil {
		var item Item
		if item, err = h.store.Get(r.Context(), v, itemID); err == nil {
			return item, true
		}
	}
	if errors.Is(err, ErrNotFound) {
		notFound(w)
	} else {
		serverError(w, "get item", err)
	}
	return Item{}, false
}

// ---- items --------------------------------------------------------------------

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	f := Filter{
		ContentType: param(q.Get("content_type")), Status: param(q.Get("status")),
		Subject: queryID(q.Get("subject")), Topic: queryID(q.Get("topic")), ClassLevel: queryID(q.Get("class_level")),
		MineOnly: q.Get("mine") == "1" || q.Get("mine") == "true",
	}
	if s := strings.TrimSpace(q.Get("q")); s != "" {
		if len(s) > maxSearch {
			s = s[:maxSearch]
		}
		f.Search = &s
	}
	page := httpx.ParsePage(r)
	items, count, err := h.store.List(r.Context(), v, f, page)
	if err != nil {
		serverError(w, "list items", err)
		return
	}
	httpx.WritePage(w, r, page, count, h.signItems(items))
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if item, ok := h.visible(w, r, v, chi.URLParam(r, "id")); ok {
		httpx.WriteJSON(w, http.StatusOK, h.signItem(item))
	}
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in Input
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	d, ok := h.checkDraft(w, r, v, in.merge(newDraft()))
	if !ok {
		return
	}
	newID, err := h.store.Create(r.Context(), v.UserID, d)
	if writeFailed(w, err, "create item") {
		return
	}
	h.respond(w, r, v, newID, http.StatusCreated)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	if item.UploadedBy != v.UserID {
		forbidden(w, "Only the person who added an item can change it.")
		return
	}
	var in Input
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	d, ok := h.checkDraft(w, r, v, in.merge(draftOf(item)))
	if !ok {
		return
	}
	if writeFailed(w, h.store.Update(r.Context(), v.UserID, item, d, "updated", ""), "update item") {
		return
	}
	itemID, _ := parseID(item.ID)
	h.respond(w, r, v, itemID, http.StatusOK)
}

func (h *Handler) archive(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	schoolLeader := item.OwnerInstitution != nil && slices.Contains(v.Leaders, *item.OwnerInstitution)
	if item.UploadedBy != v.UserID && !schoolLeader && !v.isAdmin() {
		forbidden(w, "Only the person who added an item, their school's leaders or an administrator can remove it.")
		return
	}
	if err := h.store.Archive(r.Context(), v.UserID, item); err != nil {
		serverError(w, "archive item", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---- progress -------------------------------------------------------------------

func (h *Handler) progress(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if v.Role != "student" {
		forbidden(w, "Progress is recorded for learners.")
		return
	}
	var in struct {
		Item          string  `json:"item"`
		Completion    float64 `json:"completion"`
		Position      int32   `json:"position"`
		ActiveSeconds int32   `json:"active_seconds"`
		NewVisit      bool    `json:"new_visit"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || math.IsNaN(in.Completion) || in.Completion < 0 || in.Completion > 100 ||
		in.Position < 0 || in.ActiveSeconds < 0 || in.ActiveSeconds > maxActive {
		badRequest(w, "Send the item, completion from 0 to 100, and the position and active seconds.")
		return
	}
	item, ok := h.visible(w, r, v, in.Item)
	if !ok {
		return
	}
	itemID, _ := parseID(item.ID)
	saved, err := h.store.SaveProgress(r.Context(), v.UserID, ProgressInput{
		Item: itemID, Completion: in.Completion, Position: in.Position, ActiveSeconds: in.ActiveSeconds, NewVisit: in.NewVisit,
	})
	if err != nil {
		serverError(w, "save progress", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, saved)
}

// itemProgress is the signed-in learner's progress on one item they can see.
func (h *Handler) itemProgress(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if v.Role != "student" {
		forbidden(w, "Progress is recorded for learners.")
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	itemID, _ := parseID(item.ID)
	p, err := h.store.ItemProgress(r.Context(), v.UserID, itemID)
	if err != nil {
		serverError(w, "item progress", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (h *Handler) continueList(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	rows, err := h.store.Continue(r.Context(), v)
	if err != nil {
		serverError(w, "continue list", err)
		return
	}
	for i := range rows {
		rows[i].FileURL = h.fileLink(rows[i].Item, rows[i].hasFile)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(rows), "next": nil, "previous": nil, "results": rows})
}

// ---- helpers ------------------------------------------------------------------

// checkDraft validates, authorises, places on the curriculum and settles a draft, writing 400, 403 or 500 on failure.
func (h *Handler) checkDraft(w http.ResponseWriter, r *http.Request, v Viewer, d Draft) (Draft, bool) {
	if msg := d.check(); msg != "" {
		badRequest(w, msg)
		return d, false
	}
	if msg := d.allowed(v); msg != "" {
		forbidden(w, msg)
		return d, false
	}
	if msg := d.checkPlacement(); msg != "" {
		badRequest(w, msg)
		return d, false
	}
	placed, msg, err := h.store.Place(r.Context(), d)
	if err != nil {
		serverError(w, "place item", err)
		return d, false
	}
	if msg != "" {
		badRequest(w, msg)
		return d, false
	}
	schoolReviews := false
	if placed.Scope == Institution {
		if schoolReviews, err = h.store.SchoolReviewsLibrary(r.Context(), *placed.OwnerInstitution); err != nil {
			serverError(w, "school review", err)
			return d, false
		}
	}
	return placed.settle(v, schoolReviews), true
}

func (h *Handler) respond(w http.ResponseWriter, r *http.Request, v Viewer, itemID pgtype.UUID, status int) {
	item, err := h.store.Get(r.Context(), v, itemID)
	if err != nil {
		serverError(w, "reload item", err)
		return
	}
	httpx.WriteJSON(w, status, h.signItem(item))
}

func writeFailed(w http.ResponseWriter, err error, action string) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, ErrBadRef):
		badRequest(w, "Unknown school, subject, topic or class level.")
	default:
		serverError(w, action, err)
	}
	return true
}

func queryID(s string) *int64 {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || n <= 0 {
		return nil
	}
	return &n
}

func param(s string) *string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return &s
}

func badRequest(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
}

func forbidden(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusForbidden, "forbidden", msg)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("library: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
