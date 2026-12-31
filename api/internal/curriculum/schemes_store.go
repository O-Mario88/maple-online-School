package curriculum

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Limits on what a scheme holds (the database checks the same).
const (
	maxSchemeWeeks   = 40 // entries; a term has at most 20 weeks, and a week may hold two topics
	maxSchemeWeek    = 20
	maxSchemePeriods = 40
	maxSchemeNote    = 1000
)

// schemeAccess is where the user writes schemes and where they approve them.
type schemeAccess struct {
	schools  []dbgen.SchemeSchoolsRow
	approves map[int64]bool
}

func accessFor(ctx context.Context, q *dbgen.Queries, user int64) (schemeAccess, error) {
	rows, err := q.SchemeSchools(ctx, dbgen.SchemeSchoolsParams{UserID: user, WriterRoles: roles.SchemeWriters, ApproverRoles: roles.SchemeApprovers})
	if err != nil {
		return schemeAccess{}, fmt.Errorf("scheme schools: %w", err)
	}
	a := schemeAccess{schools: rows, approves: map[int64]bool{}}
	for _, s := range rows {
		a.approves[s.ID] = s.Approves
	}
	return a, nil
}

func (a schemeAccess) school(id int64) (dbgen.SchemeSchoolsRow, bool) {
	i := slices.IndexFunc(a.schools, func(s dbgen.SchemeSchoolsRow) bool { return s.ID == id })
	if i < 0 {
		return dbgen.SchemeSchoolsRow{}, false
	}
	return a.schools[i], true
}

var errNotSchemeWriter = refuse(http.StatusForbidden,
	"Schemes of work are written by a school's class and subject teachers, headteacher, deputy and director of studies.")

func schemesPage(ctx context.Context, q *dbgen.Queries, user int64) (SchemesPage, error) {
	access, err := accessFor(ctx, q, user)
	if err != nil {
		return SchemesPage{}, err
	}
	if len(access.schools) == 0 {
		return SchemesPage{}, errNotSchemeWriter
	}
	var approverSchools []int64
	for _, s := range access.schools {
		if s.Approves {
			approverSchools = append(approverSchools, s.ID)
		}
	}
	rows, err := q.ListSchemes(ctx, dbgen.ListSchemesParams{UserID: user, ApproverSchools: approverSchools})
	if err != nil {
		return SchemesPage{}, fmt.Errorf("list schemes: %w", err)
	}
	choices, err := schemeChoices(ctx, q, user, access.schools)
	if err != nil {
		return SchemesPage{}, err
	}
	page := SchemesPage{Schemes: make([]SchemeSummary, 0, len(rows)), CanApprove: len(approverSchools) > 0, Choices: choices}
	for _, r := range rows {
		page.Schemes = append(page.Schemes, SchemeSummary{ID: r.ID, SchoolID: r.InstitutionID, SchoolName: r.SchoolName,
			TermName: r.TermName, ClassName: r.ClassName, SubjectName: r.SubjectName, AuthorName: r.AuthorName,
			Status: r.Status, Weeks: r.Weeks, Lessons: r.Lessons, Mine: r.AuthorID == user, UpdatedAt: r.UpdatedAt.Time})
	}
	return page, nil
}

