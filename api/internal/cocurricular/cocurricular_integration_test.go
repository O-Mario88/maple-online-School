package cocurricular

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func setupWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// inClass puts a learner in a class level, as /get-started does.
func inClass(t *testing.T, w *testkit.World, learner int64, class string) {
	t.Helper()
	_, err := w.Pool.Exec(context.Background(), `
		INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, el.track_id, cl.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE cl.id = $2`, learner, w.ClassLevelNamed(class))
	if err != nil {
		t.Fatalf("class %s: %v", class, err)
	}
}

func list(page map[string]any, key string) []map[string]any {
	var out []map[string]any
	items, _ := page[key].([]any)
	for _, i := range items {
		out = append(out, i.(map[string]any))
	}
	return out
}

func ids(items []map[string]any) []int64 {
	var out []int64
	for _, i := range items {
		out = append(out, int64(i["id"].(float64)))
	}
	return out
}

func activityNamed(page map[string]any, name string) map[string]any {
	for _, a := range list(page, "activities") {
		if a["name"] == name {
			return a
		}
	}
	return nil
}

// club is an Environment Club input: meets on Wednesday in the 2:55–4:30 pm block, open to S1 and S2.
func club(w *testkit.World, patrons ...int64) map[string]any {
	return map[string]any{
		"kind": "club", "club_area": "environment", "name": "Environment Club",
		"description": "Tree planting and a cleaner compound.", "meeting_day": 3, "start_time": "14:55",
		"end_time": "16:30", "class_level_ids": []int64{w.ClassLevelNamed("S1"), w.ClassLevelNamed("S2")},
		"patron_ids": patrons,
	}
}

