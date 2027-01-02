// Command maple-api runs the Maple Go API.
package main

import (
	"context"
	"crypto/ed25519"
	"errors"
	"github.com/O-Mario88/maple-online-School/api/internal/archive"
	"github.com/O-Mario88/maple-online-School/api/internal/assignmentfeedback"
	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/account"
	"github.com/O-Mario88/maple-online-School/api/internal/admissions"
	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/bootcamps"
	"github.com/O-Mario88/maple-online-School/api/internal/careercounselling"
	"github.com/O-Mario88/maple-online-School/api/internal/careers"
	"github.com/O-Mario88/maple-online-School/api/internal/catalogue"
	"github.com/O-Mario88/maple-online-School/api/internal/cbepapers"
	"github.com/O-Mario88/maple-online-School/api/internal/cellmeter"
	"github.com/O-Mario88/maple-online-School/api/internal/certificates"
	"github.com/O-Mario88/maple-online-School/api/internal/classresults"
	"github.com/O-Mario88/maple-online-School/api/internal/classsquads"
	"github.com/O-Mario88/maple-online-School/api/internal/cocurricular"
	"github.com/O-Mario88/maple-online-School/api/internal/command"
	careercompass "github.com/O-Mario88/maple-online-School/api/internal/compass"
	"github.com/O-Mario88/maple-online-School/api/internal/config"
	"github.com/O-Mario88/maple-online-School/api/internal/counselling"
	"github.com/O-Mario88/maple-online-School/api/internal/course"
	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/designpages"
	"github.com/O-Mario88/maple-online-School/api/internal/examreg"
	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/finance"
	"github.com/O-Mario88/maple-online-School/api/internal/gate"
	"github.com/O-Mario88/maple-online-School/api/internal/idempotency"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/insights"
	"github.com/O-Mario88/maple-online-School/api/internal/institutions"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerhome"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerlesson"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerplan"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/learning"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/lessons"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/livesessions"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/mastery"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
	"github.com/O-Mario88/maple-online-School/api/internal/nationalids"
	"github.com/O-Mario88/maple-online-School/api/internal/netfeed"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/offline"
	"github.com/O-Mario88/maple-online-School/api/internal/onboarding"
	"github.com/O-Mario88/maple-online-School/api/internal/openclasses"
	"github.com/O-Mario88/maple-online-School/api/internal/ops"
	"github.com/O-Mario88/maple-online-School/api/internal/pastpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/peerreview"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
	"github.com/O-Mario88/maple-online-School/api/internal/practice"
	"github.com/O-Mario88/maple-online-School/api/internal/promotion"
	"github.com/O-Mario88/maple-online-School/api/internal/prospectus"
	"github.com/O-Mario88/maple-online-School/api/internal/quicksignin"
	"github.com/O-Mario88/maple-online-School/api/internal/recruitment"
	"github.com/O-Mario88/maple-online-School/api/internal/reminders"
	"github.com/O-Mario88/maple-online-School/api/internal/reports"
	"github.com/O-Mario88/maple-online-School/api/internal/rosterimport"
	"github.com/O-Mario88/maple-online-School/api/internal/sba"
	"github.com/O-Mario88/maple-online-School/api/internal/school"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolacademics"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolapproval"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolbooks"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollearners"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollessons"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollibrary"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolperm"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolplan"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolprofile"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolreportcards"
	"github.com/O-Mario88/maple-online-School/api/internal/schooltimetable"
	"github.com/O-Mario88/maple-online-School/api/internal/server"
	"github.com/O-Mario88/maple-online-School/api/internal/signup"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/storefront"
	"github.com/O-Mario88/maple-online-School/api/internal/studycredits"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/subjects"
	"github.com/O-Mario88/maple-online-School/api/internal/teachapply"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherattendance"
	"github.com/O-Mario88/maple-online-School/api/internal/teachercalendar"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherclasses"
	"github.com/O-Mario88/maple-online-School/api/internal/teachercourses"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherearnings"
	"github.com/O-Mario88/maple-online-School/api/internal/teachergrading"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherhome"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherlearners"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherlibrary"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
	"github.com/O-Mario88/maple-online-School/api/internal/timetable"
	"github.com/O-Mario88/maple-online-School/api/internal/tutoring"
	"github.com/O-Mario88/maple-online-School/api/internal/usergrowth"
	"github.com/O-Mario88/maple-online-School/api/internal/videolessons"
	"github.com/O-Mario88/maple-online-School/api/internal/yearend"
)

const shutdownGrace = 15 * time.Second

