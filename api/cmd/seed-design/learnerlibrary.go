package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The learner's Digital Library (libraryHub, /learn/library): the sample's books join Maple's own library, each with
// its cover, class, subject, topic, uploader, Maple's approval and the views, likes, comments and rating it shows;
// "Popular This Month" ranks by this month's views and "New Arrivals" by when a book was published, so those carry the
// sample's order. The design learner gets the sample's reading in progress and finished, their teacher's picks, and
// as many saved books, bookmarks and notes as My Library counts; each subject keeps the resources the sample counts
// beyond the books Maple holds.

const (
	libraryCoverDir = "library/"
	// libraryNewest is how long ago the newest arrival was published; each later one a day before.
	libraryNewest = 3 * time.Hour
	// libraryReadingAfter: the sample's books in progress were opened an hour apart, the first (the learner home's
	// book) most recently, all after the reader's book (bookreader.go).
	libraryReadingAfter = 27 * time.Hour
	// libraryMonthTop is this month's views of the most popular book; each next one has fewer.
	libraryMonthTop  = 1200
	libraryMonthStep = 150
	libraryNoteText  = "Revision point from page %d."
)

// libraryToday is the sample's today, which its finished books' dates count back from.
var libraryToday = time.Date(2026, time.October, 21, 0, 0, 0, 0, kampala)

var libraryKindOf = map[string]string{
	"E-books": "textbook", "Videos": "video", "Articles": "notes", "Practice Papers": "mock_exam",
	"Teacher Guides": "slides", "Audiobooks": "other", "Flashcards": "revision",
}

var libraryLanguageCode = map[string]string{"English": "en", "Luganda": "lg", "French": "fr", "Swahili": "sw"}

type sampleLibraryBook struct {
	ID       string    `json:"id"`
	Title    string    `json:"title"`
	Subject  string    `json:"subject"`
	Level    string    `json:"level"`
	Type     string    `json:"type"`
	Language string    `json:"language"`
	Topic    string    `json:"topic"`
	Uploader string    `json:"uploader"`
	Rating   float64   `json:"rating"`
	Views    int64     `json:"views"`
	Likes    int64     `json:"likes"`
	Comments int64     `json:"comments"`
	Cover    *assetRef `json:"cover"`
}

type sampleLibrary struct {
	Books    []sampleLibraryBook `json:"books"`
	Subjects []struct {
		Name  string `json:"name"`
		Count string `json:"count"`
	} `json:"subjects"`
	Continue []struct {
		ID       string  `json:"id"`
		Progress float64 `json:"progress"`
	} `json:"continue"`
	Completed []struct {
		ID string `json:"id"`
		On string `json:"on"`
	} `json:"completed"`
	Recommended  []string `json:"recommended"`
	Popular      []string `json:"popular"`
	NewArrivals  []string `json:"newArrivals"`
	TeacherPicks []string `json:"teacherPicks"`
	MyLibrary    []struct {
		Title string `json:"title"`
		Meta  string `json:"meta"`
	} `json:"myLibrary"`
}

type libraryBook struct {
	id, title, subject, level, topic, uploader string
	kind, language, schoolLevel, cover         string
	rating                                     float64
	featured                                   bool
	views, monthViews, likes, comments         int64
	publishedAgo                               time.Duration
}

type libraryReading struct {
	id       string
	percent  float64
	finished bool
	ago      time.Duration
}

type librarySubject struct {
	name      string
	resources int64
}

type librarySeed struct {
	books                   []libraryBook
	assets                  map[string]string
	subjects                []librarySubject
	reading                 []libraryReading
	picks                   []string
	saved, bookmarks, notes int64
}

