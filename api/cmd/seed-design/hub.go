package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// hubDesigns is the export's live classes hub: its week of sessions, tutors, bootcamps and wallet.
type hubDesigns struct {
	Now struct {
		Day  string `json:"day"`
		Time string `json:"time"`
	} `json:"now"`
	SessionMinutes int32          `json:"sessionMinutes"`
	WalletUGX      int64          `json:"walletUGX"`
	Sessions       []hubSession   `json:"sessions"`
	ThisWeek       []hubSession   `json:"thisWeek"`
	LiveClasses    []hubLiveClass `json:"liveClasses"`
	Tutors         []hubTutor     `json:"tutors"`
	Bootcamps      []hubCamp      `json:"bootcamps"`
}

type hubSession struct {
	Day       string `json:"day"`
	Start     string `json:"start"`
	End       string `json:"end"`
	Kind      string `json:"kind"`
	Title     string `json:"title"`
	Short     string `json:"short"`
	Teacher   string `json:"teacher"`
	Context   string `json:"context"`
	Icon      string `json:"icon"`
	Attended  *bool  `json:"attended"`
	Recording bool   `json:"recording"`
}

type hubLiveClass struct {
	Subject string `json:"subject"`
	Title   string `json:"title"`
	Day     string `json:"day"`
	Start   string `json:"start"`
	End     string `json:"end"`
	Teacher string `json:"teacher"`
	Face    string `json:"face"`
	Thumb   string `json:"thumb"`
	Domain  string `json:"domain"`
}

// teamHost is the sample's name for a session no one teacher hosts.
const teamHost = "Multiple Teachers"

// iconSubjects: the subject each sample icon stands for.
var iconSubjects = map[string]string{"math": "Mathematics", "english": "English", "science": "Science", "ict": "ICT", "paper": "Past Papers", "qa": "General"}

type hubTutor struct {
	Name     string  `json:"name"`
	Subject  string  `json:"subject"`
	Short    string  `json:"short"`
	Levels   string  `json:"levels"`
	Rating   float64 `json:"rating"`
	Reviews  int     `json:"reviews"`
	PriceUGX int64   `json:"priceUGX"`
	Photo    string  `json:"photo"`
}

type hubCamp struct {
	Title  string `json:"title"`
	Status string `json:"status"`
	Done   int    `json:"done"`
	Total  int    `json:"total"`
	Starts string `json:"starts"`
	Meta   string `json:"meta"`
}

const (
	// The sample's design meeting room and recordings: .test never resolves, so nothing leaves this machine.
	hubRoom          = "https://meet.google.com/mpl-desg-hub"
	hubRecordingBase = "https://recordings.design.maple.test/"
	hubCapacity      = 40
	// Reviews are dated well before the hub's month, so they never show on anyone's schedule.
	reviewsAgo = 90 * 24 * time.Hour
	// An upcoming bootcamp's sessions: weekly, at this hour, this long.
	upcomingHour    = 16
	upcomingMinutes = 60
	// What the sample's bootcamps cost (the billing sample's bootcamp purchase).
	bootcampPrice = 25000
)

// fivesFor is how many top-mark reviews, the rest one star lower, average to rating (to one decimal).

// ugandaCurriculum is Uganda's curriculum, which the design's open classes with no exam board are for (migration 00289).
const ugandaCurriculum = `(SELECT id FROM curriculum_curriculumtrack WHERE code = 'UG_CBC')`

func fivesFor(rating float64, reviews int) int {
	if rating >= 5 {
		return reviews
	}
	base := math.Min(4, math.Floor(rating))
	return int(math.Round((rating - base) * float64(reviews)))
}

// daysSince is how many Kampala days today is after a YYYY-MM-DD day.
func daysSince(day string, now time.Time) int {
	from, err := time.ParseInLocation(time.DateOnly, day, seedZone)
	if err != nil {
		return 0
	}
	y, m, d := now.In(seedZone).Date()
	return int(time.Date(y, m, d, 0, 0, 0, 0, seedZone).Sub(from).Hours() / 24)
}

