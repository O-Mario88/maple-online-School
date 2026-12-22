package network

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// The files a learner attaches to an application (audit D-22). Each document the school asks for gets one file,
// which a new one replaces until the application is sent; sending needs a file for every document, and the school
// then opens those same bytes (recruitment). Only the learner and the school they applied to can read them.

const (
	maxFileBytes = 10 << 20
	maxFileName  = 200
	// FileFolder is where the files' bytes are kept in blob storage, by application.
	FileFolder = "network-applications"
)

// fileTypes are the files an application takes: PDFs and photographs.
var fileTypes = []string{"application/pdf", "image/jpeg", "image/png"}

var errFileSent = errors.New("network: application already sent")

// Files is where attached files are recorded and kept.
type Files struct {
	Pool  *pgxpool.Pool
	Blobs media.Blobs
}

// WithFiles lets learners attach the documents' files and requires them before sending.
func (h *Handler) WithFiles(f Files) *Handler {
	h.files = &f
	return h
}

type sentFile struct {
	key, name, mime string
	data            []byte
}

// readFile reads the form's one file, a PDF or picture of at most 10 MB, and which document it is for.
func readFile(w http.ResponseWriter, r *http.Request) (sentFile, string) {
	r.Body = http.MaxBytesReader(w, r.Body, maxFileBytes+1<<20)
	if err := r.ParseMultipartForm(maxFileBytes); err != nil {
		return sentFile{}, "Send one file of at most 10 MB."
	}
	key := strings.TrimSpace(r.FormValue("doc_key"))
	file, header, err := r.FormFile("file")
	if err != nil || key == "" {
		return sentFile{}, "Choose which document this is and attach the file."
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxFileBytes+1))
	if err != nil || len(data) == 0 || len(data) > maxFileBytes {
		return sentFile{}, "Send one file of at most 10 MB."
	}
	mime := http.DetectContentType(data)
	if !slices.Contains(fileTypes, mime) {
		return sentFile{}, "Send a PDF, JPEG or PNG."
	}
	name := strings.TrimSpace(header.Filename)
	if name == "" {
		name = key
	}
	if len(name) > maxFileName {
		name = name[:maxFileName]
	}
	return sentFile{key: key, name: name, mime: mime, data: data}, ""
}

func newBlobKey(app int64) (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("blob key: %w", err)
	}
	return fmt.Sprintf("%s/%d/%s", FileFolder, app, hex.EncodeToString(b)), nil
}

// attachFile keeps the file the learner chose for one of the documents, replacing the one before it.
func (h *Handler) attachFile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	app, ok := h.ownApplication(w, r)
	if !ok {
		return
	}
	if app.Status != "started" {
		httpx.WriteError(w, http.StatusConflict, "submitted", "This application has been sent; its files can't change.")
		return
	}
	f, problem := readFile(w, r)
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	form, err := h.store.Form(ctx, app.School)
	if err != nil {
		serverError(w, "load application form", err)
		return
	}
	if !slices.ContainsFunc(form.Documents, func(d RequiredDocument) bool { return d.ID == f.key }) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "This school doesn't ask for that document.")
		return
	}
	blob, err := newBlobKey(app.ID)
	if err == nil {
		err = h.files.Blobs.Put(ctx, blob, f.data)
	}
	if err != nil {
		serverError(w, "keep attached file", err)
		return
	}
	replaced, err := h.recordFile(ctx, app.ID, blob, f)
	if err != nil {
		_ = h.files.Blobs.Delete(context.WithoutCancel(ctx), blob)
		if errors.Is(err, errFileSent) {
			httpx.WriteError(w, http.StatusConflict, "submitted", "This application has been sent; its files can't change.")
			return
		}
		serverError(w, "record attached file", err)
		return
	}
	if replaced != "" {
		if err := h.files.Blobs.Delete(context.WithoutCancel(ctx), replaced); err != nil {
			slog.WarnContext(ctx, "network: remove replaced file", "application", app.ID, "err", err)
		}
	}
	httpx.WriteJSON(w, http.StatusCreated, AttachedDocument{ID: f.key, File: f.name})
}

