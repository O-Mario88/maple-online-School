package main

// Teacher › Course editor's sample (docs/teacher-course-builder.md, C4): the design teacher's O-Level Mathematics
// draft with its modules and lessons in order, lesson 1.1's settings, notes, blocks, video timestamps and check
// questions, the course's objectives and files, its cover and the video's poster, and the pricing and completion
// choices the page opens with.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

const teacherCourseBlobDir = "teacher-courses/design-"

type courseMarkSeed struct {
	at          int
	label, kind string
}

type courseBlockSeed struct {
	kind, title string
	seconds     int
	file        string // the title of the course file it shows
	poster      bool   // a video shows the sample's frame before it plays
	marks       []courseMarkSeed
}

type courseQuestionSeed struct{ question, answer string }

type builderLessonSeed struct {
	id, title, kind, typ, doneRule, notes string
	minutes                               int
	downloads, comments, inNav            bool
	blocks                                []courseBlockSeed
	questions                             []courseQuestionSeed
}

type courseModuleSeed struct {
	title   string
	lessons []builderLessonSeed
}

type courseFileSeed struct {
	title  string
	size   int64
	lesson string // the sample's lesson number, such as 1.1
	module int    // or its module, counted from 1
}

type teacherCourseSeed struct {
	title, description, board, subject string
	cover, poster                      string // sample images
	priceKind, access, enrol           string
	certificate                        string
	priceUGX                           int64
	videoDone, quizPass                int
	modules                            []courseModuleSeed
	files                              []courseFileSeed
	objectives                         []string
}

type choiceGroup struct {
	Label   string   `json:"label"`
	Options []string `json:"options"`
}

type teacherCourseExport struct {
	Course struct {
		Title       string   `json:"title"`
		Description string   `json:"description"`
		Board       string   `json:"board"`
		Subject     string   `json:"subject"`
		Thumb       libAsset `json:"thumb"`
	} `json:"course"`
	Modules []struct {
		Title   string `json:"title"`
		Lessons []struct {
			ID      string `json:"id"`
			Title   string `json:"title"`
			Kind    string `json:"kind"`
			Minutes int    `json:"minutes"`
		} `json:"lessons"`
	} `json:"modules"`
	Video struct {
		Frame  libAsset `json:"frame"`
		Length int      `json:"length"`
	} `json:"video"`
	Marks []struct {
		At    int    `json:"at"`
		Label string `json:"label"`
	} `json:"marks"`
	Content []struct {
		Kind  string `json:"kind"`
		Title string `json:"title"`
	} `json:"content"`
	Settings struct {
		Types      []string `json:"types"`
		Duration   string   `json:"duration"`
		Completion []string `json:"completion"`
		Toggles    []struct {
			Key string `json:"key"`
			On  bool   `json:"on"`
		} `json:"toggles"`
	} `json:"settings"`
	Notes string `json:"notes"`
	Quiz  []struct {
		Q string `json:"q"`
		A string `json:"a"`
	} `json:"quiz"`
	Sections struct {
		Objectives []string `json:"objectives"`
		Resources  []struct {
			Title  string `json:"title"`
			Detail string `json:"detail"`
		} `json:"resources"`
		Pricing    []choiceGroup `json:"pricing"`
		Completion []choiceGroup `json:"completion"`
	} `json:"sections"`
}

// The sample's words for the editor's choices, and what the API keeps for each.
var (
	lessonTypes = map[string]string{"Video Lesson": "video", "Reading": "reading", "Quiz": "quiz", "Interactive Activity": "interactive", "Live Class": "live"}
	doneRules   = map[string]string{"Watch at least 80%": "watch_80", "Watch the whole video": "watch_all", "Pass the lesson quiz": "pass_quiz", "Open the lesson": "open"}
	markKinds   = []struct{ word, kind string }{
		{"introduction", "intro"}, {"objectives", "objectives"}, {"understanding", "concept"}, {"example", "example"},
		{"practice", "practice"}, {"mistakes", "mistakes"}, {"summary", "summary"},
	}
	placedIn = regexp.MustCompile(`(Lesson|Module) ([0-9]+(?:\.[0-9]+)?)\s*$`)
)