// hubAt is a sample day and clock moved forward by shift days, in Kampala.
func hubAt(day, clock string, shift int) time.Time {
	t, err := time.ParseInLocation("2006-01-02 15:04", day+" "+clock, seedZone)
	if err != nil {
		return time.Time{}
	}
	return t.AddDate(0, 0, shift)
}

func minutesBetween(start, end string) int {
	s, _ := time.Parse("15:04", start)
	e, _ := time.Parse("15:04", end)
	return int(e.Sub(s).Minutes())
}

type planned struct {
	title     string
	short     string // the session's name on a phone; empty for the bootcamp's
	detail    string // the line under its name; empty for the default
	start     time.Time
	minutes   int
	attended  bool
	recording bool
}

// campPlan is a bootcamp's full run of sessions around the ones the sample shows: weekly sessions
// before them until `done` are held by now, and weekly after them up to `total`.
func campPlan(known []planned, total, done int, now time.Time) []planned {
	held := 0
	for _, k := range known {
		if !k.start.Add(time.Duration(k.minutes) * time.Minute).After(now) {
			held++
		}
	}
	earlier := max(0, done-held)
	out := make([]planned, 0, total)
	first := known[0]
	for i := earlier; i >= 1; i-- {
		out = append(out, planned{start: first.start.AddDate(0, 0, -7*i), minutes: first.minutes, attended: true, recording: true})
	}
	out = append(out, known...)
	last := known[len(known)-1]
	for i := 1; len(out) < total; i++ {
		out = append(out, planned{start: last.start.AddDate(0, 0, 7*i), minutes: last.minutes})
	}
	for i := range out {
		if out[i].title == "" {
			out[i].title = fmt.Sprintf("Session %d", i+1)
		}
	}
	return out
}

var (
	startsLine   = regexp.MustCompile(`^Starts (\d{1,2} \w{3} \d{4})$`)
	sessionsLine = regexp.MustCompile(`^(\d+) sessions?`)
)

// upcomingCamp reads "Starts 2 Nov 2026" and "12 sessions • …" from the sample.
func upcomingCamp(starts, meta string) (string, int, error) {
	m := startsLine.FindStringSubmatch(starts)
	if m == nil {
		return "", 0, fmt.Errorf("unreadable start %q", starts)
	}
	day, err := time.Parse("2 Jan 2006", m[1])
	if err != nil {
		return "", 0, fmt.Errorf("unreadable start %q: %w", starts, err)
	}
	total := 1
	if n := sessionsLine.FindStringSubmatch(meta); n != nil {
		total, _ = strconv.Atoi(n[1])
	}
	return day.Format(time.DateOnly), total, nil
}

// slugOf is a URL name for a title: "UCE Mathematics Exam Prep" -> "uce-mathematics-exam-prep".
func slugOf(title string) string {
	return strings.Trim(nonWord.ReplaceAllString(strings.ToLower(title), "-"), "-")
}

// levelSubject is a session title's "S3 Mathematics": a class level and a single-word subject.
var levelSubject = regexp.MustCompile(`^([PS][1-7]) (\S+)$`)

// subjectOf reads "S3 Mathematics · Quadratic Equations" as its level, subject and topic (and the
// older "Mathematics - Fractions and Decimals" as a subject and topic). A title naming no one class
// level and subject, such as a bootcamp across S3–S4, has only a topic.
func subjectOf(title string) (string, string, string) {
	if head, topic, ok := strings.Cut(title, " · "); ok {
		if m := levelSubject.FindStringSubmatch(head); m != nil {
			return m[1], m[2], topic
		}
		return "", "", title
	}
	if subject, topic, ok := strings.Cut(title, " - "); ok {
		return "", subject, topic
	}
	return "", "", title
}

