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
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/workattach"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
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
// thumbnail) to the teacher's library. A past paper that names its class (schoolpapers.Read) also goes to the Past Papers
// page of that class level's learners.
func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	if !readUpload(w, r) {
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	title := strings.TrimSpace(r.FormValue("title"))
	if title == "" || utf8.RuneCountInString(title) > maxTitle {
		badRequest(w, "Enter a title for this resource.")
		return
	}
	data, name, mime, ok := uploadedFile(w, r)
	if !ok {
		return
	}
	contentType := pick(r.FormValue("content_type"), uploadTypes, "document")
	switch mime {
	case officeTypes[".pptx"]:
		contentType = "slides"
	case "video/mp4":
		contentType = "video"
	}
	paper, err := schoolpapers.Read(r, contentType, mime, time.Now().In(kampala))
	if refused(w, err) {
		return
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
	id, err := h.saveUpload(ctx, v, title, contentType, stored, dest, paper)
	if err != nil {
		_ = h.files.Blobs.Delete(ctx, key)
		if !refused(w, err) {
			failed(w, "save upload", err)
		}
		return
	}
	files, err := h.fileRows(ctx, `i.id = $2::uuid`, v.id, id)
	if err != nil || len(files) == 0 {
		failed(w, "load upload", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, files[0])
}

// refused writes why an upload can't be the past paper it says it is, if that is what the error is.
func refused(w http.ResponseWriter, err error) bool {
	var why schoolpapers.Refusal
	if !errors.As(err, &why) {
		return false
	}
	code := "invalid"
	if why.Status == http.StatusConflict {
		code = "conflict"
	}
	httpx.WriteError(w, why.Status, code, why.Says)
	return true
}

// readUpload reads the form a file is sent in, writing the refusal when it can't.
func readUpload(w http.ResponseWriter, r *http.Request) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+maxThumb+uploadOverhead)
	err := r.ParseMultipartForm(8 << 20)
	if err == nil {
		return true
	}
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		httpx.WriteError(w, http.StatusRequestEntityTooLarge, "too_large", "Files can be up to 50 MB.")
	} else {
		badRequest(w, `Send the file as a form's "file".`)
	}
	return false
}

