package examreg

// The application's Subjects step (Edwin's mockup 08): the subjects of the class an examination is sat at the end
// of, as the curriculum keeps them (its compulsory subjects, its electives with their groups and how many to take),
// which of them have a practical paper and whether the candidate's centre can run it. A candidate's choice saves as
// a draft as it is; the server holds them to the rules when they move past the step and when they send it.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	practicalAvailable   = "available"
	practicalUnavailable = "unavailable"

	stepDocuments = "documents"
	stepReview    = "review"
)

// pastSubjects are the draft steps after Subjects: moving to one needs a choice the examination accepts.
var pastSubjects = []string{stepDocuments, stepReview}

type examSubject struct {
	Code string `json:"code"`
	Name string `json:"name"`
	// Group is an elective's group in the curriculum (such as Languages); empty for a compulsory subject.
	Group string `json:"group"`
	// Practical is empty when the subject has no practical paper, otherwise whether the centre can run it.
	Practical string `json:"practical"`
}

// subjectHistory is the candidate's last completed level, as they gave it in their school history.
type subjectHistory struct {
	Level  string `json:"level"`
	Year   string `json:"year"`
	Result string `json:"result"`
}

type subjectStep struct {
	Application       int64          `json:"application"`
	Reference         string         `json:"reference"`
	Exam              string         `json:"exam"`
	ExamName          string         `json:"exam_name"`
	Year              int            `json:"year"`
	CandidateCategory string         `json:"candidate_category"`
	ClassName         string         `json:"class_name"`
	Editable          bool           `json:"editable"`
	History           subjectHistory `json:"history"`
	Core              []examSubject  `json:"core"`
	Electives         []examSubject  `json:"electives"`
	MinElectives      int            `json:"min_electives"`
	MaxElectives      int            `json:"max_electives"`
	Chosen            []string       `json:"chosen"`
	// Problem is what keeps the saved choice from going forward; empty when it is eligible.
	Problem string `json:"problem"`
}

// examClass is the curriculum class an examination is sat at the end of, with the subjects a candidate may take.
type examClass struct {
	name    string
	offered []curriculum.ClassSubject
	rules   curriculum.ClassRules
	groups  map[string]string
}

// subjectCodes are curriculum codes as the server keeps them: trimmed, upper case, each once.
func subjectCodes(in []string) []string {
	out := []string{}
	for _, c := range in {
		c = strings.ToUpper(strings.TrimSpace(c))
		if c != "" && !slices.Contains(out, c) {
			out = append(out, c)
		}
	}
	return out
}

// loadExamClass reads the curriculum's rule for the examination (kind exam, key exam-<code>) and its class.
func loadExamClass(ctx context.Context, db dbgen.DBTX, exam string) (examClass, error) {
	var track int64
	var payload []byte
	err := db.QueryRow(ctx, `SELECT track_id, rule_payload FROM curriculum_subjectselectionrule
		WHERE rule_payload->>'kind' = 'exam' AND rule_payload->>'key' = 'exam-' || lower($1) ORDER BY id LIMIT 1`, exam).Scan(&track, &payload)
	if errors.Is(err, pgx.ErrNoRows) {
		return examClass{}, conflict("Maple doesn't have this examination's subjects yet.")
	}
	if err != nil {
		return examClass{}, fmt.Errorf("examination rule: %w", err)
	}
	var rule struct {
		Classes  []string `json:"classes"`
		Subjects []string `json:"subjects"`
	}
	if err := json.Unmarshal(payload, &rule); err != nil || len(rule.Classes) == 0 {
		return examClass{}, conflict("Maple doesn't have this examination's subjects yet.")
	}
	c := examClass{name: rule.Classes[0]}
	rows, err := db.Query(ctx, `SELECT s.id, s.code, s.name, sc.is_core
		FROM curriculum_subjectcombination sc
		JOIN curriculum_subject s ON s.id = sc.subject_id
		JOIN curriculum_classlevel cl ON cl.id = sc.class_level_id
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE el.track_id = $1 AND cl.name = $2 AND s.code IS NOT NULL
		ORDER BY sc.is_core DESC, s.name`, track, c.name)
	if err != nil {
		return examClass{}, fmt.Errorf("class subjects: %w", err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (curriculum.ClassSubject, error) {
		var s curriculum.ClassSubject
		return s, row.Scan(&s.ID, &s.Code, &s.Name, &s.Compulsory)
	})
	if err != nil {
		return examClass{}, fmt.Errorf("class subjects: %w", err)
	}
	rows, err = db.Query(ctx, `SELECT rule_payload FROM curriculum_subjectselectionrule WHERE track_id = $1 ORDER BY id`, track)
	if err != nil {
		return examClass{}, fmt.Errorf("class rules: %w", err)
	}
	payloads, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (json.RawMessage, error) {
		var p []byte
		return p, row.Scan(&p)
	})
	if err != nil {
		return examClass{}, fmt.Errorf("class rules: %w", err)
	}
	c.rules = curriculum.ClassRulesFor(c.name, payloads)
	c.groups = curriculum.ElectiveGroups(c.name, payloads)
	c.offered = c.candidateSubjects(all, rule.Subjects)
	if len(rule.Subjects) > 0 {
		// The examination sets its subjects (PLE's four): every candidate takes exactly those.
		c.rules = curriculum.ClassRules{Checked: true}
	}
	return c, nil
}

