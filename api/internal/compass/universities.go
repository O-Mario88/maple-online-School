package compass

import (
	"errors"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const pathUniversities = "/api/v1/universities/"

var errNoUniversities = errors.New("no institutions published")

// University is one institution in the University & Programs Directory. Verification is its
// recognition check, separate from each program's accreditation.
type University struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Type         string       `json:"type"`
	Ownership    string       `json:"ownership"`
	Students     int          `json:"students"`
	Faculties    int          `json:"faculties"`
	Town         string       `json:"town"`
	Photo        *string      `json:"photo"`
	Crest        *string      `json:"crest"`
	About        string       `json:"about"`
	Campuses     []string     `json:"campuses"`
	Facilities   []string     `json:"facilities"`
	Verification Verification `json:"verification"`
}

type Verification struct {
	Status string `json:"status"`
	Source string `json:"source"`
	On     string `json:"on"`
}

// Program is one program an institution offers. Fees are a year's, in minor units of Currency.
type Program struct {
	ID             string        `json:"id"`
	UniversityID   string        `json:"university_id"`
	Title          string        `json:"title"`
	Award          string        `json:"award"`
	Faculty        string        `json:"faculty"`
	Campus         string        `json:"campus"`
	Years          string        `json:"years"`
	Mode           string        `json:"mode"`
	Essentials     []string      `json:"essentials"`
	Minimum        string        `json:"minimum"`
	FeesMinor      int64         `json:"fees_minor"`
	Currency       string        `json:"currency"`
	Accreditation  Accreditation `json:"accreditation"`
	Deadline       string        `json:"deadline"`
	ScholarshipIDs []string      `json:"scholarship_ids"`
}

type Accreditation struct {
	Status     string  `json:"status"`
	VerifiedOn *string `json:"verified_on"`
	Evidence   string  `json:"evidence"`
}

// Universities is GET /api/v1/universities/: the directory anyone may read, signed in or not, with
// the scholarships its programs point to and the career events institutions host.
type Universities struct {
	DirectoryHero *string       `json:"directory_hero"`
	Universities  []University  `json:"universities"`
	Programs      []Program     `json:"programs"`
	Scholarships  []Scholarship `json:"scholarships"`
	Events        []Event       `json:"events"`
}

// universitiesOf is the public directory from what Maple wrote, pictures served as URLs. A program
// whose institution isn't listed is left out.
func universitiesOf(d Directory) (Universities, error) {
	if len(d.Universities) == 0 {
		return Universities{}, errNoUniversities
	}
	s := served(d)
	listed := make(map[string]bool, len(s.Universities))
	for _, u := range s.Universities {
		listed[u.ID] = true
	}
	programs := make([]Program, 0, len(s.Programs))
	for _, p := range s.Programs {
		if listed[p.UniversityID] {
			programs = append(programs, p)
		}
	}
	return Universities{DirectoryHero: s.Photos.DirectoryHero, Universities: s.Universities, Programs: programs, Scholarships: s.Scholarships, Events: s.Events}, nil
}

func (h *Handler) universities(w http.ResponseWriter, r *http.Request) {
	d, err := h.directory(r.Context())
	if err != nil {
		failed(w, err)
		return
	}
	out, err := universitiesOf(d)
	if errors.Is(err, errNoUniversities) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "The directory isn't published yet.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
