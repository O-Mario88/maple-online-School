// Package livesessions serves live (online) sessions for lessons, staff
// reminders for them, and catch-up work for students who missed one.
package livesessions

import (
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	ErrNotFound  = errors.New("not found")
	ErrDuplicate = errors.New("already exists")
	ErrClash     = errors.New("time already taken")
)

const (
	maxURL         = 500
	maxSummary     = 5_000
	minDuration    = 5
	maxDuration    = 480
	maxCapacity    = 10_000
	defaultMinutes = 60
	defaultSeats   = 100
	googleMeet     = "google_meet"
	zoom           = "zoom"
	microsoftTeams = "microsoft_teams"
)

var (
	sessionStatuses  = []string{"scheduled", "completed", "cancelled"}
	recoveryStatuses = []string{"pending", "submitted", "verified"}
)

// Session matches Django's LiveSessionSerializer, including its camelCase
// extras that the apps read.
type Session struct {
	ID                 int64      `json:"id"`
	MeetingLink        string     `json:"meeting_link"`
	ReplayURL          *string    `json:"replay_url"`
	Provider           string     `json:"provider"`
	ProviderEventID    *string    `json:"provider_event_id"`
	ScheduledStart     *time.Time `json:"scheduled_start"`
	DurationMinutes    int32      `json:"duration_minutes"`
	Capacity           int32      `json:"capacity"`
	EnrolledCount      int32      `json:"enrolled_count"`
	Status             string     `json:"status"`
	ArtifactSyncStatus string     `json:"artifact_sync_status"`
	// EndedAt is when the class was ended by whoever runs it; nil while it hasn't been.
	EndedAt *time.Time `json:"ended_at"`
	Lesson  int64      `json:"lesson"`
	// RecordedLesson is the lesson whose page plays the recording, once the class is over and recorded.
	RecordedLesson *int64 `json:"recorded_lesson"`
	Title          string `json:"title"`
	// ShortTitle is the lesson's name on a phone's schedule, such as "S3 Maths · Quadratics"; empty for the full name.
	ShortTitle  string  `json:"short_title"`
	Description *string `json:"description"`
	HostName    string  `json:"hostName"`
	Subject     string  `json:"subject"`
	Level       string  `json:"level"` // the class's level, such as S3
	// Period is the school day's lesson period the session starts on, counted without the breaks; nil off a period.
	Period            *int32     `json:"period"`
	ScheduledStartAlt *time.Time `json:"scheduledStart"`
	DurationAlt       int32      `json:"durationMinutes"`
	EnrolledAlt       int32      `json:"enrolledCount"`

	school, teacher, class int64 // who runs it, and the class it is for
	// ownReplay is the link kept on the class itself; ReplayURL is otherwise its lesson's recording.
	ownReplay *string
}

type Reminder struct {
	ID      int64     `json:"id"`
	SendAt  time.Time `json:"send_at"`
	Status  string    `json:"status"`
	Session int64     `json:"session"`
}

type RecoveryTask struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	FileType string  `json:"file_type"`
	FileURL  *string `json:"file_url"`
}

// Recovery matches Django's MissedSessionRecoverySerializer.
type Recovery struct {
	ID             int64          `json:"id"`
	Session        int64          `json:"session"`
	Student        int64          `json:"student"`
	StudentName    string         `json:"student_name"`
	Subject        string         `json:"subject"`
	Topic          string         `json:"topic"`
	HostName       string         `json:"host_name"`
	SessionDate    *time.Time     `json:"session_date"`
	Summary        string         `json:"summary"`
	RecordingURL   *string        `json:"recording_url"`
	RecoveryStatus string         `json:"recovery_status"`
	SubmittedAt    *time.Time     `json:"submitted_at"`
	CreatedAt      time.Time      `json:"created_at"`
	Assignments    []RecoveryTask `json:"assignments"`
}

