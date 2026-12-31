package assignmentwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
)

const (
	maxUpload    = 15 << 20
	formOverhead = 64 << 10
	// maxVivaSeconds is the longest recording kept, whatever the assignment asks for.
	maxVivaSeconds = 600
	// vivaSeconds is how long a viva a teacher asks for can be: the 60 seconds their form and lists say.
	vivaSeconds = 60
)

// most is how many of each kind one piece of work holds.
var most = map[string]int{kindFile: 10, kindScan: 6, kindVoice: 1}

func invalid(detail string) error {
	return refusal{status: http.StatusBadRequest, code: "invalid", detail: detail}
}

func unsupported(detail string) error {
	return refusal{status: http.StatusUnsupportedMediaType, code: "unsupported", detail: detail}
}

// received is an upload as it will be stored.
type received struct {
	kind, name, contentType string
	seconds                 int
	data                    []byte
}

func receive(w http.ResponseWriter, r *http.Request) (received, error) {
	var in received
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+formOverhead)
	if err := r.ParseMultipartForm(maxUpload); err != nil {
		var big *http.MaxBytesError
		if errors.As(err, &big) {
			return in, refusal{status: http.StatusRequestEntityTooLarge, code: "too_large", detail: "Files can be up to 15 MB."}
		}
		return in, invalid("Send the file as a form.")
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	in.kind = r.FormValue("kind")
	if most[in.kind] == 0 {
		return in, invalid("An upload is a file, a scan or a voice recording.")
	}
	f, head, err := r.FormFile("file")
	if err != nil {
		return in, invalid("Choose a file to upload.")
	}
	defer f.Close()
	if in.data, err = io.ReadAll(io.LimitReader(f, maxUpload+1)); err != nil {
		return in, fmt.Errorf("read the upload: %w", err)
	}
	if len(in.data) == 0 {
		return in, invalid("That file is empty.")
	}
	if len(in.data) > maxUpload {
		return in, refusal{status: http.StatusRequestEntityTooLarge, code: "too_large", detail: "Files can be up to 15 MB."}
	}
	in.name = workfiles.SafeName(head.Filename)
	in.seconds, _ = strconv.Atoi(r.FormValue("duration_secs"))
	return in.prepared()
}

// prepared checks the file is what its kind says and puts it in the form it is kept in.
func (in received) prepared() (received, error) {
	in.contentType = workfiles.TypeOf(in.data, in.name)
	switch in.kind {
	case kindScan:
		page, err := workfiles.ScanPage(in.data)
		if errors.Is(err, workfiles.ErrNotAPicture) {
			return in, unsupported("A scanned page has to be a JPEG or PNG photo. Upload a PDF as a file.")
		}
		if err != nil {
			return in, err
		}
		in.data, in.contentType = page, "image/jpeg"
	case kindVoice:
		if !strings.HasPrefix(in.contentType, "audio/") {
			return in, unsupported("That isn't a recording Maple can keep. Please record it again.")
		}
		if in.seconds <= 0 {
			return in, invalid("That recording is empty. Please record it again.")
		}
		in.seconds = min(in.seconds, maxVivaSeconds)
	default:
		if in.contentType == "" {
			return in, unsupported("Upload a PDF, Word, Excel or PowerPoint document, a photo, a recording or a text file.")
		}
	}
	if in.kind != kindVoice {
		in.seconds = 0
	}
	return in, nil
}

