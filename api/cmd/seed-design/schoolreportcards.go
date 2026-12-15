package main

// School admin › Report Cards' sample (docs/school-report-cards.md, R2): Primary 4A's marks in the subject the
// sample's table shows, as the sample's statuses have them (a Pending learner has no mark yet, and Peter's 48 waits
// for moderation), Daniel Okello's marks in the subjects on the sample's card (the school's own Primary 4A learner of
// that name, not the design learner, who is in S3), the learners' admission numbers, the
// class teacher's and head teacher's signatures and the school's seal. Nothing is signed off: the sample's
// Moderation tab has moderation in progress.

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"regexp"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolreportcards"
)

const reportCardsClass = "Primary 4A"

type reportMark struct {
	name, admission string
	mark            float64
	entered         bool // false where the sample's status is Pending
}

type cardRow struct {
	subject string
	mark    float64
	comment string
}

type sampleCard struct {
	learner string
	rows    []cardRow
}

type schoolReportCardsSeed struct {
	subject   string // the subject the marks table shows
	submitted string // when its marks came in, as HH:MM in Kampala
	marks     []reportMark
	card      sampleCard
	// the sample's pictures, as app paths
	teacherSignature, headSignature, seal string
}

type schoolReportCardsExport struct {
	ReportCards struct {
		Marks []struct {
			Name   string  `json:"name"`
			Adm    string  `json:"adm"`
			Marks  float64 `json:"marks"`
			Status string  `json:"status"`
		} `json:"marks"`
		Subjects []string `json:"subjects"`
		Preview  struct {
			Student [][2]string `json:"student"`
			Rows    [][]string  `json:"rows"`
			Teacher struct {
				Sig assetRef `json:"sig"`
			} `json:"teacher"`
			Head struct {
				Sig assetRef `json:"sig"`
			} `json:"head"`
			Seal assetRef `json:"seal"`
		} `json:"preview"`
		Activity []struct {
			When string `json:"when"`
		} `json:"activity"`
	} `json:"reportCards"`
}

var clockTime = regexp.MustCompile(`(\d{1,2}):(\d{2}) ?([AP]M)`)

func schoolReportCardsFromExport(raw json.RawMessage) (schoolReportCardsSeed, error) {
	var x schoolReportCardsExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return schoolReportCardsSeed{}, fmt.Errorf("the Report Cards sample: %w", err)
	}
	r := x.ReportCards
	if len(r.Subjects) == 0 || len(r.Activity) == 0 {
		return schoolReportCardsSeed{}, fmt.Errorf("the Report Cards sample has no subjects or activity")
	}
	out := schoolReportCardsSeed{subject: r.Subjects[0], teacherSignature: r.Preview.Teacher.Sig.Path,
		headSignature: r.Preview.Head.Sig.Path, seal: r.Preview.Seal.Path}
	m := clockTime.FindStringSubmatch(r.Activity[0].When)
	if m == nil {
		return out, fmt.Errorf("unreadable time %q", r.Activity[0].When)
	}
	hour, _ := strconv.Atoi(m[1])
	if m[3] == "PM" && hour < 12 {
		hour += 12
	}
	out.submitted = fmt.Sprintf("%02d:%s", hour, m[2])
	for _, row := range r.Marks {
		out.marks = append(out.marks, reportMark{row.Name, row.Adm, row.Marks, row.Status != "Pending"})
	}
	for _, kv := range r.Preview.Student {
		if kv[0] == "Student Name:" {
			out.card.learner = kv[1]
		}
	}
	for _, row := range r.Preview.Rows {
		if len(row) < 4 {
			return out, fmt.Errorf("unreadable card row %q", row)
		}
		mark, err := strconv.ParseFloat(row[1], 64)
		if err != nil {
			return out, fmt.Errorf("unreadable mark %q", row[1])
		}
		out.card.rows = append(out.card.rows, cardRow{row[0], mark, row[3]})
	}
	return out, nil
}

// seedSchoolReportCards stores the sample for Kampala Hill School's Primary 4A in its current term.
func (s *seeder) seedSchoolReportCards(pages pagesExport, appRoot string) error {
	rc, err := schoolReportCardsFromExport(pages.Pages["schoolAdmin"])
	if err != nil {
		return err
	}
	school := s.schools[1]
	class, ok := s.designClasses[reportCardsClass]
	if !ok {
		return fmt.Errorf("no class %q", reportCardsClass)
	}
	term := s.terms[school]
	if err := s.admissionNumbers(class, rc.marks); err != nil {
		return err
	}
	kampala := kampalaZone()
	today := time.Now().In(kampala)
	submitted, err := time.ParseInLocation(time.DateOnly+" 15:04", today.Format(time.DateOnly)+" "+rc.submitted, kampala)
	if err != nil {
		return err
	}
	comments := map[string]string{}
	for _, row := range rc.card.rows {
		if row.subject == rc.subject {
			comments[rc.card.learner] = row.comment
		}
	}
	for _, m := range rc.marks {
		if !m.entered {
			continue
		}
		if err := s.subjectMark(class, term, m.name, rc.subject, m.mark, comments[m.name], submitted); err != nil {
			return err
		}
	}
	// The card's other subjects came in the day before, so the table's subject is the class's latest marks.
	for _, row := range rc.card.rows {
		if row.subject == rc.subject {
			continue
		}
		if err := s.subjectMark(class, term, rc.card.learner, row.subject, row.mark, row.comment, submitted.AddDate(0, 0, -1)); err != nil {
			return err
		}
	}
	return s.reportStamps(school, class, appRoot, rc)
}

