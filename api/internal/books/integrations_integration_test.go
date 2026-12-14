package books_test

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const integrationsPath = "/api/v1/command/integrations/"

// integrationsWorld is the books API with a key for the integrations' credentials.
func integrationsWorld(t *testing.T, key []byte) (*testkit.World, *books.Handler) {
	t.Helper()
	w := testkit.New(t)
	h := books.NewHandler(w.Pool, w.Auth.RequireUser, books.WithSecretsKey(key))
	r := chi.NewRouter()
	w.Auth.Mount(r)
	h.Mount(r)
	w.Router = r
	return w, h
}

func integrationNamed(t *testing.T, page map[string]any, name string) map[string]any {
	t.Helper()
	for _, x := range page["integrations"].([]any) {
		if m := x.(map[string]any); m["name"] == name {
			return m
		}
	}
	t.Fatalf("%s is not on the page", name)
	return nil
}

func exceptionAbout(t *testing.T, page map[string]any, issue string) map[string]any {
	t.Helper()
	for _, x := range page["exceptions"].([]any) {
		if m := x.(map[string]any); m["issue"] == issue {
			return m
		}
	}
	t.Fatalf("no exception about %q", issue)
	return nil
}

// Financial Integrations: Maple's corporate books connect banks, gateways and accounting exports (schools upload
// statements instead), each credential is stored encrypted and shown only masked, a connection is paused, resumed,
// synced and rotated, every provider delivery is counted for the webhook health and today's imports, a failed one
// becomes an exception that is reviewed, retried and resolved with a note, and each change is on the audit trail.
func TestMaplesIntegrationsAreConnectedSyncedAndWatched(t *testing.T) {
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	w, h := integrationsWorld(t, key)
	admin := w.Person("admin", "", 0)
	student := w.Person("student", "", 0)
	ctx := context.Background()
	n := make([]byte, 4)
	_, _ = rand.Read(n)
	ref := hex.EncodeToString(n)
	name := "Testpay " + ref
	secret := "tp_test_" + ref + "ABCDEFGH9876"
	t.Cleanup(func() {
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `DELETE FROM maple_integrations WHERE name = $1`, name)
			_, _ = tx.Exec(ctx, `DELETE FROM maple_integration_traffic WHERE source = $1`, name)
			_, _ = tx.Exec(ctx, `DELETE FROM maple_integration_exceptions WHERE source = $1`, name)
			_, _ = tx.Exec(ctx, `DELETE FROM maple_integration_syncs WHERE integration = $1`, name)
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			mine := `SELECT id FROM journal_entries WHERE starts_with(idempotency_key, 'int:' || $1)`
			_, _ = tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (`+mine+`)`, ref)
			_, _ = tx.Exec(ctx, `DELETE FROM journal_entries WHERE id IN (`+mine+`)`, ref)
			return nil
		})
	})

	if code, _ := w.Call(student, http.MethodGet, integrationsPath, nil); code != http.StatusForbidden {
		t.Fatalf("a student sees Maple's integrations: %d", code)
	}
	add := func(body map[string]any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, integrationsPath, body)
	}
	if code, out := add(map[string]any{"name": name, "kind": "Payment Gateway", "books": "school", "secret": secret}); code != http.StatusBadRequest ||
		!strings.Contains(out["detail"].(string), "upload") {
		t.Fatalf("a school connects a live feed: %d %v", code, out)
	}
	if code, _ := add(map[string]any{"name": name, "kind": "Payment Gateway", "books": "corporate", "secret": "short"}); code != http.StatusBadRequest {
		t.Fatalf("a short key is taken: %d", code)
	}
	if code, _ := add(map[string]any{"name": name, "kind": "Fax", "books": "corporate", "secret": secret}); code != http.StatusBadRequest {
		t.Fatalf("an unknown kind is taken: %d", code)
	}
	if code, out := add(map[string]any{"name": name, "kind": "Payment Gateway", "books": "corporate", "secret": secret}); code != http.StatusCreated {
		t.Fatalf("connect: %d %v", code, out)
	}
	if code, _ := add(map[string]any{"name": name, "kind": "Payment Gateway", "books": "corporate", "secret": secret}); code != http.StatusConflict {
		t.Fatalf("the same integration twice: %d", code)
	}
	var stored []byte
	if err := w.Pool.QueryRow(ctx, `SELECT secret_cipher FROM maple_integrations WHERE name = $1`, name).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(stored), ref) {
		t.Fatal("the credential is stored in the clear")
	}
	if plain, err := h.IntegrationSecret(ctx, name); err != nil || plain != secret {
		t.Fatalf("the stored credential reads back as %q (%v)", plain, err)
	}

	page := func() map[string]any {
		code, out := w.Call(admin, http.MethodGet, integrationsPath, nil)
		if code != http.StatusOK {
			t.Fatalf("the page: %d %v", code, out)
		}
		return out
	}
	out := page()
	i := integrationNamed(t, out, name)
	today := time.Now().In(time.FixedZone("EAT", 3*60*60)).Format(time.DateOnly)
	if i["kind"] != "Payment Gateway" || i["status"] != "Connected" || i["credential"] != "tp_test_••••••••9876" || i["last_rotated"] != today || i["today"] != float64(0) {
		t.Fatalf("the new integration: %v", i)
	}
	if strings.Contains(strings.ToLower(jsonOf(t, out)), strings.ToLower(secret)) {
		t.Fatal("the page shows the credential")
	}
	code := i["id"].(string)
	act := func(body map[string]any) (int, map[string]any) {
		return w.Call(admin, http.MethodPost, integrationsPath+code+"/action/", body)
	}

	// A day's payment through it is imported by the next sync, and only once.
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.Post(ctx, tx, ledger.Entry{Key: "int:" + ref + ":pay", Stream: ledger.AddonTutoring, Date: time.Now(), Description: "A payment",
			Lines: []ledger.Line{{Account: ledger.CardClearing, Debit: 50_000}, {Account: ledger.TutoringCommission, Credit: 50_000}}}.WithProvider(name))
		return err
	}); err != nil {
		t.Fatal(err)
	}
	h.RecordDelivery(ctx, name, "payment.succeeded", books.DeliveryOK, 210, "")
	h.RecordDelivery(ctx, name, "payment.succeeded", books.DeliveryOK, 230, "")
	if code, out := act(map[string]any{"action": "sync"}); code != http.StatusOK || out["records"] != float64(1) {
		t.Fatalf("sync: %d %v", code, out)
	}
	if code, out := act(map[string]any{"action": "sync"}); code != http.StatusOK || out["records"] != float64(0) {
		t.Fatalf("a second sync imports again: %d %v", code, out)
	}
	out = page()
	if i = integrationNamed(t, out, name); i["today"] != float64(2) || i["last_sync"] == nil {
		t.Fatalf("after the sync: %v", i)
	}
	synced := false
	for _, s := range out["sync_log"].([]any) {
		if m := s.(map[string]any); m["integration"] == name && m["records"] == float64(1) {
			synced = true
		}
	}
	if !synced {
		t.Fatalf("the sync is not logged: %v", out["sync_log"])
	}

	// Paused, it isn't synced; resumed, it is.
	if code, _ := act(map[string]any{"action": "pause"}); code != http.StatusOK {
		t.Fatalf("pause: %d", code)
	}
	if code, _ := act(map[string]any{"action": "sync"}); code != http.StatusConflict {
		t.Fatalf("a paused integration syncs: %d", code)
	}
	if code, _ := act(map[string]any{"action": "resume"}); code != http.StatusOK {
		t.Fatalf("resume: %d", code)
	}
	// Rotation takes a new key of its own.
	if code, _ := act(map[string]any{"action": "rotate", "secret": secret}); code != http.StatusBadRequest {
		t.Fatalf("rotated to the same key: %d", code)
	}
	if code, _ := act(map[string]any{"action": "rotate", "secret": "tp_test_" + ref + "NEWKEY4321"}); code != http.StatusOK {
		t.Fatalf("rotate: %d", code)
	}
	if i = integrationNamed(t, page(), name); i["credential"] != "tp_test_••••••••4321" {
		t.Fatalf("after rotation: %v", i)
	}

	// A failed delivery is counted and becomes an exception.
	h.RecordDelivery(ctx, name, "payment.failed", books.DeliveryFailed, 400, "Missing reference ID")
	out = page()
	ex := exceptionAbout(t, out, "Missing reference ID")
	if ex["source"] != name || ex["status"] != "Open" || ex["attempts"] != float64(1) {
		t.Fatalf("the exception: %v", ex)
	}
	if imports := out["imports"].(map[string]any); imports["failed"].(float64) < 1 || imports["ok"].(float64) < 2 {
		t.Fatalf("today's imports: %v", imports)
	}
	exPath := integrationsPath + "exceptions/" + ex["id"].(string) + "/"
	if code, _ := w.Call(admin, http.MethodPost, exPath, map[string]any{"action": "review"}); code != http.StatusOK {
		t.Fatalf("review: %d", code)
	}
	if code, out := w.Call(admin, http.MethodPost, exPath, map[string]any{"action": "retry"}); code != http.StatusOK || out["status"] != "Retrying" || out["attempts"] != float64(2) {
		t.Fatalf("retry: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, exPath, map[string]any{"action": "resolve", "note": " "}); code != http.StatusBadRequest {
		t.Fatalf("resolved without a note: %d", code)
	}
	if code, out := w.Call(admin, http.MethodPost, exPath, map[string]any{"action": "resolve", "note": "Matched to the deposit"}); code != http.StatusOK || out["status"] != "Resolved" || len(out["log"].([]any)) != 3 {
		t.Fatalf("resolve: %d %v", code, out)
	}
	if code, _ := w.Call(admin, http.MethodPost, exPath, map[string]any{"action": "retry"}); code != http.StatusConflict {
		t.Fatalf("a resolved exception reopens: %d", code)
	}

	// The sync schedule is one of three, and every change is audited.
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+"schedule/", map[string]any{"every": "2 seconds"}); code != http.StatusBadRequest {
		t.Fatalf("an odd schedule is taken: %d", code)
	}
	if code, _ := w.Call(admin, http.MethodPost, integrationsPath+"schedule/", map[string]any{"every": "5 minutes"}); code != http.StatusOK {
		t.Fatalf("schedule: %d", code)
	}
	out = page()
	if out["schedule"] != "5 minutes" {
		t.Fatalf("the schedule: %v", out["schedule"])
	}
	audit := jsonOf(t, out["audit"])
	for _, want := range []string{"connected " + name, "rotated the " + name + " credential", "paused " + name, "resolved"} {
		if !strings.Contains(audit, want) {
			t.Errorf("the audit trail has no %q: %s", want, audit)
		}
	}
}

// Without a key for credentials, nothing is connected.
func TestAnIntegrationNeedsAKeyForItsCredential(t *testing.T) {
	w, _ := integrationsWorld(t, nil)
	admin := w.Person("admin", "", 0)
	code, out := w.Call(admin, http.MethodPost, integrationsPath, map[string]any{"name": "Keyless Bank", "kind": "Bank Feed", "books": "corporate", "secret": "kb_test_ABCDEFGH12345678"})
	if code != http.StatusServiceUnavailable {
		t.Fatalf("connected without a key: %d %v", code, out)
	}
}

func jsonOf(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
