package main

// Kampala Hill School's books (school admin › Accounting): the Chart of Accounts design's 94 accounts with their
// sub-categories, parents, descriptions and balances brought forward, and the Journal Entries design's entries, their
// dates moved by the days between the sample's today and the seed's. The chart is laid down before any fee is
// posted, with Maple's roles on the design's own accounts, so the school's fees, payments and bursaries post to them:
// bank 1001, card settlements 1002 (the fees account), cash 1003, mobile money 1004, receivable 1005, fee income 4101
// and bursaries 5109 (Learner Welfare); approved vendor bills go to Accounts Payable 2001. The sample reverses JE-1018 without listing it, so JE-1018 goes in as the fee
// collection JE-1024 refunds. The term's totals (486 entries, 38 drafts and so on) are brought forward under page
// "journals" after counting the entries stored here, and last term's, for the change the tiles show, once the
// school's earlier terms are stored.

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

type sampleLine struct {
	Account string `json:"account"`
	Debit   int64  `json:"debit"`
	Credit  int64  `json:"credit"`
}

type sampleEntry struct {
	ID          string       `json:"id"`
	Date        string       `json:"date"`
	Description string       `json:"description"`
	Lines       []sampleLine `json:"lines"`
	Status      string       `json:"status"`
	CreatedBy   string       `json:"createdBy"`
	CreatedAt   string       `json:"createdAt"`
	PostedAt    string       `json:"postedAt"`
	Recurring   bool         `json:"recurring"`
	Reverses    string       `json:"reverses"`
	Notes       string       `json:"notes"`
	Attachments []string     `json:"attachments"`
}

type sampleBooks struct {
	Accounts []struct {
		Code        string `json:"code"`
		Name        string `json:"name"`
		Type        string `json:"type"`
		Sub         string `json:"sub"`
		Status      string `json:"status"`
		Parent      string `json:"parent"`
		Description string `json:"description"`
		Opening     int64  `json:"opening"`
		Created     string `json:"created"`
		Updated     string `json:"updated"`
	} `json:"accounts"`
	BankCodes []string         `json:"bankCodes"`
	Entries   []sampleEntry    `json:"entries"`
	Totals    map[string]int64 `json:"entryTotals"`
	Today     string           `json:"today"`
}

// schoolAccountRoles are the design's accounts Maple posts a school's money to.
var schoolAccountRoles = map[string]string{
	"1001": "bank", "1002": "card", "1003": "cash", "1004": "mobile", "1005": "receivable", "4101": "fee_income", "5109": "bursary",
	"2001": "payable",
}

// journalsLastTerm gives last term's counts, for the change the tiles show: 12% more entries, 15% more posted, 5%
// fewer drafts and 20% fewer reversals this term.
var journalsLastTerm = map[string]float64{"all": 1.12, "posted": 1.15, "draft": 0.95, "reversing": 0.80}

const (
	sampleStamp  = "Jan 2, 2006, 15:04"
	sampleClock  = "Jan 2, 2006, 03:04 PM"
	entryPrefix  = "JE-"
	journalsPage = "journals"
	maxSampleDay = 3650
	reversedGap  = 7
)

