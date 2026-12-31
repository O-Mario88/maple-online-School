package schoolbooks_test

import (
	"bytes"
	"context"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolbooks"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type booksSchool struct {
	*testkit.World
	id, head, teacher, registrar, bursar, outsider int64
	books                                          *schoolbooks.Handler
}

func (s booksSchool) path(rest string) string {
	return "/api/v1/schools/" + strconv.FormatInt(s.id, 10) + "/books/" + rest
}

func setup(t *testing.T) booksSchool {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	h := schoolbooks.NewHandler(w.Pool, w.Auth.RequireUser, media.DiskBlobs{Dir: t.TempDir()})
	h.Mount(r)
	w.Router = r
	s := booksSchool{World: w, id: w.School("Books School"), books: h}
	s.head = w.Person("teacher", "headteacher", s.id)
	s.teacher = w.Person("teacher", "subject_teacher", s.id)
	s.registrar = w.Person("teacher", "registrar", s.id)
	// The school's Bursar/Accountant, the only operating finance position under Maple's finance policy.
	s.bursar = w.Person("teacher", "class_teacher", s.id)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO fin_staff (school_id, user_id, profile) VALUES ($1, $2, 'bursar')`, s.id, s.bursar); err != nil {
		t.Fatal(err)
	}
	s.outsider = w.Person("teacher", "headteacher", w.School("Other School"))
	// Ledger rows are immutable; purge them before the testkit removes the school.
	t.Cleanup(func() {
		ctx := context.Background()
		school := strconv.FormatInt(s.id, 10)
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			for _, q := range []string{
				`SET LOCAL maple.ledger_purge = 'on'`,
				`DELETE FROM school_tax_alert_logs WHERE school_id = ` + school,
				`DELETE FROM school_wear_and_tear_pools WHERE school_id = ` + school,
				`DELETE FROM payroll_remittances WHERE run_id IN (SELECT id FROM payroll_runs WHERE school_id = ` + school + `)`,
				`DELETE FROM payroll_lines WHERE run_id IN (SELECT id FROM payroll_runs WHERE school_id = ` + school + `)`,
				`DELETE FROM payroll_runs WHERE school_id = ` + school,
				`DELETE FROM institution_employees WHERE school_id = ` + school,
				`DELETE FROM fin_authorization_uses WHERE authorization_id IN (SELECT id FROM fin_authorizations WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_authorizations WHERE school_id = ` + school,
				`DELETE FROM fin_staff WHERE school_id = ` + school,
				`DELETE FROM institution_tax_profiles WHERE school_id = ` + school,
				`DELETE FROM fin_settings WHERE school_id = ` + school,
				`DELETE FROM fin_manual_lines WHERE entry_id IN (SELECT id FROM fin_manual_entries WHERE school_id = ` + school + `)`,
				`UPDATE fin_manual_entries SET reverses_id = NULL WHERE school_id = ` + school,
				`DELETE FROM fin_entry_files WHERE school_id = ` + school,
				`DELETE FROM fin_manual_entries WHERE school_id = ` + school,
				`DELETE FROM fin_bill_payments WHERE bill_id IN (SELECT id FROM fin_bills WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_bills WHERE school_id = ` + school,
				`DELETE FROM fin_expenses WHERE school_id = ` + school,
				`DELETE FROM fin_income WHERE school_id = ` + school,
				`DELETE FROM fin_suppliers WHERE school_id = ` + school,
				`DELETE FROM fin_bank_statements WHERE school_id = ` + school,
				`DELETE FROM fin_budgets WHERE school_id = ` + school,
				`DELETE FROM fin_entries WHERE journal_id IN (SELECT id FROM fin_journals WHERE school_id = ` + school + `)`,
				`DELETE FROM fin_journals WHERE school_id = ` + school,
				`DELETE FROM fin_account_log WHERE school_id = ` + school,
				`DELETE FROM fin_account_groups WHERE school_id = ` + school,
				`UPDATE fin_accounts SET parent_id = NULL WHERE school_id = ` + school,
				`DELETE FROM fin_accounts WHERE school_id = ` + school,
			} {
				if _, err := tx.Exec(ctx, q); err != nil {
					return err
				}
			}
			return nil
		})
	})
	return s
}

func account(t *testing.T, res map[string]any, code string) map[string]any {
	t.Helper()
	for _, a := range res["accounts"].([]any) {
		if m := a.(map[string]any); m["code"] == code {
			return m
		}
	}
	t.Fatalf("no account %s in %v", code, res["accounts"])
	return nil
}

func accountPath(s booksSchool, a map[string]any) string {
	return s.path("accounts/" + strconv.FormatInt(int64(a["id"].(float64)), 10) + "/")
}

func TestTheChartOfAccounts(t *testing.T) {
	s := setup(t)
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("accounts/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the school's books: %d", code)
	}
	if code, _ := s.Call(s.outsider, http.MethodGet, s.path("accounts/"), nil); code != http.StatusForbidden {
		t.Errorf("another school's head doesn't either: %d", code)
	}
	code, chart := s.Call(s.bursar, http.MethodGet, s.path("accounts/"), nil)
	if code != http.StatusOK {
		t.Fatalf("chart: %d %v", code, chart)
	}
	if a := account(t, chart, "4000"); a["type"] != "income" || a["role"] != "fee_income" || a["balance_minor"] != float64(0) {
		t.Errorf("a new school starts with Maple's accounts for its fees: %v", a)
	}

	add := func(body map[string]any) (int, map[string]any) {
		return s.Call(s.bursar, http.MethodPost, s.path("accounts/"), body)
	}
	if code, res := add(map[string]any{"code": "4100", "name": "School Fees Income", "type": "income", "sub": "School Fees"}); code != http.StatusCreated {
		t.Fatalf("add a parent account: %d %v", code, res)
	}
	code, res := add(map[string]any{"code": "4101", "name": "Tuition Fees - Primary", "type": "income", "sub": "School Fees", "parent": "4100", "description": "Fees for Primary section students"})
	if code != http.StatusCreated || res["parent"] != "4100" {
		t.Fatalf("add a sub-account: %d %v", code, res)
	}
	if code, res := add(map[string]any{"code": "5101", "name": "Wrong", "type": "income", "sub": "School Fees"}); code != http.StatusBadRequest {
		t.Errorf("an income account's code is 4000–4999: %d %v", code, res)
	}
	if code, _ := add(map[string]any{"code": "4101", "name": "Again", "type": "income", "sub": "School Fees"}); code != http.StatusConflict {
		t.Errorf("a code is used once: %d", code)
	}
	if code, _ := add(map[string]any{"code": "4102", "name": "Bad parent", "type": "income", "sub": "School Fees", "parent": "1000"}); code != http.StatusBadRequest {
		t.Errorf("a parent is an account of the same type: %d", code)
	}
	if code, _ := s.Call(s.teacher, http.MethodPost, s.path("accounts/"), map[string]any{"code": "4103", "name": "No", "type": "income", "sub": "x"}); code != http.StatusForbidden {
		t.Errorf("a teacher can't add accounts: %d", code)
	}

	if code, res := s.Call(s.bursar, http.MethodPatch, accountPath(s, res), map[string]any{"name": "Tuition - Primary", "status": "inactive"}); code != http.StatusOK || res["name"] != "Tuition - Primary" || res["status"] != "inactive" {
		t.Errorf("edit and deactivate: %d %v", code, res)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("groups/"), map[string]any{"type": "income", "name": "Grants & Donations"}); code != http.StatusCreated {
		t.Errorf("name a sub-category: %d %v", code, res)
	}
	_, chart = s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	if groups := chart["groups"].([]any); len(groups) != 1 {
		t.Errorf("the empty sub-category is listed: %v", groups)
	}
	if log := chart["activity"].([]any); len(log) < 3 {
		t.Errorf("each change is in the activity log: %v", log)
	}

	if code, _ := s.Call(s.bursar, http.MethodPatch, accountPath(s, account(t, chart, "4100")), map[string]any{"parent": "4101"}); code != http.StatusBadRequest {
		t.Errorf("an account can't move under its own sub-account: %d", code)
	}
	if code, _ := s.Call(s.bursar, http.MethodDelete, accountPath(s, account(t, chart, "4100")), nil); code != http.StatusConflict {
		t.Errorf("an account with sub-accounts isn't deleted: %d", code)
	}
	if code, _ := s.Call(s.bursar, http.MethodDelete, accountPath(s, account(t, chart, "4000")), nil); code != http.StatusConflict {
		t.Errorf("an account Maple posts fees to isn't deleted: %d", code)
	}
	if code, _ := s.Call(s.bursar, http.MethodDelete, accountPath(s, account(t, chart, "4101")), nil); code != http.StatusOK {
		t.Errorf("an unused account is deleted: %d", code)
	}
}

func TestJournalEntries(t *testing.T) {
	s := setup(t)
	add := func(code, name, kind string, opening int64) {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": code, "name": name, "type": kind, "sub": "Main", "opening_minor": opening}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", name, code, res)
		}
	}
	add("1001", "Cash at Bank", "asset", 5_000_000)
	add("5205", "Rent", "expense", 0)
	add("5206", "Closed", "expense", 0)
	_, chart := s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	if code, _ := s.Call(s.bursar, http.MethodPatch, accountPath(s, account(t, chart, "5206")), map[string]any{"status": "inactive"}); code != http.StatusOK {
		t.Fatal("deactivate")
	}
	line := func(code string, debit, credit int64) map[string]any {
		return map[string]any{"account": code, "debit_minor": debit, "credit_minor": credit}
	}
	entry := func(lines ...map[string]any) map[string]any {
		return map[string]any{"date": "2026-10-20", "description": "Rent Payment", "notes": "October rent", "recurring": true, "lines": lines}
	}

	code, draft := s.Call(s.bursar, http.MethodPost, s.path("entries/"), entry(line("5205", 1_800_000, 0), line("1001", 0, 1_700_000)))
	if code != http.StatusCreated || draft["status"] != "draft" || draft["number"] != "JE-1001" {
		t.Fatalf("an unbalanced draft is kept as a draft: %d %v", code, draft)
	}
	id := strconv.FormatInt(testkit.ID(draft), 10)
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/post/"), nil); code != http.StatusBadRequest {
		t.Errorf("an unbalanced entry can't be posted: %d %v", code, res)
	}
	if code, res := s.Call(s.bursar, http.MethodPatch, s.path("entries/"+id+"/"), entry(line("5205", 1_800_000, 0), line("1001", 0, 1_800_000))); code != http.StatusOK {
		t.Fatalf("a draft can be edited: %d %v", code, res)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"), entry(line("5206", 10, 0), line("1001", 0, 10))); code != http.StatusBadRequest {
		t.Errorf("an inactive account takes no new entries: %d %v", code, res)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/post/"), nil); code != http.StatusOK || res["status"] != "posted" || res["posted_by"] == "" {
		t.Fatalf("post: %d %v", code, res)
	}
	if code, _ := s.Call(s.bursar, http.MethodPatch, s.path("entries/"+id+"/"), entry(line("5205", 1, 0), line("1001", 0, 1))); code != http.StatusConflict {
		t.Errorf("a posted entry is locked: %d", code)
	}
	_, chart = s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	if a := account(t, chart, "1001"); a["balance_minor"] != float64(3_200_000) || a["used"] != true {
		t.Errorf("the bank balance is the opening less the rent: %v", a)
	}

	code, rev := s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/reverse/"), map[string]any{"date": "2026-10-21"})
	if code != http.StatusCreated || rev["status"] != "posted" || rev["reverses"] != "JE-1001" {
		t.Fatalf("reverse: %d %v", code, rev)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/reverse/"), map[string]any{"date": "2026-10-21"}); code != http.StatusConflict {
		t.Errorf("an entry is reversed once: %d", code)
	}
	_, chart = s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	if a := account(t, chart, "1001"); a["balance_minor"] != float64(5_000_000) {
		t.Errorf("the reversal restores the balance: %v", a)
	}
	_, list := s.Call(s.head, http.MethodGet, s.path("entries/"), nil)
	rows := list["results"].([]any)
	if len(rows) != 2 || rows[0].(map[string]any)["number"] != "JE-1002" || rows[1].(map[string]any)["reversed_by"] != "JE-1002" {
		t.Errorf("entries newest first, the original naming its reversal: %v", rows)
	}
	if counts := list["counts"].(map[string]any); counts["all"] != float64(2) || counts["posted"] != float64(1) || counts["recurring"] != float64(1) || counts["reversing"] != float64(1) {
		t.Errorf("the tabs' counts: %v", counts)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("entries/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the journals: %d", code)
	}
}

func TestAccountTrendCreatorAndImport(t *testing.T) {
	s := setup(t)
	exec := func(q string, args ...any) {
		if _, err := s.Pool.Exec(context.Background(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`UPDATE accounts_user SET full_name = 'Hana Head' WHERE id = $1`, s.bursar)
	code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/import/"), map[string]any{"accounts": []map[string]any{
		{"code": "1001", "name": "Cash at Bank", "type": "asset", "sub": "Cash & Bank", "opening_minor": 1_000_000, "is_bank": true},
		{"code": "5205", "name": "Rent", "type": "expense", "sub": "Premises"},
		{"code": "5206", "name": "Rent - Annex", "type": "expense", "sub": "Premises", "parent": "5205"},
	}})
	if code != http.StatusCreated || res["added"] != float64(3) {
		t.Fatalf("import adds every row, parents included: %d %v", code, res)
	}
	code, res = s.Call(s.bursar, http.MethodPost, s.path("accounts/import/"), map[string]any{"accounts": []map[string]any{
		{"code": "5300", "name": "Fine", "type": "expense", "sub": "Other"},
		{"code": "1001", "name": "Again", "type": "asset", "sub": "Cash & Bank"},
		{"code": "9000", "name": "Bad", "type": "asset", "sub": "Other"},
	}})
	if code != http.StatusBadRequest || len(res["rows"].([]any)) != 2 {
		t.Fatalf("a bad import names each bad row and adds nothing: %d %v", code, res)
	}
	_, chart := s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	if len(chart["accounts"].([]any)) != 3+7 {
		t.Errorf("only the first import's accounts and Maple's defaults: %d", len(chart["accounts"].([]any)))
	}
	bank := account(t, chart, "1001")
	if bank["created_by"] != "Hana Head" || bank["is_bank"] != true {
		t.Errorf("the account names who added it: %v", bank)
	}

	line := func(code string, debit, credit int64) map[string]any {
		return map[string]any{"account": code, "debit_minor": debit, "credit_minor": credit}
	}
	for _, day := range []string{"2026-02-10", "2026-05-03"} {
		_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": day, "description": "Rent", "lines": []any{line("5205", 100_000, 0), line("1001", 0, 100_000)}})
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+strconv.FormatInt(testkit.ID(e), 10)+"/post/"), nil); code != http.StatusOK {
			t.Fatalf("post: %d %v", code, res)
		}
	}
	code, trend := s.Call(s.head, http.MethodGet, accountPath(s, bank)+"trend/?year=2026", nil)
	if code != http.StatusOK {
		t.Fatalf("trend: %d %v", code, trend)
	}
	values := trend["values"].([]any)
	if len(values) != 12 || values[0] != float64(1_000_000) || values[1] != float64(900_000) || values[4] != float64(800_000) || values[11] != float64(800_000) {
		t.Errorf("month-end balances: the opening, less each month's rent: %v", values)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, accountPath(s, bank)+"trend/?year=2026", nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see it: %d", code)
	}
}

func TestJournalsByTermWithBroughtForwardCounts(t *testing.T) {
	s := setup(t)
	exec := func(q string, args ...any) {
		if _, err := s.Pool.Exec(context.Background(), q, args...); err != nil {
			t.Fatal(err)
		}
	}
	now := s.Term(s.id)
	var last int64
	if err := s.Pool.QueryRow(context.Background(), `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 150, current_date - 60, false, $1, 'Term 2') RETURNING id`, s.id).Scan(&last); err != nil {
		t.Fatal(err)
	}
	for term, figures := range map[int64]map[string]int{now: {"all": 100, "posted": 90, "draft": 10, "recurring": 5}, last: {"all": 50, "posted": 50}} {
		for measure, n := range figures {
			exec(`INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, 'journals', $2, $3, $4)`, s.id, measure, term, n)
		}
	}
	for _, code := range []string{"1001", "5205"} {
		kind := map[string]string{"1001": "asset", "5205": "expense"}[code]
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": code, "name": code, "type": kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add: %d %v", code, res)
		}
	}
	lines := []any{map[string]any{"account": "5205", "debit_minor": 10, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": 10}}
	today := time.Now().Format("2006-01-02")
	before := time.Now().AddDate(0, 0, -100).Format("2006-01-02")
	for _, day := range []string{today, before} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": day, "description": "Rent", "lines": lines}); code != http.StatusCreated {
			t.Fatalf("draft: %d %v", code, res)
		}
	}

	_, list := s.Call(s.head, http.MethodGet, s.path("entries/"), nil)
	if rows := list["results"].([]any); len(rows) != 1 || rows[0].(map[string]any)["date"] != today {
		t.Errorf("the open term's entries: %v", rows)
	}
	if c := list["counts"].(map[string]any); c["all"] != float64(101) || c["draft"] != float64(11) || c["posted"] != float64(90) || c["recurring"] != float64(5) {
		t.Errorf("the term's records and what it brought forward: %v", c)
	}
	if c := list["previous"].(map[string]any); c["all"] != float64(51) || c["posted"] != float64(50) {
		t.Errorf("last term's counts, for the change: %v", c)
	}
	if list["term"] != float64(now) {
		t.Errorf("the open term: %v", list["term"])
	}
	_, list = s.Call(s.head, http.MethodGet, s.path("entries/?term="+strconv.FormatInt(last, 10)), nil)
	if rows := list["results"].([]any); len(rows) != 1 || rows[0].(map[string]any)["date"] != before || list["previous"] != nil {
		t.Errorf("last term's entries, with no term before it: %v", list)
	}
	other := s.Term(s.World.School("Elsewhere"))
	if code, _ := s.Call(s.head, http.MethodGet, s.path("entries/?term="+strconv.FormatInt(other, 10)), nil); code != http.StatusNotFound {
		t.Errorf("another school's term: %d", code)
	}
}

func TestChartBalancesAsOfADayAndActivityByAccount(t *testing.T) {
	s := setup(t)
	for code, kind := range map[string]string{"1001": "asset", "5205": "expense"} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": code, "name": code, "type": kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add: %d %v", code, res)
		}
	}
	lines := []any{map[string]any{"account": "5205", "debit_minor": 40, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": 40}}
	for _, day := range []string{time.Now().AddDate(0, 0, -20).Format("2006-01-02"), time.Now().Format("2006-01-02")} {
		_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": day, "description": "Rent", "lines": lines})
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+strconv.FormatInt(int64(e["id"].(float64)), 10)+"/post/"), nil); code != http.StatusOK {
			t.Fatalf("post: %d %v", code, res)
		}
	}
	_, now := s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
	if a := account(t, now, "5205"); a["balance_minor"] != float64(80) {
		t.Errorf("today's balance: %v", a)
	}
	_, then := s.Call(s.head, http.MethodGet, s.path("accounts/?as_of="+time.Now().AddDate(0, 0, -10).Format("2006-01-02")), nil)
	if a := account(t, then, "5205"); a["balance_minor"] != float64(40) {
		t.Errorf("the balance ten days ago counts only what was posted by then: %v", a)
	}
	if code, _ := s.Call(s.head, http.MethodGet, s.path("accounts/?as_of=soon"), nil); code != http.StatusBadRequest {
		t.Errorf("a day that isn't one: %d", code)
	}
	found := false
	for _, l := range now["activity"].([]any) {
		if row := l.(map[string]any); row["account"] == "5205" && row["line"] == "added 5205 5205" {
			found = true
		}
	}
	if !found {
		t.Errorf("each change names its account: %v", now["activity"])
	}
}

func TestReversalReasonEntryPDFAndEntriesImport(t *testing.T) {
	s := setup(t)
	for _, a := range [][3]string{{"1001", "Cash at Bank", "asset"}, {"5205", "Rent", "expense"}, {"5206", "Water", "expense"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a[0], "name": a[1], "type": a[2], "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a[1], code, res)
		}
	}
	line := func(code string, debit, credit int64) map[string]any {
		return map[string]any{"account": code, "debit_minor": debit, "credit_minor": credit}
	}
	_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": "2026-10-20", "description": "Rent Payment (October)", "lines": []any{line("5205", 900_000, 0), line("1001", 0, 900_000)}})
	id := strconv.FormatInt(testkit.ID(e), 10)
	s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/post/"), nil)
	code, rev := s.Call(s.bursar, http.MethodPost, s.path("entries/"+id+"/reverse/"), map[string]any{"date": "2026-10-21", "reason": "Paid twice by mistake"})
	if code != http.StatusCreated || rev["notes"] != "Paid twice by mistake" {
		t.Fatalf("the reason for a reversal is kept with it: %d %v", code, rev)
	}

	req := httptest.NewRequest(http.MethodGet, s.path("entries/"+id+"/pdf/"), nil)
	code, body := s.Raw(s.bursar, req)
	if code != http.StatusOK || !strings.HasPrefix(body, "%PDF-1.4") || !strings.Contains(body, "JE-1001") || !strings.Contains(body, "Rent Payment \\(October\\)") || !strings.Contains(body, "900,000") {
		t.Errorf("an entry downloads as a PDF with its lines: %d %.120q", code, body)
	}
	if code, _ := s.Raw(s.teacher, httptest.NewRequest(http.MethodGet, s.path("entries/"+id+"/pdf/"), nil)); code != http.StatusForbidden {
		t.Errorf("a teacher can't download the school's entries: %d", code)
	}

	bad := []any{
		map[string]any{"date": "2026-10-22", "description": "Water bill", "lines": []any{line("5206", 50_000, 0), line("1001", 0, 50_000)}},
		map[string]any{"date": "2026-10-22", "description": "Unknown account", "lines": []any{line("9999", 1, 0), line("1001", 0, 1)}},
		map[string]any{"date": "not a day", "description": "", "lines": []any{line("5206", 1, 0)}},
	}
	code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/import/"), map[string]any{"entries": bad})
	problems, _ := res["rows"].([]any)
	if code != http.StatusBadRequest || len(problems) != 2 {
		t.Fatalf("an import with wrong entries names each and adds none: %d %v", code, res)
	}
	if _, list := s.Call(s.head, http.MethodGet, s.path("entries/"), nil); len(list["results"].([]any)) != 2 {
		t.Errorf("nothing was imported: %v", list["results"])
	}
	code, res = s.Call(s.bursar, http.MethodPost, s.path("entries/import/"), map[string]any{"entries": bad[:1]})
	if code != http.StatusCreated || res["added"] != float64(1) {
		t.Fatalf("an import of right entries adds them as drafts: %d %v", code, res)
	}
	_, list := s.Call(s.head, http.MethodGet, s.path("entries/"), nil)
	if first := list["results"].([]any)[0].(map[string]any); first["number"] != "JE-1003" || first["status"] != "draft" || first["description"] != "Water bill" {
		t.Errorf("the imported entry is a draft under the next number: %v", first)
	}
	if list["next"] != "JE-1004" {
		t.Errorf("the list names the number the next entry takes: %v", list["next"])
	}
}

func TestAccountingOverviewFromTheLedger(t *testing.T) {
	s := setup(t)
	now := s.Term(s.id)
	var last int64
	if err := s.Pool.QueryRow(context.Background(), `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 150, current_date - 60, false, $1, 'Term 2') RETURNING id`, s.id).Scan(&last); err != nil {
		t.Fatal(err)
	}
	for _, a := range []struct {
		code, kind, sub string
		opening         int64
	}{
		{"1001", "asset", "Current Assets", 1_000_000}, {"1500", "asset", "Fixed Assets", 3_000_000},
		{"2001", "liability", "Current Liabilities", 500_000}, {"3002", "equity", "Capital & Reserves", 3_500_000},
		{"4101", "income", "School Fees", 0}, {"5205", "expense", "Operational Expenses", 0},
	} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": a.sub, "opening_minor": a.opening}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	post := func(day string, debit, credit string, amount int64) {
		t.Helper()
		lines := []any{map[string]any{"account": debit, "debit_minor": amount, "credit_minor": 0}, map[string]any{"account": credit, "debit_minor": 0, "credit_minor": amount}}
		_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": day, "description": "Entry", "lines": lines})
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+strconv.FormatInt(testkit.ID(e), 10)+"/post/"), nil); code != http.StatusOK {
			t.Fatalf("post: %d %v", code, res)
		}
	}
	today := time.Now().In(time.FixedZone("EAT", 3*3600)) // the books keep Uganda's days
	post(today.Format("2006-01-02"), "1001", "4101", 600_000)
	post(today.Format("2006-01-02"), "5205", "1001", 200_000)
	post(today.AddDate(0, 0, -100).Format("2006-01-02"), "1001", "4101", 400_000)

	for measure, amount := range map[string]int64{"income": 50, "expenses": 20, "income:" + today.Format("2006-01"): 7} {
		if _, err := s.Pool.Exec(context.Background(), `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, 'accounting', $2, $3, $4)`, s.id, measure, now, amount); err != nil {
			t.Fatal(err)
		}
	}
	code, o := s.Call(s.bursar, http.MethodGet, s.path("overview/"), nil)
	if code != http.StatusOK {
		t.Fatalf("overview: %d %v", code, o)
	}
	if f := o["figures"].(map[string]any); f["income_minor"] != float64(600_050) || f["expenses_minor"] != float64(200_020) {
		t.Errorf("the term's income and expenses from the ledger and brought forward: %v", f)
	}
	if f := o["previous"].(map[string]any); f["income_minor"] != float64(400_000) || f["expenses_minor"] != float64(0) {
		t.Errorf("last term's, for the change: %v", f)
	}
	if o["term"] != float64(now) {
		t.Errorf("the open term: %v", o["term"])
	}
	balances := map[string]float64{}
	for _, b := range o["balances"].([]any) {
		m := b.(map[string]any)
		balances[m["sub"].(string)] = m["balance_minor"].(float64)
	}
	if balances["Current Assets"] != 1_800_000 || balances["Fixed Assets"] != 3_000_000 || balances["Current Liabilities"] != 500_000 || balances["Capital & Reserves"] != 3_500_000 {
		t.Errorf("the top-level balances by sub-category: %v", balances)
	}
	if _, ok := balances["School Fees"]; ok {
		t.Errorf("income and expenses are not balances: %v", balances)
	}
	if o["total_assets_minor"] != float64(4_800_000) {
		t.Errorf("total assets: %v", o["total_assets_minor"])
	}
	trend := o["trend"].(map[string]any)
	months := trend["months"].([]any)
	if trend["year"] != float64(today.Year()) || len(months) != 12 {
		t.Fatalf("the year's months: %v", trend)
	}
	if m := months[today.Month()-1].(map[string]any); m["income_minor"] != float64(600_007) || m["expenses_minor"] != float64(200_000) {
		t.Errorf("this month's income and expenses, with what was brought forward: %v", m)
	}
	_, o = s.Call(s.head, http.MethodGet, s.path("overview/?term="+strconv.FormatInt(last, 10)+"&year="+strconv.Itoa(today.Year()-1)), nil)
	if f := o["figures"].(map[string]any); f["income_minor"] != float64(400_000) || o["previous"] != nil || o["trend"].(map[string]any)["year"] != float64(today.Year()-1) {
		t.Errorf("last term, with no term before it, and last year's trend: %v", o)
	}
	if code, _ := s.Call(s.head, http.MethodGet, s.path("overview/?year=12"), nil); code != http.StatusBadRequest {
		t.Errorf("a year that isn't one: %d", code)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("overview/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the books: %d", code)
	}
}

func TestVendorBillsApprovedAndPaidThroughTheLedger(t *testing.T) {
	s := setup(t)
	for _, a := range []struct{ code, kind string }{{"5205", "expense"}, {"2001", "liability"}, {"1001", "asset"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	today := time.Now().Format("2006-01-02")
	bill := map[string]any{"vendor": "UMEME", "description": "Power", "account": "5205", "amount_minor": 850_000, "date": today, "due": today}
	code, b := s.Call(s.bursar, http.MethodPost, s.path("bills/"), bill)
	if code != http.StatusCreated || b["number"] != "B-0001" || b["status"] != "pending" {
		t.Fatalf("record a bill: %d %v", code, b)
	}
	id := strconv.FormatInt(testkit.ID(b), 10)
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("bills/"+id+"/approve/"), nil); code != http.StatusConflict {
		t.Errorf("approving with no Accounts Payable account: %d %v", code, res)
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_accounts SET role = 'payable' WHERE school_id = $1 AND code = '2001'`, s.id); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Pool.Exec(context.Background(), `UPDATE fin_accounts SET role = 'bank' WHERE school_id = $1 AND code = '1001'`, s.id); err != nil {
		t.Fatal(err)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("bills/"+id+"/pay/"), nil); code != http.StatusConflict {
		t.Errorf("paying a bill not yet approved: %d", code)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("bills/"+id+"/approve/"), nil); code != http.StatusOK || res["status"] != "approved" {
		t.Fatalf("approve: %d %v", code, res)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("bills/"+id+"/approve/"), nil); code != http.StatusConflict {
		t.Errorf("approving twice: %d", code)
	}
	balances := func() map[string]float64 {
		_, chart := s.Call(s.head, http.MethodGet, s.path("accounts/"), nil)
		out := map[string]float64{}
		for _, a := range chart["accounts"].([]any) {
			m := a.(map[string]any)
			out[m["code"].(string)] = m["balance_minor"].(float64)
		}
		return out
	}
	if b := balances(); b["5205"] != 850_000 || b["2001"] != 850_000 || b["1001"] != 0 {
		t.Errorf("approving owes the vendor: %v", b)
	}
	if code, res := s.Call(s.bursar, http.MethodPost, s.path("bills/"+id+"/pay/"), nil); code != http.StatusOK || res["status"] != "paid" {
		t.Fatalf("pay: %d %v", code, res)
	}
	if b := balances(); b["5205"] != 850_000 || b["2001"] != 0 || b["1001"] != -850_000 {
		t.Errorf("paying clears the vendor from the bank: %v", b)
	}

	bill["status"], bill["vendor"] = "draft", "ICT Solutions"
	if code, d := s.Call(s.bursar, http.MethodPost, s.path("bills/"), bill); code != http.StatusCreated || d["number"] != "B-0002" || d["status"] != "draft" {
		t.Errorf("a draft bill: %d %v", code, d)
	} else if code, _ := s.Call(s.bursar, http.MethodPost, s.path("bills/"+strconv.FormatInt(testkit.ID(d), 10)+"/approve/"), nil); code != http.StatusConflict {
		t.Errorf("a draft isn't approved until it is sent: %d", code)
	}
	_, list := s.Call(s.bursar, http.MethodGet, s.path("bills/"), nil)
	if rows := list["results"].([]any); len(rows) != 2 || rows[0].(map[string]any)["number"] != "B-0002" || rows[1].(map[string]any)["paid_at"] == nil {
		t.Errorf("the bills, newest first: %v", rows)
	}
	for _, bad := range []map[string]any{
		{"vendor": "", "account": "5205", "amount_minor": 1, "date": today, "due": today},
		{"vendor": "X", "account": "1001", "amount_minor": 1, "date": today, "due": today},
		{"vendor": "X", "account": "5205", "amount_minor": 0, "date": today, "due": today},
		{"vendor": "X", "account": "5205", "amount_minor": 1, "date": today, "due": "2000-01-01"},
	} {
		if code, _ := s.Call(s.bursar, http.MethodPost, s.path("bills/"), bad); code != http.StatusBadRequest {
			t.Errorf("a bill that can't be kept %v: %d", bad, code)
		}
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("bills/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the bills: %d", code)
	}
}