// schemeChoices are, for each school, its terms and the classes at the levels it teaches with the subjects it teaches
// in them: a class's compulsory subjects and, once the school has set the class up (phase 6a), the electives it offers.
// A teacher who approves no schemes there has only the classes and subjects they teach.
func schemeChoices(ctx context.Context, q *dbgen.Queries, user int64, schools []dbgen.SchemeSchoolsRow) ([]SchemeChoice, error) {
	ids := make([]int64, 0, len(schools))
	for _, s := range schools {
		ids = append(ids, s.ID)
	}
	terms, err := q.SchemeSchoolTerms(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("scheme terms: %w", err)
	}
	taught, err := q.SchemeTaughtClasses(ctx, dbgen.SchemeTaughtClassesParams{UserID: user, SchoolIds: ids})
	if err != nil {
		return nil, fmt.Errorf("the classes they teach: %w", err)
	}
	byCountry := map[string][]curriculumClass{}
	out := make([]SchemeChoice, 0, len(schools))
	for _, s := range schools {
		if _, ok := byCountry[s.CountryCode]; !ok {
			if byCountry[s.CountryCode], err = countryClasses(ctx, q, s.CountryCode); err != nil {
				return nil, err
			}
		}
		classes, err := schoolSchemeClasses(ctx, q, s, byCountry[s.CountryCode])
		if err != nil {
			return nil, err
		}
		if !s.Approves {
			classes = taughtOf(classes, s.ID, taught)
		}
		choice := SchemeChoice{SchoolID: s.ID, SchoolName: s.Name, Approves: s.Approves, Terms: []SchemeChoiceTerm{}, Classes: classes}
		for _, t := range terms {
			if t.InstitutionID == s.ID {
				choice.Terms = append(choice.Terms, SchemeChoiceTerm{ID: t.ID, Name: t.Name, StartDate: isoDate(t.StartDate), EndDate: isoDate(t.EndDate)})
			}
		}
		out = append(out, choice)
	}
	return out, nil
}

// taughtOf keeps of a school's classes and subjects those a teacher teaches there.
func taughtOf(classes []SchemeChoiceClass, school int64, taught []dbgen.SchemeTaughtClassesRow) []SchemeChoiceClass {
	out := []SchemeChoiceClass{}
	for _, c := range classes {
		subjects := []SchemeChoiceSubject{}
		for _, sub := range c.Subjects {
			if slices.ContainsFunc(taught, func(t dbgen.SchemeTaughtClassesRow) bool {
				return t.InstitutionID == school && t.ClassLevelID == c.ID && (t.SubjectID == 0 || t.SubjectID == sub.ID)
			}) {
				subjects = append(subjects, sub)
			}
		}
		if len(subjects) > 0 {
			out = append(out, SchemeChoiceClass{ID: c.ID, Name: c.Name, LevelName: c.LevelName, Subjects: subjects})
		}
	}
	return out
}

func schoolSchemeClasses(ctx context.Context, q *dbgen.Queries, school dbgen.SchemeSchoolsRow, all []curriculumClass) ([]SchemeChoiceClass, error) {
	set, err := q.SchoolOfferingClasses(ctx, school.ID)
	if err != nil {
		return nil, fmt.Errorf("offering classes: %w", err)
	}
	offered, err := q.SchoolOfferedSubjects(ctx, school.ID)
	if err != nil {
		return nil, fmt.Errorf("offered subjects: %w", err)
	}
	out := []SchemeChoiceClass{}
	for _, c := range all {
		if !teachesLevel(school.SchoolLevel, c.LevelName) || len(c.Subjects) == 0 {
			continue
		}
		isSet := slices.ContainsFunc(set, func(o dbgen.SchoolOfferingClassesRow) bool { return o.ClassLevelID == c.ClassID })
		class := SchemeChoiceClass{ID: c.ClassID, Name: c.ClassName, LevelName: c.LevelName, Subjects: []SchemeChoiceSubject{}}
		for _, sub := range c.Subjects {
			teaches := !isSet || sub.Compulsory || slices.ContainsFunc(offered, func(o dbgen.SchoolOfferedSubjectsRow) bool {
				return o.ClassLevelID == c.ClassID && o.SubjectID == sub.ID
			})
			if teaches {
				class.Subjects = append(class.Subjects, SchemeChoiceSubject{ID: sub.ID, Name: sub.Name})
			}
		}
		out = append(out, class)
	}
	return out, nil
}

func isoDate(d pgtype.Date) string {
	if !d.Valid {
		return ""
	}
	return d.Time.Format("2006-01-02")
}