// reminderPass is how often due reminders are sent.
const reminderPass = time.Minute

// afterClassPass is how often the live classes that have ended have who came written down. Teams classes fill their
// registers and save their recordings then too (off until Maple is connected to Teams).
const afterClassPass = 5 * time.Minute

// payoutPass is how often the API sends the payouts due.
const payoutPass = time.Minute

// ledgerPass is how often Maple's ledger earns the months that have begun and records delivered tutoring.
const ledgerPass = 15 * time.Minute

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(); err != nil {
		slog.Error("maple-api stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := migrate(ctx, cfg.MigrationsDatabaseURL); err != nil {
		return err
	}
	var poolOpts []postgres.Option
	if cfg.TransactionPooling {
		poolOpts = append(poolOpts, postgres.TransactionPooling())
	}
	pool, err := postgres.Open(ctx, cfg.DatabaseURL, poolOpts...)
	if err != nil {
		return err
	}
	defer pool.Close()
	bringTeachersForward(ctx, pool, time.Now())

	store := identity.NewPostgresStore(pool)
	tokens := &identity.TokenIssuer{SigningKey: cfg.JWTSigningKey, AccessTTL: cfg.AccessTTL, RefreshTTL: cfg.RefreshTTL}
	auth := identity.NewHandler(store, store, store, tokens, cfg.RequireVerified).WithSignIn(schoolperm.SignedIn(pool)).WithSessions(store)
	// A POST sent with an Idempotency-Key runs once per person and key; repeats get the first answer
	// (internal/idempotency). Finance and tutoring also check payment and booking keys themselves,
	// under their own locks. Media uploads are not keyed. Webhooks are outside sign-in, so unguarded.
	// Sign-in, then the school's permission switches (School admin › Settings), then replay protection.
	signedIn := idempotency.New(pool).After(schoolperm.NewGuard(pool).After(auth.RequireUser))
	work := learning.NewHandler(learning.NewPostgresStore(pool), store, signedIn)
	classes := school.NewHandler(school.NewPostgresStore(pool), store, signedIn)
	cards := reports.NewHandler(reports.NewPostgresStore(pool).WithWork(yearend.TermWork), store, signedIn)
	week := timetable.NewHandler(timetable.NewPostgresStore(pool), store, signedIn)
	invites := staffInvites{signup.Inviter{Links: signup.Signer{Key: cfg.JWTSigningKey}, Mail: mailer(cfg.SMTP), AppURL: cfg.AppURL}}
	schools := institutions.NewHandler(institutions.NewPostgresStore(pool), signedIn, invites)
	catalog := curriculum.NewHandler(curriculum.NewPostgresStore(pool), signedIn)
	films := filepath.Join(cfg.MediaDir, "live-recordings")
	plans := lessons.NewHandler(lessons.NewPostgresStore(pool), signedIn).WithRecordings(films)
	allowance := access.NewLiveAllowance(pool)
	signer := media.NewSigner(cfg.JWTSigningKey, time.Hour)
	live := livesessions.NewHandler(livesessions.NewPostgresStore(pool), allowance, signedIn,
		livesessions.WithTeams(msteams.New(cfg.Teams, nil)),
		livesessions.WithRecordings(films),
		livesessions.WithPhotos(media.NewPhotoLinks(pool, signer)))
	pay := payments(cfg.Finance)
	// Maple's own invoices take payments from their links through the same providers; their webhooks
	// arrive at finance, which hands Maple's references to books.
	mapleBooks := books.NewHandler(pool, signedIn, books.WithPayments(pay.Providers), books.WithMailer(mailer(cfg.SMTP), cfg.AppURL),
		books.WithArchive(archive.Local{Dir: cfg.ArchiveDir}), books.WithSecretsKey(cfg.IntegrationsKey), efrisIssuer())
	// Tutoring is paid directly by mobile money or card (audit P10); its confirmations come through finance's webhook.
	tutoringStore := tutoring.NewPostgresStore(pool).WithProviders(pay.Providers)
	// Parents buy Study Credits by mobile money or card; the providers' confirmations also come through finance.
	credits := studycredits.NewHandler(pool, signedIn, pay.Providers)
	pay.Others = []finance.Confirmer{mapleBooks, tutoringStore, credits}
	// Each signed provider delivery is counted for Maple's Financial Integrations page.
	pay.Deliveries = func(ctx context.Context, source, event string, failed bool, ms int64, issue string) {
		outcome := books.DeliveryOK
		if failed {
			outcome = books.DeliveryFailed
		}
		mapleBooks.RecordDelivery(ctx, source, event, outcome, ms, issue)
	}
	fees := finance.NewHandler(finance.NewPostgresStore(pool), signedIn, pay)
	shelf := library.NewHandler(library.NewPostgresStore(pool), signedIn, library.Files{Blobs: media.DiskBlobs{Dir: cfg.MediaDir}, Links: library.FileSigner(cfg.JWTSigningKey)})
	notes := inbox.NewHandler(inbox.NewPostgresStore(pool), signedIn)
	watch := insights.NewHandler(insights.NewPostgresStore(pool), signedIn)
	compass := careers.NewHandler(careers.NewPostgresStore(pool), signedIn)
	standing := access.NewHandler(access.NewPostgresStore(pool), signedIn)
	saved := offline.NewHandler(offline.NewPostgresStore(pool), access.NewPostgresStore(pool), library.NewPostgresStore(pool), signedIn, offline.Settings{Enabled: cfg.Offline.Enabled, Key: cfg.Offline.Key})
	talk := messages.NewHandler(messages.NewPostgresStore(pool).WithFiles(media.NewPhotoLinks(pool, signer)), signedIn)
	fees.WithPhotos(media.NewPhotoLinks(pool, signer))
	households := family.NewHandler(family.NewPostgresStore(pool).WithPhotos(media.NewPhotoLinks(pool, signer)), signedIn)
	images := media.NewHandler(media.NewPostgresStore(pool), media.DiskBlobs{Dir: cfg.MediaDir}, signer, auth.RequireUser)
	camps := bootcamps.NewHandler(bootcamps.NewPostgresStore(pool), signedIn)
	feed := netfeed.NewHandler(netfeed.NewPostgresStore(pool), media.NewPhotoLinks(pool, signer), signedIn)
	open := openclasses.NewHandler(openclasses.NewPostgresStore(pool), media.NewPhotoLinks(pool, signer), allowance, signedIn)
	remind := reminders.NewPostgresStore(pool)
	go remind.Run(ctx, reminderPass)
	go live.RunAfterClass(ctx, afterClassPass)
	// Teachers' approved payouts go out in the evening run, and failed transfers are tried again.
	go mapleBooks.RunPayouts(ctx, payoutPass)
	// Teachers with Auto-Withdraw on ask to be paid what is available each Friday.
	earnings := teacherearnings.NewHandler(pool, signedIn)
	go earnings.RunAutoWithdraw(ctx, ledgerPass)
	go runLedger(ctx, pool, tutoringStore, ledgerPass)
	go runTaxAlerts(ctx, mapleBooks, ledgerPass)
	// Applications to teach: the documents live beside the other media, behind their own signed links.
	applications := teachapply.NewHandler(pool, teachapply.Files{Blobs: media.DiskBlobs{Dir: cfg.MediaDir}, Links: teachapply.DocumentSigner(cfg.JWTSigningKey)}, media.NewPhotoLinks(pool, signer), signedIn)
	rescue := tutoring.NewHandler(tutoringStore, media.NewPhotoLinks(pool, signer), signedIn)
	directory := network.NewHandler(network.NewPostgresStore(pool), signedIn).WithFiles(network.Files{Pool: pool, Blobs: media.DiskBlobs{Dir: cfg.MediaDir}})
	join := signup.NewHandler(signup.NewPostgresStore(pool), signup.Signer{Key: cfg.JWTSigningKey}, mailer(cfg.SMTP), cfg.AppURL)

	// Maple signs the certificates it holds that have no signature yet (audit D-13).
	if err := certificates.SignUnsigned(ctx, pool, cfg.PassportKey); err != nil {
		slog.Error("sign certificates", "err", err)
	}
	storefrontH := storefront.NewHandler(storefront.NewPostgresStore(pool))
	discovery := network.NewDiscovery(pool, signedIn).WithFiles(media.NewPhotoLinks(pool, signer))
	// Marking suggestions, for teachers only. With none set up every marking page works as before.
	var suggests markassist.Provider
	switch cfg.MarkingAssistant {
	case config.StandInAssistant:
		suggests = markassist.StandIn{}
	case config.ClaudeAssistant:
		claude, err := markassist.NewClaude()
		if err != nil {
			return err
		}
		suggests = claude
	}
	assistant := markassist.New(pool, suggests)
	subjectPages := subjects.NewHandler(pool, library.NewPostgresStore(pool), signedIn).WithMedia(media.NewPhotoLinks(pool, signer)).WithSquadChat(cfg.SquadChat).WithAssistant(assistant)
	modules := []func(chi.Router){auth.Mount, work.Mount, classes.Mount, cards.Mount, week.Mount, schools.Mount, catalog.Mount, curriculum.NewSetupHandler(pool, signedIn).Mount, academic.NewHandler(pool, signedIn).Mount, nationalids.NewHandler(pool, signedIn).Mount, sba.NewHandler(pool, signedIn).Mount, cbepapers.NewHandler(pool, signedIn).Mount, account.NewHandler(pool, signedIn).WithSquadChat(cfg.SquadChat).WithTestPayments(cfg.Finance.Sandbox).Mount, careercompass.NewHandler(pool, signedIn).Mount, course.NewHandler(pool, signedIn).Mount, learnerwork.NewHandler(pool, signedIn).Mount, peerreview.NewHandler(pool, signedIn).Mount, assignmentwork.NewHandler(pool, signedIn).WithLibrary(library.FileSigner(cfg.JWTSigningKey)).Mount, assignmentfeedback.NewHandler(pool, media.DiskBlobs{Dir: cfg.MediaDir}, media.NewPhotoLinks(pool, signer), messages.NewPostgresStore(pool), signedIn).WithNextSteps(subjectPages.NextSteps).Mount, subjectPages.Mount, videolessons.NewHandler(pool, signedIn).Mount, learnerlesson.NewHandler(pool, signedIn).Mount, learnerhome.NewHandler(pool, signedIn).Mount, learnerplan.NewHandler(pool, signedIn).Mount, studyrecs.NewHandler(pool, signedIn, studyrecs.NewRanker(cfg.IntelligenceURL)).WithSuggestions(subjectPages.NextSteps).Mount, examreg.NewHandler(pool, signedIn, media.DiskBlobs{Dir: cfg.MediaDir}).Mount, teacherhome.NewHandler(pool, media.NewPhotoLinks(pool, signer), signedIn).Mount, teachercalendar.NewHandler(pool, signedIn).Mount, teacherlearners.NewHandler(pool, signedIn).Mount, classresults.NewHandler(pool, signedIn).Mount, teacherclasses.NewHandler(pool, signedIn).Mount, teacherscope.NewHandler(pool, signedIn).Mount, teacherlibrary.NewHandler(pool, teacherlibrary.Files{Blobs: media.DiskBlobs{Dir: cfg.MediaDir}, Links: library.FileSigner(cfg.JWTSigningKey)}, media.NewPhotoLinks(pool, signer), signedIn).Mount, earnings.Mount, teachergrading.NewHandler(pool, signedIn).WithAssistant(assistant).Mount, teacherattendance.NewHandler(pool, media.NewPhotoLinks(pool, signer), signedIn).Mount, plans.Mount, live.Mount, join.Mount, shelf.Mount, fees.Mount, households.Mount, notes.Mount, watch.Mount, talk.Mount, compass.Mount, directory.Mount, discovery.Mount, recruitment.NewHandler(pool, signedIn).WithBlobs(media.DiskBlobs{Dir: cfg.MediaDir}).Mount, schoollessons.NewHandler(pool, media.NewPhotoLinks(pool, signer), signedIn).Mount, schoolacademics.NewHandler(pool, signedIn).Mount, schoollearners.NewHandler(pool, signedIn).WithMail(mailer(cfg.SMTP), cfg.AppURL).Mount, standing.Mount, images.Mount, rescue.Mount, camps.Mount, open.Mount, reminders.NewHandler(remind, signedIn).Mount, feed.Mount, site.NewHandler(site.NewPostgresStore(pool)).Mount, func(r chi.Router) {
		site.NewEngagementHandler(site.NewPostgresStore(pool)).Mount(r, signedIn)
	}, pastpapers.NewHandler(pastpapers.NewPostgresStore(pool)).Mount, certificates.NewHandler(certificates.NewPostgresStore(pool)).WithKey(cfg.PassportKey).Mount, practice.NewHandler(pool, signedIn).Mount, schoolpapers.NewHandler(pool, library.FileSigner(cfg.JWTSigningKey), signedIn).Mount, catalogue.NewHandler(catalogue.NewPostgresStore(pool)).Mount, func(r chi.Router) {
		catalogue.NewHandler(catalogue.NewPostgresStore(pool)).MountLearner(r, signedIn)
	}, storefrontH.Mount, func(r chi.Router) {
		storefrontH.MountEditor(r, signedIn)
		storefrontH.MountFollow(r, signedIn)
		storefrontH.MountPresence(r, signedIn)
	}, ops.NewHandler(ops.NewPostgresStore(pool).WithCharger(tutoringStore), signedIn).Mount, applications.Mount, saved.Mount}
	// A learner under 18 asks a parent or guardian, who agrees from a private link (guardian consent, T-44).
	modules = append(modules, func(r chi.Router) { join.MountConsent(r, signedIn) })
	// Signing in without a password: a phone approves a shared computer's code, and a learner uses their school badge.
	modules = append(modules, quicksignin.NewHandler(pool, tokens, signedIn).Mount)
	// One-to-one career counselling: a learner books a checked counsellor and meets them in a private video room.
	modules = append(modules, careercounselling.NewHandler(pool, signedIn).Mount)
	// Maple's own books: the expenses and bills Maple itself pays, for its admins.
	modules = append(modules, mapleBooks.Mount, credits.Mount)
	// Maple Command's platform pages outside Finance: the school pipeline, for Maple's admins.
	modules = append(modules, command.NewHandler(pool, signedIn).WithPhotos(media.NewPhotoLinks(pool, signer)).Mount)
	// Command › Users & Growth: the accounts on Maple, how people sign up and what an admin may do to an account.
	adminLinks := signup.AdminLinks{Store: signup.NewPostgresStore(pool), Links: signup.Signer{Key: cfg.JWTSigningKey}, Mail: mailer(cfg.SMTP), AppURL: cfg.AppURL}
	modules = append(modules, usergrowth.NewHandler(pool, adminLinks, usergrowth.NewAnalytics(cfg.IntelligenceURL), signedIn).Mount)
	// A school's co-curricular programme and the record its patrons keep (docs/curriculum-ncdc.md section 14, N8a).
	modules = append(modules, cocurricular.NewHandler(pool, signedIn).Mount)
	// A class's study squad, for the teacher and school leaders who look after it, and a member's report to them.
	modules = append(modules, classsquads.NewHandler(pool, signedIn).WithSquadChat(cfg.SquadChat).WithAnalytics(cfg.IntelligenceURL).Mount)
	modules = append(modules, counselling.NewHandler(pool, signedIn).Mount)
	// The Roster Manager: a school's CSV and Excel imports of students, teachers and parents, and their parents' claim codes.
	modules = append(modules, schoolperm.NewHandler(pool, media.NewPhotoLinks(pool, signer), signedIn).Mount)
	modules = append(modules, rosterimport.NewHandler(pool, signedIn, institutions.NewPostgresStore(pool), invites, family.NewPostgresStore(pool)).Mount)
	modules = append(modules, admissions.NewHandler(pool, signedIn).Mount)
	// School admin › School Profile: a school edits, saves and publishes its School Network profile.
	modules = append(modules, schoolprofile.NewHandler(pool, signedIn).Mount)
	// School admin › Edit School Prospectus: a draft of the public profile, sent to Maple to check.
	modules = append(modules, prospectus.NewHandler(pool, media.NewPhotoLinks(pool, signer), discovery, signedIn).Mount)
	// Maple Command › School approvals: the results and public profiles schools send, for Maple to decide.
	modules = append(modules, schoolapproval.NewHandler(pool, media.DiskBlobs{Dir: cfg.MediaDir}, media.NewPhotoLinks(pool, signer), signedIn).Mount)
	modules = append(modules, schoolplan.NewHandler(pool, signedIn).Mount)
	// School admin › Onboarding: the wizard that sets a school up (docs/school-onboarding.md).
	modules = append(modules, onboarding.NewHandler(pool, media.NewPhotoLinks(pool, signer), signedIn).Mount)
	// School admin › Library: the school's own library (docs/school-library.md).
	modules = append(modules, schoollibrary.NewHandler(pool, schoollibrary.Files{Blobs: media.DiskBlobs{Dir: cfg.MediaDir}, Links: library.FileSigner(cfg.JWTSigningKey)}, signedIn).Mount)
	// School admin › Timetable: periods, lessons, unscheduled periods, conflicts and covers (docs/school-timetable.md).
	modules = append(modules, schooltimetable.NewHandler(pool, signedIn).WithPhotos(media.NewPhotoLinks(pool, signer)).Mount)
	modules = append(modules, teachercourses.NewHandler(pool, signedIn).WithFiles(media.DiskBlobs{Dir: cfg.MediaDir}, teachercourses.FileSigner(cfg.JWTSigningKey)).Mount)
	modules = append(modules, schoolreportcards.NewHandler(pool, signedIn).WithPassportKey(cfg.PassportKey).WithApp(cfg.AppURL).WithFiles(media.NewPhotoLinks(pool, signer)).Mount)
	// Attendance & QR Access: a school day's registers, gate and lesson scans, staff leave and attendance notices.
	modules = append(modules, gate.NewHandler(pool, media.NewPhotoLinks(pool, signer), signedIn, gate.BadgeKey(cfg.JWTSigningKey)).Mount)
	schoolBooks := schoolbooks.NewHandler(pool, signedIn, media.DiskBlobs{Dir: cfg.MediaDir}).WithMailer(mailer(cfg.SMTP), cfg.AppURL)
	modules = append(modules, schoolBooks.Mount)
	go runSchoolTaxAlerts(ctx, schoolBooks, ledgerPass)
	go schoollearners.RunDepartures(ctx, pool, ledgerPass)
	go practice.RunSetPapers(ctx, pool)
	go assignmentwork.RunTimedWork(ctx, pool)
	go peerreview.Run(ctx, pool)
	go runYearCertificates(ctx, pool, cfg.PassportKey, ledgerPass)
	// Python-powered Academic Intelligence, Skill Tree & Evidence-Based Mastery Engine.
	masteryClient := mastery.NewClient(cfg.IntelligenceURL)
	modules = append(modules, mastery.NewHandler(pool, masteryClient, signedIn).WithNextSteps(subjectPages.NextSteps).Mount,
		promotion.NewHandler(pool, signedIn).WithNextSteps(subjectPages.StepsToLift).Mount)
	go mastery.NewOutboxDispatcher(pool, masteryClient).Run(ctx, 15*time.Second)
	if cfg.DesignPages {
		// The local design database's sample pages (config allows this only on a *_design database, never in production).
		modules = append(modules, designpages.NewHandler(designpages.NewPostgresStore(pool)).Mount)
		slog.Warn("serving the design database's sample pages (DESIGN_PAGES is on)")
	}
	var meter func(http.Handler) http.Handler
	if cfg.Cell != "" {
		cell := cellmeter.New(cfg.Cell)
		meter = cell.Count
		go cell.Run(ctx, pool)
	}
	handler, err := server.NewRouter(server.Options{
		Pinger:            pool,
		CORSOrigins:       cfg.CORSOrigins,
		TrustProxyHeaders: cfg.TrustProxyHeaders,
		Meter:             meter,
		Modules:           modules,
	})
	if err != nil {
		return err
	}

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	errCh := make(chan error, 1)
	go func() {
		slog.Info("maple-api listening", "addr", cfg.Addr)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownGrace)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}

