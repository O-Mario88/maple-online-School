package curriculum

import (
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// SourceDocument is an NCDC document behind a level's curriculum (docs/curriculum-ncdc.md, N2): one Maple holds
// (verified, or reference when it is held only to check against) or one it still awaits. Maple stores what the
// document is, never its text.
type SourceDocument struct {
	Code      string `json:"code"`
	Title     string `json:"title"`
	Kind      string `json:"kind"`
	Authority string `json:"authority"`
	Year      *int32 `json:"year"`
	ISBN      string `json:"isbn"`
	Status    string `json:"status"`
	// Subject is the subject's code, or empty when the document covers several or none.
	Subject     string `json:"subject"`
	SubjectName string `json:"subject_name"`
	Note        string `json:"note"`
}

// LevelAssessment is how a level's subjects are assessed at the end of the cycle: each subject's assessment
// constructs and papers, from the curriculum version they belong to and the document that sets them.
type LevelAssessment struct {
	VersionLabel string              `json:"version_label"`
	Status       string              `json:"status"`
	Pages        string              `json:"pages"`
	Source       *CurriculumSource   `json:"source"`
	Subjects     []SubjectAssessment `json:"subjects"`
}

// SubjectAssessment is one subject's number of assessment constructs and end-of-cycle papers. Guideline is the
// constructs its assessment guidelines give (phase N5b), null until Maple holds them; ConstructsAwaited says the
// subject's topics are imported while its guidelines are not held yet. A guideline may print another number of
// constructs than Constructs, which is Table 1's (NR14).
type SubjectAssessment struct {
	ID                int64               `json:"id"`
	Code              string              `json:"code"`
	Name              string              `json:"name"`
	Constructs        int16               `json:"constructs"`
	Papers            int16               `json:"papers"`
	Guideline         *ConstructGuideline `json:"guideline"`
	ConstructsAwaited bool                `json:"constructs_awaited"`
}

// ConstructGuideline is a subject's assessment guidelines: their title and the constructs they give, in order.
type ConstructGuideline struct {
	Title      string                `json:"title"`
	Constructs []AssessmentConstruct `json:"constructs"`
}

// AssessmentConstruct is one construct as its guidelines' linkage table gives it, with the topics that count
// towards it in class and curriculum order. OtherName is the name the guidelines use elsewhere, empty when none (NR12).
type AssessmentConstruct struct {
	ID          int64            `json:"id"`
	Number      int16            `json:"number"`
	Name        string           `json:"name"`
	OtherName   string           `json:"other_name"`
	Description string           `json:"description"`
	Objective   string           `json:"objective"`
	Pages       string           `json:"pages"`
	Topics      []ConstructTopic `json:"topics"`
}

// ConstructTopic is a topic that counts towards a construct, with the class it is taught in.
type ConstructTopic struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Class string `json:"class"`
}

// TopicConstructs is the end-of-cycle assessment constructs a topic counts towards (phase N5b): those its subject's
// guidelines link it to, or, while Maple awaits the guidelines, none and the number Table 1 gives the subject.
type TopicConstructs struct {
	Items    []TopicConstruct `json:"items"`
	Awaiting int              `json:"awaiting"`
}

// TopicConstruct is a construct named with its number.
type TopicConstruct struct {
	Number int    `json:"number"`
	Name   string `json:"name"`
}

// NewTopicConstructs builds a topic's constructs from its query columns, nil when its curriculum sets none for it.
func NewTopicConstructs(numbers []int32, names []string, awaiting int32) *TopicConstructs {
	if len(numbers) == 0 && awaiting == 0 {
		return nil
	}
	items := make([]TopicConstruct, 0, len(numbers))
	for i, n := range numbers {
		items = append(items, TopicConstruct{Number: int(n), Name: names[i]})
	}
	return &TopicConstructs{Items: items, Awaiting: int(awaiting)}
}

