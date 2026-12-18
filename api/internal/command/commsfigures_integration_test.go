package command_test

import (
	"context"
	"math"
	"net/http"
	"testing"
)

// The Announcements and Broadcasts tiles: reach and each change come from the figures brought forward, and the
// Broadcasts page works out messages sent, open rate and click rate from its rows plus the earlier deliveries.
func TestAnnouncementAndBroadcastTilesComeFromTheRecords(t *testing.T) {
	w := commandWorld(t)
	school := w.School("Comms Figures Test School")
	admin := w.Person("admin", "admin", school)
	ctx := context.Background()
	measures := []string{"reach", "messages", "opens", "clicks", "change:all", "change:published", "change:scheduled", "change:messages", "change:open_rate", "change:click_rate"}
	clear := func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page IN ('announcements', 'broadcasts') AND measure = ANY($1)`, measures)
	}
	clear()
	t.Cleanup(clear)
	put := func(page, measure string, v int64) {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`, page, measure, v); err != nil {
			t.Fatalf("seed %s %s: %v", page, measure, err)
		}
	}
	put("announcements", "reach", 42_560)
	put("announcements", "change:all", 42)
	put("announcements", "change:published", 28)
	put("announcements", "change:scheduled", 100)
	put("broadcasts", "messages", 700_000)
	put("broadcasts", "reach", 200_000)
	put("broadcasts", "opens", 150_000)
	put("broadcasts", "clicks", 40_000)
	put("broadcasts", "change:all", 28)
	put("broadcasts", "change:messages", -42)

	code, ann := w.Call(admin, http.MethodGet, announcementsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("announcements: %d", code)
	}
	if f, _ := ann["figures"].(map[string]any); f["reach"] != float64(42_560) {
		t.Errorf("announcement reach = %v", ann["figures"])
	}
	if c, _ := ann["changes"].(map[string]any); c["all"] != float64(42) || c["published"] != float64(28) || c["scheduled"] != float64(100) {
		t.Errorf("announcement changes = %v", ann["changes"])
	}

	var messages, reach, opens, clicks int64
	if err := w.Pool.QueryRow(ctx, `SELECT COALESCE(sum(reach * cardinality(channels)), 0)::bigint, COALESCE(sum(reach), 0)::bigint,
			COALESCE(sum(round(reach * open_rate / 100.0)), 0)::bigint, COALESCE(sum(round(reach * click_rate / 100.0)), 0)::bigint
		FROM command_broadcasts WHERE reach IS NOT NULL`).Scan(&messages, &reach, &opens, &clicks); err != nil {
		t.Fatalf("count the rows' deliveries: %v", err)
	}
	code, bc := w.Call(admin, http.MethodGet, broadcastsPath, nil)
	if code != http.StatusOK {
		t.Fatalf("broadcasts: %d", code)
	}
	f, _ := bc["figures"].(map[string]any)
	rate := func(n int64) float64 { return math.Round(float64(100*n) / float64(reach+200_000)) }
	if f["messages"] != float64(messages+700_000) || f["open_rate"] != rate(opens+150_000) || f["click_rate"] != rate(clicks+40_000) {
		t.Errorf("broadcast figures = %v, want messages %d, open %v, click %v", f, messages+700_000, rate(opens+150_000), rate(clicks+40_000))
	}
	if c, _ := bc["changes"].(map[string]any); c["all"] != float64(28) || c["messages"] != float64(-42) || c["open_rate"] != float64(0) {
		t.Errorf("broadcast changes = %v", bc["changes"])
	}
}