// bringTeachersForward carries what each teacher was owed before Maple's ledger into their 2120, once (phase 23f).
// A teacher can withdraw only what 2120 holds, so a failure is logged loudly but doesn't stop the API: until it
// succeeds, those teachers can withdraw only their ledger earnings.
func bringTeachersForward(ctx context.Context, pool *pgxpool.Pool, now time.Time) {
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		n, err := ledger.BringTeachersForward(ctx, tx, now)
		if n > 0 {
			slog.Info("ledger: teacher earnings brought forward", "teachers", n)
		}
		return err
	})
	if err != nil {
		slog.Error("ledger: bring teacher earnings forward", "err", err)
	}
}

// runLedger keeps Maple's ledger current every so often until ctx ends: each prepaid month that has begun is
// earned (with its teacher pool accrual), the month before settles its teacher pools from 02:00 EAT on the 1st,
// the day's treasury controls run from 06:00 EAT, and each tutoring session that has ended moves out of escrow.
// runTaxAlerts sends Maple's tax alerts (phase 28b) from 07:30 EAT, and again from 16:00 for what is due or overdue;
// each slot's alert goes once, however often this runs.
func runTaxAlerts(ctx context.Context, mapleBooks *books.Handler, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			sent, err := mapleBooks.RunTaxAlerts(ctx, time.Now())
			if err != nil {
				slog.Error("books: tax alerts", "err", err)
			} else if sent > 0 {
				slog.Info("books: tax alerts sent", "alerts", sent)
			}
		}
	}
}