// A school's headteacher, deputy and director of studies run its co-curricular programme (docs/curriculum-ncdc.md
// section 14, N8a): activities of the guideline's eight kinds, a club in one of its six areas, patrons from the
// school's staff, the classes it is open to and when it meets. Nobody else reads or changes the programme.
func TestASchoolsLeadersRunItsCoCurricularProgramme(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Co-curricular")
	head := w.Person("teacher", "headteacher", school)
	dos := w.Person("teacher", "dos", school)
	patron := w.Person("teacher", "subject_teacher", school)
	counselor := w.Person("teacher", "counselor", school)
	registrar := w.Person("teacher", "registrar", school)
	examOfficer := w.Person("teacher", "exam_officer", school)
	learner := w.Person("student", "student", school)
	inClass(t, w, learner, "S1")
	classmate := w.Person("student", "student", school)
	inClass(t, w, classmate, "S2")
	outsiderTeacher := w.Person("teacher", "subject_teacher", w.School("Elsewhere"))
	otherHead := w.Person("teacher", "headteacher", w.School("Another"))
	path := fmt.Sprintf("/api/v1/schools/%d/co-curricular/", school)

	code, page := w.Call(head, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("the head reads the programme: %d %v", code, page)
	}
	block, _ := page["block"].(map[string]any)
	if block["start"] != "14:55" || block["end"] != "16:30" {
		t.Errorf("a secondary school keeps 2:55 to 4:30 pm for co-curricular work: %v", page["block"])
	}
	if len(list(page, "kinds")) != 8 || len(list(page, "club_areas")) != 6 {
		t.Errorf("the guideline's eight kinds and six club areas: %v %v", page["kinds"], page["club_areas"])
	}
	var classNames []string
	for _, c := range list(page, "classes") {
		classNames = append(classNames, c["name"].(string))
	}
	if !slices.Equal(classNames, []string{"S1", "S2", "S3", "S4", "S5", "S6"}) {
		t.Errorf("a secondary school's classes: %v", classNames)
	}
	staff := ids(list(page, "staff"))
	if !slices.Contains(staff, patron) || !slices.Contains(staff, counselor) || slices.Contains(staff, learner) || slices.Contains(staff, outsiderTeacher) {
		t.Errorf("the patrons to choose from are the school's own staff: %v", staff)
	}
	if unplaced := ids(list(page, "unplaced")); !slices.Contains(unplaced, learner) || !slices.Contains(unplaced, classmate) {
		t.Errorf("before any activity every learner belongs to none: %v", unplaced)
	}

	for name, user := range map[string]int64{
		"a subject teacher": patron, "the counsellor": counselor, "the registrar": registrar,
		"the examinations officer": examOfficer, "a learner": learner, "another school's head": otherHead,
	} {
		if code, b := w.Call(user, http.MethodGet, path, nil); code != http.StatusForbidden {
			t.Errorf("%s may not read the programme: %d %v", name, code, b)
		}
		if code, b := w.Call(user, http.MethodPost, path, club(w, patron)); code != http.StatusForbidden {
			t.Errorf("%s may not add to the programme: %d %v", name, code, b)
		}
	}

	code, page = w.Call(head, http.MethodPost, path, club(w, patron, dos))
	if code != http.StatusCreated {
		t.Fatalf("the head adds a club: %d %v", code, page)
	}
	got := activityNamed(page, "Environment Club")
	if got == nil {
		t.Fatalf("the club is on the programme: %v", page["activities"])
	}
	if got["kind"] != "club" || got["club_area"] != "environment" || got["meeting_day"] != float64(3) ||
		got["start_time"] != "14:55" || got["end_time"] != "16:30" || got["members_count"] != float64(0) {
		t.Errorf("its kind, area, day and time: %v", got)
	}
	if p := ids(list(got, "patrons")); !slices.Contains(p, patron) || !slices.Contains(p, dos) {
		t.Errorf("its patrons: %v", got["patrons"])
	}
	if len(list(got, "classes")) != 2 {
		t.Errorf("open to S1 and S2: %v", got["classes"])
	}
	activity := int64(got["id"].(float64))

	debate := map[string]any{"kind": "debate", "name": "Debating Society", "meeting_day": 5, "start_time": "14:55", "end_time": "16:30", "class_level_ids": []int64{}, "patron_ids": []int64{patron}}
	if code, b := w.Call(dos, http.MethodPost, path, debate); code != http.StatusCreated {
		t.Errorf("the director of studies adds a debate open to every class: %d %v", code, b)
	}

	bad := func(change func(map[string]any)) map[string]any {
		in := club(w, patron)
		change(in)
		return in
	}
	refused := map[string]map[string]any{
		"a club without an area":             bad(func(m map[string]any) { delete(m, "club_area") }),
		"a debate with a club area":          bad(func(m map[string]any) { m["kind"] = "debate" }),
		"a kind the guideline does not name": bad(func(m map[string]any) { m["kind"] = "detention"; delete(m, "club_area") }),
		"no name":                            bad(func(m map[string]any) { m["name"] = "  " }),
		"a patron from another school":       bad(func(m map[string]any) { m["patron_ids"] = []int64{outsiderTeacher} }),
		"a learner as patron":                bad(func(m map[string]any) { m["patron_ids"] = []int64{learner} }),
		"no patron":                          bad(func(m map[string]any) { m["patron_ids"] = []int64{} }),
		"a class the school does not teach":  bad(func(m map[string]any) { m["class_level_ids"] = []int64{w.ClassLevelNamed("P5")} }),
		"an end before its start":            bad(func(m map[string]any) { m["end_time"] = "14:00" }),
		"a day without a time":               bad(func(m map[string]any) { delete(m, "start_time"); delete(m, "end_time") }),
		"a day that is not one":              bad(func(m map[string]any) { m["meeting_day"] = 8 }),
	}
	for name, in := range refused {
		if code, b := w.Call(head, http.MethodPost, path, in); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}

	itemPath := fmt.Sprintf("%s%d/", path, activity)
	edit := club(w, patron)
	edit["name"] = "Environment and Tree Club"
	code, page = w.Call(head, http.MethodPut, itemPath, edit)
	if code != http.StatusOK || activityNamed(page, "Environment and Tree Club") == nil {
		t.Errorf("the head renames the club: %d %v", code, page)
	}
	if code, b := w.Call(otherHead, http.MethodPut, itemPath, edit); code != http.StatusForbidden {
		t.Errorf("another school's head may not change it: %d %v", code, b)
	}
	if code, b := w.Call(head, http.MethodPut, fmt.Sprintf("%s%d/", path, 0), edit); code != http.StatusNotFound {
		t.Errorf("an activity that does not exist: %d %v", code, b)
	}

	// Once the patron places the learner, only the classmate belongs to nothing.
	if code, b := w.Call(patron, http.MethodPost, fmt.Sprintf("/api/v1/co-curricular/%d/members/", activity), map[string]any{"learner_id": learner}); code != http.StatusCreated {
		t.Fatalf("the patron places a learner: %d %v", code, b)
	}
	_, page = w.Call(head, http.MethodGet, path, nil)
	if unplaced := ids(list(page, "unplaced")); slices.Contains(unplaced, learner) || !slices.Contains(unplaced, classmate) {
		t.Errorf("the programme shows who belongs to no activity: %v", unplaced)
	}
	if got := activityNamed(page, "Environment and Tree Club"); got == nil || got["members_count"] != float64(1) {
		t.Errorf("the club counts its member: %v", got)
	}

	code, page = w.Call(head, http.MethodDelete, itemPath, nil)
	if code != http.StatusOK || activityNamed(page, "Environment and Tree Club") != nil {
		t.Errorf("the head takes the club off the programme: %d %v", code, page)
	}
	if code, b := w.Call(patron, http.MethodGet, fmt.Sprintf("/api/v1/co-curricular/%d/", activity), nil); code != http.StatusNotFound {
		t.Errorf("an archived activity is closed to its patron: %d %v", code, b)
	}
}

