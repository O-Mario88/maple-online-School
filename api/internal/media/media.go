package media

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	prefix = "/api/v1/media/"
	// maxBytes is the largest image, voice note or document accepted: 5 MB (the database checks it too).
	maxBytes = 5 << 20
	// maxResourceBytes is the largest file a school shares on its prospectus: 25 MB.
	maxResourceBytes = 25 << 20
	// formOverhead allows for a form upload's boundaries and headers around the image.
	formOverhead = 64 << 10
	cacheControl = "private, max-age=3600"
)

// allowed are the image types Maple stores, by their contents (never by the name or the header).
var allowed = map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true}

// voices are the sniffed types a voice note arrives as, and the audio type each is stored as: an iPhone or
// Android recording is AAC in MP4, a browser's is WebM or Ogg.
var voices = map[string]string{"video/mp4": "audio/mp4", "audio/mp4": "audio/mp4", "video/webm": "audio/webm",
	"audio/webm": "audio/webm", "application/ogg": "audio/ogg", "audio/ogg": "audio/ogg", "audio/mpeg": "audio/mpeg"}

// kinds says what each upload kind accepts and how to word a refusal. An upload is an image unless it asks
// to be a voice note, a document (a PDF, or a picture of a page) or a resource a school shares (a PDF or a ZIP).
var kinds = map[string]struct {
	accept func(sniffed string) (string, bool)
	refuse string
	max    int64
}{
	"image":    {func(t string) (string, bool) { return t, allowed[t] }, "Upload a JPEG, PNG or WebP image.", maxBytes},
	"voice":    {func(t string) (string, bool) { v, ok := voices[t]; return v, ok }, "Record a voice note (MP4, WebM, Ogg or MP3 audio).", maxBytes},
	"document": {func(t string) (string, bool) { return t, t == "application/pdf" || allowed[t] }, "Upload a PDF or a JPEG, PNG or WebP image.", maxBytes},
	"resource": {func(t string) (string, bool) { return t, t == "application/pdf" || t == "application/zip" }, "Upload a PDF or a ZIP file.", maxResourceBytes},
}

// File is a stored image.
type File struct {
	ID          string
	Owner       int64
	ContentType string
	Size        int
	Key         string
}

// Store is what the handler needs from the database.
type Store interface {
	Create(ctx context.Context, owner int64, contentType string, size int, sha, key string) (string, error)
	Get(ctx context.Context, id string) (File, error)
	SetProfilePhoto(ctx context.Context, user int64, media string) error
}

var errNotFound = errors.New("not found")

type PostgresStore struct{ q *dbgen.Queries }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{q: dbgen.New(pool)} }

func uuidOf(id string) (pgtype.UUID, error) {
	var u pgtype.UUID
	if err := u.Scan(id); err != nil {
		return pgtype.UUID{}, errNotFound
	}
	return u, nil
}

func idOf(u pgtype.UUID) string {
	b := u.Bytes
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func (s *PostgresStore) Create(ctx context.Context, owner int64, contentType string, size int, sha, key string) (string, error) {
	row, err := s.q.CreateMediaFile(ctx, dbgen.CreateMediaFileParams{
		OwnerID: pgtype.Int8{Int64: owner, Valid: owner != 0}, ContentType: contentType, SizeBytes: int32(size), Sha256: sha, StorageKey: key,
	})
	if err != nil {
		return "", fmt.Errorf("record media: %w", err)
	}
	return idOf(row.ID), nil
}

func (s *PostgresStore) Get(ctx context.Context, id string) (File, error) {
	u, err := uuidOf(id)
	if err != nil {
		return File{}, err
	}
	r, err := s.q.GetMediaFile(ctx, u)
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, errNotFound
	}
	if err != nil {
		return File{}, fmt.Errorf("get media: %w", err)
	}
	return File{ID: idOf(r.ID), Owner: r.OwnerID.Int64, ContentType: r.ContentType, Size: int(r.SizeBytes), Key: r.StorageKey}, nil
}

func (s *PostgresStore) SetProfilePhoto(ctx context.Context, user int64, media string) error {
	u, err := uuidOf(media)
	if err != nil {
		return err
	}
	if err := s.q.SetProfilePhoto(ctx, dbgen.SetProfilePhotoParams{UserID: user, MediaID: u}); err != nil {
		return fmt.Errorf("set profile photo: %w", err)
	}
	return nil
}