func (h *Handler) upload(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	in, err := receive(w, r)
	if err != nil {
		fail(w, "read an upload", err)
		return
	}
	ctx := r.Context()
	var out Upload
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		b, err := h.editable(ctx, tx, user.ID, chi.URLParam(r, "ref"))
		if err != nil {
			return err
		}
		if out, err = store(ctx, tx, b, in); err != nil {
			return err
		}
		return h.afterUploads(ctx, tx, b)
	})
	if err != nil {
		fail(w, "keep an upload", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// editable is the learner's copy, locked, when they may still change it.
func (h *Handler) editable(ctx context.Context, tx pgx.Tx, learnerID int64, ref string) (brief, error) {
	id, err := Find(ctx, tx, learnerID, ref)
	if err != nil {
		return brief{}, err
	}
	b, err := load(ctx, tx, id, true)
	if err != nil {
		return b, err
	}
	return b, b.refuses()
}

func store(ctx context.Context, tx pgx.Tx, b brief, in received) (Upload, error) {
	out := Upload{Kind: in.kind, Filename: in.name, ContentType: in.contentType, SizeBytes: int64(len(in.data)), DurationSecs: in.seconds}
	if in.kind == kindVoice {
		// A new recording takes the last one's place.
		if err := remove(ctx, tx, b, `kind = 'voice'`); err != nil {
			return out, err
		}
	}
	// A file sent again because its answer was lost on the way is the one already kept.
	path := func() string { return fmt.Sprintf("%s%s/uploads/%d/", pathAssignments, b.ref, out.ID) }
	err := tx.QueryRow(ctx, `SELECT id, created_at FROM learner_assignment_uploads
		WHERE brief_id = $1 AND learner_user_id = $2 AND kind = $3 AND filename = $4 AND removed_at IS NULL AND bytes = $5 ORDER BY id LIMIT 1`,
		b.id, b.learner, out.Kind, out.Filename, in.data).Scan(&out.ID, &out.CreatedAt)
	if err == nil {
		out.Path = path()
		return out, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return out, fmt.Errorf("look for the same upload: %w", err)
	}
	var have int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM learner_assignment_uploads WHERE brief_id = $1 AND kind = $2 AND removed_at IS NULL`, b.id, in.kind).Scan(&have); err != nil {
		return out, fmt.Errorf("count the uploads: %w", err)
	}
	if have >= most[in.kind] {
		return out, refusal{status: http.StatusConflict, code: "too_many", detail: tooMany(in.kind)}
	}
	if err := tx.QueryRow(ctx, `INSERT INTO learner_assignment_uploads (brief_id, learner_user_id, kind, filename, content_type, size_bytes, duration_secs, bytes)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, created_at`,
		b.id, b.learner, out.Kind, out.Filename, out.ContentType, out.SizeBytes, out.DurationSecs, in.data).Scan(&out.ID, &out.CreatedAt); err != nil {
		return out, fmt.Errorf("keep the upload: %w", err)
	}
	out.Path = path()
	return out, nil
}

// tooMany says how many of a kind the work holds, once it has them all.
func tooMany(kind string) string {
	if kind == kindScan {
		return fmt.Sprintf("You can add up to %d pages. Remove one first, or upload them all as one PDF.", most[kind])
	}
	return fmt.Sprintf("You can add up to %d of these. Remove one first.", most[kind])
}

// remove takes uploads out of the work. One that was handed in is kept with that hand-in.
func remove(ctx context.Context, tx pgx.Tx, b brief, which string, args ...any) error {
	args = append([]any{b.id, b.learner}, args...)
	if _, err := tx.Exec(ctx, `UPDATE learner_assignment_uploads u SET removed_at = now() WHERE brief_id = $1 AND learner_user_id = $2 AND removed_at IS NULL AND `+which, args...); err != nil {
		return fmt.Errorf("take the upload out: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM learner_assignment_uploads u WHERE brief_id = $1 AND learner_user_id = $2 AND removed_at IS NOT NULL
		AND NOT EXISTS (SELECT 1 FROM learner_work_submissions s WHERE s.learner_user_id = $2 AND s.upload_ids @> ARRAY[u.id])`, b.id, b.learner); err != nil {
		return fmt.Errorf("delete the upload: %w", err)
	}
	return nil
}

// afterUploads ticks or unticks the viva and notes the draft.
func (h *Handler) afterUploads(ctx context.Context, tx pgx.Tx, b brief) error {
	c, err := h.current(ctx, tx, b)
	if err != nil {
		return err
	}
	seconds := 0
	if v := c.voice(); v != nil {
		seconds = v.DurationSecs
	}
	checks, err := json.Marshal(b.checklist(nil, seconds > 0))
	if err != nil {
		return fmt.Errorf("write the checklist: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE learner_assignment_briefs SET viva_seconds = $2, checklist_json = $3::jsonb, updated_at = now() WHERE id = $1`, b.id, seconds, string(checks)); err != nil {
		return fmt.Errorf("note the viva: %w", err)
	}
	return b.touch(ctx, tx)
}

func uploadID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "upload"), 10, 64)
	if err != nil || id <= 0 {
		return 0, pgx.ErrNoRows
	}
	return id, nil
}

func (h *Handler) removeUpload(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	id, err := uploadID(r)
	if err == nil {
		err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
			b, err := h.editable(ctx, tx, user.ID, chi.URLParam(r, "ref"))
			if err != nil {
				return err
			}
			var one int
			if err := tx.QueryRow(ctx, `SELECT 1 FROM learner_assignment_uploads WHERE id = $1 AND brief_id = $2 AND removed_at IS NULL`, id, b.id).Scan(&one); err != nil {
				return fmt.Errorf("find the upload: %w", err)
			}
			if err := remove(ctx, tx, b, `id = $3`, id); err != nil {
				return err
			}
			return h.afterUploads(ctx, tx, b)
		})
	}
	if err != nil {
		fail(w, "remove an upload", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"removed": id})
}

func (h *Handler) openUpload(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	id, err := uploadID(r)
	if err == nil {
		err = h.serveUpload(r.Context(), w, id, user.ID)
	}
	if err != nil {
		fail(w, "open an upload", err)
	}
}

