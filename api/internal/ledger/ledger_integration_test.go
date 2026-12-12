package ledger

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"math/big"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// book is a test's own corner of the ledger: its keys share a prefix and its dates fall in a month no other
// test uses, so balances and period locks never meet another test's entries. Its entries are purged after.
type book struct {
	t      *testing.T
	w      *testkit.World
	pool   *pgxpool.Pool
	prefix string
	month  time.Time
}

func newBook(t *testing.T) book {
	w := testkit.New(t)
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	year, _ := rand.Int(rand.Reader, big.NewInt(800))
	bk := book{t: t, w: w, pool: w.Pool, prefix: "test:" + hex.EncodeToString(b) + ":",
		month: time.Date(2200+int(year.Int64()), time.March, 1, 0, 0, 0, 0, time.UTC)}
	t.Cleanup(bk.purge)
	return bk
}

func (b book) purge() {
	ctx := context.Background()
	err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`); err != nil {
			return err
		}
		for _, q := range []string{
			`DELETE FROM wallet_topups WHERE idempotency_key LIKE $1 || '%'`,
			`DELETE FROM wallet_accounts WHERE holder_id IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')
			   AND NOT EXISTS (SELECT 1 FROM wallet_topups t WHERE t.holder_id = wallet_accounts.holder_id) AND $1 <> ''`,
			`DELETE FROM ledger_deferrals WHERE idempotency_key LIKE $1 || '%'`,
			`DELETE FROM wht_ledgers WHERE entry_key LIKE $1 || '%'`,
			`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key LIKE $1 || '%')`,
			`DELETE FROM journal_entries WHERE idempotency_key LIKE $1 || '%' AND reverses_id IS NOT NULL`,
			`DELETE FROM journal_entries WHERE idempotency_key LIKE $1 || '%'`,
		} {
			if _, err := tx.Exec(ctx, q, b.prefix); err != nil {
				return err
			}
		}
		remits := []string{}
		for m := 0; m < 3; m++ {
			remits = append(remits, "wht:remit:"+b.month.AddDate(0, m, 0).Format("2006-01"))
		}
		for _, q := range []string{
			`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = ANY($1))`,
			`DELETE FROM journal_entries WHERE idempotency_key = ANY($1)`,
		} {
			if _, err := tx.Exec(ctx, q, remits); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM audit_runs WHERE day BETWEEN $1 AND $2`, b.month, b.month.AddDate(0, 3, 0)); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM ledger_control_runs WHERE day BETWEEN $1 AND $2`, b.month, b.month.AddDate(0, 3, 0)); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM accounting_periods WHERE period_start BETWEEN $1 AND $2`, b.month, b.month.AddDate(0, 2, 0))
		return err
	})
	if err != nil {
		b.t.Errorf("purge the test's ledger: %v", err)
	}
}

func (b book) post(e Entry) (Posted, error) {
	if e.Key != "" {
		e.Key = b.prefix + e.Key
	}
	if e.Date.IsZero() {
		e.Date = b.month.AddDate(0, 0, 4)
	}
	var out Posted
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = Post(context.Background(), tx, e)
		return err
	})
	return out, err
}

func (b book) reverse(id int64, key, reason string) (Posted, error) {
	var out Posted
	err := pgx.BeginFunc(context.Background(), b.pool, func(tx pgx.Tx) error {
		var err error
		out, err = Reverse(context.Background(), tx, id, b.prefix+key, b.month.AddDate(0, 0, 9), reason)
		return err
	})
	return out, err
}

// balance is the test's own debit-minus-credit balance on an account up to the end of the next month.
func (b book) balance(account string, entity *Entity) int64 {
	b.t.Helper()
	var n int64
	err := b.pool.QueryRow(context.Background(), `SELECT COALESCE(sum(l.debit_minor - l.credit_minor), 0)::bigint
		FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
		WHERE e.idempotency_key LIKE $1 || '%' AND l.account_code = $2
		  AND ($3::text IS NULL OR (l.entity_type = $3 AND l.entity_id = $4))`,
		b.prefix, account, entityKind(entity), entityID(entity)).Scan(&n)
	if err != nil {
		b.t.Fatal(err)
	}
	return n
}

func entityKind(e *Entity) *string {
	if e == nil {
		return nil
	}
	k := string(e.Kind)
	return &k
}

