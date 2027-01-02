package account

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
	"github.com/O-Mario88/maple-online-School/api/internal/squadstudy"
	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
)

// A learner's messages in their squad's own room: a message, a question, an answer or a challenge, with the place in
// their study it is about and a photograph of their working.
const (
	maxWorking = 10 << 20
	// maxPages is the most a message's pages weigh together.
	maxPages     = 30 << 20
	formOverhead = 64 << 10
	pdfType      = "application/pdf"
	// maxStem leaves room for a page's kind within the 120 characters its name may have.
	maxStem = 116
	// messagesAMinute is how many messages a learner may send in a minute: far more than a conversation needs.
	messagesAMinute = 20
)

func (h *Handler) mountSquadMessages(r chi.Router) {
	r.With(identity.RateLimit(messagesAMinute, time.Minute)).Post(pathLearnerSquads+"{slug}/messages/", h.postLearnerSquadMessage)
	r.Post(pathLearnerSquads+"{slug}/messages/{message}/answered/", h.answeredSquadQuestion)
	r.Get(pathLearnerSquads+"{slug}/messages/{message}/file/", h.squadMessageFile)
}

// squadMessage is a message as the app sends it: as JSON, or in the "message" field of a form that carries a file.
type squadMessage struct {
	Body    string `json:"body"`
	Kind    string `json:"kind"`
	ReplyTo string `json:"reply_to"`
	Source  *struct {
		Ref string `json:"ref"`
		At  *int32 `json:"at"`
	} `json:"source"`
	ClientKey string `json:"client_key"`
}

func badMessage(code, why string) error {
	return squadchat.Refused{Status: http.StatusBadRequest, Code: code, Why: why}
}

func readSquadMessage(w http.ResponseWriter, r *http.Request) (squadchat.Draft, error) {
	var in squadMessage
	var d squadchat.Draft
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		files, err := readWorking(w, r)
		if err != nil {
			return d, err
		}
		d.Files = files
		defer func() { _ = r.MultipartForm.RemoveAll() }()
		if err := json.Unmarshal([]byte(r.FormValue("message")), &in); err != nil {
			return d, badMessage("missing_body", "Message body is required.")
		}
	} else if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		return d, badMessage("missing_body", "Message body is required.")
	}
	if strings.TrimSpace(in.Body) == "" {
		return d, badMessage("missing_body", "Message body is required.")
	}
	d.Text, d.Kind, d.ClientKey = in.Body, in.Kind, in.ClientKey
	if in.Source != nil {
		d.Source = &squadstudy.Point{Ref: in.Source.Ref, At: in.Source.At}
	}
	if in.ReplyTo != "" {
		id, err := strconv.ParseInt(in.ReplyTo, 10, 64)
		if err != nil {
			return d, squadchat.ErrGone
		}
		d.ReplyTo = &id
	}
	return d, nil
}

var (
	tooLarge  = squadchat.Refused{Status: http.StatusRequestEntityTooLarge, Code: "too_large", Why: "Each page can be up to 10 MB, and all of them together up to 30 MB."}
	wrongKind = squadchat.Refused{Status: http.StatusUnsupportedMediaType, Code: "unsupported", Why: "Send a JPEG or PNG photo of your working, or a PDF."}
)

// readWorking reads the pages of a form, each in the form it is kept in.
func readWorking(w http.ResponseWriter, r *http.Request) ([]squadchat.File, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxPages+formOverhead)
	if err := r.ParseMultipartForm(maxWorking); err != nil {
		var big *http.MaxBytesError
		if errors.As(err, &big) {
			return nil, tooLarge
		}
		return nil, badMessage("invalid", "Send the file as a form.")
	}
	heads := r.MultipartForm.File["file"]
	switch {
	case len(heads) == 0:
		return nil, badMessage("invalid", "Choose a photo of your working.")
	case len(heads) > squadchat.MaxPages:
		return nil, badMessage("invalid", fmt.Sprintf("Send up to %d pages at a time.", squadchat.MaxPages))
	}
	out := make([]squadchat.File, len(heads))
	for i, head := range heads {
		page, err := readPage(head)
		if err != nil {
			return nil, err
		}
		out[i] = page
	}
	return out, nil
}

// readPage is one page as it is kept: a photograph is redrawn, so nothing its camera wrote into it is kept.
func readPage(head *multipart.FileHeader) (squadchat.File, error) {
	if head.Size > maxWorking {
		return squadchat.File{}, tooLarge
	}
	f, err := head.Open()
	if err != nil {
		return squadchat.File{}, fmt.Errorf("open the working: %w", err)
	}
	defer func() { _ = f.Close() }()
	data, err := io.ReadAll(io.LimitReader(f, maxWorking))
	if err != nil {
		return squadchat.File{}, fmt.Errorf("read the working: %w", err)
	}
	if len(data) == 0 {
		return squadchat.File{}, badMessage("invalid", "That file is empty.")
	}
	name := workfiles.SafeName(head.Filename)
	kind := workfiles.TypeOf(data, name)
	stem := strings.TrimSuffix(name, filepath.Ext(name))
	if runes := []rune(stem); len(runes) > maxStem {
		stem = string(runes[:maxStem])
	}
	switch {
	case kind == pdfType:
		return squadchat.File{Name: stem + ".pdf", ContentType: pdfType, Data: data}, nil
	case kind == "image/webp" || !strings.HasPrefix(kind, "image/"):
		return squadchat.File{}, wrongKind
	}
	page, err := workfiles.ScanPage(data)
	if errors.Is(err, workfiles.ErrNotAPicture) {
		return squadchat.File{}, wrongKind
	}
	if err != nil {
		return squadchat.File{}, fmt.Errorf("prepare the photograph: %w", err)
	}
	return squadchat.File{Name: stem + ".jpg", ContentType: "image/jpeg", Data: page}, nil
}