// candidateSubjects leaves out the alternatives a school arranges for a learner (such as General Science), and,
// where the examination sets its subjects, everything else.
func (c examClass) candidateSubjects(all []curriculum.ClassSubject, set []string) []curriculum.ClassSubject {
	out := make([]curriculum.ClassSubject, 0, len(all))
	for _, s := range all {
		if slices.ContainsFunc(c.rules.Alternatives, func(a curriculum.Alternative) bool { return a.Subject == s.Code }) {
			continue
		}
		if len(set) > 0 {
			if !slices.Contains(set, s.Code) {
				continue
			}
			s.Compulsory = true
		}
		out = append(out, s)
	}
	return out
}

func (c examClass) subject(code string) (curriculum.ClassSubject, bool) {
	i := slices.IndexFunc(c.offered, func(s curriculum.ClassSubject) bool { return s.Code == code })
	if i < 0 {
		return curriculum.ClassSubject{}, false
	}
	return c.offered[i], true
}

func (c examClass) ids(codes []string) ([]int64, error) {
	out := make([]int64, 0, len(codes))
	for _, code := range codes {
		s, ok := c.subject(code)
		if !ok {
			return nil, bad(fmt.Sprintf("%s isn't one of this examination's subjects.", code))
		}
		out = append(out, s.ID)
	}
	return out, nil
}

func (c examClass) electiveLimits() (int, int) {
	if c.rules.Checked {
		return c.rules.MinElectives, c.rules.MaxElectives
	}
	n := 0
	for _, s := range c.offered {
		if !s.Compulsory {
			n++
		}
	}
	return 0, n
}

// check holds a choice to the class's rules and the centre's practicals.
func (c examClass) check(codes []string, p practicals) error {
	ids, err := c.ids(codes)
	if err != nil {
		return err
	}
	if len(codes) == 0 {
		return bad("Choose your subjects for this examination.")
	}
	if err := curriculum.CheckLearnerSubjects(c.name, c.offered, c.rules, ids); err != nil {
		return bad(err.Error())
	}
	for _, code := range codes {
		if p.of(code) == practicalUnavailable {
			s, _ := c.subject(code)
			return bad(fmt.Sprintf("Your centre can't run the %s practical for this sitting.", s.Name))
		}
	}
	return nil
}

// practicals are the sitting's subjects with a practical paper and those the centre can run, nil until it has said.
type practicals struct{ needs, runs []string }

func (p practicals) of(code string) string {
	switch {
	case !slices.Contains(p.needs, code), p.runs == nil:
		return ""
	case slices.Contains(p.runs, code):
		return practicalAvailable
	default:
		return practicalUnavailable
	}
}

// appSubjects is what an application's Subjects step reads: its examination, its saved choice and practicals.
type appSubjects struct {
	exam       string
	chosen     []string
	practicals practicals
}

func loadAppSubjects(ctx context.Context, db dbgen.DBTX, where string, args ...any) (appSubjects, error) {
	var a appSubjects
	err := db.QueryRow(ctx, `SELECT a.exam_code, a.subjects, q.practical_subjects, o.practical_subjects
		FROM exam_registration_applications a
		JOIN national_exam_requirements q ON q.id = a.requirement_id
		LEFT JOIN exam_centre_offers o ON o.school_id = a.school_id AND o.exam_code = a.exam_code AND o.exam_year = a.exam_year
		WHERE `+where, args...).Scan(&a.exam, &a.chosen, &a.practicals.needs, &a.practicals.runs)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, errNotFound
	}
	if err != nil {
		return a, fmt.Errorf("application subjects: %w", err)
	}
	return a, nil
}