func entityID(e *Entity) int64 {
	if e == nil {
		return 0
	}
	return e.ID
}

// The spec's Flow A1 entry: a monthly subscription paid by mobile money.
func subscription(key string) Entry {
	return Entry{Key: key, Stream: B2CMarketplace, Description: "S3–S4 monthly plan", Lines: []Line{
		{Account: MobileMoneyClearing, Debit: 121_250},
		{Account: GatewayFees, Debit: 3_750},
		{Account: B2CRevenue, Credit: 125_000},
	}}
}

func TestTheChartOfAccountsIsSeeded(t *testing.T) {
	b := newBook(t)
	want := map[string]string{
		"1000": "asset", "1005": "asset", "1010": "asset", "1020": "asset", "1030": "asset", "1040": "asset", "1050": "asset", "1150": "asset", "1155": "asset",
		"2005": "liability", "2010": "liability", "2020": "liability", "2100": "liability", "2110": "liability", "2120": "liability", "2130": "liability", "2200": "liability", "2300": "liability",
		"4010": "revenue", "4020": "revenue", "4030": "revenue", "4900": "revenue",
		"5010": "expense", "5020": "expense", "5030": "expense", "5100": "expense", "5110": "expense",
	}
	rows, err := b.pool.Query(context.Background(), `SELECT code, account_type, currency FROM chart_of_accounts`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	got := map[string]string{}
	for rows.Next() {
		var code, kind, cur string
		if err := rows.Scan(&code, &kind, &cur); err != nil {
			t.Fatal(err)
		}
		got[code] = kind
		want := "UGX"
		if code == "1030" || code == "1040" {
			want = "USD"
		}
		if cur != want {
			t.Errorf("%s is kept in %s, want %s", code, cur, want)
		}
	}
	for code, kind := range want {
		if got[code] != kind {
			t.Errorf("account %s: want %s, got %q", code, kind, got[code])
		}
	}
}

func TestAnEntryPostsOnceAndBalances(t *testing.T) {
	b := newBook(t)
	first, err := b.post(subscription("momo:tx-1"))
	if err != nil || !first.Created {
		t.Fatalf("post: %+v %v", first, err)
	}
	again, err := b.post(subscription("momo:tx-1"))
	if err != nil || again.Created || again.ID != first.ID {
		t.Errorf("the same idempotency key posts once: %+v %v", again, err)
	}
	if got := b.balance(B2CRevenue, nil); got != -125_000 {
		t.Errorf("revenue is credited once: %d", got)
	}
	if got := b.balance(MobileMoneyClearing, nil); got != 121_250 {
		t.Errorf("clearing is debited once: %d", got)
	}

	unbalanced := subscription("momo:tx-2")
	unbalanced.Lines[0].Debit = 121_249
	if _, err := b.post(unbalanced); !errors.Is(err, ErrUnbalanced) {
		t.Errorf("an unbalanced entry is refused: %v", err)
	}
	for name, e := range map[string]Entry{
		"no lines":          {Key: "x1", Stream: B2CMarketplace},
		"no stream":         {Key: "x2", Lines: subscription("").Lines},
		"a negative amount": {Key: "x3", Stream: B2CMarketplace, Lines: []Line{{Account: OperatingBank, Debit: -5}, {Account: B2CRevenue, Credit: -5}}},
		"both sides":        {Key: "x4", Stream: B2CMarketplace, Lines: []Line{{Account: OperatingBank, Debit: 5, Credit: 5}}},
		"no such account":   {Key: "x5", Stream: B2CMarketplace, Lines: []Line{{Account: "9999", Debit: 5}, {Account: B2CRevenue, Credit: 5}}},
		"no key":            {Stream: B2CMarketplace, Lines: subscription("").Lines},
	} {
		if _, err := b.post(e); err == nil {
			t.Errorf("%s: refused, got nil", name)
		}
	}
}

// The database itself refuses what the Go service would never send: an unbalanced entry at commit, a change or
// deletion of a posted row.
func TestTheDatabaseGuardsTheLedger(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO journal_entries (idempotency_key, revenue_stream, entry_date, description)
			VALUES ($1, 'B2C_MARKETPLACE', $2, 'raw') RETURNING id`, b.prefix+"raw", b.month).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO journal_lines (entry_id, line_no, account_code, debit_minor, credit_minor)
			VALUES ($1, 1, '1000', 500, 0), ($1, 2, '4010', 0, 400)`, id)
		return err
	})
	if err == nil {
		t.Error("an unbalanced entry is refused at commit")
	}

	posted, err := b.post(subscription("momo:tx-3"))
	if err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`UPDATE journal_lines SET debit_minor = debit_minor + 1 WHERE entry_id = $1`,
		`DELETE FROM journal_lines WHERE entry_id = $1`,
		`UPDATE journal_entries SET description = 'changed' WHERE id = $1`,
		`DELETE FROM journal_entries WHERE id = $1`,
	} {
		if _, err := b.pool.Exec(ctx, q, posted.ID); err == nil {
			t.Errorf("posted rows never change: %s", q)
		}
	}
}

