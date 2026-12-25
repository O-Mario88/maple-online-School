package schoolacademics

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// Import from Template gives a school a place to start from: for each level it teaches that has no grading scale in
// use, Maple's starting scale, and for each level with no competency framework, Maple's starting rubric. Both are
// Maple's own and say so (source "maple"); neither is the curriculum publisher's. A level that already has its own is
// left alone, so the import can be run again and adds nothing twice.

const (
	templatePassMark  = defaultPassMark
	templateScaleKind = "descriptors"
)

// templateBands are Maple's four achievement bands, highest first, covering 0 to 100.
var templateBands = []Band{
	{Label: "4", Min: 80, Max: topScore, Descriptor: "Exceeding"},
	{Label: "3", Min: 65, Max: 79, Descriptor: "Meeting"},
	{Label: "2", Min: 50, Max: 64, Descriptor: "Approaching"},
	{Label: "1", Min: 0, Max: 49, Descriptor: "Beginning"},
}

var (
	templateLevels = []string{"Exceeding", "Meeting", "Approaching", "Beginning"}
	templateUses   = []string{"exercise", "project"}
	templateAreas  = []Area{
		{Name: "Knowledge", Description: "The learner recalls and explains what was taught."},
		{Name: "Skills", Description: "The learner applies it to a task."},
		{Name: "Values", Description: "The learner works with care and with others."},
		{Name: "Communication", Description: "The learner shares the work clearly."},
	}
)

// Imported counts what one import added.
type Imported struct {
	Scales     int `json:"scales"`
	Frameworks int `json:"frameworks"`
}

func (h *Handler) importTemplate(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var out Imported
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		out, err = importTemplate(r.Context(), tx, school)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func importTemplate(ctx context.Context, tx pgx.Tx, school int64) (Imported, error) {
	var out Imported
	grid, err := curriculum.SchoolGrid(ctx, tx, school)
	if err != nil {
		return out, err
	}
	for _, level := range levelsOf(grid) {
		added, err := templateScale(ctx, tx, school, level)
		if err != nil {
			return out, err
		}
		out.Scales += added
		if added, err = templateFramework(ctx, tx, school, level); err != nil {
			return out, err
		}
		out.Frameworks += added
	}
	return out, nil
}

// templateScale adds Maple's starting scale for a level with none in use. It answers how many it added.
func templateScale(ctx context.Context, tx pgx.Tx, school int64, level Level) (int, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
		SELECT $1, $2, $3, $4, $5, true
		WHERE NOT EXISTS (SELECT 1 FROM school_grading_scales WHERE institution_id = $1 AND education_level_id = $2 AND is_active)
		ON CONFLICT DO NOTHING RETURNING id`,
		school, level.ID, fmt.Sprintf("Maple %s Scale", level.Label), templateScaleKind, templatePassMark).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("template scale for %s: %w", level.Label, err)
	}
	return 1, saveBands(ctx, tx, id, templateBands)
}

// templateFramework adds Maple's starting rubric for a level with no framework. It answers how many it added.
func templateFramework(ctx context.Context, tx pgx.Tx, school int64, level Level) (int, error) {
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO school_competency_frameworks (institution_id, education_level_id, name, source, levels, used_for, is_active)
		SELECT $1, $2, $3, 'maple', $4, $5, true
		WHERE NOT EXISTS (SELECT 1 FROM school_competency_frameworks WHERE institution_id = $1 AND education_level_id = $2)
		ON CONFLICT DO NOTHING RETURNING id`,
		school, level.ID, fmt.Sprintf("Maple %s Competency Rubric", level.Label), templateLevels, templateUses).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("template framework for %s: %w", level.Label, err)
	}
	return 1, saveAreas(ctx, tx, id, templateAreas)
}