func loadSampleBooks(pages pagesExport) (sampleBooks, error) {
	var admin struct {
		Books sampleBooks `json:"books"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil {
		return sampleBooks{}, fmt.Errorf("the books sample: %w", err)
	}
	if len(admin.Books.Accounts) == 0 {
		return sampleBooks{}, errors.New("the books sample has no accounts")
	}
	return admin.Books, nil
}

// shift moves a sample day by the days between the sample's today and the seed's, in Kampala time.
type shift struct {
	days int
	zone *time.Location
}

func newShift(sampleToday string, now time.Time) (shift, error) {
	zone, err := time.LoadLocation("Africa/Kampala")
	if err != nil {
		return shift{}, err
	}
	then, err := time.ParseInLocation("2006-01-02", sampleToday, zone)
	if err != nil {
		return shift{}, fmt.Errorf("the sample's today: %w", err)
	}
	local := now.In(zone)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, zone)
	days := int(math.Round(today.Sub(then).Hours() / 24))
	if days < -maxSampleDay || days > maxSampleDay {
		return shift{}, fmt.Errorf("the sample's today %s is too far from now", sampleToday)
	}
	return shift{days: days, zone: zone}, nil
}

// today is the seed's day, in Kampala.
func (sh shift) today() time.Time {
	local := time.Now().In(sh.zone)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, sh.zone)
}

func (sh shift) stamp(label, layout string) (time.Time, error) {
	at, err := time.ParseInLocation(layout, label, sh.zone)
	if err != nil {
		return time.Time{}, fmt.Errorf("sample time %q: %w", label, err)
	}
	return at.AddDate(0, 0, sh.days), nil
}

// chartGrowth is the design's "12% vs. last year" on Total Accounts: the chart's accounts that stood a year before.
const chartGrowth = 1.12

// addedDays spaces the accounts the school added this year a month apart.
const addedDays = 30

// addedThisYear gives the accounts the school added within the year, and how many days before today each was: the
// design's 12% more accounts than a year before, taken from the end of its list (not the account the page opens on,
// nor one Maple posts to, whose dates the design shows).
func addedThisYear(books sampleBooks) map[string]int {
	n := len(books.Accounts) - int(math.Round(float64(len(books.Accounts))/chartGrowth))
	added := map[string]int{}
	for i := len(books.Accounts) - 1; i >= 0 && len(added) < n; i-- {
		code := books.Accounts[i].Code
		if _, role := schoolAccountRoles[code]; role {
			continue
		}
		added[code] = (len(added) + 1) * addedDays
	}
	return added
}

// seedSchoolChart lays down the school's chart of accounts, its roles included, before any fee posts.
func (s *seeder) seedSchoolChart(books sampleBooks, school, head int64, sh shift) error {
	bank := map[string]bool{}
	for _, code := range books.BankCodes {
		bank[code] = true
	}
	added := addedThisYear(books)
	for _, a := range books.Accounts {
		created, err := sh.stamp(a.Created, sampleStamp)
		if err != nil {
			return err
		}
		if days, ok := added[a.Code]; ok {
			clock := time.Duration(created.Hour())*time.Hour + time.Duration(created.Minute())*time.Minute
			created = sh.today().AddDate(0, 0, -days).Add(clock)
		}
		updated, err := sh.stamp(a.Updated, sampleStamp)
		if err != nil {
			return err
		}
		var role *string
		if r, ok := schoolAccountRoles[a.Code]; ok {
			role = &r
		}
		if err := s.exec(`INSERT INTO fin_accounts (school_id, code, name, kind, sub, status, description, opening_minor, is_bank,
				role, created_by, created_at, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT (school_id, code) DO NOTHING`,
			school, a.Code, a.Name, strings.ToLower(a.Type), a.Sub, strings.ToLower(a.Status), a.Description,
			minor(a.Opening), bank[a.Code], role, head, created, updated); err != nil {
			return fmt.Errorf("account %s: %w", a.Code, err)
		}
	}
	for _, a := range books.Accounts {
		if a.Parent == "" {
			continue
		}
		if err := s.exec(`UPDATE fin_accounts c SET parent_id = p.id FROM fin_accounts p
			WHERE c.school_id = $1 AND c.code = $2 AND p.school_id = $1 AND p.code = $3`, school, a.Code, a.Parent); err != nil {
			return fmt.Errorf("account %s's parent: %w", a.Code, err)
		}
	}
	return nil
}

// withReversed adds each entry the sample reverses without listing: the original, posted a week before, or the day
// before the open term starts (termStart, a sample day) when a week before is still in the term, so the term lists
// only the design's own entries.
func withReversed(entries []sampleEntry, termStart string) ([]sampleEntry, error) {
	start, err := time.Parse("2006-01-02", termStart)
	if err != nil {
		return nil, fmt.Errorf("the term's start %q: %w", termStart, err)
	}
	out := append([]sampleEntry{}, entries...)
	listed := map[string]bool{}
	for _, e := range entries {
		listed[e.ID] = true
	}
	for _, e := range entries {
		if e.Reverses == "" || listed[e.Reverses] {
			continue
		}
		day, err := time.Parse("2006-01-02", e.Date)
		if err != nil {
			return nil, fmt.Errorf("%s's date: %w", e.ID, err)
		}
		before := day.AddDate(0, 0, -reversedGap)
		if !before.Before(start) {
			before = start.AddDate(0, 0, -1)
		}
		original := sampleEntry{
			ID: e.Reverses, Date: before.Format("2006-01-02"), Description: "School Fees Collection", Status: "Posted",
			CreatedBy: e.CreatedBy, CreatedAt: before.Format("Jan 2, 2006") + ", 09:15 AM", Notes: "Term fees received; refunded by " + e.ID + ".",
		}
		original.PostedAt = original.CreatedAt
		for _, l := range e.Lines {
			original.Lines = append(original.Lines, sampleLine{Account: l.Account, Debit: l.Credit, Credit: l.Debit})
		}
		listed[e.Reverses] = true
		out = append(out, original)
	}
	return out, nil
}

// inTerm reports whether the entry falls in the term starting termStart (both sample days).
func inTerm(e sampleEntry, termStart string) bool {
	return e.Date >= termStart
}

func entryNumber(id string) (int, error) {
	n, err := strconv.Atoi(strings.TrimPrefix(id, entryPrefix))
	if err != nil {
		return 0, fmt.Errorf("entry number %q: %w", id, err)
	}
	return n, nil
}

// seedSchoolJournals stores the sample's journal entries, originals before their reversals, and counts each tab.
func (s *seeder) seedSchoolJournals(books sampleBooks, school int64, sh shift) (map[string]int64, error) {
	var start time.Time
	if err := s.pool.QueryRow(s.ctx, `SELECT start_date FROM scheduling_academicterm WHERE id = (`+openTermQuery+`)`, school).Scan(&start); err != nil {
		return nil, fmt.Errorf("the open term's start: %w", err)
	}
	termStart := start.AddDate(0, 0, -sh.days).Format("2006-01-02")
	entries, err := withReversed(books.Entries, termStart)
	if err != nil {
		return nil, err
	}
	ordered := make([]sampleEntry, 0, len(entries))
	for _, reversal := range []bool{false, true} {
		for _, e := range entries {
			if (e.Reverses != "") == reversal {
				ordered = append(ordered, e)
			}
		}
	}
	ids := map[string]int64{}
	counts := map[string]int64{"all": 0, "draft": 0, "posted": 0, "reversing": 0, "recurring": 0}
	for _, e := range ordered {
		author, err := s.bookAuthor(e.CreatedBy, school)
		if err != nil {
			return nil, err
		}
		id, err := s.storeEntry(e, school, author, ids[e.Reverses], sh)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", e.ID, err)
		}
		ids[e.ID] = id
		if err := s.attachSampleFiles(e, id, school, author); err != nil {
			return nil, fmt.Errorf("%s's attachments: %w", e.ID, err)
		}
		if !inTerm(e, termStart) {
			continue
		}
		counts["all"]++
		switch {
		case e.Reverses != "":
			counts["reversing"]++
		case e.Status == "Draft":
			counts["draft"]++
		default:
			counts["posted"]++
		}
		if e.Recurring {
			counts["recurring"]++
		}
	}
	return counts, nil
}

// bookAuthor is the school's accounts-office registrar who wrote an entry. The sample's authors ("Grace A.") share
// names with sample learners, so they have their own sign-in and stay out of the names other steps look up.
func (s *seeder) bookAuthor(name string, school int64) (int64, error) {
	id, err := s.scalar(`INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ($1, false, $2, $3, 'UG', 'teacher', false, true, false, now(), true, now())
		ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`,
		s.password, emailFor(name+" accounts office"), name)
	if err != nil {
		return 0, fmt.Errorf("the accounts office's %s: %w", name, err)
	}
	return id, s.exec(`INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		SELECT 'registrar', 'active', now(), $1, $2 WHERE NOT EXISTS (
		  SELECT 1 FROM institutions_institutionmembership WHERE institution_id = $1 AND user_id = $2)`, school, id)
}

// storeEntry writes one entry, once; a posted one also goes to the ledger as a balanced journal, in one transaction.
func (s *seeder) storeEntry(e sampleEntry, school, author, reverses int64, sh shift) (int64, error) {
	number, err := entryNumber(e.ID)
	if err != nil {
		return 0, err
	}
	if id, err := s.scalar(`SELECT id FROM fin_manual_entries WHERE school_id = $1 AND number = $2`, school, number); err == nil {
		return id, nil
	}
	day, err := sh.stamp(e.Date, "2006-01-02")
	if err != nil {
		return 0, err
	}
	created, err := sh.stamp(e.CreatedAt, sampleClock)
	if err != nil {
		return 0, err
	}
	var postedAt *time.Time
	if e.Status != "Draft" {
		at := created
		if e.PostedAt != "" {
			if at, err = sh.stamp(e.PostedAt, sampleClock); err != nil {
				return 0, err
			}
		}
		postedAt = &at
	}
	var id int64
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		var journal *int64
		if postedAt != nil {
			var j int64
			if err := tx.QueryRow(s.ctx, `INSERT INTO fin_journals (school_id, kind, reference, memo, created_by, created_at)
				VALUES ($1, 'adjustment', $2, $3, $4, $5) RETURNING id`, school, e.ID, e.Description, author, day).Scan(&j); err != nil {
				return fmt.Errorf("journal: %w", err)
			}
			for _, l := range e.Lines {
				if _, err := tx.Exec(s.ctx, `INSERT INTO fin_entries (journal_id, account_id, currency, debit_minor, credit_minor)
					SELECT $1, id, 'UGX', $2, $3 FROM fin_accounts WHERE school_id = $4 AND code = $5`,
					j, minor(l.Debit), minor(l.Credit), school, l.Account); err != nil {
					return fmt.Errorf("ledger line %s: %w", l.Account, err)
				}
			}
			journal = &j
		}
		status, postedBy := "draft", (*int64)(nil)
		if postedAt != nil {
			status, postedBy = "posted", &author
		}
		var reversed *int64
		if reverses > 0 {
			reversed = &reverses
		}
		if err := tx.QueryRow(s.ctx, `INSERT INTO fin_manual_entries (school_id, number, entry_date, description, notes, status,
				recurring, reverses_id, created_by, created_at, posted_by, posted_at, journal_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
			school, number, day, e.Description, e.Notes, status, e.Recurring, reversed, author, created, postedBy, postedAt, journal).Scan(&id); err != nil {
			return fmt.Errorf("entry: %w", err)
		}
		for _, l := range e.Lines {
			if _, err := tx.Exec(s.ctx, `INSERT INTO fin_manual_lines (entry_id, account_id, debit_minor, credit_minor)
				SELECT $1, id, $2, $3 FROM fin_accounts WHERE school_id = $4 AND code = $5`,
				id, minor(l.Debit), minor(l.Credit), school, l.Account); err != nil {
				return fmt.Errorf("line %s: %w", l.Account, err)
			}
		}
		return nil
	})
	return id, err
}

