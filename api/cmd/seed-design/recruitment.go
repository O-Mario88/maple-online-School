package main

// The school's recruitment as the design draws it (mock schoolAdmin.recruitment, Edwin's mockup 20): five learners at
// different steps towards it, the visits to its profile month by month, and what it counted before Maple held its
// records, less what Maple's records already hold, so the page's figures come out as the design's. Steps are as many
// days before the day the seeder runs as in the design. Run again, it puts everyone back at their step.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/network"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
	"github.com/O-Mario88/maple-online-School/api/internal/recruitment"
)

const (
	visitMonths     = 12
	lastMonthDays   = 35
	recruitmentSpan = 30
	sharedConsent   = "The learner and their guardian agreed to share this application with the school. Sample record of Maple's design database."
)

// applicationStatus is how each step a learner took is held; a saved school is no application.
var applicationStatus = map[string]string{"saved": "", "started": "started", "applied": "submitted", "offered": "admitted"}

type sampleProspect struct {
	Name       string          `json:"name"`
	Country    string          `json:"country"`
	ClassLevel string          `json:"classLevel"`
	Step       string          `json:"step"`
	DaysAgo    int             `json:"daysAgo"`
	Returning  bool            `json:"returning"`
	Shared     json.RawMessage `json:"shared"`
}

func (p sampleProspect) hasShared() bool { return len(p.Shared) > 0 && string(p.Shared) != "null" }

type sampleRecruitmentCounts struct {
	Engaged     int64 `json:"engaged"`
	Applied     int64 `json:"applied"`
	Offered     int64 `json:"offered"`
	Declined    int64 `json:"declined"`
	Enrolled    int64 `json:"enrolled"`
	Independent int64 `json:"independent"`
	Learners    int64 `json:"learners"`
}

// without is what is left to bring forward once Maple's own records and the learners they added are taken out.
func (c sampleRecruitmentCounts) without(r recruitment.Counts, learners int64) (sampleRecruitmentCounts, error) {
	left := sampleRecruitmentCounts{Engaged: c.Engaged - r.Engaged, Applied: c.Applied - r.Applied, Offered: c.Offered - r.Offered,
		Declined: c.Declined - r.Declined, Enrolled: c.Enrolled - r.Enrolled, Independent: c.Independent - r.Independent, Learners: c.Learners - learners}
	if min(left.Engaged, left.Applied, left.Offered, left.Declined, left.Enrolled, left.Independent) < 0 {
		return left, fmt.Errorf("the records hold more (%+v) than the design's %+v", r, c)
	}
	return left, nil
}

type sampleRecruitment struct {
	Slug    string           `json:"slug"`
	SavedAt time.Time        `json:"savedAt"`
	Visits  []int64          `json:"visits"`
	People  []sampleProspect `json:"people"`
	History struct {
		ThisMonth  sampleRecruitmentCounts `json:"thisMonth"`
		LastMonth  sampleRecruitmentCounts `json:"lastMonth"`
		ThisYear   sampleRecruitmentCounts `json:"thisYear"`
		YearBefore sampleRecruitmentCounts `json:"yearBefore"`
	} `json:"history"`
}

// recruitmentFromExport reads the sample and refuses one that disagrees with itself.
func recruitmentFromExport(raw json.RawMessage) (sampleRecruitment, error) {
	var x sampleRecruitment
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the recruitment sample: %w", err)
	}
	if x.Slug == "" || len(x.Visits) != visitMonths {
		return x, fmt.Errorf("the recruitment sample needs its school and %d months of visits, not %d", visitMonths, len(x.Visits))
	}
	for _, c := range []sampleRecruitmentCounts{x.History.ThisMonth, x.History.LastMonth, x.History.ThisYear, x.History.YearBefore} {
		if c.Independent > c.Enrolled {
			return x, fmt.Errorf("%d of %d enrolled were independent", c.Independent, c.Enrolled)
		}
	}
	names := map[string]bool{}
	for _, p := range x.People {
		if names[p.Name] {
			return x, fmt.Errorf("%s is in the recruitment sample twice", p.Name)
		}
		names[p.Name] = true
		status, known := applicationStatus[p.Step]
		if !known {
			return x, fmt.Errorf("%s: no step is called %q", p.Name, p.Step)
		}
		if sent := status == "submitted" || status == "admitted"; sent != p.hasShared() {
			return x, fmt.Errorf("%s: what is shared goes with an application that was sent, and only that", p.Name)
		}
	}
	return x, nil
}

