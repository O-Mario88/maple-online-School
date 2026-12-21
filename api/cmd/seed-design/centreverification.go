package main

// What schools have sent and Maple hasn't decided yet, as Maple Command's Centre verification draws it (mock
// commandCenter.centreVerification, Edwin's mockup 19): examination centres, a year's results and public profiles.
// Run again, it puts back whatever was approved or returned while trying the page.

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"reflect"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/prospectus"
)

const (
	registrationCertificate = "certificate"
	roomCandidates          = 40
	sampleCentreCharge      = 60_000
)

type sampleSent struct {
	School struct {
		Name      string   `json:"name"`
		Slug      string   `json:"slug"`
		Ownership string   `json:"ownership"`
		Levels    []string `json:"levels"`
		Town      string   `json:"town"`
		District  string   `json:"district"`
		Country   string   `json:"country"`
		Phone     string   `json:"phone"`
		Email     string   `json:"email"`
	} `json:"school"`
	Sent struct {
		By string    `json:"by"`
		At time.Time `json:"at"`
	} `json:"sent"`
}

type sampleSentCentre struct {
	sampleSent
	Number   string `json:"centre_number"`
	Verified bool   `json:"verified"`
	External bool   `json:"external"`
	Exam     string `json:"exam"`
	Year     int    `json:"year"`
	Venues   []struct {
		Code    string `json:"code"`
		Name    string `json:"name"`
		Kind    string `json:"kind"`
		Hall    string `json:"hall"`
		Address string `json:"address"`
		Places  int    `json:"places"`
	} `json:"venues"`
	InspectionAt time.Time `json:"inspection_at"`
	Certificate  *struct {
		Ref   string `json:"ref"`
		From  string `json:"valid_from"`
		Until string `json:"valid_until"`
	} `json:"certificate"`
	Checked *struct {
		At time.Time `json:"at"`
	} `json:"checked"`
	Documents []sampleCentreDocument `json:"documents"`
}

type sampleCentreDocument struct {
	Key      string        `json:"key"`
	Label    string        `json:"label"`
	FileName string        `json:"file_name"`
	Status   string        `json:"status"`
	Picture  samplePicture `json:"picture"`
}

type sampleSentResults struct {
	sampleSent
	Exam          string   `json:"exam"`
	Year          int      `json:"year"`
	PassRate      int      `json:"pass_rate"`
	Candidates    int      `json:"candidates"`
	Distinctions  int      `json:"distinctions"`
	Credits       int      `json:"credits"`
	Passes        int      `json:"passes"`
	MeanGrade     string   `json:"mean_grade"`
	TransitionPct *float64 `json:"transition_pct"`
	Source        string   `json:"source"`
	Evidence      struct {
		Name string `json:"file_name"`
	} `json:"evidence"`
}

// sampleContent is a prospectus with the pictures bundled with the app in place of their links.
type sampleContent struct {
	prospectus.Content
	CoverURL   samplePicture        `json:"cover_url"`
	Projects   []sampleSentProject  `json:"projects"`
	Facilities []sampleSentFacility `json:"facilities"`
}

type sampleSentProject struct {
	prospectus.Project
	PhotoURL samplePicture `json:"photo_url"`
}

type sampleSentFacility struct {
	prospectus.Facility
	PhotoURL samplePicture `json:"photo_url"`
}

type sampleSentProfile struct {
	sampleSent
	Content sampleContent `json:"content"`
	Shown   sampleContent `json:"shown"`
}

type sampleVerification struct {
	Counts struct {
		Centres  int `json:"centres"`
		Results  int `json:"results"`
		Profiles int `json:"profiles"`
	} `json:"counts"`
	Centres  []sampleSentCentre  `json:"centres"`
	Results  []sampleSentResults `json:"results"`
	Profiles []sampleSentProfile `json:"profiles"`
}

