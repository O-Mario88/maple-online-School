package curriculum

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// mapleChapter adds a Maple learner's book or teacher's guide chapter on a topic; approved, it has passed the academic
// review's final approval (N6c) on the topic's curriculum version.
func (f *schemeFixture) mapleChapter(t *testing.T, title, kind string, topic int64, approved bool) string {
	t.Helper()
	ctx := context.Background()
	var id string
	if err := f.w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		vimeo_upload_status, language, version, is_featured, created_at, updated_at, class_level_id, subject_id, topic_id,
		uploaded_by_id, published_at)
		VALUES (gen_random_uuid(), $1, '', $2, 'platform', 'secondary', 'global', 'published', 'approved', '', 'https://example.org/b',
		'', '', 'none', 'en', 1, false, now(), now(), $3, $4, $5, $6, now()) RETURNING id::text`,
		title+" (schemes test)", kind, f.s1, f.geography, topic, f.head).Scan(&id); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = f.w.Pool.Exec(context.Background(), `DELETE FROM resources_contentitem WHERE id = $1::uuid`, id)
	})
	var review any
	if approved {
		if err := f.w.Pool.QueryRow(ctx, `INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision, stage)
			VALUES ($1::uuid, $2, 'maple', 'approved', 'final_approval') RETURNING id`, id, f.head).Scan(&review); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := f.w.Pool.Exec(ctx, `INSERT INTO library_item_placements (item_id, curriculum_version_id, approved_review_id)
		SELECT $1::uuid, version_id, $2 FROM curriculum_topic WHERE id = $3`, id, review, topic); err != nil {
		t.Fatal(err)
	}
	return id
}

func bookOf(v any) string {
	m, _ := v.(map[string]any)
	id, _ := m["id"].(string)
	return id
}

func TestASchemeAndItsLessonsOfferTheTopicsMapleChapterAndGuide(t *testing.T) {
	f := newSchemeFixture(t)
	if _, err := f.w.Pool.Exec(context.Background(), `UPDATE curriculum_topic SET version_id = (SELECT curriculum_version_id
		FROM curriculum_topiccompetency WHERE topic_id = $1 LIMIT 1) WHERE id = ANY($2)`, f.topics[0], f.topics[:]); err != nil {
		t.Fatal(err)
	}
	chapter := f.mapleChapter(t, "Map Reading: learner's book chapter", "textbook", f.topics[0], true)
	guide := f.mapleChapter(t, "Map Reading: teacher's guide chapter", "teacher_guide", f.topics[0], true)
	f.mapleChapter(t, "Weather and Climate: learner's book chapter", "textbook", f.topics[1], false)

	s := f.create(t, f.teacher, true)
	offered := map[int64]map[string]any{}
	for _, x := range s["topics"].([]any) {
		topic := x.(map[string]any)
		offered[int64(topic["id"].(float64))] = topic
	}
	if got := offered[f.topics[0]]; bookOf(got["chapter"]) != chapter || bookOf(got["guide"]) != guide {
		t.Errorf("the scheme offers the topic's approved chapter and its teacher's guide: %v %v", got["chapter"], got["guide"])
	}
	if got := offered[f.topics[1]]; got["chapter"] != nil || got["guide"] != nil {
		t.Errorf("a chapter still in review isn't offered: %v %v", got["chapter"], got["guide"])
	}

	sid := idOf(s)
	if code, b := f.call(f.teacher, http.MethodPost, schemePath(sid, "submit/"), nil); code != http.StatusOK {
		t.Fatalf("the scheme is submitted: %d %v", code, b)
	}
	if code, b := f.call(f.head, http.MethodPost, schemePath(sid, "review/"), map[string]any{"decision": "approve"}); code != http.StatusOK {
		t.Fatalf("the head approves: %d %v", code, b)
	}
	lessons := schemePath(sid, fmt.Sprintf("entries/%d/lessons/", idOf(weeksOf(s)[0])))
	code, p := f.call(f.teacher, http.MethodPost, lessons, nil)
	if code != http.StatusCreated {
		t.Fatalf("a lesson is planned from the week: %d %v", code, p)
	}
	if bookOf(p["chapter"]) != chapter || bookOf(p["guide"]) != guide {
		t.Errorf("the lesson plan offers the week's chapter and teacher's guide: %v %v", p["chapter"], p["guide"])
	}
}