// visitDays is the day each month's visits are kept on, oldest first: today for this month, last month's within the
// thirty days this month is compared with, and the first of any earlier month.
func visitDays(now time.Time, months int) []string {
	days := make([]string, months)
	for i := range days {
		days[i] = time.Date(now.Year(), now.Month()-time.Month(months-1-i), 1, 0, 0, 0, 0, now.Location()).Format(time.DateOnly)
	}
	days[months-1] = now.Format(time.DateOnly)
	days[months-2] = max(days[months-2], now.AddDate(0, 0, -lastMonthDays).Format(time.DateOnly))
	return days
}

func seedRecruitment(s *seeder, pages pagesExport, now time.Time) error {
	var admin struct {
		Recruitment json.RawMessage `json:"recruitment"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil {
		return fmt.Errorf("the recruitment sample: %w", err)
	}
	x, err := recruitmentFromExport(admin.Recruitment)
	if err != nil {
		return err
	}
	learners := make([]int64, len(x.People))
	for i, p := range x.People {
		if learners[i], err = s.person(p.Name, "student", ""); err != nil {
			return err
		}
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		var school, officer int64
		if err := tx.QueryRow(s.ctx, `SELECT p.school_id, u.id FROM network_profiles p, accounts_user u WHERE p.slug = $1 AND u.email = $2`,
			x.Slug, s.accountEmails["exam_officer"]).Scan(&school, &officer); err != nil {
			return fmt.Errorf("the school and its registrar: %w", err)
		}
		// Whoever the page invited can be invited again.
		if _, err := tx.Exec(s.ctx, `DELETE FROM school_prospect_invitations WHERE school_id = $1`, school); err != nil {
			return fmt.Errorf("the invitations: %w", err)
		}
		if _, err := tx.Exec(s.ctx, `UPDATE network_saves SET created_at = $3 FROM accounts_user u
			WHERE network_saves.user_id = u.id AND u.email = $2 AND network_saves.school_id = $1`, school, s.accountEmails["independent"], x.SavedAt); err != nil {
			return fmt.Errorf("the independent learner's save: %w", err)
		}
		for i, p := range x.People {
			if err := storeProspect(s.ctx, tx, mediaBlobs(), school, learners[i], officer, p, now); err != nil {
				return fmt.Errorf("%s: %w", p.Name, err)
			}
		}
		if err := storeProfileVisits(s.ctx, tx, school, x.Visits, now); err != nil {
			return err
		}
		return bringRecruitmentForward(s.ctx, tx, school, x, now)
	})
}

// storeProspect puts a learner at their step towards the school, and out of it if they had joined.
func storeProspect(ctx context.Context, tx pgx.Tx, blobs media.Blobs, school, learner, officer int64, p sampleProspect, now time.Time) error {
	for _, q := range []string{
		`DELETE FROM learner_transitions WHERE learner_id = $1 AND school_id = $2`,
		`DELETE FROM institutions_institutionmembership WHERE user_id = $1 AND institution_id = $2`,
		`DELETE FROM network_applications WHERE user_id = $1 AND school_id = $2`,
		`DELETE FROM network_saves WHERE user_id = $1 AND school_id = $2`,
	} {
		if _, err := tx.Exec(ctx, q, learner, school); err != nil {
			return fmt.Errorf("start again: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE accounts_user SET country_code = $2 WHERE id = $1`, learner, p.Country); err != nil {
		return fmt.Errorf("their country: %w", err)
	}
	if err := storeProspectClass(ctx, tx, learner, p); err != nil {
		return err
	}
	// A few minutes ago rather than now, so nothing the page counts lies ahead of it.
	at := now.AddDate(0, 0, -p.DaysAgo).Add(-5 * time.Minute)
	status := applicationStatus[p.Step]
	if status == "" {
		if _, err := tx.Exec(ctx, `INSERT INTO network_saves (user_id, school_id, created_at) VALUES ($1, $2, $3)`, learner, school, at); err != nil {
			return fmt.Errorf("their save: %w", err)
		}
		return nil
	}
	return storeProspectApplication(ctx, tx, blobs, school, learner, officer, status, p, at)
}

