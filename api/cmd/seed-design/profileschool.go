package main

import (
	"encoding/json"
	"fmt"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	// profileSchoolSlug is the profile sample school's link: the directory's sample already lists a "Riverside" (Riverside
	// High School, Entebbe), and the two are different test schools, not one school twice.
	profileSchoolSlug = "riverside-secondary"
	// profileListedDaysAgo is when the profile school was listed; its open day was posted profileEventDaysAgo days ago.
	profileListedDaysAgo = 60
	profileEventDaysAgo  = 3
	profileVacancyKind   = "Full-time"
	profileOpenDayHour   = 9
	eatOffsetSeconds     = 3 * 60 * 60
	// profileNewsAfter keeps the profile school's news older than the school posts the network home feed's sample
	// shows (the newest is 7 hours old): the two samples disagree on when it posted, and the feed's order wins.
	profileNewsAfter = 8 * time.Hour
)

// profileSchoolSample is the School Network profile page's sample school (riversideProfile in the export).
type profileSchoolSample struct {
	Name   string   `json:"name"`
	Kind   string   `json:"kind"`
	Place  string   `json:"place"`
	Banner assetRef `json:"banner"`
	Crest  assetRef `json:"crest"`
	About  struct {
		Body  string `json:"body"`
		Chips []struct {
			Label string `json:"label"`
		} `json:"chips"`
		Photo assetRef `json:"photo"`
	} `json:"about"`
	Highlights []struct {
		Value string `json:"value"`
		Label string `json:"label"`
	} `json:"highlights"`
	Posts      []profileSchoolPost `json:"posts"`
	Admissions struct {
		Steps []string `json:"steps"`
	} `json:"admissions"`
	Jobs []struct {
		Title string `json:"title"`
		Meta  string `json:"meta"`
	} `json:"jobs"`
	Events []struct {
		Month  string `json:"month"`
		Day    string `json:"day"`
		Title  string `json:"title"`
		Detail string `json:"detail"`
	} `json:"events"`
	Gallery []assetRef `json:"gallery"`

	slug, town, stay                          string
	learners, passRate, teachers, established int
	levels, programs, photos                  []string
	vacancyCloses, openDay                    time.Time
}

type profileSchoolPost struct {
	Ago   string `json:"ago"`
	Body  string `json:"body"`
	Media struct {
		Images []assetRef `json:"images"`
	} `json:"media"`
	Reactions int `json:"reactions"`
	Comments  int `json:"comments"`
	Shares    int `json:"shares"`

	ago time.Duration
}

func profileSchoolFromExport(raw json.RawMessage, now time.Time) (profileSchoolSample, error) {
	var p profileSchoolSample
	if err := json.Unmarshal(raw, &p); err != nil || p.Name == "" {
		return p, fmt.Errorf("the export has no School Network profile sample: %v", err)
	}
	p.slug = profileSchoolSlug
	p.town = strings.TrimSpace(strings.Split(p.Place, ",")[0])
	if err := p.figures(now); err != nil {
		return p, err
	}
	p.chips()
	p.photos = uniquePaths(append([]assetRef{p.Banner, p.About.Photo}, p.Gallery...))
	for i := range p.Posts {
		ago, err := agoDuration(p.Posts[i].Ago)
		if err != nil {
			return p, err
		}
		p.Posts[i].ago = ago
	}
	return p, p.dates(now)
}

// figures reads the highlights: learners, pass rate, teachers and years since the school was founded.
func (p *profileSchoolSample) figures(now time.Time) error {
	for _, h := range p.Highlights {
		n, err := strconv.Atoi(strings.NewReplacer(",", "", "%", "").Replace(h.Value))
		if err != nil {
			return fmt.Errorf("the highlight %s: %w", h.Label, err)
		}
		switch h.Label {
		case "Learners":
			p.learners = n
		case "Pass Rate":
			p.passRate = n
		case "Teachers":
			p.teachers = n
		case "Years":
			p.established = now.Year() - n
		}
	}
	return nil
}

