package catalogue

import (
	"context"
	"errors"
	"fmt"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// LearnerItem is a catalogue item as a signed-in learner's Explore shows it: the item, its class and the stage of the
// curriculum it belongs to, how big it is, its learners, the day it was added, how far this learner is through it and
// the teacher who set it them (migration 00297).
type LearnerItem struct {
	Item
	ClassLevel string  `json:"class_level"`
	Stage      string  `json:"stage"`
	Size       *int32  `json:"size"`
	Learners   int64   `json:"learners"`
	AddedOn    *string `json:"added_on"` // YYYY-MM-DD
	Progress   float64 `json:"progress"` // 0 to 1
	AssignedBy string  `json:"assigned_by"`
	// The teacher's course it opens; none for Maple's own items.
	TeacherCourse *int64 `json:"teacher_course"`
}

// LearnerCatalogue is the catalogue as one learner sees it: their curriculum's items and those for any curriculum,
// the curricula they study to choose between (docs/global-curriculum.md, G4), and the stages of their curriculum to
// browse, their own first and then those with items in the curriculum's order.
type LearnerCatalogue struct {
	Results   []LearnerItem         `json:"results"`
	Curricula []academic.Curriculum `json:"curricula"`
	Stages    []string              `json:"stages"`
	// The learner's own class (S3); empty with no curriculum yet.
	Class string `json:"class"`
}

// LearnerItems is the catalogue for the curriculum the learner's academic context resolves to; with none yet, only
// what is for any curriculum. A curriculum asked for that isn't theirs is academic.ErrNotYours.
func (s *PostgresStore) LearnerItems(ctx context.Context, learner int64, requested string) (LearnerCatalogue, error) {
	c, err := academic.Resolve(ctx, s.q, learner, requested)
	var curriculum, ownStage int64
	var class string
	switch {
	case errors.Is(err, academic.ErrChooseCurriculum):
	case err != nil:
		return LearnerCatalogue{}, err
	default:
		curriculum, ownStage, class = c.Academic.CurriculumID, c.Academic.EducationLevelID, c.Academic.GradeCode
	}
	rows, err := s.q.LearnerCatalogueItems(ctx, dbgen.LearnerCatalogueItemsParams{Learner: learner, CurriculumID: curriculum})
	if err != nil {
		return LearnerCatalogue{}, fmt.Errorf("learner catalogue: %w", err)
	}
	items := make([]LearnerItem, 0, len(rows))
	for _, r := range rows {
		items = append(items, learnerItem(r))
	}
	stages, err := s.stages(ctx, curriculum, ownStage, items)
	if err != nil {
		return LearnerCatalogue{}, err
	}
	return LearnerCatalogue{Results: items, Curricula: forFirst(c), Stages: stages, Class: class}, nil
}

func learnerItem(r dbgen.LearnerCatalogueItemsRow) LearnerItem {
	it := LearnerItem{
		Item: Item{
			ID: r.ID, Slug: r.Slug, Kind: r.Kind, Title: r.Title, Board: r.Board, Country: r.Country, Level: r.Level,
			Subject: r.Subject, Teacher: r.TeacherName, TeacherPhotoURL: assetURL(r.TeacherPhotoAsset), PhotoURL: assetURL(r.PhotoAsset),
			Meta: r.Meta, Tint: r.Tint, PriceUGX: r.PriceUgx, Popularity: r.Popularity, Rating: r.Rating, Reviews: r.Reviews,
			HasPage: r.HasPage, Curriculum: r.Curriculum,
		},
		ClassLevel: r.ClassLevel, Stage: r.Stage, Learners: r.Learners, Progress: r.Progress, AssignedBy: r.AssignedBy,
	}
	if r.TeacherCourse != 0 {
		it.TeacherCourse = &r.TeacherCourse
	}
	if r.WasUgx.Valid {
		was := r.WasUgx.Int64
		it.WasUGX = &was
	}
	if r.SizeCount.Valid {
		size := r.SizeCount.Int32
		it.Size = &size
	}
	if r.AddedOn.Valid {
		day := r.AddedOn.Time.Format("2006-01-02")
		it.AddedOn = &day
	}
	return it
}

// stages are the curriculum's stages to browse: the learner's own first, then those the items belong to, in the
// curriculum's order.
func (s *PostgresStore) stages(ctx context.Context, curriculum, own int64, items []LearnerItem) ([]string, error) {
	out := []string{}
	if curriculum == 0 {
		return out, nil
	}
	all, err := s.q.LearnerStages(ctx, curriculum)
	if err != nil {
		return nil, fmt.Errorf("learner stages: %w", err)
	}
	used := map[string]bool{}
	for _, it := range items {
		used[it.Stage] = true
	}
	for _, st := range all {
		if st.ID == own {
			out = append([]string{st.Label}, out...)
		} else if used[st.Label] {
			out = append(out, st.Label)
		}
	}
	return out, nil
}

// forFirst is the learner's curricula with the one the context resolved to first.
func forFirst(c academic.Context) []academic.Curriculum {
	out := make([]academic.Curriculum, 0, len(c.Curricula))
	if c.Academic == nil {
		return append(out, c.Curricula...)
	}
	for _, k := range c.Curricula {
		if k.Code == c.Academic.CurriculumCode {
			out = append([]academic.Curriculum{k}, out...)
		} else {
			out = append(out, k)
		}
	}
	return out
}