// verificationFromExport reads the sample and refuses one that disagrees with itself.
func verificationFromExport(raw json.RawMessage) (sampleVerification, error) {
	var x sampleVerification
	if err := json.Unmarshal(raw, &x); err != nil {
		return x, fmt.Errorf("the centre verification sample: %w", err)
	}
	if len(x.Centres) == 0 || x.Counts.Centres != len(x.Centres) || x.Counts.Results != len(x.Results) || x.Counts.Profiles != len(x.Profiles) {
		return x, fmt.Errorf("the sample counts %+v, but lists %d centres, %d results and %d profiles", x.Counts, len(x.Centres), len(x.Results), len(x.Profiles))
	}
	codes := map[string]bool{}
	for _, c := range x.Centres {
		if err := c.agrees(codes); err != nil {
			return x, fmt.Errorf("%s: %w", c.School.Name, err)
		}
	}
	for _, r := range x.Results {
		passed := float64(r.Distinctions + r.Credits + r.Passes)
		if rate := int(math.Round(100 * passed / float64(max(r.Candidates, 1)))); rate != r.PassRate || r.Sent.By == "" {
			return x, fmt.Errorf("%s: its %d grades give %d%%, not %d%%, sent by %q", r.School.Name, r.Year, rate, r.PassRate, r.Sent.By)
		}
	}
	for _, p := range x.Profiles {
		if p.Sent.By == "" || reflect.DeepEqual(p.Content, p.Shown) {
			return x, fmt.Errorf("%s: its profile changes nothing, or nobody sent it", p.School.Name)
		}
	}
	return x, nil
}

func (c sampleSentCentre) agrees(codes map[string]bool) error {
	if c.Sent.By == "" {
		return errors.New("the sample doesn't say who sent it")
	}
	for _, v := range c.Venues {
		if codes[v.Code] {
			return fmt.Errorf("the venue number %s is in the sample twice", v.Code)
		}
		codes[v.Code] = true
	}
	if (c.Checked == nil) != (c.Certificate == nil) {
		return errors.New("a centre is checked by reading its certificate, and only then")
	}
	for _, d := range c.Documents {
		if (d.Status == "accepted") != (c.Checked != nil) {
			return fmt.Errorf("its %s is %s, which isn't what a checked centre's documents are", d.Key, d.Status)
		}
	}
	return nil
}

