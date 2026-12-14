package schoollibrary

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolplan"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherlibrary"
)

const (
	// maxUpload is the largest file a school uploads, as the page says: files are held in memory.
	maxUpload      = 100 << 20
	maxCover       = 5 << 20
	uploadOverhead = 1 << 20
	maxTitle       = 500
	maxFileName    = 200
	maxFolderName  = 120
	bytesPerGB     = 1 << 30
)

// contentTypes are the library's content type for each kind, so the curriculum library and the learners' library
// file a shared resource with its like.
var contentTypes = map[string]string{
	"textbook": "textbook", "past_paper": "mock_exam", "lesson_plan": "notes", "scheme_of_work": "document",
	"video": "video", "question_bank": "worksheet",
}

var tones = []string{"blue", "red", "orange", "green", "purple"}

var (
	errTooLarge    = refusal{status: http.StatusRequestEntityTooLarge, code: "too_large", detail: "Files can be up to 100 MB."}
	errUnsupported = refusal{status: http.StatusUnsupportedMediaType, code: "unsupported",
		detail: "Upload a PDF, Word (.docx), PowerPoint (.pptx) or Excel (.xlsx) file, a picture or an MP4 video."}
	errNoFolder = invalid("Choose one of your school library's folders.")
)

type folderIn struct {
	Name   string `json:"name"`
	Tone   string `json:"tone"`
	Parent *int64 `json:"parent_id"`
}

func (h *Handler) createFolder(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	if err != nil {
		answer(w, "new folder", err)
		return
	}
	var in folderIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "new folder", invalid("Send the folder's name."))
		return
	}
	f, err := h.newFolder(ctx, v, in)
	if err != nil {
		answer(w, "new folder", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, f)
}

func (h *Handler) newFolder(ctx context.Context, v viewer, in folderIn) (Folder, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > maxFolderName {
		return Folder{}, invalid("Give the folder a name of up to 120 characters.")
	}
	tone := in.Tone
	if tone == "" {
		tone = "blue"
	}
	if !slices.Contains(tones, tone) {
		return Folder{}, invalid("Choose a blue, red, orange, green or purple folder.")
	}
	if in.Parent != nil {
		if err := h.ownFolder(ctx, v, *in.Parent); err != nil {
			return Folder{}, err
		}
	}
	f := Folder{Name: name, Tone: tone}
	err := h.pool.QueryRow(ctx, `INSERT INTO school_library_folders (institution_id, parent_id, name, tone, position, created_by)
		VALUES ($1, $2, $3, $4, (SELECT coalesce(max(position), 0) + 1 FROM school_library_folders WHERE institution_id = $1), $5)
		RETURNING id`, v.school, in.Parent, name, tone, v.id).Scan(&f.ID)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return Folder{}, invalid(fmt.Sprintf("There's already a folder called “%s” here.", name))
	}
	if err != nil {
		return Folder{}, fmt.Errorf("new folder: %w", err)
	}
	return f, nil
}

// ownFolder checks the folder is the school library's.
func (h *Handler) ownFolder(ctx context.Context, v viewer, id int64) error {
	var ok bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_library_folders WHERE id = $1 AND institution_id = $2)`,
		id, v.school).Scan(&ok); err != nil {
		return fmt.Errorf("find folder: %w", err)
	}
	if !ok {
		return errNoFolder
	}
	return nil
}

// upload is a file to add, with what the form says about it.
type upload struct {
	title, kind, level, name, mime string
	folder, subject                *int64
	data, cover                    []byte
}

// upload adds a file (form fields title, kind, optional level, folder_id, subject_id and cover) to the library.
func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	if err != nil {
		answer(w, "upload", err)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+maxCover+uploadOverhead)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			answer(w, "upload", errTooLarge)
			return
		}
		answer(w, "upload", invalid(`Send the file as a form's "file", with its title and kind.`))
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	in, err := h.readUpload(ctx, v, r)
	if err == nil {
		err = h.roomFor(ctx, v, int64(len(in.data)))
	}
	var id string
	if err == nil {
		id, err = h.keep(ctx, v, in)
	}
	var res Resource
	if err == nil {
		res, err = h.resource(ctx, v.school, id)
	}
	if err != nil {
		answer(w, "upload", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, res)
}