// Only B2C marketplace revenue feeds the teacher pools: a B2B or tutoring entry can't touch 2100, 2110, 5100 or 5110.
func TestOnlyB2CRevenueReachesTheTeacherPools(t *testing.T) {
	b := newBook(t)
	accrual := func(stream Stream) Entry {
		return Entry{Key: "pool:" + string(stream), Stream: stream, Lines: []Line{
			{Account: AsyncCOGS, Debit: 1_000}, {Account: AsyncPool, Credit: 1_000},
		}}
	}
	for _, stream := range []Stream{B2BInstitutional, AddonTutoring, Settlement} {
		if _, err := b.post(accrual(stream)); !errors.Is(err, ErrStreamIsolation) {
			t.Errorf("%s can't accrue a teacher pool: %v", stream, err)
		}
	}
	if _, err := b.post(accrual(B2CMarketplace)); err != nil {
		t.Errorf("B2C revenue accrues the pool: %v", err)
	}
	ctx := context.Background()
	err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO journal_entries (idempotency_key, revenue_stream, entry_date, description)
			VALUES ($1, 'B2B_INSTITUTIONAL', $2, 'raw') RETURNING id`, b.prefix+"raw-b2b", b.month).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO journal_lines (entry_id, line_no, account_code, debit_minor, credit_minor)
			VALUES ($1, 1, '5110', 700, 0), ($1, 2, '2110', 0, 700)`, id)
		return err
	})
	if err == nil {
		t.Error("the database keeps B2B entries out of the teacher pools")
	}
}

func TestSubLedgerAndForeignCurrencyLinesSayWhoAndHowMuch(t *testing.T) {
	b := newBook(t)
	teacher := &Entity{Kind: EntityTeacher, ID: 41}
	tutoring := func(key string, payable Line) Entry {
		return Entry{Key: key, Stream: AddonTutoring, Lines: []Line{
			{Account: MobileMoneyClearing, Debit: 38_800}, payable, {Account: TutoringCommission, Credit: 9_700},
		}}
	}
	if _, err := b.post(tutoring("d1-nobody", Line{Account: TeacherPayable, Credit: 29_100})); !errors.Is(err, ErrEntityRequired) {
		t.Errorf("a teacher payable line names the teacher: %v", err)
	}
	if _, err := b.post(tutoring("d1", Line{Account: TeacherPayable, Credit: 29_100, Entity: teacher})); err != nil {
		t.Fatal(err)
	}
	if got := b.balance(TeacherPayable, teacher); got != -29_100 {
		t.Errorf("the teacher's own payable: %d", got)
	}
	if got := b.balance(TeacherPayable, &Entity{Kind: EntityTeacher, ID: 42}); got != 0 {
		t.Errorf("another teacher's payable: %d", got)
	}

	apple := func(key string, foreign *Foreign) Entry {
		return Entry{Key: key, Stream: B2CMarketplace, Lines: []Line{
			{Account: AppleReceivable, Debit: 125_000, Foreign: foreign},
			{Account: AppStoreCommissions, Debit: 22_059},
			{Account: B2CRevenue, Credit: 147_059},
		}}
	}
	if _, err := b.post(apple("c1-no-usd", nil)); !errors.Is(err, ErrForeignRequired) {
		t.Errorf("a USD account line keeps the USD amount and rate: %v", err)
	}
	if _, err := b.post(apple("c1", &Foreign{Currency: "USD", AmountMinor: 3_378, RateMicros: 3_700_000_000})); err != nil {
		t.Errorf("an Apple receivable with its USD amount: %v", err)
	}
}

