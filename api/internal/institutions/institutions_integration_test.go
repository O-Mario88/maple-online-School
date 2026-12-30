package institutions

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	schoolsURL     = "/api/v1/institutions/"
	membershipsURL = "/api/v1/institution-memberships/"
)

// sentInvites records invitations instead of emailing them.
type sentInvites struct{ got []Invitee }

func (s *sentInvites) SendInvite(_ context.Context, who Invitee, school, role string) {
	s.got = append(s.got, who)
}

var invites *sentInvites

func newWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	invites = &sentInvites{}
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser, invites).Mount(r)
	w.Router = r
	return w
}

// track makes sure rows this test created through the API are cleaned up.
func track(t *testing.T, w *testkit.World, school int64, emails ...string) {
	t.Cleanup(func() {
		ctx := context.Background()
		for _, e := range emails {
			_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionmembership WHERE user_id IN (SELECT id FROM accounts_user WHERE email = $1)`, e)
			_, _ = w.Pool.Exec(ctx, `DELETE FROM accounts_user WHERE email = $1`, e)
		}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionmembership WHERE institution_id = $1`, school)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institution WHERE id = $1`, school)
	})
}

func results(page map[string]any) []any {
	r, _ := page["results"].([]any)
	return r
}

func TestSchoolSetupAndInvitations(t *testing.T) {
	w := newWorld(t)
	founder := w.Person("institution", "", 0)
	existing := w.Person("student", "", 0)

	code, school := w.Call(founder, http.MethodPost, schoolsURL, map[string]any{"name": "Kampala Hill School", "country_code": "UG", "school_level": "secondary"})
	if code != http.StatusCreated {
		t.Fatalf("create school: %d %v", code, school)
	}
	id := testkit.ID(school)
	newEmail := fmt.Sprintf("new.teacher.%d@invite.test", id)
	track(t, w, id, newEmail)
	// A founder's school starts unverified (D4); Maple verifies it before it can invite.
	admin := w.Person("admin", "", 0)
	if code, _ := w.Call(admin, http.MethodPost, fmt.Sprintf("%s%d/verify/", schoolsURL, id), nil); code != http.StatusOK {
		t.Fatalf("admin verifies school: %d", code)
	}

	if _, mine := w.Call(founder, http.MethodGet, schoolsURL, nil); !testkit.Contains(testkit.IDs(mine), id) {
		t.Fatalf("founder should see their school: %v", mine)
	}

	var existingEmail string
	_ = w.Pool.QueryRow(context.Background(), `SELECT email FROM accounts_user WHERE id = $1`, existing).Scan(&existingEmail)
	code, invited := w.Call(founder, http.MethodPost, fmt.Sprintf("%s%d/bulk_invite/", schoolsURL, id), map[string]any{
		"emails": []string{newEmail, existingEmail}, "role": "class_teacher",
	})
	if code != http.StatusOK || invited["invited"] != float64(2) || invited["detail"] != "Invited 2 people as class teachers." {
		t.Fatalf("bulk invite: %d %v", code, invited)
	}
	if len(invites.got) != 2 {
		t.Fatalf("each person gets an invitation email: %v", invites.got)
	}
	for _, who := range invites.got {
		if who.New != (who.Email == newEmail) {
			t.Errorf("only the new address needs a password: %+v", who)
		}
	}

	// The existing person sees a pending invitation and accepts it.
	// T-04 (LP-004): A school leader cannot flip a pending invitation to active without the invitee's own accept,
	// and the invitee receives an in-app notification.
	if n := w.Notes(existing, "school_invite"); n != 1 {
		t.Errorf("invitee should get one school_invite notification, got %d", n)
	}
	_, list := w.Call(existing, http.MethodGet, membershipsURL, nil)
	rows := results(list)
	if len(rows) != 1 || rows[0].(map[string]any)["status"] != "pending" {
		t.Fatalf("invitee should see one pending invitation: %v", list)
	}
	mid := int64(rows[0].(map[string]any)["id"].(float64))
	if code, body := w.Call(founder, http.MethodPatch, fmt.Sprintf("%s%d/", membershipsURL, mid), map[string]any{"status": "active"}); code != http.StatusForbidden {
		t.Errorf("leader activating pending invitation without invitee consent: want 403, got %d %v", code, body)
	}
	if code, _ := w.Call(existing, http.MethodPost, fmt.Sprintf("%s%d/accept/", membershipsURL, mid), nil); code != http.StatusOK {
		t.Fatalf("accept: %d", code)
	}
	if _, mine := w.Call(existing, http.MethodGet, schoolsURL, nil); !testkit.Contains(testkit.IDs(mine), id) {
		t.Fatalf("after accepting, the school should be listed: %v", mine)
	}

	// A teacher can't invite or see the rest of the staff list.
	if code, _ := w.Call(existing, http.MethodPost, fmt.Sprintf("%s%d/bulk_invite/", schoolsURL, id), map[string]any{"emails": []string{"x@y.z"}, "role": "student"}); code != http.StatusForbidden {
		t.Errorf("teacher inviting: want 403, got %d", code)
	}
	if _, staff := w.Call(existing, http.MethodGet, membershipsURL, nil); len(results(staff)) != 1 {
		t.Errorf("teacher should only see their own membership, got %v", staff)
	}
	_, all := w.Call(founder, http.MethodGet, membershipsURL, nil)
	if len(results(all)) != 3 {
		t.Errorf("the head should see all 3 memberships, got %v", all)
	}

	// The head suspends the teacher; the last leader can't be removed.
	if code, _ := w.Call(founder, http.MethodPatch, fmt.Sprintf("%s%d/", membershipsURL, mid), map[string]any{"status": "suspended"}); code != http.StatusOK {
		t.Errorf("suspend: %d", code)
	}
	var headMembership int64
	for _, r := range results(all) {
		row := r.(map[string]any)
		if row["role"] == "headteacher" {
			headMembership = int64(row["id"].(float64))
		}
	}
	if code, body := w.Call(founder, http.MethodPatch, fmt.Sprintf("%s%d/", membershipsURL, headMembership), map[string]any{"status": "suspended"}); code != http.StatusConflict {
		t.Errorf("suspending the last leader: want 409, got %d %v", code, body)
	}
}

func TestStudentsCannotCreateSchools(t *testing.T) {
	w := newWorld(t)
	student := w.Person("student", "", 0)
	if code, _ := w.Call(student, http.MethodPost, schoolsURL, map[string]any{"name": "Mine", "country_code": "UG"}); code != http.StatusForbidden {
		t.Fatalf("want 403, got %d", code)
	}
}

// verifiedAt reports whether a row of table (accounts_user or institutions_institution) is verified.
func verifiedAt(t *testing.T, w *testkit.World, table string, id int64) bool {
	t.Helper()
	var ok bool
	if err := w.Pool.QueryRow(t.Context(), `SELECT verified_at IS NOT NULL FROM `+table+` WHERE id = $1`, id).Scan(&ok); err != nil {
		t.Fatalf("read %s %d verified_at: %v", table, id, err)
	}
	return ok
}

// D4: only Maple vouches for a school. A founder's new school starts unverified; a school Maple's own
// team creates, and a person a verified school invites, start verified.
func TestNewSchoolsAndInviteesStartVerifiedOnlyWhenVouchedFor(t *testing.T) {
	w := newWorld(t)
	founder := w.Person("institution", "", 0)
	admin := w.Person("admin", "", 0)

	code, made := w.Call(founder, http.MethodPost, schoolsURL, map[string]any{"name": "Founder School", "country_code": "UG", "school_level": "primary"})
	if code != http.StatusCreated {
		t.Fatalf("founder creates school: %d %v", code, made)
	}
	founderSchool := testkit.ID(made)
	invitee := fmt.Sprintf("vouched.%d@invite.test", founderSchool)
	track(t, w, founderSchool, invitee)
	if verifiedAt(t, w, "institutions_institution", founderSchool) {
		t.Errorf("a founder's new school must start unverified")
	}
	// Both sides are told that a check is waiting, and Maple's notice opens the founder it is made from (audit J01a).
	if n := w.Notes(founder, "school_awaiting_check"); n != 1 {
		t.Errorf("the founder is told their school is being checked: %d notices", n)
	}
	var link string
	if err := w.Pool.QueryRow(t.Context(), `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = 'school_to_check'`, admin).Scan(&link); err != nil || link != fmt.Sprintf("/command/growth?user=%d", founder) {
		t.Errorf("Maple is asked to check the school: %q %v", link, err)
	}
	inviteURL := fmt.Sprintf("%s%d/bulk_invite/", schoolsURL, founderSchool)
	if code, body := w.Call(founder, http.MethodPost, inviteURL, map[string]any{"emails": []string{invitee}, "role": "class_teacher"}); code != http.StatusForbidden || body["detail"] != SchoolBeingChecked {
		t.Errorf("an unverified new school must not invite, and is told why: got %d %v", code, body)
	}

	code, made = w.Call(admin, http.MethodPost, schoolsURL, map[string]any{"name": "Maple Team School", "country_code": "UG", "school_level": "primary"})
	if code != http.StatusCreated {
		t.Fatalf("admin creates school: %d %v", code, made)
	}
	adminSchool := testkit.ID(made)
	track(t, w, adminSchool)
	if !verifiedAt(t, w, "institutions_institution", adminSchool) {
		t.Errorf("a school Maple's team creates starts verified")
	}
	if n := w.Notes(admin, "school_to_check"); n != 1 {
		t.Errorf("a school Maple's team creates has nothing left to check: %d notices", n)
	}

	if code, _ := w.Call(admin, http.MethodPost, fmt.Sprintf("%s%d/verify/", schoolsURL, founderSchool), nil); code != http.StatusOK {
		t.Fatalf("admin verifies founder school: %d", code)
	}
	if code, _ := w.Call(founder, http.MethodPost, inviteURL, map[string]any{"emails": []string{invitee}, "role": "class_teacher"}); code != http.StatusOK {
		t.Fatalf("verified school invites: %d", code)
	}
	var user int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM accounts_user WHERE email = $1`, invitee).Scan(&user); err != nil {
		t.Fatalf("find invitee: %v", err)
	}
	if !verifiedAt(t, w, "accounts_user", user) {
		t.Errorf("a person a verified school invites starts verified")
	}
}

func TestUnverifiedFounderAndSchoolRequireVerification(t *testing.T) {
	w := newWorld(t)
	founder := w.Person("institution", "", 0)
	admin := w.Person("admin", "", 0)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE accounts_user SET verified_at = NULL WHERE id = $1`, founder); err != nil {
		t.Fatalf("unverify founder: %v", err)
	}

	if code, _ := w.Call(founder, http.MethodPost, schoolsURL, map[string]any{"name": "Unverified School", "country_code": "UG", "school_level": "secondary"}); code != http.StatusForbidden {
		t.Fatalf("unverified founder must not create school: got %d", code)
	}
	if code, _ := w.Call(founder, http.MethodPost, fmt.Sprintf("/api/v1/accounts/%d/verify/", founder), nil); code != http.StatusForbidden {
		t.Fatalf("non-admin must not verify account: got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, fmt.Sprintf("/api/v1/accounts/%d/verify/", founder), nil); code != http.StatusOK {
		t.Fatalf("admin verifies founder: got %d", code)
	}
	var by int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT verified_by FROM accounts_user WHERE id = $1`, founder).Scan(&by); err != nil || by != admin {
		t.Errorf("the account records who verified it: got %d (err %v), want %d", by, err, admin)
	}
	// An ID that doesn't exist is not reported as verified.
	for _, url := range []string{"/api/v1/accounts/999999999/verify/", "/api/v1/institutions/999999999/verify/"} {
		if code, _ := w.Call(admin, http.MethodPost, url, nil); code != http.StatusNotFound {
			t.Errorf("%s: want 404, got %d", url, code)
		}
	}

	code, created := w.Call(founder, http.MethodPost, schoolsURL, map[string]any{"name": "Verified Founder School", "country_code": "UG", "school_level": "secondary"})
	if code != http.StatusCreated {
		t.Fatalf("verified founder creates school: %d %v", code, created)
	}
	schoolID := testkit.ID(created)
	track(t, w, schoolID, "t1@maple.test")

	// An unverified school cannot invite members until verified by Maple admin.
	if _, err := w.Pool.Exec(t.Context(), `UPDATE institutions_institution SET verified_at = NULL WHERE id = $1`, schoolID); err != nil {
		t.Fatalf("unverify school: %v", err)
	}
	inviteURL := fmt.Sprintf("/api/v1/institutions/%d/bulk_invite/", schoolID)
	if code, _ := w.Call(founder, http.MethodPost, inviteURL, map[string]any{"emails": []string{"t1@maple.test"}, "role": "class_teacher"}); code != http.StatusForbidden {
		t.Fatalf("unverified school must not invite members: got %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, fmt.Sprintf("/api/v1/institutions/%d/verify/", schoolID), nil); code != http.StatusOK {
		t.Fatalf("admin verifies school: got %d", code)
	}
	if code, _ := w.Call(founder, http.MethodPost, inviteURL, map[string]any{"emails": []string{"t1@maple.test"}, "role": "class_teacher"}); code != http.StatusOK {
		t.Fatalf("verified school invites members: got %d", code)
	}
}

// Someone who already has an account answers a school's invitation from their invitations page: the notice opens it,
// and they may decline as well as accept. Only the invitee answers, and only once.
func TestAnInviteeWithAnAccountAcceptsOrDeclinesFromTheirInvitations(t *testing.T) {
	w := newWorld(t)
	school := w.School("Invitations Page School")
	head := w.Person("institution", "headteacher", school)
	accepter, decliner := w.Person("teacher", "", 0), w.Person("teacher", "", 0)
	emails := []string{}
	for _, who := range []int64{accepter, decliner} {
		var email string
		if err := w.Pool.QueryRow(context.Background(), `SELECT email FROM accounts_user WHERE id = $1`, who).Scan(&email); err != nil {
			t.Fatal(err)
		}
		emails = append(emails, email)
	}
	if code, body := w.Call(head, http.MethodPost, fmt.Sprintf("%s%d/bulk_invite/", schoolsURL, school), map[string]any{"emails": emails, "role": "class_teacher"}); code != http.StatusOK {
		t.Fatalf("invite: %d %v", code, body)
	}
	var link string
	if err := w.Pool.QueryRow(context.Background(), `SELECT link FROM inbox_notifications WHERE user_id = $1 AND kind = 'school_invite'`, accepter).Scan(&link); err != nil || link != "/invitations" {
		t.Errorf("the invitation notice opens the invitations page: %q %v", link, err)
	}
	mine := func(who int64) int64 {
		_, list := w.Call(who, http.MethodGet, membershipsURL, nil)
		rows := results(list)
		if len(rows) != 1 {
			t.Fatalf("one invitation each: %v", list)
		}
		return int64(rows[0].(map[string]any)["id"].(float64))
	}
	accepted, declined := mine(accepter), mine(decliner)

	if code, _ := w.Call(accepter, http.MethodPost, fmt.Sprintf("%s%d/decline/", membershipsURL, declined), nil); code != http.StatusNotFound {
		t.Errorf("only the invitee may decline: want 404, got %d", code)
	}
	if code, body := w.Call(decliner, http.MethodPost, fmt.Sprintf("%s%d/decline/", membershipsURL, declined), nil); code != http.StatusOK {
		t.Fatalf("decline: %d %v", code, body)
	}
	if code, _ := w.Call(decliner, http.MethodPost, fmt.Sprintf("%s%d/accept/", membershipsURL, declined), nil); code != http.StatusNotFound {
		t.Errorf("a declined invitation can't be accepted later: want 404, got %d", code)
	}
	if code, _ := w.Call(head, http.MethodPatch, fmt.Sprintf("%s%d/", membershipsURL, declined), map[string]any{"status": "active"}); code != http.StatusForbidden {
		t.Errorf("the school can't make a declined invitation active: want 403, got %d", code)
	}
	if code, _ := w.Call(head, http.MethodPost, fmt.Sprintf("%s%d/bulk_invite/", schoolsURL, school), map[string]any{"emails": emails[1:], "role": "class_teacher"}); code != http.StatusOK {
		t.Fatalf("invite again: %d", code)
	}
	if again := mine(decliner); again != declined {
		t.Errorf("inviting again reopens the same invitation: %d, want %d", again, declined)
	}
	_, reopened := w.Call(decliner, http.MethodGet, membershipsURL, nil)
	if st := results(reopened)[0].(map[string]any)["status"]; st != "pending" {
		t.Errorf("a new invitation after declining waits for an answer again: %v", st)
	}
	if code, _ := w.Call(accepter, http.MethodPost, fmt.Sprintf("%s%d/accept/", membershipsURL, accepted), nil); code != http.StatusOK {
		t.Fatalf("accept: %d", code)
	}
	if code, _ := w.Call(accepter, http.MethodPost, fmt.Sprintf("%s%d/decline/", membershipsURL, accepted), nil); code != http.StatusNotFound {
		t.Errorf("an accepted invitation can't be declined: want 404, got %d", code)
	}
	if _, theirs := w.Call(decliner, http.MethodGet, schoolsURL, nil); testkit.Contains(testkit.IDs(theirs), school) {
		t.Errorf("declining keeps them out of the school: %v", theirs)
	}
	if _, theirs := w.Call(accepter, http.MethodGet, schoolsURL, nil); !testkit.Contains(testkit.IDs(theirs), school) {
		t.Errorf("accepting puts them in the school: %v", theirs)
	}
}
