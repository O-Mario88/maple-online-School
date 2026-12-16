package curriculum

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
)

// A Kenyan Senior School is a dual-pathway or triple-pathway school (docs/kenya-assessment-chain.md, A6; Edwin's
// specification of 16 Dec 2026): a triple-pathway school offers all three of KICD's pathways, and a dual-pathway
// school offers STEM and one other.
func TestAKenyanSeniorSchoolDeclaresItsPathways(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Nairobi Senior")
	if _, err := w.Pool.Exec(context.Background(), `UPDATE institutions_institution SET country_code = 'KE' WHERE id = $1`, school); err != nil {
		t.Fatal(err)
	}
	head := w.Person("teacher", "headteacher", school)
	teacher := w.Person("teacher", "subject_teacher", school)
	path := fmt.Sprintf("/api/v1/curriculum/schools/%d/senior-pathways/", school)

	code, b := w.Call(head, http.MethodGet, path, nil)
	if code != http.StatusOK || b["tier"] != "" || len(b["pathways"].([]any)) != 0 {
		t.Fatalf("no tier until the school declares one: %d %v", code, b)
	}
	if opts := b["options"].([]any); len(opts) != 3 {
		t.Errorf("the three KICD pathways to choose from: %v", opts)
	}

	for name, body := range map[string]map[string]any{
		"dual without STEM":  {"tier": "DUAL_PATHWAY", "pathways": []string{"SOCIAL_SCIENCES", "ARTS_SPORTS_SCIENCE"}},
		"dual with one":      {"tier": "DUAL_PATHWAY", "pathways": []string{"STEM"}},
		"dual with three":    {"tier": "DUAL_PATHWAY", "pathways": []string{"STEM", "SOCIAL_SCIENCES", "ARTS_SPORTS_SCIENCE"}},
		"triple with two":    {"tier": "TRIPLE_PATHWAY", "pathways": []string{"STEM", "SOCIAL_SCIENCES"}},
		"a pathway twice":    {"tier": "DUAL_PATHWAY", "pathways": []string{"STEM", "STEM"}},
		"an unknown pathway": {"tier": "DUAL_PATHWAY", "pathways": []string{"STEM", "MEDICINE"}},
		"an unknown tier":    {"tier": "SINGLE_PATHWAY", "pathways": []string{"STEM"}},
	} {
		if code, b := w.Call(head, http.MethodPut, path, body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}

	code, b = w.Call(head, http.MethodPut, path, map[string]any{"tier": "DUAL_PATHWAY", "pathways": []string{"SOCIAL_SCIENCES", "STEM"}})
	if got := b["pathways"]; code != http.StatusOK || b["tier"] != "DUAL_PATHWAY" || !slices.Equal(strs(got), []string{"STEM", "SOCIAL_SCIENCES"}) {
		t.Fatalf("a dual-pathway school with STEM and Social Sciences: %d %v", code, b)
	}
	code, b = w.Call(head, http.MethodPut, path, map[string]any{"tier": "TRIPLE_PATHWAY", "pathways": []string{"ARTS_SPORTS_SCIENCE", "STEM", "SOCIAL_SCIENCES"}})
	if code != http.StatusOK || len(strs(b["pathways"])) != 3 || b["updated_by"] == "" {
		t.Fatalf("a triple-pathway school offers all three: %d %v", code, b)
	}
	if _, err := w.Pool.Exec(context.Background(), `UPDATE school_senior_pathways SET pathways = '{ARTS_SPORTS_SCIENCE,SOCIAL_SCIENCES}', tier = 'DUAL_PATHWAY' WHERE institution_id = $1`, school); err == nil {
		t.Error("the database refuses a dual-pathway school without STEM")
	}

	if code, _ := w.Call(teacher, http.MethodPut, path, map[string]any{"tier": "TRIPLE_PATHWAY", "pathways": []string{"STEM", "SOCIAL_SCIENCES", "ARTS_SPORTS_SCIENCE"}}); code != http.StatusForbidden {
		t.Errorf("a subject teacher reads but does not set the tier: %d", code)
	}
	if code, b := w.Call(teacher, http.MethodGet, path, nil); code != http.StatusOK || b["tier"] != "TRIPLE_PATHWAY" {
		t.Errorf("the school's staff see the tier: %d %v", code, b)
	}
	uganda := w.School("Kampala Hill")
	if code, _ := w.Call(w.Person("teacher", "headteacher", uganda), http.MethodPut,
		fmt.Sprintf("/api/v1/curriculum/schools/%d/senior-pathways/", uganda),
		map[string]any{"tier": "TRIPLE_PATHWAY", "pathways": []string{"STEM", "SOCIAL_SCIENCES", "ARTS_SPORTS_SCIENCE"}}); code != http.StatusBadRequest {
		t.Errorf("only Kenyan schools have Senior School pathways: %d", code)
	}
}

func strs(v any) []string {
	var out []string
	for _, s := range v.([]any) {
		out = append(out, s.(string))
	}
	return out
}
