package compass

import (
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// contentKey is the site_content row holding the directory Maple writes.
const contentKey = "career-compass"

// Directory is what Maple writes for Career Compass: the careers, scholarships and career events,
// the interest activity's choices, the University & Programs Directory and the page's pictures.
// Pictures are stored as site image keys and served as their URLs. Counselors and communities are
// not part of it yet. Career facts are illustrative until each one cites its source and date.
type Directory struct {
	Photos       Photos        `json:"photos"`
	Tiles        []Tile        `json:"tiles"`
	Areas        []Area        `json:"areas"`
	Options      Options       `json:"options"`
	Careers      []Career      `json:"careers"`
	Scholarships []Scholarship `json:"scholarships"`
	Events       []Event       `json:"events"`
	Universities []University  `json:"universities"`
	Programs     []Program     `json:"programs"`
	Communities  []Community   `json:"communities"`
	// GroupSession is the communities' next live group session; nil when none is planned.
	GroupSession *GroupSession `json:"group_session"`
}

// Community is a moderated career community: learners exploring the same field, with a vetted mentor
// where it has one. Members is the count Maple brought forward, and the learners who joined here are
// added to it when it is served.
type Community struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	Topic          string   `json:"topic"`
	Field          string   `json:"field"`
	Members        int      `json:"members"`
	ActiveThisWeek int      `json:"active_this_week"`
	Created        string   `json:"created"`
	Mentor         *string  `json:"mentor"`
	About          string   `json:"about"`
	Tags           []string `json:"tags"`
	Latest         string   `json:"latest"`
	Photo          *string  `json:"photo"`
	Suggested      bool     `json:"suggested"`
}

// GroupSession is a live session one of the communities holds.
type GroupSession struct {
	ID    string  `json:"id"`
	Title string  `json:"title"`
	Host  string  `json:"host"`
	Date  string  `json:"date"`
	Time  string  `json:"time"`
	Photo *string `json:"photo"`
}

type Photos struct {
	Hero          *string           `json:"hero"`
	HeroPhone     *string           `json:"hero_phone"`
	Assessment    *string           `json:"assessment"`
	InterestsHero *string           `json:"interests_hero"`
	DirectoryHero *string           `json:"directory_hero"`
	Journey       map[string]string `json:"journey"`
	Heroes        map[string]string `json:"heroes"`
	Art           map[string]string `json:"art"`
	Interests     map[string]string `json:"interests"`
}

// Tile is one choice in the interest activity, with its picture.
type Tile struct {
	Key   string  `json:"key"`
	Label string  `json:"label"`
	Photo *string `json:"photo"`
}

type Area struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Icon  string `json:"icon"`
}

// Options are what the interest activity offers to pick from.
type Options struct {
	Interests    []string `json:"interests"`
	Strengths    []string `json:"strengths"`
	Environments []string `json:"environments"`
}

type Pathway struct {
	Level string `json:"level"`
	Title string `json:"title"`
	Years string `json:"years"`
}

// Market is a labour-market note with where it comes from and when.
type Market struct {
	Note   string `json:"note"`
	Source string `json:"source"`
	Date   string `json:"date"`
}

type Advice struct {
	By   string `json:"by"`
	Text string `json:"text"`
}

type Career struct {
	ID               string    `json:"id"`
	Title            string    `json:"title"`
	Field            string    `json:"field"`
	Area             string    `json:"area"`
	Photo            *string   `json:"photo"`
	Icon             string    `json:"icon"`
	Overview         string    `json:"overview"`
	Responsibilities []string  `json:"responsibilities"`
	Interests        []string  `json:"interests"`
	Strengths        []string  `json:"strengths"`
	Environments     []string  `json:"environments"`
	Essentials       []string  `json:"essentials"`
	OLevel           string    `json:"o_level"`
	Pathways         []Pathway `json:"pathways"`
	Progression      []string  `json:"progression"`
	Related          []string  `json:"related"`
	// ProgramIDs are the programs in the directory that lead to this career.
	ProgramIDs []string `json:"program_ids"`
	Market     Market   `json:"market"`
	Advice     Advice   `json:"advice"`
}

type Scholarship struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Provider    string `json:"provider"`
	Amount      string `json:"amount"`
	Type        string `json:"type"`
	Eligibility string `json:"eligibility"`
	Deadline    string `json:"deadline"`
	Level       string `json:"level"`
	Area        string `json:"area"`
	Icon        string `json:"icon"`
	Tint        string `json:"tint"`
	Color       string `json:"color"`
}

// Event is a career event. A sponsored one always says so.
type Event struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Host      string   `json:"host"`
	HostKind  string   `json:"host_kind"`
	When      string   `json:"when"`
	Date      string   `json:"date"`
	Time      string   `json:"time"`
	Place     string   `json:"place"`
	Format    string   `json:"format"`
	Kind      string   `json:"kind"`
	Area      *string  `json:"area"`
	Levels    []string `json:"levels"`
	About     string   `json:"about"`
	Photo     *string  `json:"photo"`
	Sponsored bool     `json:"sponsored"`
}

func url(key *string) *string {
	if key == nil || *key == "" {
		return nil
	}
	u := site.AssetURL(*key)
	return &u
}

func urls(keys map[string]string) map[string]string {
	out := make(map[string]string, len(keys))
	for k, v := range keys {
		out[k] = site.AssetURL(v)
	}
	return out
}

// served is the directory with its picture keys turned into the URLs they are served at.
func served(d Directory) Directory {
	out := d
	out.Photos = Photos{
		Hero: url(d.Photos.Hero), HeroPhone: url(d.Photos.HeroPhone), Assessment: url(d.Photos.Assessment),
		InterestsHero: url(d.Photos.InterestsHero), DirectoryHero: url(d.Photos.DirectoryHero),
		Journey: urls(d.Photos.Journey), Heroes: urls(d.Photos.Heroes), Art: urls(d.Photos.Art), Interests: urls(d.Photos.Interests),
	}
	out.Tiles = make([]Tile, len(d.Tiles))
	for i, t := range d.Tiles {
		out.Tiles[i] = Tile{Key: t.Key, Label: t.Label, Photo: url(t.Photo)}
	}
	out.Careers = make([]Career, len(d.Careers))
	for i, c := range d.Careers {
		c.Photo, c.ProgramIDs = url(c.Photo), orEmpty(c.ProgramIDs)
		out.Careers[i] = c
	}
	out.Events = make([]Event, len(d.Events))
	for i, e := range d.Events {
		e.Photo = url(e.Photo)
		out.Events[i] = e
	}
	out.Universities = make([]University, len(d.Universities))
	for i, u := range d.Universities {
		u.Photo, u.Crest = url(u.Photo), url(u.Crest)
		out.Universities[i] = u
	}
	out.Programs = append([]Program{}, d.Programs...)
	out.Communities = make([]Community, len(d.Communities))
	for i, c := range d.Communities {
		c.Photo, c.Tags = url(c.Photo), orEmpty(c.Tags)
		out.Communities[i] = c
	}
	if d.GroupSession != nil {
		gs := *d.GroupSession
		gs.Photo = url(gs.Photo)
		out.GroupSession = &gs
	}
	return out
}
