package practice

import (
	"cmp"
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"path"
	"sort"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
)

// Maple's own practice papers: questions Maple wrote, multiple choice or written, each based on another board's paper and
// labelled as Maple practice, never as that board's or UNEB's paper. cmd/practice-import writes them into the
// practice paper tables; importing again replaces a paper's questions with the file's.

//go:embed content/*.json
var contentFiles embed.FS

// ContentPaper is one file in content/: the paper's facts and its questions with their solutions.
type ContentPaper struct {
	Board        string            `json:"board"`
	Subject      string            `json:"subject"`
	SubjectName  string            `json:"subject_name"`
	SubjectShort string            `json:"subject_short"`
	Exam         string            `json:"exam"`
	Year         int               `json:"year"`
	Paper        string            `json:"paper"`
	Section      string            `json:"section"`
	Sub          string            `json:"sub"`
	Minutes      int               `json:"minutes"`
	Label        string            `json:"label"`
	Source       string            `json:"source"`
	PermittedUse string            `json:"permitted_use"`
	Questions    []ContentQuestion `json:"questions"`
}

// ContentQuestion is one question with its options, the right one and its solution.
type ContentQuestion struct {
	N       int      `json:"n"`
	Text    string   `json:"text"`
	Options []string `json:"options"`
	Answer  int      `json:"answer"`
	Domain  string   `json:"domain"`
	Summary string   `json:"summary"`
	Steps   []Step   `json:"steps"`
	Scheme  Scheme   `json:"scheme"`
	Topic   Topic    `json:"topic"`
	// Kind is "written" for a question answered in the learner's own words, with its marking Guide in place of options;
	// left out for multiple choice. Marks is what it carries, one where it is left out.
	Kind  string                `json:"kind"`
	Marks int                   `json:"marks"`
	Guide []setpapers.GuideLine `json:"guide"`
	// CurriculumTopic is the syllabus topic the question tests; left out until Maple holds that topic.
	CurriculumTopic *TopicRef `json:"curriculum_topic"`
}

// TopicRef names a topic of the paper's subject by its class and its name in the syllabus.
type TopicRef struct {
	Class string `json:"class"`
	Name  string `json:"name"`
}

// Content reads Maple's practice papers, in file order.
func Content() ([]ContentPaper, error) {
	entries, err := contentFiles.ReadDir("content")
	if err != nil {
		return nil, fmt.Errorf("list Maple's practice papers: %w", err)
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		names = append(names, e.Name())
	}
	sort.Strings(names)
	papers := make([]ContentPaper, 0, len(names))
	for _, name := range names {
		raw, err := contentFiles.ReadFile(path.Join("content", name))
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", name, err)
		}
		var p ContentPaper
		if err := json.Unmarshal(raw, &p); err != nil {
			return nil, fmt.Errorf("%s is not a practice paper: %w", name, err)
		}
		papers = append(papers, p)
	}
	return papers, nil
}

// Import writes the paper, published under its label, with its questions in place of any it had; it returns the
// paper's id.
func Import(ctx context.Context, tx pgx.Tx, p ContentPaper) (int64, error) {
	q := dbgen.New(tx)
	id, err := q.UpsertPracticePaper(ctx, dbgen.UpsertPracticePaperParams{
		Board: p.Board, Subject: p.Subject, Year: int32(p.Year), Paper: p.Paper, Exam: p.Exam, SubjectName: p.SubjectName,
		SubjectShort: p.SubjectShort, Section: p.Section, Sub: p.Sub, Minutes: int32(p.Minutes),
	})
	if err != nil {
		return 0, fmt.Errorf("write practice paper %s %s: %w", p.Board, p.Subject, err)
	}
	if _, err := tx.Exec(ctx, `UPDATE practice_papers SET label = $2, source = $3, permitted_use = $4, total_marks = NULL WHERE id = $1`,
		id, p.Label, p.Source, p.PermittedUse); err != nil {
		return 0, fmt.Errorf("label practice paper %d: %w", id, err)
	}
	if err := q.ClearPracticeQuestions(ctx, id); err != nil {
		return 0, fmt.Errorf("clear practice paper %d's questions: %w", id, err)
	}
	for _, question := range p.Questions {
		if err := insertQuestion(ctx, q, id, question); err != nil {
			return 0, err
		}
	}
	return id, nil
}

func insertQuestion(ctx context.Context, q *dbgen.Queries, paper int64, c ContentQuestion) error {
	steps, err := json.Marshal(c.Steps)
	if err != nil {
		return err
	}
	scheme, err := json.Marshal(c.Scheme)
	if err != nil {
		return err
	}
	topic, err := json.Marshal(c.Topic)
	if err != nil {
		return err
	}
	guide, err := json.Marshal(orEmpty(c.Guide))
	if err != nil {
		return err
	}
	err = q.InsertPracticeQuestion(ctx, dbgen.InsertPracticeQuestionParams{
		PaperID: paper, N: int32(c.N), Text: c.Text, Options: orEmpty(c.Options), Answer: int32(c.Answer), Domain: c.Domain,
		Summary: c.Summary, Steps: steps, Scheme: scheme, Topic: topic,
		Kind: cmp.Or(c.Kind, kindChoice), Marks: int32(cmp.Or(c.Marks, 1)), Guide: guide,
	})
	if err != nil {
		return fmt.Errorf("write question %d of practice paper %d: %w", c.N, paper, err)
	}
	if c.CurriculumTopic == nil {
		return nil
	}
	if _, err := q.TiePracticeQuestion(ctx, dbgen.TiePracticeQuestionParams{PaperID: paper, N: int32(c.N),
		ClassName: c.CurriculumTopic.Class, TopicName: c.CurriculumTopic.Name}); err != nil {
		return fmt.Errorf("tie question %d of practice paper %d to its topic: %w", c.N, paper, err)
	}
	return nil
}
