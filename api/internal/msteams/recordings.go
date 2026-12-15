package msteams

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

// Recording is one recording of a meeting (docs/live-classes-teams.md, TM4).
type Recording struct {
	ID      string    `json:"id"`
	Created time.Time `json:"createdDateTime"`
	Ended   time.Time `json:"endDateTime"`
}

// Length is how long the recording runs.
func (r Recording) Length() time.Duration {
	if r.Ended.Before(r.Created) {
		return 0
	}
	return r.Ended.Sub(r.Created)
}

// ErrTooBig is a recording larger than the caller allows.
var ErrTooBig = errors.New("the recording is larger than allowed")

// Recordings lists the meeting's recordings. Teams adds one once a recording has finished processing, so the list can
// be empty for a while after the class.
func (c *Client) Recordings(ctx context.Context, meetingID string) ([]Recording, error) {
	if !c.Enabled() {
		return nil, errNotConfigured
	}
	var out struct {
		Value []Recording `json:"value"`
	}
	if err := c.get(ctx, c.recordingsPath(meetingID), &out); err != nil {
		return nil, fmt.Errorf("list recordings: %w", err)
	}
	return out.Value, nil
}

// DownloadRecording copies a recording's video into w, up to max bytes, and says how many it wrote.
func (c *Client) DownloadRecording(ctx context.Context, meetingID, recordingID string, w io.Writer, max int64) (int64, error) {
	if !c.Enabled() {
		return 0, errNotConfigured
	}
	token, err := c.accessToken(ctx)
	if err != nil {
		return 0, err
	}
	endpoint := c.cfg.GraphURL + c.recordingsPath(meetingID) + "/" + url.PathEscape(recordingID) + "/content"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, fmt.Errorf("recording request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := c.download.Do(req)
	if err != nil {
		return 0, fmt.Errorf("download recording: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(io.LimitReader(res.Body, maxBody))
		return 0, fmt.Errorf("download recording: microsoft answered %d %s", res.StatusCode, errorCode(raw))
	}
	n, err := io.Copy(w, io.LimitReader(res.Body, max+1))
	if err != nil {
		return n, fmt.Errorf("download recording: %w", err)
	}
	if n > max {
		return n, ErrTooBig
	}
	return n, nil
}

func (c *Client) recordingsPath(meetingID string) string {
	return "/users/" + url.PathEscape(c.cfg.Organizer) + "/onlineMeetings/" + url.PathEscape(meetingID) + "/recordings"
}
