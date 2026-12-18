package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollibrary"
)

// School admin › Library (docs/school-library.md, L4): Kampala Hill School's library as the sample draws it (its
// folders, its eight recent resources with their covers, and the counts behind them brought forward), its
// departments, and Maple's public resources the school can recommend to its classes.

const (
	schoolLibraryBlobDir    = "library/design-school-library/"
	schoolLibraryPublicDir  = schoolLibraryBlobDir + "public/"
	schoolLibraryCovers     = "school-library/"
	schoolLibraryNetworkDir = schoolLibraryBlobDir + "network/"
	docxMime                = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	xlsxMime                = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

// schoolLibraryDepartments are the departments the sample's filter offers; each is a department folder in the
// teacher library, where a department share reaches its teachers.
var schoolLibraryDepartments = []string{"Sciences", "Languages", "Humanities"}

// The sample's kinds, as the school library files them and as the library's content types file Maple's own.
var (
	sampleKinds        = map[string]string{"Textbook": "textbook", "Past Paper": "past_paper", "Lesson Plan": "lesson_plan", "Scheme of Work": "scheme_of_work", "Video": "video", "Question Bank": "question_bank"}
	sampleContentTypes = map[string]string{"textbook": "textbook", "past_paper": "mock_exam", "lesson_plan": "notes", "scheme_of_work": "document", "video": "video", "question_bank": "worksheet"}
	sampleFormats      = map[string]string{"PDF": "application/pdf", "DOC": docxMime, "XLSX": xlsxMime, "MP4": "video/mp4"}
)

// The sample's subjects, by a word in the title: the filter offers Mathematics, English and Science, and a learner's
// Library files Maple's public Chemistry and Biology resources under those subjects rather than as unfiled.
var sampleSubjects = []struct{ word, subject string }{
	{"Mathematics", "Mathematics"}, {"English", "English"}, {"Chemistry", "Chemistry"}, {"Biology", "Biology"}, {"Science", "General Science"},
}

// sampleLevel is the level a sample title names: A'Level or S5–S6 is upper secondary, O'Level, LS, Lower Secondary or
// S1–S4 lower secondary, and Primary or a P1–P7 class primary.
var (
	primaryClass = regexp.MustCompile(`\bP[1-7]\b`)
	lowerClass   = regexp.MustCompile(`\bS[1-4]\b`)
	upperClass   = regexp.MustCompile(`\bS[56]\b`)
)

func sampleLevel(title string) string {
	switch {
	case strings.Contains(title, "A’Level") || upperClass.MatchString(title):
		return "upper_secondary"
	case strings.Contains(title, "O’Level") || strings.HasPrefix(title, "LS ") || strings.Contains(title, "Lower Secondary") || lowerClass.MatchString(title):
		return "lower_secondary"
	case strings.Contains(title, "Primary") || primaryClass.MatchString(title):
		return "primary"
	}
	return ""
}

// The counts the sample shows, by the measure the library brings forward.
var sampleCountLabels = map[string]string{
	"Total Resources": "total", "Textbooks": "textbook", "Past Papers": "past_paper", "Lesson Plans": "lesson_plan",
	"Schemes of Work": "scheme_of_work", "Department Resources": "department", "Multimedia": "multimedia",
	"My Uploads": "uploads", "Shared with Teachers": "shared_with_teachers",
}

type schoolFolderSeed struct {
	name, tone string
	folders    int64
}

type schoolResourceSeed struct {
	title, kind, level, contentType, mime, cover, subject, owner string
	size                                                         int64
	at                                                           time.Time
}

type schoolLibrarySeed struct {
	folders   []schoolFolderSeed
	resources []schoolResourceSeed
	public    []schoolResourceSeed
	network   []schoolResourceSeed
	requests  []schoolRequestSeed
	counts    map[string]int64
}

// schoolRequestSeed is one of the sample's access requests: the asking school's first message and when Maple
// answered it.
type schoolRequestSeed struct {
	outgoing                  bool
	resource, school, message string
	requested, sent, answered time.Time
}

type schoolLibraryExport struct {
	Library struct {
		Stats []struct {
			Value string `json:"value"`
			Label string `json:"label"`
		} `json:"stats"`
		Folders []struct {
			Name  string `json:"name"`
			Count string `json:"count"`
			Tone  string `json:"tone"`
		} `json:"folders"`
		Resources        []schoolResourceExport `json:"resources"`
		PublicResources  []schoolResourceExport `json:"publicResources"`
		NetworkResources []schoolResourceExport `json:"networkResources"`
		Requests         []schoolRequestExport  `json:"requests"`
		PhoneMenu        []struct {
			Title string `json:"title"`
			Count string `json:"count"`
		} `json:"phoneMenu"`
	} `json:"library"`
}

type schoolRequestExport struct {
	Direction string `json:"direction"`
	Resource  string `json:"resource"`
	School    string `json:"school"`
	When      string `json:"when"`
	Thread    []struct {
		From string `json:"from"`
		Text string `json:"text"`
		When string `json:"when"`
	} `json:"thread"`
}

type schoolResourceExport struct {
	Owner  string   `json:"owner"`
	Title  string   `json:"title"`
	Format string   `json:"format"`
	Size   string   `json:"size"`
	Kind   string   `json:"kind"`
	Cover  libAsset `json:"cover"`
}

func schoolLibraryFromExport(raw json.RawMessage) (schoolLibrarySeed, error) {
	var x schoolLibraryExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return schoolLibrarySeed{}, fmt.Errorf("the Library sample: %w", err)
	}
	lib := schoolLibrarySeed{counts: map[string]int64{}}
	for _, f := range x.Library.Folders {
		n, err := leadingCount(f.Count)
		if err != nil {
			return lib, err
		}
		lib.folders = append(lib.folders, schoolFolderSeed{name: f.Name, tone: f.Tone, folders: n})
	}
	// The sample lists the newest first, an hour apart, on its "Today".
	for i, r := range x.Library.Resources {
		res, err := schoolResource(r, settingsSampleDay.Add(time.Duration(17-i)*time.Hour))
		if err != nil {
			return lib, err
		}
		lib.resources = append(lib.resources, res)
	}
	for i, r := range x.Library.PublicResources {
		res, err := schoolResource(r, settingsSampleDay.Add(-time.Duration(i+1)*24*time.Hour))
		if err != nil {
			return lib, err
		}
		lib.public = append(lib.public, res)
	}
	for i, r := range x.Library.NetworkResources {
		res, err := schoolResource(r, settingsSampleDay.Add(-time.Duration(i+1)*48*time.Hour))
		if err != nil {
			return lib, err
		}
		res.owner = r.Owner
		lib.network = append(lib.network, res)
	}
	for _, q := range x.Library.Requests {
		req, err := schoolRequest(q)
		if err != nil {
			return lib, err
		}
		lib.requests = append(lib.requests, req)
	}
	counts := map[string]string{}
	for _, s := range x.Library.Stats {
		counts[s.Label] = s.Value
	}
	for _, m := range x.Library.PhoneMenu {
		counts[m.Title] = m.Count
	}
	for label, measure := range sampleCountLabels {
		v, ok := counts[label]
		if !ok {
			continue
		}
		n, err := leadingCount(v)
		if err != nil {
			return lib, err
		}
		lib.counts[measure] = n
	}
	return lib, nil
}

