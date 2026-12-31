package subjects

// What a teacher adds to a family's weekly digest (migration 00308): a voice note to the family about their child's
// week, and photos of their class with a caption. Each is the teacher's own upload, checked to be the kind it goes as.

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	pathDigestVoiceNote = "/api/v1/teacher/learners/{id}/digest-voice-note/"
	pathClassPhotos     = "/api/v1/teacher/classes/{id}/photos/"
	// maxVoiceNoteMs is the longest voice note to a family: three minutes.
	maxVoiceNoteMs   = 180_000
	maxTranscript    = 1000
	maxCaption       = 120
	digestPhotoCount = 3
	notTaught        = "That learner isn't in one of your classes."
	notYourClass     = "That class isn't one of yours."
	notYourPhoto     = "That photo isn't one of your class's."
)

// VoiceNoteInput is a teacher's voice note to a learner's family for this school week.
type VoiceNoteInput struct {
	Media      string `json:"media"`
	DurationMs int32  `json:"duration_ms"`
	Transcript string `json:"transcript"`
}

// ClassPhotoInput is a photo a teacher posts of their class.
type ClassPhotoInput struct {
	Media   string `json:"media"`
	Caption string `json:"caption"`
	TakenOn string `json:"taken_on"`
	// NotShown are learners the teacher says are not in it: those whose parents don't allow photos of them.
	NotShown []int64 `json:"not_shown"`
}

// PhotoLearner is a learner whose parent doesn't allow photos of them.
type PhotoLearner struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// ClassPhoto is one of a class's photos.
type ClassPhoto struct {
	ID      int64  `json:"id"`
	Photo   string `json:"photo"`
	Caption string `json:"caption"`
	TakenOn string `json:"taken_on"`
}

func (h *Handler) mountDigestNotes(r chi.Router) {
	r.Put(pathDigestVoiceNote, h.saveVoiceNote)
	r.Get(pathClassPhotos, h.classPhotos)
	r.Post(pathClassPhotos, h.addClassPhoto)
	r.Delete(pathClassPhotos+"{photo}/", h.deleteClassPhoto)
}

func (h *Handler) saveVoiceNote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher := identity.UserFrom(ctx).ID
	learnerID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || learnerID <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", notTaught)
		return
	}
	taught, err := h.q.TeacherTeachesLearner(ctx, dbgen.TeacherTeachesLearnerParams{TeacherID: teacher, LearnerID: learnerID})
	if err != nil {
		serverError(w, "voice note", err)
		return
	}
	if !taught {
		httpx.WriteError(w, http.StatusNotFound, "not_found", notTaught)
		return
	}
	var in VoiceNoteInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	transcript := strings.TrimSpace(in.Transcript)
	if in.DurationMs < 1 || in.DurationMs > maxVoiceNoteMs || len(transcript) > maxTranscript {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A voice note runs up to three minutes, with up to 1,000 characters of words.")
		return
	}
	media, ok := h.ownUpload(w, r, teacher, in.Media, "audio/")
	if !ok {
		return
	}
	monday := mondayOfWeek(time.Now())
	if _, err := h.q.SaveDigestVoiceNote(ctx, dbgen.SaveDigestVoiceNoteParams{
		TeacherID: teacher, LearnerID: learnerID, WeekStart: pgtype.Date{Time: monday, Valid: true},
		MediaID: media, DurationMs: in.DurationMs, Transcript: transcript,
	}); err != nil {
		serverError(w, "voice note", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"week_start": monday.Format(dateLayout)})
}

// ownUpload is the teacher's own upload of the kind it goes as (a content type prefix), or a 400.
func (h *Handler) ownUpload(w http.ResponseWriter, r *http.Request, owner int64, raw, kind string) (pgtype.UUID, bool) {
	var id pgtype.UUID
	if err := id.Scan(raw); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Upload the file first, then send it.")
		return id, false
	}
	m, err := h.q.MediaKind(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (m.OwnerID.Int64 != owner || !strings.HasPrefix(m.ContentType, kind))) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "That isn't one of your uploads of the right kind.")
		return id, false
	}
	if err != nil {
		serverError(w, "upload", err)
		return id, false
	}
	return id, true
}