// uploadedFile is the form's file, its name and its type, writing the refusal when the library doesn't keep it.
func uploadedFile(w http.ResponseWriter, r *http.Request) (data []byte, name, mime string, ok bool) {
	data, name, status := formFile(r, "file", maxUpload)
	switch status {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, status, "too_large", "Files can be up to 50 MB.")
		return nil, "", "", false
	case http.StatusBadRequest:
		badRequest(w, "Choose a file to upload.")
		return nil, "", "", false
	case emptyFile:
		badRequest(w, "That file is empty. Choose another one.")
		return nil, "", "", false
	}
	if mime = FileType(name, data); mime == "" {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Upload a PDF, Word, PowerPoint or Excel file, a picture or an MP4 video.")
		return nil, "", "", false
	}
	return data, name, mime, true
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
	if status == http.StatusBadRequest || status == emptyFile {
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

// emptyFile is what formFile answers for a file with nothing in it.
const emptyFile = http.StatusUnprocessableEntity

// formFile reads one form file up to limit, returning its bytes and name, or 400 when there is none,
// emptyFile when there is nothing in it and 413 when it is too large.
func formFile(r *http.Request, field string, limit int64) ([]byte, string, int) {
	f, hdr, err := r.FormFile(field)
	if err != nil {
		return nil, "", http.StatusBadRequest
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, "", http.StatusBadRequest
	}
	if len(data) == 0 {
		return nil, "", emptyFile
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

// saveUpload records the upload as a private library item with its file, in its folder or collection, and, where it is a
// past paper for a class, on that class level's Past Papers page.
func (h *Handler) saveUpload(ctx context.Context, v viewer, title, contentType string, f storedFile, dest destination, paper *schoolpapers.Input) (string, error) {
	var id string
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		title, err := freeTitle(ctx, tx, v.id, title)
		if err != nil {
			return err
		}
		subject, level, err := placeOf(ctx, tx, v, dest)
		if err != nil {
			return err
		}
		var at schoolpapers.Place
		if paper != nil {
			if at, err = schoolpapers.PlaceOf(ctx, tx, v.id, *paper); err != nil {
				return err
			}
			subject, level = pgtype.Int8{Int64: at.Subject, Valid: true}, pgtype.Int8{Int64: at.Level, Valid: true}
		}
		item, err := dbgen.New(tx).CreateLibraryItem(ctx, dbgen.CreateLibraryItemParams{
			SubjectID: subject, ClassLevelID: level, Title: title, ContentType: contentType, OwnerType: "teacher", VisibilityScope: "private",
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
		if paper != nil {
			if err := schoolpapers.Add(ctx, tx, v.id, id, *paper, at); err != nil {
				return err
			}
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

// freeTitle is the title, numbered when the teacher already has a file called that: "Worksheet (2)".
func freeTitle(ctx context.Context, tx pgx.Tx, teacher int64, title string) (string, error) {
	rows, err := tx.Query(ctx, `SELECT lower(i.title) FROM resources_contentitem i JOIN library_files f ON f.item_id = i.id
		WHERE i.uploaded_by_id = $1 AND i.archived_at IS NULL AND starts_with(lower(i.title), lower($2::text))`, teacher, title)
	if err != nil {
		return "", fmt.Errorf("read the teacher's titles: %w", err)
	}
	taken, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return "", fmt.Errorf("read the teacher's titles: %w", err)
	}
	free := title
	for n := 2; slices.Contains(taken, strings.ToLower(free)); n++ {
		free = fmt.Sprintf("%s (%d)", clip(title, maxTitle-8), n)
	}
	return free, nil
}

// placeOf is the subject and class level an upload is for, where the teacher's work leaves no doubt: the class whose
// folder it goes into, or the one subject or level the teacher teaches.
func placeOf(ctx context.Context, tx pgx.Tx, v viewer, dest destination) (subject, level pgtype.Int8, err error) {
	err = tx.QueryRow(ctx, `WITH here AS (
			SELECT sp.class_id FROM teacher_library_folders f JOIN teacher_class_spaces sp ON sp.id = f.class_space_id
			WHERE f.id = $3 AND sp.class_id IS NOT NULL
		), taught AS (
			SELECT c.class_level_id AS level, s.subject_id AS subject
			FROM classes_class c JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id
			WHERE c.id IN (SELECT class_id FROM here)
			   OR (NOT EXISTS (SELECT 1 FROM here) AND c.teacher_id = $1 AND c.institution_id = ANY($2::bigint[]))
		)
		SELECT CASE WHEN count(DISTINCT subject) = 1 THEN min(subject) END, CASE WHEN count(DISTINCT level) = 1 THEN min(level) END FROM taught`,
		v.id, v.schools, dest.folder).Scan(&subject, &level)
	if err != nil {
		return subject, level, fmt.Errorf("place the upload: %w", err)
	}
	return subject, level, nil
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

// trash moves the teacher's own file to the trash; restore brings it back. Learners whose work gives them the file are
// told either way.
func (h *Handler) trash(w http.ResponseWriter, r *http.Request) {
	h.own(w, r, worknotes.FileTaken, `UPDATE resources_contentitem i SET archived_at = now(), publication_status = 'archived', updated_at = now()
		WHERE id = $1::uuid AND uploaded_by_id = $2 AND archived_at IS NULL
		AND EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AND `+notSchoolItem+` RETURNING title`)
}

func (h *Handler) restore(w http.ResponseWriter, r *http.Request) {
	h.own(w, r, worknotes.FileBack, `UPDATE resources_contentitem i SET archived_at = NULL, publication_status = 'published', updated_at = now()
		WHERE id = $1::uuid AND uploaded_by_id = $2 AND archived_at IS NOT NULL
		AND EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AND `+notSchoolItem+` RETURNING title`)
}

func (h *Handler) own(w http.ResponseWriter, r *http.Request, what worknotes.FileChange, query string) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx, id := r.Context(), fileID(r)
	if id == "" {
		notFound(w)
		return
	}
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var title string
		if err := tx.QueryRow(ctx, query, id, v.id).Scan(&title); err != nil {
			return err
		}
		uses, err := workattach.Uses(ctx, tx, id, v.id)
		if err != nil {
			return err
		}
		if err := tellUses(ctx, tx, uses, what, title); err != nil {
			return err
		}
		return worknotes.ReadingChanged(ctx, dbgen.New(tx), id, what, title, identity.UserFrom(ctx).FullName)
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		notFound(w)
	case err != nil:
		failed(w, "trash", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