// schoolRequest reads a sample request: its day, the asking school's first message and Maple's first answer (a minute
// after, when the sample has none).
func schoolRequest(q schoolRequestExport) (schoolRequestSeed, error) {
	day, err := time.ParseInLocation("Jan 2, 2006", q.When, eat)
	if err != nil || len(q.Thread) == 0 {
		return schoolRequestSeed{}, fmt.Errorf("the library sample's request for %q: %q, %d messages", q.Resource, q.When, len(q.Thread))
	}
	moment := func(s string) (time.Time, error) {
		t, err := time.ParseInLocation("Jan 2, 3:04 PM", s, eat)
		return t.AddDate(day.Year(), 0, 0), err
	}
	req := schoolRequestSeed{outgoing: q.Direction == "outgoing", resource: q.Resource, school: q.School, message: q.Thread[0].Text, requested: day}
	if req.sent, err = moment(q.Thread[0].When); err != nil {
		return req, fmt.Errorf("the library sample's request for %q: %w", q.Resource, err)
	}
	req.answered = req.sent.Add(time.Minute)
	for _, m := range q.Thread[1:] {
		if m.From == "Maple Admin" {
			if req.answered, err = moment(m.When); err != nil {
				return req, fmt.Errorf("the library sample's request for %q: %w", q.Resource, err)
			}
			break
		}
	}
	return req, nil
}

