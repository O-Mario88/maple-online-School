package offline

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const (
	base      = "/api/v1/offline/"
	itemsURL  = "/api/v1/library/items/"
	premiumID = "test-offline-premium"
	proID     = "test-offline-pro"
)

var pdf = []byte("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n")

type world struct {
	w       *testkit.World
	q       *dbgen.Queries
	pub     ed25519.PublicKey
	school  int64
	teacher int64
}

func newWorld(t *testing.T, enabled bool) world {
	w := testkit.New(t)
	pub, key, _ := ed25519.GenerateKey(rand.Reader)
	r := chi.NewRouter()
	library.NewHandler(library.NewPostgresStore(w.Pool), w.Auth.RequireUser, library.Files{Blobs: media.DiskBlobs{Dir: t.TempDir()}, Links: library.FileSigner([]byte("offline-test-key"))}).Mount(r)
	NewHandler(NewPostgresStore(w.Pool), access.NewPostgresStore(w.Pool), library.NewPostgresStore(w.Pool), w.Auth.RequireUser, Settings{Enabled: enabled, Key: key}).Mount(r)
	w.Router = r
	q := dbgen.New(w.Pool)
	for i, p := range []dbgen.UpsertAccessPlanParams{
		{ID: proID, Payer: "learner", Name: "Pro", Tier: pgtype.Text{String: "pro", Valid: true}, MonthlyMinor: 90000, Currency: "UGX"},
		{ID: premiumID, Payer: "learner", Name: "Premium", Tier: pgtype.Text{String: "premium", Valid: true}, MonthlyMinor: 150000, Currency: "UGX"},
	} {
		p.Position = int32(-200 + i)
		p.Features = []string{"Everything open"}
		if err := q.UpsertAccessPlan(context.Background(), p); err != nil {
			t.Fatal(err)
		}
	}
	s := world{w: w, q: q, pub: pub, school: w.School("Offline School")}
	s.teacher = w.Person("teacher", "subject_teacher", s.school)
	// Registered after testkit's own cleanup, so it runs first: the books and plans go before the people.
	t.Cleanup(func() {
		ctx := context.Background()
		items := `(SELECT id FROM resources_contentitem WHERE uploaded_by_id = $1)`
		for _, stmt := range []string{
			`DELETE FROM resources_contentengagement WHERE content_item_id IN ` + items,
			`DELETE FROM resources_contentauditlog WHERE content_item_id IN ` + items,
			`DELETE FROM resources_contentvisibilityrule WHERE content_item_id IN ` + items,
			`DELETE FROM resources_contentitem WHERE uploaded_by_id = $1`,
		} {
			_, _ = w.Pool.Exec(ctx, stmt, s.teacher)
		}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_subscriptions WHERE plan_id LIKE 'test-offline-%'`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM access_plans WHERE id LIKE 'test-offline-%'`)
	})
	return s
}

// learner is a learner at the school on a plan paid to a day (no plan: their free month).
func (s world) learner(t *testing.T, plan, tier string, paidUntil time.Time) int64 {
	t.Helper()
	id := s.w.Person("student", "student", s.school)
	if plan == "" {
		return id
	}
	err := s.q.UpsertPersonSubscription(context.Background(), dbgen.UpsertPersonSubscriptionParams{
		Payer: "learner", UserID: pgtype.Int8{Int64: id, Valid: true}, TrialStart: pgtype.Date{Time: time.Now().AddDate(0, -2, 0), Valid: true},
		PlanID: pgtype.Text{String: plan, Valid: true}, PaidUntil: pgtype.Date{Time: paidUntil, Valid: true}, Tier: pgtype.Text{String: tier, Valid: true},
	})
	if err != nil {
		t.Fatal(err)
	}
	return id
}

