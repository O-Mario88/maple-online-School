package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The teacher calendar design's sample (teacher.teacherCalendar, /teach/calendar) becomes the
// design teacher's real calendar settings and events on the current Kampala week.

var minutesPrefix = regexp.MustCompile(`(\d+)`)

type sampleTeacherCalendar struct {
	AvailableNow bool   `json:"availableNow"`
	Timezone     string `json:"timezone"`
	Availability struct {
		Duration string `json:"duration"`
		Daily    string `json:"daily"`
		Buffer   string `json:"buffer"`
	} `json:"availability"`
	Events []struct {
		Day      int     `json:"day"`
		Start    float64 `json:"start"`
		Duration float64 `json:"duration"`
		// TimeLabel is the event's times as the sample prints them ("8:00–8:45", 12-hour, no AM/PM).
		TimeLabel string `json:"timeLabel"`
		Title     string `json:"title"`
		Icon      string `json:"icon"`
		Subtitle  string `json:"subtitle"`
		Category  string `json:"category"`
	} `json:"events"`
}

type teacherCalEventSeed struct {
	day             int
	hour, minute    int
	durationMinutes int
	title, subtitle string
	category        string
	weekly          bool
	meetingLink     string
	icon            string
}

type teacherCalSeed struct {
	availableNow   bool
	timezone       string
	sessionMinutes int
	dailyHours     string
	bufferMinutes  int
	events         []teacherCalEventSeed
}

func parseMinutesLabel(raw string, fallback int) int {
	low := strings.ToLower(strings.TrimSpace(raw))
	if strings.HasPrefix(low, "no ") {
		return 0
	}
	if m := minutesPrefix.FindStringSubmatch(low); m != nil {
		if n, err := strconv.Atoi(m[1]); err == nil {
			return n
		}
	}
	return fallback
}

// labelEnd reads the end of a time label such as "8:00–8:45" or "11:00–1:00".
var labelEnd = regexp.MustCompile(`[–-]\s*(\d{1,2}):(\d{2})\s*$`)

// eventMinutes is how long an event lasts: to the end its time label prints (the first such time after
// it starts, since the label has no AM/PM), or, with no label, the height the sample draws it.
func eventMinutes(start, drawn float64, label string) int {
	m := labelEnd.FindStringSubmatch(strings.TrimSpace(label))
	if m == nil {
		return int(math.Round(drawn * 60))
	}
	h, _ := strconv.Atoi(m[1])
	mins, _ := strconv.Atoi(m[2])
	end := float64(h) + float64(mins)/60
	for end <= start {
		end += 12
	}
	return int(math.Round((end - start) * 60))
}

func teacherCalendarFromExport(raw json.RawMessage) (teacherCalSeed, error) {
	var s sampleTeacherCalendar
	if err := json.Unmarshal(raw, &s); err != nil {
		return teacherCalSeed{}, fmt.Errorf("read the sample teacher calendar: %w", err)
	}
	if len(s.Events) == 0 {
		return teacherCalSeed{}, errors.New("the sample teacher calendar has no events")
	}
	out := teacherCalSeed{
		availableNow:   s.AvailableNow,
		timezone:       strings.TrimSpace(s.Timezone),
		sessionMinutes: max(5, min(120, parseMinutesLabel(s.Availability.Duration, 15))),
		dailyHours:     strings.TrimSpace(s.Availability.Daily),
		bufferMinutes:  max(0, min(60, parseMinutesLabel(s.Availability.Buffer, 5))),
	}
	if out.timezone == "" {
		out.timezone = "Africa/Kampala (EAT)"
	}
	if out.dailyHours == "" {
		out.dailyHours = "8:00 AM – 8:00 PM"
	}
	for _, ev := range s.Events {
		if ev.Day < 0 || ev.Day > 6 || strings.TrimSpace(ev.Title) == "" {
			return teacherCalSeed{}, fmt.Errorf("invalid calendar event %q on day %d", ev.Title, ev.Day)
		}
		dur := max(15, min(480, eventMinutes(ev.Start, ev.Duration, ev.TimeLabel)))
		hour := int(math.Floor(ev.Start))
		minute := int(math.Round((ev.Start - float64(hour)) * 60))
		weekly := ev.Category == "school" || (ev.Category == "instant" && strings.Contains(strings.ToLower(ev.Title), "instant"))
		link := ""
		switch ev.Category {
		case "school":
			link = "https://maple.school/classroom/olevel-maths-s3"
		case "tutoring":
			link = "https://maple.school/live/sarah-tutoring"
		case "instant":
			link = "https://maple.school/live/sarah-instant-help"
		}
		out.events = append(out.events, teacherCalEventSeed{
			day:             ev.Day,
			hour:            hour,
			minute:          minute,
			durationMinutes: dur,
			title:           strings.TrimSpace(ev.Title),
			subtitle:        strings.TrimSpace(ev.Subtitle),
			category:        ev.Category,
			weekly:          weekly,
			meetingLink:     link,
			icon:            ev.Icon,
		})
	}
	return out, nil
}

// seedTeacherCalendar stores Sarah's calendar settings and current-week schedule in Postgres.
func seedTeacherCalendar(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, teacherEmail string, now time.Time) (int, error) {
	var teacher struct {
		TeacherCalendar json.RawMessage `json:"teacherCalendar"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.TeacherCalendar) == 0 {
		return 0, fmt.Errorf("the export has no sample teacher calendar: %v", err)
	}
	c, err := teacherCalendarFromExport(teacher.TeacherCalendar)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var teacherID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_calendar_settings (user_id, available_now, timezone, session_minutes, daily_hours, buffer_minutes)
			VALUES ($1, $2, $3, $4, $5, $6)
			ON CONFLICT (user_id) DO UPDATE SET
			  available_now = EXCLUDED.available_now,
			  timezone = EXCLUDED.timezone,
			  session_minutes = EXCLUDED.session_minutes,
			  daily_hours = EXCLUDED.daily_hours,
			  buffer_minutes = EXCLUDED.buffer_minutes,
			  updated_at = now()`,
			teacherID, c.availableNow, c.timezone, c.sessionMinutes, c.dailyHours, c.bufferMinutes); err != nil {
			return fmt.Errorf("store calendar settings: %w", err)
		}
		k := now.In(teacherHomeKampala)
		offset := (int(k.Weekday()) + 6) % 7
		monday := time.Date(k.Year(), k.Month(), k.Day()-offset, 0, 0, 0, 0, teacherHomeKampala)
		for _, ev := range c.events {
			at := time.Date(monday.Year(), monday.Month(), monday.Day()+ev.day, ev.hour, ev.minute, 0, 0, teacherHomeKampala)
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_calendar_events (user_id, title, subtitle, category, starts_at, duration_minutes, weekly, meeting_link, icon)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
				teacherID, ev.title, ev.subtitle, ev.category, at, ev.durationMinutes, ev.weekly, ev.meetingLink, ev.icon); err != nil {
				return fmt.Errorf("store calendar event %s: %w", ev.title, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(c.events), nil
}
