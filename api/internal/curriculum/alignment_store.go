package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// alignmentStore reads and writes the review (migration 00052). Every change is one transaction with its event.
type alignmentStore struct{ pool *pgxpool.Pool }

func (s *alignmentStore) levelPage(ctx context.Context, level int64, status string, page int) (LevelPage, error) {
	q := dbgen.New(s.pool)
	lvl, err := q.AlignmentLevel(ctx, level)
	if errors.Is(err, pgx.ErrNoRows) {
		return LevelPage{}, errNoResource
	}
	if err != nil {
		return LevelPage{}, fmt.Errorf("alignment level: %w", err)
	}
	counts := make(map[string]int64, len(alignmentStatuses))
	for _, st := range alignmentStatuses {
		counts[st] = 0
	}
	rows, err := q.AlignmentCounts(ctx, level)
	if err != nil {
		return LevelPage{}, fmt.Errorf("alignment counts: %w", err)
	}
	for _, r := range rows {
		counts[r.Status] = r.N
	}
	list, err := q.AlignmentResources(ctx, dbgen.AlignmentResourcesParams{LevelID: level, Status: status,
		PageSize: alignmentPageSize, PageOffset: int32((page - 1) * alignmentPageSize)})
	if err != nil {
		return LevelPage{}, fmt.Errorf("alignment resources: %w", err)
	}
	out := LevelPage{Level: reviewLevel(lvl), Counts: counts, Page: page, PageSize: alignmentPageSize, Resources: make([]ResourceSummary, 0, len(list))}
	for _, r := range list {
		out.Total = r.Total
		out.Resources = append(out.Resources, ResourceSummary{Kind: r.Kind, ID: r.Ref, Title: r.Title, Type: r.Type, ClassName: r.ClassName,
			SubjectName: r.SubjectName, Status: r.Status, PaperLabel: r.PaperLabel, Mappings: r.Mappings, ReviewedAt: timeOrNil(r.ReviewedAt)})
	}
	return out, nil
}

func reviewLevel(l dbgen.AlignmentLevelRow) ReviewLevel {
	return ReviewLevel{ID: l.ID, Name: l.Name, Curriculum: ReviewCurriculum{ID: l.VersionID, Name: l.DisplayName, ShortName: l.ShortName}}
}