// migrate applies pending migrations over a connection of its own: direct to Postgres, since the session lock that
// keeps two instances from migrating at once doesn't survive a pooler in transaction mode.
func migrate(ctx context.Context, url string) error {
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	return postgres.Migrate(ctx, pool)
}

// runSchoolTaxAlerts sends every school's PAYE and NSSF deadline alerts (phase 29e), once per run, day and slot.
func runSchoolTaxAlerts(ctx context.Context, schoolBooks *schoolbooks.Handler, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			sent, err := schoolBooks.RunSchoolTaxAlerts(ctx, time.Now())
			if err != nil {
				slog.Error("school books: tax alerts", "err", err)
			} else if sent > 0 {
				slog.Info("school books: tax alerts sent", "alerts", sent)
			}
		}
	}
}

// runYearCertificates issues independent learners' year-end certificates of completion (Edwin, 23 Dec 2026) once
// their year has ended and is complete, each once, however often this runs, then moves up those who met Maple's
// targets for the year (Edwin, 1 Jan 2027).
func runYearCertificates(ctx context.Context, pool *pgxpool.Pool, key ed25519.PrivateKey, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			issued, err := yearend.IssueDue(ctx, pool, key, yearend.Today(time.Now()))
			if err != nil {
				slog.Error("year-end certificates", "err", err)
			} else if issued > 0 {
				slog.Info("year-end certificates issued", "certificates", issued)
			}
			// After the certificates, which are for the class a learner is about to leave.
			moved, err := promotion.MoveIndependent(ctx, pool, yearend.Today(time.Now()))
			if err != nil {
				slog.Error("independent progression", "err", err)
			} else if moved > 0 {
				slog.Info("independent learners moved up", "learners", moved)
			}
		}
	}
}

