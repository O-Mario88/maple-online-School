package teacherlibrary

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg" // the kinds of picture a front may be
	_ "image/png"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

const (
	pathFront = pathFile + "front/"

	// maxFront is the largest front kept: it is drawn a few hundred pixels wide, for a card.
	maxFront     = 1 << 20
	maxFrontSide = 2000

	// frontAge is how long a browser keeps a front. Its address changes with the file's version and each hour.
	frontAge = 2 * time.Hour
)

var frontTypes = []string{"image/jpeg", "image/png"}

var (
	errNotDrawn = errors.New("this kind of file has no front")
	errOldFront = errors.New("drawn from an earlier version")
)

// drawable reports whether a device can draw a front for a file: a PDF, a video, or a picture too large for a card.
func drawable(mime string, size int64) bool {
	return mime == "application/pdf" || mime == "video/mp4" || strings.HasPrefix(mime, "image/") && size > maxOwnPicture
}

// frontName is what a front's link is signed for, so it opens no other file, version or the file itself.
func frontName(id string, version int) string { return id + "|front" + strconv.Itoa(version) }

func (h *Handler) frontURL(id string, version int, now time.Time) string {
	return strings.Replace(pathFront, "{id}", id, 1) + "?v=" + strconv.Itoa(version) + "&" + h.files.Links.Query(frontName(id, version), now)
}

// setFront keeps the picture a teacher's own device drew of their file (form fields front and version).
func (h *Handler) setFront(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	id := fileID(r)
	if id == "" {
		notFound(w)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxFront+uploadOverhead)
	if err := r.ParseMultipartForm(maxFront); err != nil {
		badRequest(w, `Send a picture of up to 1 MB as the form's "front".`)
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	version, err := strconv.Atoi(r.FormValue("version"))
	if err != nil {
		badRequest(w, "Say which version of the file it was drawn from.")
		return
	}
	data, mime, ok := frontPicture(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	key, err := BlobKey()
	if err == nil {
		err = h.files.Blobs.Put(ctx, key, data)
	}
	if err != nil {
		failed(w, "store front", err)
		return
	}
	was, err := h.saveFront(ctx, v, id, version, key, mime)
	if err != nil {
		_ = h.files.Blobs.Delete(ctx, key)
		refuseFront(w, err)
		return
	}
	if was != "" {
		_ = h.files.Blobs.Delete(ctx, was)
	}
	w.WriteHeader(http.StatusNoContent)
}

// frontPicture is the form's picture and its type, writing the refusal when it isn't one a card can show.
func frontPicture(w http.ResponseWriter, r *http.Request) ([]byte, string, bool) {
	data, _, status := formFile(r, "front", maxFront)
	if status != 0 {
		badRequest(w, `Send a picture of up to 1 MB as the form's "front".`)
		return nil, "", false
	}
	mime := http.DetectContentType(data)
	if !slices.Contains(frontTypes, mime) {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Send a JPEG or PNG picture.")
		return nil, "", false
	}
	size, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || size.Width > maxFrontSide || size.Height > maxFrontSide {
		badRequest(w, "Send a picture that opens, up to 2000 pixels each way.")
		return nil, "", false
	}
	return data, mime, true
}

func refuseFront(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errNotFound):
		notFound(w)
	case errors.Is(err, errNotDrawn), errors.Is(err, errOldFront):
		httpx.WriteError(w, http.StatusConflict, "conflict", "That picture isn't of this file as it is now.")
	default:
		failed(w, "save front", err)
	}
}

// saveFront puts a front in place for the file's present version, answering the key of the one it replaced.
func (h *Handler) saveFront(ctx context.Context, v viewer, id string, version int, key, mime string) (string, error) {
	was := ""
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var now int
		var kind string
		var size int64
		err := tx.QueryRow(ctx, `SELECT f.version, f.content_type, f.size_bytes FROM library_files f JOIN resources_contentitem i ON i.id = f.item_id
			WHERE i.id = $1::uuid AND i.uploaded_by_id = $2 AND i.archived_at IS NULL FOR UPDATE OF f`, id, v.id).Scan(&now, &kind, &size)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return errNotFound
		case err != nil:
			return fmt.Errorf("read the file: %w", err)
		case !drawable(kind, size):
			return errNotDrawn
		case now != version:
			return errOldFront
		}
		if err := tx.QueryRow(ctx, `SELECT storage_key FROM library_file_fronts WHERE item_id = $1::uuid`, id).Scan(&was); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("read the front it had: %w", err)
		}
		_, err = tx.Exec(ctx, `INSERT INTO library_file_fronts (item_id, version, storage_key, content_type) VALUES ($1::uuid, $2, $3, $4)
			ON CONFLICT (item_id) DO UPDATE SET version = EXCLUDED.version, storage_key = EXCLUDED.storage_key, content_type = EXCLUDED.content_type, made_at = now()`,
			id, version, key, mime)
		return err
	})
	return was, err
}

// serveFront sends a file's front to whoever holds a valid link to it, as its file is sent.
func (h *Handler) serveFront(w http.ResponseWriter, r *http.Request) {
	id := fileID(r)
	version, err := strconv.Atoi(r.URL.Query().Get("v"))
	exp, expErr := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	if id == "" || err != nil || expErr != nil || !h.files.Links.Valid(frontName(id, version), exp, r.URL.Query().Get("sig"), time.Now()) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This link has expired or isn't valid.")
		return
	}
	var key, mime string
	err = h.pool.QueryRow(r.Context(), `SELECT storage_key, content_type FROM library_file_fronts WHERE item_id = $1::uuid AND version = $2`, id, version).Scan(&key, &mime)
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w)
		return
	}
	var data []byte
	if err == nil {
		data, err = h.files.Blobs.Get(r.Context(), key)
	}
	if err != nil {
		failed(w, "serve front", err)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "private, max-age="+strconv.Itoa(int(frontAge.Seconds())))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}

// pictures gives each file the picture its card shows, and its own teacher the file to draw one from where it has none.
// Every link is signed: uploaded thumbnails are public, a teacher's own file is not.
func (h *Handler) pictures(files []file, now time.Time) []file {
	out := make([]file, len(files))
	for i, f := range files {
		switch {
		case f.Thumb != nil:
		case f.front:
			link := h.frontURL(f.ID, f.Version, now)
			f.Thumb = &link
		case ownPicture(f):
			link := library.SignedFileURL(h.files.Links, f.ID, now)
			f.Thumb = &link
		case f.mine && drawable(f.Mime, f.SizeBytes):
			link := library.SignedFileURL(h.files.Links, f.ID, now)
			f.FrontFrom = &link
		}
		out[i] = f
	}
	return out
}

func (h *Handler) mountFronts(open, signedIn chi.Router) {
	open.Get(pathFront, h.serveFront)
	signedIn.Put(pathFront, h.setFront)
}