func storeProspectApplication(ctx context.Context, tx pgx.Tx, blobs media.Blobs, school, learner, officer int64, status string, p sampleProspect, at time.Time) error {
	var shared, consent, submitted, decided, by any
	if p.hasShared() {
		shared, consent, submitted = p.Shared, sharedConsent, at
	}
	if status == "admitted" {
		submitted, decided, by = at.AddDate(0, 0, -2), at, officer
	}
	var app int64
	if err := tx.QueryRow(ctx, `INSERT INTO network_applications (school_id, user_id, status, shared, consent_text, consented_at,
			started_at, submitted_at, decided_at, decided_by)
		VALUES ($1, $2, $3, $4, $5, $6, COALESCE($6, $9::timestamptz), $6, $7, $8) RETURNING id`,
		school, learner, status, shared, consent, submitted, decided, by, at).Scan(&app); err != nil {
		return fmt.Errorf("their application: %w", err)
	}
	if !p.hasShared() {
		return nil
	}
	return storeApplicationFiles(ctx, tx, blobs, app, fmt.Sprintf("%d-%d", school, learner), p)
}

// storeApplicationFiles keeps a sample file for each document the applicant sent (D-22), so the school opens a file
// as it does for a real applicant. Each is stored under the same key on every run.
func storeApplicationFiles(ctx context.Context, tx pgx.Tx, blobs media.Blobs, app int64, who string, p sampleProspect) error {
	var sent struct {
		Documents []network.AttachedDocument `json:"documents"`
	}
	if err := json.Unmarshal(p.Shared, &sent); err != nil {
		return fmt.Errorf("the documents sent: %w", err)
	}
	for _, d := range sent.Documents {
		data, mime := sampleApplicationFile(p.Name, d.ID, d.File)
		blob := fmt.Sprintf("%s/design/%s-%s", network.FileFolder, who, d.ID)
		if err := blobs.Put(ctx, blob, data); err != nil {
			return fmt.Errorf("the %s file: %w", d.ID, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO network_application_files (application_id, doc_key, file_name, mime_type, size_bytes, blob_key)
			VALUES ($1, $2, $3, $4, $5, $6)`, app, d.ID, d.File, mime, len(data), blob); err != nil {
			return fmt.Errorf("the %s file: %w", d.ID, err)
		}
	}
	return nil
}

// sampleFileSide is the size of a sample photograph, in pixels.
const sampleFileSide = 240

// sampleApplicationFile is a sample document named file: a photograph for a picture's name, otherwise a one-page PDF
// that says it is a sample.
func sampleApplicationFile(learner, document, file string) ([]byte, string) {
	lower := strings.ToLower(file)
	if strings.HasSuffix(lower, ".jpg") || strings.HasSuffix(lower, ".jpeg") || strings.HasSuffix(lower, ".png") {
		img := image.NewRGBA(image.Rect(0, 0, sampleFileSide, sampleFileSide))
		for x := range sampleFileSide {
			for y := range sampleFileSide {
				img.Set(x, y, color.RGBA{R: 0xE8, G: 0xEE, B: 0xF5, A: 0xFF})
			}
		}
		var buf bytes.Buffer
		if strings.HasSuffix(lower, ".png") {
			_ = png.Encode(&buf, img)
		} else {
			_ = jpeg.Encode(&buf, img, nil)
		}
		return buf.Bytes(), http.DetectContentType(buf.Bytes())
	}
	doc := pdfdoc.New()
	doc.Text(pdfdoc.MarginX, file, true, 18)
	doc.Next(24)
	doc.Rule()
	doc.Next(16)
	for _, line := range []string{
		fmt.Sprintf("%s: %s", learner, document),
		"Sample document of Maple's design database, not issued by any school or authority.",
	} {
		doc.Text(pdfdoc.MarginX, line, false, 11)
		doc.Next(18)
	}
	return doc.Bytes(), "application/pdf"
}

// storeProspectClass gives the learner their class in Uganda's curriculum, and a school they have left if they had one.
func storeProspectClass(ctx context.Context, tx pgx.Tx, learner int64, p sampleProspect) error {
	tag, err := tx.Exec(ctx, `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, cl.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		JOIN curriculum_country c ON c.id = t.country_id
		WHERE c.name = 'Uganda' AND cl.name = $2 ORDER BY t.id LIMIT 1
		ON CONFLICT (account_id) DO UPDATE SET track_id = EXCLUDED.track_id, class_level_id = EXCLUDED.class_level_id`, learner, p.ClassLevel)
	if err != nil {
		return fmt.Errorf("their class: %w", err)
	}
	if tag.RowsAffected() != 1 {
		return fmt.Errorf("the curriculum of Uganda has no class called %s", p.ClassLevel)
	}
	if !p.Returning {
		return nil
	}
	tag, err = tx.Exec(ctx, `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		SELECT 'student', 'inactive', now() - interval '2 years', p.school_id, $1 FROM network_profiles p WHERE p.slug = 'greenhill'
		ON CONFLICT (user_id, institution_id, role) DO UPDATE SET status = EXCLUDED.status`, learner)
	if err != nil {
		return fmt.Errorf("the school they left: %w", err)
	}
	if tag.RowsAffected() != 1 {
		return errors.New("the school they left isn't in the sample")
	}
	return nil
}

// storeProfileVisits spreads the visits the school's card counts over the months they came in. The card has just
// stored its total on one day, beside the months of any run before.
func storeProfileVisits(ctx context.Context, tx pgx.Tx, school int64, visits []int64, now time.Time) error {
	var carded, sum int64
	for _, n := range visits {
		sum += n
	}
	if err := tx.QueryRow(ctx, `SELECT COALESCE(max(views), 0) FROM network_profile_views WHERE school_id = $1`, school).Scan(&carded); err != nil {
		return fmt.Errorf("the card's visits: %w", err)
	}
	if carded != sum {
		return fmt.Errorf("the months hold %d visits, but the school's card counts %d", sum, carded)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM network_profile_views WHERE school_id = $1`, school); err != nil {
		return fmt.Errorf("the card's visits: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO network_profile_views (school_id, day, views) SELECT $1, d::date, v
		FROM unnest($2::text[], $3::bigint[]) AS t (d, v)`, school, visitDays(now, len(visits)), visits); err != nil {
		return fmt.Errorf("the visits by month: %w", err)
	}
	return nil
}

func bringRecruitmentForward(ctx context.Context, tx pgx.Tx, school int64, x sampleRecruitment, now time.Time) error {
	if _, err := tx.Exec(ctx, `DELETE FROM school_recruitment_brought_forward WHERE school_id = $1`, school); err != nil {
		return fmt.Errorf("the figures brought forward: %w", err)
	}
	month, before, year := now.AddDate(0, 0, -recruitmentSpan), now.AddDate(0, 0, -2*recruitmentSpan), now.AddDate(-1, 0, 0)
	for _, r := range []struct {
		name, day string
		from, to  time.Time
		total     sampleRecruitmentCounts
	}{
		{"this month", now.Format(time.DateOnly), month, now, x.History.ThisMonth},
		{"last month", visitDays(now, visitMonths)[visitMonths-2], before, month, x.History.LastMonth},
		{"this year", now.AddDate(0, -6, 0).Format(time.DateOnly), year, before, x.History.ThisYear},
		{"the year before", now.AddDate(-1, -6, 0).Format(time.DateOnly), now.AddDate(-2, 0, 0), year, x.History.YearBefore},
	} {
		held, err := recruitment.RecordCounts(ctx, tx, school, r.from, r.to)
		if err != nil {
			return fmt.Errorf("%s: %w", r.name, err)
		}
		var joined int64
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM institutions_institutionmembership WHERE institution_id = $1 AND role = 'student'
			AND status = 'active' AND joined_at > $2 AND joined_at <= $3`, school, r.from, r.to).Scan(&joined); err != nil {
			return fmt.Errorf("%s: the learners who joined: %w", r.name, err)
		}
		left, err := r.total.without(held, joined)
		if err != nil {
			return fmt.Errorf("%s: %w", r.name, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_recruitment_brought_forward (school_id, day, engaged, applied, offered, declined, enrolled, independent, learners)
			VALUES ($1, $2::text::date, $3, $4, $5, $6, $7, $8, $9)`,
			school, r.day, left.Engaged, left.Applied, left.Offered, left.Declined, left.Enrolled, left.Independent, left.Learners); err != nil {
			return fmt.Errorf("%s: %w", r.name, err)
		}
	}
	return nil
}