func TestBankStatementsReconciledAgainstTheBooks(t *testing.T) {
	s := setup(t)
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"4101", "income"}, {"5205", "expense"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main", "is_bank": a.code == "1001"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	day := time.Now().In(time.FixedZone("EAT", 3*3600))
	month := day.Format("2006-01")
	post := func(debit, credit string, amount int64) {
		t.Helper()
		lines := []any{map[string]any{"account": debit, "debit_minor": amount, "credit_minor": 0}, map[string]any{"account": credit, "debit_minor": 0, "credit_minor": amount}}
		_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": day.Format("2006-01-02"), "description": "Entry", "lines": lines})
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("entries/"+strconv.FormatInt(testkit.ID(e), 10)+"/post/"), nil); code != http.StatusOK {
			t.Fatalf("post: %d %v", code, res)
		}
	}
	post("1001", "4101", 500_000)
	post("5205", "1001", 120_000)
	date := day.Format("2006-01-02")
	statement := map[string]any{"account": "1001", "month": month, "label": "Stanbic Bank – Main Account", "closing_minor": 680_000, "lines": []any{
		map[string]any{"date": date, "description": "Fees deposit", "amount_minor": 500_000},
		map[string]any{"date": date, "description": "UMEME", "amount_minor": -120_000},
		map[string]any{"date": date, "description": "Deposit not yet in the books", "amount_minor": 300_000},
	}}
	code, st := s.Call(s.bursar, http.MethodPost, s.path("bank/statements/"), statement)
	if code != http.StatusCreated || st["bank_minor"] != float64(680_000) || st["book_minor"] != float64(380_000) || st["matched"] != float64(0) || st["lines"] != float64(3) {
		t.Fatalf("load a statement: %d %v", code, st)
	}
	if code, _ := s.Call(s.bursar, http.MethodPost, s.path("bank/statements/"), statement); code != http.StatusConflict {
		t.Errorf("a second statement for the same month: %d", code)
	}
	id := strconv.FormatInt(testkit.ID(st), 10)
	code, st = s.Call(s.bursar, http.MethodPost, s.path("bank/statements/"+id+"/reconcile/"), nil)
	if code != http.StatusOK || st["matched"] != float64(2) || st["newly_matched"] != float64(2) || st["unreconciled_minor"] != float64(300_000) || st["unmatched_lines"] != float64(1) {
		t.Fatalf("reconcile matches the lines the books have: %d %v", code, st)
	}
	post("1001", "4101", 300_000)
	_, st = s.Call(s.bursar, http.MethodPost, s.path("bank/statements/"+id+"/reconcile/"), nil)
	if st["matched"] != float64(3) || st["newly_matched"] != float64(1) || st["unreconciled_minor"] != float64(0) || st["book_minor"] != float64(680_000) {
		t.Errorf("once the deposit is in the books, it reconciles: %v", st)
	}
	_, list := s.Call(s.bursar, http.MethodGet, s.path("bank/"), nil)
	if rows := list["results"].([]any); len(rows) != 1 || rows[0].(map[string]any)["label"] != "Stanbic Bank – Main Account" || rows[0].(map[string]any)["month"] != month {
		t.Errorf("the statements: %v", list)
	}
	for _, bad := range []map[string]any{
		{"account": "5205", "month": "2026-01", "label": "X", "closing_minor": 0, "lines": []any{}},
		{"account": "1001", "month": "2026-13", "label": "X", "closing_minor": 0, "lines": []any{}},
		{"account": "1001", "month": "2025-01", "label": "X", "closing_minor": 0, "lines": []any{map[string]any{"date": "2025-01-01", "description": "X", "amount_minor": 0}}},
		{"account": "1001", "month": "2025-01", "label": "X", "closing_minor": 0, "lines": []any{map[string]any{"date": "2025-02-01", "description": "X", "amount_minor": 5}}},
	} {
		if code, _ := s.Call(s.bursar, http.MethodPost, s.path("bank/statements/"), bad); code != http.StatusBadRequest {
			t.Errorf("a statement that can't be kept %v: %d", bad, code)
		}
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("bank/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the bank: %d", code)
	}
}

