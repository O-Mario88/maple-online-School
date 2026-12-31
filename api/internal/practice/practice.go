// Package practice serves the learner's exam simulator (/learn/paper): the published practice papers
// (the objective section of a past paper) and one paper with its questions, each with its options, the
// right one, the worked steps, the marking scheme and the topic it tests, so the app can mark answers as
// they are chosen, and the learner's own record (record.go): the papers they saved and the attempts they
// made, marked by the server. A paper also carries how its design names it, its sections, its teacher's
// walkthroughs and the learner's sitting left part-way (sitting.go). Anyone signed in may practise.
package practice

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

const pathPapers = "/api/v1/learner/practice-papers/"

// List is GET /api/v1/learner/practice-papers/: newest first.
type List struct {
	Papers []Summary `json:"papers"`
}

type Summary struct {
	ID          int64  `json:"id"`
	Board       string `json:"board"`
	Subject     string `json:"subject"`
	Year        int    `json:"year"`
	Paper       string `json:"paper"`
	Exam        string `json:"exam"`
	SubjectName string `json:"subject_name"`
	Title       string `json:"title"`
	Section     string `json:"section"`
	Minutes     int    `json:"minutes"`
	Questions   int    `json:"questions"`
	// Marks is the paper's full marks: as the exam sets them where Maple has them, otherwise its questions' together.
	Marks int `json:"marks"`
	// Saved is whether the signed-in learner saved the paper.
	Saved bool `json:"saved"`
	// Label is what kind of paper its sitting is, as the curriculum review labelled the past paper.
	Label string `json:"label"`
	// Source is where the paper came from and PermittedUse by what right Maple holds it ("unrecorded" until written down).
	Source       string `json:"source"`
	PermittedUse string `json:"permitted_use"`
}

// Paper is GET /api/v1/learner/practice-papers/{id}/.
type Paper struct {
	ID           int64      `json:"id"`
	Board        string     `json:"board"`
	Subject      string     `json:"subject"`
	Year         int        `json:"year"`
	Paper        string     `json:"paper"`
	Exam         string     `json:"exam"`
	SubjectName  string     `json:"subject_name"`
	SubjectShort string     `json:"subject_short"`
	Title        string     `json:"title"`
	ShortTitle   string     `json:"short_title"`
	Section      string     `json:"section"`
	Sub          string     `json:"sub"`
	Minutes      int        `json:"minutes"`
	Questions    []Question `json:"questions"`
	// How the exam simulator names and lays out the paper (sitting.go).
	Crumbs       []string  `json:"crumbs"`
	PhoneCrumbs  []string  `json:"phone_crumbs"`
	Heading      string    `json:"heading"`
	PhoneHeading string    `json:"phone_heading"`
	Sections     []Section `json:"sections"`
	Teacher      *string   `json:"teacher"`
	VideoURL     *string   `json:"video_url"`
	// Resume is the signed-in learner's sitting left part-way, to pick up; nil when there is none.
	Resume *Resume `json:"resume"`
	// Set is how a teacher has said the learner is to sit it; nil where they may practise it.
	Set *studyrecs.PaperRule `json:"set"`
	// Label, Source and PermittedUse are what kind of paper it is and where it came from, as Summary has them.
	Label        string `json:"label"`
	Source       string `json:"source"`
	PermittedUse string `json:"permitted_use"`
}

type Question struct {
	N           int      `json:"n"`
	Text        string   `json:"text"`
	FigureURL   *string  `json:"figure_url"`
	FigureLabel string   `json:"figure_label"`
	Options     []string `json:"options"`
	Domain      string   `json:"domain"`
	Topic       Topic    `json:"topic"`
	// Kind is choice, answered by an option, or written, answered in the learner's own words against a marking guide.
	Kind  string `json:"kind"`
	Marks int    `json:"marks"`
	// Solution is sent only once the learner has answered the question or submitted the paper; nil until then.
	Solution *Solution `json:"solution"`
	// key is the question's solution as stored, which the server marks from and never sends while locked.
	key Solution
}

// Solution is a question's right option, its one-line answer, the worked steps, how the scheme awards it, and the
// teacher's filmed walkthrough (nil where none was filmed).
type Solution struct {
	Answer      int          `json:"answer"`
	Summary     string       `json:"summary"`
	Steps       []Step       `json:"steps"`
	Scheme      Scheme       `json:"scheme"`
	Walkthrough *Walkthrough `json:"walkthrough"`
	// Guide is what earns each mark of a written question; empty for multiple choice.
	Guide []setpapers.GuideLine `json:"guide"`
}

// Step is one line of the worked answer; Scheme is how the official scheme awards it; Topic is what it tests.
type Step struct {
	Label string `json:"label"`
	Math  string `json:"math"`
}

