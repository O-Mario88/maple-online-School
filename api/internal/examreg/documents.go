package examreg

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxDocBytes = 10 << 20
	maxFileName = 200
)

// docTypes are the files a centre accepts: PDFs and photographs.
var docTypes = []string{"application/pdf", "image/jpeg", "image/png"}

func newBlobKey(folder string, owner int64) (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("key: %w", err)
	}
	return fmt.Sprintf("%s/%d/%s", folder, owner, hex.EncodeToString(b)), nil
}

// sentFile is a document sent as a form: which one it is, and the file.
type sentFile struct {
	key, name, mime string
	data            []byte
}

// readDocument reads a form's file and which of a list of documents it is.
func readDocument(w http.ResponseWriter, r *http.Request) (sentFile, error) {
	f, err := readFile(w, r)
	if err == nil && f.key == "" {
		err = bad("Choose which document this is and attach the file.")
	}
	return f, err
}

// readFile reads the one file of a form: a PDF or a picture of at most 10 MB.
func readFile(w http.ResponseWriter, r *http.Request) (sentFile, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxDocBytes+1<<20)
	if err := r.ParseMultipartForm(maxDocBytes); err != nil {
		return sentFile{}, bad("Send one file of at most 10 MB.")
	}
	key := strings.TrimSpace(r.FormValue("doc_key"))
	file, header, err := r.FormFile("file")
	if err != nil {
		return sentFile{}, bad("Attach the file.")
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxDocBytes+1))
	if err != nil || len(data) == 0 || len(data) > maxDocBytes {
		return sentFile{}, bad("Send one file of at most 10 MB.")
	}
	mime := http.DetectContentType(data)
	if !slices.Contains(docTypes, mime) {
		return sentFile{}, bad("Send a PDF, JPEG or PNG.")
	}
	name := header.Filename
	if len(name) > maxFileName {
		name = name[:maxFileName]
	}
	return sentFile{key: key, name: name, mime: mime, data: data}, nil
}