func TestTermBudgetAgainstWhatWasSpent(t *testing.T) {
	s := setup(t)
	now := s.Term(s.id)
	for _, a := range []struct{ code, kind string }{{"1001", "asset"}, {"5205", "expense"}, {"5301", "expense"}} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": a.code, "type": a.kind, "sub": "Main"}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	lines := []any{map[string]any{"account": "5205", "debit_minor": 460, "credit_minor": 0}, map[string]any{"account": "1001", "debit_minor": 0, "credit_minor": 460}}
	_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": time.Now().Format("2006-01-02"), "description": "Rent", "lines": lines})
	s.Call(s.bursar, http.MethodPost, s.path("entries/"+strconv.FormatInt(testkit.ID(e), 10)+"/post/"), nil)

	_, o := s.Call(s.head, http.MethodGet, s.path("overview/"), nil)
	if o["budget"] != nil {
		t.Errorf("no budget yet: %v", o["budget"])
	}
	budget := map[string]any{"lines": []any{map[string]any{"account": "5205", "amount_minor": 400}, map[string]any{"account": "5301", "amount_minor": 100}}}
	code, b := s.Call(s.bursar, http.MethodPut, s.path("budget/"), budget)
	if code != http.StatusOK || b["term"] != float64(now) || b["budget_minor"] != float64(500) || b["spent_minor"] != float64(460) {
		t.Fatalf("set the term's budget: %d %v", code, b)
	}
	if rows := b["lines"].([]any); len(rows) != 2 || rows[0].(map[string]any)["spent_minor"] != float64(460) || rows[1].(map[string]any)["spent_minor"] != float64(0) {
		t.Errorf("each line against what was spent: %v", rows)
	}
	_, o = s.Call(s.head, http.MethodGet, s.path("overview/"), nil)
	if bu := o["budget"].(map[string]any); bu["budget_minor"] != float64(500) || bu["spent_minor"] != float64(460) {
		t.Errorf("the overview's budget utilisation: %v", bu)
	}
	budget["lines"] = []any{map[string]any{"account": "5205", "amount_minor": 1000}}
	_, b = s.Call(s.bursar, http.MethodPut, s.path("budget/"), budget)
	if b["budget_minor"] != float64(1000) || len(b["lines"].([]any)) != 1 {
		t.Errorf("setting the budget again replaces it: %v", b)
	}
	if code, _ := s.Call(s.bursar, http.MethodPut, s.path("budget/"), map[string]any{"lines": []any{map[string]any{"account": "1001", "amount_minor": 5}}}); code != http.StatusBadRequest {
		t.Errorf("only expenses are budgeted: %d", code)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("budget/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the budget: %d", code)
	}
}

