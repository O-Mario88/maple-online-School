package family

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// Fault A25: the parent's home said a child's teachers had set nothing on Maple while an activity and required reading
// were set, because it counted assignments alone.
func TestAnActivityAndRequiredReadingAreWorkSetForTheChild(t *testing.T) {
	f := newFamilies(t)
	f.w.Router = familyRouter(f.w, NewPostgresStore(f.w.Pool))
	ctx := context.Background()
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	level := f.w.ClassLevel()
	subject := f.id(t, `INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("Set Work %d", f.student))
	f.exec(t, `INSERT INTO curriculum_subjectcombination (class_level_id, subject_id, is_core) VALUES ($1, $2, true)`, level, subject)
	offered := f.id(t, `INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) VALUES ($1, $2, true) RETURNING id`, f.school, subject)
	f.exec(t, `UPDATE classes_class SET institution_subject_id = $1 WHERE id = $2`, offered, class)
	version := f.id(t, `SELECT id FROM curriculum_curriculumversion ORDER BY is_active DESC, id LIMIT 1`)
	rubric := f.id(t, `INSERT INTO assessment_rubrics (title, origin) VALUES ('Set work rubric', 'maple_formative') RETURNING id`)
	var item string
	if err := f.w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		vimeo_upload_status, language, version, is_featured, created_at, updated_at, uploaded_by_id, published_at)
		VALUES (gen_random_uuid(), 'Rivers of Uganda', '', 'book', 'platform', 'secondary', 'global', 'published', 'approved',
		'', '', '', '', 'none', 'en', 1, false, now(), now(), $1, now()) RETURNING id::text`, f.teacher).Scan(&item); err != nil {
		t.Fatalf("library item: %v", err)
	}
	t.Cleanup(func() {
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM resources_contentassignment WHERE content_item_id = $1::uuid`, item)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM resources_contentitem WHERE id = $1::uuid`, item)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM learning_activities WHERE subject_id = $1`, subject)
		_, _ = f.w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, class)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM curriculum_subjectcombination WHERE subject_id = $1`, subject)
		_, _ = f.w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	child := func() map[string]any {
		t.Helper()
		code, home := f.w.Call(parent, http.MethodGet, homeURL, nil)
		if code != http.StatusOK {
			t.Fatalf("home: %d %v", code, home)
		}
		return home["children_profiles"].([]any)[0].(map[string]any)
	}
	if got := child()["weekSummaryTitle"]; got != "No work set yet" {
		t.Fatalf("nothing is set to begin with: %v", got)
	}

	f.exec(t, `INSERT INTO learning_activities (kind, title, framing, curriculum_version_id, class_level_id, subject_id, rubric_id, origin, institution_id,
		  status, published_at, created_by, audience, audience_class_id, due_at)
		VALUES ('integration', 'A stall at the market', 'Plan it first.', $1, $2, $3, $4, 'school', $5, 'published', now(), $6, 'class', $7, now() + interval '30 hours')`,
		version, level, subject, rubric, f.school, f.teacher, class)
	f.exec(t, `INSERT INTO resources_contentassignment (id, content_item_id, assigned_by_id, student_id, target_class_id, assigned_by_type, priority, assignment_type, due_date, note, is_active, created_at, updated_at)
		VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4, 'teacher', 'normal', 'required', now() + interval '3 days', '', true, now(), now())`, item, f.teacher, f.student, class)

	c := child()
	if c["weekSummaryTitle"] == "No work set yet" {
		t.Errorf("work is set: %v", c["weekSummaryBody"])
	}
	if up := c["upcomingActivities"].([]any); len(up) != 2 || up[0].(map[string]any)["title"] != "A stall at the market" || up[1].(map[string]any)["title"] != "Rivers of Uganda" {
		t.Errorf("both are coming up, soonest first: %v", up)
	} else if up[0].(map[string]any)["id"] == up[1].(map[string]any)["id"] {
		t.Errorf("each has its own number: %v", up)
	}
	h := rowsOf(f.academicsOf(t, parent, ""), "homework")
	if len(h) != 2 || h[1]["title"] != "Rivers of Uganda" || h[0]["id"] == h[1]["id"] {
		t.Errorf("the page the home opens lists the same work: %v", h)
	}
}