// upload keeps a document the learner sends for their application; a new file for the same document replaces
// the earlier one, which stays on record.
func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	f, err := readDocument(w, r)
	if err != nil {
		fail(w, r, err)
		return
	}
	ctx := r.Context()
	var id int64
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		status, _, err := lockOwn(ctx, tx, app, me)
		if err != nil {
			return err
		}
		if !slices.Contains(editable, status) {
			return conflict("Documents can't be changed at this stage.")
		}
		var known bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_registration_applications a
			JOIN national_exam_requirements q ON q.id = a.requirement_id, jsonb_array_elements(q.documents) d
			WHERE a.id = $1 AND d->>'key' = $2)`, app, f.key).Scan(&known); err != nil {
			return fmt.Errorf("document kind: %w", err)
		}
		if !known {
			return bad("This sitting doesn't ask for that document.")
		}
		id, err = h.keepDocument(ctx, tx, app, me, f.key, f)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "key": f.key, "file_name": f.name, "status": "pending"})
}

// keepDocument stores a file as one of the application's documents; the one it replaces stays on record.
func (h *Handler) keepDocument(ctx context.Context, tx pgx.Tx, app, by int64, key string, f sentFile) (int64, error) {
	blob, err := newBlobKey("exam-documents", app)
	if err != nil {
		return 0, err
	}
	if err := h.blobs.Put(ctx, blob, f.data); err != nil {
		return 0, fmt.Errorf("store: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE exam_application_documents SET status = 'replaced' WHERE application_id = $1 AND doc_key = $2 AND status <> 'replaced'`, app, key); err != nil {
		return 0, fmt.Errorf("replace: %w", err)
	}
	var id int64
	if err := tx.QueryRow(ctx, `INSERT INTO exam_application_documents (application_id, doc_key, file_name, mime_type, size_bytes, blob_key, uploaded_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, app, key, f.name, f.mime, len(f.data), blob, by).Scan(&id); err != nil {
		return 0, fmt.Errorf("document: %w", err)
	}
	return id, nil
}

// serveDoc writes a document's file when where (with the document id as $1) finds it, and says whether it did.
func (h *Handler) serveDoc(w http.ResponseWriter, r *http.Request, where string, args ...any) bool {
	return h.serveFile(w, r, `SELECT d.blob_key, d.mime_type, d.file_name FROM exam_application_documents d
		JOIN exam_registration_applications a ON a.id = d.application_id WHERE d.id = $1 AND `+where,
		append([]any{pathID(r, "doc")}, args...)...)
}

// serveFile writes the file whose key, type and name query finds, and says whether it did.
func (h *Handler) serveFile(w http.ResponseWriter, r *http.Request, query string, args ...any) bool {
	var blob, mime, name string
	err := h.pool.QueryRow(r.Context(), query, args...).Scan(&blob, &mime, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, r, errNotFound)
		return false
	}
	if err != nil {
		fail(w, r, err)
		return false
	}
	data, err := h.blobs.Get(r.Context(), blob)
	if err != nil {
		fail(w, r, err)
		return false
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", "attachment; filename="+strconv.Quote(name))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
	return true
}

func (h *Handler) learnerFile(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if ok {
		h.serveDoc(w, r, "a.id = $2 AND a.learner_id = $3", app, me)
	}
}

// schoolFile gives the centre a document sent to it, and records the first time the centre opens it: accepting a
// candidate needs one opened (audit D-33).
func (h *Handler) schoolFile(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	if !ok || !h.serveDoc(w, r, "a.id = $2 AND a.school_id = $3 AND a.status <> 'draft'", pathID(r, "app"), school) {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `UPDATE exam_application_documents SET opened_at = now(), opened_by = $2
		WHERE id = $1 AND opened_at IS NULL`, pathID(r, "doc"), u.ID); err != nil {
		slog.ErrorContext(r.Context(), "record an opened exam document", "err", err)
	}
}

// reviewDoc accepts or rejects one document; a rejection tells the learner why, unless the file is the school's own
// evidence. Nothing is reviewed again once registration is confirmed.
func (h *Handler) reviewDoc(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	if in.Status != "accepted" && in.Status != "rejected" {
		fail(w, r, bad("Accept or reject the document."))
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var learnerID int64
		var label string
		err := tx.QueryRow(ctx, `UPDATE exam_application_documents d SET status = $4, review_note = $5, reviewed_by = $6
			FROM exam_registration_applications a WHERE d.id = $1 AND a.id = d.application_id AND a.id = $2 AND a.school_id = $3
			  AND d.status <> 'replaced' AND a.status NOT IN ('draft', 'official_confirmed')
			RETURNING a.learner_id, d.doc_key`, pathID(r, "doc"), pathID(r, "app"), school, in.Status, strings.TrimSpace(in.Note), u.ID).Scan(&learnerID, &label)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil || in.Status == "accepted" || label == evidenceKey {
			return err
		}
		return tellLearner(ctx, tx, learnerID, pathID(r, "app"), "A document needs replacing", "The school couldn't accept your "+label+". "+in.Note, false)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": in.Status})
}

// tellLearner notifies the learner, and with family their approved parents too.
func tellLearner(ctx context.Context, tx pgx.Tx, learnerID, app int64, title, body string, family bool) error {
	q := dbgen.New(tx)
	n := inbox.Note{Kind: noteKind, Title: title, Body: body, Link: fmt.Sprintf("%s?application=%d", learnerAppsLink, app)}
	if family {
		return inbox.NotifyFamily(ctx, q, learnerID, n)
	}
	return inbox.Notify(ctx, q, learnerID, n)
}

// book reserves a time for the learner to bring their original documents. A full slot can't be booked, and a
// new booking replaces the learner's earlier one.
func (h *Handler) book(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	var in struct {
		Slot int64 `json:"slot"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		status, school, err := lockOwn(ctx, tx, app, me)
		if err != nil {
			return err
		}
		if !slices.Contains(bookable, status) {
			return conflict("You can book a visit once the school accepts your application.")
		}
		var places, taken int
		var starts time.Time
		err = tx.QueryRow(ctx, `SELECT places, starts_at FROM exam_appointment_slots WHERE id = $1 AND school_id = $2 FOR UPDATE`, in.Slot, school).Scan(&places, &starts)
		if errors.Is(err, pgx.ErrNoRows) {
			return bad("Choose one of the school's times.")
		}
		if err != nil {
			return fmt.Errorf("slot: %w", err)
		}
		if !starts.After(time.Now()) {
			return conflict("That time has passed.")
		}
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM exam_registration_applications WHERE slot_id = $1 AND status = $2 AND id <> $3`,
			in.Slot, stScheduled, app).Scan(&taken); err != nil {
			return fmt.Errorf("slot places: %w", err)
		}
		if taken >= places {
			return conflict("That time is full. Choose another.")
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET status = $2, slot_id = $3, updated_at = now() WHERE id = $1`, app, stScheduled, in.Slot); err != nil {
			return fmt.Errorf("book: %w", err)
		}
		if err := leaveDoor(ctx, tx, app); err != nil {
			return err
		}
		if err := event(ctx, tx, app, status, stScheduled, me, "Appointment "+starts.Format(time.RFC3339)); err != nil {
			return err
		}
		return tellSchool(ctx, tx, school, "A candidate booked a time to bring their original documents.", app)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeApp(w, r, http.StatusOK, "a.id = $1", app)
}