func libraryFromExport(raw json.RawMessage) (librarySeed, error) {
	var s sampleLibrary
	if err := json.Unmarshal(raw, &s); err != nil {
		return librarySeed{}, fmt.Errorf("read the sample library: %w", err)
	}
	if len(s.Books) == 0 {
		return librarySeed{}, errors.New("the sample library has no books")
	}
	if err := checkLibraryShelves(s); err != nil {
		return librarySeed{}, err
	}
	out := librarySeed{assets: map[string]string{}, picks: s.TeacherPicks}
	for i, b := range s.Books {
		book, err := libraryBookFrom(b, i, s)
		if err != nil {
			return librarySeed{}, err
		}
		if book.cover != "" {
			out.assets[book.cover] = b.Cover.Path
		}
		out.books = append(out.books, book)
	}
	for _, x := range s.Subjects {
		n, err := leadingCount(x.Count)
		if err != nil {
			return librarySeed{}, fmt.Errorf("subject %s: %w", x.Name, err)
		}
		out.subjects = append(out.subjects, librarySubject{name: x.Name, resources: n})
	}
	for i, c := range s.Continue {
		out.reading = append(out.reading, libraryReading{id: c.ID, percent: math.Round(c.Progress * 100), ago: libraryReadingAfter + time.Duration(i)*time.Hour})
	}
	for _, c := range s.Completed {
		on, err := time.ParseInLocation("Jan 2, 2006", c.On, kampala)
		if err != nil {
			return librarySeed{}, fmt.Errorf("finished %s: %w", c.ID, err)
		}
		out.reading = append(out.reading, libraryReading{id: c.ID, percent: 100, finished: true, ago: libraryToday.Sub(on)})
	}
	for _, m := range s.MyLibrary {
		n, err := leadingCount(m.Meta)
		if err != nil {
			return librarySeed{}, fmt.Errorf("my library %s: %w", m.Title, err)
		}
		switch m.Title {
		case "My Books":
			out.saved = n
		case "Bookmarks":
			out.bookmarks = n
		case "Notes & Highlights":
			out.notes = n
		}
	}
	return out, nil
}

// checkLibraryShelves: every book a shelf or the learner's reading names is one of the library's.
func checkLibraryShelves(s sampleLibrary) error {
	known := map[string]bool{}
	for _, b := range s.Books {
		known[b.ID] = true
	}
	ids := append(append(append(append([]string{}, s.Recommended...), s.Popular...), s.NewArrivals...), s.TeacherPicks...)
	for _, c := range s.Continue {
		ids = append(ids, c.ID)
	}
	for _, c := range s.Completed {
		ids = append(ids, c.ID)
	}
	for _, id := range ids {
		if !known[id] {
			return fmt.Errorf("the sample library's shelves name %q, which it has no book for", id)
		}
	}
	return nil
}

func libraryBookFrom(b sampleLibraryBook, i int, s sampleLibrary) (libraryBook, error) {
	kind, ok := libraryKindOf[b.Type]
	if !ok {
		return libraryBook{}, fmt.Errorf("book %s: no library kind for %q", b.ID, b.Type)
	}
	language, ok := libraryLanguageCode[b.Language]
	if !ok {
		return libraryBook{}, fmt.Errorf("book %s: no language code for %q", b.ID, b.Language)
	}
	out := libraryBook{
		id: b.ID, title: b.Title, subject: b.Subject, level: b.Level, topic: b.Topic, uploader: b.Uploader,
		kind: kind, language: language, schoolLevel: "secondary", rating: b.Rating,
		views: b.Views, likes: b.Likes, comments: b.Comments,
		// The new arrivals first, then the rest in the sample's order, a day apart.
		publishedAgo: libraryNewest + time.Duration(len(s.NewArrivals)+i)*24*time.Hour,
	}
	if strings.HasPrefix(b.Level, "Primary") {
		out.schoolLevel = "primary"
	}
	if b.Cover != nil && b.Cover.Path != "" {
		out.cover = libraryCoverDir + strings.ToLower(path.Base(b.Cover.Path))
	}
	for rank, id := range s.NewArrivals {
		if id == b.ID {
			out.publishedAgo = libraryNewest + time.Duration(rank)*24*time.Hour
		}
	}
	// Maple features the books it recommends; the page recommends those at the learner's level first.
	out.featured = slices.Contains(s.Recommended, b.ID)
	for rank, id := range s.Popular {
		if id == b.ID {
			out.monthViews = min(b.Views, int64(libraryMonthTop-rank*libraryMonthStep))
		}
	}
	return out, nil
}