func timeOrNil(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

// review loads one resource's review through db (the pool, or a transaction that just changed it).
func (s *alignmentStore) review(ctx context.Context, db dbgen.DBTX, kind, ref string) (Review, error) {
	q := dbgen.New(db)
	res, err := q.AlignmentResource(ctx, dbgen.AlignmentResourceParams{Kind: kind, Ref: ref})
	if errors.Is(err, pgx.ErrNoRows) {
		return Review{}, errNoResource
	}
	if err != nil {
		return Review{}, fmt.Errorf("alignment resource: %w", err)
	}
	lvl, err := q.AlignmentLevel(ctx, res.LevelID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Review{}, errNoResource
	}
	if err != nil {
		return Review{}, fmt.Errorf("alignment level: %w", err)
	}
	mappings, err := s.mappings(ctx, q, kind, ref)
	if err != nil {
		return Review{}, err
	}
	history, err := s.history(ctx, q, kind, ref)
	if err != nil {
		return Review{}, err
	}
	return Review{
		ResourceSummary: ResourceSummary{Kind: kind, ID: ref, Title: res.Title, Type: res.Type, ClassName: res.ClassName, SubjectName: res.SubjectName,
			Status: res.Status, PaperLabel: res.PaperLabel, Mappings: int64(len(mappings)), ReviewedAt: timeOrNil(res.ReviewedAt)},
		Note: res.Note, ReviewedByName: res.ReviewedByName, Level: reviewLevel(lvl), MappingList: mappings, History: history,
	}, nil
}

func (s *alignmentStore) mappings(ctx context.Context, q *dbgen.Queries, kind, ref string) ([]Mapping, error) {
	rows, err := q.AlignmentMappings(ctx, dbgen.AlignmentMappingsParams{Kind: kind, Ref: ref})
	if err != nil {
		return nil, fmt.Errorf("alignment mappings: %w", err)
	}
	out := make([]Mapping, 0, len(rows))
	ids := make([]int64, 0, len(rows))
	at := map[int64]int{}
	for i, r := range rows {
		m := Mapping{ID: r.ID, ClassLevelID: r.ClassLevelID, ClassName: r.ClassName, SubjectID: r.SubjectID, SubjectName: r.SubjectName,
			TopicName: r.TopicName, PartKind: r.PartKind, PartLabel: r.PartLabel, Pages: r.Pages,
			Competencies: []MappedCompetency{}, Elements: []MappedElement{}}
		if r.TopicID.Valid {
			m.TopicID = &r.TopicID.Int64
		}
		if r.Marks.Valid {
			m.Marks = &r.Marks.Int32
		}
		out, ids, at[r.ID] = append(out, m), append(ids, r.ID), i
	}
	comps, err := q.AlignmentMappingCompetencies(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("mapping outcomes: %w", err)
	}
	for _, c := range comps {
		m := &out[at[c.MappingID]]
		m.Competencies = append(m.Competencies, MappedCompetency{ID: c.ID, Description: c.Description})
	}
	elems, err := q.AlignmentMappingElements(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("mapping elements: %w", err)
	}
	for _, e := range elems {
		m := &out[at[e.MappingID]]
		m.Elements = append(m.Elements, MappedElement{ID: e.ID, Kind: e.Kind, Code: e.Code, Name: e.Name})
	}
	return out, nil
}

func (s *alignmentStore) history(ctx context.Context, q *dbgen.Queries, kind, ref string) ([]AlignmentEvent, error) {
	rows, err := q.AlignmentHistory(ctx, dbgen.AlignmentHistoryParams{Kind: kind, Ref: ref})
	if err != nil {
		return nil, fmt.Errorf("alignment history: %w", err)
	}
	out := make([]AlignmentEvent, 0, len(rows))
	for _, r := range rows {
		detail := map[string]any{}
		if err := json.Unmarshal(r.Detail, &detail); err != nil {
			return nil, fmt.Errorf("alignment event detail: %w", err)
		}
		out = append(out, AlignmentEvent{Action: r.Action, Detail: detail, ActorName: r.ActorName, At: r.CreatedAt.Time})
	}
	return out, nil
}

// change runs fn on the resource's current review in one transaction, then returns the review as it now stands.
func (s *alignmentStore) change(ctx context.Context, kind, ref string, fn func(q *dbgen.Queries, now Review) error) (Review, error) {
	var out Review
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		lock := dbgen.New(tx).LockAlignmentItem
		if kind == kindPapers {
			lock = dbgen.New(tx).LockAlignmentPaper
		}
		if err := lock(ctx, ref); err != nil {
			return fmt.Errorf("lock resource: %w", err)
		}
		now, err := s.review(ctx, tx, kind, ref)
		if err != nil {
			return err
		}
		if err := fn(dbgen.New(tx), now); err != nil {
			return err
		}
		out, err = s.review(ctx, tx, kind, ref)
		return err
	})
	return out, err
}

func event(ctx context.Context, q *dbgen.Queries, actor int64, kind, ref, action string, detail map[string]any) error {
	b, err := json.Marshal(detail)
	if err != nil {
		return fmt.Errorf("alignment event: %w", err)
	}
	if err := q.AddAlignmentEvent(ctx, dbgen.AddAlignmentEventParams{Kind: kind, Ref: ref, Action: action, Detail: b,
		Actor: pgtype.Int8{Int64: actor, Valid: true}}); err != nil {
		return fmt.Errorf("alignment event: %w", err)
	}
	return nil
}

func (s *alignmentStore) setReview(ctx context.Context, actor int64, kind, ref string, in ReviewInput) (Review, error) {
	return s.change(ctx, kind, ref, func(q *dbgen.Queries, now Review) error {
		if kind == kindPapers && in.PaperLabel == "" {
			in.PaperLabel = now.PaperLabel // a status change alone keeps the paper's label
		}
		in, err := checkReview(kind, len(now.MappingList), in)
		if err != nil {
			return err
		}
		reviewer := pgtype.Int8{Int64: actor, Valid: true}
		if kind == kindItems {
			err = q.UpsertItemAlignment(ctx, dbgen.UpsertItemAlignmentParams{Ref: ref, VersionID: now.Level.Curriculum.ID, Status: in.Status, Note: in.Note, Reviewer: reviewer})
		} else {
			err = q.UpsertPaperAlignment(ctx, dbgen.UpsertPaperAlignmentParams{Ref: ref, VersionID: now.Level.Curriculum.ID, Status: in.Status, Note: in.Note, Reviewer: reviewer})
			if err == nil {
				err = q.SetPaperLabel(ctx, dbgen.SetPaperLabelParams{Ref: ref, Label: in.PaperLabel})
			}
		}
		if err != nil {
			return fmt.Errorf("save review: %w", err)
		}
		detail := map[string]any{"status": in.Status, "was": now.Status, "note": in.Note}
		if kind == kindPapers {
			detail["paper_label"] = in.PaperLabel
		}
		return event(ctx, q, actor, kind, ref, "status", detail)
	})
}

