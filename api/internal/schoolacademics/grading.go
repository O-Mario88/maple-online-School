package schoolacademics

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Grading scales and competency frameworks. A scale's pass mark is the school's ordinary pass mark; Maple's mastery
// threshold is a separate rule the page shows beside it and a school can't change here. A framework says whose it
// is (ncdc, maple or school), so Maple's own adaptations are never shown as the curriculum publisher's.

const (
	clearTermBreaks      = `DELETE FROM school_term_breaks WHERE term_id = $1`
	clearScaleBands      = `DELETE FROM school_grading_bands WHERE scale_id = $1`
	clearFrameworkAreas  = `DELETE FROM school_competency_areas WHERE framework_id = $1`
	maxBands             = 12
	maxAreas             = 12
	maxFrameworkLevels   = 8
	defaultPassMark      = 50
	topScore             = 100
	maxLabel, maxDescrip = 12, 60
)

var (
	scaleKinds       = []string{"percentage", "divisions", "letters", "descriptors"}
	frameworkSources = []string{"ncdc", "maple", "school"}
	frameworkUses    = []string{"activity_of_integration", "practical", "project", "exercise"}
)

func scales(ctx context.Context, db dbgen.DBTX, school int64) ([]Scale, error) {
	rows, err := db.Query(ctx, `SELECT s.id, s.name, s.kind, s.education_level_id, COALESCE(l.name, ''), s.pass_mark, s.is_active
		FROM school_grading_scales s LEFT JOIN curriculum_educationlevel l ON l.id = s.education_level_id
		WHERE s.institution_id = $1 ORDER BY s.education_level_id NULLS LAST, s.is_active DESC, s.name`, school)
	if err != nil {
		return nil, fmt.Errorf("scales: %w", err)
	}
	defer rows.Close()
	out := []Scale{}
	ids := []int64{}
	for rows.Next() {
		s := Scale{Bands: []Band{}}
		if err := rows.Scan(&s.ID, &s.Name, &s.Kind, &s.LevelID, &s.Level, &s.PassMark, &s.IsActive); err != nil {
			return nil, fmt.Errorf("scale: %w", err)
		}
		s.Level = levelLabel(s.Level)
		out, ids = append(out, s), append(ids, s.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	bands, err := db.Query(ctx, `SELECT scale_id, label, min_score, max_score, descriptor FROM school_grading_bands
		WHERE scale_id = ANY($1) ORDER BY scale_id, position`, ids)
	if err != nil {
		return nil, fmt.Errorf("bands: %w", err)
	}
	defer bands.Close()
	for bands.Next() {
		var scale int64
		var b Band
		if err := bands.Scan(&scale, &b.Label, &b.Min, &b.Max, &b.Descriptor); err != nil {
			return nil, fmt.Errorf("band: %w", err)
		}
		if i := slices.IndexFunc(out, func(s Scale) bool { return s.ID == scale }); i >= 0 {
			out[i].Bands = append(out[i].Bands, b)
		}
	}
	return out, bands.Err()
}

type scaleInput struct {
	Name     *string `json:"name"`
	Kind     *string `json:"kind"`
	LevelID  *int64  `json:"level_id"`
	PassMark *int    `json:"pass_mark"`
	IsActive *bool   `json:"is_active"`
	Bands    *[]Band `json:"bands"`
}

// checkBands tidies a scale's bands and checks they cover 0 to 100, each mark once. They are kept highest first.
func checkBands(in []Band) ([]Band, error) {
	if len(in) == 0 || len(in) > maxBands {
		return nil, invalid("A scale has 1 to %d bands.", maxBands)
	}
	bands := slices.Clone(in)
	for i, b := range bands {
		b.Label, b.Descriptor = strings.TrimSpace(b.Label), strings.Join(strings.Fields(b.Descriptor), " ")
		if b.Label == "" || len(b.Label) > maxLabel || len(b.Descriptor) > maxDescrip {
			return nil, invalid("Each band needs a label of up to %d characters and a description of up to %d.", maxLabel, maxDescrip)
		}
		if b.Min < 0 || b.Max > topScore || b.Min > b.Max {
			return nil, invalid("%s runs from a lower mark to a higher one, within 0 to 100.", b.Label)
		}
		bands[i] = b
	}
	slices.SortFunc(bands, func(a, b Band) int { return cmp.Compare(b.Min, a.Min) })
	next := topScore
	for _, b := range bands {
		if b.Max != next {
			return nil, invalid("%s", "Bands must cover 0 to 100 with no gap and no overlap.")
		}
		next = b.Min - 1
	}
	if next != -1 {
		return nil, invalid("%s", "Bands must cover 0 to 100 with no gap and no overlap.")
	}
	return bands, nil
}

// checkLevel checks an education level is one the school teaches.
func checkLevel(ctx context.Context, tx pgx.Tx, school int64, level *int64) error {
	if level == nil {
		return nil
	}
	grid, err := curriculum.SchoolGrid(ctx, tx, school)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(grid, func(c curriculum.GridClass) bool { return c.LevelID == *level }) {
		return invalid("%s", "Choose a level your school teaches.")
	}
	return nil
}

func (in scaleInput) check() error {
	switch {
	case in.Kind != nil && !slices.Contains(scaleKinds, *in.Kind):
		return invalid("%s", "A scale is percentages, divisions, letter grades or descriptors.")
	case in.PassMark != nil && (*in.PassMark < 0 || *in.PassMark > topScore):
		return invalid("%s", "The pass mark is 0 to 100.")
	}
	return nil
}

// retireOtherScales takes the level's other scales out of use, since one scale is in use per level.
func retireOtherScales(ctx context.Context, tx pgx.Tx, school, keep int64, level *int64) error {
	if _, err := tx.Exec(ctx, `UPDATE school_grading_scales SET is_active = false
		WHERE institution_id = $1 AND id <> $2 AND is_active AND education_level_id IS NOT DISTINCT FROM $3`, school, keep, level); err != nil {
		return fmt.Errorf("retire scales: %w", err)
	}
	return nil
}

func saveBands(ctx context.Context, tx pgx.Tx, scale int64, bands []Band) error {
	if _, err := tx.Exec(ctx, clearScaleBands, scale); err != nil {
		return fmt.Errorf("clear bands: %w", err)
	}
	for i, b := range bands {
		if _, err := tx.Exec(ctx, `INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score, descriptor)
			VALUES ($1, $2, $3, $4, $5, $6)`, scale, i, b.Label, b.Min, b.Max, b.Descriptor); err != nil {
			return fmt.Errorf("add band: %w", err)
		}
	}
	return nil
}

func (h *Handler) addScale(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	var in scaleInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	name, err := cleanName(deref(in.Name), "the scale", 80)
	if err != nil {
		return 0, err
	}
	if in.Kind == nil || in.Bands == nil {
		return 0, invalid("%s", "A scale needs its type and its bands.")
	}
	if err := in.check(); err != nil {
		return 0, err
	}
	bands, err := checkBands(*in.Bands)
	if err != nil {
		return 0, err
	}
	if err := checkLevel(ctx, tx, school, in.LevelID); err != nil {
		return 0, err
	}
	active := in.IsActive == nil || *in.IsActive
	if active {
		if err := retireOtherScales(ctx, tx, school, 0, in.LevelID); err != nil {
			return 0, err
		}
	}
	pass := defaultPassMark
	if in.PassMark != nil {
		pass = *in.PassMark
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`, school, in.LevelID, name, *in.Kind, pass, active).Scan(&id)
	if isUnique(err) {
		return 0, duplicate("This school already has a scale with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("add scale: %w", err)
	}
	return id, saveBands(ctx, tx, id, bands)
}

func (h *Handler) editScale(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	id := positive(chi.URLParam(r, "id"))
	var in scaleInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	if err := in.check(); err != nil {
		return 0, err
	}
	var level *int64
	err := tx.QueryRow(ctx, `SELECT education_level_id FROM school_grading_scales WHERE id = $1 AND institution_id = $2 FOR UPDATE`, id, school).Scan(&level)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("scale: %w", err)
	}
	if in.Name != nil {
		name, err := cleanName(*in.Name, "the scale", 80)
		if err != nil {
			return 0, err
		}
		in.Name = &name
	}
	if in.LevelID != nil {
		if err := checkLevel(ctx, tx, school, in.LevelID); err != nil {
			return 0, err
		}
		level = in.LevelID
	}
	if in.Bands != nil {
		bands, err := checkBands(*in.Bands)
		if err != nil {
			return 0, err
		}
		if err := saveBands(ctx, tx, id, bands); err != nil {
			return 0, err
		}
	}
	if in.IsActive != nil && *in.IsActive {
		if err := retireOtherScales(ctx, tx, school, id, level); err != nil {
			return 0, err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE school_grading_scales SET name = COALESCE($2, name), kind = COALESCE($3, kind),
		  education_level_id = $4, pass_mark = COALESCE($5, pass_mark), is_active = COALESCE($6, is_active) WHERE id = $1`,
		id, in.Name, in.Kind, level, in.PassMark, in.IsActive)
	if isUnique(err) {
		return 0, duplicate("This school already has a scale with that name, or another scale in use for that level.")
	}
	if err != nil {
		return 0, fmt.Errorf("edit scale: %w", err)
	}
	return id, nil
}

func frameworks(ctx context.Context, db dbgen.DBTX, school int64) ([]Framework, error) {
	rows, err := db.Query(ctx, `SELECT f.id, f.name, f.source, f.education_level_id, COALESCE(l.name, ''), f.levels, f.used_for, f.is_active
		FROM school_competency_frameworks f LEFT JOIN curriculum_educationlevel l ON l.id = f.education_level_id
		WHERE f.institution_id = $1 ORDER BY f.is_active DESC, f.name`, school)
	if err != nil {
		return nil, fmt.Errorf("frameworks: %w", err)
	}
	defer rows.Close()
	out := []Framework{}
	ids := []int64{}
	for rows.Next() {
		f := Framework{Areas: []Area{}}
		if err := rows.Scan(&f.ID, &f.Name, &f.Source, &f.LevelID, &f.Level, &f.Levels, &f.UsedFor, &f.IsActive); err != nil {
			return nil, fmt.Errorf("framework: %w", err)
		}
		f.Level = levelLabel(f.Level)
		out, ids = append(out, f), append(ids, f.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	areas, err := db.Query(ctx, `SELECT framework_id, name, description FROM school_competency_areas
		WHERE framework_id = ANY($1) ORDER BY framework_id, position`, ids)
	if err != nil {
		return nil, fmt.Errorf("areas: %w", err)
	}
	defer areas.Close()
	for areas.Next() {
		var framework int64
		var a Area
		if err := areas.Scan(&framework, &a.Name, &a.Description); err != nil {
			return nil, fmt.Errorf("area: %w", err)
		}
		if i := slices.IndexFunc(out, func(f Framework) bool { return f.ID == framework }); i >= 0 {
			out[i].Areas = append(out[i].Areas, a)
		}
	}
	return out, areas.Err()
}

type frameworkInput struct {
	Name     *string   `json:"name"`
	Source   *string   `json:"source"`
	LevelID  *int64    `json:"level_id"`
	Levels   *[]string `json:"levels"`
	UsedFor  *[]string `json:"used_for"`
	IsActive *bool     `json:"is_active"`
	Areas    *[]Area   `json:"areas"`
}

// tidy trims the framework's lists and checks them.
func (in *frameworkInput) tidy() error {
	if in.Source != nil && !slices.Contains(frameworkSources, *in.Source) {
		return invalid("%s", "A framework is the curriculum's (NCDC), Maple's adaptation or the school's own.")
	}
	if in.Levels != nil {
		levels := []string{}
		for _, l := range *in.Levels {
			if l = strings.Join(strings.Fields(l), " "); l != "" {
				levels = append(levels, l)
			}
		}
		if len(levels) < 2 || len(levels) > maxFrameworkLevels || slices.ContainsFunc(levels, func(l string) bool { return len(l) > 40 }) {
			return invalid("A framework has 2 to %d achievement levels, each up to 40 characters.", maxFrameworkLevels)
		}
		in.Levels = &levels
	}
	if in.UsedFor != nil {
		for _, u := range *in.UsedFor {
			if !slices.Contains(frameworkUses, u) {
				return invalid("%s", "A framework marks Activities of Integration, practicals, projects or exercises.")
			}
		}
		used := slices.Compact(slices.Sorted(slices.Values(*in.UsedFor)))
		in.UsedFor = &used
	}
	if in.Areas != nil {
		areas := slices.Clone(*in.Areas)
		if len(areas) == 0 || len(areas) > maxAreas {
			return invalid("A framework has 1 to %d competency areas.", maxAreas)
		}
		for i, a := range areas {
			a.Name, a.Description = strings.Join(strings.Fields(a.Name), " "), strings.TrimSpace(a.Description)
			if a.Name == "" || len(a.Name) > 60 || len(a.Description) > 300 {
				return invalid("%s", "Each area needs a name of up to 60 characters; its description runs to 300.")
			}
			areas[i] = a
		}
		in.Areas = &areas
	}
	return nil
}

func saveAreas(ctx context.Context, tx pgx.Tx, framework int64, areas []Area) error {
	if _, err := tx.Exec(ctx, clearFrameworkAreas, framework); err != nil {
		return fmt.Errorf("clear areas: %w", err)
	}
	for i, a := range areas {
		if _, err := tx.Exec(ctx, `INSERT INTO school_competency_areas (framework_id, position, name, description) VALUES ($1, $2, $3, $4)`,
			framework, i, a.Name, a.Description); err != nil {
			return fmt.Errorf("add area: %w", err)
		}
	}
	return nil
}

func (h *Handler) addFramework(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	var in frameworkInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	name, err := cleanName(deref(in.Name), "the framework", 80)
	if err != nil {
		return 0, err
	}
	if in.Source == nil || in.Levels == nil || in.Areas == nil {
		return 0, invalid("%s", "A framework needs whose it is, its achievement levels and at least one competency area.")
	}
	if err := in.tidy(); err != nil {
		return 0, err
	}
	if err := checkLevel(ctx, tx, school, in.LevelID); err != nil {
		return 0, err
	}
	used := []string{}
	if in.UsedFor != nil {
		used = *in.UsedFor
	}
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO school_competency_frameworks (institution_id, education_level_id, name, source, levels, used_for, is_active)
		VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, true)) RETURNING id`, school, in.LevelID, name, *in.Source, *in.Levels, used, in.IsActive).Scan(&id)
	if isUnique(err) {
		return 0, duplicate("This school already has a framework with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("add framework: %w", err)
	}
	return id, saveAreas(ctx, tx, id, *in.Areas)
}

func (h *Handler) editFramework(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	id := positive(chi.URLParam(r, "id"))
	var in frameworkInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	if err := in.tidy(); err != nil {
		return 0, err
	}
	if in.Name != nil {
		name, err := cleanName(*in.Name, "the framework", 80)
		if err != nil {
			return 0, err
		}
		in.Name = &name
	}
	if err := checkLevel(ctx, tx, school, in.LevelID); err != nil {
		return 0, err
	}
	tag, err := tx.Exec(ctx, `UPDATE school_competency_frameworks SET name = COALESCE($3, name), source = COALESCE($4, source),
		  education_level_id = COALESCE($5, education_level_id), levels = COALESCE($6, levels), used_for = COALESCE($7, used_for),
		  is_active = COALESCE($8, is_active)
		WHERE id = $1 AND institution_id = $2`, id, school, in.Name, in.Source, in.LevelID, in.Levels, in.UsedFor, in.IsActive)
	if isUnique(err) {
		return 0, duplicate("This school already has a framework with that name.")
	}
	if err != nil {
		return 0, fmt.Errorf("edit framework: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return 0, errNotFound
	}
	if in.Areas != nil {
		return id, saveAreas(ctx, tx, id, *in.Areas)
	}
	return id, nil
}