// seedHub fills the live classes hub as the sample has it, moved to this week: the learner's school
// classes live, their bootcamps' sessions, tutors free now with photos and reviews, and their wallet.
func (s *seeder) seedHub() error {
	h := s.data.Hub
	learner, err := s.user(s.data.Accounts["student"].FullName)
	if err != nil {
		return err
	}
	shift := daysSince(h.Now.Day, time.Now())
	if err := s.hubPhotos(); err != nil {
		return err
	}
	if err := s.hubTutors(learner); err != nil {
		return err
	}
	if err := s.hubSchoolClasses(learner, shift); err != nil {
		return err
	}
	if err := s.hubBootcamps(learner, shift); err != nil {
		return err
	}
	if err := s.hubOpenClasses(learner, shift); err != nil {
		return err
	}
	return s.exec(`INSERT INTO wallet_entries (user_id, amount_minor, currency, kind, reference) VALUES ($1, $2, 'UGX', 'topup', 'DESIGN-TOPUP')`, learner, h.WalletUGX)
}

// hubPhotos gives each hub teacher their sample photo as a profile photo (a tutor photo first).
func (s *seeder) hubPhotos() error {
	photos := map[string]string{}
	for _, t := range s.data.Hub.Tutors {
		photos[t.Name] = t.Photo
	}
	for _, c := range s.data.Hub.LiveClasses {
		if _, ok := photos[c.Teacher]; !ok {
			photos[c.Teacher] = c.Face
		}
	}
	blobs := mediaBlobs()
	names := make([]string, 0, len(photos))
	for name := range photos {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		if photos[name] == "" {
			continue
		}
		teacher, err := s.person(name, "teacher", "")
		if err != nil {
			return err
		}
		if err := s.profilePhoto(blobs, teacher, filepath.Join("..", "mobile", photos[name])); err != nil {
			return fmt.Errorf("photo for %s: %w", name, err)
		}
	}
	return nil
}

func (s *seeder) profilePhoto(blobs media.DiskBlobs, user int64, file string) error {
	id, err := s.storeImage(blobs, user, file)
	if err != nil {
		return err
	}
	return s.exec(`INSERT INTO profile_photos (user_id, media_id) VALUES ($1, $2::uuid)
		ON CONFLICT (user_id) DO UPDATE SET media_id = EXCLUDED.media_id`, user, id)
}