// ownClass is the class in the path when the signed-in teacher teaches it, or a 404.
func (h *Handler) ownClass(w http.ResponseWriter, r *http.Request) (int64, int64, bool) {
	teacher := identity.UserFrom(r.Context()).ID
	class, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || class <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", notYourClass)
		return 0, 0, false
	}
	owns, err := h.q.TeacherOwnsClass(r.Context(), dbgen.TeacherOwnsClassParams{ClassID: class, TeacherID: teacher})
	if err != nil {
		serverError(w, "class photos", err)
		return 0, 0, false
	}
	if !owns {
		httpx.WriteError(w, http.StatusNotFound, "not_found", notYourClass)
		return 0, 0, false
	}
	return class, teacher, true
}

func (h *Handler) classPhotos(w http.ResponseWriter, r *http.Request) {
	class, _, ok := h.ownClass(w, r)
	if !ok {
		return
	}
	rows, err := h.q.ListClassPhotos(r.Context(), class)
	if err != nil {
		serverError(w, "class photos", err)
		return
	}
	out := make([]ClassPhoto, 0, len(rows))
	for _, p := range rows {
		out = append(out, ClassPhoto{ID: p.ID, Photo: h.fileLink(p.MediaID), Caption: p.Caption, TakenOn: p.TakenOn.Time.Format(dateLayout)})
	}
	refusing, err := h.q.ClassPhotosNotAllowed(r.Context(), class)
	if err != nil {
		serverError(w, "class photos", err)
		return
	}
	notAllowed := make([]PhotoLearner, 0, len(refusing))
	for _, l := range refusing {
		notAllowed = append(notAllowed, PhotoLearner{ID: l.ID, Name: l.FullName})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"photos": out, "not_allowed": notAllowed})
}

func (h *Handler) addClassPhoto(w http.ResponseWriter, r *http.Request) {
	class, teacher, ok := h.ownClass(w, r)
	if !ok {
		return
	}
	var in ClassPhotoInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	caption := strings.TrimSpace(in.Caption)
	taken, err := time.Parse(dateLayout, in.TakenOn)
	if caption == "" || len(caption) > maxCaption || err != nil || taken.After(time.Now().AddDate(0, 0, 1)) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "A class photo needs a caption of up to 120 characters and the day it was taken.")
		return
	}
	media, ok := h.ownUpload(w, r, teacher, in.Media, "image/")
	if !ok {
		return
	}
	refusing, err := h.q.ClassPhotosNotAllowed(r.Context(), class)
	if err != nil {
		serverError(w, "class photo", err)
		return
	}
	names := []string{}
	for _, l := range refusing {
		if !slices.Contains(in.NotShown, l.ID) {
			names = append(names, l.FullName)
		}
	}
	if len(names) > 0 {
		httpx.WriteError(w, http.StatusConflict, "photo_not_allowed", "Parents of "+strings.Join(names, ", ")+" don't allow photos of them. Post one they are not in.")
		return
	}
	row, err := h.q.AddClassPhoto(r.Context(), dbgen.AddClassPhotoParams{
		ClassID: class, TeacherID: teacher, MediaID: media, Caption: caption, TakenOn: pgtype.Date{Time: taken, Valid: true},
		NotShown: append([]int64{}, in.NotShown...),
	})
	if err != nil {
		serverError(w, "class photo", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, ClassPhoto{ID: row.ID, Photo: h.fileLink(media), Caption: caption, TakenOn: in.TakenOn})
}

func (h *Handler) deleteClassPhoto(w http.ResponseWriter, r *http.Request) {
	class, teacher, ok := h.ownClass(w, r)
	if !ok {
		return
	}
	photo, err := strconv.ParseInt(chi.URLParam(r, "photo"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", notYourPhoto)
		return
	}
	n, err := h.q.DeleteClassPhoto(r.Context(), dbgen.DeleteClassPhotoParams{ID: photo, ClassID: class, TeacherID: teacher})
	if err != nil {
		serverError(w, "class photo", err)
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", notYourPhoto)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// mondayOfWeek is the Monday of the school week t falls in, on the school day's clock.
func mondayOfWeek(t time.Time) time.Time {
	t = t.In(digestZone)
	back := (int(t.Weekday()) + 6) % 7
	return time.Date(t.Year(), t.Month(), t.Day()-back, 0, 0, 0, 0, time.UTC)
}
