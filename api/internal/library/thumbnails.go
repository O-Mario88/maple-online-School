package library

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	thumbPrefix       = "thumb/"
	maxThumbBytes     = 5 << 20
	thumbFormOverhead = 64 << 10
)

var allowedThumbTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
}

// thumbnailOrientation returns the required orientation ("portrait" or "landscape") for a content type.
// Books and notes require portrait covers; videos require landscape thumbnails.
func thumbnailOrientation(contentType string) string {
	if contentType == "video" {
		return "landscape"
	}
	return "portrait"
}

// validateThumbnailOrientation checks decoded image dimensions against the content type's required orientation.
func validateThumbnailOrientation(contentType string, width, height int) string {
	if width <= 0 || height <= 0 {
		return "Could not read thumbnail image dimensions."
	}
	want := thumbnailOrientation(contentType)
	if want == "landscape" && width <= height {
		return "Videos require a landscape thumbnail (wider than tall, e.g. 16:9)."
	}
	if want == "portrait" && height <= width {
		return "Books, notes and study documents require a portrait thumbnail (taller than wide, e.g. 3:4)."
	}
	return ""
}

// imageDimensions decodes width and height for PNG, JPEG and WebP images.
func imageDimensions(data []byte, mime string) (int, int, error) {
	if mime == "image/webp" {
		return webpDimensions(data)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return 0, 0, err
	}
	return cfg.Width, cfg.Height, nil
}

// webpDimensions parses VP8, VP8L or VP8X headers from WebP container bytes without external dependencies.
func webpDimensions(data []byte) (int, int, error) {
	if len(data) < 30 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0, errors.New("invalid webp")
	}
	chunk := string(data[12:16])
	switch chunk {
	case "VP8X":
		w := 1 + int(data[24]) | (int(data[25]) << 8) | (int(data[26]) << 16)
		h := 1 + int(data[27]) | (int(data[28]) << 8) | (int(data[29]) << 16)
		return w, h, nil
	case "VP8L":
		if data[20] != 0x2f {
			return 0, 0, errors.New("invalid vp8l")
		}
		bits := binary.LittleEndian.Uint32(data[21:25])
		w := int(bits&0x3fff) + 1
		h := int((bits>>14)&0x3fff) + 1
		return w, h, nil
	case "VP8 ":
		if len(data) < 30 {
			return 0, 0, errors.New("short vp8")
		}
		w := int(binary.LittleEndian.Uint16(data[26:28]) & 0x3fff)
		h := int(binary.LittleEndian.Uint16(data[28:30]) & 0x3fff)
		return w, h, nil
	default:
		return 0, 0, errors.New("unsupported webp chunk")
	}
}

func readThumbnail(w http.ResponseWriter, r *http.Request) ([]byte, int) {
	r.Body = http.MaxBytesReader(w, r.Body, maxThumbBytes+thumbFormOverhead)
	var src io.Reader = r.Body
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if err := r.ParseMultipartForm(maxThumbBytes); err != nil {
			return nil, http.StatusRequestEntityTooLarge
		}
		f, _, err := r.FormFile("file")
		if err != nil {
			return nil, http.StatusBadRequest
		}
		defer f.Close()
		src = f
	}
	data, err := io.ReadAll(io.LimitReader(src, maxThumbBytes+1))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) || len(data) > maxThumbBytes {
		return nil, http.StatusRequestEntityTooLarge
	}
	if err != nil || len(data) == 0 {
		return nil, http.StatusBadRequest
	}
	return data, 0
}

func thumbKey(ext string) (string, error) {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("thumbnail key: %w", err)
	}
	return thumbPrefix + hex.EncodeToString(b) + ext, nil
}

func thumbMime(key string) string {
	switch strings.ToLower(filepath.Ext(key)) {
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	default:
		return "image/jpeg"
	}
}