// The patron keeps the activity in Teach › Class spaces: its members, who came to each meeting, and once a term each
// member's record on the guideline's eight areas in its own words, with a comment. Nothing is a score or a grade.
func TestAPatronKeepsAttendanceAndTheTermsRecord(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Patron")
	head := w.Person("teacher", "headteacher", school)
	patron := w.Person("teacher", "class_teacher", school)
	colleague := w.Person("teacher", "subject_teacher", school)
	learner := w.Person("student", "student", school)
	inClass(t, w, learner, "S1")
	s3 := w.Person("student", "student", school)
	inClass(t, w, s3, "S3")
	outsider := w.Person("student", "student", w.School("Elsewhere"))
	inClass(t, w, outsider, "S1")
	term := w.Term(school)
	otherTerm := w.Term(w.School("Other term"))

	_, page := w.Call(head, http.MethodPost, fmt.Sprintf("/api/v1/schools/%d/co-curricular/", school), club(w, patron))
	activity := int64(activityNamed(page, "Environment Club")["id"].(float64))
	base := fmt.Sprintf("/api/v1/co-curricular/%d/", activity)
	// Each is told once: a patron when they are named, not when the club is saved again.
	told := func(when string, who int64, want int) {
		t.Helper()
		if n := w.Notes(who, "school"); n != want {
			t.Errorf("%s: told %d times, want %d", when, n, want)
		}
	}
	programme := fmt.Sprintf("/api/v1/schools/%d/co-curricular/%d/", school, activity)
	told("named patron", patron, 1)
	w.Call(head, http.MethodPut, programme, club(w, patron, colleague))
	told("still a patron", patron, 1)
	told("named beside them", colleague, 1)
	w.Call(head, http.MethodPut, programme, club(w, patron))

	code, mine := w.Call(patron, http.MethodGet, "/api/v1/teacher/co-curricular/", nil)
	if code != http.StatusOK || !slices.Contains(ids(list(mine, "activities")), activity) {
		t.Fatalf("the patron's activities: %d %v", code, mine)
	}
	if _, theirs := w.Call(colleague, http.MethodGet, "/api/v1/teacher/co-curricular/", nil); len(list(theirs, "activities")) != 0 {
		t.Errorf("a colleague who is no patron has none: %v", theirs)
	}

	code, detail := w.Call(patron, http.MethodGet, base, nil)
	if code != http.StatusOK {
		t.Fatalf("the patron opens the club: %d %v", code, detail)
	}
	if detail["term_id"] != float64(term) {
		t.Errorf("the school's active term is chosen: %v", detail["term_id"])
	}
	if areas := list(detail, "areas"); len(areas) != 8 {
		t.Errorf("the record's eight areas: %v", detail["areas"])
	}
	if candidates := ids(list(detail, "candidates")); !slices.Contains(candidates, learner) || slices.Contains(candidates, s3) || slices.Contains(candidates, outsider) {
		t.Errorf("the learners who may join are the school's, in its open classes: %v", candidates)
	}
	if code, b := w.Call(head, http.MethodGet, base, nil); code != http.StatusOK {
		t.Errorf("the head opens it too: %d %v", code, b)
	}
	for name, user := range map[string]int64{"a colleague": colleague, "a learner": learner} {
		if code, b := w.Call(user, http.MethodGet, base, nil); code != http.StatusForbidden {
			t.Errorf("%s may not open it: %d %v", name, code, b)
		}
	}

	join := func(who int64) (int, map[string]any) {
		return w.Call(patron, http.MethodPost, base+"members/", map[string]any{"learner_id": who})
	}
	if code, b := join(learner); code != http.StatusCreated {
		t.Fatalf("the patron places a learner: %d %v", code, b)
	}
	told("placed in the club", learner, 1)
	for name, who := range map[string]int64{"a learner in a class it is not open to": s3, "another school's learner": outsider, "a member again": learner, "a teacher": colleague} {
		if code, b := join(who); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	if code, b := w.Call(colleague, http.MethodPost, base+"members/", map[string]any{"learner_id": learner}); code != http.StatusForbidden {
		t.Errorf("a colleague may not place learners: %d %v", code, b)
	}

	meeting := map[string]any{"date": "2026-11-04", "note": "Planting at the school gate", "present_ids": []int64{learner}}
	code, detail = w.Call(patron, http.MethodPost, base+"meetings/", meeting)
	if code != http.StatusCreated {
		t.Fatalf("the patron takes a meeting's attendance: %d %v", code, detail)
	}
	meetings := list(detail, "meetings")
	if len(meetings) != 1 || meetings[0]["note"] != "Planting at the school gate" || fmt.Sprint(meetings[0]["present_ids"]) != fmt.Sprintf("[%d]", learner) {
		t.Errorf("the meeting and who came: %v", meetings)
	}
	if members := list(detail, "members"); len(members) != 1 || members[0]["meetings_attended"] != float64(1) {
		t.Errorf("the member came to one meeting: %v", members)
	}
	if code, b := w.Call(patron, http.MethodPost, base+"meetings/", meeting); code != http.StatusBadRequest {
		t.Errorf("a second meeting on the same day is refused: %d %v", code, b)
	}
	if code, b := w.Call(patron, http.MethodPost, base+"meetings/", map[string]any{"date": "2026-11-11", "present_ids": []int64{s3}}); code != http.StatusBadRequest {
		t.Errorf("only members are marked present: %d %v", code, b)
	}
	tomorrow := time.Now().AddDate(0, 0, 2).Format(time.DateOnly)
	if code, b := w.Call(patron, http.MethodPost, base+"meetings/", map[string]any{"date": tomorrow, "present_ids": []int64{learner}}); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(b["detail"]), "hasn't happened yet") {
		t.Errorf("attendance is not taken before the meeting: %d %v", code, b)
	}
	meetingPath := fmt.Sprintf("%smeetings/%d/", base, int64(meetings[0]["id"].(float64)))
	code, detail = w.Call(patron, http.MethodPut, meetingPath, map[string]any{"date": "2026-11-04", "note": "Planting", "present_ids": []int64{}})
	if code != http.StatusOK || fmt.Sprint(list(detail, "meetings")[0]["present_ids"]) != "[]" {
		t.Errorf("the patron corrects who came: %d %v", code, detail)
	}

	record := map[string]any{
		"term_id": term, "attendance": "excellent", "participation": "active", "interest": "high",
		"teamwork": "satisfactory", "initiative": "occasionally", "skills": "good", "conduct": "exemplary",
		"comment": "Led the planting of ten trees and kept the nursery bed watered.",
	}
	recordPath := fmt.Sprintf("%srecords/%d/", base, learner)
	code, detail = w.Call(patron, http.MethodPut, recordPath, record)
	if code != http.StatusOK {
		t.Fatalf("the patron writes the term's record: %d %v", code, detail)
	}
	w.Call(patron, http.MethodPut, recordPath, record)
	told("the term's record written and corrected", learner, 2)
	// A closed term's records stay as they are (audit A70).
	for closed, want := range map[string]int{"now()": http.StatusConflict, "NULL": http.StatusOK} {
		if _, err := w.Pool.Exec(t.Context(), `UPDATE scheduling_academicterm SET closed_at = `+closed+` WHERE id = $1`, term); err != nil {
			t.Fatal(err)
		}
		if code, body := w.Call(patron, http.MethodPut, recordPath, record); code != want {
			t.Errorf("a record with the term closed %s: %d %v", closed, code, body)
		}
	}
	if _, err := w.Pool.Exec(t.Context(), `UPDATE scheduling_academicterm SET closed_at = NULL WHERE id = $1`, term); err != nil {
		t.Fatal(err)
	}
	members := list(detail, "members")
	if len(members) != 1 {
		t.Fatalf("one member: %v", members)
	}
	got, _ := members[0]["record"].(map[string]any)
	var keys []string
	for k := range got {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	want := []string{"assessed_at", "assessed_by", "attendance", "comment", "conduct", "initiative", "interest", "leadership", "participation", "skills", "teamwork"}
	if !slices.Equal(keys, want) {
		t.Errorf("the record holds the eight areas in words and a comment, never a score: %v", keys)
	}
	if got["attendance"] != "excellent" || got["leadership"] != nil || got["comment"] != record["comment"] || got["assessed_by"] == "" {
		t.Errorf("what the patron wrote, with leadership left out: %v", got)
	}

	for name, change := range map[string]func(map[string]any){
		"a score":                       func(m map[string]any) { m["attendance"] = "8" },
		"a word from another area":      func(m map[string]any) { m["interest"] = "exemplary" },
		"an area left out":              func(m map[string]any) { delete(m, "conduct") },
		"another school's term":         func(m map[string]any) { m["term_id"] = otherTerm },
		"a comment over 600 characters": func(m map[string]any) { m["comment"] = strings.Repeat("x", 601) },
	} {
		in := map[string]any{}
		for k, v := range record {
			in[k] = v
		}
		change(in)
		if code, b := w.Call(patron, http.MethodPut, recordPath, in); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	if code, b := w.Call(patron, http.MethodPut, fmt.Sprintf("%srecords/%d/", base, s3), record); code != http.StatusBadRequest {
		t.Errorf("a record for a learner who is no member is refused: %d %v", code, b)
	}
	record["leadership"] = "developing"
	if _, detail = w.Call(patron, http.MethodPut, recordPath, record); list(detail, "members")[0]["record"].(map[string]any)["leadership"] != "developing" {
		t.Errorf("the record is rewritten in place: %v", detail["members"])
	}

	if code, b := w.Call(patron, http.MethodDelete, fmt.Sprintf("%smembers/%d/", base, learner), nil); code != http.StatusOK || len(list(b, "members")) != 0 {
		t.Errorf("the patron takes a learner off the club: %d %v", code, b)
	}
}

// A roster takes community work in turns, and a field visit holds its preparation, the parents' consent and the
// reflection afterwards (guideline pp. 9–11).
func TestRostersAndFieldVisits(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Visits")
	head := w.Person("teacher", "headteacher", school)
	patron := w.Person("teacher", "subject_teacher", school)
	learner := w.Person("student", "student", school)
	inClass(t, w, learner, "S2")
	other := w.Person("student", "student", school)
	inClass(t, w, other, "S2")
	path := fmt.Sprintf("/api/v1/schools/%d/co-curricular/", school)

	add := func(kind, name string) int64 {
		in := map[string]any{"kind": kind, "name": name, "class_level_ids": []int64{}, "patron_ids": []int64{patron}}
		code, page := w.Call(head, http.MethodPost, path, in)
		if code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", name, code, page)
		}
		id := int64(activityNamed(page, name)["id"].(float64))
		if code, b := w.Call(patron, http.MethodPost, fmt.Sprintf("/api/v1/co-curricular/%d/members/", id), map[string]any{"learner_id": learner}); code != http.StatusCreated {
			t.Fatalf("join %s: %d %v", name, code, b)
		}
		return id
	}
	community := add("community_work", "Compound cleaning")
	visit := add("field_visit", "Visit to Namanve forest")
	sports := add("games_sports", "Football")

	turn := map[string]any{"date": "2026-11-06", "duty": "Sweep the dining hall", "learner_ids": []int64{learner}}
	code, detail := w.Call(patron, http.MethodPost, fmt.Sprintf("/api/v1/co-curricular/%d/turns/", community), turn)
	if code != http.StatusCreated {
		t.Fatalf("the patron adds a turn to the roster: %d %v", code, detail)
	}
	turns := list(detail, "turns")
	if len(turns) != 1 || turns[0]["duty"] != "Sweep the dining hall" || len(list(turns[0], "learners")) != 1 {
		t.Errorf("the turn, its duty and whose turn it is: %v", turns)
	}
	if code, b := w.Call(patron, http.MethodPost, fmt.Sprintf("/api/v1/co-curricular/%d/turns/", community), map[string]any{"date": "2026-11-13", "duty": "Slash the field", "learner_ids": []int64{other}}); code != http.StatusBadRequest {
		t.Errorf("only members take turns: %d %v", code, b)
	}
	if code, b := w.Call(patron, http.MethodPost, fmt.Sprintf("/api/v1/co-curricular/%d/turns/", sports), turn); code != http.StatusBadRequest {
		t.Errorf("football keeps no roster: %d %v", code, b)
	}
	turnPath := fmt.Sprintf("/api/v1/co-curricular/%d/turns/%d/", community, int64(turns[0]["id"].(float64)))
	if code, b := w.Call(patron, http.MethodDelete, turnPath, nil); code != http.StatusOK || len(list(b, "turns")) != 0 {
		t.Errorf("the patron removes a turn: %d %v", code, b)
	}

	prep := map[string]any{
		"site": "Namanve Central Forest Reserve", "visit_date": "2026-11-20", "tasks": "Name five trees and what each is used for.",
		"tools": "Notebooks, pencils, a camera", "safety_rules": "Stay with your group; no one leaves the path.", "reflection": "",
	}
	code, detail = w.Call(patron, http.MethodPut, fmt.Sprintf("/api/v1/co-curricular/%d/visit/", visit), prep)
	if code != http.StatusOK {
		t.Fatalf("the patron prepares the visit: %d %v", code, detail)
	}
	v, _ := detail["visit"].(map[string]any)
	if v["site"] != prep["site"] || v["visit_date"] != "2026-11-20" || v["safety_rules"] != prep["safety_rules"] {
		t.Errorf("the visit's preparation: %v", v)
	}
	if code, b := w.Call(patron, http.MethodPut, fmt.Sprintf("/api/v1/co-curricular/%d/visit/", sports), prep); code != http.StatusBadRequest {
		t.Errorf("only a field visit is prepared as one: %d %v", code, b)
	}

	consentPath := fmt.Sprintf("/api/v1/co-curricular/%d/members/%d/consent/", visit, learner)
	code, detail = w.Call(patron, http.MethodPut, consentPath, map[string]any{"consent": true})
	if code != http.StatusOK || list(detail, "members")[0]["consent"] != true {
		t.Errorf("the patron records the parent's consent: %d %v", code, detail)
	}
	if code, b := w.Call(patron, http.MethodPut, fmt.Sprintf("/api/v1/co-curricular/%d/members/%d/consent/", sports, learner), map[string]any{"consent": true}); code != http.StatusBadRequest {
		t.Errorf("consent is kept for field visits only: %d %v", code, b)
	}
}