// pricing reads the Price, Access and Who can enrol choices the page opens with (each group's first option).
func (c *teacherCourseSeed) pricing(groups []choiceGroup) error {
	for _, g := range groups {
		if len(g.Options) == 0 {
			return fmt.Errorf("the %s choice has no options", g.Label)
		}
		o := strings.ToLower(g.Options[0])
		switch g.Label {
		case "Price":
			switch {
			case strings.HasPrefix(o, "free"):
				c.priceKind = "free"
			default:
				n, err := leadingCount(strings.TrimPrefix(o, "ugx "))
				if err != nil {
					return err
				}
				c.priceUGX, c.priceKind = n, "once"
				if strings.Contains(o, "month") {
					c.priceKind = "monthly"
				}
			}
		case "Access":
			c.access = map[string]string{"lifetime": "lifetime", "this term only": "term", "6 months": "six_months"}[o]
		case "Who can enrol":
			c.enrol = map[string]string{"anyone on maple": "anyone", "only my classes": "my_classes", "invite link only": "invite"}[o]
		}
	}
	if c.priceKind == "" || c.access == "" || c.enrol == "" {
		return fmt.Errorf("the pricing choices aren't ones the editor knows: %+v", groups)
	}
	return nil
}

// completion reads the Completion Settings the page opens with.
func (c *teacherCourseSeed) completion(groups []choiceGroup) error {
	for _, g := range groups {
		if len(g.Options) == 0 {
			return fmt.Errorf("the %q choice has no options", g.Label)
		}
		o := strings.ToLower(g.Options[0])
		switch {
		case strings.HasPrefix(g.Label, "A video lesson"):
			c.videoDone = map[string]int{"watch 80%": 80, "watch it all": 100, "open it": 0}[o]
		case strings.HasPrefix(g.Label, "Module quizzes"):
			n, err := leadingCount(o)
			if err != nil {
				return err
			}
			c.quizPass = int(n)
		case g.Label == "Certificate":
			c.certificate = map[string]string{"on finishing every module": "all_modules", "on passing the final quiz": "final_quiz", "no certificate": "none"}[o]
		}
	}
	if c.quizPass == 0 || c.certificate == "" {
		return fmt.Errorf("the completion choices aren't ones the editor knows: %+v", groups)
	}
	return nil
}

func markKind(label string) string {
	l := strings.ToLower(label)
	for _, k := range markKinds {
		if strings.Contains(l, k.word) {
			return k.kind
		}
	}
	return "moment"
}

// firstLesson is lesson 1.1 as the editor opens it: its settings, notes, blocks and check questions.
func firstLesson(x teacherCourseExport, l builderLessonSeed) (builderLessonSeed, error) {
	s := x.Settings
	if len(s.Types) == 0 || len(s.Completion) == 0 {
		return l, fmt.Errorf("the lesson settings have no type or completion choices")
	}
	l.typ, l.doneRule = lessonTypes[s.Types[0]], doneRules[s.Completion[0]]
	if l.typ == "" || l.doneRule == "" {
		return l, fmt.Errorf("the lesson's type %q or completion %q isn't one the editor knows", s.Types[0], s.Completion[0])
	}
	minutes, err := leadingCount(s.Duration)
	if err != nil {
		return l, err
	}
	l.minutes, l.notes = int(minutes), x.Notes
	for _, t := range s.Toggles {
		switch t.Key {
		case "downloads":
			l.downloads = t.On
		case "comments":
			l.comments = t.On
		case "nav":
			l.inNav = t.On
		}
	}
	for _, b := range x.Content {
		block := courseBlockSeed{kind: b.Kind, title: b.Title}
		switch b.Kind {
		case "video":
			block.seconds, block.poster = x.Video.Length, x.Video.Frame.Path != ""
			for _, m := range x.Marks {
				block.marks = append(block.marks, courseMarkSeed{at: m.At, label: m.Label, kind: markKind(m.Label)})
			}
		case "pdf":
			block.file = b.Title + ".pdf"
		}
		l.blocks = append(l.blocks, block)
	}
	for _, q := range x.Quiz {
		l.questions = append(l.questions, courseQuestionSeed{q.Q, q.A})
	}
	return l, nil
}