func sourceDocument(r dbgen.ProgrammeSourcesRow) SourceDocument {
	d := SourceDocument{Code: r.Code, Title: r.Title, Kind: r.Kind, Authority: r.Authority, ISBN: r.Isbn, Status: r.Status,
		Subject: r.SubjectCode, SubjectName: r.SubjectName, Note: r.Note}
	if r.Year.Valid {
		y := r.Year.Int32
		d.Year = &y
	}
	return d
}

// attachSources gives each level its documents and the track those that serve every level, in the query's order.
func attachSources(p *Programme, rows []dbgen.ProgrammeSourcesRow) {
	for ti := range p.Tracks {
		track := &p.Tracks[ti]
		levels := map[int64]*ProgrammeLevel{}
		for li := range track.Levels {
			levels[track.Levels[li].ID] = &track.Levels[li]
		}
		for _, r := range rows {
			if r.TrackID != track.ID {
				continue
			}
			if !r.LevelID.Valid {
				track.Sources = append(track.Sources, sourceDocument(r))
				continue
			}
			// A level Maple does not offer (Nursery, NR6) is not listed, nor are its documents.
			if level, ok := levels[r.LevelID.Int64]; ok {
				level.Sources = append(level.Sources, sourceDocument(r))
			}
		}
	}
}

// attachAssessments gives each level the subject assessments of its newest version that has them; rows come
// ordered by level, then newest version first.
func attachAssessments(p *Programme, rows []dbgen.ProgrammeAssessmentsRow, constructs []dbgen.ProgrammeConstructsRow) {
	guidelines := constructGuidelines(constructs)
	byLevel := map[int64]*LevelAssessment{}
	chosen := map[int64]int64{}
	for _, r := range rows {
		if v, ok := chosen[r.LevelID]; ok && v != r.VersionID {
			continue
		}
		a, ok := byLevel[r.LevelID]
		if !ok {
			chosen[r.LevelID] = r.VersionID
			a = &LevelAssessment{VersionLabel: r.VersionLabel, Status: r.Status, Pages: r.Pages, Subjects: []SubjectAssessment{}}
			if r.SourceTitle != "" {
				a.Source = &CurriculumSource{Title: r.SourceTitle, Authority: r.SourceAuthority, ISBN: r.SourceIsbn, Status: r.SourceStatus}
				if r.SourceYear.Valid {
					y := r.SourceYear.Int32
					a.Source.Year = &y
				}
			}
			byLevel[r.LevelID] = a
		}
		g := guidelines[[2]int64{r.VersionID, r.SubjectID}]
		a.Subjects = append(a.Subjects, SubjectAssessment{ID: r.SubjectID, Code: r.SubjectCode, Name: r.SubjectName,
			Constructs: r.Constructs, Papers: r.Papers, Guideline: g, ConstructsAwaited: g == nil && r.Topics > 0})
	}
	for ti := range p.Tracks {
		for li := range p.Tracks[ti].Levels {
			level := &p.Tracks[ti].Levels[li]
			level.Assessment = byLevel[level.ID]
		}
	}
}

// constructGuidelines groups the constructs by version and subject, in the query's order.
func constructGuidelines(rows []dbgen.ProgrammeConstructsRow) map[[2]int64]*ConstructGuideline {
	out := map[[2]int64]*ConstructGuideline{}
	for _, r := range rows {
		key := [2]int64{r.VersionID, r.SubjectID}
		g, ok := out[key]
		if !ok {
			g = &ConstructGuideline{Title: r.SourceTitle, Constructs: []AssessmentConstruct{}}
			out[key] = g
		}
		topics := make([]ConstructTopic, 0, len(r.TopicIds))
		for i, id := range r.TopicIds {
			topics = append(topics, ConstructTopic{ID: id, Name: r.TopicNames[i], Class: r.TopicClasses[i]})
		}
		g.Constructs = append(g.Constructs, AssessmentConstruct{ID: r.ID, Number: r.Number, Name: r.Name, OtherName: r.OtherName,
			Description: r.Description, Objective: r.Objective, Pages: r.Pages, Topics: topics})
	}
	return out
}
