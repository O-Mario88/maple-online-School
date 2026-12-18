package netfeed

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The voice notes and files a teacher sends with their private feedback on an answer.

const (
	// maxAttachments is how many voice notes and files one piece of feedback carries.
	maxAttachments = 4
	maxFileName    = 200
	// maxVoiceMs is the longest voice note: ten minutes.
	maxVoiceMs = 600_000
)

// Attachment is one voice note or file sent with feedback.
type Attachment struct {
	Media      string `json:"media"`
	Kind       string `json:"kind"`
	Name       string `json:"name"`
	DurationMs *int32 `json:"duration_ms"`
}

// fits says whether an upload's type suits what it is sent as: a voice note is audio; a file is a PDF or
// a picture.
func fits(kind, contentType string) bool {
	switch kind {
	case "voice":
		return strings.HasPrefix(contentType, "audio/")
	case "file":
		return contentType == "application/pdf" || strings.HasPrefix(contentType, "image/")
	}
	return false
}

// checkAttachments turns what the teacher sent into rows, each one their own upload of the right kind.
func (s *PostgresStore) checkAttachments(ctx context.Context, q *dbgen.Queries, v Viewer, answer int64, in []Attachment) ([]dbgen.AddFeedbackFileParams, error) {
	if len(in) > maxAttachments {
		return nil, ErrBadMedia
	}
	out := make([]dbgen.AddFeedbackFileParams, 0, len(in))
	for i, a := range in {
		var id pgtype.UUID
		if err := id.Scan(a.Media); err != nil {
			return nil, ErrBadMedia
		}
		m, err := q.MediaKind(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrBadMedia
		}
		if err != nil {
			return nil, fmt.Errorf("feedback media: %w", err)
		}
		name := strings.TrimSpace(a.Name)
		if m.OwnerID.Int64 != v.ID || !fits(a.Kind, m.ContentType) || len(name) > maxFileName {
			return nil, ErrBadMedia
		}
		row := dbgen.AddFeedbackFileParams{AnswerID: answer, MediaID: id, Kind: a.Kind, Name: name, Position: int16(i)}
		if a.DurationMs != nil {
			if *a.DurationMs < 0 || *a.DurationMs > maxVoiceMs {
				return nil, ErrBadMedia
			}
			row.DurationMs = pgtype.Int4{Int32: *a.DurationMs, Valid: true}
		}
		out = append(out, row)
	}
	return out, nil
}

// feedbackFiles are the attachments on each of these answers, by answer.
func (s *PostgresStore) feedbackFiles(ctx context.Context, answers []int64) (map[int64][]dbgen.FeedbackFilesForRow, error) {
	out := map[int64][]dbgen.FeedbackFilesForRow{}
	if len(answers) == 0 {
		return out, nil
	}
	rows, err := s.q.FeedbackFilesFor(ctx, answers)
	if err != nil {
		return nil, fmt.Errorf("feedback files: %w", err)
	}
	for _, r := range rows {
		out[r.AnswerID] = append(out[r.AnswerID], r)
	}
	return out, nil
}

type feedbackFileJSON struct {
	Kind        string `json:"kind"`
	Media       string `json:"media"`
	Name        string `json:"name"`
	URL         string `json:"url"`
	ContentType string `json:"content_type"`
	DurationMs  *int32 `json:"duration_ms"`
}

// filesJSON is what an answer's reader gets: each attachment with a link that expires.
func (h *Handler) filesJSON(rows []dbgen.FeedbackFilesForRow) []feedbackFileJSON {
	out := make([]feedbackFileJSON, 0, len(rows))
	for _, r := range rows {
		id := uuidText(r.MediaID)
		f := feedbackFileJSON{Kind: r.Kind, Media: id, Name: r.Name, URL: h.links.File(id), ContentType: r.ContentType}
		if r.DurationMs.Valid {
			d := r.DurationMs.Int32
			f.DurationMs = &d
		}
		out = append(out, f)
	}
	return out
}

// attachmentsOf are the attachments on these answers' feedback. The store has already taken the feedback
// off any answer the reader may not see it on (another learner's), so its attachments stay hidden too.
func (h *Handler) attachmentsOf(ctx context.Context, rows []dbgen.AnswersForRow) (map[int64][]feedbackFileJSON, error) {
	ids := make([]int64, 0, len(rows))
	for _, a := range rows {
		if a.FeedbackAt.Valid {
			ids = append(ids, a.ID)
		}
	}
	files, err := h.store.feedbackFiles(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make(map[int64][]feedbackFileJSON, len(rows))
	for _, a := range rows {
		out[a.ID] = h.filesJSON(files[a.ID])
	}
	return out, nil
}
