package teachapply

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// An application's documents prove who a teacher is and what they have studied, so they are never at a
// guessable address: each opens only by a signed link that lasts minutes, handed only to the teacher and
// Maple's administrators.
const (
	// maxDocBytes is the largest document kept: 10 MB (the database checks it too).
	maxDocBytes = 10 << 20
	// maxPerKind is how many documents of one kind an application keeps.
	maxPerKind   = 5
	maxFileName  = 200
	docWindow    = 10 * time.Minute
	formOverhead = 64 << 10
)

var (
	documentKinds = []string{"government_id", "academic", "teaching_license", "other"}
	documentTypes = []string{"application/pdf", "image/jpeg", "image/png"}
)

// Files is where application documents live and how their links are signed.
type Files struct {
	Blobs media.Blobs
	Links *media.Signer
}

// DocumentSigner signs document links with key, kept apart from images, library files and sessions.
func DocumentSigner(key []byte) *media.Signer {
	return media.NewSigner(append([]byte("teacher-application|"), key...), docWindow)
}

func (h *Handler) documentLink(id string, now time.Time) string {
	return docsPath + id + "/file/?" + h.files.Links.Query(id, now)
}

func uuidString(u pgtype.UUID) string {
	b := u.Bytes
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func parseUUID(s string) (pgtype.UUID, bool) {
	var u pgtype.UUID
	return u, u.Scan(s) == nil && u.Valid
}

// cleanName is the file's own name without any folders, at most 200 characters, or "document".
func cleanName(name string) string {
	name = path.Base(strings.ReplaceAll(strings.TrimSpace(name), `\`, "/"))
	name = strings.Map(func(r rune) rune {
		if r < ' ' || r == '"' {
			return -1
		}
		return r
	}, name)
	if name == "." || name == "/" || name == "" {
		return "document"
	}
	for utf8.RuneCountInString(name) > maxFileName {
		_, size := utf8.DecodeLastRuneInString(name)
		name = name[:len(name)-size]
	}
	return name
}

// readDocument takes the form's "file", at most maxDocBytes; the status says why it couldn't.
func readDocument(w http.ResponseWriter, r *http.Request) ([]byte, string, int) {
	r.Body = http.MaxBytesReader(w, r.Body, maxDocBytes+formOverhead)
	if err := r.ParseMultipartForm(maxDocBytes); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return nil, "", http.StatusRequestEntityTooLarge
		}
		return nil, "", http.StatusBadRequest
	}
	f, header, err := r.FormFile("file")
	if err != nil {
		return nil, "", http.StatusBadRequest
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxDocBytes+1))
	if len(data) > maxDocBytes {
		return nil, "", http.StatusRequestEntityTooLarge
	}
	if err != nil || len(data) == 0 {
		return nil, "", http.StatusBadRequest
	}
	return data, cleanName(header.Filename), 0
}

func newKey() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("document key: %w", err)
	}
	s := hex.EncodeToString(b)
	return "teacher-applications/" + s[:2] + "/" + s, nil
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	user, ok := teacher(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	kind := r.URL.Query().Get("kind")
	if kind == "" || !oneOf(kind, documentKinds) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "kind is one of government_id, academic, teaching_license or other.")
		return
	}
	if err := h.q.StartTeacherApplication(ctx, user.ID); err != nil {
		serverError(w, "start application", err)
		return
	}
	app, err := h.q.TeacherApplication(ctx, user.ID)
	if err != nil {
		serverError(w, "load application", err)
		return
	}
	if app.Status != "draft" && app.Status != "declined" {
		httpx.WriteError(w, http.StatusConflict, "submitted", notChangeable(app.Status))
		return
	}
	data, name, problem := readDocument(w, r)
	switch problem {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, problem, "too_large", "Documents can be up to 10 MB.")
		return
	case http.StatusBadRequest:
		httpx.WriteError(w, problem, "invalid", `Send one document as a form's "file".`)
		return
	}
	contentType := http.DetectContentType(data)
	if !oneOf(contentType, documentTypes) {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Upload a PDF, JPG or PNG.")
		return
	}
	_, counts, err := h.documents(ctx, user.ID)
	if err != nil {
		serverError(w, "count documents", err)
		return
	}
	if counts[kind] >= maxPerKind {
		httpx.WriteError(w, http.StatusConflict, "too_many", "Add up to 5 documents of each kind. Remove one to add another.")
		return
	}
	sum := sha256.Sum256(data)
	key, err := newKey()
	if err == nil {
		err = h.files.Blobs.Put(ctx, key, data)
	}
	var row dbgen.AddTeacherApplicationDocumentRow
	if err == nil {
		row, err = h.q.AddTeacherApplicationDocument(ctx, dbgen.AddTeacherApplicationDocumentParams{UserID: user.ID, Kind: kind, FileName: name,
			ContentType: contentType, SizeBytes: int32(len(data)), Sha256: hex.EncodeToString(sum[:]), StorageKey: key}) // #nosec G115 -- at most 10 MB
	}
	if err != nil {
		serverError(w, "keep document", err)
		return
	}
	id := uuidString(row.ID)
	httpx.WriteJSON(w, http.StatusCreated, Document{ID: id, Kind: kind, FileName: name, ContentType: contentType, Size: len(data),
		UploadedAt: row.CreatedAt.Time, URL: h.documentLink(id, h.now())})
}

func (h *Handler) removeDocument(w http.ResponseWriter, r *http.Request) {
	user, ok := teacher(w, r)
	if !ok {
		return
	}
	id, ok := parseUUID(chi.URLParam(r, "id"))
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	key, err := h.q.DeleteTeacherApplicationDocument(r.Context(), dbgen.DeleteTeacherApplicationDocumentParams{ID: id, UserID: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found, or your application can't change now.")
		return
	}
	if err == nil {
		err = h.files.Blobs.Delete(r.Context(), key)
	}
	if err != nil {
		serverError(w, "remove document", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// openDocument gives an administrator the link to a paper and keeps that they opened it: an application is approved only
// once its ID and certificates have been.
func (h *Handler) openDocument(w http.ResponseWriter, r *http.Request) {
	admin, ok := administrator(w, r)
	if !ok {
		return
	}
	user, ok := applicant(w, r)
	if !ok {
		return
	}
	id, ok := parseUUID(chi.URLParam(r, "id"))
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	d, err := h.q.OpenTeacherApplicationDocument(r.Context(), dbgen.OpenTeacherApplicationDocumentParams{Admin: admin.ID, ID: id, UserID: user})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This document has been removed.")
		return
	}
	if err != nil {
		serverError(w, "open document", err)
		return
	}
	name := uuidString(d.ID)
	httpx.WriteJSON(w, http.StatusOK, Document{ID: name, Kind: d.Kind, FileName: d.FileName, ContentType: d.ContentType, Size: int(d.SizeBytes),
		UploadedAt: d.CreatedAt.Time, URL: h.documentLink(name, h.now())})
}

func (h *Handler) serveDocument(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	exp, err := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	if err != nil || !h.files.Links.Valid(id, exp, r.URL.Query().Get("sig"), h.now()) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This link has expired or isn't valid. Open the application again in Maple.")
		return
	}
	uid, ok := parseUUID(id)
	var doc dbgen.TeacherApplicationDocumentRow
	if ok {
		doc, err = h.q.TeacherApplicationDocument(r.Context(), uid)
	}
	var data []byte
	if ok && err == nil {
		data, err = h.files.Blobs.Get(r.Context(), doc.StorageKey)
	}
	if !ok || errors.Is(err, pgx.ErrNoRows) || errors.Is(err, media.ErrNoBlob) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This document has been removed.")
		return
	}
	if err != nil {
		serverError(w, "serve document", err)
		return
	}
	w.Header().Set("Content-Type", doc.ContentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("inline", map[string]string{"filename": doc.FileName}))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}
