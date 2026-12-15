package teacherlibrary

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// maxUpload is the largest file a teacher uploads, as the library allows: files are held in memory.
	maxUpload      = 50 << 20
	maxThumb       = 5 << 20
	uploadOverhead = 1 << 20
	maxTitle       = 500
	maxFileName    = 200
)

// Office files are zips, so they are known by their name once their bytes say zip.
var officeTypes = map[string]string{
	".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

var sniffedTypes = []string{"application/pdf", "image/png", "image/jpeg", "video/mp4"}

// uploadTypes are what the Upload sheet offers, plus slides, which a .pptx always is.
var uploadTypes = []string{"textbook", "notes", "video", "worksheet", "mock_exam", "slides", "document"}

// FileType is the type Maple keeps a file as, judged by its bytes (and its name for Office files),
// or "" when the Resource Library doesn't keep that kind of file.
func FileType(name string, data []byte) string {
	sniffed := http.DetectContentType(data)
	if slices.Contains(sniffedTypes, sniffed) {
		return sniffed
	}
	if sniffed == "application/zip" {
		return officeTypes[strings.ToLower(filepath.Ext(name))]
	}
	return ""
}

// upload adds a file (form fields title, content_type, optional folder_id or collection_id and
// thumbnail) to the teacher's library.
func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+maxThumb+uploadOverhead)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			httpx.WriteError(w, http.StatusRequestEntityTooLarge, "too_large", "Files can be up to 50 MB.")
			return
		}
		badRequest(w, `Send the file as a form's "file", with its title.`)
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	title := strings.TrimSpace(r.FormValue("title"))
	if title == "" || utf8.RuneCountInString(title) > maxTitle {
		badRequest(w, "Enter a title for this resource.")
		return
	}
	data, name, status := formFile(r, "file", maxUpload)
	switch status {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, status, "too_large", "Files can be up to 50 MB.")
		return
	case http.StatusBadRequest:
		badRequest(w, `Choose a file to upload.`)
		return
	}
	mime := FileType(name, data)
	if mime == "" {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Upload a PDF, Word, PowerPoint or Excel file, a picture or an MP4 video.")
		return
	}
	contentType := pick(r.FormValue("content_type"), uploadTypes, "document")
	switch mime {
	case officeTypes[".pptx"]:
		contentType = "slides"
	case "video/mp4":
		contentType = "video"
	}
	ctx := r.Context()
	dest, ok := h.destination(ctx, w, v, r.FormValue("folder_id"), r.FormValue("collection_id"))
	if !ok {
		return
	}
	thumbKey, ok := h.thumbnail(ctx, w, r, contentType)
	if !ok {
		return
	}
	key, err := BlobKey()
	if err == nil {
		err = h.files.Blobs.Put(ctx, key, data)
	}
	if err != nil {
		failed(w, "store file", err)
		return
	}
	stored := storedFile{name: clip(filepath.Base(name), maxFileName), mime: mime, data: data, key: key, thumb: thumbKey}
	id, err := h.saveUpload(ctx, v, title, contentType, stored, dest)
	if err != nil {
		_ = h.files.Blobs.Delete(ctx, key)
		failed(w, "save upload", err)
		return
	}
	files, err := h.fileRows(ctx, `i.id = $2::uuid`, v.id, id)
	if err != nil || len(files) == 0 {
		failed(w, "load upload", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, files[0])
}

// destination is the folder or collection an upload goes into, writing the refusal when it can't.
type destination struct{ folder, collection *int64 }

func (h *Handler) destination(ctx context.Context, w http.ResponseWriter, v viewer, rawFolder, rawCollection string) (destination, bool) {
	if id, ok := int64Param(rawFolder); ok {
		_, err := h.writableFolder(ctx, v, id)
		switch {
		case errors.Is(err, errNotFound):
			notFound(w)
			return destination{}, false
		case errors.Is(err, errReadOnly):
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "You can open this folder but not add to it.")
			return destination{}, false
		case err != nil:
			failed(w, "folder", err)
			return destination{}, false
		}
		return destination{folder: &id}, true
	}
	if id, ok := int64Param(rawCollection); ok {
		var member bool
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_library_collection_members WHERE collection_id = $1 AND user_id = $2)`, id, v.id).Scan(&member); err != nil {
			failed(w, "collection", err)
			return destination{}, false
		}
		if !member {
			notFound(w)
			return destination{}, false
		}
		return destination{collection: &id}, true
	}
	return destination{}, true
}

// thumbnail stores an upload's optional thumbnail, judged as the library judges thumbnails.
func (h *Handler) thumbnail(ctx context.Context, w http.ResponseWriter, r *http.Request, contentType string) (string, bool) {
	data, _, status := formFile(r, "thumbnail", maxThumb)
	if status == http.StatusBadRequest {
		return "", true
	}
	ext, problem, msg := library.CheckThumbnail(contentType, data)
	if status == http.StatusRequestEntityTooLarge {
		problem, msg = status, "Thumbnails can be up to 5 MB."
	}
	if problem != 0 {
		httpx.WriteError(w, problem, "invalid_thumbnail", msg)
		return "", false
	}
	key, err := library.NewThumbKey(ext)
	if err == nil {
		err = h.files.Blobs.Put(ctx, key, data)
	}
	if err != nil {
		failed(w, "store thumbnail", err)
		return "", false
	}
	return key, true
}

// formFile reads one form file up to limit, returning its bytes and name, or 400 when there is none
// and 413 when it is too large.
func formFile(r *http.Request, field string, limit int64) ([]byte, string, int) {
	f, hdr, err := r.FormFile(field)
	if err != nil {
		return nil, "", http.StatusBadRequest
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || len(data) == 0 {
		return nil, "", http.StatusBadRequest
	}
	if int64(len(data)) > limit {
		return nil, "", http.StatusRequestEntityTooLarge
	}
	return data, hdr.Filename, 0
}

type storedFile struct {
	name, mime, key, thumb string
	data                   []byte
}

// saveUpload records the upload as a private library item with its file, in its folder or collection.
func (h *Handler) saveUpload(ctx context.Context, v viewer, title, contentType string, f storedFile, dest destination) (string, error) {
	var id string
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		item, err := dbgen.New(tx).CreateLibraryItem(ctx, dbgen.CreateLibraryItemParams{
			Title: title, ContentType: contentType, OwnerType: "teacher", VisibilityScope: "private",
			PublicationStatus: "published", Language: "en", UploadedByID: v.id,
		})
		if err != nil {
			return fmt.Errorf("create item: %w", err)
		}
		id = uuidString(item)
		sum := sha256.Sum256(f.data)
		if _, err := tx.Exec(ctx, `UPDATE resources_contentitem SET mime_type = $2, thumbnail = NULLIF($3, '') WHERE id = $1::uuid`, id, f.mime, f.thumb); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
			VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)`, id, f.mime, len(f.data), hex.EncodeToString(sum[:]), f.key, v.id, f.name); err != nil {
			return fmt.Errorf("save file: %w", err)
		}
		switch {
		case dest.folder != nil:
			_, err = tx.Exec(ctx, `INSERT INTO teacher_library_folder_items (folder_id, item_id) VALUES ($1, $2::uuid)`, *dest.folder, id)
		case dest.collection != nil:
			_, err = tx.Exec(ctx, `INSERT INTO teacher_library_collection_items (collection_id, item_id, added_by) VALUES ($1, $2::uuid, $3)`, *dest.collection, id, v.id)
		}
		return err
	})
	return id, err
}