func createScheme(ctx context.Context, q *dbgen.Queries, user int64, in SchemeInput) (int64, error) {
	access, err := accessFor(ctx, q, user)
	if err != nil {
		return 0, err
	}
	if len(access.schools) == 0 {
		return 0, errNotSchemeWriter
	}
	if in.TermID <= 0 || in.ClassLevelID <= 0 || in.SubjectID <= 0 {
		return 0, refuse(http.StatusBadRequest, "Choose a term, a class and a subject.")
	}
	term, err := q.SchemeTerm(ctx, in.TermID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, refuse(http.StatusBadRequest, "No such term.")
	}
	if err != nil {
		return 0, fmt.Errorf("term: %w", err)
	}
	school, ok := access.school(term.InstitutionID)
	if !ok {
		return 0, refuse(http.StatusForbidden, "You write schemes of work only for your own school's terms.")
	}
	choices, err := schemeChoices(ctx, q, user, []dbgen.SchemeSchoolsRow{school})
	if err != nil {
		return 0, err
	}
	noClass, noSubject := "That is not a class you teach. Your school's leaders set who teaches each class.", "You do not teach that subject in that class."
	if school.Approves {
		noClass, noSubject = "Your school does not teach that class.", "Your school does not teach that subject in that class."
	}
	i := slices.IndexFunc(choices[0].Classes, func(c SchemeChoiceClass) bool { return c.ID == in.ClassLevelID })
	if i < 0 {
		return 0, refuse(http.StatusBadRequest, noClass)
	}
	if !slices.ContainsFunc(choices[0].Classes[i].Subjects, func(s SchemeChoiceSubject) bool { return s.ID == in.SubjectID }) {
		return 0, refuse(http.StatusBadRequest, noSubject)
	}
	// The class's curriculum version, chosen as the library's review chooses it (phase 6c); none before one is approved.
	version, err := q.ClassLevelVersion(ctx, in.ClassLevelID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("class version: %w", err)
	}
	id, err := q.CreateScheme(ctx, dbgen.CreateSchemeParams{InstitutionID: term.InstitutionID, TermID: in.TermID, ClassLevelID: in.ClassLevelID,
		SubjectID: in.SubjectID, AuthorID: user, CurriculumVersionID: pgtype.Int8{Int64: version, Valid: version != 0}})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return 0, refuse(http.StatusConflict, "You already have a scheme of work for that term, class and subject.")
	}
	if err != nil {
		return 0, fmt.Errorf("create scheme: %w", err)
	}
	if in.FromCurriculum {
		return id, weeksFromCurriculum(ctx, q, id, in, version, term)
	}
	return id, nil
}

// weeksFromCurriculum gives a new scheme the curriculum's topics for its term, in the curriculum's order over the weeks
// their periods take, each with the topic's competency and outcomes. They are where the teacher's own plan starts.
func weeksFromCurriculum(ctx context.Context, q *dbgen.Queries, scheme int64, in SchemeInput, version int64, term dbgen.SchemeTermRow) error {
	number, err := curriculumTerm(ctx, q, in.ClassLevelID, term)
	if err != nil {
		return err
	}
	topics, err := q.SchemeTopics(ctx, dbgen.SchemeTopicsParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if err != nil {
		return fmt.Errorf("topics: %w", err)
	}
	outcomes, err := q.SchemeTopicOutcomes(ctx, dbgen.SchemeTopicOutcomesParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, VersionID: version})
	if err != nil {
		return fmt.Errorf("topic outcomes: %w", err)
	}
	ofTopic := map[int64][]int64{}
	for _, o := range outcomes {
		ofTopic[o.TopicID] = append(ofTopic[o.TopicID], o.ID)
	}
	for i, w := range planWeeks(termTopics(topics, number), weeksBetween(term.StartDate, term.EndDate)) {
		entry, err := q.InsertSchemeEntry(ctx, dbgen.InsertSchemeEntryParams{SchemeID: scheme, Position: int32(i), Week: w.Week,
			TopicID: pgtype.Int8{Int64: w.Topic.ID, Valid: true}, Competency: w.Topic.Competency,
			Periods: pgtype.Int4{Int32: w.Periods, Valid: w.Periods > 0}})
		if err != nil {
			return fmt.Errorf("week from curriculum: %w", err)
		}
		if err := q.AddSchemeEntryOutcomes(ctx, dbgen.AddSchemeEntryOutcomesParams{EntryID: entry, Ids: ofTopic[w.Topic.ID]}); err != nil {
			return fmt.Errorf("week outcomes: %w", err)
		}
	}
	return nil
}

