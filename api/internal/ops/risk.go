package ops

// Module A, struggling-student detection: a deterministic 0-100 risk score from what a learner has done
// recently, with the proposal's weights (assessment trend 40%, attendance 30%, submissions 20%, topic
// failure streaks 10%). No model is involved: the same inputs always give the same score, and every
// snapshot carries the drivers it came from so a teacher can see why.

import (
	"math"
	"sort"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
)

const (
	weightAssessment = 40.0
	weightAttendance = 30.0
	weightSubmission = 20.0
	weightTopics     = 10.0

	// A fall of this many percentage points (against the learner's own baseline, or below the school's
	// median) counts in full.
	trendSpan = 20.0
	// A mark below this is a failed topic test; this many in a row counts in full.
	passMark  = bands.PracticeFrom
	streakCap = 3
	// A late arrival or a late submission counts half.
	lateWeight = 0.5

	tierWatch    = 25
	tierHigh     = 50
	tierCritical = 75
)

// Metrics are a learner's recent work at one school (RiskMetrics in db/queries/ops.sql).
type Metrics struct {
	RecentAvg, BaselineAvg             float64
	RecentN, BaselineN                 int64
	RegisterDays, AbsentDays, LateDays int64
	DueCount, MissingCount, LateCount  int64
	TopicPcts                          []float64 // newest first
}

type AssessmentDriver struct {
	Evidence     bool     `json:"evidence"`
	Points       float64  `json:"points"`
	RecentAvg    float64  `json:"recent_avg"`
	RecentCount  int64    `json:"recent_count"`
	BaselineAvg  *float64 `json:"baseline_avg"`
	SchoolMedian *float64 `json:"school_median"`
}

type AttendanceDriver struct {
	Evidence bool    `json:"evidence"`
	Points   float64 `json:"points"`
	Days     int64   `json:"days"`
	Absent   int64   `json:"absent"`
	Late     int64   `json:"late"`
}

type SubmissionDriver struct {
	Evidence bool    `json:"evidence"`
	Points   float64 `json:"points"`
	Due      int64   `json:"due"`
	Missing  int64   `json:"missing"`
	Late     int64   `json:"late"`
}

type TopicDriver struct {
	Evidence      bool    `json:"evidence"`
	Points        float64 `json:"points"`
	FailingStreak int     `json:"failing_streak"`
}

// Drivers say where a score came from: each input and the points it added.
type Drivers struct {
	Assessment  AssessmentDriver `json:"assessment"`
	Attendance  AttendanceDriver `json:"attendance"`
	Submissions SubmissionDriver `json:"submissions"`
	Topics      TopicDriver      `json:"topics"`
}

// Risk is a learner's score, tier and drivers.
type Risk struct {
	Score   int
	Tier    string
	Drivers Drivers
}

func clamp01(x float64) float64 { return math.Max(0, math.Min(1, x)) }

func oneDecimal(x float64) float64 { return math.Round(x*10) / 10 }

func tierFor(score int) string {
	switch {
	case score >= tierCritical:
		return "critical"
	case score >= tierHigh:
		return "high"
	case score >= tierWatch:
		return "watch"
	default:
		return "low"
	}
}

// assessmentTrend is how far recent marks fell: against the learner's own baseline and below the school's
// median, averaged over whichever of the two exist.
func assessmentTrend(m Metrics, schoolMedian float64, hasMedian bool) (float64, AssessmentDriver) {
	d := AssessmentDriver{Evidence: m.RecentN > 0, RecentAvg: oneDecimal(m.RecentAvg), RecentCount: m.RecentN}
	if m.RecentN == 0 {
		return 0, d
	}
	var signals []float64
	if m.BaselineN > 0 {
		b := oneDecimal(m.BaselineAvg)
		d.BaselineAvg = &b
		signals = append(signals, clamp01((m.BaselineAvg-m.RecentAvg)/trendSpan))
	}
	if hasMedian {
		med := oneDecimal(schoolMedian)
		d.SchoolMedian = &med
		signals = append(signals, clamp01((schoolMedian-m.RecentAvg)/trendSpan))
	}
	if len(signals) == 0 {
		return 0, d
	}
	sum := 0.0
	for _, s := range signals {
		sum += s
	}
	return sum / float64(len(signals)), d
}

func failingStreak(pcts []float64) int {
	n := 0
	for _, p := range pcts {
		if p >= passMark {
			break
		}
		n++
	}
	return n
}

// Score is a learner's risk from their metrics and the school's median recent mark (when there is one).
func Score(m Metrics, schoolMedian float64, hasMedian bool) Risk {
	trend, assessment := assessmentTrend(m, schoolMedian, hasMedian)

	attendance := AttendanceDriver{Evidence: m.RegisterDays > 0, Days: m.RegisterDays, Absent: m.AbsentDays, Late: m.LateDays}
	absence := 0.0
	if m.RegisterDays > 0 {
		absence = clamp01((float64(m.AbsentDays) + lateWeight*float64(m.LateDays)) / float64(m.RegisterDays))
	}

	submissions := SubmissionDriver{Evidence: m.DueCount > 0, Due: m.DueCount, Missing: m.MissingCount, Late: m.LateCount}
	gaps := 0.0
	if m.DueCount > 0 {
		gaps = clamp01((float64(m.MissingCount) + lateWeight*float64(m.LateCount)) / float64(m.DueCount))
	}

	streak := failingStreak(m.TopicPcts)
	topics := TopicDriver{Evidence: len(m.TopicPcts) > 0, FailingStreak: streak}
	failing := float64(min(streak, streakCap)) / streakCap

	pa, pt, ps, pk := weightAssessment*trend, weightAttendance*absence, weightSubmission*gaps, weightTopics*failing
	assessment.Points, attendance.Points, submissions.Points, topics.Points = oneDecimal(pa), oneDecimal(pt), oneDecimal(ps), oneDecimal(pk)
	score := int(math.Round(pa + pt + ps + pk))
	return Risk{Score: score, Tier: tierFor(score), Drivers: Drivers{Assessment: assessment, Attendance: attendance, Submissions: submissions, Topics: topics}}
}

// median is the middle recent mark among learners who have one.
func median(all []Metrics) (float64, bool) {
	var marks []float64
	for _, m := range all {
		if m.RecentN > 0 {
			marks = append(marks, m.RecentAvg)
		}
	}
	if len(marks) == 0 {
		return 0, false
	}
	sort.Float64s(marks)
	mid := len(marks) / 2
	if len(marks)%2 == 1 {
		return marks[mid], true
	}
	return (marks[mid-1] + marks[mid]) / 2, true
}