func schoolResource(r schoolResourceExport, at time.Time) (schoolResourceSeed, error) {
	kind, ok := sampleKinds[r.Kind]
	if !ok {
		return schoolResourceSeed{}, fmt.Errorf("the library sample's %q is a %q, which Maple doesn't file", r.Title, r.Kind)
	}
	mime, ok := sampleFormats[r.Format]
	if !ok {
		return schoolResourceSeed{}, fmt.Errorf("the library sample's %q is a %s file, which Maple doesn't keep", r.Title, r.Format)
	}
	// A size the sample writes as a count ("12 videos") is a small placeholder.
	size := int64(64 << 10)
	if n, err := sampleBytes(r.Size); err == nil {
		size = n * (1 << 20) / 1e6
	}
	res := schoolResourceSeed{title: r.Title, kind: kind, level: sampleLevel(r.Title), contentType: sampleContentTypes[kind], mime: mime, cover: r.Cover.Path, size: size, at: at}
	for _, s := range sampleSubjects {
		if strings.Contains(r.Title, s.word) {
			res.subject = s.subject
			break
		}
	}
	return res, nil
}

// broughtForward is what the sample counts beyond the records the seed stores.
func (lib schoolLibrarySeed) broughtForward() map[string]int64 {
	held := map[string]int64{"total": int64(len(lib.resources)), "uploads": int64(len(lib.resources))}
	for _, r := range lib.resources {
		held[r.kind]++
		if r.kind == "video" {
			held["multimedia"]++
		}
	}
	out := map[string]int64{}
	for measure, n := range lib.counts {
		if left := n - held[measure]; left > 0 {
			out[measure] = left
		}
	}
	return out
}

// seedSchoolLibrary stores the sample at Kampala Hill School, uploaded by its school admin, with Maple's public
// resources published by Maple's admin. It starts again from the sample each time.
func (s *seeder) seedSchoolLibrary(pages pagesExport, appRoot, adminEmail, mapleEmail string) (int, error) {
	lib, err := schoolLibraryFromExport(pages.Pages["schoolAdmin"])
	if err != nil {
		return 0, err
	}
	if len(lib.resources) == 0 {
		return 0, fmt.Errorf("the Library sample has no resources")
	}
	blobs := mediaBlobs()
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		school, _, err := rosterSchoolID(s.ctx, tx)
		if err != nil {
			return err
		}
		var admin, maple int64
		if err := tx.QueryRow(s.ctx, `SELECT (SELECT id FROM accounts_user WHERE email = $1), (SELECT id FROM accounts_user WHERE email = $2)`,
			adminEmail, mapleEmail).Scan(&admin, &maple); err != nil {
			return fmt.Errorf("the library's uploaders: %w", err)
		}
		assets := map[string]string{}
		for _, r := range append(append([]schoolResourceSeed{}, lib.resources...), lib.public...) {
			assets[schoolLibraryCovers+path.Base(r.cover)] = r.cover
		}
		if err := storeSiteAssets(s.ctx, tx, appRoot, assets); err != nil {
			return err
		}
		return storeSchoolLibrary(s.ctx, tx, blobs, school, admin, maple, lib)
	})
	if err != nil {
		return 0, err
	}
	return len(lib.resources), nil
}

