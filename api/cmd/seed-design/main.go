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
	seedTimeout = 5 * time.Minute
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

	topics, err := seedSyllabuses(ctx, pool, time.Now())
	if err != nil {
		return fmt.Errorf("the syllabuses: %w", err)
	}
	fmt.Printf("Imported the syllabuses the Senior Three samples follow: %d topics.\n", topics)

	// Every sample page, for the steps that store one.
	exported, err := loadPages(*pagesPath)
	if err != nil {
		return err
	}
	s := newSeeder(ctx, pool, data, hash)
	s.pages = exported
	for _, step := range s.steps() {
		if err := step.run(); err != nil {
			return fmt.Errorf("%s: %w", step.name, err)
		}
	}
	profileSchool, err := s.seedProfileSchool(*appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("school network profile: %w", err)
	}
	fmt.Printf("Listed %s on the School Network, apart from the directory's Riverside.\n", profileSchool)
	pages, images, err := seedPages(ctx, pool, *pagesPath, *appRoot)
	if err != nil {
		return fmt.Errorf("sample pages: %w", err)
	}
	// The homepage is real site content now: the API serves it, so the app draws it from the API.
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
	storefront, err := seedStorefront(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("teacher storefront: %w", err)
	}
	fmt.Printf("Stored the teacher storefront /@%s.\n", storefront.handle)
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
	billingPasses, err := seedBilling(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("billing page: %w", err)
	}
	fmt.Printf("Stored the billing page's words for %d passes.\n", billingPasses)
	billingRecs, err := seedBillingRecords(ctx, pool, exported, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("the design learner's billing: %w", err)
	}
	fmt.Printf("Stored the design learner's %d payment methods, %d Study Credits top-ups and UGX %d brought forward.\n",
		len(billingRecs.Methods), len(billingRecs.TopUps), billingRecs.BroughtForward)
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
	examQuestions, err := seedPractice(ctx, pool, exported, *appRoot, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("practice paper: %w", err)
	}
	fmt.Printf("Stored the exam simulator's practice paper: %d questions.\n", examQuestions)
	practicePapers, err := seedLearnerPastPapers(ctx, pool, exported, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("learner past papers: %w", err)
	}
	fmt.Printf("Stored the learner's past papers list: %d papers, their saved papers and practice record.\n", practicePapers)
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
	schoolInvoices, err := seedSchoolInvoices(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("the school's invoices from maple: %w", err)
	}
	fmt.Printf("Stored %d of Kampala Hill School's termly invoices from Maple.\n", schoolInvoices)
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
		return fmt.Errorf("parent portal settings: %w", err)
	}
	fmt.Printf("Stored the parent portal settings for %d linked children.\n", parentKids)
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
	rosterRows, rosterHistory, err := seedSchoolRosters(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("school admin rosters: %w", err)
	}
	fmt.Printf("Stored School Admin roster staging batch (%d rows) and %d recent imports.\n", rosterRows, rosterHistory)
	famApp, err := seedFamilyExtras(ctx, pool, exported, s.accountEmails["parent"])
	if err != nil {
		return fmt.Errorf("family approvals: %w", err)
	}
	fmt.Printf("Stored %d parent approval requests/office hours.\n", famApp)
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
	if err := seedFeedbackTeacher(ctx, pool, exported); err != nil {
		return fmt.Errorf("the marked assignment's teacher: %w", err)
	}
	lMods, lAssets, err := seedLearnerSuite(ctx, pool, exported, *appRoot, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("learner workspace suite: %w", err)
	}
	fmt.Printf("Stored %d Learner Portal workspace modules and %d learner site_assets.\n", lMods, lAssets)
	// The Course sample is a Primary 7 course, so it is the P7 test learner's, taught by the practice school's
	// primary Mathematics teacher: the design learner stays strictly in their own S3 classes.
	learnerCourse, err := seedLearnerCourse(ctx, pool, mediaBlobs(), exported, *appRoot, s.accountEmails[courseLearner], s.accountEmails[courseTeacher], time.Now())
	if err != nil {
		return fmt.Errorf("learner course: %w", err)
	}
	fmt.Printf("Stored the design learner's course %s.\n", learnerCourse)
	draftSchool, err := seedApplicationDraft(ctx, pool, exported, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("school network draft application: %w", err)
	}
	fmt.Printf("Stored the design learner's draft application to %s.\n", draftSchool)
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
	exploreCourses, err := seedLearnerExplore(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("learner Explore: %w", err)
	}
	fmt.Printf("Stored the design learner's Explore: %d courses, his goals and its live classes.\n", exploreCourses)
	if err := seedAccountPhotos(ctx, pool, exported, *appRoot, s.accountEmails); err != nil {
		return fmt.Errorf("account photos: %w", err)
	}
	if err := s.seedLedgerPhoto(*appRoot); err != nil {
		return fmt.Errorf("the ledger learner's photo: %w", err)
	}
	fmt.Println("Stored the design learner's, teacher's and ledger learner's photos.")
	if err := s.seedSquadClasses(); err != nil {
		return fmt.Errorf("the sample squads' classes: %w", err)
	}
	if err := s.seedActivityPage(mediaBlobs(), *appRoot); err != nil {
		return fmt.Errorf("the activity page: %w", err)
	}
	if err := s.seedPilotPeople(); err != nil {
		return fmt.Errorf("the pilot schools' leaders and families: %w", err)
	}
	fmt.Println("Stored the pilot schools' leaders, class teachers and families, and a sign-in for every learner of the pilot classes.")
	if err := s.seedNotebooks(); err != nil {
		return fmt.Errorf("the notebooks journey: %w", err)
	}
	fmt.Printf("Stored the audit brief's notebooks journey for %d learners of %s, up to the fresh check.\n", len(notebooksLearners), pilotSchoolName)
	videos, err := seedVideoLessons(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("video lessons: %w", err)
	}
	fmt.Printf("Stored the design learner's %d video lessons.\n", videos)
	outcomes, err := seedSkillTree(ctx, pool, exported, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("skill tree: %w", err)
	}
	fmt.Printf("Stored the design learner's skill tree: %d learning outcomes with their levels.\n", outcomes)
	lessonTitle, err := seedLessonPage(ctx, pool, data.Lesson, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("lesson page: %w", err)
	}
	fmt.Printf("Stored the design learner's latest lesson, %s.\n", lessonTitle)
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
	// After the teacher's learners: the register finds them by name.
	onRegister, err := s.seedClassRegister(exported, *appRoot, s.accountEmails["teacher"], hash)
	if err != nil {
		return fmt.Errorf("the class register: %w", err)
	}
	fmt.Printf("Stored the design teacher's class register (%d learners, the recording's chapters and the teacher's changes).\n", onRegister)
	// After the register: the course's classmates are the design teacher's other learners.
	courseMates, err := seedLearnerCourseCohort(ctx, pool, exported, *appRoot, s.accountEmails[courseLearner], time.Now())
	if err != nil {
		return fmt.Errorf("the learner course's cohort: %w", err)
	}
	fmt.Printf("Stored the design learner's course cohort (%d classmates and its study squad).\n", courseMates)
	// After the register: the storefront's reviews are by two of its learners.
	editor, err := s.seedStorefrontEditor(exported, *appRoot, s.accountEmails["teacher"], hash)
	if err != nil {
		return fmt.Errorf("the teacher's storefront: %w", err)
	}
	fmt.Printf("Stored the design teacher's storefront @%s (%d reviews with words; %d learners and %d reviews in all with those brought forward).\n",
		editor.handle, len(editor.reviews), editor.students, editor.reviewCount)
	teacherPage, err := s.seedTeacherPage(exported, *appRoot)
	if err != nil {
		return fmt.Errorf("the teacher page mockup: %w", err)
	}
	fmt.Printf("Stored the teacher page mockup for @%s (%d courses, %d group sessions, %d live classes).\n",
		teacherPage.handle, len(teacherPage.courses), len(teacherPage.group), len(teacherPage.live))
	classSpaces, err := seedTeacherClassSpaces(ctx, pool, exported, *appRoot, s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("teacher class spaces: %w", err)
	}
	fmt.Printf("Stored the design teacher's class spaces (%d spaces).\n", classSpaces)
	verificationDocs, err := seedTeacherVerification(ctx, pool, exported, mediaBlobs(), s.accountEmails["teacher"])
	if err != nil {
		return fmt.Errorf("teacher verification: %w", err)
	}
	fmt.Printf("Stored the design teacher's verification (a draft application with %d sample documents).\n", verificationDocs)
	libraryFiles, err := s.seedTeacherLibrary(exported, *appRoot, s.accountEmails["teacher"], hash)
	if err != nil {
		return fmt.Errorf("teacher resource library: %w", err)
	}
	fmt.Printf("Stored the design teacher's Resource Library (%d files, its folders, sharing and collections).\n", libraryFiles)
	courseLessons, err := s.seedTeacherCourse(exported, *appRoot, s.accountEmails["teacher"])
	if err != nil {
		return fmt.Errorf("teacher course editor: %w", err)
	}
	fmt.Printf("Stored the design teacher's O-Level Mathematics draft for the Course editor (%d lessons, lesson 1.1's content, files and cover).\n", courseLessons)
	// After the school's plan (the subscription plans): the Settings page's plan card lists what its version offers.
	settingsPeople, bursarLocked, err := s.seedSchoolSettings(exported, *appRoot)
	if err != nil {
		return fmt.Errorf("school settings: %w", err)
	}
	fmt.Printf("Stored Kampala Hill School's Settings (%d people with their positions, the Bursar's switches, the activity log and system settings).\n", settingsPeople)
	if len(bursarLocked) > 0 {
		fmt.Printf("  The sample lets the Bursar %s; Maple's policy doesn't, so those show locked off.\n", strings.Join(bursarLocked, " and "))
	}
	// After the school plans are on sale: step four lists each plan's card.
	onboardingAdmin, err := s.seedOnboarding(exported, *appRoot)
	if err != nil {
		return fmt.Errorf("school onboarding: %w", err)
	}
	fmt.Printf("Stored the School Onboarding sample: Green Valley Primary School, set up by %s, on step one, and the plan cards.\n", onboardingAdmin)
	// After the school's plan: its storage is the plan's. The school's head uploaded the sample's files; Maple's
	// admin published its public ones.
	libraryResources, err := s.seedSchoolLibrary(exported, *appRoot, s.accountEmails["institution"], s.accountEmails["admin"])
	if err != nil {
		return fmt.Errorf("school library: %w", err)
	}
	fmt.Printf("Stored Kampala Hill School's Library (%d resources, its folders and departments, the counts brought forward) and Maple's public resources.\n", libraryResources)
	if err := s.seedSchoolTimetable(exported, *appRoot); err != nil {
		return fmt.Errorf("school timetable: %w", err)
	}
	fmt.Println("Stored Kampala Hill School's Timetable: the school day, Primary 4A's periods per week, Primary 5B's double-booked lesson and the substitutes' Primary 4B lessons.")
	// After the timetable: a mark is entered by the subject's teacher on Primary 4A's timetable.
	if err := s.seedSchoolReportCards(exported, *appRoot); err != nil {
		return fmt.Errorf("school report cards: %w", err)
	}
	fmt.Println("Stored Kampala Hill School's Report Cards: Primary 4A's Mathematics marks, Daniel Okello's other subjects, the admission numbers, the signatures and the seal.")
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
	// After the register: the impact's live classes are in the teacher's biggest class, the register's cohort.
	impactHeld, err := seedTeachingImpact(ctx, pool, exported, s.accountEmails["teacher"], time.Now())
	if err != nil {
		return fmt.Errorf("teaching impact: %w", err)
	}
	fmt.Printf("Stored the design teacher's teaching impact (%d live classes held, an on-time quiz and the term goal).\n", impactHeld)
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
	settlementBatches, err := seedSettlements(ctx, pool, s.accountEmails["admin"], time.Now())
	if err != nil {
		return fmt.Errorf("the settlements: %w", err)
	}
	fmt.Printf("Stored %d provider settlement batches with their receipts, refunds and bank deposits in the ledger.\n", settlementBatches)
	revenueBatches, err := seedRevenue(ctx, pool, s.accountEmails["admin"], time.Now())
	if err != nil {
		return fmt.Errorf("the revenue ledger: %w", err)
	}
	fmt.Printf("Stored the Revenue page's %d October batches, split into teacher escrow and Maple's commission, and its months before.\n", revenueBatches)
	connections, err := seedIntegrations(ctx, pool, s.accountEmails["admin"], time.Now())
	if err != nil {
		return fmt.Errorf("the integrations: %w", err)
	}
	fmt.Printf("Stored the %d financial integrations with today's deliveries, thirty days of webhook health, the exceptions and the sync log.\n", connections)
	taxSales, err := seedTax(ctx, pool, s.accountEmails["admin"])
	if err != nil {
		return fmt.Errorf("tax and compliance: %w", err)
	}
	fmt.Printf("Stored Maple's VAT registration, %d October VAT sales with their eFRIS receipts, October's VAT return and the months brought forward.\n", taxSales)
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
	importRows, err := seedRosterImports(ctx, pool, exported, s.accountEmails["institution"], time.Now())
	if err != nil {
		return fmt.Errorf("the roster manager: %w", err)
	}
	fmt.Printf("Stored the Roster Manager's open import with %d rows shown, its counts brought forward and the school's finished imports.\n", importRows)
	inquiries, err := seedAdmissions(ctx, pool, exported, *appRoot)
	if err != nil {
		return fmt.Errorf("admissions: %w", err)
	}
	if err := s.keepChartAsDesigned(); err != nil {
		return fmt.Errorf("the chart's balances: %w", err)
	}
	if err := s.seedJournalsLastTerm(); err != nil {
		return fmt.Errorf("journal entries last term: %w", err)
	}
	if err := s.seedAccountingOverview(); err != nil {
		return fmt.Errorf("the accounting overview: %w", err)
	}
	// Again, for the bill the overview approves into payables.
	if err := s.keepChartAsDesigned(); err != nil {
		return fmt.Errorf("the chart's balances: %w", err)
	}
	fmt.Printf("Stored %d admissions inquiries with their families' consent, the campaigns and the term's figures brought forward.\n", inquiries)
	joined, err := joinClassSchools(ctx, pool)
	if err != nil {
		return err
	}
	fmt.Printf("Made %d learners members of the school whose classes they are in.\n", joined)
	feeFigures, err := seedFeesFigures(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("fees and finance: %w", err)
	}
	fmt.Printf("Stored %d Fees & Finance figures brought forward for the open term, so it adds up to the design's.\n", feeFigures)
	growthFigures, err := seedGrowth(ctx, pool, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("school growth: %w", err)
	}
	fmt.Printf("Stored the school's network profile and %d School Growth figures brought forward, so it adds up to the design's.\n", growthFigures)
	cards, err := seedSchoolCards(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("school network cards: %w", err)
	}
	fmt.Printf("Stored %d School Network cards' pictures, reviews, views and places, and the design learner's choices and saves.\n", cards)
	if err := seedProspectus(s, exported, *appRoot); err != nil {
		return fmt.Errorf("school prospectus: %w", err)
	}
	// After the cards, whose schools are the sample's exam centres.
	if err := seedExamRegistration(s, exported, *appRoot, time.Now()); err != nil {
		return fmt.Errorf("exam registration: %w", err)
	}
	if err := seedExamReview(s, exported, *appRoot); err != nil {
		return fmt.Errorf("application review: %w", err)
	}
	if err := seedExamVisits(s, exported, *appRoot, time.Now()); err != nil {
		return fmt.Errorf("physical verification: %w", err)
	}
	// After the cards and every exam application, which its figures count.
	if err := seedRecruitment(s, exported, time.Now()); err != nil {
		return fmt.Errorf("recruitment and transitions: %w", err)
	}
	fmt.Println("Stored the exam centres' numbers, venues and places, the sitting's requirements, and the independent candidate's saved schools and draft application, and the second candidate's applications.")
	if err := seedLearningSpace(s, exported, *appRoot, time.Now()); err != nil {
		return fmt.Errorf("learning space: %w", err)
	}
	// After every result and profile the schools already have.
	if err := seedSchoolApprovals(s, exported, *appRoot); err != nil {
		return fmt.Errorf("school approvals: %w", err)
	}
	fmt.Println("Stored the design learner's class faces, the plants question's answers, his level's open questions and what he did today.")
	if err := seedNetworkHome(s, exported, *appRoot, time.Now()); err != nil {
		return fmt.Errorf("network home: %w", err)
	}
	fmt.Println("Featured the design's school and stored its people to connect with and the hashtags' earlier posts.")
	if err := seedQuestionReview(s, exported, *appRoot); err != nil {
		return fmt.Errorf("question review: %w", err)
	}
	fmt.Println("Stored the plants question's banner, key concepts, class and the answers and feedback its review shows.")
	// After the learning space and the review, which add the teacher's questions, and the teaching impact.
	if err := s.seedTeacherSpace(time.Now()); err != nil {
		return fmt.Errorf("teacher space: %w", err)
	}
	fmt.Println("Filled the design teacher's listed classes and stored her space's questions, projects and the answers, likes and shares brought forward.")
	if err := seedLearnerLibrary(s, exported, *appRoot, time.Now()); err != nil {
		return fmt.Errorf("learner library: %w", err)
	}
	fmt.Println("Stored the design library's books with their covers and figures, and the design learner's reading and shelf.")
	// After the hub and the learner library, which make his classes and his level's books; before Subscription &
	// Billing's figures, which bring forward only what the records don't hold.
	if err := s.seedFamilyTerm(); err != nil {
		return fmt.Errorf("the design learner's earlier term: %w", err)
	}
	fmt.Println("Stored the design learner's earlier live classes and finished books, which his parent's Fees & learning progress page reads.")
	// After the last of the school's held live lessons.
	if err := s.seedLessonTracking(s.schools[1], time.Now()); err != nil {
		return fmt.Errorf("lesson tracking: %w", err)
	}
	fmt.Println("Stored when the school's teachers came to their live lessons, and a missed and a cancelled one, which its Lessons page reads.")
	// After his classes, marks and feedback; before Attendance's figures, which bring forward only what the records
	// don't hold.
	if err := seedDigestWeek(ctx, pool, exported, *appRoot, s.accountEmails["student"], time.Now()); err != nil {
		return fmt.Errorf("the digest's week: %w", err)
	}
	fmt.Println("Stored the design learner's register this week, his teacher's voice note to his family and photos of his classes.")
	if err := seedFamilyWeek(ctx, pool, exported, s.accountEmails["parent"], time.Now()); err != nil {
		return fmt.Errorf("the family's week: %w", err)
	}
	fmt.Println("Stored the design family's week at the school's gate and on its register, with the absence they explained.")
	attendanceFigures, err := seedAttendancePage(ctx, s, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("attendance: %w", err)
	}
	fmt.Printf("Stored the day's gate scans, staff leave and attendance alerts, and %d Attendance figures brought forward.\n", attendanceFigures)
	planFigures, err := seedSchoolPlanFigures(ctx, pool, exported, time.Now())
	if err != nil {
		return fmt.Errorf("subscription and billing: %w", err)
	}
	fmt.Printf("Stored %d Subscription & Billing figures brought forward, so it adds up to the design's.\n", planFigures)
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
	// After the pages that store the S3 topics the work is set on (videolessons, schools_page).
	work, err := seedLearnerWork(ctx, pool, exported, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("learner assignments: %w", err)
	}
	fmt.Printf("Stored the design learner's %d assignments.\n", work)
	practice, err := seedSubjectPractice(ctx, pool, exported, s.accountEmails["student"], time.Now())
	if err != nil {
		return fmt.Errorf("subject practice: %w", err)
	}
	fmt.Printf("The design learner's subjects hold %d activities and exercises.\n", practice)
	if _, err := pool.Exec(ctx, `
		UPDATE learner_assignment_briefs b
		   SET assessment_id = a.id
		  FROM assessments_assessment a, accounts_user u
		 WHERE u.id = b.learner_user_id
		   AND lower(u.email) = lower($1)
		   AND lower(a.title) = lower(b.title)`, s.accountEmails["student"]); err != nil {
		return fmt.Errorf("link learner assignment briefs: %w", err)
	}
	if err := seedAssignmentWork(ctx, pool, exported, *appRoot, s.accountEmails["student"]); err != nil {
		return fmt.Errorf("the learner's assignment workspace: %w", err)
	}
	fmt.Println("Stored the design learner's assignment workspace.")
	if err := seedAssignmentFeedback(ctx, pool, exported, *appRoot, s.accountEmails["student"]); err != nil {
		return fmt.Errorf("the learner's marked assignment: %w", err)
	}
	fmt.Println("Stored what the teacher sent with the design learner's marked assignment.")
	linked, err := setUnsetWork(ctx, pool)
	if err != nil {
		return fmt.Errorf("the classes work is set for: %w", err)
	}
	fmt.Printf("Set %d pieces of work for the classes of the learners who handed them in.\n", linked)
	// Last of all, once every page has put its learners in the storefront teachers' classes.
	for _, sf := range []struct {
		handle string
		totals storefrontTotals
	}{
		{storefront.handle, storefront.totals},
		{editor.handle, storefrontTotals{"students": editor.students, "reviews": editor.reviewCount, "review_stars": editor.stars}},
	} {
		if err := s.settleStorefrontFigures(sf.handle, sf.totals); err != nil {
			return fmt.Errorf("the storefront @%s's figures: %w", sf.handle, err)
		}
	}
	fmt.Println("Brought the storefronts' figures forward, so each adds up to its design's.")
	spaceLearners, err := fillClassSpaces(ctx, pool, exported)
	if err != nil {
		return fmt.Errorf("the class spaces' learners: %w", err)
	}
	fmt.Printf("Put %d learners in the design teacher's class spaces.\n", spaceLearners)
	// After every page's people, which its counts take in.
	growth, err := seedUsersGrowth(s, exported, *appRoot, time.Now())
	if err != nil {
		return fmt.Errorf("users and growth: %w", err)
	}
	fmt.Printf("Stored User Management's people, %d made-up accounts, %d sign-up visits, its flags and free months, and Engagement's %d days of use.\n",
		growth.accounts, growth.visits, growth.days)
	// After every class, learner and teacher the other pages store: the school's streams take them.
	structure, err := s.seedAcademicStructure()
	if err != nil {
		return fmt.Errorf("academic structure: %w", err)
	}
	fmt.Printf("Stored Kampala Hill School's Academic Structure (%d campuses, %d academic years, %d grade streams, %d subjects with their periods, %d grading scales and %d competency frameworks).\n",
		structure.campuses, structure.years, structure.streams, structure.subjects, structure.scales, structure.frameworks)
	// Last, once every page's people and catalogue items are stored: what the site shows from before the records.
	siteFigs, err := siteFiguresFromExport(exported.Pages["publicPages"])
	if err != nil {
		return err
	}
	if err := bringSiteForward(ctx, pool, siteFigs); err != nil {
		return err
	}
	fmt.Println("Brought forward the homepage's, about page's and Explore's figures from before the records.")
	if err := joinedBeforeTheWork(ctx, pool); err != nil {
		return err
	}
	if err := checkClassMembers(ctx, pool); err != nil {
		return err
	}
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
