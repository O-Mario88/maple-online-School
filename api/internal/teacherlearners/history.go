package teacherlearners

import (
	"slices"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// history is the support recorded for the cohort, newest first, and the small groups it made.
func history(rows []dbgen.ListCohortInterventionsRow) ([]Intervention, []InterventionGroup) {
	log := make([]Intervention, 0, len(rows))
	groups := make([]InterventionGroup, 0)
	at := make(map[string]int)
	for _, row := range rows {
		name := strings.TrimSpace(row.StudentName)
		if name == "" {
			name = row.StudentEmail
		}
		log = append(log, Intervention{
			ID:               row.ID,
			CohortID:         row.CohortID,
			StudentID:        row.StudentID,
			StudentName:      name,
			Kind:             row.Kind,
			Summary:          row.Summary,
			CompetencyLabel:  row.CompetencyLabel,
			GroupName:        row.GroupName,
			IncludeVideo:     row.IncludeVideo,
			IncludeQuestions: row.IncludeQuestions,
			AutoAssign:       row.AutoAssign,
			CreatedAt:        row.CreatedAt.Time,
		})
		group := strings.TrimSpace(row.GroupName)
		if row.Kind != "small_group" || group == "" {
			continue
		}
		i, ok := at[group]
		if !ok {
			i = len(groups)
			at[group] = i
			groups = append(groups, InterventionGroup{Name: group, CompetencyLabel: row.CompetencyLabel, StudentIDs: []int64{}, StudentNames: []string{}, UpdatedAt: row.CreatedAt.Time})
		}
		if !slices.Contains(groups[i].StudentIDs, row.StudentID) {
			groups[i].StudentIDs = append(groups[i].StudentIDs, row.StudentID)
			groups[i].StudentNames = append(groups[i].StudentNames, name)
		}
	}
	return log, groups
}