// Handler uploads and serves images.
type Handler struct {
	store       Store
	blobs       Blobs
	signer      *Signer
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store Store, blobs Blobs, signer *Signer, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, blobs: blobs, signer: signer, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.With(h.requireUser).Post(prefix, h.upload)
	r.With(h.requireUser).Put(prefix+"profile-photo/", h.setPhoto)
	r.Get(prefix+"{id}/", h.serve)
}

// readUpload takes the upload from a raw body or a phone's form upload (field "file"), at most limit bytes.
func readUpload(w http.ResponseWriter, r *http.Request, limit int64) ([]byte, int) {
	r.Body = http.MaxBytesReader(w, r.Body, limit+formOverhead)
	var src io.Reader = r.Body
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if err := r.ParseMultipartForm(maxBytes); err != nil {
			return nil, http.StatusRequestEntityTooLarge
		}
		f, _, err := r.FormFile("file")
		if err != nil {
			return nil, http.StatusBadRequest
		}
		defer f.Close()
		src = f
	}
	data, err := io.ReadAll(io.LimitReader(src, limit+1))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) || int64(len(data)) > limit {
		return nil, http.StatusRequestEntityTooLarge
	}
	if err != nil || len(data) == 0 {
		return nil, http.StatusBadRequest
	}
	return data, 0
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	as := r.URL.Query().Get("kind")
	if as == "" {
		as = "image"
	}
	rule, known := kinds[as]
	if !known {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "An upload is an image, a voice note, a document or a resource.")
		return
	}
	data, problem := readUpload(w, r, rule.max)
	switch problem {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, problem, "too_large", fmt.Sprintf("Uploads can be up to %d MB.", rule.max>>20))
		return
	case http.StatusBadRequest:
		httpx.WriteError(w, problem, "invalid", "Send one image, as the body or a form's \"file\".")
		return
	}
	kind, ok := rule.accept(http.DetectContentType(data))
	if !ok {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", rule.refuse)
		return
	}
	sum := sha256.Sum256(data)
	key, err := newKey()
	if err == nil {
		err = h.blobs.Put(r.Context(), key, data)
	}
	var id string
	if err == nil {
		id, err = h.store.Create(r.Context(), identity.UserFrom(r.Context()).ID, kind, len(data), hex.EncodeToString(sum[:]), key)
	}
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "url": h.signer.URL(id, time.Now()), "content_type": kind, "size": len(data)})
}

// newKey is where an image's bytes go: two levels of folders, so no folder grows too large.
func newKey() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("media key: %w", err)
	}
	k := hex.EncodeToString(b)
	return k[:2] + "/" + k[2:4] + "/" + k, nil
}

func (h *Handler) serve(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	exp, err := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	if err != nil || !h.signer.valid(id, exp, r.URL.Query().Get("sig"), time.Now()) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This image link has expired or isn't valid.")
		return
	}
	f, err := h.store.Get(r.Context(), id)
	if errors.Is(err, errNotFound) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such image.")
		return
	}
	var data []byte
	if err == nil {
		data, err = h.blobs.Get(r.Context(), f.Key)
	}
	if err != nil {
		serverError(w, err)
		return
	}
	w.Header().Set("Content-Type", f.ContentType)
	w.Header().Set("Cache-Control", cacheControl)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// A player asks for a recording a piece at a time.
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

func (h *Handler) setPhoto(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in struct {
		Media string `json:"media"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Media == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the uploaded image's id as media.")
		return
	}
	f, err := h.store.Get(r.Context(), in.Media)
	if errors.Is(err, errNotFound) || (err == nil && f.Owner != user.ID) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Your photo has to be an image you uploaded.")
		return
	}
	if err == nil && !allowed[f.ContentType] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Your photo has to be a JPEG, PNG or WebP image.")
		return
	}
	if err == nil {
		err = h.store.SetProfilePhoto(r.Context(), user.ID, f.ID)
	}
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"media": f.ID, "url": h.signer.URL(f.ID, time.Now())})
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("media", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