func TestFinancialReportsForATerm(t *testing.T) {
	s := setup(t)
	s.Term(s.id)
	for _, a := range []struct {
		code, kind, sub string
		opening         int64
		bank            bool
	}{
		{"1001", "asset", "Current Assets", 1000, true}, {"1500", "asset", "Fixed Assets", 3000, false},
		{"2001", "liability", "Current Liabilities", 500, false}, {"3002", "equity", "Capital & Reserves", 3500, false},
		{"4101", "income", "School Fees", 0, false}, {"5205", "expense", "Operational Expenses", 0, false},
	} {
		if code, res := s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a.code, "name": "Acc " + a.code, "type": a.kind, "sub": a.sub, "opening_minor": a.opening, "is_bank": a.bank}); code != http.StatusCreated {
			t.Fatalf("add %s: %d %v", a.code, code, res)
		}
	}
	for _, e := range []struct {
		debit, credit string
		amount        int64
	}{{"1001", "4101", 600}, {"5205", "1001", 200}} {
		lines := []any{map[string]any{"account": e.debit, "debit_minor": e.amount, "credit_minor": 0}, map[string]any{"account": e.credit, "debit_minor": 0, "credit_minor": e.amount}}
		_, d := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": time.Now().Format("2006-01-02"), "description": "Entry " + e.debit, "lines": lines})
		s.Call(s.bursar, http.MethodPost, s.path("entries/"+strconv.FormatInt(testkit.ID(d), 10)+"/post/"), nil)
	}
	s.Call(s.bursar, http.MethodPut, s.path("budget/"), map[string]any{"lines": []any{map[string]any{"account": "5205", "amount_minor": 300}}})

	pair, err := s.Tokens.IssuePair(s.head)
	if err != nil {
		t.Fatal(err)
	}
	csv := func(kind string) string {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, s.path("reports/"+kind+"/?format=csv"), nil)
		req.Header.Set("Authorization", "Bearer "+pair.Access)
		rec := httptest.NewRecorder()
		s.Router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/csv") {
			t.Fatalf("%s: %d %s", kind, rec.Code, rec.Body.String())
		}
		return rec.Body.String()
	}
	for kind, want := range map[string][]string{
		"trial-balance":      {"Code,Account,Debit (UGX),Credit (UGX)", "1001,Acc 1001,1400,", "2001,Acc 2001,,500", "4101,Acc 4101,,600", "Total,,4600,4600"},
		"income-expenditure": {"4101,Acc 4101,600", "Total income,,600", "5205,Acc 5205,200", "Total expenses,,200", "Surplus,,400"},
		"balance-sheet":      {"Total assets,,4400", "Total liabilities,,500", "Surplus to date,,400", "Total liabilities and equity,,4400"},
		"general-ledger":     {"1001 Acc 1001,,,,,", ",,Opening balance,,,1000", ",JE-1001,Entry 1001,600,,1600", ",JE-1002,Entry 5205,,200,1400", ",,Closing balance,,,1400"},
		"cash-flow":          {"Opening cash,1000", "Received from fees and other income,600", "Paid for expenses,-200", "Net change in cash,400", "Closing cash,1400"},
		"budget-vs-actual":   {"5205,Acc 5205,300,200,100,67%", "Total,,300,200,100,67%"},
	} {
		got := csv(kind)
		for _, line := range want {
			if !strings.Contains(got, line+"\n") {
				t.Errorf("%s is missing %q:\n%s", kind, line, got)
			}
		}
	}
	req := httptest.NewRequest(http.MethodGet, s.path("reports/balance-sheet/"), nil)
	req.Header.Set("Authorization", "Bearer "+pair.Access)
	rec := httptest.NewRecorder()
	s.Router.ServeHTTP(rec, req)
	if body := rec.Body.String(); rec.Code != http.StatusOK || !strings.HasPrefix(body, "%PDF-1.4") || !strings.Contains(body, "Balance Sheet") || !strings.Contains(rec.Header().Get("Content-Disposition"), "balance-sheet-") {
		t.Errorf("the PDF: %d %s", rec.Code, rec.Header())
	}
	if code, _ := s.Call(s.head, http.MethodGet, s.path("reports/horoscope/"), nil); code != http.StatusNotFound {
		t.Errorf("a report Maple doesn't make: %d", code)
	}
	if code, _ := s.Call(s.teacher, http.MethodGet, s.path("reports/trial-balance/"), nil); code != http.StatusForbidden {
		t.Errorf("a teacher doesn't see the reports: %d", code)
	}
}