func (s *alignmentStore) addMapping(ctx context.Context, actor int64, kind, ref string, in MappingInput) (Review, error) {
	return s.change(ctx, kind, ref, func(q *dbgen.Queries, now Review) error {
		if err := checkMappingRefs(ctx, q, now.Level, in); err != nil {
			return err
		}
		topic := pgtype.Int8{}
		if in.TopicID != nil {
			topic = pgtype.Int8{Int64: *in.TopicID, Valid: true}
		}
		marks := pgtype.Int4{}
		if in.Marks != nil {
			marks = pgtype.Int4{Int32: *in.Marks, Valid: true}
		}
		id, err := q.AddMapping(ctx, dbgen.AddMappingParams{Kind: kind, Ref: ref, VersionID: now.Level.Curriculum.ID, ClassLevelID: in.ClassLevelID,
			SubjectID: in.SubjectID, TopicID: topic, PartKind: in.PartKind, PartLabel: in.PartLabel, Pages: in.Pages, Marks: marks,
			CreatedBy: pgtype.Int8{Int64: actor, Valid: true}})
		if err != nil {
			return fmt.Errorf("add mapping: %w", err)
		}
		if err := q.AddMappingCompetencies(ctx, dbgen.AddMappingCompetenciesParams{MappingID: id, Ids: in.CompetencyIDs}); err != nil {
			return fmt.Errorf("mapping outcomes: %w", err)
		}
		if err := q.AddMappingElements(ctx, dbgen.AddMappingElementsParams{MappingID: id, Ids: in.ElementIDs}); err != nil {
			return fmt.Errorf("mapping elements: %w", err)
		}
		return event(ctx, q, actor, kind, ref, "mapping_added", map[string]any{"mapping": id, "class_level_id": in.ClassLevelID,
			"subject_id": in.SubjectID, "topic_id": in.TopicID, "part_kind": in.PartKind, "part_label": in.PartLabel, "pages": in.Pages})
	})
}

// checkMappingRefs checks the mapping's class, subject, topic, outcomes and elements belong to the level's curriculum.
func checkMappingRefs(ctx context.Context, q *dbgen.Queries, level ReviewLevel, in MappingInput) error {
	fits, err := q.MappingClassFits(ctx, dbgen.MappingClassFitsParams{ClassLevelID: in.ClassLevelID, LevelID: level.ID, SubjectID: in.SubjectID})
	if err != nil {
		return fmt.Errorf("mapping class: %w", err)
	}
	if !fits {
		return errBadReview{"Choose a class in " + level.Name + " and a subject that class offers."}
	}
	if in.TopicID != nil {
		ok, err := q.MappingTopicFits(ctx, dbgen.MappingTopicFitsParams{TopicID: *in.TopicID, ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
		if err != nil {
			return fmt.Errorf("mapping topic: %w", err)
		}
		if !ok {
			return errBadReview{"Choose a topic of that class and subject."}
		}
		n, err := q.CountTopicCompetencies(ctx, dbgen.CountTopicCompetenciesParams{TopicID: *in.TopicID, Ids: in.CompetencyIDs})
		if err != nil {
			return fmt.Errorf("mapping outcomes: %w", err)
		}
		if int(n) != len(in.CompetencyIDs) {
			return errBadReview{"Choose outcomes of that topic."}
		}
	}
	n, err := q.CountVersionElements(ctx, dbgen.CountVersionElementsParams{VersionID: level.Curriculum.ID, Ids: in.ElementIDs})
	if err != nil {
		return fmt.Errorf("mapping elements: %w", err)
	}
	if int(n) != len(in.ElementIDs) {
		return errBadReview{"Choose generic skills, values or cross-cutting issues of " + level.Curriculum.ShortName + "."}
	}
	return nil
}

func (s *alignmentStore) removeMapping(ctx context.Context, actor int64, kind, ref string, mapping int64) error {
	_, err := s.change(ctx, kind, ref, func(q *dbgen.Queries, now Review) error {
		if (now.Status == "aligned" || now.Status == "partially_aligned") && len(now.MappingList) == 1 && now.MappingList[0].ID == mapping {
			return errBadReview{"An aligned resource keeps at least one mapping. Change its status first."}
		}
		gone, err := q.RemoveMapping(ctx, dbgen.RemoveMappingParams{MappingID: mapping, Kind: kind, Ref: ref})
		if errors.Is(err, pgx.ErrNoRows) {
			return errNoResource
		}
		if err != nil {
			return fmt.Errorf("remove mapping: %w", err)
		}
		return event(ctx, q, actor, kind, ref, "mapping_removed", map[string]any{"mapping": mapping, "part_kind": gone.PartKind, "part_label": gone.PartLabel})
	})
	return err
}
