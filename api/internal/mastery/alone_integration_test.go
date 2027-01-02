package mastery

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

// A learner studying alone is in no class, and their Skill Tree, and so their parent's view of it, stayed empty however
// much they practised. It has the topics of the subjects they chose, and a school's classes stand before those.
func TestALearnerStudyingAloneHasASkillTree(t *testing.T) {
	w := newOutboxWorld(t)
	ctx := context.Background()
	h := &Handler{pool: w.Pool}
	alone, level := w.Person("student", "", 0), w.ClassLevel()
	subject := w.id(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Studied Alone %d", alone))
	topic := w.id(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Levers', 1, $1, $2) RETURNING id`, level, subject)
	for _, who := range []int64{alone, w.learner} {
		w.run(`INSERT INTO account_setups (account_id, track_id, class_level_id) SELECT $1, el.track_id, cl.id FROM curriculum_classlevel cl
			JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $2`, who, level)
		w.run(`INSERT INTO account_setup_subjects (account_id, subject_id) VALUES ($1, $2)`, who, subject)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM account_setups WHERE account_id = ANY($1)`} {
			_, _ = w.Pool.Exec(ctx, q, []int64{alone, w.learner})
		}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = $1`, topic)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})

	skills, err := h.learnerSkills(ctx, alone, "", 1, 0)
	if err != nil || len(skills) != 1 || skills[0].TopicName != "Levers" || skills[0].SubjectKey != fmt.Sprintf("subject-%d", subject) {
		t.Fatalf("the topics they study: %+v, %v", skills, err)
	}
	if _, err := h.learnerStudy(ctx, alone, "", 0); err != nil {
		t.Errorf("how they study: %v", err)
	}
	if c, err := h.learnerClass(ctx, alone, 0); err != nil || c.ID != 0 || c.Subject != subject || c.Level == "" {
		t.Errorf("their own class: %+v, %v", c, err)
	}
	if none, err := h.learnerSkills(ctx, alone, "", 1, 77); err != nil || len(none) != 0 {
		t.Errorf("no teacher reads them: %+v, %v", none, err)
	}
	if _, err := h.learnerClass(ctx, alone, 77); !errors.Is(err, errNoClass) {
		t.Errorf("no teacher has them in a class: %v", err)
	}
	if _, err := h.termProgressOf(ctx, alone, 0, time.Now()); !errors.Is(err, errNoClass) {
		t.Errorf("they have no school's term: %v", err)
	}
	taught, err := h.learnerSkills(ctx, w.learner, "", 1, 0)
	if err != nil || len(taught) == 0 {
		t.Fatalf("a school's learner: %+v, %v", taught, err)
	}
	for _, s := range taught {
		if s.SubjectKey == fmt.Sprintf("subject-%d", subject) {
			t.Error("a school's learner keeps to their classes, whatever their own set-up says")
		}
	}
}