// upload sends one file as a form's "file", as the app does.
func upload(t *testing.T, s booksSchool, user int64, path, name string, data []byte) (int, string) {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("file", name)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write(data)
	_ = form.Close()
	req := httptest.NewRequest(http.MethodPost, path, &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	return s.Raw(user, req)
}

func TestAnEntryKeepsItsReceiptsAndOpensThem(t *testing.T) {
	s := setup(t)
	for _, a := range [][3]string{{"1001", "Cash at Bank", "asset"}, {"4101", "Tuition Fees", "income"}} {
		s.Call(s.bursar, http.MethodPost, s.path("accounts/"), map[string]any{"code": a[0], "name": a[1], "type": a[2], "sub": "Main"})
	}
	_, e := s.Call(s.bursar, http.MethodPost, s.path("entries/"), map[string]any{"date": "2026-10-26", "description": "School Fees Collection", "lines": []any{
		map[string]any{"account": "1001", "debit_minor": 450_000, "credit_minor": 0}, map[string]any{"account": "4101", "debit_minor": 0, "credit_minor": 450_000},
	}})
	files := s.path("entries/" + strconv.FormatInt(testkit.ID(e), 10) + "/files/")
	receipt := []byte("%PDF-1.4\n% a receipt\n%%EOF\n")

	if code, _ := upload(t, s, s.teacher, files, "Receipt.pdf", receipt); code != http.StatusForbidden {
		t.Errorf("a teacher can't attach to the school's books: %d", code)
	}
	if code, body := upload(t, s, s.bursar, files, "notes.txt", []byte("just text")); code != http.StatusBadRequest {
		t.Errorf("an attachment is a PDF or a picture: %d %s", code, body)
	}
	code, body := upload(t, s, s.bursar, files, `C:\Scans\Receipt_RCT-20261026-118.pdf`, receipt)
	if code != http.StatusCreated || !strings.Contains(body, `"name":"Receipt_RCT-20261026-118.pdf"`) {
		t.Fatalf("a receipt is attached under its own name: %d %s", code, body)
	}

	_, list := s.Call(s.bursar, http.MethodGet, s.path("entries/"), nil)
	attached := list["results"].([]any)[0].(map[string]any)["attachments"].([]any)
	if len(attached) != 1 || attached[0].(map[string]any)["name"] != "Receipt_RCT-20261026-118.pdf" || attached[0].(map[string]any)["size"] != float64(len(receipt)) {
		t.Fatalf("the entry lists its attachments: %v", attached)
	}
	file := files + strconv.FormatInt(int64(attached[0].(map[string]any)["id"].(float64)), 10) + "/"
	if code, got := s.Raw(s.bursar, httptest.NewRequest(http.MethodGet, file, nil)); code != http.StatusOK || got != string(receipt) {
		t.Errorf("the receipt opens as it was attached: %d %q", code, got)
	}
	if code, _ := s.Raw(s.outsider, httptest.NewRequest(http.MethodGet, file, nil)); code != http.StatusForbidden {
		t.Errorf("another school's head can't open it: %d", code)
	}
	if code, _ := s.Raw(s.head, httptest.NewRequest(http.MethodGet, s.path("entries/999999/files/1/"), nil)); code != http.StatusNotFound {
		t.Errorf("no such entry: %d", code)
	}
}