func runLedger(ctx context.Context, pool *pgxpool.Pool, tutoringStore *tutoring.PostgresStore, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			now := time.Now()
			err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
				n, err := ledger.Recognize(ctx, tx, now, "")
				if n > 0 {
					slog.Info("ledger: months earned", "months", n)
				}
				return err
			})
			if err != nil {
				slog.Error("ledger: recognition run", "err", err)
			}
			// The month's corporate tax provision (phase 27j), after its revenue is earned and before it settles.
			err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
				p, err := ledger.ProvideDueCorporateTax(ctx, tx, now)
				if err == nil && p.Posted != 0 {
					slog.Info("ledger: corporate tax provided", "fiscal_year", p.FiscalYear, "tax_ytd", p.TaxYTD, "posted", p.Posted)
				}
				return err
			})
			if err != nil {
				slog.Error("ledger: corporate tax provision", "err", err)
			}
			err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
				s, err := ledger.SettleDue(ctx, tx, now)
				if err == nil {
					slog.Info("ledger: teacher pools settled", "async_pool", s.AsyncPool, "live_pool", s.LivePool, "live", s.Live, "teachers", len(s.Shares))
				}
				return err
			})
			if err != nil && !errors.Is(err, ledger.ErrAlreadySettled) {
				slog.Error("ledger: month-end settlement", "err", err)
			}
			if err := runControls(ctx, pool, now); err != nil {
				slog.Error("ledger: daily treasury controls", "err", err)
			}
			if err := lockPastWHTMonth(ctx, pool, now); err != nil {
				slog.Error("ledger: P1 WHT month lock", "err", err)
			}
			if err := amortiseVideoLibrary(ctx, pool, now); err != nil {
				slog.Error("ledger: video library amortisation", "err", err)
			}
			if err := depreciateFixedAssets(ctx, pool, now); err != nil {
				slog.Error("ledger: equipment depreciation", "err", err)
			}
			if n, err := tutoringStore.PostDelivered(ctx, now); err != nil {
				slog.Error("ledger: tutoring delivery run", "err", err)
			} else if n > 0 {
				slog.Info("ledger: tutoring delivered", "sessions", n)
			}
		}
	}
}