// curriculumTerm is which term of the class's curriculum a school's term is: by the ministry's calendar, else by the
// number in its name; 0 when neither says.
func curriculumTerm(ctx context.Context, q *dbgen.Queries, classLevel int64, term dbgen.SchemeTermRow) (int32, error) {
	number, err := q.SchemeTermNumber(ctx, dbgen.SchemeTermNumberParams{ClassLevelID: classLevel, TermStart: term.StartDate, TermEnd: term.EndDate})
	if errors.Is(err, pgx.ErrNoRows) {
		return termNamed(term.Name), nil
	}
	if err != nil {
		return 0, fmt.Errorf("the curriculum's term: %w", err)
	}
	return number, nil
}

// loadScheme reads a scheme the user may see: their own, or any at a school where they approve schemes.
func loadScheme(ctx context.Context, q *dbgen.Queries, user, id int64) (Scheme, error) {
	h, err := q.SchemeHeader(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Scheme{}, errNoScheme
	}
	if err != nil {
		return Scheme{}, fmt.Errorf("scheme: %w", err)
	}
	access, err := accessFor(ctx, q, user)
	if err != nil {
		return Scheme{}, err
	}
	approver := access.approves[h.InstitutionID]
	if h.AuthorID != user && !approver {
		return Scheme{}, errNoScheme
	}
	s := Scheme{ID: h.ID, SchoolID: h.InstitutionID, SchoolName: h.SchoolName, TermID: h.TermID, TermName: h.TermName,
		TermStart: isoDate(h.TermStart), TermEnd: isoDate(h.TermEnd), ClassLevelID: h.ClassLevelID, ClassName: h.ClassName,
		SubjectID: h.SubjectID, SubjectName: h.SubjectName, AuthorID: h.AuthorID, AuthorName: h.AuthorName, Status: h.Status,
		CanEdit: h.AuthorID == user, CanReview: approver && h.AuthorID != user && h.Status == "submitted",
		UpdatedAt: h.UpdatedAt.Time, versionID: h.CurriculumVersionID.Int64, approverHere: approver}
	if h.SubmittedAt.Valid {
		s.SubmittedAt = &h.SubmittedAt.Time
	}
	if h.ReviewDecision.Valid {
		s.Review = &SchemeReview{Decision: h.ReviewDecision.String, By: h.ReviewerName, At: h.ReviewedAt.Time, Note: h.ReviewNote}
	}
	if s.Weeks, err = schemeWeeks(ctx, q, id); err != nil {
		return Scheme{}, err
	}
	if s.Topics, s.Elements, err = schemeOptions(ctx, q, s); err != nil {
		return Scheme{}, err
	}
	return s, nil
}

func schemeWeeks(ctx context.Context, q *dbgen.Queries, id int64) ([]SchemeWeek, error) {
	entries, err := q.SchemeEntries(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("weeks: %w", err)
	}
	outcomes, err := q.SchemeEntryOutcomes(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("week outcomes: %w", err)
	}
	elements, err := q.SchemeEntryElements(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("week elements: %w", err)
	}
	lessons, err := q.SchemeEntryLessons(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("week lessons: %w", err)
	}
	weeks := make([]SchemeWeek, 0, len(entries))
	for _, e := range entries {
		w := SchemeWeek{ID: e.ID, Week: int(e.Week), TopicName: e.TopicName, SupplementaryTopic: e.SupplementaryTopic,
			Subtopic: e.Subtopic, Competency: e.Competency, LearningActivities: e.LearningActivities,
			TeachingResources: e.TeachingResources, AssessmentMethods: e.AssessmentMethods, Reflection: e.Reflection,
			OutcomeIDs: []int64{}, ElementIDs: []int64{}, Lessons: []SchemeLessonRef{}}
		if e.TopicID.Valid {
			w.TopicID = &e.TopicID.Int64
		}
		if e.Periods.Valid {
			p := int(e.Periods.Int32)
			w.Periods = &p
		}
		for _, o := range outcomes {
			if o.EntryID == e.ID {
				w.OutcomeIDs = append(w.OutcomeIDs, o.CompetencyID)
			}
		}
		for _, el := range elements {
			if el.EntryID == e.ID {
				w.ElementIDs = append(w.ElementIDs, el.ElementID)
			}
		}
		for _, l := range lessons {
			if l.EntryID == e.ID {
				w.Lessons = append(w.Lessons, SchemeLessonRef{ID: l.ID, Title: l.Title, UpdatedAt: l.UpdatedAt.Time})
			}
		}
		weeks = append(weeks, w)
	}
	return weeks, nil
}