// homeBookLeadsLibrary checks the learner home's book in progress is the first the library's Continue Reading lists,
// read as far: the library seeds that reading, the most recent, so the home shows it.
func homeBookLeadsLibrary(home sampleLearnerHome, lib sampleLibrary) error {
	r := home.Reading
	if r == nil {
		return nil
	}
	if len(lib.Continue) == 0 {
		return fmt.Errorf("the learner home reads %q, but the library's Continue Reading is empty", r.Title)
	}
	first := lib.Continue[0]
	i := slices.IndexFunc(lib.Books, func(b sampleLibraryBook) bool { return b.ID == first.ID })
	if i < 0 || lib.Books[i].Title != r.Title || int(math.Round(first.Progress*100)) != r.Percent {
		return fmt.Errorf("the learner home reads %q at %d%%, but the library's Continue Reading starts with %s at %.0f%%", r.Title, r.Percent, first.ID, first.Progress*100)
	}
	return nil
}

// seedLearnerLibrary stores the sample library's books and the design learner's shelf, the learner home's book in
// progress among them.
func seedLearnerLibrary(s *seeder, pages pagesExport, appRoot string, now time.Time) error {
	var learner struct {
		LibraryHub json.RawMessage   `json:"libraryHub"`
		Home       sampleLearnerHome `json:"learnerDashboard"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.LibraryHub) == 0 {
		return fmt.Errorf("the export has no library sample: %v", err)
	}
	var sample sampleLibrary
	if err := json.Unmarshal(learner.LibraryHub, &sample); err != nil {
		return fmt.Errorf("the library sample: %w", err)
	}
	if err := homeBookLeadsLibrary(learner.Home, sample); err != nil {
		return err
	}
	l, err := libraryFromExport(learner.LibraryHub)
	if err != nil {
		return err
	}
	p, err := s.feedPeople()
	if err != nil {
		return err
	}
	if err := pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error { return storeSiteAssets(s.ctx, tx, appRoot, l.assets) }); err != nil {
		return fmt.Errorf("library covers: %w", err)
	}
	items := map[string]string{}
	for _, b := range l.books {
		if items[b.id], err = s.libraryBook(b, p.admin, now); err != nil {
			return fmt.Errorf("library book %s: %w", b.id, err)
		}
	}
	if err := s.libraryReading(l, items, p.learner, now); err != nil {
		return err
	}
	if err := s.libraryShelf(l, items, p.learner); err != nil {
		return err
	}
	for _, who := range libraryShelfOwners(p) {
		if err := s.libraryProgress(l, items, who, now); err != nil {
			return err
		}
		if err := s.libraryShelf(l, items, who); err != nil {
			return err
		}
	}
	return s.librarySubjects(l.subjects, p)
}

// libraryShelfOwners: the design draws the same Digital Library for the design teacher and the design parent, so
// they have the sample's shelf and reading too.
func libraryShelfOwners(p feedPeople) []int64 {
	return []int64{p.teacher, p.parent}
}

// libraryBook stores one sample book, or finds it from an earlier run, and its figures; it returns the item's id.
func (s *seeder) libraryBook(b libraryBook, admin int64, now time.Time) (string, error) {
	level, err := s.level(b.level)
	if err != nil {
		return "", err
	}
	subject := s.subject(b.subject)
	if subject == 0 {
		return "", fmt.Errorf("no curriculum subject %q", b.subject)
	}
	uploader, err := s.person(b.uploader, "teacher", "")
	if err != nil {
		return "", err
	}
	var topic *int64
	if id, err := s.scalar(`SELECT id FROM curriculum_topic WHERE name = $1 AND subject_id = $2 AND class_level_id = $3 ORDER BY id LIMIT 1`, b.topic, subject, level); err == nil {
		topic = &id
	}
	var cover *string
	if b.cover != "" {
		cover = &b.cover
	}
	published := now.Add(-b.publishedAgo)
	var item string
	err = s.pool.QueryRow(s.ctx, `SELECT id::text FROM resources_contentitem WHERE title = $1 AND owner_type = 'platform_admin' AND archived_at IS NULL`, b.title).Scan(&item)
	if errors.Is(err, pgx.ErrNoRows) {
		err = s.pool.QueryRow(s.ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
			  visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
			  vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, thumbnail, class_level_id,
			  subject_id, topic_id, uploaded_by_id)
			VALUES (gen_random_uuid(), $1, '', $2, 'platform_admin', $3, 'global', 'published', 'approved', '', '', '', '', 'none', $4, 1,
			  $11, $5, $5, $5, $6, $7, $8, $9, $10)
			RETURNING id::text`, b.title, b.kind, b.schoolLevel, b.language, published, cover, level, subject, topic, uploader, b.featured).Scan(&item)
		if err == nil {
			err = s.approveLibraryBook(item, b, topic, admin, published)
		}
	}
	if err != nil {
		return "", err
	}
	var rating *float64
	if b.rating > 0 {
		rating = &b.rating
	}
	return item, s.exec(`INSERT INTO library_item_brought_forward (item_id, views, month_views, likes, comments, rating)
		VALUES ($1::uuid, $2, $3, $4, $5, $6)
		ON CONFLICT (item_id) DO UPDATE SET views = $2, month_views = $3, likes = $4, comments = $5, rating = $6`,
		item, b.views, b.monthViews, b.likes, b.comments, rating)
}