// storeImage keeps a sample image as the owner's uploaded file and returns its media id.
func (s *seeder) storeImage(blobs media.DiskBlobs, owner int64, file string) (string, error) {
	data, err := os.ReadFile(file) // #nosec G304 -- a sample image path from the design export
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(data)
	key := "design-" + hex.EncodeToString(sum[:16])
	if err := blobs.Put(s.ctx, key, data); err != nil {
		return "", err
	}
	var id string
	err = s.pool.QueryRow(s.ctx, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, $2, $3, $4, $5)
		-- The same picture stored again (by another sample) is the file already stored under its key.
		ON CONFLICT (storage_key) DO UPDATE SET storage_key = EXCLUDED.storage_key
		RETURNING id::text`, owner, http.DetectContentType(data), len(data), hex.EncodeToString(sum[:]), key).Scan(&id)
	return id, err
}

// mediaBlobs is where the local API keeps uploaded files.
func mediaBlobs() media.DiskBlobs {
	dir := os.Getenv("MEDIA_DIR")
	if dir == "" {
		dir = filepath.Join(".local", "media")
	}
	return media.DiskBlobs{Dir: dir}
}

func (s *seeder) otherLearners(learner int64) ([]int64, error) {
	rows, err := s.pool.Query(s.ctx, `SELECT id FROM accounts_user WHERE role = 'student' AND id <> $1 ORDER BY id LIMIT 40`, learner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no learners to review the tutors")
	}
	return out, rows.Err()
}

// hubTutors offers each sample tutor's rescues, with as many past sessions and reviews as the sample
// counts, from other learners, so each rating is the average of real reviews.
func (s *seeder) hubTutors(learner int64) error {
	reviewers, err := s.otherLearners(learner)
	if err != nil {
		return err
	}
	for _, t := range s.data.Hub.Tutors {
		tutor, err := s.person(t.Name, "teacher", "")
		if err != nil {
			return err
		}
		err = s.exec(`INSERT INTO tutor_profiles (user_id, subject, short, levels, price_minor, currency, session_minutes, meeting_link, available)
			VALUES ($1, $2, $3, $4, $5, 'UGX', $6, $7, true)`, tutor, t.Subject, t.Short, t.Levels, t.PriceUGX, s.data.Hub.SessionMinutes, hubRoom)
		if err != nil {
			return fmt.Errorf("tutor %s: %w", t.Name, err)
		}
		high := int(math.Min(5, math.Floor(t.Rating)+1))
		err = s.exec(`
			WITH b AS (
			  INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency, status, idempotency_key)
			  SELECT ($1::bigint[])[1 + g % cardinality($1::bigint[])], $2::bigint, $3, $4::timestamptz - g * interval '1 hour', $5, $6, 'UGX', 'done', 'design-review-' || $2::bigint || '-' || g
			  FROM generate_series(1, $7::int) g
			  RETURNING id, split_part(idempotency_key, '-', 4)::int AS n)
			INSERT INTO tutor_reviews (booking_id, rating) SELECT id, CASE WHEN n <= $8 THEN $9 ELSE $9 - 1 END FROM b`,
			reviewers, tutor, t.Subject, time.Now().Add(-reviewsAgo), s.data.Hub.SessionMinutes, t.PriceUGX, t.Reviews, fivesFor(t.Rating, t.Reviews), high)
		if err != nil {
			return fmt.Errorf("reviews for %s: %w", t.Name, err)
		}
	}
	return nil
}

// hubSchoolClasses puts the sample's school classes on the learner's timetable as live classes:
// one class per subject and teacher in the learner's school, each session a lesson with its room.
// They are Senior 1 classes: the sample's topics (ratios, percentages, cells and tissues, spreadsheets)
// are Lower Secondary ones, and Biology and ICT are taught from Senior 1.
// hubSchoolClasses makes the learner's classes at his school: one per subject his school's live
// classes name, at the level they name, taught by the teacher who holds them. A subject at his level
// that only a bootcamp names (Chemistry) gets a class too, taught by the bootcamp's teacher.
func (s *seeder) hubSchoolClasses(learner int64, shift int) error {
	school := s.schools[1]
	classes := map[string]int64{} // by level and subject
	class := func(lvl, subject, teacher string) (int64, error) {
		key := lvl + " " + subject
		if id, ok := classes[key]; ok {
			return id, nil
		}
		level, err := s.level(lvl)
		if err != nil {
			return 0, err
		}
		id, err := s.hubClass(subject, teacher, school, level)
		if err != nil {
			return 0, err
		}
		classes[key] = id
		if err := s.enrolID(id, learner); err != nil {
			return 0, err
		}
		for _, name := range s.classmates {
			if err := s.enrol(id, name); err != nil {
				return 0, err
			}
		}
		return id, nil
	}
	levels := map[string]bool{}
	for _, x := range s.data.Hub.Sessions {
		if x.Kind != "school" {
			continue
		}
		lvl, subject, topic := subjectOf(x.Title)
		if lvl == "" || subject == "" {
			return fmt.Errorf("the school live class %q names no class level and subject", x.Title)
		}
		levels[lvl] = true
		id, err := class(lvl, subject, x.Teacher)
		if err != nil {
			return err
		}
		if err := s.hubLiveClass(x, topic, id, shift); err != nil {
			return err
		}
	}
	for _, x := range s.data.Hub.Sessions {
		lvl, subject, _ := subjectOf(x.Title)
		if x.Kind != "bootcamp" || !levels[lvl] || subject == "" {
			continue
		}
		if _, err := class(lvl, subject, x.Teacher); err != nil {
			return err
		}
	}
	return nil
}

func (s *seeder) hubLiveClass(x hubSession, topic string, class int64, shift int) error {
	start := hubAt(x.Day, x.Start, shift)
	lesson, err := s.scalar(`INSERT INTO lessons_lesson (title, short_title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ($1, $2, 'published', $3, now(), now(), $4) RETURNING id`, topic, shortName(x), start, class)
	if err != nil {
		return fmt.Errorf("lesson %s: %w", x.Title, err)
	}
	// A replay link says nothing of how long the lesson ran, so it is held and not complete (lessoncompletion).
	var replay *string
	if x.Recording {
		link := hubRecordingBase + slugOf(x.Title)
		replay = &link
	}
	err = s.exec(`INSERT INTO live_sessions_livesession (meeting_link, replay_url, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ($1, $2, $3, $4, $5, $6, 0, 'scheduled', 'none', $7)`, hubRoom, replay, liveProvider, start, minutesBetween(x.Start, x.End), hubCapacity, lesson)
	if err != nil {
		return fmt.Errorf("live class %s: %w", x.Title, err)
	}
	return nil
}

// hubClass is a school class for one subject, taught by the sample's teacher, named for that subject.
func (s *seeder) hubClass(subject, teacherName string, school, level int64) (int64, error) {
	teacher, err := s.person(teacherName, "teacher", "")
	if err != nil {
		return 0, err
	}
	if err := s.member(teacher, school, "subject_teacher"); err != nil {
		return 0, err
	}
	class, err := s.newClass(subject, school, level, teacher)
	if err != nil {
		return 0, err
	}
	curriculum := s.subject(subject)
	if curriculum == 0 {
		return class, nil
	}
	offered, err := s.scalar(`INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		VALUES (true, $1, $2, $3) RETURNING id`, subject, school, curriculum)
	if err != nil {
		return 0, fmt.Errorf("subject %s: %w", subject, err)
	}
	return class, s.exec(`UPDATE classes_class SET institution_subject_id = $1 WHERE id = $2`, offered, class)
}

// hubBootcamps makes the sample's bootcamps: each ongoing one with its full run of weekly sessions
// (as many held by now as the sample says), each upcoming one from its start day, and a one-off
// bootcamp for any other bootcamp session the sample's week shows. The learner is in all but the
// upcoming ones.
// examBoards are the words a sample session may leave out when it names its bootcamp.
var examBoards = map[string]bool{"UNEB": true, "NCDC": true}

// campOf is the listed bootcamp a sample session's bootcamp name refers to (every word of the listed title but
// the exam board is in it), or the name itself when it refers to none.
func campOf(listed []string, camp string) string {
	words := strings.FieldsFunc(camp, func(r rune) bool { return r == ' ' || r == '·' })
	for _, title := range listed {
		all := true
		for _, w := range strings.Fields(title) {
			if !examBoards[w] && !slices.Contains(words, w) {
				all = false
				break
			}
		}
		if all {
			return title
		}
	}
	return camp
}

func (s *seeder) hubBootcamps(learner int64, shift int) error {
	sampleNow := hubAt(s.data.Hub.Now.Day, s.data.Hub.Now.Time, 0)
	known := map[string][]planned{}
	hosts := map[string]string{}
	listed := make([]string, len(s.data.Hub.Bootcamps))
	for i, c := range s.data.Hub.Bootcamps {
		listed[i] = c.Title
	}
	for _, x := range s.data.Hub.Sessions {
		if x.Kind != "bootcamp" {
			continue
		}
		name, title, _ := strings.Cut(x.Title, ": ")
		if strings.TrimSpace(title) == "" {
			title = name
		}
		camp := campOf(listed, name)
		known[camp] = append(known[camp], planned{title: title, short: x.Short, detail: x.Context, start: hubAt(x.Day, x.Start, 0), minutes: minutesBetween(x.Start, x.End),
			attended: x.Attended != nil && *x.Attended, recording: x.Recording})
		hosts[camp] = x.Teacher
	}
	for _, c := range s.data.Hub.Bootcamps {
		plan, host, enrolled, err := s.campRun(c, known[c.Title], hosts[c.Title], sampleNow)
		if err != nil {
			return err
		}
		if err := s.bootcamp(c.Title, host, learner, plan, shift, enrolled); err != nil {
			return err
		}
		delete(known, c.Title)
	}
	others := make([]string, 0, len(known))
	for camp := range known {
		others = append(others, camp)
	}
	sort.Strings(others)
	for _, camp := range others {
		if err := s.bootcamp(camp, hosts[camp], learner, known[camp], shift, true); err != nil {
			return err
		}
	}
	return nil
}

// campRun is one listed bootcamp's sessions, host and whether the learner is in it.
func (s *seeder) campRun(c hubCamp, known []planned, host string, sampleNow time.Time) ([]planned, string, bool, error) {
	if c.Status != "" {
		if len(known) == 0 {
			total := max(c.Total, 1)
			plan := make([]planned, 0, total)
			for i := range total {
				start := sampleNow.AddDate(0, 0, 7*(i-c.Done))
				plan = append(plan, planned{
					title:    fmt.Sprintf("Session %d", i+1),
					start:    start,
					minutes:  upcomingMinutes,
					attended: i < c.Done,
				})
			}
			return plan, s.subjectTutor(campSubject(c.Title)), true, nil
		}
		return campPlan(known, c.Total, c.Done, sampleNow), host, true, nil
	}
	day, total, err := upcomingCamp(c.Starts, c.Meta)
	if err != nil {
		return nil, "", false, err
	}
	first := hubAt(day, fmt.Sprintf("%02d:00", upcomingHour), 0)
	plan := make([]planned, 0, total)
	for i := range total {
		plan = append(plan, planned{title: fmt.Sprintf("Session %d", i+1), start: first.AddDate(0, 0, 7*i), minutes: upcomingMinutes})
	}
	return plan, s.subjectTutor(campSubject(c.Title)), false, nil
}

// subjectTutor is the sample tutor for a subject, who hosts that subject's upcoming bootcamp.
func (s *seeder) subjectTutor(subject string) string {
	for _, t := range s.data.Hub.Tutors {
		if t.Subject == subject {
			return t.Name
		}
	}
	return s.data.Hub.Tutors[0].Name
}

func (s *seeder) bootcamp(title, hostName string, learner int64, plan []planned, shift int, enrolled bool) error {
	host, err := s.person(hostName, "teacher", "")
	if err != nil {
		return err
	}
	camp, err := s.scalar(`INSERT INTO bootcamps (slug, title, subject, host_id, certificate, price_minor, currency)
		VALUES ($1, $2, $3, $4, $5, $6, 'UGX') RETURNING id`, slugOf(title), title, campSubject(title), host, len(plan) > 1, bootcampPrice)
	if err != nil {
		return fmt.Errorf("bootcamp %s: %w", title, err)
	}
	if enrolled {
		if err := s.exec(`INSERT INTO bootcamp_enrolments (bootcamp_id, learner_id) VALUES ($1, $2)`, camp, learner); err != nil {
			return err
		}
	}
	for i, p := range plan {
		start := p.start.AddDate(0, 0, shift)
		var replay *string
		if p.recording {
			link := hubRecordingBase + slugOf(title) + "-" + strconv.Itoa(i+1)
			replay = &link
		}
		short := p.short
		if short == "" {
			short = campShort(title)
		}
		id, err := s.scalar(`INSERT INTO bootcamp_sessions (bootcamp_id, position, title, short, detail, starts_at, minutes, meeting_link, replay_url)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, camp, i+1, p.title, short, p.detail, start, p.minutes, hubRoom, replay)
		if err != nil {
			return fmt.Errorf("%s %s: %w", title, p.title, err)
		}
		if enrolled && p.attended {
			if err := s.exec(`INSERT INTO bootcamp_attendance (session_id, learner_id, joined_at) VALUES ($1, $2, $3)`, id, learner, start); err != nil {
				return err
			}
		}
	}
	return nil
}

