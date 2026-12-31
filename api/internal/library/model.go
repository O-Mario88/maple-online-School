// Package library is Maple's one library (playbook section 5): notes,
// books, videos, past papers and links, with who may see what, review of
// platform-wide items, and each learner's progress.
package library

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	ErrNotFound = errors.New("not found")
	ErrBadRef   = errors.New("unknown school, subject, topic or class level")
)

// Who can see an item.
const (
	Private     = "private"
	Class       = "class"
	Institution = "institution"
	Global      = "global"
)

// Where an item is in its life.
const (
	Published   = "published"
	UnderReview = "under_review"
	Rejected    = "rejected"
)

const (
	maxTitle       = 500
	maxDescription = 10_000
	maxURL         = 1_000
	maxLanguage    = 10
	maxReason      = 2_000
	// maxSupplementary and maxOutcomes bound an item's place on the curriculum (6c).
	maxSupplementary = 120
	maxOutcomes      = 20
	platformAdmin    = "admin"
)

var scopes = []string{Private, Class, Institution, Global}

// contentTypes match Django's ContentItem.CONTENT_TYPE_CHOICES.
var contentTypes = []string{
	"notes", "textbook", "pdf", "document", "video", "slides", "worksheet", "assignment", "project",
	"activity", "revision", "teacher_guide", "lesson_attachment", "topic_resource", "class_resource",
	"library_resource", "mock_exam", "intervention", "other",
}