// book is a book at the school, with a PDF Maple holds unless withFile is false.
func (s world) book(t *testing.T, title string, withFile bool) string {
	t.Helper()
	body := map[string]any{"title": title, "content_type": "textbook", "visibility_scope": "institution", "owner_institution": s.school}
	// A school's library item is placed on the curriculum (docs/curriculum-cbc.md 6c): S1 Biology, a supplementary topic.
	var class, subject int64
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT sc.class_level_id, sc.subject_id FROM curriculum_subjectcombination sc
		JOIN curriculum_classlevel cl ON cl.id = sc.class_level_id JOIN curriculum_subject sub ON sub.id = sc.subject_id
		WHERE cl.name = 'S1' AND sub.code = 'BIO' ORDER BY sc.id LIMIT 1`).Scan(&class, &subject); err != nil {
		t.Fatal(err)
	}
	body["class_level"], body["subject"], body["supplementary_topic"] = class, subject, "Reading for the offline test"
	if !withFile {
		body["external_url"] = "https://example.org/page"
	}
	code, item := s.w.Call(s.teacher, http.MethodPost, itemsURL, body)
	if code != http.StatusCreated {
		t.Fatalf("add a book: %d %v", code, item)
	}
	id, _ := item["id"].(string)
	if withFile {
		req := httptest.NewRequest(http.MethodPut, itemsURL+id+"/file/", bytes.NewReader(pdf))
		req.Header.Set("Content-Type", "application/pdf")
		if code, res := s.w.Raw(s.teacher, req); code != http.StatusOK {
			t.Fatalf("upload: %d %s", code, res)
		}
	}
	return id
}

func deviceKey() string {
	k := make([]byte, 32)
	_, _ = rand.Read(k)
	return base64.StdEncoding.EncodeToString(k)
}

func register(s world, user int64, name string) (int, map[string]any) {
	return s.w.Call(user, http.MethodPost, base+"devices/", map[string]any{"name": name, "platform": "android", "public_key": deviceKey()})
}

func str(m map[string]any, k string) string { v, _ := m[k].(string); return v }

func at(t *testing.T, m map[string]any, k string) time.Time {
	t.Helper()
	v, err := time.Parse(time.RFC3339Nano, str(m, k))
	if err != nil {
		t.Fatalf("%s is a time: %v", k, m)
	}
	return v
}

// claims are what a licence token says, once its signature checks out.
func claims(t *testing.T, pub ed25519.PublicKey, token string) map[string]any {
	t.Helper()
	body, sig, ok := strings.Cut(token, ".")
	raw, err1 := base64.RawURLEncoding.DecodeString(body)
	signature, err2 := base64.RawURLEncoding.DecodeString(sig)
	if !ok || err1 != nil || err2 != nil || !ed25519.Verify(pub, []byte(body), signature) {
		t.Fatalf("the licence is signed by Maple: %q", token)
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestOnlyPaidPremiumLearnersMaySaveBooksOffline(t *testing.T) {
	s := newWorld(t, true)
	month := time.Now().AddDate(0, 1, 0)
	free := s.learner(t, "", "", time.Time{})
	pro := s.learner(t, proID, "pro", month)
	premium := s.learner(t, premiumID, "premium", month)
	lapsed := s.learner(t, premiumID, "premium", time.Now().AddDate(0, 0, -2))

	for name, who := range map[string]int64{"a learner in their free month": free, "Pro": pro, "Premium that ended": lapsed, "a teacher": s.teacher} {
		code, res := s.w.Call(who, http.MethodGet, base+"status/", nil)
		if code != http.StatusOK || res["enabled"] != true || res["eligible"] != false {
			t.Errorf("%s isn't eligible: %d %v", name, code, res)
		}
		if code, _ := register(s, who, "Phone"); code != http.StatusForbidden {
			t.Errorf("%s can't register a device: %d", name, code)
		}
	}
	code, res := s.w.Call(premium, http.MethodGet, base+"status/", nil)
	if code != http.StatusOK || res["eligible"] != true || res["max_hours"] != float64(168) || res["max_devices"] != float64(3) || res["premium_until"] == nil {
		t.Fatalf("a Premium learner may save offline: %d %v", code, res)
	}
}

func TestAPremiumLearnerSavesABookOfflineForSevenDaysAndRenewsItByHand(t *testing.T) {
	s := newWorld(t, true)
	learner := s.learner(t, premiumID, "premium", time.Now().AddDate(0, 1, 0))
	other := s.learner(t, premiumID, "premium", time.Now().AddDate(0, 1, 0))
	book := s.book(t, "Primary 6 Mathematics", true)
	link := s.book(t, "A web page", false)

	for name, body := range map[string]map[string]any{
		"no name":          {"name": " ", "platform": "android", "public_key": deviceKey()},
		"the web":          {"name": "Laptop", "platform": "web", "public_key": deviceKey()},
		"a key of no size": {"name": "Phone", "platform": "ios", "public_key": base64.StdEncoding.EncodeToString([]byte("short"))},
	} {
		if code, _ := s.w.Call(learner, http.MethodPost, base+"devices/", body); code != http.StatusBadRequest {
			t.Errorf("%s: %d", name, code)
		}
	}
	code, device := register(s, learner, "Amina's phone")
	if code != http.StatusCreated || str(device, "platform") != "android" || str(device, "name") != "Amina's phone" {
		t.Fatalf("register a device: %d %v", code, device)
	}
	_, _ = register(s, learner, "Tablet")
	_, _ = register(s, learner, "Old phone")
	if code, _ := register(s, learner, "A fourth"); code != http.StatusConflict {
		t.Errorf("three devices at most: %d", code)
	}
	deviceID := str(device, "id")

	if code, _ := s.w.Call(learner, http.MethodPost, base+"licenses/", map[string]any{"device": deviceID, "item": link}); code != http.StatusConflict {
		t.Errorf("only a book Maple holds can be saved: %d", code)
	}
	if code, _ := s.w.Call(other, http.MethodPost, base+"licenses/", map[string]any{"device": deviceID, "item": book}); code != http.StatusNotFound {
		t.Errorf("another learner can't use the device: %d", code)
	}
	before := time.Now()
	code, lic := s.w.Call(learner, http.MethodPost, base+"licenses/", map[string]any{"device": deviceID, "item": book})
	if code != http.StatusCreated || str(lic, "state") != "active" {
		t.Fatalf("save a book offline: %d %v", code, lic)
	}
	expires := at(t, lic, "expires_at")
	if expires.Before(before.Add(167*time.Hour)) || expires.After(time.Now().Add(168*time.Hour)) {
		t.Errorf("the licence lasts seven days: %v", expires)
	}
	c := claims(t, s.pub, str(lic, "token"))
	if c["license"] != str(lic, "id") || c["device"] != deviceID || c["item"] != book || c["package"] == "" || c["expires_at"] != str(lic, "expires_at") {
		t.Errorf("the token names the licence, device, book and package: %v", c)
	}

	code, again := s.w.Call(learner, http.MethodPost, base+"licenses/", map[string]any{"device": deviceID, "item": book})
	if code != http.StatusOK || str(again, "id") != str(lic, "id") || !at(t, again, "expires_at").Equal(expires) {
		t.Errorf("saving it again gives the same licence, with no extra days: %d %v", code, again)
	}

	_, _ = s.w.Pool.Exec(context.Background(), `UPDATE offline_licenses SET expires_at = now() - interval '1 hour' WHERE id = $1`, str(lic, "id"))
	_, list := s.w.Call(learner, http.MethodGet, base+"devices/"+deviceID+"/licenses/", nil)
	if rows, _ := list["results"].([]any); len(rows) != 1 || str(rows[0].(map[string]any), "state") != "expired" {
		t.Fatalf("a licence past its time is expired until renewed: %v", list)
	}
	code, renewed := s.w.Call(learner, http.MethodPost, base+"licenses/"+str(lic, "id")+"/renew/", nil)
	if code != http.StatusOK || str(renewed, "state") != "active" || at(t, renewed, "expires_at").Before(time.Now().Add(167*time.Hour)) || renewed["package_changed"] != false {
		t.Fatalf("renew by hand for another seven days, keeping the saved copy: %d %v", code, renewed)
	}
	code, batch := s.w.Call(learner, http.MethodPost, base+"devices/"+deviceID+"/renew/", nil)
	if rows, _ := batch["results"].([]any); code != http.StatusOK || len(rows) != 1 {
		t.Errorf("renew everything on a device in one go: %d %v", code, batch)
	}

	if code, _ := s.w.Call(learner, http.MethodDelete, base+"devices/"+deviceID+"/", nil); code != http.StatusNoContent {
		t.Fatalf("remove a device: %d", code)
	}
	if code, _ := s.w.Call(learner, http.MethodPost, base+"licenses/"+str(lic, "id")+"/renew/", nil); code != http.StatusNotFound {
		t.Errorf("a removed device's licences are revoked: %d", code)
	}
	if code, _ := register(s, learner, "A new phone"); code != http.StatusCreated {
		t.Errorf("removing a device frees its place: %d", code)
	}
}

func TestALicenceEndsWithPremiumAndRenewalNeedsPremium(t *testing.T) {
	s := newWorld(t, true)
	soon := time.Now().In(kampala).AddDate(0, 0, 2)
	learner := s.learner(t, premiumID, "premium", soon)
	book := s.book(t, "Primary 6 Science", true)
	_, device := register(s, learner, "Phone")
	_, lic := s.w.Call(learner, http.MethodPost, base+"licenses/", map[string]any{"device": str(device, "id"), "item": book})
	y, m, d := soon.Date()
	if want := time.Date(y, m, d+1, 0, 0, 0, 0, kampala); !at(t, lic, "expires_at").Equal(want) {
		t.Errorf("the licence ends when Premium does: %v, want %v", lic["expires_at"], want)
	}

	_, _ = s.w.Pool.Exec(context.Background(), `UPDATE access_subscriptions SET paid_until = current_date - 1 WHERE user_id = $1`, learner)
	if code, _ := s.w.Call(learner, http.MethodPost, base+"licenses/"+str(lic, "id")+"/renew/", nil); code != http.StatusForbidden {
		t.Errorf("renewal needs Premium: %d", code)
	}
	if code, _ := s.w.Call(learner, http.MethodDelete, base+"licenses/"+str(lic, "id")+"/", nil); code != http.StatusNoContent {
		t.Errorf("a learner removes a saved book: %d", code)
	}
}

func TestOfflineIsOffUntilItsFlagIsOn(t *testing.T) {
	s := newWorld(t, false)
	learner := s.learner(t, premiumID, "premium", time.Now().AddDate(0, 1, 0))
	code, res := s.w.Call(learner, http.MethodGet, base+"status/", nil)
	if code != http.StatusOK || res["enabled"] != false || res["eligible"] != false {
		t.Errorf("the status says offline is off: %d %v", code, res)
	}
	if code, _ := register(s, learner, "Phone"); code != http.StatusNotFound {
		t.Errorf("nothing else is served: %d", code)
	}
}
