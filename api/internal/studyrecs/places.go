package studyrecs

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerlink"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What a recommendation opens (audit F-18, F-27 and F-55). Every kind names a thing Maple keeps, by a library item's id
// or a typed reference such as "exercise:12", so it can be checked when it is set and again when it is opened: that it
// exists, that its teacher may set it, that it suits the learner, and that the pages or minutes named are really there.

const maxPageNumber = 5000

// refPrefix is what the reference of each kind begins with. A video or a book is a library item, and has none.
var refPrefix = map[string]string{
	"exercise": "exercise", "assignment": "assignment", "activity": "activity", "project": "activity", "practical": "activity",
	"lesson": "lesson", "live_session": "lesson", "recording": "recording", "past_paper": "paper", "squad": "squad",
}

// itemKinds are the kinds kept as library items.
var itemKinds = []string{"library_item", "video"}

const (
	alreadySecure = "Already shows this outcome. Set it to consolidate or as a challenge instead."
	alreadyTried  = "Two rounds with this haven't helped them. Choose something different."
	otherLevel    = "Written for a class above theirs, or another curriculum. Choose one at their level."
	outcomeAbove  = "This outcome belongs to a class above theirs, or another curriculum."
	noCheck       = "The work that checks this isn't set for them."
)

// splitRef reads a typed reference.
func splitRef(ref string) (prefix string, id int64, ok bool) {
	prefix, number, found := strings.Cut(ref, ":")
	id, err := strconv.ParseInt(number, 10, 64)
	return prefix, id, found && err == nil && id > 0
}

// checkRef is whether the resource names its thing in the way its kind does.
func (r resource) checkRef() error {
	if slices.Contains(itemKinds, r.Kind) {
		if r.ContentItem == "" {
			return inputError("Choose the library item.")
		}
		return nil
	}
	want, known := refPrefix[r.Kind]
	if !known {
		return inputError("Choose something Maple can open. A sheet of your own goes in the library, or in what to do if it can't be opened.")
	}
	if prefix, _, ok := splitRef(r.Ref); !ok || prefix != want {
		return inputError("Choose what to study from the list, so that it opens for the learner.")
	}
	return nil
}

var pageRun = regexp.MustCompile(`^(\d{1,4})(?:\s*[-\x{2013}]\s*(\d{1,4}))?$`)

// checkSegment is whether the pages or minutes named can be there. length is the recording's in seconds, 0 where nobody
// recorded it. A book's number of pages is not kept, so a page past its end is not caught.
func (r resource) checkSegment(length int) error {
	timed := slices.Contains([]string{"video", "recording", "lesson", "live_session"}, r.Kind)
	if r.Pages != "" {
		if r.Kind != "library_item" {
			return inputError("Only a book has pages.")
		}
		for _, part := range strings.Split(r.Pages, ",") {
			m := pageRun.FindStringSubmatch(strings.TrimSpace(part))
			if m == nil {
				return inputError("Give the pages as numbers, such as 18-19.")
			}
			from, _ := strconv.Atoi(m[1])
			to := from
			if m[2] != "" {
				to, _ = strconv.Atoi(m[2])
			}
			if from < 1 || to < from || to > maxPageNumber {
				return inputError("Give the pages as numbers, such as 18-19.")
			}
		}
	}
	if r.StartSeconds == nil && r.EndSeconds == nil {
		return nil
	}
	if !timed {
		return inputError("Only a video or a recording has minutes.")
	}
	start := 0
	if r.StartSeconds != nil {
		start = *r.StartSeconds
	}
	if start < 0 || (length > 0 && start >= length) {
		return inputError("The start isn't in the recording.")
	}
	if r.EndSeconds != nil && (*r.EndSeconds <= start || (length > 0 && *r.EndSeconds > length)) {
		return inputError("The end isn't in the recording.")
	}
	return nil
}

