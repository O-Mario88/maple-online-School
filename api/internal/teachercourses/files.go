package teachercourses

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherlibrary"
)

const (
	// maxFile is the largest course file, as the Resource Library allows: files are held in memory.
	maxFile        = 50 << 20
	uploadOverhead = 1 << 20
	maxFileTitle   = 200
	// fileWindow is how long a signed file link works.
	fileWindow = 6 * time.Hour
)

var errNoFile = refusal{http.StatusNotFound, "not_found", "There is no such file."}

// FileSigner signs course-file links with key, kept apart from other file links and sessions.
func FileSigner(key []byte) *media.Signer {
	return media.NewSigner(append([]byte("teacher-course-file|"), key...), fileWindow)
}

// WithFiles is where course files are kept and how their links are signed.
func (h *Handler) WithFiles(blobs media.Blobs, links *media.Signer) *Handler {
	h.blobs, h.links = blobs, links
	return h
}

type fileJSON struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	ContentType string    `json:"content_type"`
	Size        int64     `json:"size"`
	ModuleID    *int64    `json:"module_id"`
	LessonID    *int64    `json:"lesson_id"`
	Listed      bool      `json:"listed"`
	URL         string    `json:"url"`
	CreatedAt   time.Time `json:"created_at"`
}

func fileLink(id int64) string { return fmt.Sprintf("%sfiles/%d/download/", basePath, id) }

func (h *Handler) sign(f fileJSON) fileJSON {
	f.URL = fileLink(f.ID) + "?" + h.links.Query(strconv.FormatInt(f.ID, 10), time.Now())
	return f
}

// files lists the course's files, newest last, each with a signed link.
func (h *Handler) files(w http.ResponseWriter, r *http.Request) {
	var out []fileJSON
	err := func() error {
		teacher, err := h.teacher(r)
		if err != nil {
			return err
		}
		return h.read(r.Context(), func(tx pgx.Tx) error {
			course, err := owned(r.Context(), tx, teacher, "course", pathID(r), false)
			if err != nil {
				return err
			}
			rows, err := tx.Query(r.Context(), `SELECT id, title, content_type, size_bytes, module_id, lesson_id, listed, created_at
				FROM teacher_course_resources WHERE course_id = $1 ORDER BY created_at, id`, course)
			if err != nil {
				return fmt.Errorf("the files: %w", err)
			}
			out, err = pgx.CollectRows(rows, scanFile)
			return err
		})
	}()
	if err != nil {
		answer(w, "files", err)
		return
	}
	for i := range out {
		out[i] = h.sign(out[i])
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"files": out})
}

func scanFile(row pgx.CollectableRow) (fileJSON, error) {
	var f fileJSON
	return f, row.Scan(&f.ID, &f.Title, &f.ContentType, &f.Size, &f.ModuleID, &f.LessonID, &f.Listed, &f.CreatedAt)
}

// upload adds a file to the course: form field "file", with optional "title", "module_id" or "lesson_id", and
// "listed" ("false" keeps it off Resources & Downloads, for a block's own file).
func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	teacher, err := h.teacher(r)
	if err != nil {
		answer(w, "upload", err)
		return
	}
	name, data, err := readFile(w, r)
	if err != nil {
		answer(w, "upload", err)
		return
	}
	kind := teacherlibrary.FileType(name, data)
	if kind == "" {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Upload a PDF, Word, PowerPoint or Excel file, a JPEG or PNG image, or an MP4 video.")
		return
	}
	key, err := teacherlibrary.BlobKey()
	if err == nil {
		err = h.blobs.Put(r.Context(), key, data)
	}
	if err != nil {
		answer(w, "upload", fmt.Errorf("store the file: %w", err))
		return
	}
	var out fileJSON
	err = h.change(r.Context(), teacher, "course", pathID(r), func(tx pgx.Tx, course int64) error {
		module, lesson, err := placement(r, tx, course)
		if err != nil {
			return err
		}
		title := strings.TrimSpace(r.FormValue("title"))
		if title == "" {
			title = filepath.Base(name)
		}
		if title = strings.TrimSpace(title); title == "" || title == "." || len([]rune(title)) > maxFileTitle {
			return invalid(fmt.Sprintf("Give the file a name of up to %d characters.", maxFileTitle))
		}
		row, err := tx.Query(r.Context(), `INSERT INTO teacher_course_resources (course_id, module_id, lesson_id, title, content_type, size_bytes, storage_key, listed)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING id, title, content_type, size_bytes, module_id, lesson_id, listed, created_at`,
			course, module, lesson, title, kind, len(data), key, r.FormValue("listed") != "false")
		if err != nil {
			return fmt.Errorf("save the file: %w", err)
		}
		out, err = pgx.CollectExactlyOneRow(row, scanFile)
		return err
	})
	if err != nil {
		h.dropBlob(context.WithoutCancel(r.Context()), key)
		answer(w, "upload", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, h.sign(out))
}