// lockPastWHTMonth locks last month's WHT ledger rows from the 1st (phase 27g), once they match the month's credits
// to 2300 and 2305; until they do, it logs the variance for finance on each run.
func lockPastWHTMonth(ctx context.Context, pool *pgxpool.Pool, now time.Time) error {
	eat := now.In(time.FixedZone("EAT", 3*60*60))
	past := time.Date(eat.Year(), eat.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		m, err := ledger.WHTMonthOf(ctx, tx, past)
		if err != nil || m.Unlocked == 0 {
			return err
		}
		m, err = ledger.LockWHTMonth(ctx, tx, past, now)
		if err == nil {
			slog.Info("ledger: WHT month locked", "month", past.Format("2006-01"), "resident", m.Resident, "non_resident", m.NonResident)
		}
		return err
	})
}

// depreciateFixedAssets posts the month's depreciation of Maple's equipment (phase 27j) at the first run in each month.
func depreciateFixedAssets(ctx context.Context, pool *pgxpool.Pool, now time.Time) error {
	eat := now.In(time.FixedZone("EAT", 3*60*60))
	day := time.Date(eat.Year(), eat.Month(), eat.Day(), 0, 0, 0, 0, time.UTC)
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		n, err := ledger.DepreciateFixedAssets(ctx, tx, day)
		if err == nil && n > 0 {
			slog.Info("ledger: equipment depreciated", "months", n)
		}
		return err
	})
}