func seedCentreVerification(s *seeder, pages pagesExport, appRoot string) error {
	var command struct {
		Verification json.RawMessage `json:"centreVerification"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &command); err != nil {
		return fmt.Errorf("the centre verification sample: %w", err)
	}
	x, err := verificationFromExport(command.Verification)
	if err != nil {
		return err
	}
	officers := map[string]int64{}
	for _, sent := range x.senders() {
		if officers[sent.Sent.By], err = s.person(sent.Sent.By, "institution", ""); err != nil {
			return err
		}
		// A school Maple hasn't listed yet may not be among the sample's others.
		if _, err = s.namedSchool(sent.School.Name); err != nil {
			return err
		}
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		v := verificationSeed{s: s, tx: tx, appRoot: appRoot, officers: officers}
		if err := tx.QueryRow(s.ctx, `SELECT id FROM accounts_user WHERE email = $1`, s.accountEmails["admin"]).Scan(&v.maple); err != nil {
			return fmt.Errorf("maple's administrator: %w", err)
		}
		if err := v.askForCertificate(x.Centres[0]); err != nil {
			return err
		}
		for _, c := range x.Centres {
			if err := v.centre(c); err != nil {
				return fmt.Errorf("the centre of %s: %w", c.School.Name, err)
			}
		}
		for _, r := range x.Results {
			if err := v.results(r); err != nil {
				return fmt.Errorf("the %d results of %s: %w", r.Year, r.School.Name, err)
			}
		}
		for _, p := range x.Profiles {
			if err := v.profile(p); err != nil {
				return fmt.Errorf("the profile of %s: %w", p.School.Name, err)
			}
		}
		return nil
	})
}

func (x sampleVerification) senders() []sampleSent {
	var out []sampleSent
	for _, c := range x.Centres {
		out = append(out, c.sampleSent)
	}
	for _, r := range x.Results {
		out = append(out, r.sampleSent)
	}
	for _, p := range x.Profiles {
		out = append(out, p.sampleSent)
	}
	return out
}

// verificationSeed stores the sample in one transaction.
type verificationSeed struct {
	s        *seeder
	tx       pgx.Tx
	appRoot  string
	officers map[string]int64
	maple    int64
}

func (v verificationSeed) exec(what, sql string, args ...any) error {
	if _, err := v.tx.Exec(v.s.ctx, sql, args...); err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	return nil
}

// askForCertificate has the sitting ask centres for their registration certificate first. The centres already verified
// have theirs recorded, so none is asked for it again.
func (v verificationSeed) askForCertificate(c sampleSentCentre) error {
	i := slices.IndexFunc(c.Documents, func(d sampleCentreDocument) bool { return d.Key == registrationCertificate })
	if i < 0 {
		return errors.New("the sample's first centre has no registration certificate")
	}
	if err := v.exec("what the sitting asks centres for", `UPDATE national_exam_requirements r SET centre_documents =
			jsonb_build_array(jsonb_build_object('key', $3::text, 'label', $4::text, 'required', true))
			|| COALESCE((SELECT jsonb_agg(d.value ORDER BY d.ordinality) FROM jsonb_array_elements(r.centre_documents) WITH ORDINALITY d WHERE d.value->>'key' <> $3), '[]')
		WHERE exam_code = $1 AND exam_year = $2 AND candidate_category = 'private' AND active`, c.Exam, c.Year, registrationCertificate, c.Documents[i].Label); err != nil {
		return err
	}
	return v.exec("the verified centres' certificates", `UPDATE network_exam_centres SET board_ref = 'UNEB-2025-' || centre_number, valid_from = '2025-02-01', valid_until = '2028-01-31'
		WHERE verified_at IS NOT NULL AND centre_number IS NOT NULL AND 'UNEB' = ANY(boards)`)
}

// school finds the school, gives one Maple hasn't listed a profile only Maple sees, and makes the sender its registrar.
func (v verificationSeed) school(x sampleSent) (school, officer int64, err error) {
	officer, w := v.officers[x.Sent.By], x.School
	err = v.tx.QueryRow(v.s.ctx, `SELECT school_id FROM network_profiles WHERE slug = $1`, w.Slug).Scan(&school)
	if errors.Is(err, pgx.ErrNoRows) {
		err = v.tx.QueryRow(v.s.ctx, `INSERT INTO network_profiles (school_id, slug, town, district, country, levels, stay, mode, blurb)
			SELECT id, $2, $3, $4, $5, $6, 'Day & Boarding', 'Physical', '' FROM institutions_institution WHERE name = $1 RETURNING school_id`,
			w.Name, w.Slug, w.Town, w.District, w.Country, w.Levels).Scan(&school)
	}
	if err != nil {
		return 0, 0, fmt.Errorf("the school: %w", err)
	}
	if err := v.exec("its contacts", `UPDATE network_profiles SET ownership = $2, contact_phone = $3, contact_email = $4 WHERE school_id = $1`,
		school, w.Ownership, w.Phone, w.Email); err != nil {
		return 0, 0, err
	}
	return school, officer, v.exec("its registrar", `INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
		VALUES ('registrar', 'active', $3, $1, $2) ON CONFLICT (user_id, institution_id, role) DO UPDATE SET status = EXCLUDED.status`, school, officer, x.Sent.At)
}

func (v verificationSeed) centre(c sampleSentCentre) error {
	school, officer, err := v.school(c.sampleSent)
	if err != nil {
		return err
	}
	if err := v.exec("the centre", `INSERT INTO network_exam_centres AS n (school_id, boards, exams, external) VALUES ($1, '{UNEB}', '{UCE,UACE}', $2)
		ON CONFLICT (school_id) DO UPDATE SET external = EXCLUDED.external, centre_number = NULL, board_ref = '', valid_from = NULL, valid_until = NULL,
		  verified_at = CASE WHEN $3 THEN n.verified_at END, verified_by = CASE WHEN $3 THEN n.verified_by END`, school, c.External, c.Verified); err != nil {
		return err
	}
	if err := v.venues(c, school, officer); err != nil {
		return err
	}
	if err := v.documents(c, school, officer); err != nil {
		return err
	}
	if err := v.exec("the inspection", `INSERT INTO exam_centre_visits (school_id, exam_code, exam_year, kind, starts_at, proposed_by) VALUES ($1, $2, $3, 'inspection', $4, $5)
		ON CONFLICT (school_id, exam_code, exam_year, kind, sitting_centre_id) DO UPDATE SET starts_at = EXCLUDED.starts_at`, school, c.Exam, c.Year, c.InspectionAt, officer); err != nil {
		return err
	}
	if err := v.exec("earlier submissions", `DELETE FROM exam_centre_submissions WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3`, school, c.Exam, c.Year); err != nil {
		return err
	}
	var ref string
	var from, until, checked, by any
	if c.Checked != nil {
		ref, from, until, checked, by = c.Certificate.Ref, c.Certificate.From, c.Certificate.Until, c.Checked.At, v.maple
	}
	return v.exec("the submission", `INSERT INTO exam_centre_submissions (school_id, exam_code, exam_year, submitted_by, submitted_at, board_ref, valid_from, valid_until, checked_at, checked_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, school, c.Exam, c.Year, officer, c.Sent.At, ref, from, until, checked, by)
}

func (v verificationSeed) venues(c sampleSentCentre, school, officer int64) error {
	places := 0
	for _, x := range c.Venues {
		places += x.Places
	}
	if err := v.exec("its places", `INSERT INTO exam_centre_offers (school_id, exam_code, exam_year, capacity, centre_charge_ugx, updated_by, rooms, room_capacity)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (school_id, exam_code, exam_year) DO UPDATE SET capacity = EXCLUDED.capacity,
		  centre_charge_ugx = EXCLUDED.centre_charge_ugx, rooms = EXCLUDED.rooms, room_capacity = EXCLUDED.room_capacity`,
		school, c.Exam, c.Year, places, sampleCentreCharge, officer, places/roomCandidates, roomCandidates); err != nil {
		return err
	}
	for _, x := range c.Venues {
		if err := v.exec("the venue "+x.Code, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, address, capacity, created_by, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, kind = EXCLUDED.kind, hall = EXCLUDED.hall, address = EXCLUDED.address, capacity = EXCLUDED.capacity,
			  created_at = EXCLUDED.created_at, verified_at = NULL, verified_by = NULL`, school, x.Code, x.Name, x.Kind, x.Hall, x.Address, x.Places, officer, c.Sent.At); err != nil {
			return err
		}
		if err := v.exec("the places at "+x.Code, `INSERT INTO exam_offer_venues (school_id, exam_code, exam_year, sitting_centre_id, places)
			SELECT $1, $2, $3, id, $5 FROM exam_sitting_centres WHERE code = $4 AND school_id = $1
			ON CONFLICT (school_id, exam_code, exam_year, sitting_centre_id) DO UPDATE SET places = EXCLUDED.places`, school, c.Exam, c.Year, x.Code, x.Places); err != nil {
			return err
		}
	}
	return nil
}

// documents keeps each file under its own name: the picture bundled with the app, or a one-page PDF.
func (v verificationSeed) documents(c sampleSentCentre, school, officer int64) error {
	if err := v.exec("its earlier files", `UPDATE exam_centre_documents SET status = 'replaced' WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3`, school, c.Exam, c.Year); err != nil {
		return err
	}
	blobs := mediaBlobs()
	for _, d := range c.Documents {
		data, kind := samplePagePDF(d.Label, fmt.Sprintf("%s (%s)", c.School.Name, c.Number), fmt.Sprintf("%s %d", c.Exam, c.Year)), "application/pdf"
		if d.Picture.Path != "" {
			var err error
			if data, err = readAsset(v.appRoot, d.Picture.Path); err != nil {
				return err
			}
			kind = assetContentType(d.Picture.Path)
		}
		blob := fmt.Sprintf("exam-centres/%d/design-%s-%d-%s", school, c.Exam, c.Year, d.Key)
		if err := blobs.Put(v.s.ctx, blob, data); err != nil {
			return fmt.Errorf("its %s: %w", d.Key, err)
		}
		var by any
		if c.Checked != nil {
			by = v.maple
		}
		if err := v.exec("its "+d.Key, `INSERT INTO exam_centre_documents (school_id, exam_code, exam_year, doc_key, file_name, mime_type, size_bytes, blob_key, status, reviewed_by, uploaded_by, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (blob_key) DO UPDATE SET file_name = EXCLUDED.file_name, mime_type = EXCLUDED.mime_type, size_bytes = EXCLUDED.size_bytes, status = EXCLUDED.status,
			  review_note = '', reviewed_by = EXCLUDED.reviewed_by, created_at = EXCLUDED.created_at`,
			school, c.Exam, c.Year, d.Key, d.FileName, kind, len(data), blob, d.Status, by, officer, c.Sent.At); err != nil {
			return err
		}
	}
	return nil
}

func (v verificationSeed) results(r sampleSentResults) error {
	school, officer, err := v.school(r.sampleSent)
	if err != nil {
		return err
	}
	y := sampleYearResult{Year: r.Year, Rate: r.PassRate, Grades: &sampleGrades{Candidates: r.Candidates, Distinctions: r.Distinctions, Credits: r.Credits, Passes: r.Passes}}
	proof, err := storeBytes(v.s.ctx, v.tx, mediaBlobs(), officer, resultsPDF(r.School.Name, r.Exam, y), "application/pdf")
	if err != nil {
		return fmt.Errorf("the evidence: %w", err)
	}
	if err := v.exec("what was sent before", `DELETE FROM network_result_submissions WHERE school_id = $1 AND exam = $2 AND year = $3`, school, r.Exam, r.Year); err != nil {
		return err
	}
	return v.exec("the results", `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, submitted_by, submitted_at,
			candidates, distinctions, credits, passes, mean_grade, transition_pct, evidence_name)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`, school, r.Exam, r.Year, r.PassRate, r.Source, proof, officer, r.Sent.At,
		r.Candidates, r.Distinctions, r.Credits, r.Passes, r.MeanGrade, r.TransitionPct, r.Evidence.Name)
}

func (v verificationSeed) profile(p sampleSentProfile) error {
	school, officer, err := v.school(p.sampleSent)
	if err != nil {
		return err
	}
	if err := v.putBack(p, school); err != nil {
		return err
	}
	media := map[string]string{}
	for _, asset := range p.pictures() {
		if media[asset], err = storeUpload(v.s.ctx, v.tx, mediaBlobs(), v.appRoot, officer, asset, ""); err != nil {
			return fmt.Errorf("the picture %s: %w", asset, err)
		}
	}
	shown, err := prospectus.Shown(v.s.ctx, v.tx, school)
	if err != nil {
		return err
	}
	body, err := json.Marshal(p.over(shown, media))
	if err != nil {
		return err
	}
	// The school's own draft is what it sent.
	if err := v.exec("the draft", `INSERT INTO network_prospectus_drafts (school_id, content, saved_by, saved_at) VALUES ($1, $2, $3, $4)
		ON CONFLICT (school_id) DO UPDATE SET content = EXCLUDED.content, saved_by = EXCLUDED.saved_by, saved_at = EXCLUDED.saved_at`, school, body, officer, p.Sent.At); err != nil {
		return err
	}
	return v.exec("the prospectus", `INSERT INTO network_prospectus_submissions (school_id, content, submitted_by, submitted_at) VALUES ($1, $2, $3, $4)`, school, body, officer, p.Sent.At)
}

// putBack takes the sample's changes off the profile again, had they been approved while trying the page.
func (v verificationSeed) putBack(p sampleSentProfile, school int64) error {
	was, now := p.Shown.Content, p.Content.Content
	projects, facilities := p.Content.newTitles(p.Shown)
	for _, x := range []struct {
		what, sql string
		changed   bool
		value     any
	}{
		{"what was sent before", `DELETE FROM network_prospectus_submissions WHERE school_id = $1 AND $2`, true, true},
		{"its tagline", `UPDATE network_profiles SET tagline = $2 WHERE school_id = $1`, was.Tagline != now.Tagline, was.Tagline},
		{"its words", `UPDATE network_profiles SET blurb = $2 WHERE school_id = $1`, was.About != now.About, was.About},
		{"its staff", `UPDATE network_profiles SET teachers = $2 WHERE school_id = $1`, was.Staff != now.Staff, was.Staff},
		{"its sports", `UPDATE network_profiles SET sports = $2 WHERE school_id = $1`, !slices.Equal(was.Sports, now.Sports), nonNilCodes(was.Sports)},
		{"its clubs", `UPDATE network_profiles SET clubs = $2 WHERE school_id = $1`, !slices.Equal(was.Clubs, now.Clubs), nonNilCodes(was.Clubs)},
		{"its cover", `UPDATE network_profiles SET cover = NULLIF($2, '') WHERE school_id = $1`, was.Cover != now.Cover, was.Cover},
		{"its projects", `DELETE FROM network_projects WHERE school_id = $1 AND title = ANY($2)`, len(projects) > 0, projects},
		{"its facilities", `DELETE FROM network_campus_spaces WHERE school_id = $1 AND title = ANY($2)`, len(facilities) > 0, facilities},
	} {
		if !x.changed {
			continue
		}
		if err := v.exec(x.what, x.sql, school, x.value); err != nil {
			return err
		}
	}
	return nil
}

// newTitles are the projects and facilities the sample adds.
func (c sampleContent) newTitles(was sampleContent) (projects, facilities []string) {
	for _, x := range c.Projects {
		if !slices.ContainsFunc(was.Projects, func(y sampleSentProject) bool { return y.Title == x.Title }) {
			projects = append(projects, x.Title)
		}
	}
	for _, x := range c.Facilities {
		if !slices.ContainsFunc(was.Facilities, func(y sampleSentFacility) bool { return y.Title == x.Title }) {
			facilities = append(facilities, x.Title)
		}
	}
	return projects, facilities
}

// pictures are the app's own pictures the school sends.
func (p sampleSentProfile) pictures() []string {
	list := []string{p.Content.CoverURL.Path}
	for _, x := range p.Content.Projects {
		list = append(list, x.PhotoURL.Path)
	}
	for _, x := range p.Content.Facilities {
		list = append(list, x.PhotoURL.Path)
	}
	return slices.DeleteFunc(list, func(s string) bool { return s == "" })
}

// over is the profile with the sample's changes on it; media has the uploads of the pictures it adds.
func (p sampleSentProfile) over(c prospectus.Content, media map[string]string) prospectus.Content {
	was, now := p.Shown, p.Content
	if was.Tagline != now.Tagline {
		c.Tagline = now.Tagline
	}
	if was.About != now.About {
		c.About = now.About
	}
	if was.Staff != now.Staff {
		c.Staff = now.Staff
	}
	if !slices.Equal(was.Sports, now.Sports) {
		c.Sports = now.Sports
	}
	if !slices.Equal(was.Clubs, now.Clubs) {
		c.Clubs = now.Clubs
	}
	photo := func(x samplePicture) string { return "media:" + media[x.Path] }
	if was.Cover != now.Cover {
		c.Cover = photo(now.CoverURL)
	}
	if len(now.Projects) > 0 {
		c.Projects = nil
		for _, x := range now.Projects {
			x.Photo = photo(x.PhotoURL)
			c.Projects = append(c.Projects, x.Project)
		}
	}
	if len(now.Facilities) > 0 {
		c.Facilities = nil
		for _, x := range now.Facilities {
			x.Photo = photo(x.PhotoURL)
			c.Facilities = append(c.Facilities, x.Facility)
		}
	}
	return c
}