func teacherCourseFromExport(raw json.RawMessage) (teacherCourseSeed, error) {
	var x teacherCourseExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return teacherCourseSeed{}, fmt.Errorf("the course editor sample: %w", err)
	}
	c := teacherCourseSeed{title: x.Course.Title, description: x.Course.Description, board: x.Course.Board, subject: x.Course.Subject,
		cover: x.Course.Thumb.Path, poster: x.Video.Frame.Path, objectives: x.Sections.Objectives}
	if c.title == "" || len(x.Modules) == 0 {
		return c, fmt.Errorf("the course editor sample has no course or modules")
	}
	if err := c.pricing(x.Sections.Pricing); err != nil {
		return c, err
	}
	if err := c.completion(x.Sections.Completion); err != nil {
		return c, err
	}
	for mi, m := range x.Modules {
		module := courseModuleSeed{title: m.Title}
		for li, l := range m.Lessons {
			lesson := builderLessonSeed{id: l.ID, title: l.Title, kind: l.Kind, typ: "video", doneRule: "watch_80", minutes: l.Minutes,
				downloads: true, comments: true, inNav: true}
			if l.Kind == "quiz" {
				lesson.typ, lesson.doneRule = "quiz", "pass_quiz"
			}
			if mi == 0 && li == 0 {
				var err error
				if lesson, err = firstLesson(x, lesson); err != nil {
					return c, err
				}
			}
			module.lessons = append(module.lessons, lesson)
		}
		c.modules = append(c.modules, module)
	}
	for _, r := range x.Sections.Resources {
		size, err := sampleBytes(r.Detail)
		if err != nil {
			return c, err
		}
		f := courseFileSeed{title: r.Title, size: size}
		if m := placedIn.FindStringSubmatch(r.Detail); m != nil && m[1] == "Lesson" {
			f.lesson = m[2]
		} else if m != nil {
			n, _ := strconv.Atoi(m[2])
			f.module = n
		}
		c.files = append(c.files, f)
	}
	return c, nil
}

// seedTeacherCourse puts the design teacher's sample course back as the editor opens it, replacing the one it
// stored before.
func (s *seeder) seedTeacherCourse(pages pagesExport, appRoot, teacherEmail string) (int, error) {
	var teacher struct {
		Course json.RawMessage `json:"courseBuilder"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.Course) == 0 {
		return 0, fmt.Errorf("the export has no Course editor: %v", err)
	}
	c, err := teacherCourseFromExport(teacher.Course)
	if err != nil {
		return 0, err
	}
	lessons := 0
	for _, m := range c.modules {
		lessons += len(m.lessons)
	}
	return lessons, pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		return storeTeacherCourse(s.ctx, tx, mediaBlobs(), appRoot, teacherEmail, c)
	})
}

type courseStore struct {
	ctx     context.Context
	tx      pgx.Tx
	blobs   media.Blobs
	course  int64
	modules []int64
	lessons map[string]int64
	files   map[string]int64
}

func storeTeacherCourse(ctx context.Context, tx pgx.Tx, blobs media.Blobs, appRoot, teacherEmail string, c teacherCourseSeed) error {
	var teacher int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacher); err != nil {
		return fmt.Errorf("the design teacher: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM teacher_courses WHERE teacher_id = $1 AND title = $2`, teacher, c.title); err != nil {
		return fmt.Errorf("the sample course stored before: %w", err)
	}
	st := courseStore{ctx: ctx, tx: tx, blobs: blobs, lessons: map[string]int64{}, files: map[string]int64{}}
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_courses (teacher_id, title, description, board, subject, price_kind, price_ugx, access,
		  enrol, video_done, quiz_pass, certificate)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`, teacher, c.title, c.description, c.board, c.subject,
		c.priceKind, c.priceUGX, c.access, c.enrol, c.videoDone, c.quizPass, c.certificate).Scan(&st.course); err != nil {
		return fmt.Errorf("the sample course: %w", err)
	}
	for i, o := range c.objectives {
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_objectives (course_id, text, position) VALUES ($1, $2, $3)`, st.course, o, i); err != nil {
			return fmt.Errorf("objective %q: %w", o, err)
		}
	}
	if err := st.structure(c.modules); err != nil {
		return err
	}
	if err := st.storeFiles(c, appRoot); err != nil {
		return err
	}
	for _, m := range c.modules {
		for _, l := range m.lessons {
			if err := st.content(l); err != nil {
				return err
			}
		}
	}
	return nil
}