// shortName is a sample session's name on a phone, empty where the sample uses its full name.
func shortName(x hubSession) string {
	if x.Short == x.Title {
		return ""
	}
	return x.Short
}

// campSubject is the subject a bootcamp's title names.
func campSubject(title string) string {
	for _, subject := range []string{"Mathematics", "Chemistry", "Biology", "Physics", "Science", "English", "ICT"} {
		if strings.Contains(title, subject) {
			return subject
		}
	}
	return "General"
}

// campShort is a bootcamp's name on a phone: "Maths Exam Prep", "Science Bootcamp".
func campShort(title string) string {
	return strings.NewReplacer("UCE ", "", "Mathematics", "Maths", " Practical Skills", "").Replace(title)
}

// subjectLevel is the class level a subject such as "S3 Mathematics" names, or "" when it names none.
func subjectLevel(subject string) string {
	if m := levelSubject.FindStringSubmatch(subject); m != nil {
		return m[1]
	}
	return ""
}

// hubSiteKey is the site image key for a live class card's picture.
func hubSiteKey(file string) string {
	return "livehub/" + strings.ToLower(filepath.Base(file))
}

// hubOpenClasses makes the sample's open classes: its upcoming live class cards (with their pictures and the
// level their subject names), its "this week" offers, and the help sessions on the learner's schedule (already
// on their calendar).
func (s *seeder) hubOpenClasses(learner int64, shift int) error {
	for _, c := range s.data.Hub.LiveClasses {
		x := hubSession{Day: c.Day, Start: c.Start, End: c.End, Kind: "school", Title: c.Title, Teacher: c.Teacher}
		id, err := s.openClass(x, c.Subject, c.Domain, shift, 0)
		if err != nil {
			return err
		}
		if err := s.openClassPicture(id, c); err != nil {
			return err
		}
	}
	for _, x := range s.data.Hub.ThisWeek {
		if _, err := s.openClass(x, iconSubjects[x.Icon], "", shift, 0); err != nil {
			return err
		}
	}
	for _, x := range s.data.Hub.Sessions {
		if x.Kind != "tutor" {
			continue
		}
		if _, err := s.openClass(x, iconSubjects[x.Icon], "", shift, learner); err != nil {
			return err
		}
	}
	return nil
}