func refuseMessage(w http.ResponseWriter, err error) {
	var no squadchat.Refused
	if errors.As(err, &no) {
		httpx.WriteError(w, no.Status, no.Code, no.Why)
		return
	}
	serverError(w, err)
}

// squadRoom is a squad the learner is in today: its id, the key their messages carry, and whether it takes files.
type squadRoom struct {
	id    int64
	key   string
	files bool
}

func (h *Handler) squadRoomOf(ctx context.Context, slug string, learner int64) (squadRoom, error) {
	var out squadRoom
	err := h.pool.QueryRow(ctx, `
		SELECT s.id, m.member_key, s.allow_files
		  FROM study_squads s
		  JOIN study_squad_standing_members m ON m.squad_id = s.id AND m.user_id = $2
		 WHERE s.slug = $1`, strings.TrimSpace(slug), learner).Scan(&out.id, &out.key, &out.files)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, squadchat.Refused{Status: http.StatusForbidden, Code: "forbidden", Why: "You are not a member of this study squad."}
	}
	if err != nil {
		return out, fmt.Errorf("find the learner's squad: %w", err)
	}
	return out, nil
}

// openRoom is squadRoomOf when the learner may write in it just now.
func (h *Handler) openRoom(ctx context.Context, slug string, learner int64) (squadRoom, error) {
	room, err := h.squadRoomOf(ctx, slug, learner)
	if err != nil {
		return room, err
	}
	why, err := squadchat.WhyClosed(ctx, h.pool, room.id, learner, h.squadChat)
	if err != nil {
		return room, err
	}
	if why != "" {
		return room, squadchat.Refused{Status: http.StatusForbidden, Code: "chat_closed", Why: why}
	}
	return room, nil
}

func (h *Handler) postLearnerSquadMessage(w http.ResponseWriter, r *http.Request) {
	ctx, user := r.Context(), identity.UserFrom(r.Context())
	room, err := h.openRoom(ctx, chi.URLParam(r, "slug"), user.ID)
	if err != nil {
		refuseMessage(w, err)
		return
	}
	d, err := readSquadMessage(w, r)
	if err == nil && len(d.Files) > 0 && !room.files {
		err = squadchat.Refused{Status: http.StatusForbidden, Code: "files_closed", Why: "Your teacher has not opened this squad to files."}
	}
	if err != nil {
		refuseMessage(w, err)
		return
	}
	d.Squad, d.Sender, d.Key = room.id, user.ID, room.key
	var sent squadchat.Written
	if err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var err error
		sent, err = squadchat.Write(ctx, tx, d)
		return err
	}); err != nil {
		refuseMessage(w, err)
		return
	}
	status := http.StatusCreated
	if sent.Again {
		status = http.StatusOK
	}
	httpx.WriteJSON(w, status, map[string]any{
		"id":   strconv.FormatInt(sent.ID, 10),
		"who":  room.key,
		"time": sent.Sent.In(schoolday.Zone).Format("3:04 PM"),
		"sent": sent.Sent.UTC().Format(time.RFC3339),
		"text": strings.TrimSpace(d.Text),
		"held": sent.Held,
	})
}

// answeredSquadQuestion is a learner saying that their own question is answered, or opening it again.
func (h *Handler) answeredSquadQuestion(w http.ResponseWriter, r *http.Request) {
	ctx, user := r.Context(), identity.UserFrom(r.Context())
	var in struct {
		Answered bool `json:"answered"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		refuseMessage(w, badMessage("invalid", "Say whether your question is answered."))
		return
	}
	message, err := strconv.ParseInt(chi.URLParam(r, "message"), 10, 64)
	if err != nil {
		refuseMessage(w, squadchat.ErrGone)
		return
	}
	room, err := h.openRoom(ctx, chi.URLParam(r, "slug"), user.ID)
	if err == nil {
		err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
			return squadchat.SetAnswered(ctx, tx, room.id, message, user.ID, user.ID, in.Answered)
		})
	}
	if err != nil {
		refuseMessage(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": strconv.FormatInt(message, 10), "answered": in.Answered})
}

// squadMessageFile opens the working sent with a message the squad may read, for a learner who is in it today.
func (h *Handler) squadMessageFile(w http.ResponseWriter, r *http.Request) {
	message, err := strconv.ParseInt(chi.URLParam(r, "message"), 10, 64)
	if err != nil {
		refuseMessage(w, squadchat.ErrGone)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	room, err := h.squadRoomOf(r.Context(), chi.URLParam(r, "slug"), me)
	if err != nil {
		refuseMessage(w, err)
		return
	}
	f, err := squadchat.FileOf(r.Context(), h.pool, room.id, message, squadchat.PageOf(r), squadchat.Reader{User: me})
	if err != nil {
		refuseMessage(w, err)
		return
	}
	workfiles.Serve(w, f.Name, f.ContentType, f.Data)
}
