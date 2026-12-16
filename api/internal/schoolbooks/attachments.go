package schoolbooks

// A journal entry's attachments: the receipt, invoice or bank slip behind it, kept in the media store and opened only
// by the people who keep the school's books.

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"io"
	"net/http"
	"path"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// maxAttachmentBytes is the largest file kept with an entry: 10 MB (the database checks it too).
	maxAttachmentBytes = 10 << 20
	formOverhead       = 64 << 10
	maxAttachmentName  = 200
	attachmentKeyBytes = 16
)

var attachmentTypes = []string{"application/pdf", "image/jpeg", "image/png"}

type attachmentOut struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Size int32  `json:"size"`
}

// attachmentName is the file's own name without any folders, at most 200 characters, or "attachment".
func attachmentName(name string) string {
	name = path.Base(strings.ReplaceAll(strings.TrimSpace(name), `\`, "/"))
	name = strings.Map(func(r rune) rune {
		if r < ' ' || r == '"' {
			return -1
		}
		return r
	}, name)
	if name == "." || name == "/" || name == "" {
		return "attachment"
	}
	for utf8.RuneCountInString(name) > maxAttachmentName {
		_, size := utf8.DecodeLastRuneInString(name)
		name = name[:len(name)-size]
	}
	return name
}

func attachmentKey(school int64) (string, error) {
	b := make([]byte, attachmentKeyBytes)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("attachment key: %w", err)
	}
	return "school-books/" + strconv.FormatInt(school, 10) + "/" + hex.EncodeToString(b), nil
}

// readAttachment takes the form's "file", at most maxAttachmentBytes; the status says why it couldn't.
func readAttachment(w http.ResponseWriter, r *http.Request) ([]byte, string, int) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAttachmentBytes+formOverhead)
	if err := r.ParseMultipartForm(maxAttachmentBytes); err != nil {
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
	data, err := io.ReadAll(io.LimitReader(f, maxAttachmentBytes+1))
	if len(data) > maxAttachmentBytes {
		return nil, "", http.StatusRequestEntityTooLarge
	}
	if err != nil || len(data) == 0 {
		return nil, "", http.StatusBadRequest
	}
	return data, attachmentName(header.Filename), 0
}

// schoolEntry is the entry named in the path, if it is the school's.
func (h *Handler) schoolEntry(w http.ResponseWriter, r *http.Request, school int64) (int64, bool) {
	id, ok := pathID(r)
	if ok {
		found, err := h.q.SchoolEntryExists(r.Context(), dbgen.SchoolEntryExistsParams{ID: id, SchoolID: school})
		if err != nil {
			serverError(w, "entry", err)
			return 0, false
		}
		ok = found
	}
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
	}
	return id, ok
}

// attach keeps a PDF or picture with an entry.
func (h *Handler) attach(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	entry, ok := h.schoolEntry(w, r, school)
	if !ok {
		return
	}
	data, name, status := readAttachment(w, r)
	switch status {
	case http.StatusRequestEntityTooLarge:
		httpx.WriteError(w, status, "too_large", "An attachment is at most 10 MB.")
		return
	case http.StatusBadRequest:
		badRequest(w, "Send the file as the form's \"file\".")
		return
	}
	kind := http.DetectContentType(data)
	if !slices.Contains(attachmentTypes, kind) {
		badRequest(w, "An attachment is a PDF, a JPEG or a PNG.")
		return
	}
	key, err := attachmentKey(school)
	if err != nil {
		serverError(w, "attachment key", err)
		return
	}
	if err := h.blobs.Put(r.Context(), key, data); err != nil {
		serverError(w, "store attachment", err)
		return
	}
	id, err := h.q.AddEntryFile(r.Context(), dbgen.AddEntryFileParams{
		SchoolID: school, EntryID: entry, Name: name, ContentType: kind, SizeBytes: int32(len(data)), BlobKey: key, CreatedBy: actor(r),
	})
	if err != nil {
		_ = h.blobs.Delete(r.Context(), key)
		serverError(w, "attachment", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, attachmentOut{ID: id, Name: name, Size: int32(len(data))})
}

// attachment answers the file kept with an entry, as it was attached.
func (h *Handler) attachment(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	entry, ok := h.schoolEntry(w, r, school)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "file"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	f, err := h.q.EntryFile(r.Context(), dbgen.EntryFileParams{ID: id, EntryID: entry, SchoolID: school})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "attachment", err)
		return
	}
	data, err := h.blobs.Get(r.Context(), f.BlobKey)
	if err != nil {
		serverError(w, "read attachment", err)
		return
	}
	w.Header().Set("Content-Type", f.ContentType)
	w.Header().Set("Content-Disposition", `attachment; filename="`+f.Name+`"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
}

// entryAttachments gives each of the school's entries its files, in the order they were attached.
func (h *Handler) entryAttachments(ctx context.Context, school int64) (map[int64][]attachmentOut, error) {
	files, err := h.q.SchoolEntryFiles(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("attachments: %w", err)
	}
	out := map[int64][]attachmentOut{}
	for _, f := range files {
		out[f.EntryID] = append(out[f.EntryID], attachmentOut{ID: f.ID, Name: f.Name, Size: f.SizeBytes})
	}
	return out, nil
}