// openClassPicture stores a live class card's picture as a site image and gives the class it and its level.
func (s *seeder) openClassPicture(id int64, c hubLiveClass) error {
	var photo *string
	if c.Thumb != "" {
		key := hubSiteKey(c.Thumb)
		err := pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
			return storeSiteAssets(s.ctx, tx, filepath.Join("..", "mobile"), map[string]string{key: c.Thumb})
		})
		if err != nil {
			return fmt.Errorf("the picture of %s: %w", c.Title, err)
		}
		photo = &key
	}
	return s.exec(`UPDATE open_classes SET photo_asset = $2, level = $3 WHERE id = $1`, id, photo, subjectLevel(c.Subject))
}

// openClass makes one open class from a sample session, on the learner's calendar when savedBy is set.
func (s *seeder) openClass(x hubSession, subject, domain string, shift int, savedBy int64) (int64, error) {
	kind := "class"
	if x.Kind == "tutor" {
		kind = "help"
	}
	var host *int64
	label := ""
	if x.Teacher == teamHost {
		label = teamHost
	} else {
		id, err := s.person(x.Teacher, "teacher", "")
		if err != nil {
			return 0, err
		}
		host = &id
	}
	var dom *string
	if domain != "" {
		dom = &domain
	}
	id, err := s.scalar(`INSERT INTO open_classes (title, short_title, subject, kind, host_id, host_label, domain, starts_at, minutes, meeting_link, curriculum_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, `+ugandaCurriculum+`) RETURNING id`,
		x.Title, shortName(x), subject, kind, host, label, dom, hubAt(x.Day, x.Start, shift), minutesBetween(x.Start, x.End), hubRoom)
	if err != nil {
		return 0, fmt.Errorf("open class %s: %w", x.Title, err)
	}
	if savedBy != 0 {
		if err := s.exec(`INSERT INTO open_class_saves (class_id, learner_id) VALUES ($1, $2)`, id, savedBy); err != nil {
			return 0, err
		}
	}
	return id, nil
}