// patchSubjects checks the subjects a PATCH saves (each one the examination's) and, when the draft moves past the
// Subjects step, the whole choice. It returns the codes to store, or nil to keep the saved ones.
func patchSubjects(ctx context.Context, db dbgen.DBTX, me, app int64, in patchIn) ([]string, error) {
	advancing := in.DraftStep != nil && slices.Contains(pastSubjects, *in.DraftStep)
	if in.Subjects == nil && !advancing {
		return nil, nil
	}
	a, err := loadAppSubjects(ctx, db, "a.id = $1 AND a.learner_id = $2", app, me)
	if errors.Is(err, errNotFound) {
		// The update that follows answers for an application that isn't theirs.
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	c, err := loadExamClass(ctx, db, a.exam)
	if err != nil {
		return nil, err
	}
	codes := a.chosen
	var store []string
	if in.Subjects != nil {
		codes = subjectCodes(in.Subjects)
		store = codes
		if _, err := c.ids(codes); err != nil {
			return nil, err
		}
	}
	if advancing {
		if err := c.check(codes, a.practicals); err != nil {
			return nil, err
		}
	}
	return store, nil
}

// subjectsReady is the Subjects step's check when the application is sent.
func subjectsReady(ctx context.Context, tx pgx.Tx, app int64) error {
	a, err := loadAppSubjects(ctx, tx, "a.id = $1", app)
	if err != nil {
		return err
	}
	c, err := loadExamClass(ctx, tx, a.exam)
	if err != nil {
		return err
	}
	return c.check(a.chosen, a.practicals)
}

// applicationSubjects is GET /national-exams/applications/{app}/subjects/, the learner's own application only.
func (h *Handler) applicationSubjects(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var step subjectStep
	var status string
	var academic []byte
	err := h.pool.QueryRow(ctx, `SELECT a.id, a.exam_code, t.name, a.exam_year, q.candidate_category, a.status, a.academic
		FROM exam_registration_applications a
		JOIN national_exam_types t ON t.code = a.exam_code
		JOIN national_exam_requirements q ON q.id = a.requirement_id
		WHERE a.id = $1 AND a.learner_id = $2`, app, me).
		Scan(&step.Application, &step.Exam, &step.ExamName, &step.Year, &step.CandidateCategory, &status, &academic)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, r, errNotFound)
		return
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	a, err := loadAppSubjects(ctx, h.pool, "a.id = $1", app)
	if err != nil {
		fail(w, r, err)
		return
	}
	c, err := loadExamClass(ctx, h.pool, a.exam)
	if err != nil {
		fail(w, r, err)
		return
	}
	step.Reference = reference(step.Exam, step.Year, step.Application)
	step.Editable = slices.Contains(editable, status)
	step.History = historyOf(academic)
	step.ClassName = c.name
	step.MinElectives, step.MaxElectives = c.electiveLimits()
	step.Core, step.Electives = c.listed(a.practicals)
	step.Chosen = nonNil(a.chosen)
	if err := c.check(a.chosen, a.practicals); err != nil {
		step.Problem = err.Error()
	}
	httpx.WriteJSON(w, http.StatusOK, step)
}

func (c examClass) listed(p practicals) (core, electives []examSubject) {
	core, electives = []examSubject{}, []examSubject{}
	for _, s := range c.offered {
		x := examSubject{Code: s.Code, Name: s.Name, Practical: p.of(s.Code)}
		if s.Compulsory {
			core = append(core, x)
			continue
		}
		x.Group = c.groups[s.Code]
		electives = append(electives, x)
	}
	return core, electives
}

func historyOf(academic []byte) subjectHistory {
	var h struct {
		Level  any `json:"completed_level"`
		Year   any `json:"completed_year"`
		Result any `json:"completed_result"`
	}
	_ = json.Unmarshal(academic, &h)
	text := func(v any) string {
		if v == nil {
			return ""
		}
		return strings.TrimSpace(fmt.Sprint(v))
	}
	return subjectHistory{Level: text(h.Level), Year: text(h.Year), Result: text(h.Result)}
}