func uuidString(u pgtype.UUID) string {
	b := u.Bytes
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// BlobKey is where an upload's bytes go, as the library keeps its files: library/ab/cd/abcd….
func BlobKey() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("file key: %w", err)
	}
	s := hex.EncodeToString(b)
	return "library/" + s[:2] + "/" + s[2:4] + "/" + s, nil
}

func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

// open and download hand out a signed link to a file the teacher can see, noting it for the page.
func (h *Handler) open(w http.ResponseWriter, r *http.Request)     { h.link(w, r, "open") }
func (h *Handler) download(w http.ResponseWriter, r *http.Request) { h.link(w, r, "download") }

func (h *Handler) link(w http.ResponseWriter, r *http.Request, kind string) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx, id := r.Context(), fileID(r)
	if !h.seen(ctx, w, v, id) {
		return
	}
	if _, err := h.pool.Exec(ctx, `INSERT INTO teacher_library_activity (item_id, user_id, kind) VALUES ($1::uuid, $2, $3)`, id, v.id, kind); err != nil {
		failed(w, "note "+kind, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"url": library.SignedFileURL(h.files.Links, id, time.Now())})
}

// seen checks the teacher can see a file, writing 404 when they can't.
func (h *Handler) seen(ctx context.Context, w http.ResponseWriter, v viewer, id string) bool {
	if id == "" {
		notFound(w)
		return false
	}
	ok, err := h.canSee(ctx, v, id)
	if err != nil {
		failed(w, "find file", err)
		return false
	}
	if !ok {
		notFound(w)
	}
	return ok
}

func (h *Handler) favorite(w http.ResponseWriter, r *http.Request) {
	h.mark(w, r, `INSERT INTO teacher_library_favorites (user_id, item_id) VALUES ($1, $2::uuid) ON CONFLICT DO NOTHING`)
}

func (h *Handler) unfavorite(w http.ResponseWriter, r *http.Request) {
	h.mark(w, r, `DELETE FROM teacher_library_favorites WHERE user_id = $1 AND item_id = $2::uuid`)
}

func (h *Handler) mark(w http.ResponseWriter, r *http.Request, query string) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx, id := r.Context(), fileID(r)
	if !h.seen(ctx, w, v, id) {
		return
	}
	if _, err := h.pool.Exec(ctx, query, v.id, id); err != nil {
		failed(w, "favourite", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// trash moves the teacher's own file to the trash; restore brings it back.
func (h *Handler) trash(w http.ResponseWriter, r *http.Request) {
	h.own(w, r, `UPDATE resources_contentitem SET archived_at = now(), publication_status = 'archived', updated_at = now()
		WHERE id = $1::uuid AND uploaded_by_id = $2 AND archived_at IS NULL
		AND EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = resources_contentitem.id)
		AND NOT EXISTS (SELECT 1 FROM school_library_items si WHERE si.item_id = resources_contentitem.id)`)
}

func (h *Handler) restore(w http.ResponseWriter, r *http.Request) {
	h.own(w, r, `UPDATE resources_contentitem SET archived_at = NULL, publication_status = 'published', updated_at = now()
		WHERE id = $1::uuid AND uploaded_by_id = $2 AND archived_at IS NOT NULL
		AND EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = resources_contentitem.id)
		AND NOT EXISTS (SELECT 1 FROM school_library_items si WHERE si.item_id = resources_contentitem.id)`)
}

func (h *Handler) own(w http.ResponseWriter, r *http.Request, query string) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	id := fileID(r)
	if id == "" {
		notFound(w)
		return
	}
	tag, err := h.pool.Exec(r.Context(), query, id, v.id)
	if err != nil {
		failed(w, "trash", err)
		return
	}
	if tag.RowsAffected() == 0 {
		notFound(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
