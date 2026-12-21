package msteams

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Attendee is one person's time in a meeting, from Teams' attendance reports (docs/live-classes-teams.md, TM3).
type Attendee struct {
	Email   string // lower case
	Seconds int
	// Joined is when they first came in; zero when the report doesn't say.
	Joined time.Time
}

// Attendance adds up everyone's time across the meeting's attendance reports, one report for each time the meeting
// was held. Teams writes a report once the meeting ends, so a meeting still running or not yet held has none: the
// answer is then empty. People who joined without an email address (unsigned guests) are left out.
func (c *Client) Attendance(ctx context.Context, meetingID string) ([]Attendee, error) {
	if !c.Enabled() {
		return nil, errNotConfigured
	}
	base := "/users/" + url.PathEscape(c.cfg.Organizer) + "/onlineMeetings/" + url.PathEscape(meetingID) + "/attendanceReports"
	var reports struct {
		Value []struct {
			ID string `json:"id"`
		} `json:"value"`
	}
	if err := c.get(ctx, base, &reports); err != nil {
		return nil, fmt.Errorf("list attendance reports: %w", err)
	}
	seconds := map[string]int{}
	joined := map[string]time.Time{}
	var order []string
	for _, report := range reports.Value {
		var records struct {
			Value []struct {
				Email   string `json:"emailAddress"`
				Seconds int    `json:"totalAttendanceInSeconds"`
				Stays   []struct {
					Joined time.Time `json:"joinDateTime"`
				} `json:"attendanceIntervals"`
			} `json:"value"`
		}
		if err := c.get(ctx, base+"/"+url.PathEscape(report.ID)+"/attendanceRecords", &records); err != nil {
			return nil, fmt.Errorf("read attendance report: %w", err)
		}
		for _, r := range records.Value {
			email := strings.ToLower(strings.TrimSpace(r.Email))
			if email == "" {
				continue
			}
			if _, seen := seconds[email]; !seen {
				order = append(order, email)
			}
			seconds[email] += r.Seconds
			for _, stay := range r.Stays {
				if first := joined[email]; !stay.Joined.IsZero() && (first.IsZero() || stay.Joined.Before(first)) {
					joined[email] = stay.Joined
				}
			}
		}
	}
	people := make([]Attendee, 0, len(order))
	for _, email := range order {
		people = append(people, Attendee{Email: email, Seconds: seconds[email], Joined: joined[email]})
	}
	return people, nil
}

// get reads a Graph path (after the version) into out.
func (c *Client) get(ctx context.Context, path string, out any) error {
	token, err := c.accessToken(ctx)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.cfg.GraphURL+path, nil)
	if err != nil {
		return fmt.Errorf("graph request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	return c.do(req, http.StatusOK, out)
}
