package library

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// Files Maple holds for library items: a PDF a teacher uploads, served only by a signed link that expires,
// and handed out only with an item the person may see. The link is the only key to the bytes, so it stays
// short-lived and is never cached.

const (
	// maxFileBytes is the largest file kept: 50 MB (the database checks it too).
	maxFileBytes = 50 << 20
	// fileWindow is how long a link lasts: one to two windows from when it is handed out.
	fileWindow   = 10 * time.Minute
	pdfType      = "application/pdf"
	formOverhead = 64 << 10
)

// StoredFile is an item's file as the database records it.
type StoredFile struct {
	ContentType string
	Size        int
	SHA256      string
	Key         string
	Pages       int // 0 where they can't be told
}

// Files is where item files live and how their links are signed.
type Files struct {
	Blobs media.Blobs
	Links *media.Signer
}

// FileSigner signs item-file links with key, kept apart from image links and sessions.
func FileSigner(key []byte) *media.Signer {
	return media.NewSigner(append([]byte("library-file|"), key...), fileWindow)
}

func filePath(id string) string { return itemsPrefix + id + "/file/" }

// fileLink is the signed link to an item's file, or nil when Maple holds none.
func (h *Handler) fileLink(id string, has bool) *string {
	if !has {
		return nil
	}
	u := filePath(id) + "?" + h.files.Links.Query(id, time.Now())
	return &u
}

func (h *Handler) signItem(it Item) Item { it.FileURL = h.fileLink(it.ID, it.hasFile); return it }

func (h *Handler) signItems(items []Item) []Item {
	out := make([]Item, 0, len(items))
	for _, it := range items {
		out = append(out, h.signItem(it))
	}
	return out
}

// readFile takes the file from a raw body or a form's "file" field, at most maxFileBytes.
func readFile(w http.ResponseWriter, r *http.Request) ([]byte, int) {
	r.Body = http.MaxBytesReader(w, r.Body, maxFileBytes+formOverhead)
	var src io.Reader = r.Body
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if err := r.ParseMultipartForm(maxFileBytes); err != nil {
			return nil, http.StatusRequestEntityTooLarge
		}
		f, _, err := r.FormFile("file")
		if err != nil {
			return nil, http.StatusBadRequest
		}
		defer f.Close()
		src = f
	}
	data, err := io.ReadAll(io.LimitReader(src, maxFileBytes+1))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) || len(data) > maxFileBytes {
		return nil, http.StatusRequestEntityTooLarge
	}
	if err != nil || len(data) == 0 {
		return nil, http.StatusBadRequest
	}
	return data, 0
}

// putFile stores the PDF an item opens, replacing any it had. Only the person who added the item uploads it.
func (h *Handler) putFile(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	item, ok := h.visible(w, r, v, chi.URLParam(r, "id"))
	if !ok {
		return
	}
	if item.UploadedBy != v.UserID {
		forbidden(w, "Only the person who added an item can upload its file.")
		return
	}
	data, problem := readFile(w, r)
	switch problem {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, problem, "too_large", "Files can be up to 50 MB.")
		return
	case http.StatusBadRequest:
		badRequest(w, `Send one PDF, as the body or a form's "file".`)
		return
	}
	if http.DetectContentType(data) != pdfType {
		httpx.WriteError(w, http.StatusUnsupportedMediaType, "unsupported", "Upload a PDF.")
		return
	}
	itemID, _ := parseID(item.ID)
	if err := h.saveFile(r.Context(), itemID, v.UserID, data); err != nil {
		serverError(w, "save file", err)
		return
	}
	h.respond(w, r, v, itemID, http.StatusOK)
}

func (h *Handler) saveFile(ctx context.Context, itemID pgtype.UUID, by int64, data []byte) error {
	sum := sha256.Sum256(data)
	key, err := fileKey()
	if err != nil {
		return err
	}
	if err := h.files.Blobs.Put(ctx, key, data); err != nil {
		return fmt.Errorf("store file: %w", err)
	}
	return h.store.SaveFile(ctx, itemID, by, StoredFile{ContentType: pdfType, Size: len(data), SHA256: hex.EncodeToString(sum[:]), Key: key, Pages: pdfPages(data)})
}

// fileKey is where a file's bytes go, apart from images: library/ab/cd/abcd….
func fileKey() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("file key: %w", err)
	}
	k := hex.EncodeToString(b)
	return "library/" + k[:2] + "/" + k[2:4] + "/" + k, nil
}

// serveFile sends an item's file to whoever holds a valid, unexpired link to it.
func (h *Handler) serveFile(w http.ResponseWriter, r *http.Request) {
	id, version := chi.URLParam(r, "id"), r.URL.Query().Get("v")
	signed := id
	if version != "" {
		signed = versionName(id, version)
	}
	exp, err := strconv.ParseInt(r.URL.Query().Get("exp"), 10, 64)
	if err != nil || !h.files.Links.Valid(signed, exp, r.URL.Query().Get("sig"), time.Now()) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This link has expired or isn't valid. Open the item again in Maple.")
		return
	}
	itemID, err := parseID(id)
	var f StoredFile
	if err == nil {
		f, err = h.storedFile(r.Context(), itemID, version)
	}
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	var data []byte
	if err == nil {
		data, err = h.files.Blobs.Get(r.Context(), f.Key)
	}
	if err != nil {
		serverError(w, "serve file", err)
		return
	}
	w.Header().Set("Content-Type", f.ContentType)
	w.Header().Set("Content-Disposition", "inline")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// The signed link is the only key and carries no session, so any page holding it may read the file:
	// Maple's reader draws it from the app's own page on the web and from a web view in the phone apps.
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}

// storedFile is an item's file, or the earlier version of it asked for.
func (h *Handler) storedFile(ctx context.Context, item pgtype.UUID, version string) (StoredFile, error) {
	if version == "" {
		return h.store.File(ctx, item)
	}
	n, err := strconv.ParseInt(version, 10, 32)
	if err != nil {
		return StoredFile{}, ErrNotFound
	}
	return h.store.FileVersion(ctx, item, int32(n))
}

// versionName is what a link to one version of a file is signed for, so it opens no other.
func versionName(id, version string) string { return id + "|v" + version }

// SignedVersionURL is a signed link to an earlier version of an item's file.
func SignedVersionURL(links *media.Signer, id string, version int, now time.Time) string {
	v := strconv.Itoa(version)
	return filePath(id) + "?v=" + v + "&" + links.Query(versionName(id, v), now)
}

// SignedFileURL is a signed link to an item's file, for other pages that hand out library files
// (Teach › Library's Resource Library).
func SignedFileURL(links *media.Signer, id string, now time.Time) string {
	return filePath(id) + "?" + links.Query(id, now)
}