// schemeOptions are what a week may be built from: the class's official topics in the subject with their outcomes on
// the scheme's curriculum version, and the version's generic skills and cross-cutting issues.
func schemeOptions(ctx context.Context, q *dbgen.Queries, s Scheme) ([]SchemeTopic, []SchemeElement, error) {
	topics, err := q.SchemeTopics(ctx, dbgen.SchemeTopicsParams{ClassLevelID: s.ClassLevelID, SubjectID: s.SubjectID})
	if err != nil {
		return nil, nil, fmt.Errorf("topics: %w", err)
	}
	outcomes, err := q.SchemeTopicOutcomes(ctx, dbgen.SchemeTopicOutcomesParams{ClassLevelID: s.ClassLevelID, SubjectID: s.SubjectID, VersionID: s.versionID})
	if err != nil {
		return nil, nil, fmt.Errorf("topic outcomes: %w", err)
	}
	elements, err := q.SchemeElements(ctx, s.versionID)
	if err != nil {
		return nil, nil, fmt.Errorf("elements: %w", err)
	}
	rows := make([]choiceRow, len(topics))
	for i, t := range topics {
		rows[i] = choiceRow{Name: t.Name, Group: t.ChoiceGroup, GroupName: t.ChoiceName, Pick: int(t.ChoicePick), Optional: t.OptionalSubtopics}
	}
	choices := topicChoices(rows)
	ids := make([]int64, len(topics))
	for i, t := range topics {
		ids[i] = t.ID
	}
	books, err := TopicBooks(ctx, q, ids)
	if err != nil {
		return nil, nil, err
	}
	outTopics := make([]SchemeTopic, 0, len(topics))
	for i, t := range topics {
		topic := SchemeTopic{ID: t.ID, Name: t.Name, Choice: choices[i],
			Constructs: NewTopicConstructs(t.ConstructNumbers, t.ConstructNames, t.ConstructsAwaited), Outcomes: []SchemeOutcome{},
			Chapter: books[t.ID].Chapter, Guide: books[t.ID].Guide}
		for _, o := range outcomes {
			if o.TopicID == t.ID {
				topic.Outcomes = append(topic.Outcomes, SchemeOutcome{ID: o.ID, Code: o.Code.String, Description: o.Description})
			}
		}
		outTopics = append(outTopics, topic)
	}
	outElements := make([]SchemeElement, 0, len(elements))
	for _, e := range elements {
		outElements = append(outElements, SchemeElement{ID: e.ID, Kind: e.Kind, Name: e.Name})
	}
	return outTopics, outElements, nil
}