// amortiseVideoLibrary posts the video library's monthly amortisation (phase 27h) at the first run in each month.
func amortiseVideoLibrary(ctx context.Context, pool *pgxpool.Pool, now time.Time) error {
	eat := now.In(time.FixedZone("EAT", 3*60*60))
	day := time.Date(eat.Year(), eat.Month(), eat.Day(), 0, 0, 0, 0, time.UTC)
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		n, err := ledger.AmortiseVideoLibrary(ctx, tx, day)
		if err == nil && n > 0 {
			slog.Info("ledger: video library amortised", "shares", n)
		}
		return err
	})
}

// runControls runs the day's treasury controls and continuous audit once, from 06:00 EAT, records them and closes
// the settled months when they pass and no audit blocker is open. A failure that freezes automated payouts is logged as a P1 for finance.
func runControls(ctx context.Context, pool *pgxpool.Pool, now time.Time) error {
	day, due := ledger.ControlsDay(now)
	if !due {
		return nil
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		done, err := ledger.ControlsRecorded(ctx, tx, day)
		if err != nil || done {
			return err
		}
		c, err := ledger.CheckControls(ctx, tx, now, "")
		if err != nil {
			return err
		}
		audit, err := ledger.RunDailyAudit(ctx, tx, day, c, "")
		if err != nil {
			return err
		}
		for _, x := range audit.Exceptions {
			slog.Error("ledger: audit exception raised", "rule", x.Rule, "severity", x.Severity, "variance", x.Variance, "details", x.Details)
		}
		closed, err := ledger.RecordControls(ctx, tx, day, c)
		if err != nil {
			return err
		}
		for _, r := range c.Results {
			if !r.Passed {
				slog.Error("ledger: P1 treasury control failed", "control", r.Name, "variance", r.Variance, "detail", r.Detail,
					"payouts_frozen", c.FreezePayouts)
			}
		}
		slog.Info("ledger: daily treasury controls", "day", day.Format("2006-01-02"), "audit", audit.Status, "sweep", c.Sweep, "margin", c.Margin,
			"payouts_frozen", c.FreezePayouts, "months_closed", closed)
		return nil
	})
}

