package library

// Study next: a learner's own study suggestions, on their dashboard. For each of their weakest topics
// (marked tests averaging below the pass mark over 90 days, weakest first) it lists vetted library items:
// published and approved by moderation, for everyone or for their school. It is plain matching, not AI,
// and it lives here in the learning plane: learners never reach the operational layer (internal/ops) and
// are never shown a mark average or a risk score here, only what to study.

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// studyPassMark is the percentage under which a topic is to be learned again.
const studyPassMark = bands.PracticeFrom

type StudyItem struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Type  string `json:"type"`
}

// StudyTopic is a topic to practise and the vetted items for it.
type StudyTopic struct {
	Topic   string      `json:"topic"`
	Subject string      `json:"subject"`
	Items   []StudyItem `json:"items"`
}

// StudyNext is what a learner should study next, across their schools.
func (s *PostgresStore) StudyNext(ctx context.Context, student int64, asOf time.Time) ([]StudyTopic, error) {
	schools, err := s.q.MemberSchoolIDs(ctx, student)
	if err != nil {
		return nil, fmt.Errorf("load schools: %w", err)
	}
	at := pgtype.Timestamptz{Time: asOf, Valid: true}
	out := []StudyTopic{}
	seen := map[string]bool{}
	for _, school := range schools {
		weak, err := s.q.WeakTopics(ctx, dbgen.WeakTopicsParams{Student: student, School: school, AsOf: at, PassMark: studyPassMark})
		if err != nil {
			return nil, fmt.Errorf("weak topics: %w", err)
		}
		for _, w := range weak {
			rows, err := s.q.RemedialItems(ctx, dbgen.RemedialItemsParams{
				School: pgtype.Int8{Int64: school, Valid: true}, Topic: pgtype.Int8{Int64: w.TopicID, Valid: true},
				Subject: pgtype.Int8{Int64: w.SubjectID, Valid: true}, ClassLevel: pgtype.Int8{Int64: w.ClassLevelID, Valid: true},
			})
			if err != nil {
				return nil, fmt.Errorf("study items: %w", err)
			}
			items := []StudyItem{}
			for _, r := range rows {
				id := uuidString(r.ID)
				if seen[id] {
					continue
				}
				seen[id] = true
				items = append(items, StudyItem{ID: id, Title: r.Title, Type: r.ContentType})
			}
			if len(items) > 0 {
				out = append(out, StudyTopic{Topic: w.TopicName, Subject: w.SubjectName, Items: items})
			}
		}
	}
	return out, nil
}

func (h *Handler) studyNext(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "student" {
		forbidden(w, "Study suggestions are for learners.")
		return
	}
	topics, err := h.store.StudyNext(r.Context(), user.ID, time.Now())
	if err != nil {
		serverError(w, "study next", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(topics), "next": nil, "previous": nil, "results": topics})
}
