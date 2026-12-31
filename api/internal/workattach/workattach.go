// Package workattach is what a teacher attaches to an assignment: their own library files, their school's, Maple's
// published books and videos, and links. It checks what may be attached, lists what can be, and gives the learner
// something to open.
package workattach

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

const (
	maxAttachments = 20
	maxName        = 200
	maxLink        = 1000
	maxChoices     = 60

	scopeGlobal  = "global"
	kindVideo    = "video"
	mimeVideo    = "video/"
	libraryPages = "/learn/library/"

	actionWatch    = "Watch"
	actionDownload = "Download"
	actionRead     = "Read"
	actionOpen     = "Open"
)

var itemID = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

// db is a pool or a transaction.
type db interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// attachable is whether a library item i may go with work set by the teacher numbered by the expression teacher:
// their own, their school's, or one Maple has published to everyone. A teacher's guide carries the answers, so never.
func attachable(teacher string) string {
	return `(i.archived_at IS NULL AND i.content_type <> 'teacher_guide' AND (i.uploaded_by_id = ` + teacher + `
		OR (i.publication_status = 'published' AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution'
			AND EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.institution_id = i.owner_institution_id
				AND m.user_id = ` + teacher + ` AND m.status = 'active' AND m.role <> 'student')))))
		AND (i.visibility_scope = 'global' OR i.external_url <> '' OR EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id)))`
}

type attachment struct {
	Name string `json:"name"`
	Meta string `json:"meta"`
	URL  string `json:"url"`
	Item string `json:"item"`
}

// Read is the library items and links attached to the work (builder_config.attachments), or why they can't be: each
// names something a learner can open.
func Read(config json.RawMessage) (items []string, problem string) {
	var body struct {
		Attachments []attachment `json:"attachments"`
	}
	if err := json.Unmarshal(config, &body); err != nil {
		return nil, "Attachments are a list of library items and links."
	}
	if len(body.Attachments) > maxAttachments {
		return nil, fmt.Sprintf("Attach at most %d things to an assignment.", maxAttachments)
	}
	for _, a := range body.Attachments {
		switch {
		case strings.TrimSpace(a.Name) == "" || utf8.RuneCountInString(a.Name) > maxName || utf8.RuneCountInString(a.Meta) > maxName:
			return nil, "Each attachment needs a title of up to 200 characters."
		case a.Item != "":
			if !itemID.MatchString(a.Item) {
				return nil, "Choose the attachment from your library again."
			}
			items = append(items, a.Item)
		case !webLink(a.URL):
			return nil, fmt.Sprintf("“%s” has nothing for learners to open. Choose it from the library, or give a web address that starts with https://.", a.Name)
		}
	}
	return items, ""
}

func webLink(s string) bool {
	u, err := url.Parse(s)
	return err == nil && len(s) <= maxLink && u.Host != "" && (u.Scheme == "https" || u.Scheme == "http")
}

// ErrNotTheirs is an attachment the teacher can't give to learners.
var ErrNotTheirs = errors.New("workattach: an attached item isn't one the teacher can give to learners")