func submitScheme(ctx context.Context, q *dbgen.Queries, user int64, s Scheme) error {
	if s.AuthorID != user {
		return refuse(http.StatusForbidden, "Only the scheme's author submits it.")
	}
	switch s.Status {
	case "submitted":
		return refuse(http.StatusConflict, "This scheme is already waiting for approval.")
	case "approved":
		return refuse(http.StatusConflict, "This scheme is already approved.")
	}
	if len(s.Weeks) == 0 {
		return refuse(http.StatusBadRequest, "Add the scheme's weeks before submitting it.")
	}
	if err := q.SetSchemeStatus(ctx, dbgen.SetSchemeStatusParams{ID: s.ID, Status: "submitted"}); err != nil {
		return fmt.Errorf("submit scheme: %w", err)
	}
	if !s.approverHere {
		return tellApprovers(ctx, q, s)
	}
	// An approver's own scheme needs nobody else's approval: nobody approves their own, and they approve the school's.
	return q.ReviewScheme(ctx, dbgen.ReviewSchemeParams{ID: s.ID, Status: "approved", Decision: pgtype.Text{String: "approve", Valid: true},
		Reviewer: pgtype.Int8{Int64: user, Valid: true}})
}

func reviewScheme(ctx context.Context, q *dbgen.Queries, user int64, s Scheme, in SchemeReviewInput) error {
	if s.AuthorID == user {
		return refuse(http.StatusForbidden, "Nobody approves their own scheme of work.")
	}
	if !s.approverHere {
		return refuse(http.StatusForbidden, "Schemes of work are approved by the headteacher, deputy and director of studies.")
	}
	if s.Status != "submitted" {
		return refuse(http.StatusConflict, "Only a scheme waiting for approval is reviewed.")
	}
	note := strings.TrimSpace(in.Note)
	status := map[string]string{"approve": "approved", "request_changes": "changes_requested"}[in.Decision]
	switch {
	case status == "":
		return refuse(http.StatusBadRequest, "Approve the scheme or request changes.")
	case in.Decision == "request_changes" && note == "":
		return refuse(http.StatusBadRequest, "Say what should change.")
	case len([]rune(note)) > maxSchemeNote:
		return refuse(http.StatusBadRequest, "Keep the note under 1,000 characters.")
	}
	if err := q.ReviewScheme(ctx, dbgen.ReviewSchemeParams{ID: s.ID, Status: status, Decision: pgtype.Text{String: in.Decision, Valid: true},
		Reviewer: pgtype.Int8{Int64: user, Valid: true}, Note: note}); err != nil {
		return fmt.Errorf("review scheme: %w", err)
	}
	told := inbox.Note{Kind: schemeNoteKind, Title: "Scheme of work approved: " + s.named(), Body: "You can plan its lessons.", Link: s.link()}
	if status != "approved" {
		told.Title, told.Body = "Changes asked for: "+s.named()+" scheme of work", note
	}
	return inbox.Notify(ctx, q, s.AuthorID, told)
}

const schemeNoteKind = "planning"

func (s Scheme) named() string { return s.ClassName + " " + s.SubjectName }
func (s Scheme) link() string  { return fmt.Sprintf("/curriculum?scheme=%d", s.ID) }

// tellApprovers tells the school's leaders who approve schemes that one is waiting for them.
func tellApprovers(ctx context.Context, q *dbgen.Queries, s Scheme) error {
	approvers, err := q.SchemeApprovers(ctx, dbgen.SchemeApproversParams{School: s.SchoolID, Roles: roles.SchemeApprovers})
	if err != nil {
		return fmt.Errorf("who approves schemes: %w", err)
	}
	for _, person := range approvers {
		if err := inbox.Notify(ctx, q, person, inbox.Note{Kind: schemeNoteKind, Title: "Scheme of work to approve: " + s.named(),
			Body: s.AuthorName + " sent it for approval.", Link: s.link()}); err != nil {
			return err
		}
	}
	return nil
}

func deleteScheme(ctx context.Context, q *dbgen.Queries, user, id int64) error {
	s, err := loadScheme(ctx, q, user, id)
	if err != nil {
		return err
	}
	if s.AuthorID != user {
		return refuse(http.StatusForbidden, "Only the scheme's author deletes it.")
	}
	lessons, err := q.CountSchemeLessons(ctx, id)
	if err != nil {
		return fmt.Errorf("count lessons: %w", err)
	}
	if lessons > 0 {
		return refuse(http.StatusConflict, "A scheme with lesson plans is kept; delete its lesson plans first.")
	}
	return q.DeleteScheme(ctx, id)
}