// chips reads the about chips as the directory's own values: levels, day or boarding, and programmes.
func (p *profileSchoolSample) chips() {
	for _, c := range p.About.Chips {
		label := strings.ReplaceAll(c.Label, "’", "-")
		day, boarding := strings.Contains(label, "Day"), strings.Contains(label, "Boarding")
		switch {
		case strings.Contains(label, "Level"):
			p.levels = strings.Split(label, " & ")
		case day && boarding:
			p.stay = "Day & Boarding"
		case boarding:
			p.stay = "Boarding"
		case day:
			p.stay = "Day"
		default:
			for _, item := range strings.Split(strings.ReplaceAll(c.Label, " & ", ", "), ",") {
				p.programs = append(p.programs, strings.TrimSpace(item))
			}
		}
	}
}

// dates puts the vacancy's closing day and the open day on their next dates after now.
func (p *profileSchoolSample) dates(now time.Time) error {
	if len(p.Jobs) > 0 {
		meta := p.Jobs[0].Meta
		closes, err := nextDay(meta[strings.LastIndex(meta, ":")+1:], now)
		if err != nil {
			return fmt.Errorf("the vacancy %s: %w", p.Jobs[0].Title, err)
		}
		p.vacancyCloses = closes
	}
	if len(p.Events) > 0 {
		day, err := nextDay(p.Events[0].Day+" "+p.Events[0].Month, now)
		if err != nil {
			return fmt.Errorf("the event %s: %w", p.Events[0].Title, err)
		}
		p.openDay = day
	}
	return nil
}

func uniquePaths(refs []assetRef) []string {
	out := []string{}
	for _, r := range refs {
		if r.Path != "" && !slices.Contains(out, r.Path) {
			out = append(out, r.Path)
		}
	}
	return out
}

// agoDuration reads "2h ago", "40m ago" or "3d ago".
func agoDuration(ago string) (time.Duration, error) {
	s := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(ago), "ago"))
	if days, ok := strings.CutSuffix(s, "d"); ok {
		n, err := strconv.Atoi(days)
		if err != nil {
			return 0, fmt.Errorf("how long ago %q: %w", ago, err)
		}
		return time.Duration(n) * 24 * time.Hour, nil
	}
	d, err := time.ParseDuration(s)
	if err != nil {
		return 0, fmt.Errorf("how long ago %q: %w", ago, err)
	}
	return d, nil
}

// nextDay is the next date after now with the day and month given ("30 Nov", "12 NOV").
func nextDay(dayMonth string, now time.Time) (time.Time, error) {
	parts := strings.Fields(dayMonth)
	if len(parts) != 2 || len(parts[1]) < 3 {
		return time.Time{}, fmt.Errorf("a day and month: %q", dayMonth)
	}
	month := strings.ToUpper(parts[1][:1]) + strings.ToLower(parts[1][1:3])
	d, err := time.Parse("2 Jan 2006", fmt.Sprintf("%s %s %d", parts[0], month, now.Year()))
	if err != nil {
		return time.Time{}, err
	}
	if !d.After(now) {
		d = d.AddDate(1, 0, 0)
	}
	return d, nil
}

// profileAssetKey is the site key a profile picture is served under.
func profileAssetKey(p string) string { return networkPhotos + strings.ToLower(path.Base(p)) }