func (h *Handler) readUpload(ctx context.Context, v viewer, r *http.Request) (upload, error) {
	in := upload{title: strings.TrimSpace(r.FormValue("title")), kind: r.FormValue("kind"), level: r.FormValue("level")}
	if in.title == "" || utf8.RuneCountInString(in.title) > maxTitle {
		return upload{}, invalid("Enter a title for this resource, up to 500 characters.")
	}
	if !slices.Contains(Kinds, in.kind) {
		return upload{}, invalid("Choose the resource's kind: textbook, past paper, lesson plan, scheme of work, video or question bank.")
	}
	if in.level != "" && !slices.Contains(Levels, in.level) {
		return upload{}, invalid("Choose Primary, Lower Secondary or Upper Secondary.")
	}
	var err error
	if in.folder, err = h.formFolder(ctx, v, r.FormValue("folder_id")); err != nil {
		return upload{}, err
	}
	if in.subject, err = h.formSubject(ctx, r.FormValue("subject_id")); err != nil {
		return upload{}, err
	}
	data, name, err := formFile(r, "file", maxUpload)
	if err != nil {
		return upload{}, err
	}
	in.data, in.name = data, clip(filepath.Base(name), maxFileName)
	if in.mime = teacherlibrary.FileType(name, data); in.mime == "" {
		return upload{}, errUnsupported
	}
	if in.mime == "video/mp4" {
		in.kind = "video"
	}
	cover, _, err := formFile(r, "cover", maxCover)
	switch {
	case errors.Is(err, errNoFile):
	case err != nil:
		return upload{}, refusal{status: http.StatusRequestEntityTooLarge, code: "invalid_cover", detail: "Covers can be up to 5 MB."}
	default:
		in.cover = cover
	}
	return in, nil
}

func (h *Handler) formFolder(ctx context.Context, v viewer, raw string) (*int64, error) {
	if raw == "" {
		return nil, nil
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return nil, errNoFolder
	}
	if err := h.ownFolder(ctx, v, id); err != nil {
		return nil, err
	}
	return &id, nil
}

func (h *Handler) formSubject(ctx context.Context, raw string) (*int64, error) {
	if raw == "" {
		return nil, nil
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	var ok bool
	if err == nil {
		if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM curriculum_subject WHERE id = $1)`, id).Scan(&ok); err != nil {
			return nil, fmt.Errorf("find subject: %w", err)
		}
	}
	if !ok {
		return nil, invalid("Choose one of Maple's subjects.")
	}
	return &id, nil
}

var errNoFile = errors.New("no file")

// formFile reads one form file up to limit: errNoFile when there is none, errTooLarge when it is bigger.
func formFile(r *http.Request, field string, limit int64) ([]byte, string, error) {
	f, hdr, err := r.FormFile(field)
	if err != nil {
		return nil, "", errNoFile
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || len(data) == 0 {
		return nil, "", errNoFile
	}
	if int64(len(data)) > limit {
		return nil, "", errTooLarge
	}
	return data, hdr.Filename, nil
}

// roomFor refuses a file the school's storage has no room for.
func (h *Handler) roomFor(ctx context.Context, v viewer, size int64) error {
	used, allowance, err := schoolplan.Storage(ctx, h.pool, v.school, h.now())
	if err != nil {
		return err
	}
	if used+size > allowance*bytesPerGB {
		return refusal{status: http.StatusRequestEntityTooLarge, code: "storage_full",
			detail: fmt.Sprintf("Your school has used its %d GB of storage. Remove files you no longer need, or ask Maple about more storage.", allowance)}
	}
	return nil
}

// keep stores the file (and its cover) and records the resource in the library.
func (h *Handler) keep(ctx context.Context, v viewer, in upload) (string, error) {
	contentType := contentTypes[in.kind]
	thumb := ""
	if in.cover != nil {
		ext, status, msg := library.CheckThumbnail(contentType, in.cover)
		if status != 0 {
			return "", refusal{status: status, code: "invalid_cover", detail: msg}
		}
		key, err := library.NewThumbKey(ext)
		if err == nil {
			err = h.files.Blobs.Put(ctx, key, in.cover)
		}
		if err != nil {
			return "", fmt.Errorf("store cover: %w", err)
		}
		thumb = key
	}
	key, err := teacherlibrary.BlobKey()
	if err == nil {
		err = h.files.Blobs.Put(ctx, key, in.data)
	}
	if err != nil {
		return "", fmt.Errorf("store file: %w", err)
	}
	id, err := h.record(ctx, v, in, contentType, key, thumb)
	if err != nil {
		_ = h.files.Blobs.Delete(ctx, key)
		return "", err
	}
	return id, nil
}

func (h *Handler) record(ctx context.Context, v viewer, in upload, contentType, key, thumb string) (string, error) {
	var id string
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		item, err := dbgen.New(tx).CreateLibraryItem(ctx, dbgen.CreateLibraryItemParams{
			Title: in.title, ContentType: contentType, OwnerType: "institution", VisibilityScope: "private",
			PublicationStatus: "published", Language: "en", UploadedByID: v.id,
			OwnerInstitutionID: pgtype.Int8{Int64: v.school, Valid: true}, SubjectID: optional(in.subject),
		})
		if err != nil {
			return fmt.Errorf("create item: %w", err)
		}
		b := item.Bytes
		id = fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
		if _, err := tx.Exec(ctx, `UPDATE resources_contentitem SET mime_type = $2, thumbnail = NULLIF($3, '') WHERE id = $1::uuid`,
			id, in.mime, thumb); err != nil {
			return err
		}
		sum := sha256.Sum256(in.data)
		if _, err := tx.Exec(ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
			VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)`, id, in.mime, len(in.data), hex.EncodeToString(sum[:]), key, v.id, in.name); err != nil {
			return fmt.Errorf("save file: %w", err)
		}
		_, err = tx.Exec(ctx, `INSERT INTO school_library_items (item_id, institution_id, kind, level, folder_id, added_by)
			VALUES ($1::uuid, $2, $3, $4, $5, $6)`, id, v.school, in.kind, in.level, in.folder, v.id)
		return err
	})
	if err != nil {
		return "", fmt.Errorf("record upload: %w", err)
	}
	return id, nil
}

