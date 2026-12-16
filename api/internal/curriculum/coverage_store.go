package curriculum

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type coverageStore struct{ pool *pgxpool.Pool }

// coverageData is what the matrix is built from, for a class and one subject or all.
type coverageData struct {
	class      dbgen.CoverageClassRow
	topics     []coverageTopic
	outcomes   map[int64][]coverageOutcome
	signals    []coverageSignal
	exemptions []dbgen.CoverageExemptionsRow
	evidence   map[int64]int64
}

func (s *coverageStore) load(ctx context.Context, q *dbgen.Queries, class int64, subject pgtype.Int8) (*coverageData, error) {
	head, err := q.CoverageClass(ctx, class)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNoCoverage
	}
	if err != nil {
		return nil, fmt.Errorf("read the class: %w", err)
	}
	d := &coverageData{class: head, outcomes: map[int64][]coverageOutcome{}, evidence: map[int64]int64{}}
	topics, err := q.CoverageTopics(ctx, dbgen.CoverageTopicsParams{ClassLevelID: class, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the topics: %w", err)
	}
	rows := make([]choiceRow, len(topics))
	for i, t := range topics {
		rows[i] = choiceRow{Name: t.Name, Group: t.ChoiceGroup, GroupName: t.ChoiceName, Pick: int(t.ChoicePick), Optional: t.OptionalSubtopics}
	}
	for i, choice := range topicChoices(rows) {
		t := topics[i]
		d.topics = append(d.topics, coverageTopic{ID: t.ID, SubjectID: t.SubjectID, Name: t.Name, Choice: choice,
			Constructs: NewTopicConstructs(t.ConstructNumbers, t.ConstructNames, t.ConstructsAwaited)})
	}
	outcomes, err := q.CoverageOutcomes(ctx, dbgen.CoverageOutcomesParams{ClassLevelID: class, VersionID: head.VersionID, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the outcomes: %w", err)
	}
	for _, o := range outcomes {
		d.outcomes[o.TopicID] = append(d.outcomes[o.TopicID], coverageOutcome{ID: o.ID, Code: o.Code, Description: o.Description})
	}
	signals, err := q.CoverageSignals(ctx, dbgen.CoverageSignalsParams{ClassLevelID: class, VersionID: head.VersionID, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the resources: %w", err)
	}
	for _, sg := range signals {
		if kind := coverageKind(sg.Source); kind != "" && sg.TopicID.Valid {
			d.signals = append(d.signals, coverageSignal{Topic: sg.TopicID.Int64, Ref: sg.Source + ":" + sg.Ref, Kind: kind, State: sg.State, Outcomes: sg.Outcomes})
		}
	}
	evidence, err := q.CoverageEvidence(ctx, dbgen.CoverageEvidenceParams{ClassLevelID: class, VersionID: head.VersionID, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the evidence: %w", err)
	}
	for _, e := range evidence {
		d.evidence[e.CompetencyID] = e.Learners
	}
	d.exemptions, err = q.CoverageExemptions(ctx, dbgen.CoverageExemptionsParams{ClassLevelID: class, SubjectID: subject})
	if err != nil {
		return nil, fmt.Errorf("read the exemptions: %w", err)
	}
	return d, nil
}

func (d *coverageData) matrix(subject int64) []TopicCoverage {
	var topics []coverageTopic
	for _, t := range d.topics {
		if t.SubjectID == subject {
			topics = append(topics, t)
		}
	}
	return buildTopics(topics, d.outcomes, d.signals, d.exemptionList(), d.evidence)
}

func int8Ptr(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func (d *coverageData) curriculum() CoverageCurriculum {
	return CoverageCurriculum{ID: d.class.VersionID, ShortName: d.class.CurriculumName}
}

func (s *coverageStore) class(ctx context.Context, class int64) (*ClassCoverage, error) {
	q := dbgen.New(s.pool)
	d, err := s.load(ctx, q, class, pgtype.Int8{})
	if err != nil {
		return nil, err
	}
	subjects, err := q.CoverageSubjects(ctx, class)
	if err != nil {
		return nil, fmt.Errorf("read the subjects: %w", err)
	}
	out := &ClassCoverage{Class: CoverageRef{ID: d.class.ID, Name: d.class.Name}, Curriculum: d.curriculum(), Kinds: coverageKinds,
		Subjects: make([]SubjectCoverageSummary, 0, len(subjects))}
	for _, sub := range subjects {
		out.Subjects = append(out.Subjects, summarise(sub.ID, sub.Name, d.matrix(sub.ID)))
	}
	return out, nil
}

// subjectName is the subject's name when the class takes it.
func subjectName(ctx context.Context, q *dbgen.Queries, class, subject int64) (string, bool, error) {
	subjects, err := q.CoverageSubjects(ctx, class)
	if err != nil {
		return "", false, fmt.Errorf("read the subjects: %w", err)
	}
	for _, s := range subjects {
		if s.ID == subject {
			return s.Name, true, nil
		}
	}
	return "", false, nil
}

func (s *coverageStore) subject(ctx context.Context, class, subject int64) (*SubjectCoverage, error) {
	q := dbgen.New(s.pool)
	name, ok, err := subjectName(ctx, q, class, subject)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, errNoCoverage
	}
	d, err := s.load(ctx, q, class, pgtype.Int8{Int64: subject, Valid: true})
	if err != nil {
		return nil, err
	}
	out := &SubjectCoverage{Class: CoverageRef{ID: d.class.ID, Name: d.class.Name}, Subject: CoverageRef{ID: subject, Name: name},
		Curriculum: d.curriculum(), Kinds: coverageKinds, Topics: d.matrix(subject), Exemptions: make([]CoverageExemption, 0, len(d.exemptions))}
	for _, e := range d.exemptions {
		out.Exemptions = append(out.Exemptions, CoverageExemption{ID: e.ID, Kind: e.Kind, TopicID: int8Ptr(e.TopicID), TopicName: e.TopicName,
			Reason: e.Reason, CreatedByName: e.CreatedByName, CreatedAt: e.CreatedAt.Time})
	}
	return out, nil
}

// exempt marks a kind not applicable and returns the subject's coverage as it now stands.
func (s *coverageStore) exempt(ctx context.Context, in ExemptionInput, actor int64) (*SubjectCoverage, error) {
	q := dbgen.New(s.pool)
	if _, err := q.CoverageClass(ctx, in.ClassLevelID); errors.Is(err, pgx.ErrNoRows) {
		return nil, errBadExemption{"That class's level has no curriculum to cover."}
	} else if err != nil {
		return nil, fmt.Errorf("read the class: %w", err)
	}
	if _, ok, err := subjectName(ctx, q, in.ClassLevelID, in.SubjectID); err != nil {
		return nil, err
	} else if !ok {
		return nil, errBadExemption{"The class doesn't take that subject."}
	}
	var topic pgtype.Int8
	if in.TopicID != nil {
		ok, err := q.TopicInClassSubject(ctx, dbgen.TopicInClassSubjectParams{TopicID: *in.TopicID, ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
		if err != nil {
			return nil, fmt.Errorf("check the topic: %w", err)
		}
		if !ok {
			return nil, errBadExemption{"That topic isn't one of the class's topics in the subject."}
		}
		topic = pgtype.Int8{Int64: *in.TopicID, Valid: true}
	}
	ids, err := q.CreateCoverageExemption(ctx, dbgen.CreateCoverageExemptionParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID,
		TopicID: topic, Kind: in.Kind, Reason: in.Reason, CreatedBy: pgtype.Int8{Int64: actor, Valid: true}})
	if err != nil {
		return nil, fmt.Errorf("record the exemption: %w", err)
	}
	if len(ids) == 0 {
		return nil, errExemptionTwice
	}
	return s.subject(ctx, in.ClassLevelID, in.SubjectID)
}

// unexempt undoes an exemption and returns the subject's coverage as it now stands.
func (s *coverageStore) unexempt(ctx context.Context, id int64) (*SubjectCoverage, error) {
	rows, err := dbgen.New(s.pool).DeleteCoverageExemption(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("undo the exemption: %w", err)
	}
	if len(rows) == 0 {
		return nil, errNoCoverage
	}
	return s.subject(ctx, rows[0].ClassLevelID, rows[0].SubjectID)
}
