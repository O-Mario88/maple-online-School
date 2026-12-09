package command

// Maple Command's Global Curriculum & Living Past-Paper Master Taxonomies: the shared curriculum templates (frameworks)
// schools and teachers clone from, each with its subjects, published versions and the schools' own copies. What the
// records can't show yet (subjects not loaded, copies made before Maple kept them, the tiles' totals from before) is
// brought forward (maple_brought_forward, page "curricula").

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	curriculaPath        = "/api/v1/command/curricula/"
	curriculaForwardPage = "curricula"
)

type FrameworkSubject struct {
	ID        int64    `json:"id"`
	Name      string   `json:"name"`
	Category  string   `json:"category"`
	Levels    string   `json:"levels"`
	Resources int32    `json:"resources"`
	Papers    int32    `json:"papers"`
	About     string   `json:"about"`
	Topics    []string `json:"topics"`
	// Schools and Teachers are known for some subjects only.
	Schools  *int32 `json:"schools"`
	Teachers *int32 `json:"teachers"`
}

type FrameworkVersion struct {
	Version     int32  `json:"version"`
	PublishedOn string `json:"published_on"`
	PublishedBy string `json:"published_by"`
	Note        string `json:"note"`
}

type CurriculumFramework struct {
	Code        string             `json:"code"`
	Short       string             `json:"short"`
	Name        string             `json:"name"`
	Board       string             `json:"board"`
	Crest       *string            `json:"crest"`
	Subjects    int64              `json:"subjects"`
	Grades      int32              `json:"grades"`
	GradeRange  string             `json:"grade_range"`
	Schools     int32              `json:"schools"`
	Teachers    int32              `json:"teachers"`
	Papers      int32              `json:"papers"`
	PaperYears  string             `json:"paper_years"`
	Region      string             `json:"region"`
	Description string             `json:"description"`
	Version     int32              `json:"version"`
	Clones      int64              `json:"clones"`
	Active      bool               `json:"active"`
	SubjectList []FrameworkSubject `json:"subject_list"`
	Versions    []FrameworkVersion `json:"versions"`
}

type CurriculaFigures struct {
	Frameworks   int64 `json:"frameworks"`
	Subjects     int64 `json:"subjects"`
	GradeNodes   int64 `json:"grade_nodes"`
	Papers       int64 `json:"papers"`
	SchoolsUsing int64 `json:"schools_using"`
}

type CurriculaChanges struct {
	// SchoolsUsing is the change in schools using the templates since last term, in percent.
	SchoolsUsing int64 `json:"schools_using"`
}

type CurriculaPage struct {
	AsOf       string                `json:"as_of"`
	Frameworks []CurriculumFramework `json:"frameworks"`
	Figures    CurriculaFigures      `json:"figures"`
	Changes    CurriculaChanges      `json:"changes"`
}

func (h *Handler) curricula(w http.ResponseWriter, r *http.Request) {
	page, err := curriculaOf(r.Context(), dbgen.New(h.pool))
	if err != nil {
		fail(w, "curricula", err)
		return
	}
	page.AsOf = h.now().In(eat).Format(time.DateOnly)
	httpx.WriteJSON(w, http.StatusOK, page)
}

// RecordedCurricula is the page from the records alone, with nothing brought forward: what the seeder subtracts.
func RecordedCurricula(ctx context.Context, db dbgen.DBTX) (CurriculaPage, error) {
	return curriculaWith(ctx, dbgen.New(db), forwardOf{})
}

func curriculaOf(ctx context.Context, q *dbgen.Queries) (CurriculaPage, error) {
	fwd, err := q.MapleBroughtForward(ctx, curriculaForwardPage)
	if err != nil {
		return CurriculaPage{}, fmt.Errorf("brought forward: %w", err)
	}
	return curriculaWith(ctx, q, forwardFrom(fwd))
}

func curriculaWith(ctx context.Context, q *dbgen.Queries, forward forwardOf) (CurriculaPage, error) {
	rows, err := q.CurriculumFrameworks(ctx)
	if err != nil {
		return CurriculaPage{}, fmt.Errorf("frameworks: %w", err)
	}
	subjects, err := q.FrameworkSubjects(ctx)
	if err != nil {
		return CurriculaPage{}, fmt.Errorf("subjects: %w", err)
	}
	versions, err := q.FrameworkVersions(ctx)
	if err != nil {
		return CurriculaPage{}, fmt.Errorf("versions: %w", err)
	}
	subjectsOf := map[int64][]FrameworkSubject{}
	for _, s := range subjects {
		subjectsOf[s.FrameworkID] = append(subjectsOf[s.FrameworkID], subjectOf(s))
	}
	versionsOf := map[int64][]FrameworkVersion{}
	for _, v := range versions {
		versionsOf[v.FrameworkID] = append(versionsOf[v.FrameworkID], FrameworkVersion{
			Version: v.Version, PublishedOn: v.PublishedOn.Time.Format(time.DateOnly), PublishedBy: v.PublishedBy, Note: v.Note,
		})
	}
	page := CurriculaPage{
		Frameworks: make([]CurriculumFramework, 0, len(rows)),
		Figures: CurriculaFigures{
			Subjects: forward.get("subjects", allPeriods) + int64(len(subjects)), GradeNodes: forward.get("grade_nodes", allPeriods),
			SchoolsUsing: forward.get("schools_using", allPeriods),
		},
		Changes: CurriculaChanges{SchoolsUsing: forward.get("change:schools_using", allPeriods)},
	}
	for _, f := range rows {
		out := frameworkOf(f, forward)
		out.SubjectList = orEmpty(subjectsOf[f.ID])
		out.Versions = orEmpty(versionsOf[f.ID])
		page.Frameworks = append(page.Frameworks, out)
		page.Figures.Papers += int64(f.Papers)
		page.Figures.SchoolsUsing += int64(f.Clones)
		if f.Active {
			page.Figures.Frameworks++
		}
	}
	return page, nil
}

func frameworkOf(f dbgen.CurriculumFrameworksRow, forward forwardOf) CurriculumFramework {
	var crest *string
	if f.CrestKey != "" && site.ValidAssetKey(f.CrestKey) {
		u := site.AssetURL(f.CrestKey)
		crest = &u
	}
	return CurriculumFramework{
		Code: f.Code, Short: f.Short, Name: f.Name, Board: f.Board, Crest: crest,
		Subjects: int64(f.Subjects) + forward.get("subjects:"+f.Code, allPeriods), Grades: f.Grades, GradeRange: f.GradeRange,
		Schools: f.Schools, Teachers: f.Teachers, Papers: f.Papers, PaperYears: f.PaperYears, Region: f.Region,
		Description: f.Description, Version: f.Version, Clones: int64(f.Clones) + forward.get("clones:"+f.Code, allPeriods),
		Active: f.Active,
	}
}

func subjectOf(s dbgen.FrameworkSubjectsRow) FrameworkSubject {
	out := FrameworkSubject{
		ID: s.ID, Name: s.Name, Category: s.Category, Levels: s.Levels, Resources: s.Resources, Papers: s.Papers,
		About: s.About, Topics: orEmpty(s.Topics),
	}
	if s.Schools.Valid {
		out.Schools = &s.Schools.Int32
	}
	if s.Teachers.Valid {
		out.Teachers = &s.Teachers.Int32
	}
	return out
}

// orEmpty answers an empty list, not null, when there is nothing.
func orEmpty[T any](list []T) []T {
	if list == nil {
		return []T{}
	}
	return list
}