func (h *Handler) serveUpload(ctx context.Context, w http.ResponseWriter, id, learnerID int64) error {
	var name, contentType string
	var data []byte
	if err := h.pool.QueryRow(ctx, `SELECT filename, content_type, bytes FROM learner_assignment_uploads WHERE id = $1 AND learner_user_id = $2`, id, learnerID).Scan(&name, &contentType, &data); err != nil {
		return fmt.Errorf("read the upload: %w", err)
	}
	workfiles.Serve(w, name, contentType, data)
	return nil
}

// openFile opens one of the work's files as it stands now.
func (h *Handler) openFile(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	id, err := Find(ctx, h.pool, user.ID, chi.URLParam(r, "ref"))
	var b brief
	if err == nil {
		b, err = load(ctx, h.pool, id, false)
	}
	var c content
	if err == nil {
		c, err = h.current(ctx, h.pool, b)
	}
	if err == nil {
		err = h.serveFile(ctx, w, c, chi.URLParam(r, "key"), user.ID)
	}
	if err != nil {
		fail(w, "open a file", err)
	}
}

// openSubmittedFile opens one of the files a learner handed in, for the teacher who set the work.
func (h *Handler) openSubmittedFile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	err := pgx.ErrNoRows
	if id, bad := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64); bad == nil {
		err = h.serveSubmitted(ctx, w, id, identity.UserFrom(ctx).ID, chi.URLParam(r, "key"))
	}
	if err != nil {
		fail(w, "open a handed-in file", err)
	}
}

// openReturnedFile opens one of the files of a hand-in as it was when it was returned, for the teacher who set the work.
func (h *Handler) openReturnedFile(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	err := pgx.ErrNoRows
	id, bad := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	returned, worse := strconv.ParseInt(chi.URLParam(r, "return"), 10, 64)
	if bad == nil && worse == nil {
		err = h.serveKept(ctx, w, chi.URLParam(r, "key"), `SELECT t.answers, s.student_id FROM work_returns t JOIN assessments_submission s ON s.id = t.submission_id
			JOIN assessments_assessment a ON a.id = s.assessment_id WHERE s.id = $1 AND a.created_by_id = $2 AND t.id = $3`, id, identity.UserFrom(ctx).ID, returned)
	}
	if err != nil {
		fail(w, "open a returned file", err)
	}
}

func (h *Handler) serveSubmitted(ctx context.Context, w http.ResponseWriter, submission, teacher int64, key string) error {
	return h.serveKept(ctx, w, key, `SELECT s.answers_data, s.student_id FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
		WHERE s.id = $1 AND a.created_by_id = $2 AND s.status <> 'in_progress'`, submission, teacher)
}

// serveKept opens a file of a hand-in kept in the row query finds, which is the work and whose it is.
func (h *Handler) serveKept(ctx context.Context, w http.ResponseWriter, key, query string, args ...any) error {
	var raw []byte
	var learnerID int64
	if err := h.pool.QueryRow(ctx, query, args...).Scan(&raw, &learnerID); err != nil {
		return fmt.Errorf("find the hand-in: %w", err)
	}
	var in handedIn
	if err := json.Unmarshal(raw, &in); err != nil {
		return fmt.Errorf("read the hand-in: %w", err)
	}
	c, err := h.past(ctx, h.pool, in, learnerID)
	if err != nil {
		return err
	}
	return h.serveFile(ctx, w, c, key, learnerID)
}

func (h *Handler) serveFile(ctx context.Context, w http.ResponseWriter, c content, key string, learnerID int64) error {
	files, err := c.files("")
	if err != nil {
		return err
	}
	for _, f := range files {
		if f.Key != key {
			continue
		}
		switch key {
		case keySolution:
			doc, err := c.document()
			if err != nil {
				return err
			}
			workfiles.Serve(w, f.Name, f.ContentType, doc)
			return nil
		case keyScans:
			pdf, err := h.scansPDF(ctx, c.scans())
			if err != nil {
				return err
			}
			workfiles.Serve(w, f.Name, f.ContentType, pdf)
			return nil
		}
		id, err := strconv.ParseInt(strings.TrimPrefix(key, keyUpload), 10, 64)
		if err != nil {
			break
		}
		return h.serveUpload(ctx, w, id, learnerID)
	}
	return pgx.ErrNoRows
}

func (h *Handler) scansPDF(ctx context.Context, scans []Upload) ([]byte, error) {
	ids := make([]int64, 0, len(scans))
	for _, s := range scans {
		ids = append(ids, s.ID)
	}
	rows, err := h.pool.Query(ctx, `SELECT bytes FROM learner_assignment_uploads WHERE id = ANY($1) ORDER BY id`, ids)
	if err != nil {
		return nil, fmt.Errorf("read the pages: %w", err)
	}
	pages, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil {
		return nil, fmt.Errorf("read the pages: %w", err)
	}
	return workfiles.PagesPDF(pages)
}
