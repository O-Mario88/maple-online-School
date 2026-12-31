package teacherlibrary

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/workattach"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// A corrected file is a new version of the same one. The old version is kept, for work that still opens it and for
// learners who handed in from it.

// maxWhatChanged bounds what a teacher writes about a new version.
const maxWhatChanged = 500

var (
	errSameFile  = errors.New("the new version is the file already kept")
	errReviewed  = errors.New("the file was reviewed for the whole school")
	errOtherKind = errors.New("a file learners open in the library keeps its kind")
)

type version struct {
	Version     int       `json:"version"`
	FileName    string    `json:"file_name"`
	SizeBytes   int64     `json:"size_bytes"`
	At          time.Time `json:"at"`
	WhatChanged string    `json:"what_changed"`
	// Assignments is how many assignments open this version.
	Assignments int  `json:"assignments"`
	Newest      bool `json:"newest"`
}

// usedIn is the work that would lose a file: assignments with it attached, activities that read or watch it, and
// classes it was given to as reading.
type usedIn struct {
	Assignments int `json:"assignments"`
	Activities  int `json:"activities"`
	Classes     int `json:"classes"`
}

// versions are a file's versions, newest first, and where the file is used.
func (h *Handler) versions(ctx context.Context, id string, owner int64) ([]version, usedIn, error) {
	var used usedIn
	rows, err := h.pool.Query(ctx, `SELECT version, file_name, size_bytes::bigint, created_at, what_changed, 0, true FROM library_files WHERE item_id = $1::uuid
		UNION ALL SELECT version, file_name, size_bytes::bigint, created_at, what_changed, 0, false FROM library_file_versions WHERE item_id = $1::uuid
		ORDER BY 1 DESC`, id)
	if err != nil {
		return nil, used, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[version])
	if err != nil {
		return nil, used, err
	}
	uses, err := workattach.Uses(ctx, h.pool, id, owner)
	if err != nil {
		return nil, used, err
	}
	opened := map[int]int{}
	for _, u := range uses {
		opened[u.Version]++
	}
	for i := range out {
		out[i].Assignments, out[i].At = opened[out[i].Version], out[i].At.In(kampala)
	}
	used.Assignments = len(uses)
	err = h.pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM learning_activities a WHERE a.status = 'published' AND (
			EXISTS (SELECT 1 FROM activity_readings r WHERE r.activity_id = a.id AND r.item_id = $1::uuid)
			OR EXISTS (SELECT 1 FROM activity_videos v WHERE v.activity_id = a.id AND v.item_id = $1::uuid))),
		(SELECT count(DISTINCT r.target_class_id) FROM resources_contentassignment r WHERE r.content_item_id = $1::uuid AND r.is_active)`, id).
		Scan(&used.Activities, &used.Classes)
	return out, used, err
}

// addVersion replaces a teacher's own file with a corrected one (form fields file, what_changed and open_in_work).
func (h *Handler) addVersion(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	id := fileID(r)
	if id == "" {
		notFound(w)
		return
	}
	if !readUpload(w, r) {
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	changed := strings.TrimSpace(r.FormValue("what_changed"))
	if changed == "" || utf8.RuneCountInString(changed) > maxWhatChanged {
		badRequest(w, fmt.Sprintf("Say what changed, in up to %d characters.", maxWhatChanged))
		return
	}
	data, name, mime, ok := uploadedFile(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	key, err := BlobKey()
	if err == nil {
		err = h.files.Blobs.Put(ctx, key, data)
	}
	if err != nil {
		failed(w, "store new version", err)
		return
	}
	f := storedFile{name: clip(filepath.Base(name), maxFileName), mime: mime, data: data, key: key}
	if err := h.saveVersion(ctx, v, id, f, changed, r.FormValue("open_in_work") == "true"); err != nil {
		_ = h.files.Blobs.Delete(ctx, key)
		refuseVersion(w, err)
		return
	}
	list, used, err := h.versions(ctx, id, v.id)
	if err != nil {
		failed(w, "load versions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"versions": list, "used_in": used})
}

func refuseVersion(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errNotFound):
		notFound(w)
	case errors.Is(err, errSameFile):
		httpx.WriteError(w, http.StatusConflict, "same_file", "This is the file you already have. Choose the corrected one.")
	case errors.Is(err, errReviewed):
		httpx.WriteError(w, http.StatusConflict, "reviewed", "This file was reviewed for the whole library, so it can't change here. Upload the corrected file as a new one and send it for review.")
	case errors.Is(err, errOtherKind):
		httpx.WriteError(w, http.StatusConflict, "other_kind", "Learners open this file in the library, so its new version must be the same kind of file.")
	default:
		failed(w, "save new version", err)
	}
}

// saveVersion keeps the file there was, puts the new one in its place and settles which version each assignment opens.
func (h *Handler) saveVersion(ctx context.Context, v viewer, id string, f storedFile, changed string, open bool) error {
	hash := sha256.Sum256(f.data)
	sum := hex.EncodeToString(hash[:])
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var was int
		var title, had, mime, scope, moderation string
		err := tx.QueryRow(ctx, `SELECT f.version, i.title, f.sha256, f.content_type, i.visibility_scope, i.moderation_status
			FROM library_files f JOIN resources_contentitem i ON i.id = f.item_id
			WHERE i.id = $1::uuid AND i.uploaded_by_id = $2 AND i.archived_at IS NULL AND `+notSchoolItem+` FOR UPDATE OF f`, id, v.id).
			Scan(&was, &title, &had, &mime, &scope, &moderation)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return errNotFound
		case err != nil:
			return fmt.Errorf("read the file: %w", err)
		case had == sum:
			return errSameFile
		case moderation == "approved" && (scope == "institution" || scope == "global"):
			return errReviewed
		case scope != "private" && mime != f.mime:
			return errOtherKind
		}
		uses, err := workattach.Uses(ctx, tx, id, v.id)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO library_file_versions (item_id, version, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name, page_count, what_changed, created_at)
			SELECT item_id, version, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name, page_count, what_changed, created_at FROM library_files WHERE item_id = $1::uuid`, id); err != nil {
			return fmt.Errorf("keep the old version: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE library_files SET version = version + 1, content_type = $2, size_bytes = $3, sha256 = $4, storage_key = $5,
			uploaded_by = $6, file_name = $7, page_count = NULL, what_changed = $8, created_at = now() WHERE item_id = $1::uuid`,
			id, f.mime, len(f.data), sum, f.key, v.id, f.name, changed); err != nil {
			return fmt.Errorf("save the new version: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE resources_contentitem SET mime_type = $2, updated_at = now() WHERE id = $1::uuid`, id, f.mime); err != nil {
			return fmt.Errorf("save the new version: %w", err)
		}
		// An approval covered the item as it was reviewed.
		if _, err := tx.Exec(ctx, `UPDATE library_item_placements SET approved_review_id = NULL WHERE item_id = $1::uuid`, id); err != nil {
			return fmt.Errorf("clear the approval: %w", err)
		}
		if err := workattach.NewVersion(ctx, tx, id, was, was+1, uses, open); err != nil {
			return err
		}
		if !open {
			return nil
		}
		return tellUses(ctx, tx, uses, worknotes.FileCorrected, title)
	})
}

