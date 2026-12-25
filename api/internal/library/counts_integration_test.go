package library

import (
	"context"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Counts and List follow the same rules in two queries, so whoever is looking they must agree.
func TestCountsAgreeWithTheListForEveryone(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	id := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	school, other := w.School("Counting School"), w.School("Another School")
	teacher, head := w.Person("teacher", "subject_teacher", school), w.Person("institution", "headteacher", school)
	learner, stranger, admin := w.Person("student", "student", school), w.Person("student", "student", other), w.Person("admin", "", 0)
	class := w.Class(school, teacher)
	w.Enrol(class, learner)
	level := w.ClassLevel()
	subject := id(`INSERT INTO curriculum_subject (name) VALUES ('Counting ' || gen_random_uuid()) RETURNING id`)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM resources_contentvisibilityrule WHERE content_item_id IN (SELECT id FROM resources_contentitem WHERE subject_id = $1)`,
			`DELETE FROM resources_contentitem WHERE subject_id = $1`, `DELETE FROM curriculum_subject WHERE id = $1`,
		} {
			if _, err := w.Pool.Exec(ctx, q, subject); err != nil {
				t.Errorf("clean up: %v", err)
			}
		}
	})
	for _, it := range []struct {
		title, kind, scope, status string
		archived                   bool
	}{
		{"For everyone", "worksheet", "global", "published", false},
		{"Also for everyone", "worksheet", "global", "published", false},
		{"A draft", "worksheet", "global", "draft", false},
		{"Put away", "notes", "global", "published", true},
		{"For the school", "notes", "institution", "published", false},
		{"For the class", "notes", "class", "published", false},
		{"With the answers", "teacher_guide", "global", "published", false},
	} {
		if _, err := w.Pool.Exec(ctx, `
			WITH item AS (INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level, visibility_scope,
			    publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language, version,
			    is_featured, created_at, updated_at, uploaded_by_id, class_level_id, subject_id, owner_institution_id, published_at, archived_at)
			  VALUES (gen_random_uuid(), $1, '', $2, 'institution', 'secondary', $3, $4, 'approved', '', '', '', '', 'none', 'en', 1, false,
			    now(), now(), $5, $6, $7, $8, now(), CASE WHEN $9 THEN now() END) RETURNING id)
			INSERT INTO resources_contentvisibilityrule (content_item_id, target_class_id, created_at) SELECT id, $10, now() FROM item WHERE $3 = 'class'`,
			it.title, it.kind, it.scope, it.status, teacher, level, subject, school, it.archived, class); err != nil {
			t.Fatal(err)
		}
	}

	store, place := NewPostgresStore(w.Pool), SubjectOfClass{Level: level, Subject: subject}
	for _, who := range []struct {
		name, role string
		user       int64
		want       int64
	}{
		{"the teacher who added them", "teacher", teacher, 6}, {"the head", "institution", head, 6}, {"a learner in the class", "student", learner, 4},
		{"a learner elsewhere", "student", stranger, 2}, {"an administrator", "admin", admin, 4},
	} {
		t.Run(who.name, func(t *testing.T) {
			v, err := store.Viewer(ctx, who.user, who.role)
			if err != nil {
				t.Fatal(err)
			}
			items, n, err := store.List(ctx, v, Filter{Subject: &subject, ClassLevel: &level}, httpx.Page{Number: 1, Limit: 50})
			if err != nil {
				t.Fatal(err)
			}
			listed := map[string]int64{}
			for _, it := range items {
				listed[it.ContentType]++
			}
			counted, err := store.Counts(ctx, v, []SubjectOfClass{place, place, {Level: level, Subject: -1}}) // two classes may share a subject
			if err != nil {
				t.Fatal(err)
			}
			total := int64(0)
			for kind, count := range counted[place] {
				total += count
				if listed[kind] != count {
					t.Errorf("%d %s counted, %d listed", count, kind, listed[kind])
				}
			}
			if total != n || n != who.want || len(counted) != 1 {
				t.Errorf("%d counted, %d listed, want %d (%v)", total, n, who.want, counted)
			}
		})
	}
}