// seedProfileSchool lists the profile sample's school on the School Network as its own school, apart from the
// directory's Riverside: its listing and pictures, its vacancy, its news and its open day. It returns its name.
func (s *seeder) seedProfileSchool(appRoot string, now time.Time) (string, error) {
	var sample struct {
		Profile json.RawMessage `json:"riversideProfile"`
	}
	if err := json.Unmarshal(s.pages.Pages["learner"], &sample); err != nil || len(sample.Profile) == 0 {
		return "", fmt.Errorf("the export has no School Network profile sample: %v", err)
	}
	p, err := profileSchoolFromExport(sample.Profile, now)
	if err != nil {
		return "", err
	}
	assets := map[string]string{profileAssetKey(p.Crest.Path): p.Crest.Path}
	gallery := make([]string, 0, len(p.photos))
	for _, photo := range p.photos {
		assets[profileAssetKey(photo)] = photo
		gallery = append(gallery, profileAssetKey(photo))
	}
	var school int64
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(s.ctx, tx, appRoot, assets); err != nil {
			return err
		}
		if err := tx.QueryRow(s.ctx, `INSERT INTO institutions_institution (name, slug, primary_color, secondary_color, country_code, curriculum_track,
			  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
			VALUES ($1, $2, '#1463F3', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', 'secondary', false, now()) RETURNING id`,
			p.Name, "network-"+p.slug).Scan(&school); err != nil {
			return fmt.Errorf("the school %s: %w", p.Name, err)
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_profiles (school_id, slug, town, district, curricula, levels, stay, mode, programs, facilities, blurb,
			  pass_rate, pass_board, pass_exam, pass_year, pass_source, learners, established, scholarships, requirements,
			  school_type, teachers, crest, gallery, country, verified_at, published_at)
			VALUES ($1, $2, $3, $3, '{UNEB}', $4, $5, 'Physical', $6, '{}', $7, $8, 'UNEB', 'UCE', $9, 'school-published, verified by Maple', $10, $11, false, $12,
			  $13, $14, $15, $16, 'Uganda', $17, $17)`,
			school, p.slug, p.town, p.levels, p.stay, p.programs, p.About.Body, p.passRate, now.Year()-1, p.learners, p.established,
			p.Admissions.Steps, p.Kind, p.teachers, profileAssetKey(p.Crest.Path), gallery, now.AddDate(0, 0, -profileListedDaysAgo)); err != nil {
			return fmt.Errorf("the listing of %s: %w", p.Name, err)
		}
		if len(p.Jobs) == 0 {
			return nil
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO network_vacancies (school_id, title, kind, closes_on, subjects) VALUES ($1, $2, $3, $4, '{Mathematics}')`,
			school, p.Jobs[0].Title, profileVacancyKind, p.vacancyCloses); err != nil {
			return fmt.Errorf("the vacancy at %s: %w", p.Name, err)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return p.Name, s.profileSchoolPosts(p, school, appRoot, now)
}

// profileSchoolPosts are the school's own posts, from an account that can't sign in: its news with the reactions
// it had, and its open day.
func (s *seeder) profileSchoolPosts(p profileSchoolSample, school int64, appRoot string, now time.Time) error {
	admin, err := s.scalar(`INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', 'institution', false, true, false, now(), true, now()) RETURNING id`,
		emailFor(p.Name+" office"), p.Name)
	if err != nil {
		return fmt.Errorf("the account %s posts from: %w", p.Name, err)
	}
	if err := s.member(admin, school, "headteacher"); err != nil {
		return err
	}
	stored := map[string]string{}
	for _, post := range p.Posts {
		files := make([]string, 0, len(post.Media.Images))
		for _, img := range post.Media.Images {
			file, err := assetFile(appRoot, img.Path)
			if err != nil {
				return err
			}
			files = append(files, file)
		}
		id, err := s.netPost(netPost{author: admin, asSchool: school, kind: "post", scope: "public", body: post.Body, images: files, ago: max(post.ago, profileNewsAfter)}, now, stored)
		if err != nil {
			return fmt.Errorf("a post of %s: %w", p.Name, err)
		}
		if err := s.exec(`UPDATE net_posts SET likes_before = $2, comments_before = $3, shares_before = $4 WHERE id = $1`,
			id, post.Reactions, post.Comments, post.Shares); err != nil {
			return fmt.Errorf("a post's reactions: %w", err)
		}
	}
	eat := time.FixedZone("EAT", eatOffsetSeconds)
	for _, e := range p.Events {
		due := time.Date(p.openDay.Year(), p.openDay.Month(), p.openDay.Day(), profileOpenDayHour, 0, 0, 0, eat)
		if _, err := s.netPost(netPost{author: admin, asSchool: school, kind: "event", scope: "public", title: e.Title, body: e.Detail,
			due: &due, ago: profileEventDaysAgo * 24 * time.Hour}, now, stored); err != nil {
			return fmt.Errorf("the event %s: %w", e.Title, err)
		}
	}
	return nil
}