// approveLibraryBook places a book on the curriculum (under its sample topic when the curriculum has no such topic) and
// records Maple's approval of it.
func (s *seeder) approveLibraryBook(item string, b libraryBook, topic *int64, admin int64, at time.Time) error {
	supplementary := ""
	if topic == nil {
		supplementary = b.topic
	}
	review, err := s.scalar(`INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision, reviewed_at)
		VALUES ($1::uuid, $2, 'maple', 'approved', $3) RETURNING id`, item, admin, at)
	if err != nil {
		return fmt.Errorf("approval: %w", err)
	}
	return s.exec(`INSERT INTO library_item_placements (item_id, supplementary_topic, approved_review_id) VALUES ($1::uuid, $2, $3)
		ON CONFLICT (item_id) DO UPDATE SET supplementary_topic = $2, approved_review_id = $3`, item, supplementary, review)
}

// libraryReading gives the design learner the sample's reading in progress and finished, and their class teacher's picks.
func (s *seeder) libraryReading(l librarySeed, items map[string]string, learner int64, now time.Time) error {
	if err := s.libraryProgress(l, items, learner, now); err != nil {
		return err
	}
	return s.libraryPicks(l, items, learner, now)
}

// libraryProgress gives a reader the sample's reading in progress and finished.
func (s *seeder) libraryProgress(l librarySeed, items map[string]string, learner int64, now time.Time) error {
	for _, r := range l.reading {
		at := now.Add(-r.ago)
		var completed *time.Time
		status := "in_progress"
		if r.finished {
			completed, status = &at, "completed"
		}
		err := s.exec(`INSERT INTO resources_contentengagement (id, view_count, active_time_seconds, completion_percentage, last_position,
			  is_completed, first_accessed, last_accessed, completed_at, content_item_id, student_id, status, completion_basis)
			VALUES (gen_random_uuid(), 2, 1200, $1, 0, $2, $3, $4, $5, $6::uuid, $7, $8, CASE WHEN $2 THEN 'pages' ELSE '' END)
			ON CONFLICT (student_id, content_item_id) DO UPDATE SET completion_percentage = $1, is_completed = $2, last_accessed = $4,
			  completed_at = $5, status = $8, completion_basis = EXCLUDED.completion_basis`,
			r.percent, r.finished, at.Add(-24*time.Hour), at, completed, items[r.id], learner, status)
		if err != nil {
			return fmt.Errorf("the reading of %s by user %d: %w", r.id, learner, err)
		}
	}
	return nil
}

