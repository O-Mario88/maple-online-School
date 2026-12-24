package main

// The learner's activity page (Edwin's design of 24 December 2026; docs/learning-framework.md, step 6c): its sample,
// "Starting a School Business", as the app exports it, and what the seeder sends the API to store it. The sample
// holds what a learner sees. What only a teacher writes (the notes for marking, the words for each level) is not
// on a learner's page, so it is written here: sample content for Maple's demonstration.

import (
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// activityPictureDir is where the activity's pictures and its squad's faces are stored among the site's images.
const activityPictureDir = "activity/"

type sampleCell struct {
	Amount   *int64 `json:"amount,omitempty"`
	Currency string `json:"currency,omitempty"`
	Text     string `json:"text,omitempty"`
}

type sampleCriterion struct {
	Name  string `json:"name"`
	Marks int16  `json:"marks"`
	Look  string `json:"look"`
}

type sampleMember struct {
	Name string   `json:"name"`
	Face assetRef `json:"face"`
}

type sampleMark struct {
	Name  string `json:"name"`
	Marks int16  `json:"marks"`
	Max   int16  `json:"max"`
	Note  string `json:"note"`
}

// activityPageSample is the part of the sample the database stores.
type activityPageSample struct {
	Title     string    `json:"title"`
	Minutes   int32     `json:"minutes"`
	Marks     int16     `json:"marks"`
	Due       time.Time `json:"due"`
	Art       assetRef  `json:"art"`
	Situation struct {
		Text  string `json:"text"`
		Table struct {
			Title   string `json:"title"`
			Columns []struct {
				Label   string   `json:"label"`
				Picture assetRef `json:"picture"`
			} `json:"columns"`
			Rows []struct {
				Label string       `json:"label"`
				Short string       `json:"short"`
				Cells []sampleCell `json:"cells"`
			} `json:"rows"`
		} `json:"table"`
	} `json:"situation"`
	Outcomes []string          `json:"outcomes"`
	Criteria []sampleCriterion `json:"criteria"`
	Tasks    []string          `json:"tasks"`
	// Work is the learner's first answer, step by step, as the API takes it.
	Work    json.RawMessage `json:"work"`
	Teacher struct {
		Name string   `json:"name"`
		Face assetRef `json:"face"`
	} `json:"teacher"`
	Squad struct {
		Slug    string         `json:"slug"`
		Name    string         `json:"name"`
		Members []sampleMember `json:"members"`
	} `json:"squad"`
	PartTwo struct {
		Title     string `json:"title"`
		Intro     string `json:"intro"`
		Heading   string `json:"heading"`
		TableNote string `json:"tableNote"`
		Change    struct {
			Picture  assetRef `json:"picture"`
			Label    string   `json:"label"`
			Currency string   `json:"currency"`
			From     int64    `json:"from"`
			To       int64    `json:"to"`
		} `json:"change"`
		// Questions and Answers are as the API takes them.
		Questions json.RawMessage `json:"questions"`
		Answers   json.RawMessage `json:"answers"`
	} `json:"partTwo"`
	Discussion struct {
		Pinned struct {
			Text string `json:"text"`
		} `json:"pinned"`
		Messages []sampleMessage `json:"messages"`
	} `json:"discussion"`
	Results struct {
		Feedback  string       `json:"feedback"`
		Breakdown []sampleMark `json:"breakdown"`
	} `json:"results"`
}

// activityPageFromExport reads the activity page's sample and refuses one the page could not be stored from.
func activityPageFromExport(pages pagesExport) (activityPageSample, error) {
	var learner struct {
		ActivityPage *activityPageSample `json:"activityPage"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return activityPageSample{}, fmt.Errorf("the activity page's sample: %w", err)
	}
	if learner.ActivityPage == nil {
		return activityPageSample{}, errors.New("the sample pages have no learner activity page (run npm run design:export in mobile/)")
	}
	a := *learner.ActivityPage
	switch {
	case a.Title == "" || a.Situation.Text == "" || len(a.Tasks) == 0 || len(a.Criteria) == 0:
		return a, errors.New("the activity page's sample has no title, situation, tasks or criteria")
	case len(a.Work) == 0 || len(a.PartTwo.Questions) == 0 || len(a.PartTwo.Answers) == 0:
		return a, errors.New("the activity page's sample has no work, or no second part with its answers")
	case a.Teacher.Name == "" || a.Squad.Slug == "" || len(a.Squad.Members) == 0:
		return a, errors.New("the activity page's sample has no teacher or no squad")
	case a.Discussion.Pinned.Text == "" || len(a.Discussion.Messages) == 0:
		return a, errors.New("the activity page's sample has no pinned question or no thread in its discussion")
	case len(a.Results.Breakdown) != len(a.Criteria):
		return a, fmt.Errorf("the activity page's sample marks %d criteria of %d", len(a.Results.Breakdown), len(a.Criteria))
	}
	return a, nil
}

func activityPictureKey(a assetRef) string {
	return activityPictureDir + strings.ToLower(path.Base(a.Path))
}

// teacherPictureKey is where the teacher's picture is kept: with the other account photos.
func (a activityPageSample) teacherPictureKey() string {
	return accountPhotoDir + strings.ToLower(path.Base(a.Teacher.Face.Path))
}

// pictureURL is where the site serves one of the sample's pictures, or "" for none.
func pictureURL(a assetRef) string {
	if a.Path == "" {
		return ""
	}
	return site.AssetURL(activityPictureKey(a))
}

// pictures is every picture the stored page draws, by the key it is stored under.
func (a activityPageSample) pictures() map[string]string {
	out := map[string]string{a.teacherPictureKey(): a.Teacher.Face.Path}
	refs := []assetRef{a.Art, a.PartTwo.Change.Picture}
	for _, c := range a.Situation.Table.Columns {
		refs = append(refs, c.Picture)
	}
	for _, m := range a.Squad.Members {
		refs = append(refs, m.Face)
	}
	for _, r := range refs {
		if r.Path != "" {
			out[activityPictureKey(r)] = r.Path
		}
	}
	return out
}

// activityPlace is where the activity sits in the curriculum: its class level, subject, topics and the outcomes
// and elements it assesses.
type activityPlace struct {
	level, subject             int64
	topics, outcomes, elements []int64
}

// secondPartCriterion says whether a criterion is the one the second part is marked on: the sample names it so.
func secondPartCriterion(name string) bool { return strings.HasPrefix(name, "Part 2") }

// criterionOutcome says which of the topic's outcomes, in their order, a criterion shows: the calculation shows
// profit worked out with every expense, and the justification rests on profit as a percentage. A criterion not
// named here is Maple's own and is tied to no outcome.
var criterionOutcome = map[string]int{"Calculations": 0, "Justification": 1}

func rubric(objective string, criteria []sampleCriterion, outcomes []int64) map[string]any {
	out := make([]map[string]any, len(criteria))
	for i, c := range criteria {
		var outcome any
		if n, ok := criterionOutcome[c.Name]; ok && n < len(outcomes) {
			outcome = outcomes[n]
		}
		out[i] = map[string]any{"name": c.Name, "competency_id": outcome, "evidence": c.Look, "max_marks": c.Marks, "second_part": secondPartCriterion(c.Name),
			"descriptors": map[string]string{"further_practice": "Not yet shown.", "developing": "Shown in part.", "demonstrating": c.Look}}
	}
	return map[string]any{"objective": objective, "criteria": out}
}

func (p activityPlace) into(body map[string]any) map[string]any {
	body["class_level_id"], body["subject_id"] = p.level, p.subject
	body["topic_ids"], body["competency_ids"], body["element_ids"] = p.topics, p.outcomes, p.elements
	return body
}

// activityBody is the activity as its teacher sets and publishes it.
func (a activityPageSample) activityBody(at activityPlace) map[string]any {
	table := a.Situation.Table
	columns := make([]map[string]any, len(table.Columns))
	for i, c := range table.Columns {
		columns[i] = map[string]any{"label": c.Label, "picture": pictureURL(c.Picture)}
	}
	rows := make([]map[string]any, len(table.Rows))
	for i, r := range table.Rows {
		rows[i] = map[string]any{"label": r.Label, "short": r.Short, "cells": r.Cells}
	}
	change := a.PartTwo.Change
	return at.into(map[string]any{
		"title": a.Title, "framing": "Choose between two businesses for the school club and defend the choice with figures.",
		"scenario": a.Situation.Text, "tasks": a.Tasks, "minutes": a.Minutes, "due_at": a.Due,
		"expected_output": "Your calculations for both businesses and a recommendation.", "materials": "Paper, a pencil and a calculator.",
		"evidence_kinds": []string{"data_calculations", "recommended_solution"},
		"teacher_notes":  "Maize: 4 bags, UGX 340,000 spent, UGX 60,000 profit, 17.65%. Beans: 3 bags, UGX 330,000 spent, UGX 60,000 profit, 18.18%. Both answers can be defended: look for the figures behind the choice.",
		"hero_picture":   pictureURL(a.Art), "learning_goals": a.Outcomes, "discussion": sampleDiscussionPolicy,
		"situation": map[string]any{"title": table.Title, "columns": columns, "rows": rows},
		"rubric":    rubric("Compares two businesses by profit and percentage profit and justifies a choice.", a.Criteria, at.outcomes),
		"second_part": map[string]any{
			"prompt":        a.Discussion.Pinned.Text,
			"teacher_notes": "Beans now cost UGX 345,000 for 3 bags and earn UGX 45,000, which is 13.04%. Maize is unchanged, so maize now earns more.",
			"detail": map[string]any{"title": a.PartTwo.Title, "intro": a.PartTwo.Intro, "heading": a.PartTwo.Heading, "table_note": a.PartTwo.TableNote,
				"change":    map[string]any{"label": change.Label, "currency": change.Currency, "from": change.From, "to": change.To, "picture": pictureURL(change.Picture)},
				"questions": a.PartTwo.Questions},
		},
		"publish": true,
	})
}

// followUpTaskBody is the task the teacher sets the marked learner afterwards, as Edwin wrote it (his activity form of
// 24 December 2026, section 7): the same principle in an unfamiliar setting, done alone in fifteen minutes for ten marks.
func (a activityPageSample) followUpTaskBody(at activityPlace) map[string]any {
	ugx := func(n int64) sampleCell { return sampleCell{Amount: &n, Currency: "UGX"} }
	words := func(t string) sampleCell { return sampleCell{Text: t} }
	followUpOnly := true
	return at.into(map[string]any{
		"title": "Comparing Printing Suppliers", "framing": "A different business problem, worked out on your own.",
		"scenario": "Your school intends to print 120 programmes for its annual speech day. Each programme will be sold for UGX 2,000. " +
			"Printer A charges a setup fee of UGX 30,000 and UGX 1,000 per programme. Printer B charges UGX 1,300 per programme without a setup fee.",
		"tasks": []string{"Calculate total expenditure for each supplier.", "Determine expected profit.", "Calculate percentage profit.", "Recommend a supplier.",
			"Explain whether your recommendation would change if only 80 programmes were printed and sold."},
		"minutes": 15, "expected_output": "Your calculations for both printers and a recommendation.", "materials": "Paper, a pencil and a calculator.",
		"evidence_kinds": []string{"data_calculations", "recommended_solution"},
		"teacher_notes": "120 programmes sell for UGX 240,000. Printer A costs UGX 150,000, profit UGX 90,000, 60%. Printer B costs UGX 156,000, profit UGX 84,000, 53.85%. Recommend A. " +
			"80 programmes sell for UGX 160,000. Printer A costs UGX 110,000, profit UGX 50,000, 45.45%. Printer B costs UGX 104,000, profit UGX 56,000, 53.85%. The recommendation changes to B. The two cost the same at 100 programmes.",
		"learning_goals": []string{"Calculate percentage profit using the full cost", "Justify a choice with your figures"},
		"situation": map[string]any{"title": "Printing quotations", "columns": []map[string]any{{"label": "Printer A", "picture": ""}, {"label": "Printer B", "picture": ""}},
			"rows": []map[string]any{
				{"label": "Setup fee", "short": "Setup fee", "cells": []sampleCell{ugx(30000), words("None")}},
				{"label": "Price per programme", "short": "Per programme", "cells": []sampleCell{ugx(1000), ugx(1300)}},
				{"label": "Selling price per programme", "short": "Sell each for", "cells": []sampleCell{ugx(2000), ugx(2000)}},
			}},
		"rubric": rubric("Finds percentage profit from the full cost and justifies a choice, without prompts.", []sampleCriterion{
			{Name: "Calculations", Marks: 6, Look: "Total expenditure, profit and percentage profit for each printer, with the setup fee in the cost."},
			{Name: "Justification", Marks: 4, Look: "A recommendation your figures support, and whether it changes for 80 programmes."},
		}, at.outcomes),
		"follow_up_only": &followUpOnly, "publish": true,
	})
}

// assessmentBody is the teacher's assessment as the sample's results show it: the marks and the note on each
// criterion, in the rubric's order, with the feedback written to the learner by name. A level is read from the marks: all of them, some, or none. The activity is
// marked on its own criteria, not on NCDC's score grid, so the assessment carries no grid scores.
func (a activityPageSample) assessmentBody(criteria []pilotCriterion, learner string) (map[string]any, error) {
	marks := a.Results.Breakdown
	if len(marks) != len(criteria) {
		return nil, fmt.Errorf("%s has %d criteria and the sample marks %d", a.Title, len(criteria), len(marks))
	}
	out := make([]map[string]any, len(criteria))
	for i, c := range criteria {
		m := marks[i]
		if c.marks == nil || m.Marks < 0 || m.Marks > *c.marks {
			return nil, fmt.Errorf("the sample gives %s %d marks, which its criterion does not carry", m.Name, m.Marks)
		}
		level := levelDev
		switch m.Marks {
		case *c.marks:
			level = levelDemo
		case 0:
			level = levelFurther
		}
		out[i] = map[string]any{"criterion_id": c.id, "level": level, "marks": m.Marks, "comment": m.Note}
	}
	return map[string]any{"outcome": "assessed", "feedback": a.feedbackTo(learner), "criteria": out}, nil
}

// markedLearner is the first name of the sample's own learner: the one its feedback is written to ("Daniel, you
// made a strong case"). In the database the learner who signs in takes that place.
func (a activityPageSample) markedLearner() string {
	name, _, _ := strings.Cut(a.Results.Feedback, ",")
	return strings.TrimSpace(name)
}

// isMarkedLearner says whether a squad member is the sample's own learner.
func (a activityPageSample) isMarkedLearner(m sampleMember) bool {
	first, _, _ := strings.Cut(m.Name, " ")
	return first != "" && first == a.markedLearner()
}

// feedbackTo is the sample's feedback written to the learner who takes the sample learner's place.
func (a activityPageSample) feedbackTo(learner string) string {
	first, _, _ := strings.Cut(strings.TrimSpace(learner), " ")
	return first + strings.TrimPrefix(a.Results.Feedback, a.markedLearner())
}

// squadShortName is a learner's name as the sample writes it in a squad: "Ronald O." for Ronald Ochieng.
func squadShortName(full string) string {
	first, rest, ok := strings.Cut(strings.TrimSpace(full), " ")
	if !ok || rest == "" {
		return first
	}
	return first + " " + rest[:1] + "."
}

// practiceFullName gives a squad member the sample names in short ("Amina N.") a full name, with one of the practice
// school's surnames that begins with their initial.
func practiceFullName(short string) (string, error) {
	first, initial, ok := strings.Cut(strings.TrimSuffix(strings.TrimSpace(short), "."), " ")
	if !ok || len(initial) != 1 {
		return "", fmt.Errorf("the squad member %q is not a first name and an initial", short)
	}
	for _, last := range practiceLastNames {
		if strings.HasPrefix(last, initial) {
			return first + " " + last, nil
		}
	}
	return "", fmt.Errorf("no practice surname begins with %s for the squad member %q", initial, short)
}

var teacherTitles = map[string]bool{"mr": true, "mrs": true, "ms": true, "miss": true, "dr": true, "tr": true}

// handleFor is the handle of a teacher's public page: their name without its title, in lower case with hyphens.
func handleFor(name string) string {
	var parts []string
	for _, word := range strings.Fields(strings.ToLower(name)) {
		if word = strings.Trim(nonWord.ReplaceAllString(word, ""), "-"); word != "" && !teacherTitles[word] {
			parts = append(parts, word)
		}
	}
	return strings.Join(parts, "-")
}
