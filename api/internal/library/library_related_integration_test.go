package library

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
)

// relatedShelf is a shelf with a subject of two topics, two outcomes of the first, and items placed on them by the
// curriculum review or by the catalogue's own topic.
type relatedShelf struct {
	shelf
	topics   [2]int64
	outcomes [2]int64
	version  int64
	level    int64
	subject  int64
}

func (r relatedShelf) scalar(t *testing.T, q string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := r.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		t.Fatalf("fixture %q: %v", q, err)
	}
	return id
}

func (r relatedShelf) exec(t *testing.T, q string, args ...any) {
	t.Helper()
	if _, err := r.w.Pool.Exec(context.Background(), q, args...); err != nil {
		t.Fatalf("fixture %q: %v", q, err)
	}
}

func newRelatedShelf(t *testing.T) relatedShelf {
	r := relatedShelf{shelf: newShelf(t)}
	r.level = r.w.ClassLevel()
	r.version = r.scalar(t, `SELECT id FROM curriculum_curriculumversion WHERE is_active ORDER BY id LIMIT 1`)
	r.subject = r.scalar(t, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Related Biology %d", r.student))
	r.topics[0] = r.scalar(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Cells', 1, $1, $2) RETURNING id`, r.level, r.subject)
	r.topics[1] = r.scalar(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Ecology', 2, $1, $2) RETURNING id`, r.level, r.subject)
	for i, text := range []string{"Names the parts of a cell", "Compares plant and animal cells"} {
		r.outcomes[i] = r.scalar(t, `INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
			VALUES ($1, '', $2, $3) RETURNING id`, text, r.version, r.topics[0])
	}
	// Runs before the shelf's own clean-up, so the placements go before the items and the topics after them.
	t.Cleanup(func() {
		ctx := context.Background()
		for _, q := range []string{
			`DELETE FROM resource_curriculum_mappings WHERE subject_id = $1`,
			`DELETE FROM resource_alignments WHERE content_item_id IN (SELECT id FROM resources_contentitem WHERE subject_id = $1)`,
			`UPDATE resources_contentitem SET topic_id = NULL, subject_id = NULL WHERE subject_id = $1`,
			`DELETE FROM curriculum_topiccompetency WHERE topic_id IN (SELECT id FROM curriculum_topic WHERE subject_id = $1)`,
			`DELETE FROM curriculum_topic WHERE subject_id = $1`,
			`DELETE FROM curriculum_subject WHERE id = $1`,
		} {
			_, _ = r.w.Pool.Exec(ctx, q, r.subject)
		}
	})
	return r
}

// item adds a published, platform-wide item by the admin (or a private draft by the teacher) in the subject.
func (r relatedShelf) item(t *testing.T, title string, private bool, topic *int64) string {
	t.Helper()
	body := map[string]any{"title": title, "content_type": "textbook", "external_url": "https://example.org/b", "visibility_scope": "global",
		"parts": allChapterParts}
	by := r.admin
	if private {
		body, by = map[string]any{"title": title, "content_type": "textbook", "external_url": "https://example.org/b"}, r.teacher
	}
	id := idOf(r.add(t, by, body))
	r.exec(t, `UPDATE resources_contentitem SET subject_id = $2, class_level_id = $3, topic_id = $4,
		publication_status = CASE WHEN $5 THEN publication_status ELSE 'published' END, published_at = now() WHERE id = $1::uuid`,
		id, r.subject, r.level, topic, private)
	return id
}

// place maps an item to a topic, covering the given outcomes.
func (r relatedShelf) place(t *testing.T, item string, topic int64, outcomes ...int64) {
	t.Helper()
	m := r.scalar(t, `INSERT INTO resource_curriculum_mappings (content_item_id, curriculum_version_id, class_level_id, subject_id, topic_id, part_kind)
		VALUES ($1::uuid, $2, $3, $4, $5, 'whole') RETURNING id`, item, r.version, r.level, r.subject, topic)
	for _, o := range outcomes {
		r.exec(t, `INSERT INTO resource_mapping_competencies (mapping_id, competency_id) VALUES ($1, $2)`, m, o)
	}
}

func TestRelatedItemsShareOutcomesThenTopicsAndOnlyOnesTheReaderMaySee(t *testing.T) {
	r := newRelatedShelf(t)
	cells, ecology := r.topics[0], r.topics[1]
	book := r.item(t, "Cells: the reader's book", false, nil)
	r.place(t, book, cells, r.outcomes[0], r.outcomes[1])
	both := r.item(t, "Shares both outcomes", false, nil)
	r.place(t, both, cells, r.outcomes[0], r.outcomes[1])
	one := r.item(t, "Shares one outcome", false, nil)
	r.place(t, one, cells, r.outcomes[0])
	filed := r.item(t, "Filed under Cells, never mapped", false, &cells)
	wrong := r.item(t, "Misclassified", false, nil)
	r.place(t, wrong, cells, r.outcomes[0])
	r.exec(t, `INSERT INTO resource_alignments (content_item_id, curriculum_version_id, status) VALUES ($1::uuid, $2, 'misclassified')`, wrong, r.version)
	draft := r.item(t, "A teacher's private draft", true, nil)
	r.place(t, draft, cells, r.outcomes[0], r.outcomes[1])
	elsewhere := r.item(t, "Ecology only", false, nil)
	r.place(t, elsewhere, ecology)

	code, body := r.w.Call(r.student, http.MethodGet, itemsURL+book+"/related/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET related = %d %v", code, body)
	}
	if got, want := ids(body), []string{both, one, filed}; !slices.Equal(got, want) {
		t.Errorf("most shared outcomes first, then a shared topic; never misclassified, unseen or unrelated:\n got %v\nwant %v", got, want)
	}
	if body["count"] != float64(3) {
		t.Errorf("count: %v", body["count"])
	}

	if _, body := r.w.Call(r.student, http.MethodGet, itemsURL+elsewhere+"/related/", nil); len(ids(body)) != 0 {
		t.Errorf("nothing else is on Ecology: %v", ids(body))
	}
	if code, _ := r.w.Call(r.student, http.MethodGet, itemsURL+draft+"/related/", nil); code != http.StatusNotFound {
		t.Errorf("an item the reader may not see has nothing to show: %d", code)
	}
}