// tellUses tells the learners who still have published work to do that a file in it changed.
func tellUses(ctx context.Context, tx pgx.Tx, uses []workattach.Use, what worknotes.FileChange, title string) error {
	for _, u := range uses {
		if !u.Published {
			continue
		}
		if err := worknotes.FileChanged(ctx, tx, u.Work, what, title); err != nil {
			return err
		}
	}
	return nil
}

// openVersion hands out a signed link to one version of a file the teacher can see.
func (h *Handler) openVersion(w http.ResponseWriter, r *http.Request) {
	v, ok := h.teacher(w, r)
	if !ok {
		return
	}
	ctx, id := r.Context(), fileID(r)
	if !h.seen(ctx, w, v, id) {
		return
	}
	n, err := strconv.Atoi(chi.URLParam(r, "version"))
	if err != nil {
		notFound(w)
		return
	}
	var newest, kept bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM library_files WHERE item_id = $1::uuid AND version = $2),
		EXISTS (SELECT 1 FROM library_file_versions WHERE item_id = $1::uuid AND version = $2)`, id, n).Scan(&newest, &kept); err != nil {
		failed(w, "find version", err)
		return
	}
	switch {
	case newest:
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"url": library.SignedFileURL(h.files.Links, id, time.Now())})
	case kept:
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"url": library.SignedVersionURL(h.files.Links, id, n, time.Now())})
	default:
		notFound(w)
	}
}