// Item is one library entry as the apps see it.
type Item struct {
	ID                string     `json:"id"`
	Title             string     `json:"title"`
	Description       string     `json:"description"`
	ContentType       string     `json:"content_type"`
	OwnerType         string     `json:"owner_type"`
	VisibilityScope   string     `json:"visibility_scope"`
	PublicationStatus string     `json:"publication_status"`
	ModerationStatus  string     `json:"moderation_status"`
	RejectionReason   string     `json:"rejection_reason"`
	FileURL           *string    `json:"file_url"`
	ExternalURL       string     `json:"external_url"`
	DurationSeconds   *int32     `json:"duration_seconds"`
	Language          string     `json:"language"`
	IsFeatured        bool       `json:"is_featured"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
	PublishedAt       *time.Time `json:"published_at"`
	ClassLevel        *int64     `json:"class_level"`
	OwnerInstitution  *int64     `json:"owner_institution"`
	Subject           *int64     `json:"subject"`
	Topic             *int64     `json:"topic"`
	UploadedBy        int64      `json:"uploaded_by"`
	UploaderName      string     `json:"uploader_name"`
	SubjectName       string     `json:"subject_name"`
	TopicName         string     `json:"topic_name"`
	// ClassLevelName is the class level's short name ("P6", "S2"), empty for an item for every level.
	ClassLevelName string `json:"class_level_name"`
	// Cover is where the item's cover picture is served, or nil when it has none.
	Cover *string `json:"cover"`
	// SupplementaryTopic names a topic its author added when no official topic fits; empty with an official topic.
	SupplementaryTopic string `json:"supplementary_topic"`
	// CurriculumVersion is the version of the class's level the item was placed against, empty when unplaced.
	CurriculumVersion string    `json:"curriculum_version"`
	Outcomes          []Outcome `json:"outcomes"`
	// ReviewStatus is draft, submitted, changes_requested, approved or published (docs/curriculum-cbc.md 6c).
	ReviewStatus string `json:"review_status"`
	// Approved: an authorised reviewer approved the item as it now stands.
	Approved bool `json:"approved"`
	// Review is the latest decision, for the item's author, its school's leaders and administrators only.
	Review *Review `json:"review"`
	// Parts are the parts a Maple book chapter's author confirmed it holds; empty for every other item.
	Parts []string `json:"parts"`
	// CompanionBook is the Maple learner's book a teacher's guide goes with, or nil.
	CompanionBook *string `json:"companion_book"`
	// ReviewStage is the stage a Maple book waits at or last passed (N6c); nil for every other item.
	ReviewStage *string `json:"review_stage"`
	// StageReviews are a Maple book's staged decisions, oldest first, for those its review is for.
	StageReviews []Review `json:"stage_reviews"`
	// Views counts the times readers opened the item: those from before Maple's records and those it recorded.
	Views int64 `json:"views"`
	// ViewsThisMonth is how many of those were this calendar month (Popular This Month).
	ViewsThisMonth int64 `json:"views_this_month"`
	// Likes, Comments and Rating are the figures the item brought from before; Rating is nil when it has none.
	Likes    int64    `json:"likes"`
	Comments int64    `json:"comments"`
	Rating   *float64 `json:"rating"`
	// Saved: the viewer added the item to My Books.
	Saved        bool `json:"saved"`
	stageHistory []stagedReview
	// hasFile: Maple holds a file for the item; the handler signs FileURL for it.
	hasFile bool
}

// A learner who never opened an item has not started it.
const (
	notStarted        = "not_started"
	notStartedPercent = "0.00"
)

// Progress is one learner's progress on one item.
type Progress struct {
	ViewCount            int32      `json:"view_count"`
	ActiveTimeSeconds    int32      `json:"active_time_seconds"`
	CompletionPercentage string     `json:"completion_percentage"`
	LastPosition         int32      `json:"last_position"`
	IsCompleted          bool       `json:"is_completed"`
	Status               string     `json:"status"`
	FirstAccessed        *time.Time `json:"first_accessed"`
	LastAccessed         *time.Time `json:"last_accessed"`
	CompletedAt          *time.Time `json:"completed_at"`
	// CompletionBasis is what a finished item rests on: the "pages" read, or what the learner "said"; "" until then.
	CompletionBasis string `json:"completion_basis"`
	// PagesRead of Pages, in a book whose pages Maple can count (Pages is 0 for anything else).
	PagesRead int32 `json:"pages_read"`
	Pages     int32 `json:"pages"`
}

// Continue is an unfinished item on the "continue" list.
type Continue struct {
	Item                 string     `json:"item"`
	Title                string     `json:"title"`
	ContentType          string     `json:"content_type"`
	ExternalURL          string     `json:"external_url"`
	FileURL              *string    `json:"file_url"`
	DurationSeconds      *int32     `json:"duration_seconds"`
	CompletionPercentage string     `json:"completion_percentage"`
	LastPosition         int32      `json:"last_position"`
	LastAccessed         *time.Time `json:"last_accessed"`
	hasFile              bool
}

// Viewer is the signed-in person and the schools and classes they relate to.
type Viewer struct {
	UserID   int64
	Role     string
	Members  []int64
	Staff    []int64
	Leaders  []int64
	Learners []int64
	Classes  []int64
	// Reviewers: schools whose library the viewer reviews (roles.LibraryReviewers).
	Reviewers []int64
}

func (v Viewer) reviewsFor(school int64) bool { return slices.Contains(v.Reviewers, school) }

func (v Viewer) isAdmin() bool { return v.Role == platformAdmin }

// canAuthor: teachers, school staff and administrators add to the library.
func (v Viewer) canAuthor() bool {
	return v.isAdmin() || v.Role == "teacher" || v.Role == "institution" || len(v.Staff) > 0
}

// Filter narrows the item list.
type Filter struct {
	Search, ContentType, Status *string
	Subject, Topic, ClassLevel  *int64
	MineOnly                    bool
	// IDs, when not nil, keeps only these items (an id that isn't a UUID matches nothing).
	IDs []string
}

// field is a JSON value that may be absent, null, or set, so PATCH can clear it.
type field[T any] struct {
	Set   bool
	Value *T
}

func (f *field[T]) UnmarshalJSON(b []byte) error {
	f.Set = true
	if bytes.Equal(b, []byte("null")) {
		f.Value = nil
		return nil
	}
	var v T
	if err := json.Unmarshal(b, &v); err != nil {
		return err
	}
	f.Value = &v
	return nil
}

func (f field[T]) apply(dst **T) {
	if f.Set {
		*dst = f.Value
	}
}

// Input is a create or PATCH body. New items are links or text until file
// storage (object storage) is added.
type Input struct {
	Title            *string      `json:"title"`
	Description      *string      `json:"description"`
	ContentType      *string      `json:"content_type"`
	ExternalURL      *string      `json:"external_url"`
	Language         *string      `json:"language"`
	VisibilityScope  *string      `json:"visibility_scope"`
	OwnerInstitution field[int64] `json:"owner_institution"`
	Subject          field[int64] `json:"subject"`
	Topic            field[int64] `json:"topic"`
	ClassLevel       field[int64] `json:"class_level"`
	// SupplementaryTopic and Outcomes place the item on the curriculum (6c); Outcomes, when sent, replaces them.
	SupplementaryTopic *string  `json:"supplementary_topic"`
	Outcomes           *[]int64 `json:"outcomes"`
	// Parts are the parts a Maple book chapter's author confirms it holds (N6b); when sent they replace them.
	Parts *[]string `json:"parts"`
	// CompanionBook is the Maple learner's book a teacher's guide goes with.
	CompanionBook field[string] `json:"companion_book"`
}

// Draft is the full set of item fields Go writes.
type Draft struct {
	Title, Description, ContentType, ExternalURL, Language, Scope string
	OwnerType, Status, Moderation, RejectionReason                string
	OwnerInstitution, Subject, Topic, ClassLevel                  *int64
	Supplementary                                                 string
	Outcomes                                                      []int64
	Parts                                                         []string
	Companion                                                     *string
	// Version is the curriculum version the placement is checked against; the store sets it.
	Version *int64
}

func newDraft() Draft {
	return Draft{Language: "en", Scope: Private, ContentType: "other"}
}

func draftOf(i Item) Draft {
	return Draft{
		Title: i.Title, Description: i.Description, ContentType: i.ContentType, ExternalURL: i.ExternalURL,
		Language: i.Language, Scope: i.VisibilityScope, OwnerType: i.OwnerType, Status: i.PublicationStatus,
		Moderation: i.ModerationStatus, RejectionReason: i.RejectionReason, OwnerInstitution: i.OwnerInstitution,
		Subject: i.Subject, Topic: i.Topic, ClassLevel: i.ClassLevel, Supplementary: i.SupplementaryTopic,
		Outcomes: outcomeIDs(i.Outcomes), Parts: slices.Clone(i.Parts), Companion: i.CompanionBook,
	}
}

func (in Input) merge(d Draft) Draft {
	set := func(dst *string, v *string) {
		if v != nil {
			*dst = strings.TrimSpace(*v)
		}
	}
	set(&d.Title, in.Title)
	set(&d.Description, in.Description)
	set(&d.ContentType, in.ContentType)
	set(&d.ExternalURL, in.ExternalURL)
	set(&d.Language, in.Language)
	set(&d.Scope, in.VisibilityScope)
	in.OwnerInstitution.apply(&d.OwnerInstitution)
	in.Subject.apply(&d.Subject)
	in.Topic.apply(&d.Topic)
	in.ClassLevel.apply(&d.ClassLevel)
	set(&d.Supplementary, in.SupplementaryTopic)
	if in.Outcomes != nil {
		d.Outcomes = slices.Clone(*in.Outcomes)
	}
	if in.Parts != nil {
		d.Parts = slices.Clone(*in.Parts)
	}
	in.CompanionBook.apply(&d.Companion)
	if d.ContentType != teachersGuide && !in.CompanionBook.Set {
		d.Companion = nil // an item that stops being a guide stops naming a learner's book
	}
	return d
}

// check validates d. It returns a message for a 400.
func (d Draft) check() string {
	switch {
	case d.Title == "" || len(d.Title) > maxTitle:
		return "Give the item a title of up to 500 characters."
	case len(d.Description) > maxDescription:
		return "The description is too long."
	case !slices.Contains(contentTypes, d.ContentType):
		return "Choose a content type, such as notes, video, textbook or mock_exam."
	case d.ExternalURL != "" && !webURL(d.ExternalURL):
		return "A web address has to start with http:// or https://. To open a PDF instead, leave it empty and upload the file."
	case d.Language == "" || len(d.Language) > maxLanguage:
		return "language must be a short code such as en."
	case !slices.Contains(scopes, d.Scope):
		return "visibility_scope must be private, class, institution or global."
	case d.Scope == Institution && d.OwnerInstitution == nil:
		return "Choose the school whose library this belongs to (owner_institution)."
	}
	return ""
}

// placed: the item has a class, a subject and an official or supplementary topic.
func (d Draft) placed() bool {
	return d.ClassLevel != nil && d.Subject != nil && (d.Topic != nil || d.Supplementary != "")
}

// checkPlacement checks what can be checked without the curriculum (§44): an item for a school's library or all of
// Maple is placed, with an official topic or a supplementary one, and outcomes only from an official topic.
func (d Draft) checkPlacement() string {
	beyondAuthor := d.Scope == Institution || d.Scope == Global
	switch {
	case utf8.RuneCountInString(d.Supplementary) > maxSupplementary:
		return "Keep the supplementary topic to 120 characters."
	case d.Topic != nil && d.Supplementary != "":
		return "Choose either an official topic or a supplementary topic, not both."
	case len(d.Outcomes) > 0 && d.Topic == nil:
		return "Choose the learning outcomes from an official topic; a supplementary topic has none."
	case len(d.Outcomes) > maxOutcomes:
		return "Choose up to 20 learning outcomes."
	case beyondAuthor && (d.ClassLevel == nil || d.Subject == nil):
		return "Place it on the curriculum: choose its class and subject, then one of the class's topics or a supplementary topic."
	case beyondAuthor && !d.placed():
		return "Choose one of the class's topics in the subject, or name a supplementary topic."
	case (d.Topic != nil || d.Supplementary != "") && (d.ClassLevel == nil || d.Subject == nil):
		return "Choose the class and subject the topic belongs to."
	}
	return ""
}

// allowed checks the viewer may publish d. It returns a message for a 403.
func (d Draft) allowed(v Viewer) string {
	if !v.canAuthor() {
		return "Only teachers, school staff and administrators add to the library."
	}
	if d.OwnerInstitution != nil && !slices.Contains(v.Staff, *d.OwnerInstitution) && !v.isAdmin() {
		return "You can only add to the library of a school you work at."
	}
	return ""
}

// settle sets who owns the item and whether it needs review (6c). Platform-wide items from anyone but an
// administrator wait for Maple's review, and a school item waits for its school's review when the school reviews its
// library and its author is not one of the school's reviewers; both again after an edit.
func (d Draft) settle(v Viewer, schoolReviews bool) Draft {
	switch {
	case v.isAdmin():
		d.OwnerType = "platform_admin"
	case d.OwnerInstitution != nil:
		d.OwnerType = "institution"
	default:
		d.OwnerType = "teacher"
	}
	d.Status, d.Moderation, d.RejectionReason = Published, "", ""
	switch {
	case d.Scope == Global && v.isAdmin() && !d.needsParts():
		d.Moderation = "approved" // an administrator's own Maple book is reviewed in stages by others (N6c)
	case d.Scope == Global, d.Scope == Institution && schoolReviews && !v.reviewsFor(*d.OwnerInstitution):
		d.Status, d.Moderation = UnderReview, "pending"
	}
	return d
}

func webURL(s string) bool {
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && len(s) <= maxURL
}
