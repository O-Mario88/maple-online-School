package messages

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// FaultsAMinute is how many videos a learner can report in a minute.
const FaultsAMinute = 5

// secondsAMinute turns a place in a video into minutes and seconds.
const secondsAMinute = 60

// TeacherWriter starts or continues a learner's conversation with a teacher.
type TeacherWriter interface {
	WriteTeacher(ctx context.Context, writer identity.User, teacher int64, subject, body string) (int64, error)
}

// TellVideoFault tells the lesson's teacher, in the learner's name, that its video won't play for them, and answers the
// request. The body says how many seconds in they were. The caller has checked that the learner may open the lesson.
func TellVideoFault(w http.ResponseWriter, r *http.Request, writer TeacherWriter, teacher *int64, lesson string) {
	var in struct {
		Seconds int `json:"seconds"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Seconds < 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say how far into the video you were, in seconds.")
		return
	}
	if teacher == nil {
		httpx.WriteError(w, http.StatusNotFound, "no_teacher", "This lesson has no teacher to tell yet.")
		return
	}
	body := fmt.Sprintf("The video in “%s” won’t play for me.", lesson)
	if in.Seconds > 0 {
		body += fmt.Sprintf(" I was at %d:%02d.", in.Seconds/secondsAMinute, in.Seconds%secondsAMinute)
	}
	id, err := writer.WriteTeacher(r.Context(), identity.UserFrom(r.Context()), *teacher, "About "+lesson, body)
	var held HeldBack
	switch {
	case errors.As(err, &held):
		httpx.WriteError(w, http.StatusBadRequest, "held_back", held.Reason)
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This teacher is no longer on Maple.")
	case errors.Is(err, ErrMessagingOff):
		httpx.WriteError(w, http.StatusForbidden, "messaging_off", "Your parent or guardian has switched off messaging teachers. Ask them to tell your teacher.")
	case err != nil:
		serverError(w, "tell the teacher about a video", err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, map[string]any{"thread_id": id})
	}
}