func optional(p *int64) pgtype.Int8 {
	if p == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *p, Valid: true}
}

func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

// editIn is what the options menu changes: the title (rename), the folder (move; 0 takes it out of its folder), the
// kind and the level.
type editIn struct {
	Title  *string `json:"title"`
	Folder *int64  `json:"folder_id"`
	Kind   *string `json:"kind"`
	Level  *string `json:"level"`
}

func (h *Handler) edit(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	id := itemID(r)
	if err == nil {
		err = h.held(ctx, v, id)
	}
	var in editIn
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send what to change: the title, folder, kind or level.")
	}
	if err == nil {
		err = h.change(ctx, v, id, in)
	}
	var res Resource
	if err == nil {
		res, err = h.resource(ctx, v.school, id)
	}
	if err != nil {
		answer(w, "edit", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *Handler) change(ctx context.Context, v viewer, id string, in editIn) error {
	if in.Title != nil {
		t := strings.TrimSpace(*in.Title)
		if t == "" || utf8.RuneCountInString(t) > maxTitle {
			return invalid("Enter a title for this resource, up to 500 characters.")
		}
		in.Title = &t
	}
	if in.Kind != nil && !slices.Contains(Kinds, *in.Kind) {
		return invalid("Choose the resource's kind: textbook, past paper, lesson plan, scheme of work, video or question bank.")
	}
	if in.Level != nil && *in.Level != "" && !slices.Contains(Levels, *in.Level) {
		return invalid("Choose Primary, Lower Secondary or Upper Secondary.")
	}
	move := in.Folder != nil
	var folder *int64
	if move && *in.Folder != 0 {
		if err := h.ownFolder(ctx, v, *in.Folder); err != nil {
			return err
		}
		folder = in.Folder
	}
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE school_library_items SET
				folder_id = CASE WHEN $2 THEN $3 ELSE folder_id END, kind = coalesce($4, kind), level = coalesce($5, level)
			WHERE item_id = $1::uuid`, id, move, folder, in.Kind, in.Level); err != nil {
			return fmt.Errorf("edit resource: %w", err)
		}
		var contentType *string
		if in.Kind != nil {
			c := contentTypes[*in.Kind]
			contentType = &c
		}
		if _, err := tx.Exec(ctx, `UPDATE resources_contentitem SET title = coalesce($2, title), content_type = coalesce($3, content_type),
			updated_at = now() WHERE id = $1::uuid`, id, in.Title, contentType); err != nil {
			return fmt.Errorf("edit resource: %w", err)
		}
		return nil
	})
}

// trash moves a resource to the trash, where no one it was shared with sees it.
func (h *Handler) trash(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	id := itemID(r)
	if err == nil {
		err = h.held(ctx, v, id)
	}
	if err == nil {
		_, err = h.pool.Exec(ctx, `UPDATE resources_contentitem SET archived_at = now(), publication_status = 'archived', updated_at = now()
			WHERE id = $1::uuid`, id)
	}
	if err != nil {
		answer(w, "trash", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// download hands out a signed link to the file, counting the download for Sort: Most used.
func (h *Handler) download(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	id := itemID(r)
	if err == nil {
		err = h.held(ctx, v, id)
	}
	if err == nil {
		_, err = h.pool.Exec(ctx, `INSERT INTO teacher_library_activity (item_id, user_id, kind) VALUES ($1::uuid, $2, 'download')`, id, v.id)
	}
	if err != nil {
		answer(w, "download", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"url": library.SignedFileURL(h.files.Links, id, h.now())})
}