// putThumbnail stores an uploaded cover/thumbnail for an item, enforcing portrait for books/notes and landscape for videos.
func (h *Handler) putThumbnail(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	if item.UploadedBy != v.UserID && !v.isAdmin() {
		forbidden(w, "Only the person who added an item can upload its thumbnail.")
		return
	}
	data, problem := readThumbnail(w, r)
	switch problem {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, problem, "too_large", "Thumbnails can be up to 5 MB.")
		return
	case http.StatusBadRequest:
		badRequest(w, `Send one image (PNG, JPEG or WebP), as the body or a form's "file".`)
		return
	}
	mime := http.DetectContentType(data)
	ext, allowed := allowedThumbTypes[mime]
	if !allowed {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Upload a PNG, JPEG or WebP thumbnail.")
		return
	}
	width, height, err := imageDimensions(data, mime)
	if err != nil {
		badRequest(w, "Could not read that image. Upload a valid PNG, JPEG or WebP thumbnail.")
		return
	}
	if msg := validateThumbnailOrientation(item.ContentType, width, height); msg != "" {
		badRequest(w, msg)
		return
	}
	key, err := thumbKey(ext)
	if err != nil {
		serverError(w, "thumbnail key", err)
		return
	}
	if err := h.files.Blobs.Put(r.Context(), key, data); err != nil {
		serverError(w, "store thumbnail", err)
		return
	}
	itemID, _ := parseID(item.ID)
	if err := h.store.SaveThumbnail(r.Context(), itemID, key); err != nil {
		serverError(w, "save thumbnail", err)
		return
	}
	h.respond(w, r, v, itemID, http.StatusOK)
}

// serveThumbnail serves an item's uploaded thumbnail image.
func (h *Handler) serveThumbnail(w http.ResponseWriter, r *http.Request) {
	itemID, err := parseID(chi.URLParam(r, "id"))
	if err != nil {
		notFound(w)
		return
	}
	key, err := h.store.ThumbnailKey(r.Context(), itemID)
	if errors.Is(err, ErrNotFound) || !strings.HasPrefix(key, thumbPrefix) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "load thumbnail", err)
		return
	}
	data, err := h.files.Blobs.Get(r.Context(), key)
	if err != nil {
		notFound(w)
		return
	}
	w.Header().Set("Content-Type", thumbMime(key))
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}

func (s *PostgresStore) SaveThumbnail(ctx context.Context, item pgtype.UUID, key string) error {
	if _, err := s.pool.Exec(ctx, `UPDATE resources_contentitem SET thumbnail = $2, updated_at = now() WHERE id = $1`, item, key); err != nil {
		return fmt.Errorf("save thumbnail: %w", err)
	}
	return nil
}

func (s *PostgresStore) ThumbnailKey(ctx context.Context, item pgtype.UUID) (string, error) {
	var key string
	err := s.pool.QueryRow(ctx, `SELECT COALESCE(thumbnail, '') FROM resources_contentitem WHERE id = $1`, item).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("get thumbnail: %w", err)
	}
	return key, nil
}

// CheckThumbnail judges an uploaded thumbnail for an item of contentType as the library does: a PNG, JPEG
// or WebP up to 5 MB, portrait for books and notes and landscape for videos. It returns the file
// extension to keep it under, or the status and message to refuse it with.
func CheckThumbnail(contentType string, data []byte) (ext string, status int, msg string) {
	if len(data) > maxThumbBytes {
		return "", http.StatusRequestEntityTooLarge, "Thumbnails can be up to 5 MB."
	}
	mime := http.DetectContentType(data)
	ext, allowed := allowedThumbTypes[mime]
	if !allowed {
		return "", http.StatusUnsupportedMediaType, "Upload a PNG, JPEG or WebP thumbnail."
	}
	width, height, err := imageDimensions(data, mime)
	if err != nil {
		return "", http.StatusBadRequest, "Could not read that image. Upload a valid PNG, JPEG or WebP thumbnail."
	}
	if msg := validateThumbnailOrientation(contentType, width, height); msg != "" {
		return "", http.StatusBadRequest, msg
	}
	return ext, 0, ""
}