// sampleLibraryItems are the library items the sample stored: those whose files are under its blob folder.
const sampleLibraryItems = `SELECT item_id FROM library_files WHERE storage_key LIKE '` + schoolLibraryBlobDir + `%'`

func storeSchoolLibrary(ctx context.Context, tx pgx.Tx, blobs media.Blobs, school, admin, maple int64, lib schoolLibrarySeed) error {
	for _, q := range []struct {
		query string
		arg   any
	}{
		{`DELETE FROM resources_contentvisibilityrule WHERE content_item_id IN (` + sampleLibraryItems + `)`, nil},
		{`DELETE FROM resources_contentassignment WHERE content_item_id IN (` + sampleLibraryItems + `)`, nil},
		{`DELETE FROM resources_contentitem WHERE id IN (` + sampleLibraryItems + `)`, nil},
		{`DELETE FROM school_library_folders WHERE institution_id = $1`, school},
		{`DELETE FROM school_library_brought_forward WHERE institution_id = $1`, school},
	} {
		args := []any{}
		if q.arg != nil {
			args = append(args, q.arg)
		}
		if _, err := tx.Exec(ctx, q.query, args...); err != nil {
			return fmt.Errorf("clear the school library: %w", err)
		}
	}
	for i, f := range lib.folders {
		if _, err := tx.Exec(ctx, `INSERT INTO school_library_folders (institution_id, name, tone, position, folders_brought_forward, created_by, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`, school, f.name, f.tone, i+1, f.folders, admin, settingsSampleDay); err != nil {
			return fmt.Errorf("folder %s: %w", f.name, err)
		}
	}
	for _, d := range schoolLibraryDepartments {
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_folders (owner_id, section, institution_id, name, color, badge)
			SELECT $1, 'department', $2, $3, 'blue', 'notes'
			WHERE NOT EXISTS (SELECT 1 FROM teacher_library_folders WHERE section = 'department' AND institution_id = $2 AND parent_id IS NULL AND name = $3)`,
			admin, school, d); err != nil {
			return fmt.Errorf("department %s: %w", d, err)
		}
	}
	own := map[string]string{}
	for _, r := range lib.resources {
		id, err := storeSampleResource(ctx, tx, blobs, r, admin, "institution", "private", schoolLibraryBlobDir, &school)
		if err != nil {
			return err
		}
		own[r.title] = id
		if _, err := tx.Exec(ctx, `INSERT INTO school_library_items (item_id, institution_id, kind, level, added_by, added_at)
			VALUES ($1::uuid, $2, $3, $4, $5, $6)`, id, school, r.kind, r.level, admin, r.at); err != nil {
			return fmt.Errorf("resource %s: %w", r.title, err)
		}
	}
	for _, r := range lib.public {
		if _, err := storeSampleResource(ctx, tx, blobs, r, maple, "platform", "global", schoolLibraryPublicDir, nil); err != nil {
			return err
		}
	}
	if err := storeLibraryNetwork(ctx, tx, blobs, school, admin, maple, lib, own); err != nil {
		return err
	}
	for measure, n := range lib.broughtForward() {
		user := int64(0)
		if measure == "uploads" {
			user = admin
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_library_brought_forward (institution_id, measure, user_id, amount) VALUES ($1, $2, $3, $4)`,
			school, measure, user, n); err != nil {
			return fmt.Errorf("brought forward %s: %w", measure, err)
		}
	}
	return nil
}

