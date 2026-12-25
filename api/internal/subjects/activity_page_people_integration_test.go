package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// The activity page's side cards name the class's teacher and the learner's study squad (Edwin's design of 24
// December 2026). The server answers both from the learner's place in the class today.
func TestTheActivityPageNamesTheClassTeacherAndTheLearnersSquad(t *testing.T) {
	aw := newActivityWorld(t)
	code, made := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	if code != http.StatusCreated {
		t.Fatalf("create = %d %v", code, made)
	}
	read := func(learner int64) map[string]any {
		t.Helper()
		code, view := aw.w.Call(learner, http.MethodGet, fmt.Sprintf("/api/v1/learner/subjects/class-%d/activities/%d/", aw.class, num(made["id"])), nil)
		if code != http.StatusOK {
			t.Fatalf("the learner's read = %d %v", code, view)
		}
		return view
	}
	var name string
	if err := aw.w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, aw.teacher).Scan(&name); err != nil {
		t.Fatal(err)
	}

	// The class's teacher by name, with no public page to write to them on, and no squad: the class has none.
	view := read(aw.learner)
	teacher, _ := view["teacher"].(map[string]any)
	if teacher == nil || teacher["name"] != name || teacher["page"] != "" || teacher["photo"] != "" {
		t.Errorf("the class's teacher = %v, want %q with no page and no photo", view["teacher"], name)
	}
	if _, has := teacher["id"]; has {
		t.Errorf("the teacher's account id is sent to the learner: %v", teacher)
	}
	if view["squad"] != nil {
		t.Errorf("a class with no squad answers squad %v", view["squad"])
	}

	// A teacher with a published page can be written to there; an unpublished page is not named.
	aw.exec(`INSERT INTO teacher_storefronts (user_id, handle, title, published) VALUES ($1::bigint, 'page-' || $1::bigint::text, 'Teacher', false)`, aw.teacher)
	t.Cleanup(func() {
		_, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM teacher_storefronts WHERE user_id = $1`, aw.teacher)
	})
	if page := read(aw.learner)["teacher"].(map[string]any)["page"]; page != "" {
		t.Errorf("an unpublished page is named: %v", page)
	}
	aw.exec(`UPDATE teacher_storefronts SET published = true WHERE user_id = $1`, aw.teacher)
	if page := read(aw.learner)["teacher"].(map[string]any)["page"]; page != fmt.Sprintf("page-%d", aw.teacher) {
		t.Errorf("the teacher's published page = %v", page)
	}

	// A teacher with no uploaded photo is pictured by the picture their account holds among the site's own, and by
	// their published page's picture where it has one.
	aw.exec(`UPDATE accounts_user SET photo_key = 'people/teacher.png' WHERE id = $1`, aw.teacher)
	t.Cleanup(func() {
		_, _ = aw.w.Pool.Exec(context.Background(), `UPDATE accounts_user SET photo_key = NULL WHERE id = $1`, aw.teacher)
	})
	if photo := read(aw.learner)["teacher"].(map[string]any)["photo"]; photo != "/api/v1/site/assets/people/teacher.png" {
		t.Errorf("the teacher's stored picture = %v", photo)
	}
	aw.exec(`INSERT INTO site_assets (key, content_type, bytes) VALUES ('storefront/page-people-test.jpg', 'image/jpeg', '\x00') ON CONFLICT (key) DO NOTHING`)
	t.Cleanup(func() {
		// The page lets go of the picture before the picture goes: this runs before the page's own cleanup.
		_, _ = aw.w.Pool.Exec(context.Background(), `UPDATE teacher_storefronts SET avatar_asset = NULL WHERE user_id = $1`, aw.teacher)
		_, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM site_assets WHERE key = 'storefront/page-people-test.jpg'`)
	})
	aw.exec(`UPDATE teacher_storefronts SET avatar_asset = 'storefront/page-people-test.jpg' WHERE user_id = $1`, aw.teacher)
	if photo := read(aw.learner)["teacher"].(map[string]any)["photo"]; photo != "/api/v1/site/assets/storefront/page-people-test.jpg" {
		t.Errorf("the picture of the teacher's published page = %v", photo)
	}

	// The class's squad is on the page only for a learner who is in it.
	squad := aw.scalar(`INSERT INTO study_squads (slug, name, class_id) VALUES ('page-squad-' || $1::bigint, 'Fractions squad', $1) RETURNING id`, aw.class)
	t.Cleanup(func() { _, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE id = $1`, squad) })
	mate := aw.classmate(t)
	join := func(user int64, face string, order int) {
		aw.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, sort_order)
			VALUES ($1, $2, 'u' || $2::bigint, 'Member', $3, $4)`, squad, user, face, order)
	}
	join(mate, "/api/v1/site/assets/course/face-1.png", 1)
	if got := read(aw.learner)["squad"]; got != nil {
		t.Errorf("a learner who has not joined the class's squad is sent it: %v", got)
	}
	join(aw.learner, "", 2)
	card, _ := read(aw.learner)["squad"].(map[string]any)
	if card == nil || card["slug"] != fmt.Sprintf("page-squad-%d", aw.class) || card["name"] != "Fractions squad" || num(card["members"]) != 2 {
		t.Fatalf("the learner's squad = %v", card)
	}
	if faces := list2(card["faces"]); len(faces) != 1 || faces[0] != "/api/v1/site/assets/course/face-1.png" {
		t.Errorf("the squad's faces = %v", card["faces"])
	}

	// A classmate who leaves the class is no longer counted, as everywhere else a squad is read.
	aw.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, aw.class, mate)
	card, _ = read(aw.learner)["squad"].(map[string]any)
	if card == nil || num(card["members"]) != 1 || len(list2(card["faces"])) != 0 {
		t.Errorf("the squad after a classmate left the class = %v", card)
	}
}