// recordFile stores the file's details while the application is still a draft, and gives the blob it replaced.
func (h *Handler) recordFile(ctx context.Context, app int64, blob string, f sentFile) (string, error) {
	var replaced string
	err := pgx.BeginFunc(ctx, h.files.Pool, func(tx pgx.Tx) error {
		var status string
		if err := tx.QueryRow(ctx, `SELECT status FROM network_applications WHERE id = $1 FOR UPDATE`, app).Scan(&status); err != nil {
			return fmt.Errorf("lock application: %w", err)
		}
		if status != "started" {
			return errFileSent
		}
		err := tx.QueryRow(ctx, `SELECT blob_key FROM network_application_files WHERE application_id = $1 AND doc_key = $2`, app, f.key).Scan(&replaced)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("earlier file: %w", err)
		}
		_, err = tx.Exec(ctx, `INSERT INTO network_application_files (application_id, doc_key, file_name, mime_type, size_bytes, blob_key)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (application_id, doc_key) DO UPDATE SET file_name = EXCLUDED.file_name, mime_type = EXCLUDED.mime_type,
				size_bytes = EXCLUDED.size_bytes, blob_key = EXCLUDED.blob_key, uploaded_at = now()`,
			app, f.key, f.name, f.mime, len(f.data), blob)
		return err
	})
	return replaced, err
}

// openFile gives the learner back a file they attached.
func (h *Handler) openFile(w http.ResponseWriter, r *http.Request) {
	app, ok := h.ownApplication(w, r)
	if ok {
		ServeFile(w, r, h.files.Pool, h.files.Blobs, `SELECT f.blob_key, f.mime_type, f.file_name FROM network_application_files f
			WHERE f.application_id = $1 AND f.doc_key = $2`, app.ID, chi.URLParam(r, "key"))
	}
}

// ownApplication is the signed-in learner's application in the path; anyone else's reads as not found.
func (h *Handler) ownApplication(w http.ResponseWriter, r *http.Request) (Application, bool) {
	app, err := h.store.Application(r.Context(), identity.UserFrom(r.Context()).ID, pathID(r))
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return app, false
	}
	if err != nil {
		serverError(w, "load application", err)
		return app, false
	}
	return app, true
}

// withFiles needs a file for each document the application sends, and sends each file's own name.
func (h *Handler) withFiles(ctx context.Context, app int64, shared Shared) (Shared, string, error) {
	if h.files == nil {
		return shared, "", nil
	}
	rows, err := h.files.Pool.Query(ctx, `SELECT doc_key, file_name FROM network_application_files WHERE application_id = $1`, app)
	if err != nil {
		return shared, "", fmt.Errorf("attached files: %w", err)
	}
	names := map[string]string{}
	for rows.Next() {
		var key, name string
		if err := rows.Scan(&key, &name); err != nil {
			rows.Close()
			return shared, "", fmt.Errorf("attached files: %w", err)
		}
		names[key] = name
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return shared, "", fmt.Errorf("attached files: %w", err)
	}
	docs := make([]AttachedDocument, 0, len(shared.Documents))
	for _, d := range shared.Documents {
		name, ok := names[d.ID]
		if !ok {
			return shared, "Attach the file for each document before you send the application.", nil
		}
		docs = append(docs, AttachedDocument{ID: d.ID, File: name})
	}
	out := shared
	out.Documents = docs
	return out, "", nil
}

// ServeFile writes the attached file the query finds (blob key, type, name) as a download, or 404.
func ServeFile(w http.ResponseWriter, r *http.Request, pool *pgxpool.Pool, blobs media.Blobs, query string, args ...any) {
	var blob, mime, name string
	err := pool.QueryRow(r.Context(), query, args...).Scan(&blob, &mime, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w)
		return
	}
	var data []byte
	if err == nil {
		data, err = blobs.Get(r.Context(), blob)
	}
	if errors.Is(err, media.ErrNoBlob) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "open attached file", err)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", "attachment; filename="+strconv.Quote(name))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(data)
}