type Scheme struct {
	Award  string   `json:"award"`
	Answer string   `json:"answer"`
	Notes  []string `json:"notes"`
}

type Topic struct {
	Title string `json:"title"`
	Meta  string `json:"meta"`
}

// Title is how a paper is named ("UCE Mathematics - 2023 Paper 1"), from its exam, subject, year and paper.
func Title(exam, subject string, year int, paper string) string {
	return fmt.Sprintf("%s %s - %d %s", exam, subject, year, paper)
}

// AttemptTitle names the paper an attempt was on as the learner's record shows it: "UCE Physics 2022 – P1".
func AttemptTitle(exam, subject string, year int, paper string) string {
	if n, ok := strings.CutPrefix(paper, "Paper "); ok {
		paper = "P" + n
	}
	return fmt.Sprintf("%s %s %d – %s", exam, subject, year, paper)
}

type Handler struct {
	pool        *pgxpool.Pool
	gate        *access.Gate
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, gate: access.NewGate(pool), requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathPapers, h.list)
		r.Get(pathPapers+"{id}/", h.paper)
		r.Post(pathPapers+"{id}/answers/", h.answer)
		h.mountRecord(r)
	})
}

var errNotFound = errors.New("practice paper not found")

// curriculumOf is the curriculum the learner's request is for (docs/global-curriculum.md, G4): 0 while they have
// none, which leaves only the papers for any curriculum. A curriculum they don't study is academic.ErrNotYours.
func (h *Handler) curriculumOf(r *http.Request) (int64, error) {
	curriculum, _, err := h.studying(r)
	return curriculum, err
}

// studying is curriculumOf with the level of education the learner is at in it.
func (h *Handler) studying(r *http.Request) (curriculum, level int64, err error) {
	c, err := academic.Resolve(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID, academic.Requested(r))
	switch {
	case errors.Is(err, academic.ErrChooseCurriculum):
		return 0, 0, nil
	case err != nil:
		return 0, 0, err
	}
	return c.Academic.CurriculumID, c.Academic.EducationLevelID, nil
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	curriculum, level, err := h.studying(r)
	if err != nil {
		academic.WriteError(w, err)
		return
	}
	rows, err := dbgen.New(h.pool).PublishedPracticePapers(r.Context(), dbgen.PublishedPracticePapersParams{
		UserID: identity.UserFrom(r.Context()).ID, CurriculumID: curriculum, EducationLevelID: level,
	})
	if err != nil {
		serverError(w, fmt.Errorf("read the practice papers: %w", err))
		return
	}
	papers := make([]Summary, 0, len(rows))
	for _, p := range rows {
		papers = append(papers, Summary{
			ID: p.ID, Board: p.Board, Subject: p.Subject, Year: int(p.Year), Paper: p.Paper, Exam: p.Exam,
			SubjectName: p.SubjectName, Title: Title(p.Exam, p.SubjectName, int(p.Year), p.Paper), Section: p.Section,
			Minutes: int(p.Minutes), Questions: int(p.Questions), Marks: int(p.Marks),
			Saved: p.Saved, Label: p.Label, Source: p.Source, PermittedUse: p.PermittedUse,
		})
	}
	httpx.WriteJSON(w, http.StatusOK, List{Papers: papers})
}

func (h *Handler) paper(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		notFound(w)
		return
	}
	curriculum, err := h.curriculumOf(r)
	if err != nil {
		academic.WriteError(w, err)
		return
	}
	paper, err := h.theirs(r.Context(), identity.UserFrom(r.Context()).ID, id, curriculum)
	if err == nil && !h.gate.Admit(w, r, access.KindPaper, id) {
		return
	}
	if err == nil {
		err = h.closeOver(r.Context(), identity.UserFrom(r.Context()).ID, paper)
	}
	if err == nil {
		err = h.describe(r.Context(), &paper, identity.UserFrom(r.Context()).ID)
	}
	if err == nil {
		paper.Set, err = studyrecs.PaperRuleFor(r.Context(), h.pool, identity.UserFrom(r.Context()).ID, id)
	}
	if paper.Set != nil && paper.Resume != nil && paper.Resume.Mode == modePractice {
		paper.Resume = nil // practice waits until the timed sitting is done and its solutions open
	}
	if err == nil && paper.Resume != nil && paper.Resume.Mode == modePractice {
		paper.unlock(answeredIn(paper.Resume.Answers, paper.Resume.Written))
	}
	switch {
	case errors.Is(err, errNotFound):
		notFound(w)
	case err != nil:
		serverError(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, paper)
	}
}

