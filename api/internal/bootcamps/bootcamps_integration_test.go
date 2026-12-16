package bootcamps

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const room = "https://meet.google.com/abc-defg-hij"

func newWorld(t *testing.T) (*testkit.World, *dbgen.Queries) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), w.Auth.RequireUser).Mount(r)
	w.Router = r
	// Runs before testkit removes the people (cleanups run last-first).
	t.Cleanup(func() {
		ctx := context.Background()
		people := `(SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`
		camps := `(SELECT id FROM bootcamps WHERE host_id IN ` + people + `)`
		// Study Credits and their ledger entries go first, under the ledger's purge switch.
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SELECT set_config('maple.ledger_purge', 'on', true)`,
				`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key LIKE 'bootcamp-test:%' OR source_type = 'bootcamp_enrolment' AND split_part(source_id, ':', 1)::bigint IN ` + camps + `)`,
				`DELETE FROM journal_entries WHERE idempotency_key LIKE 'bootcamp-test:%' OR source_type = 'bootcamp_enrolment' AND split_part(source_id, ':', 1)::bigint IN ` + camps,
				`DELETE FROM wallet_topups WHERE holder_id IN ` + people,
				`DELETE FROM wallet_accounts WHERE holder_id IN ` + people,
			} {
				if _, err := tx.Exec(ctx, q); err != nil {
					return err
				}
			}
			return nil
		})
		for _, q := range []string{
			`DELETE FROM bootcamp_attendance WHERE session_id IN (SELECT id FROM bootcamp_sessions WHERE bootcamp_id IN ` + camps + `)`,
			`DELETE FROM bootcamp_enrolments WHERE bootcamp_id IN ` + camps,
			`DELETE FROM bootcamp_sessions WHERE bootcamp_id IN ` + camps,
			`DELETE FROM bootcamps WHERE id IN ` + camps,
			`DELETE FROM wallet_entries WHERE user_id IN ` + people,
		} {
			_, _ = w.Pool.Exec(ctx, q)
		}
	})
	return w, dbgen.New(w.Pool)
}

// camp makes a bootcamp whose sessions start at these offsets from now, an hour each.
func camp(t *testing.T, q *dbgen.Queries, host int64, slug string, price int64, starts ...time.Duration) (int64, []int64) {
	t.Helper()
	ctx := context.Background()
	id, err := q.CreateBootcamp(ctx, dbgen.CreateBootcampParams{Slug: slug, Title: "UCE Mathematics Exam Prep", Subject: "Mathematics", HostID: host, Certificate: true, PriceMinor: price, Currency: "UGX"})
	if err != nil {
		t.Fatal(err)
	}
	var sessions []int64
	for i, d := range starts {
		replay := pgtype.Text{}
		if d < -time.Hour {
			replay = pgtype.Text{String: "https://videos.example/replay", Valid: true}
		}
		s, err := q.AddBootcampSession(ctx, dbgen.AddBootcampSessionParams{BootcampID: id, Position: int32(i + 1), Title: fmt.Sprintf("Session %d", i+1),
			Short: "Maths Exam Prep", StartsAt: at(time.Now().Add(d)), Minutes: 60, MeetingLink: room, ReplayUrl: replay})
		if err != nil {
			t.Fatal(err)
		}
		sessions = append(sessions, s)
	}
	return id, sessions
}

// credits buys someone Study Credits for the test.
func credits(t *testing.T, w *testkit.World, holder, amount int64) {
	t.Helper()
	err := pgx.BeginFunc(context.Background(), w.Pool, func(tx pgx.Tx) error {
		_, err := ledger.TopUpWallet(context.Background(), tx, ledger.TopUp{Key: fmt.Sprintf("bootcamp-test:%d:%d", holder, time.Now().UnixNano()),
			Holder: holder, Date: time.Now(), Gross: amount, Method: "mtn_momo"})
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

func studyCredits(t *testing.T, w *testkit.World, holder int64) int64 {
	t.Helper()
	var n int64
	if err := w.Pool.QueryRow(context.Background(), `SELECT COALESCE((SELECT balance_ugx FROM wallet_accounts WHERE holder_id = $1), 0)::bigint`, holder).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func row(list map[string]any, id int64) map[string]any {
	for _, x := range list["results"].([]any) {
		if r := x.(map[string]any); r["id"] == float64(id) {
			return r
		}
	}
	return nil
}

func TestALearnerEnrolsAndFollowsABootcamp(t *testing.T) {
	w, q := newWorld(t)
	host := w.Person("teacher", "", 0)
	learner := w.Person("student", "", 0)
	slug := fmt.Sprintf("maths-%d", time.Now().UnixNano())
	maths, s := camp(t, q, host, slug, 25000, -48*time.Hour, -5*time.Minute, 72*time.Hour)
	free, _ := camp(t, q, host, slug+"-free", 0, 240*time.Hour)

	_, all := w.Call(learner, http.MethodGet, "/api/v1/bootcamps/", nil)
	m := row(all, maths)
	if m == nil || m["total"] != float64(3) || m["done"] != float64(1) || m["status"] != "ongoing" || m["enrolled"] != false || m["price_minor"] != float64(25000) {
		t.Fatalf("a bootcamp under way shows its progress: %v", m)
	}
	if f := row(all, free); f == nil || f["status"] != "upcoming" || f["starts_on"] != time.Now().Add(240*time.Hour).In(kampala).Format(time.DateOnly) {
		t.Errorf("a bootcamp not started shows its first day: %v", f)
	}

	enrol := func(user, id int64) (int, map[string]any) {
		return w.Call(user, http.MethodPost, fmt.Sprintf("/api/v1/bootcamps/%d/enrol/", id), nil)
	}
	if code, res := enrol(learner, maths); code != http.StatusPaymentRequired {
		t.Errorf("no Study Credits can't pay: %d %v", code, res)
	}
	credits(t, w, learner, 30000)
	if code, res := enrol(learner, maths); code != http.StatusCreated || res["enrolled"] != true {
		t.Fatalf("enrol paying with the learner's Study Credits: %d %v", code, res)
	}
	if code, _ := enrol(learner, maths); code != http.StatusOK {
		t.Errorf("enrolling again is a no-op: %d", code)
	}
	if code, _ := enrol(learner, free); code != http.StatusCreated {
		t.Errorf("a free bootcamp needs no wallet: %d", code)
	}
	if n := w.Notes(host, "bootcamp"); n != 2 {
		t.Errorf("the host hears about each new learner: %d", n)
	}
	if balance := studyCredits(t, w, learner); balance != 5000 {
		t.Errorf("charged once: %d", balance)
	}
	var earned int64
	if err := w.Pool.QueryRow(context.Background(), `SELECT COALESCE(sum(l.credit_minor), 0)::bigint FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE l.account_code = '4010' AND e.source_type = 'bootcamp_enrolment' AND e.source_id = $1`, fmt.Sprintf("%d:%d", maths, learner)).Scan(&earned); err != nil || earned != 25000 {
		t.Errorf("Maple earns the bootcamp as B2C revenue: %d %v", earned, err)
	}
	if code, _ := enrol(host, free); code != http.StatusForbidden {
		t.Errorf("bootcamps are for learners: %d", code)
	}

	_, mine := w.Call(learner, http.MethodGet, "/api/v1/bootcamps/?mine=1", nil)
	if len(mine["results"].([]any)) != 2 {
		t.Errorf("my bootcamps: %v", mine)
	}

	day := func(d time.Duration) string { return time.Now().Add(d).In(kampala).Format(time.DateOnly) }
	week := "/api/v1/bootcamps/sessions/?from=" + day(-72*time.Hour) + "&to=" + day(96*time.Hour)
	_, list := w.Call(learner, http.MethodGet, week, nil)
	if len(list["results"].([]any)) != 3 {
		t.Fatalf("this week's sessions: %v", list)
	}
	if first := row(list, s[0]); first["replay_url"] != "https://videos.example/replay" || first["attended"] != false || first["bootcamp_title"] != "UCE Mathematics Exam Prep" {
		t.Errorf("a held session has its replay: %v", first)
	}

	join := func(user, id int64) (int, map[string]any) {
		return w.Call(user, http.MethodPost, fmt.Sprintf("/api/v1/bootcamps/sessions/%d/join/", id), nil)
	}
	if code, res := join(learner, s[1]); code != http.StatusOK || res["meeting_link"] != room {
		t.Fatalf("join the session under way: %d %v", code, res)
	}
	_, list = w.Call(learner, http.MethodGet, week, nil)
	if row(list, s[1])["attended"] != true {
		t.Error("joining counts as attending")
	}
	if code, _ := join(learner, s[2]); code != http.StatusConflict {
		t.Errorf("a session days away isn't open yet: %d", code)
	}
	if code, _ := join(learner, s[0]); code != http.StatusConflict {
		t.Errorf("a held session has ended: %d", code)
	}
	if code, _ := join(w.Person("student", "", 0), s[1]); code != http.StatusNotFound {
		t.Errorf("only enrolled learners join: %d", code)
	}
	if code, _ := w.Call(learner, http.MethodGet, "/api/v1/bootcamps/sessions/?from="+day(0)+"&to="+day(24*100*time.Hour), nil); code != http.StatusBadRequest {
		t.Errorf("a range over two months is refused: %d", code)
	}
}

func TestAParentPaysForTheirChildsBootcampWithTheirStudyCredits(t *testing.T) {
	w, q := newWorld(t)
	host := w.Person("teacher", "", 0)
	child := w.Person("student", "", 0)
	stranger := w.Person("student", "", 0)
	parent := w.Person("parent", "", 0)
	w.LinkParent(parent, child, "approved")
	maths, _ := camp(t, q, host, fmt.Sprintf("parent-%d", time.Now().UnixNano()), 25000, 72*time.Hour)
	enrol := func(body map[string]any) (int, map[string]any) {
		return w.Call(parent, http.MethodPost, fmt.Sprintf("/api/v1/bootcamps/%d/enrol/", maths), body)
	}
	if code, res := enrol(map[string]any{"learner_id": child}); code != http.StatusPaymentRequired {
		t.Errorf("a parent without Study Credits: %d %v", code, res)
	}
	credits(t, w, parent, 40000)
	if code, res := enrol(map[string]any{"learner_id": stranger}); code != http.StatusForbidden {
		t.Errorf("someone else's child: %d %v", code, res)
	}
	if code, res := enrol(nil); code != http.StatusBadRequest {
		t.Errorf("no child named: %d %v", code, res)
	}
	if code, res := enrol(map[string]any{"learner_id": child}); code != http.StatusCreated {
		t.Fatalf("the parent enrols their child: %d %v", code, res)
	}
	if code, _ := enrol(map[string]any{"learner_id": child}); code != http.StatusOK {
		t.Errorf("enrolling again charges nothing: %d", code)
	}
	if got := studyCredits(t, w, parent); got != 15000 {
		t.Errorf("the parent's credits paid once: %d", got)
	}
	_, mine := w.Call(child, http.MethodGet, "/api/v1/bootcamps/?mine=1", nil)
	if len(mine["results"].([]any)) != 1 {
		t.Errorf("the child is on the bootcamp: %v", mine)
	}
}