// storeSampleResource stores a sample file (a placeholder of its kind, at the sample's size) and its library item.
func storeSampleResource(ctx context.Context, tx pgx.Tx, blobs media.Blobs, r schoolResourceSeed, by int64, ownerType, scope, dir string, school *int64) (string, error) {
	data, err := placeholderFile(r.title, r.mime)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(append([]byte(r.title), data...))
	key := dir + hex.EncodeToString(sum[:16])
	if err := blobs.Put(ctx, key, data); err != nil {
		return "", fmt.Errorf("store %s: %w", r.title, err)
	}
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		  visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		  vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, uploaded_by_id,
		  thumbnail, owner_institution_id, subject_id)
		VALUES (gen_random_uuid(), $1, '', $2, $3, '', $4, 'published', 'approved', '', '', $5, '', 'none', 'en', 1, false,
		  $6, $6, $6, $7, $8, $9, (SELECT id FROM curriculum_subject WHERE name = NULLIF($10, '') ORDER BY id LIMIT 1))
		RETURNING id::text`, r.title, r.contentType, ownerType, scope, r.mime, r.at, by, schoolLibraryCovers+path.Base(r.cover), school, r.subject).Scan(&id); err != nil {
		return "", fmt.Errorf("resource %s: %w", r.title, err)
	}
	name := strings.NewReplacer("’", "", "/", "-").Replace(r.title)
	if _, err := tx.Exec(ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, created_at, file_name)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`, id, r.mime, r.size, hex.EncodeToString(sum[:]), key, by, r.at, name); err != nil {
		return "", fmt.Errorf("resource %s: %w", r.title, err)
	}
	return id, nil
}

// storeLibraryNetwork stores the other schools' resources (with the schools, when Maple doesn't have them) and the
// sample's requests, taken as Request Access takes them: the asking school's first message and Maple's approval, at
// the sample's times. Every library is open to schools at its level, so each request is approved.
func storeLibraryNetwork(ctx context.Context, tx pgx.Tx, blobs media.Blobs, school, admin, maple int64, lib schoolLibrarySeed, own map[string]string) error {
	type held struct {
		id    string
		owner int64
	}
	network := map[string]held{}
	for _, r := range lib.network {
		owner, err := librarySchool(ctx, tx, r.owner, r.level)
		if err != nil {
			return err
		}
		id, err := storeSampleResource(ctx, tx, blobs, r, maple, "institution", "private", schoolLibraryNetworkDir, &owner)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_library_items (item_id, institution_id, kind, level, added_by, added_at)
			VALUES ($1::uuid, $2, $3, $4, $5, $6)`, id, owner, r.kind, r.level, maple, r.at); err != nil {
			return fmt.Errorf("resource %s: %w", r.title, err)
		}
		network[r.title] = held{id, owner}
	}
	for _, q := range lib.requests {
		requester, by, item, owner := school, admin, network[q.resource].id, network[q.resource].owner
		if !q.outgoing {
			other, err := librarySchool(ctx, tx, q.school, "")
			if err != nil {
				return err
			}
			requester, by, item, owner = other, 0, own[q.resource], school
		}
		if item == "" {
			return fmt.Errorf("the library sample asks for %q, which isn't in its library", q.resource)
		}
		req, _, err := schoollibrary.TakeResource(ctx, tx, requester, by, item, owner, q.message)
		if err != nil {
			return fmt.Errorf("the request for %s: %w", q.resource, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE school_library_requests SET requested_at = $2 WHERE id = $1`, req, q.requested); err != nil {
			return fmt.Errorf("the request for %s: %w", q.resource, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE school_library_request_messages
			SET sent_at = CASE WHEN institution_id IS NULL THEN $3::timestamptz ELSE $2::timestamptz END WHERE request_id = $1`,
			req, q.sent, q.answered); err != nil {
			return fmt.Errorf("the request for %s: %w", q.resource, err)
		}
	}
	return nil
}

// librarySchool is the sample school named, stored when Maple doesn't have it, at the school level its resource is for.
func librarySchool(ctx context.Context, tx pgx.Tx, name, level string) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, name).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		schoolLevel := map[string]string{"primary": "primary", "lower_secondary": "secondary", "upper_secondary": "secondary"}[level]
		err = tx.QueryRow(ctx, `INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
			  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
			VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', coalesce(NULLIF($2, ''), 'mixed'), false, now())
			RETURNING id`, name, schoolLevel).Scan(&id)
	}
	if err != nil {
		return 0, fmt.Errorf("the school %s: %w", name, err)
	}
	return id, nil
}