// resolvers read a kind's title and length in seconds (0 where it has none), for a teacher who may set it: what is
// Maple's, their school's or their own class's. $1 is its id and $2 the teacher.
var resolvers = map[string]string{
	"exercise": `SELECT e.title, 0 FROM exercises e WHERE e.id = $1 AND e.status = 'published'
		AND (e.origin = 'maple' OR e.institution_id IN (` + theirSchools + `))`,
	"activity": `SELECT a.title, 0 FROM learning_activities a WHERE a.id = $1 AND a.status = 'published' AND NOT a.follow_up_only
		AND (a.origin = 'maple' OR a.created_by = $2 OR a.institution_id IN (` + theirSchools + `))`,
	"assignment": `SELECT a.title, 0 FROM assessments_assessment a WHERE a.id = $1 AND a.is_published AND (a.created_by_id = $2 OR EXISTS (
		SELECT 1 FROM assessment_classes t LEFT JOIN teacher_class_spaces s ON s.id = t.space_id
		JOIN classes_class c ON c.id = COALESCE(t.class_id, s.class_id) WHERE t.assessment_id = a.id AND c.teacher_id = $2))`,
	"lesson": `SELECT l.title, COALESCE(` + lessonLength + `, 0)::int FROM lessons_lesson l JOIN classes_class c ON c.id = l.parent_class_id
		WHERE l.id = $1 AND l.access_mode <> 'draft' AND c.teacher_id = $2`,
	"recording": `SELECT l.title, ` + lessonLength + `::int FROM lessons_lesson l JOIN classes_class c ON c.id = l.parent_class_id
		WHERE l.id = $1 AND l.access_mode <> 'draft' AND c.teacher_id = $2 AND ` + lessonLength + ` IS NOT NULL`,
	"paper": `SELECT concat_ws(' ', p.exam, p.year, p.subject_name, p.paper), 0 FROM practice_papers p WHERE p.id = $1 AND p.published
		AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id) AND $2::bigint > 0`,
	"squad": `SELECT q.name, 0 FROM study_squads q JOIN classes_class c ON c.id = q.class_id WHERE q.id = $1 AND q.ended_at IS NULL AND c.teacher_id = $2`,
}

const (
	theirSchools = `SELECT m.institution_id FROM institutions_institutionmembership m WHERE m.user_id = $2 AND m.status = 'active'`
	lessonLength = `(SELECT r.duration FROM lessons_lessonrecording r WHERE r.lesson_id = l.id ORDER BY r.created_at DESC, r.id DESC LIMIT 1)`
)

// notThere is what a teacher is told when the thing they chose can't be set, whatever the reason.
const notThere = "That isn't available to set. Choose another."

// resolveTitle is the resource's title, once it is certain it exists, its teacher may set it and the place named is in it.
func resolveTitle(ctx context.Context, db dbgen.DBTX, teacher int64, r resource) (string, error) {
	var title string
	var length int
	var err error
	if slices.Contains(itemKinds, r.Kind) {
		title, length, err = libraryItem(ctx, db, teacher, r)
	} else {
		prefix, id, _ := splitRef(r.Ref)
		err = db.QueryRow(ctx, resolvers[prefix], id, teacher).Scan(&title, &length)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", inputError(notThere)
	}
	if err != nil {
		return "", fmt.Errorf("what to study: %w", err)
	}
	if err := r.checkKind(ctx, db); err != nil {
		return "", err
	}
	if err := r.checkQuestion(ctx, db); err != nil {
		return "", err
	}
	return title, r.checkSegment(length)
}

// checkKind is whether an activity is the kind it is set as.
func (r resource) checkKind(ctx context.Context, db dbgen.DBTX) error {
	if refPrefix[r.Kind] != "activity" {
		return nil
	}
	want := map[string]string{"activity": "integration", "project": "project", "practical": "practical"}[r.Kind]
	_, id, _ := splitRef(r.Ref)
	var kind string
	if err := db.QueryRow(ctx, `SELECT kind FROM learning_activities WHERE id = $1`, id).Scan(&kind); err != nil {
		return fmt.Errorf("the activity's kind: %w", err)
	}
	if kind != want {
		return inputError(notThere)
	}
	return nil
}