func journalTotals(books sampleBooks) map[string]int64 {
	want := map[string]int64{}
	for key, n := range books.Totals {
		want[strings.ToLower(key)] = n
	}
	return want
}

const openTermQuery = `SELECT id FROM scheduling_academicterm WHERE institution_id = $1
	ORDER BY (current_date BETWEEN start_date AND end_date) DESC, is_active DESC, start_date DESC LIMIT 1`

// storeJournalFigures brings forward what the term's records don't hold: the design's term totals less the entries
// stored here.
func (s *seeder) storeJournalFigures(books sampleBooks, school int64, held map[string]int64) error {
	term, err := s.scalar(openTermQuery, school)
	if err != nil {
		return fmt.Errorf("the open term: %w", err)
	}
	for measure, total := range journalTotals(books) {
		if err := s.bringForward(school, term, measure, total-held[measure]); err != nil {
			return err
		}
	}
	return nil
}

// seedJournalsLastTerm brings forward last term's counts, for the change the tiles show. It runs once the school's
// earlier terms are stored (admissions.go).
func (s *seeder) seedJournalsLastTerm() error {
	books, err := loadSampleBooks(s.pages)
	if err != nil {
		return err
	}
	school := s.schools[1]
	term, err := s.scalar(openTermQuery, school)
	if err != nil {
		return fmt.Errorf("the open term: %w", err)
	}
	last, err := s.scalar(`SELECT id FROM scheduling_academicterm WHERE institution_id = $1
		AND end_date < (SELECT start_date FROM scheduling_academicterm WHERE id = $2) ORDER BY end_date DESC LIMIT 1`, school, term)
	if err != nil {
		return fmt.Errorf("last term: %w", err)
	}
	want := journalTotals(books)
	for measure, growth := range journalsLastTerm {
		if err := s.bringForward(school, last, measure, int64(math.Round(float64(want[measure])/growth))); err != nil {
			return err
		}
	}
	return nil
}

