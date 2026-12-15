package curriculum

// Maple's books in use (docs/curriculum-ncdc.md, N6d): a topic's approved learner's book chapter, which the learner's
// topic opens, and its teacher's guide chapter, which schemes of work and lesson plans offer beside the topic's lessons.
// Approved is the book plan's rule (N6a); a learner is never given the guide.

import (
	"context"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// BookRef is a chapter of one of Maple's books, opened in the library's reader.
type BookRef struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

// TopicBook is a topic's approved learner's book chapter and teacher's guide chapter, nil when it has none.
type TopicBook struct {
	Chapter *BookRef
	Guide   *BookRef
}

// TopicBooks finds the approved chapters on the topics, the newest of each kind when several are approved.
func TopicBooks(ctx context.Context, q *dbgen.Queries, topics []int64) (map[int64]TopicBook, error) {
	books := map[int64]TopicBook{}
	if len(topics) == 0 {
		return books, nil
	}
	rows, err := q.TopicBooks(ctx, topics)
	if err != nil {
		return nil, fmt.Errorf("topic books: %w", err)
	}
	for _, r := range rows {
		b := books[r.TopicID]
		ref := &BookRef{ID: r.ItemID, Title: r.Title}
		switch {
		case r.ContentType == "textbook" && b.Chapter == nil:
			b.Chapter = ref
		case r.ContentType == "teacher_guide" && b.Guide == nil:
			b.Guide = ref
		}
		books[r.TopicID] = b
	}
	return books, nil
}
