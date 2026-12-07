package subjects

import (
	"net/http"
	"testing"
)

// approveChapter gives a Maple item the final approval the academic review gives (N6c): a review, and its placement on
// the topic's curriculum version approved by it.
func (tw topicWorld) approveChapter(item string, version int64) {
	l := tw.libraryWorld
	review := l.scalar(`INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision, stage)
		VALUES ($1::uuid, $2, 'maple', 'approved', 'final_approval') RETURNING id`, item, l.teacher)
	l.exec(`INSERT INTO library_item_placements (item_id, curriculum_version_id, approved_review_id) VALUES ($1::uuid, $2, $3)
		ON CONFLICT (item_id) DO UPDATE SET curriculum_version_id = EXCLUDED.curriculum_version_id, approved_review_id = EXCLUDED.approved_review_id`,
		item, version, review)
}

func TestATopicOpensItsApprovedMapleChapterAndNeverTheGuide(t *testing.T) {
	tw := newTopicWorld(t)
	l := tw.libraryWorld
	version := l.scalar(`SELECT id FROM curriculum_curriculumversion WHERE is_active ORDER BY id LIMIT 1`)
	l.exec(`UPDATE curriculum_topic SET version_id = $1 WHERE id = ANY($2)`, version, l.topics[:])
	chapter := l.item("Fractions: learner's book chapter", "textbook", "global", "published", l.maths, l.level, l.topics[0], nil)
	guide := l.item("Fractions: teacher's guide chapter", "teacher_guide", "global", "published", l.maths, l.level, l.topics[0], nil)
	waiting := l.item("Decimals: learner's book chapter", "textbook", "global", "under_review", l.maths, l.level, l.topics[1], nil)
	l.exec(`INSERT INTO library_item_placements (item_id, curriculum_version_id) VALUES ($1::uuid, $2)`, waiting, version)

	chapterOf := func(topic int64) any {
		t.Helper()
		code, body := tw.get(tw.learner, tw.topicPath(topic))
		if code != http.StatusOK {
			t.Fatalf("GET topic = %d %v", code, body)
		}
		if _, ok := body["guide"]; ok {
			t.Errorf("a learner's topic never names a teacher's guide: %v", body["guide"])
		}
		return body["chapter"]
	}
	if got := chapterOf(l.topics[0]); got != nil {
		t.Errorf("a chapter published but not through the review isn't the topic's chapter: %v", got)
	}

	tw.approveChapter(chapter, version)
	tw.approveChapter(guide, version)
	got, _ := chapterOf(l.topics[0]).(map[string]any)
	if got["id"] != chapter || got["title"] != "Fractions: learner's book chapter" {
		t.Errorf("the approved learner's book chapter opens from its topic: %v", got)
	}
	if got := chapterOf(l.topics[1]); got != nil {
		t.Errorf("a chapter still in review isn't offered: %v", got)
	}
}