func (s *seeder) bringForward(school, term int64, measure string, amount int64) error {
	if amount < 0 {
		return fmt.Errorf("journals %s: the records already exceed the design's figure", measure)
	}
	return s.exec(`INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (school_id, page, measure, term_id) DO UPDATE SET amount = EXCLUDED.amount`, school, journalsPage, measure, term, amount)
}

// seedSchoolBooks lays down Kampala Hill's chart, then its journal entries and the figures brought forward. It runs
// before the school's fees are posted, so they post to the design's accounts.
func (s *seeder) seedSchoolBooks(school, head int64, now time.Time) error {
	books, err := loadSampleBooks(s.pages)
	if err != nil {
		return err
	}
	sh, err := newShift(books.Today, now)
	if err != nil {
		return err
	}
	if err := s.seedSchoolChart(books, school, head, sh); err != nil {
		return err
	}
	held, err := s.seedSchoolJournals(books, school, sh)
	if err != nil {
		return err
	}
	return s.storeJournalFigures(books, school, held)
}

// Where the receipt's columns sit on the page.
const (
	receiptLeft   = 50
	receiptRight  = 545
	receiptTitle  = 18
	receiptBody   = 11
	receiptLine   = 18
	receiptHeader = 28
)

// entryReceipt lays out the receipt the sample keeps with an entry: the school, the receipt's number (from its file
// name), the entry, its day and its amount.
func entryReceipt(school string, e sampleEntry, name string) []byte {
	var amount int64
	for _, l := range e.Lines {
		amount += l.Debit
	}
	number := strings.TrimSuffix(strings.TrimPrefix(name, "Receipt_"), ".pdf")
	doc := pdfdoc.New()
	doc.Text(receiptLeft, school, true, receiptTitle)
	doc.Next(receiptHeader)
	doc.Text(receiptLeft, "Receipt "+number, true, receiptBody+2)
	doc.Next(receiptLine)
	doc.Rule()
	for _, row := range [][2]string{{"Date", e.Date}, {"Journal entry", e.ID}, {"For", e.Description}} {
		doc.Next(receiptLine)
		doc.Text(receiptLeft, row[0], true, receiptBody)
		doc.Text(receiptLeft+110, row[1], false, receiptBody)
	}
	doc.Next(receiptLine)
	doc.Rule()
	doc.Next(receiptLine)
	doc.Text(receiptLeft, "Amount received (UGX)", true, receiptBody)
	doc.TextRight(receiptRight, pdfdoc.Grouped(amount), true, receiptBody)
	return doc.Bytes()
}