// libraryPicks puts the sample's teacher picks on the design learner's reading list, set by their class teacher.
func (s *seeder) libraryPicks(l librarySeed, items map[string]string, learner int64, now time.Time) error {
	var class, teacher int64
	if err := s.pool.QueryRow(s.ctx, `SELECT c.id, c.teacher_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' ORDER BY c.class_level_id DESC, c.id LIMIT 1`, learner).Scan(&class, &teacher); err != nil {
		return fmt.Errorf("the learner's class teacher: %w", err)
	}
	for i, id := range l.picks {
		err := s.exec(`INSERT INTO resources_contentassignment (id, assigned_by_type, assignment_type, priority, note, due_date, is_active,
			  created_at, updated_at, assigned_by_id, content_item_id, student_id, target_class_id)
			SELECT gen_random_uuid(), 'teacher', 'recommended', 'medium', '', NULL, true, $1, $1, $2, $3::uuid, $4, $5
			WHERE NOT EXISTS (SELECT 1 FROM resources_contentassignment WHERE content_item_id = $3::uuid AND student_id = $4)`,
			now.Add(-time.Duration(i+1)*time.Hour), teacher, items[id], learner, class)
		if err != nil {
			return fmt.Errorf("the teacher's pick %s: %w", id, err)
		}
	}
	return nil
}

// libraryShelf saves, bookmarks and notes as many books and pages as the sample's My Library counts, less what the
// learner already has.
func (s *seeder) libraryShelf(l librarySeed, items map[string]string, learner int64) error {
	have, err := s.scalar(`SELECT count(*) FROM library_saved WHERE user_id = $1`, learner)
	if err != nil {
		return err
	}
	for _, b := range l.books {
		if have >= l.saved {
			break
		}
		added, err := s.pool.Exec(s.ctx, `INSERT INTO library_saved (user_id, item_id) VALUES ($1, $2::uuid) ON CONFLICT DO NOTHING`, learner, items[b.id])
		if err != nil {
			return fmt.Errorf("save %s: %w", b.id, err)
		}
		have += added.RowsAffected()
	}
	if len(l.reading) == 0 {
		return nil
	}
	book := items[l.reading[0].id] // the book the learner is reading now
	marks, err := s.scalar(`SELECT count(*) FROM library_bookmarks WHERE user_id = $1`, learner)
	if err != nil {
		return err
	}
	for page := int64(1); marks < l.bookmarks; page++ {
		added, err := s.pool.Exec(s.ctx, `INSERT INTO library_bookmarks (item_id, user_id, page) VALUES ($1::uuid, $2, $3) ON CONFLICT DO NOTHING`, book, learner, page)
		if err != nil {
			return fmt.Errorf("bookmark: %w", err)
		}
		marks += added.RowsAffected()
	}
	notes, err := s.scalar(`SELECT (SELECT count(*) FROM library_notes WHERE user_id = $1) + (SELECT count(*) FROM library_highlights WHERE user_id = $1)`, learner)
	if err != nil {
		return err
	}
	for page := notes + 1; notes < l.notes; page++ {
		if err := s.exec(`INSERT INTO library_notes (item_id, user_id, page, body) VALUES ($1::uuid, $2, $3, $4)`, book, learner, page, fmt.Sprintf(libraryNoteText, page)); err != nil {
			return fmt.Errorf("note: %w", err)
		}
		notes++
	}
	return nil
}

// librarySubjects keeps each subject's resources beyond the items the design learner can see, in the sample's order.
func (s *seeder) librarySubjects(subjects []librarySubject, p feedPeople) error {
	for i, x := range subjects {
		subject := s.subject(x.name)
		if subject == 0 {
			return fmt.Errorf("no curriculum subject %q", x.name)
		}
		seen, err := s.scalar(`SELECT count(*) FROM resources_contentitem i
			WHERE i.subject_id = $1 AND i.publication_status = 'published' AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
			  AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id = $2))`, subject, p.school)
		if err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO library_subject_brought_forward (subject_id, resources, position) VALUES ($1, $2, $3)
			ON CONFLICT (subject_id) DO UPDATE SET resources = $2, position = $3`, subject, max(0, x.resources-seen), i); err != nil {
			return fmt.Errorf("subject %s: %w", x.name, err)
		}
	}
	return nil
}
