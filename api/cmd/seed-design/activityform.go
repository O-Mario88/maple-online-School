package main

// The teacher's activity form (Edwin's specification and mockup of 24 December 2026): its sample is "Starting a School
// Business" as its teacher is writing it. Learners have started the published activity, which can't be rewritten, so
// the form opens on a draft the teacher keeps beside it. What the sample names by its own keys (a topic, outcomes,
// skills, a library item, the follow-up task) is stored as the curriculum's and the school's records.

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type formStep struct {
	Prompts  []string `json:"prompts"`
	Required bool     `json:"required"`
	Photos   bool     `json:"photos"`
	Expected string   `json:"expected"`
}

type formTask struct {
	Text     string `json:"text"`
	Outcome  string `json:"outcome"`
	Prompt   string `json:"prompt"`
	Resource string `json:"resource"`
}

type formCriterion struct {
	Name    string `json:"name"`
	Marks   string `json:"marks"`
	Outcome string `json:"outcome"`
	Look    string `json:"look"`
	Part    string `json:"part"`
	Levels  struct {
		Further       string `json:"further"`
		Developing    string `json:"developing"`
		Demonstrating string `json:"demonstrating"`
	} `json:"levels"`
}

// activityFormSample is the part of the form's sample the seeder works on; raw is the whole draft, as the form keeps it.
type activityFormSample struct {
	raw map[string]any

	Title      string     `json:"title"`
	Topic      string     `json:"topic"`
	Difficulty string     `json:"difficulty"`
	Outcomes   []string   `json:"outcomes"`
	Skills     []string   `json:"skills"`
	Tasks      []formTask `json:"tasks"`
	Evidence   []string   `json:"evidence"`
	Guidance   struct {
		Mode            string              `json:"mode"`
		Steps           map[string]formStep `json:"steps"`
		Strategies      []string            `json:"strategies"`
		ExplainStrategy bool                `json:"explainStrategy"`
		Checks          []string            `json:"checks"`
		AfterMarking    string              `json:"afterMarking"`
	} `json:"guidance"`
	PartTwo struct {
		Challenge string `json:"challenge"`
		Minutes   string `json:"minutes"`
		Change    struct {
			Label string `json:"label"`
			Per   string `json:"per"`
		} `json:"change"`
		Results     []map[string]string `json:"results"`
		Conclusions string              `json:"conclusions"`
	} `json:"partTwo"`
	Criteria       []formCriterion `json:"criteria"`
	Misconceptions []string        `json:"misconceptions"`
	OtherMethods   bool            `json:"otherMethods"`
	PartMarks      bool            `json:"partMarks"`
	Settings       struct {
		Purpose string `json:"purpose"`
		Opens   string `json:"opens"`
		Due     string `json:"due"`
	} `json:"settings"`
	FollowUp struct {
		Purpose   string   `json:"purpose"`
		Category  string   `json:"category"`
		Receivers string   `json:"receivers"`
		Below     string   `json:"below"`
		Rules     []string `json:"rules"`
		Retention bool     `json:"retention"`
	} `json:"followUp"`

	// skillNames and resourceNames are what the form's lists call its keys.
	skillNames, resourceNames map[string]string
}

func activityFormFromExport(pages pagesExport) (activityFormSample, error) {
	type choice struct {
		Key   string `json:"key"`
		Label string `json:"label"`
	}
	var teacher struct {
		ActivityForm *struct {
			Draft json.RawMessage `json:"draft"`
			Lists struct {
				Skills    []choice `json:"skills"`
				Resources []choice `json:"resources"`
			} `json:"lists"`
		} `json:"activityForm"`
	}
	var out activityFormSample
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil {
		return out, fmt.Errorf("the activity form's sample: %w", err)
	}
	if teacher.ActivityForm == nil {
		return out, errors.New("the sample pages have no activity form (run npm run design:export in mobile/)")
	}
	if err := json.Unmarshal(teacher.ActivityForm.Draft, &out); err != nil {
		return out, fmt.Errorf("the activity form's draft: %w", err)
	}
	if err := json.Unmarshal(teacher.ActivityForm.Draft, &out.raw); err != nil {
		return out, fmt.Errorf("the activity form's draft: %w", err)
	}
	names := func(list []choice) map[string]string {
		by := make(map[string]string, len(list))
		for _, c := range list {
			by[c.Key] = strings.TrimSuffix(c.Label, " (video)")
		}
		return by
	}
	out.skillNames, out.resourceNames = names(teacher.ActivityForm.Lists.Skills), names(teacher.ActivityForm.Lists.Resources)
	if out.Title == "" || len(out.Tasks) == 0 || len(out.Criteria) == 0 || len(out.Outcomes) == 0 {
		return out, errors.New("the activity form's sample has no title, tasks, criteria or outcomes")
	}
	return out, nil
}