// mailer sends sign-up and password emails through SMTP, or logs them when
// no SMTP host is configured (development).
func mailer(c config.SMTP) signup.Mailer {
	if c.Host == "" {
		slog.Warn("SMTP_HOST not set: sign-up and password emails are written to the log, not sent")
		return signup.LogMailer{}
	}
	return signup.SMTPMailer{Host: c.Host, Port: c.Port, Username: c.Username, Password: c.Password, From: c.From}
}

// payments sets up fee collection. Real mobile money and card providers are
// added here when their contracts are signed; until then only the sandbox
// (development) can collect, and the methods are otherwise refused.
func payments(c config.Finance) finance.Payments {
	p := finance.Payments{WebhookSecret: c.WebhookSecret, Providers: map[string]finance.Provider{}}
	if c.Sandbox {
		slog.Warn("FINANCE_SANDBOX is on: mobile money and card payments are simulated")
		for _, method := range []string{"mtn_momo", "airtel_money", "mpesa", "card"} {
			p.Providers[method] = finance.Sandbox{}
		}
	}
	return p
}

// staffInvites emails the people a school invites, with signup's links.
type staffInvites struct{ signup.Inviter }

func (s staffInvites) SendInvite(ctx context.Context, who institutions.Invitee, school, role string) {
	s.Inviter.SendInvite(ctx, signup.Account{
		ID: who.ID, Email: who.Email, FullName: who.FullName, Password: who.PasswordHash,
		EmailVerified: who.EmailVerified, IsActive: who.IsActive,
	}, school, role, who.New)
}

// efrisIssuer sends Maple's VAT sales to eFRIS: a development server issues sandbox FDNs and reaches nothing at URA;
// production sends none until URA's eFRIS client is set up, and its sales wait as Pending.
func efrisIssuer() books.Option {
	if os.Getenv("APP_ENV") == "production" {
		return func(*books.Handler) {}
	}
	return books.WithEFRIS(books.SandboxEFRIS)
}