func TestAClosingPeriodRefusesBackdatedEntriesAndAReversalUndoesAnEntry(t *testing.T) {
	b := newBook(t)
	posted, err := b.post(subscription("momo:tx-4"))
	if err != nil {
		t.Fatal(err)
	}
	reversal, err := b.reverse(posted.ID, "refund:tx-4", "Refunded in full")
	if err != nil || !reversal.Created {
		t.Fatalf("reverse: %+v %v", reversal, err)
	}
	if again, err := b.reverse(posted.ID, "refund:tx-4b", "again"); !errors.Is(err, ErrAlreadyReversed) {
		t.Errorf("an entry is reversed once: %+v %v", again, err)
	}
	for _, account := range []string{B2CRevenue, MobileMoneyClearing, GatewayFees} {
		if got := b.balance(account, nil); got != 0 {
			t.Errorf("%s nets to nothing after the reversal: %d", account, got)
		}
	}

	ctx := context.Background()
	if err := pgx.BeginFunc(ctx, b.pool, func(tx pgx.Tx) error { return SetPeriod(ctx, tx, b.month, PeriodClosing) }); err != nil {
		t.Fatal(err)
	}
	if _, err := b.post(subscription("momo:tx-5")); !errors.Is(err, ErrPeriodLocked) {
		t.Errorf("a closing month takes no entries: %v", err)
	}
	if _, err := b.reverse(posted.ID, "refund:tx-4c", "late"); err == nil {
		t.Error("nor reversals dated in it")
	}
	late := subscription("momo:tx-6")
	late.Date = b.month.AddDate(0, 1, 0)
	if _, err := b.post(late); err != nil {
		t.Errorf("the next month is open: %v", err)
	}
	if _, err := b.pool.Exec(ctx, `INSERT INTO journal_entries (idempotency_key, revenue_stream, entry_date, description) VALUES ($1, 'SETTLEMENT', $2, 'raw')`,
		b.prefix+"raw-closed", b.month.AddDate(0, 0, 2)); err == nil {
		t.Error("the database refuses an entry dated in a closing month")
	}
}

// Every flow's entries post through the real ledger: the database accepts them, the trial balance nets to zero and
// the teacher pools hold only B2C money.
func TestEveryFlowPostsThroughTheLedger(t *testing.T) {
	b := newBook(t)
	p := DefaultPolicy
	day := b.month.AddDate(0, 0, 4)
	pass := Receipt{Gross: 320_000, Fee: 9_600, Clearing: MobileMoneyClearing}
	var all []Entry
	all = append(all, p.Subscription("momo:a", day, Receipt{Gross: 125_000, Fee: 3_750, Clearing: MobileMoneyClearing})...)
	all = append(all, p.TermlyPass("momo:b", day, pass))
	all = append(all, p.TermlyRecognition("revrec:b", day, pass, 1, 3)...)
	all = append(all, p.AppleSubscription("apple:c", day, AppleSale{Gross: 147_059, USDCents: 3_378, RateMicros: 3_700_000_000})...)
	all = append(all, p.AppleSettlement("apple-payout:c", day, AppleSettlement{Booked: 125_000, USDCents: 3_378, RateMicros: 3_750_000_000}),
		p.TutoringPaid("tutoring:d", day, Receipt{Gross: 40_000, Fee: 1_200, Clearing: MobileMoneyClearing}),
		p.TutoringDelivered("tutoring:d", day, Receipt{Gross: 40_000, Fee: 1_200, Clearing: MobileMoneyClearing}, 77),
		p.SchoolInvoice("b2b-invoice:e", day, 22_500_000), p.SchoolRemittance("b2b-remit:e", day, 22_500_000),
		p.SchoolRecognition("revrec:e", day, 22_500_000, 1, 3),
		p.SchoolDirectCollection("b2b-collect:e2", day, OperatingBank, 25_000_000, 2_500_000, 12),
		p.SchoolRebatePayout("b2b-rebate:e2", day, 2_500_000, 12))
	for _, e := range all {
		if _, err := b.post(e); err != nil {
			t.Fatalf("%s: %v", e.Key, err)
		}
	}
	var total int64
	for _, account := range []string{OperatingBank, MobileMoneyClearing, AppleReceivable, USDBank, B2BReceivable, PrepaidGatewayFees,
		DeferredB2C, DeferredB2B, AsyncPool, LivePool, TeacherPayable, TutoringEscrow, SchoolRebate, B2CRevenue, B2BRevenue, TutoringCommission,
		RealizedFX, GatewayFees, AppStoreCommissions, AsyncCOGS, LiveCOGS} {
		total += b.balance(account, nil)
	}
	if total != 0 {
		t.Errorf("the trial balance nets to zero: %d", total)
	}
	if got := b.balance(AsyncPool, nil); got != -(30_313 + 25_867 + 31_250) {
		t.Errorf("the async pool holds the three B2C accruals: %d", got)
	}
	if got := b.balance(LivePool, nil); got != -(18_188 + 15_520 + 18_750) {
		t.Errorf("the live pool holds the three B2C accruals: %d", got)
	}
	if got := b.balance(SchoolRebate, &Entity{Kind: EntitySchool, ID: 12}); got != 0 {
		t.Errorf("the school's rebate is paid: %d", got)
	}
}

