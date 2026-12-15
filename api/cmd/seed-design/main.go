// Command seed-design builds a local Postgres database holding the design build's sample data
// (the same school, people, classes, timetable, marks, fees, library, messages and notices the
// designs show), so the live app (real sign-in, real API) can be run against it on this machine.
//
// It is for this machine only: it refuses APP_ENV=production, any database that isn't local, and
// any database whose name doesn't end in _design (it drops and rebuilds the one it is given). A
// deployment never runs it, and deployed app builds carry no sample data (npm run check:no-mock).
//
// Usage (from api/; `npm run db:design` in mobile/ runs the export and this together):
//
//	DESIGN_PASSWORD=... go run ./cmd/seed-design [-data ../.local/design-data.json] [-db postgres://localhost/maple_design]
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

const (
	defaultDB   = "postgres://localhost/maple_design"
	seedTimeout = 2 * time.Minute
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "seed-design:", err)
		os.Exit(1)
	}
}

func run() error {
	dataPath := flag.String("data", filepath.Join("..", ".local", "design-data.json"), "the export from `npm run design:export`")
	dbURL := flag.String("db", envOr("DESIGN_DATABASE_URL", defaultDB), "the local design database (its name must end in _design)")
	accountsOut := flag.String("accounts", filepath.Join("..", ".local", "design-accounts.env"), "where to write the sign-in emails")
	pagesPath := flag.String("pages", filepath.Join("..", ".local", "design-pages.json"), "every sample page, from `npm run design:export`")
	appRoot := flag.String("app", filepath.Join("..", "mobile"), "the app folder the sample images are in")
	flag.Parse()

	name, err := checkTarget(*dbURL, os.Getenv("APP_ENV"))
	if err != nil {
		return err
	}
	data, err := loadData(*dataPath)
	if err != nil {
		return err
	}
	password, generated, err := designPassword()
	if err != nil {
		return err
	}
	hash, err := identity.HashPassword(password)
	if err != nil {
		return fmt.Errorf("hash the design password: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), seedTimeout)
	defer cancel()
	if err := recreate(ctx, *dbURL, name); err != nil {
		return err
	}
	pool, err := postgres.Open(ctx, *dbURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		return fmt.Errorf("migrate %s: %w", name, err)
	}

	s := newSeeder(ctx, pool, data, hash)
	for _, step := range s.steps() {
		if err := step.run(); err != nil {
			return fmt.Errorf("%s: %w", step.name, err)
		}
	}
	pages, images, err := seedPages(ctx, pool, *pagesPath, *appRoot)
	if err != nil {
		return fmt.Errorf("sample pages: %w", err)
	}
	// The homepage is real site content now: the API serves it, so the app draws it from the API.
	exported, err := loadPages(*pagesPath)
	if err != nil {
		return err
	}
	homeClasses, err := seedHome(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("homepage: %w", err)
	}
	fmt.Printf("Stored the homepage as site content, with %d live classes.\n", homeClasses)
	catalogueItems, err := seedCatalogue(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("catalogue: %w", err)
	}
	fmt.Printf("Stored the Explore catalogue: %d items.\n", catalogueItems)
	handle, err := seedStorefront(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("teacher storefront: %w", err)
	}
	fmt.Printf("Stored the teacher storefront /@%s.\n", handle)
	course, err := seedCourse(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("course page: %w", err)
	}
	fmt.Printf("Stored the course page /courses/%s.\n", course)
	live, err := seedLive(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("live class page: %w", err)
	}
	fmt.Printf("Stored the live class page /live/%s.\n", live)
	claim, err := seedClaim(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("parent claim code: %w", err)
	}
	fmt.Printf("Stored an open parent claim code, %s.\n", claim)
	class, err := seedSetup(ctx, pool, exported, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("set-up wizard: %w", err)
	}
	fmt.Printf("Stored the design learner's set-up (%s).\n", class)
	week, err := seedPlan(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("learning plan: %w", err)
	}
	fmt.Printf("Stored the learning plan; the design learner is in week %d.\n", week)
	answers, err := seedHelp(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("help centre: %w", err)
	}
	fmt.Printf("Stored the help centre: %d answers.\n", answers)
	partners, err := seedAbout(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("about page: %w", err)
	}
	fmt.Printf("Stored the about page, with %d partners.\n", partners)
	steps, err := seedTeachers(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("teachers page: %w", err)
	}
	fmt.Printf("Stored the teachers page, with %d steps.\n", steps)
	passes, err := seedPricing(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("pricing page: %w", err)
	}
	fmt.Printf("Stored the pricing page: the free card and %d passes.\n", passes)
	schoolPlans, err := seedSchoolsPricing(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("schools pricing page: %w", err)
	}
	fmt.Printf("Stored the schools' plans and pricing page: %d plans.\n", schoolPlans)
	papers, err := seedPastPapers(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("past papers: %w", err)
	}
	fmt.Printf("Stored the past paper pages: %d papers.\n", papers)
	examQuestions, err := seedPractice(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("practice paper: %w", err)
	}
	fmt.Printf("Stored the exam simulator's practice paper: %d questions.\n", examQuestions)
	studyTime, err := seedAccount(ctx, pool, exported, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("learner account: %w", err)
	}
	fmt.Printf("Stored the design learner's account (studies %s).\n", studyTime)
	careers, err := seedCompass(ctx, pool, exported, *appRoot, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("Career Compass: %w", err)
	}
	fmt.Printf("Stored Career Compass: %d careers, and the design learner's saves.\n", careers)
	certificate, err := seedCertificate(ctx, pool, exported, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("certificate: %w", err)
	}
	fmt.Printf("Stored the sample certificate %s as the design learner's.\n", certificate)
	digestWeek, err := seedDigest(ctx, pool, exported, *appRoot, s.accountEmails["parent"], s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("digest link: %w", err)
	}
	fmt.Printf("Stored the design parent's digest link for the week of %s.\n", digestWeek.Format("2 Jan 2006"))
	payInvoice, err := seedPayLink(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("pay link: %w", err)
	}
	fmt.Printf("Stored the design pay link for invoice %s.\n", payInvoice)
	consentChild, err := seedConsent(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("guardian consent link: %w", err)
	}
	fmt.Printf("Stored the design guardian consent link for %s.\n", consentChild)
	if err := seedQuickSignIn(ctx, pool, exported, *appRoot); err != nil {
		return fmt.Errorf("badge login pictures: %w", err)
	}
	fmt.Println("Stored the badge login page's pictures.")
	counsellors, err := seedCounselling(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("career counselling: %w", err)
	}
	fmt.Printf("Stored %d career counsellors, their times and the design learner's session.\n", counsellors)
	shortClips, err := seedShorts(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("maple shorts: %w", err)
	}
	fmt.Printf("Stored Maple Shorts, with %d clips and their pictures.\n", shortClips)
	bills, err := seedBooks(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("maple's expenses: %w", err)
	}
	fmt.Printf("Stored %d of Maple's own bills and their approvals.\n", bills)
	if err := seedExpensePlans(ctx, pool, exported, time.Now()); err != nil {
		return fmt.Errorf("maple's expense plans: %w", err)
	}
	fmt.Println("Stored Maple's budgets, recurring bills, cost centres and the Expenses page's figures.")
	payrollStaff, err := seedPayroll(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("maple's payroll: %w", err)
	}
	fmt.Printf("Stored %d of Maple's own staff, their pay and the sample payroll runs.\n", payrollStaff)
	if err := seedPayrollPlans(ctx, pool, exported, time.Now()); err != nil {
		return fmt.Errorf("maple's payroll plans: %w", err)
	}
	fmt.Println("Stored the year-end bonus run, the payroll calendar, staff emails and the Payroll page's figures.")
	invoices, err := seedInvoices(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("maple's invoices: %w", err)
	}
	fmt.Printf("Stored %d of Maple's own invoices, with their payments.\n", invoices)
	if err := seedInvoiceExtras(ctx, pool, exported, time.Now()); err != nil {
		return fmt.Errorf("maple's customers, price list and invoice figures: %w", err)
	}
	fmt.Println("Stored Maple's customers, price list, exchange rates and the Invoices page's figures.")
	contracts, err := seedContracts(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("maple's contracts: %w", err)
	}
	fmt.Printf("Stored %d of Maple's contracts with schools.\n", contracts)
	if err := seedContractPlans(ctx, pool, exported, time.Now()); err != nil {
		return fmt.Errorf("maple's contract figures: %w", err)
	}
	fmt.Println("Stored the schools' billing contacts and the Contracts page's figures.")
	subscribers, err := seedSubscriptionPlans(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("maple's subscriptions: %w", err)
	}
	fmt.Printf("Stored %d subscriptions, Maple's per-school plans and the Subscriptions page's figures.\n", subscribers)
	payments, err := seedTransactionPlans(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("maple's payments: %w", err)
	}
	fmt.Printf("Stored %d of Maple's payments and the Transactions page's figures.\n", payments)
	receivables, err := seedReceivables(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("maple's receivables: %w", err)
	}
	fmt.Printf("Stored %d institutional receivables, payment promises and the Receivables page's figures.\n", receivables)
	recItems, err := seedRecognition(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's revenue recognition: %w", err)
	}
	fmt.Printf("Stored %d revenue recognition schedules, rules and deferred revenue figures.\n", recItems)
	glEntries, err := seedGeneralLedger(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's general ledger: %w", err)
	}
	fmt.Printf("Stored Maple's corporate chart of accounts and %d general ledger journals.\n", glEntries)
	priorAccounts, err := seedFinancialReports(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's financial reports: %w", err)
	}
	fmt.Printf("Stored %d prior-year comparative accounts and YTD cash-flow figures for Financial Reports.\n", priorAccounts)
	profitSegments, err := seedProfitability(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's profitability: %w", err)
	}
	fmt.Printf("Stored %d profitability segment weights, cost splits, subjects and trend points.\n", profitSegments)
	forecastLines, err := seedForecast(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's forecast: %w", err)
	}
	fmt.Printf("Stored %d forecast operating plan lines and treasury settings.\n", forecastLines)
	revBatches, err := seedRevenueEscrow(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's revenue escrow: %w", err)
	}
	fmt.Printf("Stored %d revenue settlement batches, monthly series and payment method shares.\n", revBatches)
	taxTxns, err := seedTaxCompliance(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's tax compliance: %w", err)
	}
	fmt.Printf("Stored %d tax transactions, URA filings, trend points and exemptions.\n", taxTxns)
	setBatches, err := seedSettlements(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's settlements: %w", err)
	}
	fmt.Printf("Stored %d settlement reconciliation batches, flow points and provider totals.\n", setBatches)
	intCount, err := seedIntegrations(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("maple's financial integrations: %w", err)
	}
	fmt.Printf("Stored %d connected financial integrations, webhooks, exceptions and sync logs.\n", intCount)
	ovMetrics, err := seedOverview(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("command executive overview: %w", err)
	}
	fmt.Printf("Stored %d executive overview North-Star metrics, cohorts, live classes, regions and GMV series.\n", ovMetrics)
	annCount, bcCount, err := seedCommsPublish(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("command announcements and broadcasts: %w", err)
	}
	fmt.Printf("Stored %d announcements and %d multi-channel broadcasts with thumbnails.\n", annCount, bcCount)
	parentKids, err := seedParentPortal(ctx, pool, exported, *appRoot, s.accountEmails["parent"])
	if err != nil {
		return fmt.Errorf("parent portal settings and academics: %w", err)
	}
	fmt.Printf("Stored the parent portal settings and academics for %d linked children.\n", parentKids)
	parentThreads, parentMeetings, err := seedParentMessages(ctx, pool, exported, *appRoot, s.accountEmails["parent"])
	if err != nil {
		return fmt.Errorf("parent portal messages and meetings: %w", err)
	}
	fmt.Printf("Stored %d parent message threads and %d teacher meetings.\n", parentThreads, parentMeetings)
	parentHomeKids, err := seedParentHome(ctx, pool, exported, *appRoot, s.accountEmails["parent"])
	if err != nil {
		return fmt.Errorf("parent home dashboard: %w", err)
	}
	fmt.Printf("Stored the parent home dashboard for %d linked children plus cross-school claimable profile.\n", parentHomeKids)
	schoolUsers, schoolLogs, err := seedSchoolSettings(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("school admin settings: %w", err)
	}
	fmt.Printf("Stored School Admin settings: %d staff accounts, role permissions and %d audit entries.\n", schoolUsers, schoolLogs)
	rosterRows, rosterHistory, err := seedSchoolRosters(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("school admin rosters: %w", err)
	}
	fmt.Printf("Stored School Admin roster staging batch (%d rows) and %d recent imports.\n", rosterRows, rosterHistory)
	famApp, famAtt, err := seedFamilyExtras(ctx, pool, exported, s.accountEmails["parent"])
	if err != nil {
		return fmt.Errorf("family approvals and attendance: %w", err)
	}
	fmt.Printf("Stored %d parent approval requests/office hours and %d attendance days.\n", famApp, famAtt)
	tMods, tAssets, err := seedTeacherSuite(ctx, pool, exported, *appRoot, s.accountEmails["teacher"])
	if err != nil {
		return fmt.Errorf("teacher workspace suite: %w", err)
	}
	fmt.Printf("Stored %d Teacher Portal workspace modules and %d teacher site_assets.\n", tMods, tAssets)
	clsAssets, err := seedSharedPublicPages(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("shared public pages: %w", err)
	}
	fmt.Printf("Stored shared Checkout, Report Concern, and Live Classroom (%d classroom site_assets).\n", clsAssets)
	lMods, lAssets, err := seedLearnerSuite(ctx, pool, exported, *appRoot, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("learner workspace suite: %w", err)
	}
	fmt.Printf("Stored %d Learner Portal workspace modules and %d learner site_assets.\n", lMods, lAssets)
	learnerCourse, err := seedLearnerCourse(ctx, pool, exported, *appRoot, s.accountEmails["student"], s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("learner course: %w", err)
	}
	fmt.Printf("Stored the design learner's course %s.\n", learnerCourse)
	schemes, err := seedSchools(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("schools page: %w", err)
	}
	fmt.Printf("Stored the schools page: %d sample schemes of work.\n", schemes)
	cohort, err := seedSchoolResults(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("schools results cohort: %w", err)
	}
	fmt.Printf("Stored the schools results cohort: %d learners with their marks and registers.\n", cohort)
	streak, err := seedLearnerHome(ctx, pool, exported, *appRoot, s.accountEmails["student"], s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("learner home: %w", err)
	}
	fmt.Printf("Stored the design learner's home (a streak of %d days).\n", streak)
	if err := seedAccountPhotos(ctx, pool, exported, *appRoot, s.accountEmails); err != nil {
		return fmt.Errorf("account photos: %w", err)
	}
	fmt.Println("Stored the design learner's and teacher's photos.")
	billingReceipts, err := seedLearnerBilling(ctx, pool, exported, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("learner billing: %w", err)
	}
	fmt.Printf("Stored the design learner's billing hub (%d verified receipts).\n", billingReceipts)
	videos, err := seedVideoLessons(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("video lessons: %w", err)
	}
	fmt.Printf("Stored the design learner's %d video lessons.\n", videos)
	book, err := seedBookReader(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("book reader: %w", err)
	}
	fmt.Printf("Stored the design learner's place in %s.\n", book)
	flagged, err := seedTeacherHome(ctx, pool, exported, *appRoot, s.accountEmails["teacher"], hash, time.Now())
	if err != nil {
		return fmt.Errorf("teacher home: %w", err)
	}
	fmt.Printf("Stored the design teacher's home (%d flagged learners).\n", flagged)
	calEvents, err := seedTeacherCalendar(ctx, pool, exported, s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("teacher calendar: %w", err)
	}
	fmt.Printf("Stored the design teacher's calendar (%d weekly events).\n", calEvents)
	learners, err := seedTeacherLearners(ctx, pool, exported, *appRoot, s.accountEmails["teacher"], hash, time.Now())
	if err != nil {
		return fmt.Errorf("teacher learners: %w", err)
	}
	fmt.Printf("Stored the design teacher's mastery heatmap (%d learners in primary cohort).\n", learners)
	classSpaces, err := seedTeacherClassSpaces(ctx, pool, exported, *appRoot, s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("teacher class spaces: %w", err)
	}
	fmt.Printf("Stored the design teacher's class spaces (%d spaces).\n", classSpaces)
	gradingSubs, err := seedTeacherGrading(ctx, pool, exported, *appRoot, s.accountEmails["teacher"], hash, time.Now())
	if err != nil {
		return fmt.Errorf("teacher grading: %w", err)
	}
	fmt.Printf("Stored the design teacher's Speed-Grader queue (%d submissions).\n", gradingSubs)
	earningRows, err := seedTeacherEarnings(ctx, pool, exported, s.accountEmails["teacher"])
	if err != nil {
		return fmt.Errorf("teacher earnings: %w", err)
	}
	fmt.Printf("Stored the design teacher's earnings ledger (%d records).\n", earningRows)
	// After the teachers' own earnings: the register counts every teacher's records before it brings the rest forward.
	payables, err := seedTeacherPayables(ctx, pool, exported, *appRoot, s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("the teacher payables register: %w", err)
	}
	fmt.Printf("Stored %d teachers on the payables register, the payout batches and the register's figures.\n", payables)
	payoutRequests, err := seedPayouts(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("the payouts: %w", err)
	}
	fmt.Printf("Stored %d payouts waiting for approval, the transfers, retries and disputes, and the payouts figures.\n", payoutRequests)
	schoolsInPipeline, err := seedInstitutions(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("the school pipeline: %w", err)
	}
	fmt.Printf("Stored %d schools in the onboarding pipeline, their owners, the tenant quota and the pipeline's figures.\n", schoolsInPipeline)
	frameworks, err := seedCurricula(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("the curricula: %w", err)
	}
	fmt.Printf("Stored %d curriculum frameworks, their crests, UNEB's subjects and versions and the page's figures.\n", frameworks)
	screened, err := seedTrustQueue(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("the verification queue: %w", err)
	}
	fmt.Printf("Stored %d screened teacher applications, their documents and faces and the queue's change since last month.\n", screened)
	hubRecords, err := seedTrustHub(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("trust and safety: %w", err)
	}
	fmt.Printf("Stored %d Trust & Safety applications and cases, their faces and the hub's figures.\n", hubRecords)
	readings, err := seedOps(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("system operations: %w", err)
	}
	fmt.Printf("Stored %d System Operations readings, its queues, rooms, incidents and playbook and the page's figures.\n", readings)
	events, err := seedSecurity(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("security: %w", err)
	}
	fmt.Printf("Stored %d security events, the privacy requests, support tickets, cross-tenant alerts, tenant audit, failed sign-ins, their faces and the dashboard's figures.\n", events)
	if err := seedAudit(ctx, pool, exported); err != nil {
		return fmt.Errorf("audit logs: %w", err)
	}
	fmt.Println("Linked the audit log's events into its chain and stored the opened record, the filters and the log's figures.")
	if err := seedSupport(ctx, pool, exported); err != nil {
		return fmt.Errorf("support desk: %w", err)
	}
	fmt.Println("Stored the support tickets' conversations and notes, the support team and the desk's figures and daily volume.")
	if err := seedPrivacy(ctx, pool, exported); err != nil {
		return fmt.Errorf("data requests: %w", err)
	}
	fmt.Println("Put the sample's data requests back undecided and stored their scope, the tenant filter and the register's figures.")
	conversations, err := seedComms(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("messages: %w", err)
	}
	fmt.Printf("Stored %d conversations with their people, messages, reactions, files and links, their faces and the inbox's figures.\n", conversations)
	linked, err := setUnsetWork(ctx, pool)
	if err != nil {
		return fmt.Errorf("the classes work is set for: %w", err)
	}
	fmt.Printf("Set %d pieces of work for the classes of the learners who handed them in.\n", linked)
	if err := writeAccounts(*accountsOut, s, password, generated); err != nil {
		return err
	}
	fmt.Printf("Stored %d sample page groups and %d images.\n", pages, images)
	fmt.Printf("Seeded %s: %d people, %d classes. Sign-in emails are in %s.\n", name, len(s.users), len(s.classes)+len(s.designClasses), *accountsOut)
	return nil
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// designPassword is DESIGN_PASSWORD, or a new random one when it isn't set.
func designPassword() (string, bool, error) {
	if p := os.Getenv("DESIGN_PASSWORD"); p != "" {
		return p, false, nil
	}
	b := make([]byte, 9)
	if _, err := rand.Read(b); err != nil {
		return "", false, fmt.Errorf("make a design password: %w", err)
	}
	return "design-" + hex.EncodeToString(b), true, nil
}

// writeAccounts records who can sign in. The password goes in only when this run made it up
// (a DESIGN_PASSWORD from the environment is already known to whoever set it).
func writeAccounts(path string, s *seeder, password string, generated bool) error {
	var b strings.Builder
	b.WriteString("# Sign-ins for the local design database (git-ignored). Every account shares one password.\n")
	if generated {
		fmt.Fprintf(&b, "DESIGN_PASSWORD=%s\n", password)
	} else {
		b.WriteString("# The password is the DESIGN_PASSWORD you seeded with.\n")
	}
	emails := make([]string, 0, len(s.accountEmails))
	for key, email := range s.accountEmails {
		emails = append(emails, fmt.Sprintf("DESIGN_%s_EMAIL=%s", strings.ToUpper(key), email))
	}
	sort.Strings(emails)
	b.WriteString(strings.Join(emails, "\n") + "\n")
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return fmt.Errorf("create %s: %w", filepath.Dir(path), err)
	}
	if err := os.WriteFile(path, []byte(b.String()), 0o600); err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	return nil
}