// structure stores the modules and their lessons in order, with each lesson's settings and notes.
func (st *courseStore) structure(modules []courseModuleSeed) error {
	for mi, m := range modules {
		var module int64
		if err := st.tx.QueryRow(st.ctx, `INSERT INTO teacher_course_modules (course_id, title, position) VALUES ($1, $2, $3) RETURNING id`,
			st.course, m.title, mi).Scan(&module); err != nil {
			return fmt.Errorf("module %q: %w", m.title, err)
		}
		st.modules = append(st.modules, module)
		for li, l := range m.lessons {
			var id int64
			if err := st.tx.QueryRow(st.ctx, `INSERT INTO teacher_course_lessons (module_id, title, kind, position, type, minutes, done_rule,
				  downloads, comments, in_nav, notes)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, module, l.title, l.kind, li, l.typ, l.minutes, l.doneRule,
				l.downloads, l.comments, l.inNav, l.notes).Scan(&id); err != nil {
				return fmt.Errorf("lesson %s: %w", l.id, err)
			}
			st.lessons[l.id] = id
		}
	}
	return nil
}

// storeFiles keeps the sample's downloads (placeholder documents of the sizes the sample gives) in their lesson or
// module, the cover and the video's poster.
func (st *courseStore) storeFiles(c teacherCourseSeed, appRoot string) error {
	for _, f := range c.files {
		data, err := placeholderFile(f.title, "application/pdf")
		if err != nil {
			return err
		}
		var module, lesson *int64
		if id, ok := st.lessons[f.lesson]; ok {
			lesson = &id
		} else if f.module > 0 && f.module <= len(st.modules) {
			module = &st.modules[f.module-1]
		}
		if st.files[f.title], err = st.file(f.title, "application/pdf", data, f.size, module, lesson, true); err != nil {
			return err
		}
	}
	for _, img := range []struct{ asset, title, key string }{{c.cover, "Subject cover.jpg", "cover"}, {c.poster, "Video poster.jpg", "poster"}} {
		if img.asset == "" {
			continue
		}
		path, err := assetFile(appRoot, img.asset)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(filepath.Clean(path)) // #nosec G304 -- a sample image path from the design export
		if err != nil {
			return fmt.Errorf("the sample's %s: %w", img.key, err)
		}
		if st.files[img.key], err = st.file(img.title, http.DetectContentType(data), data, int64(len(data)), nil, nil, false); err != nil {
			return err
		}
	}
	if cover, ok := st.files["cover"]; ok {
		if _, err := st.tx.Exec(st.ctx, `UPDATE teacher_courses SET cover_file_id = $2 WHERE id = $1`, st.course, cover); err != nil {
			return fmt.Errorf("the cover: %w", err)
		}
	}
	return nil
}

func (st *courseStore) file(title, contentType string, data []byte, size int64, module, lesson *int64, listed bool) (int64, error) {
	sum := sha256.Sum256(data)
	key := teacherCourseBlobDir + hex.EncodeToString(sum[:16])
	if err := st.blobs.Put(st.ctx, key, data); err != nil {
		return 0, fmt.Errorf("store %s: %w", title, err)
	}
	var id int64
	err := st.tx.QueryRow(st.ctx, `INSERT INTO teacher_course_resources (course_id, module_id, lesson_id, title, content_type, size_bytes,
		  storage_key, listed) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, st.course, module, lesson, title, contentType, size,
		key, listed).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("file %s: %w", title, err)
	}
	return id, nil
}

// content stores a lesson's blocks with their files and timestamps, and its check questions.
func (st *courseStore) content(l builderLessonSeed) error {
	lesson := st.lessons[l.id]
	for bi, b := range l.blocks {
		var file, poster *int64
		if id, ok := st.files[b.file]; ok {
			file = &id
		}
		if id, ok := st.files["poster"]; ok && b.poster {
			poster = &id
		}
		var block int64
		if err := st.tx.QueryRow(st.ctx, `INSERT INTO teacher_course_blocks (lesson_id, kind, title, file_id, poster_file_id, seconds, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, lesson, b.kind, b.title, file, poster, b.seconds, bi).Scan(&block); err != nil {
			return fmt.Errorf("block %q: %w", b.title, err)
		}
		for _, m := range b.marks {
			if _, err := st.tx.Exec(st.ctx, `INSERT INTO teacher_course_marks (block_id, at, label, kind) VALUES ($1, $2, $3, $4)`,
				block, m.at, m.label, m.kind); err != nil {
				return fmt.Errorf("timestamp %q: %w", m.label, err)
			}
		}
	}
	for qi, q := range l.questions {
		if _, err := st.tx.Exec(st.ctx, `INSERT INTO teacher_course_questions (lesson_id, question, answer, position) VALUES ($1, $2, $3, $4)`,
			lesson, q.question, q.answer, qi); err != nil {
			return fmt.Errorf("question %q: %w", q.question, err)
		}
	}
	return nil
}