// Viewer is the signed-in person and the schools and learners they relate to.
type Viewer struct {
	UserID   int64
	Role     string
	Leaders  []int64
	Teachers []int64
	Learners []int64
}

// runs reports whether the viewer runs sessions for a class: its teacher, or
// a leader of its school.
func (v Viewer) runs(school, teacher int64) bool {
	return slices.Contains(v.Leaders, school) || (teacher == v.UserID && slices.Contains(v.Teachers, school))
}

// canJoin reports whether the viewer may join a session's room: an enrolled learner (only they see the
// session at all), the class's teacher, or staff at the school. Parents see the schedule without the
// room link (D1).
func (v Viewer) canJoin(school, teacher int64) bool {
	return v.Role == "student" || v.runs(school, teacher) || slices.Contains(v.Teachers, school)
}

// linkFor keeps a session's room link only for the people who run it (who set it); everyone else gets
// it by joining, inside the session's window (T-03). A lesson's own recording is not handed to a learner either.
func linkFor(v Viewer, s Session) Session {
	if !v.runs(s.school, s.teacher) {
		s.MeetingLink = ""
	}
	// A learner watches the lesson's recording on its page, which checks their plan and keeps their place.
	if v.Role == "student" && s.RecordedLesson != nil && s.ownReplay == nil {
		s.ReplayURL = nil
	}
	return s
}

// joinEarly is how long before its start a session's room opens; the app's own window matches it.
const joinEarly = 15 * time.Minute

// joinProblem says why a session's room isn't open at now, or "" when it is: from joinEarly before
// the start until the end.
func joinProblem(s Session, now time.Time) string {
	switch {
	case s.Status == "cancelled":
		return "This session was cancelled."
	case s.Status == "completed", s.EndedAt != nil:
		return "This session has ended."
	case s.ScheduledStart == nil:
		return "This session has no start time yet."
	case now.Before(s.ScheduledStart.Add(-joinEarly)):
		return "The room opens 15 minutes before the start."
	case !now.Before(s.ScheduledStart.Add(time.Duration(s.DurationMinutes) * time.Minute)):
		return "This session has ended."
	}
	return ""
}

// SessionInput is a create or PATCH body.
type SessionInput struct {
	Lesson          int64   `json:"lesson"`
	MeetingLink     *string `json:"meeting_link"`
	ReplayURL       *string `json:"replay_url"`
	Provider        *string `json:"provider"`
	ScheduledStart  *string `json:"scheduled_start"`
	DurationMinutes *int32  `json:"duration_minutes"`
	Capacity        *int32  `json:"capacity"`
	Status          *string `json:"status"`
	// Reason is why the class is moved or cancelled, in words its learners see.
	Reason string `json:"reason"`
	// Anyway keeps a time at which some of the class have something else.
	Anyway bool `json:"anyway"`
}

// Draft is the full set of session fields Go writes.
type Draft struct {
	MeetingLink, Provider, Status, SyncStatus string
	ReplayURL                                 *string
	ScheduledStart                            *time.Time
	DurationMinutes, Capacity                 int32

	// By is who makes the change and Reason why, for those who are told; Anyway keeps a time some learners don't have free.
	By, Reason string
	Anyway     bool
}

func newDraft(lessonStart time.Time) Draft {
	start := lessonStart
	return Draft{Provider: googleMeet, Status: "scheduled", SyncStatus: "none", ScheduledStart: &start,
		DurationMinutes: defaultMinutes, Capacity: defaultSeats}
}

func draftOf(s Session) Draft {
	return Draft{MeetingLink: s.MeetingLink, Provider: s.Provider, Status: s.Status, SyncStatus: s.ArtifactSyncStatus,
		ReplayURL: s.ownReplay, ScheduledStart: s.ScheduledStart, DurationMinutes: s.DurationMinutes, Capacity: s.Capacity}
}

