package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/compass"
)

// The design's Career Compass (learner.careerCompass, /learn/careers): its careers, scholarships and
// events, universities and programs become the directory Maple writes (site_content "career-compass"),
// its pictures (institutions' photos and crests included) site images under careers/, and the sample
// learner's answers, saves, steps and event sign-ups the design learner's own (learner_compass). Its
// moderated communities and their next group session join the directory, each community's member count
// as the figure brought forward. Counsellors are seeded with counselling (counselling.go).

type sampleCareer struct {
	compass.Career
	Photo      *assetRef `json:"photo"`
	OLevel     string    `json:"oLevel"`
	ProgramIDs []string  `json:"programIds"`
}

type sampleCommunity struct {
	compass.Community
	ActiveThisWeek int       `json:"activeThisWeek"`
	Photo          *assetRef `json:"photo"`
}

type sampleGroupSession struct {
	compass.GroupSession
	Photo *assetRef `json:"photo"`
}

type sampleEvent struct {
	compass.Event
	Photo    *assetRef `json:"photo"`
	HostKind string    `json:"hostKind"`
}

type sampleUniversity struct {
	compass.University
	Photo *assetRef `json:"photo"`
	Crest *assetRef `json:"crest"`
}

type sampleProgram struct {
	compass.Program
	UniversityID   string   `json:"universityId"`
	FeesUGX        int64    `json:"feesUGX"`
	ScholarshipIDs []string `json:"scholarshipIds"`
	Accreditation  struct {
		Status     string  `json:"status"`
		VerifiedOn *string `json:"verifiedOn"`
		Evidence   string  `json:"evidence"`
	} `json:"accreditation"`
}

// ugxMinor is how many minor units the API counts in a shilling.
const ugxMinor = 100

type exportedCompass struct {
	Photos struct {
		Hero          *assetRef           `json:"hero"`
		HeroPhone     *assetRef           `json:"heroPhone"`
		Assessment    *assetRef           `json:"assessment"`
		InterestsHero *assetRef           `json:"interestsHero"`
		DirectoryHero *assetRef           `json:"directoryHero"`
		Journey       map[string]assetRef `json:"journey"`
		Heroes        map[string]assetRef `json:"heroes"`
		Art           map[string]assetRef `json:"art"`
		Interests     map[string]assetRef `json:"interests"`
	} `json:"photos"`
	Tiles []struct {
		Key   string    `json:"key"`
		Label string    `json:"label"`
		Photo *assetRef `json:"photo"`
	} `json:"tiles"`
	Areas        []compass.Area        `json:"areas"`
	Options      compass.Options       `json:"options"`
	Careers      []sampleCareer        `json:"careers"`
	Scholarships []compass.Scholarship `json:"scholarships"`
	Events       []sampleEvent         `json:"events"`
	Universities []sampleUniversity    `json:"universities"`
	Programs     []sampleProgram       `json:"programs"`
	Communities  []sampleCommunity     `json:"communities"`
	GroupSession *sampleGroupSession   `json:"groupSession"`
	Answers      compass.Answers       `json:"answers"`
	Preferences  map[string]int        `json:"preferences"`
	Saved        struct {
		Careers          []string `json:"careers"`
		Scholarships     []string `json:"scholarships"`
		ScholarshipPlans []string `json:"scholarshipPlans"`
		Programs         []string `json:"programs"`
		Communities      []string `json:"communities"`
	} `json:"saved"`
	Viewed        []string          `json:"viewed"`
	Actions       []compass.Action  `json:"actions"`
	Registrations map[string]string `json:"registrations"`
}

// compassSeed is what the sample becomes: the directory (pictures as site keys), the design
// learner's own Career Compass, and every picture to store (site key → image path in the app).
type compassSeed struct {
	directory compass.Directory
	mine      compass.Mine
	assets    map[string]string
}

// careerKey is the site image key for a sample picture: "src/mock/images/cc-hero.png" → "careers/cc-hero.png".
func careerKey(p string) string { return "careers/" + strings.ToLower(path.Base(p)) }

