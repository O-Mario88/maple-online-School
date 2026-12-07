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

// SubjectAssessment is one subject's number of assessment constructs and end-of-cycle papers.
type SubjectAssessment struct {
	ID         int64  `json:"id"`
	Code       string `json:"code"`
	Name       string `json:"name"`
	Constructs int16  `json:"constructs"`
	Papers     int16  `json:"papers"`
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
func attachAssessments(p *Programme, rows []dbgen.ProgrammeAssessmentsRow) {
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
		a.Subjects = append(a.Subjects, SubjectAssessment{ID: r.SubjectID, Code: r.SubjectCode, Name: r.SubjectName,
			Constructs: r.Constructs, Papers: r.Papers})
	}
	for ti := range p.Tracks {
		for li := range p.Tracks[ti].Levels {
			level := &p.Tracks[ti].Levels[li]
			level.Assessment = byLevel[level.ID]
		}
	}
}