// merge applies the body to d and checks it. It returns a message for a 400.
func (in SessionInput) merge(d Draft) (Draft, string) {
	d.Reason, d.Anyway = strings.TrimSpace(in.Reason), in.Anyway
	if utf8.RuneCountInString(d.Reason) > maxReason {
		return d, fmt.Sprintf("Give the reason in up to %d characters.", maxReason)
	}
	if in.MeetingLink != nil {
		d.MeetingLink = strings.TrimSpace(*in.MeetingLink)
	}
	if in.Provider != nil {
		d.Provider = *in.Provider
	}
	if in.ReplayURL != nil {
		replay := strings.TrimSpace(*in.ReplayURL)
		d.ReplayURL = &replay
		if replay == "" {
			d.ReplayURL = nil
		}
	}
	if in.ScheduledStart != nil {
		t, err := time.Parse(time.RFC3339, *in.ScheduledStart)
		if err != nil {
			return d, "scheduled_start must be a date and time like 2026-11-02T09:00:00+03:00."
		}
		d.ScheduledStart = &t
	}
	if in.DurationMinutes != nil {
		d.DurationMinutes = *in.DurationMinutes
	}
	if in.Capacity != nil {
		d.Capacity = *in.Capacity
	}
	if in.Status != nil {
		d.Status = *in.Status
	}
	return d.check(in.MeetingLink != nil || in.Provider != nil)
}

// check validates a draft. The room link is checked only when it (or its provider) changes, so a session whose
// stored link Maple no longer accepts can still be ended or moved.
func (d Draft) check(linkChanged bool) (Draft, string) {
	switch {
	case d.Provider != googleMeet && d.Provider != zoom && d.Provider != microsoftTeams:
		return d, "provider must be google_meet, zoom or microsoft_teams."
	case (linkChanged || d.MeetingLink == "") && !meetingLinkFor(d.Provider, d.MeetingLink):
		return d, "Use a Google Meet (https://meet.google.com/...), Zoom (https://...zoom.us/...) or Microsoft Teams (https://teams.microsoft.com/...) link that matches the provider."
	case d.ReplayURL != nil && !webURL(*d.ReplayURL):
		return d, "The replay link must start with https://."
	case d.DurationMinutes < minDuration || d.DurationMinutes > maxDuration:
		return d, "A session lasts between 5 and 480 minutes."
	case d.Capacity < 1 || d.Capacity > maxCapacity:
		return d, "Capacity must be between 1 and 10000."
	case !slices.Contains(sessionStatuses, d.Status):
		return d, "status must be scheduled, completed or cancelled."
	}
	// A finished session without a replay waits for the recording sync job.
	if d.Status == "completed" && d.SyncStatus == "none" {
		d.SyncStatus = "pending"
	}
	if d.ReplayURL != nil {
		d.SyncStatus = "completed"
	}
	return d, ""
}

// teamsHosts are where Microsoft Teams meeting links live: work and school, personal, and the newer cloud domain.
var teamsHosts = []string{"teams.microsoft.com", "teams.live.com", "teams.cloud.microsoft"}

// TeamsLink says whether link opens a Microsoft Teams meeting.
func TeamsLink(link string) bool { return meetingLinkFor(microsoftTeams, link) }

// meetingLinkFor keeps students on the real meeting service for the provider.
func meetingLinkFor(provider, link string) bool {
	u, err := url.Parse(link)
	if err != nil || u.Scheme != "https" || len(link) > maxURL {
		return false
	}
	host := strings.ToLower(u.Hostname())
	switch provider {
	case googleMeet:
		return host == "meet.google.com"
	case zoom:
		return host == "zoom.us" || strings.HasSuffix(host, ".zoom.us")
	case microsoftTeams:
		return slices.Contains(teamsHosts, host)
	}
	return false
}

func webURL(s string) bool {
	u, err := url.Parse(s)
	return err == nil && u.Scheme == "https" && u.Host != "" && len(s) <= maxURL
}