func compassFromExport(raw json.RawMessage) (compassSeed, error) {
	var s exportedCompass
	if err := json.Unmarshal(raw, &s); err != nil {
		return compassSeed{}, fmt.Errorf("read the sample Career Compass: %w", err)
	}
	if len(s.Careers) == 0 {
		return compassSeed{}, errors.New("the sample Career Compass has no careers")
	}
	out := compassSeed{assets: map[string]string{}}
	picture := func(a *assetRef) *string {
		if a == nil || a.Path == "" {
			return nil
		}
		key := careerKey(a.Path)
		out.assets[key] = a.Path
		return &key
	}
	pictures := func(refs map[string]assetRef) map[string]string {
		keys := make(map[string]string, len(refs))
		for name, a := range refs {
			keys[name] = *picture(&a)
		}
		return keys
	}
	d := compass.Directory{
		Photos: compass.Photos{
			Hero: picture(s.Photos.Hero), HeroPhone: picture(s.Photos.HeroPhone), Assessment: picture(s.Photos.Assessment),
			InterestsHero: picture(s.Photos.InterestsHero), DirectoryHero: picture(s.Photos.DirectoryHero),
			Journey: pictures(s.Photos.Journey), Heroes: pictures(s.Photos.Heroes), Art: pictures(s.Photos.Art),
			Interests: pictures(s.Photos.Interests),
		},
		Areas: s.Areas, Options: s.Options, Scholarships: s.Scholarships,
	}
	for _, t := range s.Tiles {
		d.Tiles = append(d.Tiles, compass.Tile{Key: t.Key, Label: t.Label, Photo: picture(t.Photo)})
	}
	for _, c := range s.Careers {
		career := c.Career
		career.OLevel, career.Photo, career.ProgramIDs = c.OLevel, picture(c.Photo), c.ProgramIDs
		d.Careers = append(d.Careers, career)
	}
	for _, e := range s.Events {
		event := e.Event
		event.HostKind, event.Photo = e.HostKind, picture(e.Photo)
		d.Events = append(d.Events, event)
	}
	listed := map[string]bool{}
	for _, u := range s.Universities {
		uni := u.University
		uni.Photo, uni.Crest = picture(u.Photo), picture(u.Crest)
		d.Universities = append(d.Universities, uni)
		listed[uni.ID] = true
	}
	for _, sp := range s.Programs {
		if !listed[sp.UniversityID] {
			return compassSeed{}, fmt.Errorf("the sample program %s is at %q, which the sample doesn't list", sp.ID, sp.UniversityID)
		}
		p := sp.Program
		p.UniversityID, p.FeesMinor, p.Currency, p.ScholarshipIDs = sp.UniversityID, sp.FeesUGX*ugxMinor, "UGX", sp.ScholarshipIDs
		p.Accreditation = compass.Accreditation{Status: sp.Accreditation.Status, VerifiedOn: sp.Accreditation.VerifiedOn, Evidence: sp.Accreditation.Evidence}
		d.Programs = append(d.Programs, p)
	}
	for _, c := range s.Communities {
		g := c.Community
		g.ActiveThisWeek, g.Photo = c.ActiveThisWeek, picture(c.Photo)
		d.Communities = append(d.Communities, g)
	}
	if s.GroupSession != nil {
		gs := s.GroupSession.GroupSession
		gs.Photo = picture(s.GroupSession.Photo)
		d.GroupSession = &gs
	}
	m := compass.Mine{
		Answers: s.Answers, Preferences: s.Preferences, SavedCareers: s.Saved.Careers, SavedScholarships: s.Saved.Scholarships,
		ScholarshipPlans: s.Saved.ScholarshipPlans, SavedPrograms: s.Saved.Programs, Communities: s.Saved.Communities,
		Viewed: s.Viewed, Actions: s.Actions, Registrations: s.Registrations,
	}
	if problem := compass.Check(m, d); problem != "" {
		return compassSeed{}, fmt.Errorf("the sample learner's Career Compass doesn't fit the sample directory: %s", problem)
	}
	out.directory, out.mine = d, m
	return out, nil
}

// seedCompass stores the sample's Career Compass and gives it to the design learner; it returns how
// many careers the directory holds.
func seedCompass(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string) (int, error) {
	var learner struct {
		CareerCompass json.RawMessage `json:"careerCompass"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.CareerCompass) == 0 {
		return 0, fmt.Errorf("the export has no sample Career Compass: %v", err)
	}
	s, err := compassFromExport(learner.CareerCompass)
	if err != nil {
		return 0, err
	}
	directory, err := json.Marshal(s.directory)
	if err != nil {
		return 0, fmt.Errorf("Career Compass directory: %w", err)
	}
	mine, err := json.Marshal(s.mine)
	if err != nil {
		return 0, fmt.Errorf("the design learner's Career Compass: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, s.assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('career-compass', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, directory); err != nil {
			return fmt.Errorf("Career Compass directory: %w", err)
		}
		tag, err := tx.Exec(ctx, `INSERT INTO learner_compass (account_id, state)
			SELECT id, $2 FROM accounts_user WHERE email = $1
			ON CONFLICT (account_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`, learnerEmail, mine)
		if err != nil {
			return fmt.Errorf("the design learner's Career Compass: %w", err)
		}
		if tag.RowsAffected() != 1 {
			return fmt.Errorf("no design learner %s", learnerEmail)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(s.directory.Careers), nil
}