// formRecords are the records the form's draft names: the class it is for, each outcome, skill and library item by its
// key in the sample, and the follow-up task.
type formRecords struct {
	school, class, topic, followUp int64
	outcomes, skills               map[string]int64
	resources                      map[string]string
}

// formOutcomes puts the sample's outcomes on the topic's, in order and as evenly as they go: Edwin's four (spending,
// total cost, percentage profit, comparing) fall two on profit worked out with every expense and two on profit as a
// percentage.
func formOutcomes(keys []string, outcomes []int64) map[string]int64 {
	by := make(map[string]int64, len(keys))
	for i, k := range keys {
		by[k] = outcomes[i*len(outcomes)/len(keys)]
	}
	return by
}

func distinct(ids []int64) []int64 {
	out := make([]int64, 0, len(ids))
	seen := map[int64]bool{}
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// idText is a record's id as the form keeps it: "" for none.
func idText(id int64, ok bool) string {
	if !ok {
		return ""
	}
	return strconv.FormatInt(id, 10)
}

// idOrNil is a record's id as the API takes it: null for none.
func idOrNil(id int64, ok bool) any {
	if !ok {
		return nil
	}
	return id
}

func (f activityFormSample) ids(keys []string, by map[string]int64) ([]int64, []string) {
	ids := make([]int64, 0, len(keys))
	for _, k := range keys {
		if id, ok := by[k]; ok {
			ids = append(ids, id)
		}
	}
	ids = distinct(ids)
	texts := make([]string, len(ids))
	for i, id := range ids {
		texts[i] = idText(id, true)
	}
	return ids, texts
}

// form is the draft as the app keeps it, naming the stored records.
func (f activityFormSample) form(at formRecords) map[string]any {
	draft := maps.Clone(f.raw)
	_, draft["outcomes"] = f.ids(f.Outcomes, at.outcomes)
	_, draft["skills"] = f.ids(f.Skills, at.skills)
	// The app reads the class and subject from whom the activity is given to; the topic has no subtopics of its own.
	draft["classId"], draft["subject"], draft["subtopic"], draft["topic"] = "", "", "", idText(at.topic, true)
	relink := func(key string, link func(i int, item map[string]any)) {
		list := make([]any, 0, len(anyList(draft[key])))
		for i, v := range anyList(draft[key]) {
			item, _ := v.(map[string]any)
			item = maps.Clone(item)
			link(i, item)
			list = append(list, item)
		}
		draft[key] = list
	}
	outcome := func(key string) string {
		id, ok := at.outcomes[key]
		return idText(id, ok)
	}
	relink("tasks", func(i int, t map[string]any) {
		t["outcome"], t["resource"] = outcome(f.Tasks[i].Outcome), at.resources[f.Tasks[i].Resource]
	})
	relink("criteria", func(i int, c map[string]any) { c["outcome"] = outcome(f.Criteria[i].Outcome) })
	follow, _ := draft["followUp"].(map[string]any)
	follow = maps.Clone(follow)
	follow["task"] = idText(at.followUp, true)
	draft["followUp"] = follow
	return map[string]any{"version": 1, "draft": draft}
}

// formDay is a day the form writes DD/MM/YYYY, at an hour of the school's day.
func formDay(day string, hour int) (time.Time, error) {
	d, err := time.ParseInLocation("02/01/2006", day, time.FixedZone("EAT", 3*60*60))
	if err != nil {
		return time.Time{}, fmt.Errorf("the form's day %q: %w", day, err)
	}
	return d.Add(time.Duration(hour) * time.Hour), nil
}

func (f activityFormSample) criteria(at formRecords) ([]map[string]any, error) {
	out := make([]map[string]any, len(f.Criteria))
	for i, c := range f.Criteria {
		marks, err := strconv.Atoi(c.Marks)
		if err != nil {
			return nil, fmt.Errorf("the marks of %s: %w", c.Name, err)
		}
		part, second := c.Part, c.Part == "two"
		if second {
			part = ""
		}
		id, ok := at.outcomes[c.Outcome]
		out[i] = map[string]any{"name": c.Name, "competency_id": idOrNil(id, ok), "evidence": c.Look, "max_marks": marks, "second_part": second, "part": part,
			"descriptors": map[string]string{"further_practice": c.Levels.Further, "developing": c.Levels.Developing, "demonstrating": c.Levels.Demonstrating}}
	}
	return out, nil
}

// draftBody is the draft as the app saves it, over the activity as learners already meet it: the same situation,
// tasks and second part.
func (f activityFormSample) draftBody(body map[string]any, at formRecords) (map[string]any, error) {
	opens, err := formDay(f.Settings.Opens, 0)
	if err != nil {
		return nil, err
	}
	due, err := formDay(f.Settings.Due, 17)
	if err != nil {
		return nil, err
	}
	criteria, err := f.criteria(at)
	if err != nil {
		return nil, err
	}
	below, err := strconv.Atoi(f.FollowUp.Below)
	if err != nil {
		return nil, fmt.Errorf("the follow-up's mark: %w", err)
	}
	minutes, err := strconv.Atoi(f.PartTwo.Minutes)
	if err != nil {
		return nil, fmt.Errorf("the second part's minutes: %w", err)
	}
	details, prompts := make([]map[string]any, len(f.Tasks)), make([]string, len(f.Tasks))
	for i, t := range f.Tasks {
		id, ok := at.outcomes[t.Outcome]
		details[i], prompts[i] = map[string]any{"competency_id": idOrNil(id, ok), "resource_id": at.resources[t.Resource]}, t.Prompt
	}
	steps, expected := map[string]any{}, map[string]string{}
	for key, s := range f.Guidance.Steps {
		steps[key] = map[string]any{"prompts": s.Prompts, "required": s.Required, "photos": s.Photos}
		if s.Expected != "" {
			expected[key] = s.Expected
		}
	}
	outcomes, _ := f.ids(f.Outcomes, at.outcomes)
	skills, _ := f.ids(f.Skills, at.skills)

	out := maps.Clone(body)
	rubric, _ := out["rubric"].(map[string]any)
	rubric = maps.Clone(rubric)
	rubric["criteria"] = criteria
	second, _ := out["second_part"].(map[string]any)
	second = maps.Clone(second)
	detail, _ := second["detail"].(map[string]any)
	detail = maps.Clone(detail)
	change, _ := detail["change"].(map[string]any)
	change = maps.Clone(change)
	change["label"], change["per"] = f.PartTwo.Change.Label, f.PartTwo.Change.Per
	detail["change"], detail["challenge"], detail["minutes"] = change, f.PartTwo.Challenge, minutes
	second["detail"] = detail

	maps.Copy(out, map[string]any{
		"publish": false, "school_id": at.school, "due_at": due, "competency_ids": outcomes, "element_ids": skills,
		"evidence_kinds": f.Evidence, "rubric": rubric, "second_part": second, "task_details": details,
		"guidance": map[string]any{"mode": f.Guidance.Mode, "detail": map[string]any{"steps": steps, "strategies": f.Guidance.Strategies,
			"explain_strategy": f.Guidance.ExplainStrategy, "checks": f.Guidance.Checks, "task_prompts": prompts, "after_marking": f.Guidance.AfterMarking}},
		"teacher_guide": map[string]any{"expected": expected, "results": f.PartTwo.Results, "conclusions": f.PartTwo.Conclusions,
			"misconceptions": f.Misconceptions, "other_methods": f.OtherMethods, "part_marks": f.PartMarks},
		"settings": map[string]any{"purpose": f.Settings.Purpose, "difficulty": f.Difficulty, "participation": "individual", "opens_at": opens,
			"audience": map[string]any{"to": "class", "class_id": at.class, "squad_ids": []int64{}, "learner_ids": []int64{}}},
		"follow_up_rule": map[string]any{"on": true, "task_id": at.followUp, "purpose": f.FollowUp.Purpose, "category": f.FollowUp.Category,
			"receivers": f.FollowUp.Receivers, "below": below, "rules": f.FollowUp.Rules, "retention": f.FollowUp.Retention},
		"form": f.form(at),
	})
	return out, nil
}

// formDraft keeps the form's sample as a draft of the class's teacher.
func (a *activityPageSeed) formDraft() error {
	f, err := activityFormFromExport(a.s.pages)
	if err != nil {
		return err
	}
	at := formRecords{school: a.school, class: a.class, topic: a.place.topics[0], followUp: a.followUp.id,
		outcomes: formOutcomes(f.Outcomes, a.place.outcomes), skills: map[string]int64{}, resources: map[string]string{}}
	for key, name := range f.skillNames {
		var id int64
		if err := a.s.pool.QueryRow(a.s.ctx, `SELECT e.id FROM curriculum_framework_elements e JOIN learning_activities x ON x.curriculum_version_id = e.version_id
			WHERE x.id = $1 AND e.kind = 'generic_skill' AND e.name = $2`, a.task.id, name).Scan(&id); err != nil {
			return fmt.Errorf("the generic skill %s: %w", name, err)
		}
		at.skills[key] = id
	}
	for key, title := range f.resourceNames {
		var id string
		if err := a.s.pool.QueryRow(a.s.ctx, `SELECT id::text FROM resources_contentitem WHERE title = $1 AND owner_institution_id = $2`, title, a.school).Scan(&id); err != nil {
			return fmt.Errorf("the library item %s: %w", title, err)
		}
		at.resources[key] = id
	}
	body, err := f.draftBody(a.sample.activityBody(a.place), at)
	if err != nil {
		return err
	}
	made, err := a.p.call(a.teacher, http.MethodPost, "/api/v1/activities/", body, 0, http.StatusCreated)
	if err != nil {
		return fmt.Errorf("the activity form's draft: %w", err)
	}
	if made["status"] != "draft" || made["form"] == nil {
		return fmt.Errorf("the activity form's draft was stored as %v", made["status"])
	}
	return nil
}