// Check refuses items the teacher can't give to learners.
func Check(ctx context.Context, q db, teacher int64, items []string) error {
	if len(items) == 0 {
		return nil
	}
	var missing bool
	err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM unnest($2::text[]) AS want(id)
		WHERE NOT EXISTS (SELECT 1 FROM resources_contentitem i WHERE i.id = want.id::uuid AND `+attachable("$1")+`))`, teacher, items).Scan(&missing)
	if err != nil {
		return fmt.Errorf("check the attachments: %w", err)
	}
	if missing {
		return ErrNotTheirs
	}
	return nil
}

// Choice is something the teacher can attach.
type Choice struct {
	Item string `json:"item"`
	Name string `json:"name"`
	Meta string `json:"meta"`
	Mine bool   `json:"mine"`
}

// Place is the class level and subject the work is for; zero is one not chosen yet.
type Place struct{ Level, Subject int64 }

// Choices are what the teacher can attach: their own newest first, then their school's and Maple's for the class level
// and subject. Until those are chosen, the ones they teach.
func Choices(ctx context.Context, q db, teacher int64, at Place) ([]Choice, error) {
	rows, err := q.Query(ctx, `
		WITH taught AS (
			SELECT DISTINCT c.class_level_id AS level, isub.subject_id AS subject
			FROM classes_class c LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
			WHERE c.teacher_id = $1)
		SELECT i.id::text, i.title, concat_ws(' · ', NULLIF(cl.name, ''), NULLIF(s.name, ''), initcap(replace(i.content_type, '_', ' '))), i.uploaded_by_id = $1
		FROM resources_contentitem i
		LEFT JOIN curriculum_subject s ON s.id = i.subject_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = i.class_level_id
		WHERE `+attachable("$1")+` AND (i.uploaded_by_id = $1 OR CASE WHEN $2::bigint = 0 AND $3::bigint = 0
			THEN EXISTS (SELECT 1 FROM taught t WHERE t.level = i.class_level_id AND (t.subject IS NULL OR t.subject = i.subject_id))
			ELSE ($2 = 0 OR i.class_level_id = $2) AND ($3 = 0 OR i.subject_id = $3) END)
		ORDER BY (i.uploaded_by_id = $1) DESC, (i.visibility_scope = 'institution') DESC, i.created_at DESC, i.id
		LIMIT $4`, teacher, at.Level, at.Subject, maxChoices)
	if err != nil {
		return nil, fmt.Errorf("list what can be attached: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Choice])
	if err != nil {
		return nil, fmt.Errorf("list what can be attached: %w", err)
	}
	return out, nil
}

// Opened is an attachment as the learner's page draws it: what it is, and where it opens.
type Opened struct{ Title, Meta, Action, Href, FileName string }

// Of is what the teacher attached to the work, in their order, leaving out anything since taken out of the library. A
// learner who has handed it in is given the version of each file they worked from.
// Work set before items were kept by their number names them by a file link, or by the title of Maple's own.
func Of(ctx context.Context, q db, assessment, learner int64, links *media.Signer, now time.Time) ([]Opened, error) {
	rows, err := q.Query(ctx, `
		SELECT t.att ->> 'name', COALESCE(t.att ->> 'meta', ''), COALESCE(t.att ->> 'url', ''), COALESCE(i.id::text, ''), COALESCE(i.content_type, ''),
		       COALESCE(i.visibility_scope, ''), COALESCE(i.external_url, ''), COALESCE(old.content_type, f.content_type, ''), COALESCE(old.file_name, f.file_name, ''),
		       COALESCE(old.version, 0)
		FROM assessments_assessment a
		CROSS JOIN LATERAL (SELECT COALESCE(max(s.submitted_at), now()) AS at FROM assessments_submission s
			WHERE s.assessment_id = a.id AND s.student_id = $2 AND s.status NOT IN ('in_progress', 'returned')) worked
		CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.builder_config -> 'attachments') = 'array'
			THEN a.builder_config -> 'attachments' ELSE '[]' END) WITH ORDINALITY AS t(att, place)
		CROSS JOIN LATERAL (SELECT COALESCE(NULLIF(t.att ->> 'item', ''), substring(t.att ->> 'url' FROM '^/api/v1/library/items/([0-9a-f-]{36})/file/')) AS item) said
		CROSS JOIN LATERAL (SELECT CASE
			WHEN said.item ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN said.item::uuid
			WHEN COALESCE(t.att ->> 'url', '') = '' THEN (SELECT o.id FROM resources_contentitem o WHERE o.title = t.att ->> 'name'
				AND o.visibility_scope = 'global' AND o.publication_status = 'published' AND o.archived_at IS NULL ORDER BY o.created_at, o.id LIMIT 1)
			END AS id) named
		LEFT JOIN resources_contentitem i ON i.id = named.id AND `+attachable("a.created_by_id")+`
		LEFT JOIN library_files f ON f.item_id = i.id
		LEFT JOIN library_file_versions old ON old.item_id = i.id AND old.version = library_work_version(i.id, a.id, worked.at)
		WHERE a.id = $1 AND jsonb_typeof(t.att) = 'object' AND COALESCE(t.att ->> 'name', '') <> ''
		ORDER BY t.place`, assessment, learner)
	if err != nil {
		return nil, fmt.Errorf("read the attachments: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[stored])
	if err != nil {
		return nil, fmt.Errorf("read the attachments: %w", err)
	}
	out := make([]Opened, 0, len(found))
	for _, s := range found {
		if o := s.open(links, now); o.Href != "" {
			out = append(out, o)
		}
	}
	return out, nil
}

type stored struct {
	Name, Meta, URL, Item, Kind, Scope, External, Mime, FileName string
	// Version is the earlier version to open; zero is the newest.
	Version int
}

// open is where the attachment opens. Maple's own open in the library's reader; a teacher's or a school's file is
// handed over by a short-lived link, since attaching it is what lets these learners read it.
func (s stored) open(links *media.Signer, now time.Time) Opened {
	o := Opened{Title: s.Name, Meta: s.Meta}
	switch {
	case s.Item == "" && webLink(s.URL):
		o.Action, o.Href = actionOpen, s.URL
	case s.Item == "":
	case s.Scope == scopeGlobal:
		o.Action, o.Href = actionRead, libraryPages+s.Item
	case s.Mime != "" && links != nil:
		o.Action, o.Href, o.FileName = actionDownload, s.file(links, now), named(s.Name, s.FileName, s.Mime)
	case webLink(s.External):
		o.Action, o.Href = actionOpen, s.External
	}
	if o.Href != "" && (s.Kind == kindVideo || strings.HasPrefix(s.Mime, mimeVideo)) {
		o.Action = actionWatch
	}
	return o
}

// file is the short-lived link to the version of the file the learner is given.
func (s stored) file(links *media.Signer, now time.Time) string {
	if s.Version > 0 {
		return library.SignedVersionURL(links, s.Item, s.Version, now)
	}
	return library.SignedFileURL(links, s.Item, now)
}

var extensions = map[string]string{
	"application/pdf": ".pdf", "image/png": ".png", "image/jpeg": ".jpg", "video/mp4": ".mp4",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document":   ".docx",
	"application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":         ".xlsx",
}

// named is what the file is called on the learner's device: its own name, ending in what it is.
func named(title, file, mime string) string {
	name := file
	if name == "" {
		name = title
	}
	ext := extensions[mime]
	if strings.EqualFold(filepath.Ext(name), ext) {
		return name
	}
	return name + ext
}