// attachSampleFiles keeps the sample's files with an entry, laid out as receipts, in the local API's media store.
func (s *seeder) attachSampleFiles(e sampleEntry, entry, school, author int64) error {
	if len(e.Attachments) == 0 {
		return nil
	}
	var name string
	if err := s.pool.QueryRow(s.ctx, `SELECT name FROM institutions_institution WHERE id = $1`, school).Scan(&name); err != nil {
		return err
	}
	blobs := mediaBlobs()
	for i, file := range e.Attachments {
		data := entryReceipt(name, e, file)
		key := fmt.Sprintf("school-books/%d/sample-%d-%d", school, entry, i)
		if err := blobs.Put(s.ctx, key, data); err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO fin_entry_files (school_id, entry_id, name, content_type, size_bytes, blob_key, created_by)
			VALUES ($1, $2, $3, 'application/pdf', $4, $5, $6) ON CONFLICT (blob_key) DO NOTHING`, school, entry, file, len(data), key, author); err != nil {
			return err
		}
	}
	return nil
}

// designedOpening is the opening that leaves an account at the design's balance once the postings that aren't the
// design's own entries (debit, credit) are counted: those are taken back out on the account's normal side.
func designedOpening(opening int64, kind string, debit, credit int64) int64 {
	if kind == "asset" || kind == "expense" {
		return opening - (debit - credit)
	}
	return opening - (credit - debit)
}

// keepChartAsDesigned sets each sample account's opening so its balance is the design's: the sample's opening and
// the design's listed entries, whatever the fees, bursaries and bills steps have posted since. It runs once those
// have posted, and again after the overview's bills, so it is safe to repeat.
func (s *seeder) keepChartAsDesigned() error {
	books, err := loadSampleBooks(s.pages)
	if err != nil {
		return err
	}
	school := s.schools[1]
	listed := make([]string, 0, len(books.Entries))
	for _, e := range books.Entries {
		listed = append(listed, e.ID)
	}
	for _, a := range books.Accounts {
		var kind string
		var debit, credit int64
		if err := s.pool.QueryRow(s.ctx, `SELECT a.kind, COALESCE(sum(en.debit_minor), 0)::bigint, COALESCE(sum(en.credit_minor), 0)::bigint
			FROM fin_accounts a
			LEFT JOIN (fin_entries en JOIN fin_journals j ON j.id = en.journal_id AND NOT (COALESCE(j.reference, '') = ANY($3)))
			       ON en.account_id = a.id
			WHERE a.school_id = $1 AND a.code = $2 GROUP BY a.id`, school, a.Code, listed).Scan(&kind, &debit, &credit); err != nil {
			return fmt.Errorf("account %s's postings: %w", a.Code, err)
		}
		if err := s.exec(`UPDATE fin_accounts SET opening_minor = $3 WHERE school_id = $1 AND code = $2`,
			school, a.Code, designedOpening(minor(a.Opening), kind, debit, credit)); err != nil {
			return fmt.Errorf("account %s's opening: %w", a.Code, err)
		}
	}
	return nil
}