// What Maple's ledger owes a teacher in 2120 shows on their earnings page as a marketplace earning they can withdraw,
// once for each line; a payout out of 2120, or a line for someone who isn't a user, adds nothing.
func TestATeachersLedgerEarningsShowOnTheirEarningsPage(t *testing.T) {
	b := newBook(t)
	p := DefaultPolicy
	teacher := b.w.Person("teacher", "", 0)
	day := b.month.AddDate(0, 0, 4)
	paid := Receipt{Gross: 40_000, Fee: 1_200, Clearing: MobileMoneyClearing}
	for _, e := range []Entry{p.TutoringPaid("tutoring:earn", day, paid), p.TutoringDelivered("tutoring:earn", day, paid, teacher),
		p.TutoringDelivered("tutoring:ghost", day, paid, 0x7fff_ffff_0000), p.TeacherPayout("payout:earn", day, teacher, 10_000, OperatingBank, WHT{Base: 10_000, Account: WithholdingTax})} {
		if _, err := b.post(e); err != nil {
			t.Fatalf("%s: %v", e.Key, err)
		}
	}
	if _, err := b.post(p.TutoringDelivered("tutoring:earn", day, paid, teacher)); err != nil {
		t.Fatal(err)
	}
	var count int
	var amount int64
	var source, status, description string
	if err := b.pool.QueryRow(t.Context(), `SELECT count(*), COALESCE(sum(amount_minor), 0)::bigint, min(source_type), min(status), min(description)
		FROM teacher_earning_records WHERE teacher_id = $1`, teacher).Scan(&count, &amount, &source, &status, &description); err != nil {
		t.Fatal(err)
	}
	if count != 1 || amount != 29_100 || source != "marketplace_class" || status != "completed" || description != "Tutoring delivered" {
		t.Errorf("the earning: %d rows, %d, %s %s %q", count, amount, source, status, description)
	}
}

// The audit and withholding tax spec's accounts (Edwin, 12 Dec 2026, section 2; phase 27c).
func TestTheTaxAndVideoLibraryAccountsAreSeeded(t *testing.T) {
	b := newBook(t)
	want := map[string][2]string{
		"1008": {"asset", "Tax Reserve Bank"}, "1610": {"asset", "Video Library"}, "1615": {"asset", "Accumulated Amortisation — Video Library"},
		"2300": {"liability", "WHT Payable — Resident"}, "2305": {"liability", "WHT Payable — Non-Resident"},
		"2310": {"liability", "Current Corporate Income Tax Payable"}, "2320": {"liability", "Deferred Tax"},
		"6100": {"expense", "Current Income Tax Expense"}, "6110": {"expense", "Deferred Income Tax Expense"},
	}
	for code, w := range want {
		var kind, name string
		err := b.pool.QueryRow(context.Background(), `SELECT account_type, name FROM chart_of_accounts WHERE code = $1`, code).Scan(&kind, &name)
		if err != nil {
			t.Errorf("%s: %v", code, err)
			continue
		}
		if kind != w[0] || name != w[1] {
			t.Errorf("%s is %s %q, want %s %q", code, kind, name, w[0], w[1])
		}
	}
}