// admissionNumbers gives the sample's learners the sample's numbers, and the class's other learners the next ones.
// A learner the school already numbered keeps their number.
func (s *seeder) admissionNumbers(class int64, marks []reportMark) error {
	numbered := map[int64]bool{}
	for _, m := range marks {
		id, err := s.schoolLearner(m.name)
		if err != nil {
			return err
		}
		numbered[id] = true
		if err := s.admission(id, m.admission); err != nil {
			return err
		}
	}
	rows, err := s.pool.Query(s.ctx, `SELECT student_id FROM classes_classenrollment WHERE enrolled_class_id = $1 AND status = 'active' ORDER BY student_id`, class)
	if err != nil {
		return fmt.Errorf("the class's learners: %w", err)
	}
	var others []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		if !numbered[id] {
			others = append(others, id)
		}
	}
	rows.Close()
	for i, id := range others {
		if err := s.admission(id, fmt.Sprintf("P4A-%03d", len(marks)+i+1)); err != nil {
			return err
		}
	}
	return nil
}

func (s *seeder) admission(student int64, number string) error {
	return s.exec(`INSERT INTO accounts_studentprofile (user_id, student_id_number, onboarding_status) VALUES ($1, $2, 'active')
		ON CONFLICT (user_id) DO UPDATE SET student_id_number = coalesce(nullif(accounts_studentprofile.student_id_number, ''), EXCLUDED.student_id_number)`,
		student, number)
}

// subjectMark stores a learner's mark in a subject (by the sample's name for it), entered by the subject's teacher on
// the class's timetable, else the class teacher.
func (s *seeder) subjectMark(class, term int64, learner, subjectName string, mark float64, comment string, at time.Time) error {
	student, err := s.schoolLearner(learner)
	if err != nil {
		return err
	}
	subject := s.subject(subjectName)
	if subject == 0 {
		return fmt.Errorf("no curriculum subject for %q", subjectName)
	}
	by, err := s.scalar(`SELECT coalesce((SELECT teacher_id FROM scheduling_timetableslot WHERE assigned_class_id = $1 AND term_id = $2
		AND subject_id = $3 AND is_active AND teacher_id IS NOT NULL ORDER BY id LIMIT 1), (SELECT teacher_id FROM classes_class WHERE id = $1))`,
		class, term, subject)
	if err != nil {
		return fmt.Errorf("who marks %s: %w", subjectName, err)
	}
	letter, descriptor := schoolreportcards.Grade(mark, true)
	return s.exec(`INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, subject_id, formative_score, summative_score,
		  total_score, grade_letter, descriptor, teacher_remarks, finalized_by_id, finalized_at)
		VALUES ($1, $2, $3, $4, 0, $5, $5, $6, $7, nullif($8, ''), $9, $10)
		ON CONFLICT (student_id, assigned_class_id, term_id, subject_id) WHERE subject_id IS NOT NULL DO UPDATE
		SET summative_score = EXCLUDED.summative_score, total_score = EXCLUDED.total_score, grade_letter = EXCLUDED.grade_letter,
		  descriptor = EXCLUDED.descriptor, teacher_remarks = EXCLUDED.teacher_remarks, finalized_by_id = EXCLUDED.finalized_by_id,
		  finalized_at = EXCLUDED.finalized_at`,
		student, class, term, subject, mark, letter, descriptor, comment, by, at)
}

// reportStamps stores the class teacher's signature, the school's head teacher's and the school's seal. The sample
// names Mr. K. Tumusiime as head teacher; Kampala Hill's head teacher signs instead.
func (s *seeder) reportStamps(school, class int64, appRoot string, rc schoolReportCardsSeed) error {
	teacher, err := s.scalar(`SELECT teacher_id FROM classes_class WHERE id = $1`, class)
	if err != nil {
		return fmt.Errorf("the class teacher: %w", err)
	}
	head, err := s.scalar(`SELECT user_id FROM institutions_institutionmembership WHERE institution_id = $1 AND role = 'headteacher'
		AND status = 'active' ORDER BY user_id LIMIT 1`, school)
	if err != nil {
		return fmt.Errorf("the head teacher: %w", err)
	}
	blobs := mediaBlobs()
	for _, st := range []struct {
		owner  int64
		signer any // nil for the seal
		asset  string
	}{{teacher, teacher, rc.teacherSignature}, {head, head, rc.headSignature}, {head, nil, rc.seal}} {
		media, err := s.storeImage(blobs, st.owner, filepath.Join(appRoot, st.asset))
		if err != nil {
			return fmt.Errorf("the picture %s: %w", st.asset, err)
		}
		if err := s.exec(`INSERT INTO school_report_stamps (school_id, user_id, media_id) VALUES ($1, $2, $3::uuid)
			ON CONFLICT (school_id, (coalesce(user_id, 0))) DO UPDATE SET media_id = EXCLUDED.media_id, updated_at = now()`,
			school, st.signer, media); err != nil {
			return fmt.Errorf("the stamp %s: %w", st.asset, err)
		}
	}
	return nil
}

// kampalaZone is Africa/Kampala, which keeps UTC+3 all year.
func kampalaZone() *time.Location {
	if z, err := time.LoadLocation("Africa/Kampala"); err == nil {
		return z
	}
	return time.FixedZone("EAT", 3*60*60)
}