// readFile takes the form's "file", at most maxFile.
func readFile(w http.ResponseWriter, r *http.Request) (string, []byte, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxFile+uploadOverhead)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return "", nil, refusal{http.StatusRequestEntityTooLarge, "too_large", "Files can be up to 50 MB."}
		}
		return "", nil, invalid(`Send the file as a form's "file".`)
	}
	f, header, err := r.FormFile("file")
	if err != nil {
		return "", nil, invalid(`Send the file as a form's "file".`)
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxFile+1))
	if err != nil || len(data) == 0 {
		return "", nil, invalid("The file is empty.")
	}
	if len(data) > maxFile {
		return "", nil, refusal{http.StatusRequestEntityTooLarge, "too_large", "Files can be up to 50 MB."}
	}
	return header.Filename, data, nil
}

// placement is the module or lesson of the course the form names, if any.
func placement(r *http.Request, tx pgx.Tx, course int64) (module, lesson *int64, err error) {
	for _, f := range []struct {
		field string
		query string
		into  **int64
	}{
		{"module_id", `SELECT EXISTS (SELECT 1 FROM teacher_course_modules WHERE id = $1 AND course_id = $2)`, &module},
		{"lesson_id", `SELECT EXISTS (SELECT 1 FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id
			WHERE l.id = $1 AND m.course_id = $2)`, &lesson},
	} {
		raw := r.FormValue(f.field)
		if raw == "" {
			continue
		}
		id, err := strconv.ParseInt(raw, 10, 64)
		var ok bool
		if err == nil {
			err = tx.QueryRow(r.Context(), f.query, id, course).Scan(&ok)
		}
		if err != nil || !ok {
			return nil, nil, invalid("Put the file in one of this course's modules or lessons.")
		}
		*f.into = &id
	}
	return module, lesson, nil
}

// removeFile deletes a course file; blocks that showed it show nothing. Its bytes go once no copied course shares them.
func (h *Handler) removeFile(w http.ResponseWriter, r *http.Request) {
	var key string
	err := func() error {
		teacher, err := h.teacher(r)
		if err != nil {
			return err
		}
		return pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
			var course int64
			err := tx.QueryRow(r.Context(), `SELECT c.id FROM teacher_courses c JOIN teacher_course_resources f ON f.course_id = c.id
				WHERE f.id = $1 AND c.teacher_id = $2 FOR UPDATE OF c`, pathID(r), teacher).Scan(&course)
			if errors.Is(err, pgx.ErrNoRows) {
				return errNoFile
			}
			if err != nil {
				return fmt.Errorf("find the file: %w", err)
			}
			if err := tx.QueryRow(r.Context(), `DELETE FROM teacher_course_resources WHERE id = $1 RETURNING storage_key`, pathID(r)).Scan(&key); err != nil {
				return fmt.Errorf("delete the file: %w", err)
			}
			var shared bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM teacher_course_resources WHERE storage_key = $1)`, key).Scan(&shared); err != nil {
				return fmt.Errorf("the file's copies: %w", err)
			}
			if shared {
				key = ""
			}
			_, err = tx.Exec(r.Context(), `UPDATE teacher_courses SET updated_at = now() WHERE id = $1`, course)
			return err
		})
	}()
	if err != nil {
		answer(w, "remove file", err)
		return
	}
	if key != "" {
		h.dropBlob(r.Context(), key)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) dropBlob(ctx context.Context, key string) {
	if err := h.blobs.Delete(ctx, key); err != nil {
		slog.Warn("teacher courses: delete stored file", "key", key, "err", err)
	}
}

// serveFile sends a course file to whoever holds a valid, unexpired link to it.
func (h *Handler) serveFile(w http.ResponseWriter, r *http.Request) {
	raw := chi.URLParam(r, "id")
	exp, err := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	if err != nil || !h.links.Valid(raw, exp, r.URL.Query().Get("sig"), time.Now()) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This link has expired or isn't valid. Open the course again in Maple.")
		return
	}
	var title, kind, key string
	err = h.pool.QueryRow(r.Context(), `SELECT title, content_type, storage_key FROM teacher_course_resources WHERE id = $1`, pathID(r)).Scan(&title, &kind, &key)
	if errors.Is(err, pgx.ErrNoRows) {
		answer(w, "serve file", errNoFile)
		return
	}
	var data []byte
	if err == nil {
		data, err = h.blobs.Get(r.Context(), key)
	}
	if err != nil {
		answer(w, "serve file", fmt.Errorf("read the file: %w", err))
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("inline", map[string]string{"filename": title}))
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// In ranges when asked: iPhones and Safari play a video only that way.
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}