// checkQuestion is whether a past paper has the question named.
func (r resource) checkQuestion(ctx context.Context, db dbgen.DBTX) error {
	if r.Question == "" {
		return nil
	}
	if r.Kind != "past_paper" {
		return inputError("Only a past paper has question numbers.")
	}
	_, id, _ := splitRef(r.Ref)
	var there bool
	if err := db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM practice_questions WHERE paper_id = $1 AND n::text = $2)`, id, strings.TrimSpace(r.Question)).Scan(&there); err != nil {
		return fmt.Errorf("the paper's question: %w", err)
	}
	if !there {
		return inputError("The paper has no question with that number.")
	}
	return nil
}

// libraryItem is a published item the reader opens and this teacher can see: Maple's, their school's, shared with a class
// they teach, or their own. A teacher's guide holds the answers, so it is never set.
func libraryItem(ctx context.Context, db dbgen.DBTX, teacher int64, r resource) (title string, length int, err error) {
	err = db.QueryRow(ctx, `
		SELECT i.title, COALESCE(i.duration_seconds, 0)::int FROM resources_contentitem i
		WHERE i.id::text = $1 AND i.publication_status = 'published' AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
		  AND ($3 <> 'video' OR i.content_type = 'video')
		  AND NOT EXISTS (SELECT 1 FROM library_files f WHERE f.item_id = i.id AND f.content_type <> 'application/pdf')
		  AND (i.visibility_scope = 'global' OR i.uploaded_by_id = $2 OR i.owner_institution_id IN (`+theirSchools+`)
		       OR EXISTS (SELECT 1 FROM resources_contentvisibilityrule v JOIN classes_class c ON c.id = v.target_class_id
		                  WHERE v.content_item_id = i.id AND c.teacher_id = $2))`, r.ContentItem, teacher, r.Kind).Scan(&title, &length)
	return title, length, err
}

// opening is what a learner's tap on the study opens, or why it can't be set for them.
type opening struct{ link, reason string }

// openers read, for each of the learners $2, the page the thing with id $1 opens for them; no row is that it doesn't.
// $3 is whether work above their class is meant.
var openers = map[string]struct{ query, reason string }{
	"exercise": {`SELECT u.id, '/learn/subjects/' || learner_subject_key(u.id, e.class_level_id, e.subject_id) || '?tab=exercises&exercise=' || e.id
		FROM accounts_user u JOIN exercises e ON e.id = $1 WHERE u.id = ANY($2) AND e.status = 'published' AND $3::boolean IS NOT NULL
		  AND learner_subject_key(u.id, e.class_level_id, e.subject_id) IS NOT NULL
		  AND (e.origin = 'maple' OR e.institution_id IN (SELECT m.institution_id FROM institutions_institutionmembership m
		       WHERE m.user_id = u.id AND m.status = 'active'))`, "This exercise isn't for a subject and class they study."},
	"assignment": {`SELECT u.id, '/learn/assignments/' || a.id FROM accounts_user u JOIN assessments_assessment a ON a.id = $1
		WHERE u.id = ANY($2) AND $3::boolean IS NOT NULL AND ` + strings.ReplaceAll(learnerwork.Visible, "$1", "u.id"), "This assignment wasn't set for them."},
	"lesson":    {lessonOpener, "This lesson belongs to a class they aren't in."},
	"recording": {lessonOpener + ` AND ` + lessonLength + ` IS NOT NULL`, "This lesson belongs to a class they aren't in."},
	"paper": {`SELECT u.id, '/learn/paper?id=' || p.id FROM accounts_user u JOIN practice_papers p ON p.id = $1
		WHERE u.id = ANY($2) AND p.published AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id)
		  AND (p.curriculum_neutral OR p.curriculum_id IN (` + theirCurricula + `))
		  AND learner_level_suits(u.id, (SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		      WHERE cl.name = p.class_level AND el.track_id = p.curriculum_id LIMIT 1), $3)`, otherLevel},
	"squad": {`SELECT u.id, '/learn/squads/' || q.slug FROM accounts_user u JOIN study_squads q ON q.id = $1
		JOIN study_squad_standing_members m ON m.squad_id = q.id AND m.user_id = u.id
		WHERE u.id = ANY($2) AND q.ended_at IS NULL AND $3::boolean IS NOT NULL`, "They aren't in this squad."},
}

const (
	lessonOpener = `SELECT u.id, '/learn/lesson?id=' || l.id FROM accounts_user u JOIN lessons_lesson l ON l.id = $1
		WHERE u.id = ANY($2) AND $3::boolean IS NOT NULL AND l.access_mode <> 'draft' AND EXISTS (SELECT 1 FROM classes_classenrollment e
		    WHERE e.enrolled_class_id = l.parent_class_id AND e.student_id = u.id AND e.status = 'active')`
	theirCurricula = `SELECT el.track_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN curriculum_classlevel cl ON cl.id = c.class_level_id JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE e.student_id = u.id AND e.status = 'active' UNION SELECT s.track_id FROM account_setups s WHERE s.account_id = u.id`
)

const activityReason = "This work isn't set for them."

// opens is what the resource opens for each learner, asked when it is set and again each time it is shown. above is
// whether work above their class is meant, as a challenge or an exam paper is. A learner it opens nothing for is given
// the reason in place of a link.
func opens(ctx context.Context, db dbgen.DBTX, r resource, learners []int64, above bool) (map[int64]opening, error) {
	links, reason := map[int64]string{}, notThere
	var err error
	switch prefix, id, ok := splitRef(r.Ref); {
	case r.ContentItem != "":
		reason = otherLevel
		links, err = linksFrom(ctx, db, `SELECT u.id, i.id::text FROM accounts_user u JOIN resources_contentitem i ON i.id::text = $1
			WHERE u.id = ANY($2) AND i.publication_status = 'published' AND i.archived_at IS NULL
			  AND learner_level_suits(u.id, i.class_level_id, $3)
			  -- A teacher's own private item is theirs to give only while they teach the learner.
			  AND (i.visibility_scope <> 'private' OR EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
			       WHERE e.student_id = u.id AND e.status = 'active' AND c.teacher_id = i.uploaded_by_id))`, r.ContentItem, learners, above)
		for learner, item := range links {
			links[learner] = readerLink(item, r.Pages)
		}
	case ok && prefix == "activity":
		reason = activityReason
		links, err = activityLinks(ctx, db, id, learners)
	case ok && openers[prefix].query != "":
		reason = openers[prefix].reason
		links, err = linksFrom(ctx, db, openers[prefix].query, id, learners, above)
	}
	if err != nil {
		return nil, err
	}
	out := make(map[int64]opening, len(learners))
	for _, learner := range learners {
		o := opening{reason: reason}
		if link := links[learner]; link != "" {
			o = opening{link: link + r.placeQuery(link)}
		}
		out[learner] = o
	}
	return out, nil
}

// placeQuery takes a recording's page to the minute named and a paper to its question.
func (r resource) placeQuery(link string) string {
	if r.Question != "" && strings.HasPrefix(link, "/learn/paper?") {
		return "&question=" + url.QueryEscape(r.Question)
	}
	if r.StartSeconds == nil || *r.StartSeconds == 0 || !strings.Contains(link, "/learn/lesson?") {
		return ""
	}
	return "&t=" + strconv.Itoa(*r.StartSeconds)
}

func linksFrom(ctx context.Context, db dbgen.DBTX, query string, id any, learners []int64, above bool) (map[int64]string, error) {
	rows, err := db.Query(ctx, query, id, learners, above)
	if err != nil {
		return nil, fmt.Errorf("what it opens: %w", err)
	}
	defer rows.Close()
	out := map[int64]string{}
	for rows.Next() {
		var learner int64
		var link string
		if err := rows.Scan(&learner, &link); err != nil {
			return nil, fmt.Errorf("what it opens: %w", err)
		}
		out[learner] = link
	}
	return out, rows.Err()
}

func activityLinks(ctx context.Context, db dbgen.DBTX, id int64, learners []int64) (map[int64]string, error) {
	rows, err := db.Query(ctx, `SELECT u.id, a.kind, cardinality(a.tasks) > 0, learner_subject_key(u.id, a.class_level_id, a.subject_id)
		FROM accounts_user u JOIN learning_activities a ON a.id = $1
		WHERE u.id = ANY($2) AND a.status = 'published' AND learning_activity_reaches(a.id, u.id)
		  AND learner_subject_key(u.id, a.class_level_id, a.subject_id) IS NOT NULL`, id, learners)
	if err != nil {
		return nil, fmt.Errorf("the activity it opens: %w", err)
	}
	defer rows.Close()
	out := map[int64]string{}
	for rows.Next() {
		w := learnerlink.Work{Activity: id}
		var learner int64
		if err := rows.Scan(&learner, &w.Kind, &w.Tasks, &w.Subject); err != nil {
			return nil, fmt.Errorf("the activity it opens: %w", err)
		}
		out[learner] = w.Link()
	}
	return out, rows.Err()
}

// checkWork is the title of the work named to check an outcome, once it is certain it assesses it and its teacher may
// set it.
func checkWork(ctx context.Context, db dbgen.DBTX, teacher int64, in Input) (string, error) {
	if in.Check == "" {
		return "", nil
	}
	prefix, id, ok := splitRef(in.Check)
	assesses := map[string]string{
		"assignment": `EXISTS (SELECT 1 FROM assessment_outcomes o WHERE o.assessment_id = $1 AND o.competency_id = $3)
			OR EXISTS (SELECT 1 FROM assessment_rubric_lines l WHERE l.assessment_id = $1 AND l.competency_id = $3)`,
		"activity": `EXISTS (SELECT 1 FROM learning_activities a JOIN assessment_rubric_criteria c ON c.rubric_id = a.rubric_id
			WHERE a.id = $1 AND c.competency_id = $3)`,
	}[prefix]
	switch {
	case !ok || assesses == "":
		return "", inputError("Choose an assignment or an activity to check it with.")
	case in.CompetencyID == nil:
		return "", inputError("Choose the outcome the check is for.")
	case in.Check == in.Resource.Ref:
		return "", inputError("Check it with different work from what they study.")
	}
	var title string
	var length int
	var fits bool
	err := db.QueryRow(ctx, `SELECT x.title, x.length, (`+assesses+`) FROM (`+resolvers[prefix]+`) x (title, length)`, id, teacher, *in.CompetencyID).Scan(&title, &length, &fits)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !fits) {
		return "", inputError("That work doesn't assess this outcome. Choose another check.")
	}
	if err != nil {
		return "", fmt.Errorf("the check: %w", err)
	}
	return title, nil
}

// checkable is whether the resource names a thing Maple keeps.
func (r resource) checkable() bool {
	prefix, _, ok := splitRef(r.Ref)
	return r.ContentItem != "" || (ok && (prefix == "activity" || openers[prefix].query != ""))
}