// choices is how many of the paper's questions are multiple choice, which are the ones Maple marks and counts.
func (p Paper) choices() int {
	n := 0
	for _, q := range p.Questions {
		if q.Kind != kindWritten {
			n++
		}
	}
	return n
}

// marksEach is what each question carries, 0 where they differ.
func (p Paper) marksEach() int {
	each := 0
	for i, q := range p.Questions {
		if i > 0 && q.Marks != each {
			return 0
		}
		each = q.Marks
	}
	return each
}

// theirs reads a paper the learner may open: a published one of their curriculum, or one a teacher set for them.
func (h *Handler) theirs(ctx context.Context, learner, id, curriculum int64) (Paper, error) {
	given, err := setpapers.Given(ctx, h.pool, learner, id)
	if err != nil {
		return Paper{}, err
	}
	return load(ctx, dbgen.New(h.pool), id, curriculum, given)
}

// load reads a published paper of the curriculum (or for any curriculum) with its questions; any paper once it was set.
func load(ctx context.Context, q *dbgen.Queries, id, curriculum int64, set bool) (Paper, error) {
	p, err := q.PublishedPracticePaper(ctx, dbgen.PublishedPracticePaperParams{ID: id, CurriculumID: curriculum, SetForThem: set})
	if errors.Is(err, pgx.ErrNoRows) {
		return Paper{}, errNotFound
	}
	if err != nil {
		return Paper{}, fmt.Errorf("read practice paper %d: %w", id, err)
	}
	rows, err := q.PracticeQuestions(ctx, id)
	if err != nil {
		return Paper{}, fmt.Errorf("read the questions of practice paper %d: %w", id, err)
	}
	questions := make([]Question, 0, len(rows))
	for _, row := range rows {
		question, err := questionFrom(row)
		if err != nil {
			return Paper{}, fmt.Errorf("practice paper %d: %w", id, err)
		}
		questions = append(questions, question)
	}
	year := int(p.Year)
	return Paper{
		ID: p.ID, Board: p.Board, Subject: p.Subject, Year: year, Paper: p.Paper, Exam: p.Exam,
		SubjectName: p.SubjectName, SubjectShort: p.SubjectShort, Title: Title(p.Exam, p.SubjectName, year, p.Paper),
		ShortTitle: Title(p.Exam, p.SubjectShort, year, p.Paper), Section: p.Section, Sub: subOf(p.Label, p.Sub), Minutes: int(p.Minutes),
		Questions: questions, Label: p.Label, Source: p.Source, PermittedUse: p.PermittedUse,
	}, nil
}

// labelSample is a paper made to show the design. It says so wherever it is named, since its name reads as an exam's.
const labelSample = "sample"

func subOf(label, sub string) string {
	if label != labelSample {
		return sub
	}
	return strings.TrimSpace("A sample paper for practice, not an official one. " + sub)
}

func questionFrom(row dbgen.PracticeQuestionsRow) (Question, error) {
	var steps []Step
	var scheme Scheme
	var topic Topic
	if err := json.Unmarshal(row.Steps, &steps); err != nil {
		return Question{}, fmt.Errorf("question %d's steps are not valid: %w", row.N, err)
	}
	if err := json.Unmarshal(row.Scheme, &scheme); err != nil {
		return Question{}, fmt.Errorf("question %d's scheme is not valid: %w", row.N, err)
	}
	if err := json.Unmarshal(row.Topic, &topic); err != nil {
		return Question{}, fmt.Errorf("question %d's topic is not valid: %w", row.N, err)
	}
	guide, err := setpapers.Guide(row.Guide)
	if err != nil {
		return Question{}, fmt.Errorf("question %d: %w", row.N, err)
	}
	return Question{
		Kind: row.Kind, Marks: int(row.Marks),
		N: int(row.N), Text: row.Text, FigureURL: figureURL(row.FigureAsset), FigureLabel: row.FigureLabel,
		Options: orEmpty(row.Options), Domain: row.Domain, Topic: topic,
		key: Solution{
			Answer: int(row.Answer), Summary: row.Summary, Steps: orEmpty(steps),
			Scheme: Scheme{Award: scheme.Award, Answer: scheme.Answer, Notes: orEmpty(scheme.Notes)},
			Guide:  guide,
		},
	}, nil
}

// figureURL serves a stored figure; a missing or malformed key is no figure.
func figureURL(key pgtype.Text) *string {
	if !key.Valid || !site.ValidAssetKey(key.String) {
		return nil
	}
	u := site.AssetURL(key.String)
	return &u
}

func orEmpty[T any](xs []T) []T {
	if xs == nil {
		return []T{}
	}
	return xs
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "We don't have that practice paper.")
}

func serverError(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("practice papers", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
