package activities

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A video-based activity is an Activity of Integration set as one: a video of the library and, where only part of it
// matters, the minutes to watch. Watching completes nothing; the work handed in does.

const (
	formatVideo     = "video"
	formatPastPaper = "past_paper"
	// videoType is what the library calls a video.
	videoType  = "video"
	lastMinute = 1000
)

// VideoInput is what a video-based activity is on. Leave both minutes out for all of it.
type VideoInput struct {
	ItemID     string `json:"item_id"`
	FromMinute *int32 `json:"from_minute"`
	ToMinute   *int32 `json:"to_minute"`
}

// Video is what a video-based activity is on. Item is null once the video has left the library; Title is what it was
// called.
type Video struct {
	Item       *TaskResource `json:"item"`
	Title      string        `json:"title"`
	FromMinute *int32        `json:"from_minute"`
	ToMinute   *int32        `json:"to_minute"`
}

var errVideoItem = bad("Choose a video your school's learners can open in the library.")

func checkVideo(in ActivityInput) (ActivityInput, error) {
	if in.Video == nil {
		return in, nil
	}
	v := *in.Video
	switch {
	case (in.Kind != "" && in.Kind != KindIntegration) || (in.Format != nil && *in.Format != formatVideo):
		return in, bad("Only a video-based activity is on a video.")
	case !uuidText.MatchString(v.ItemID):
		return in, errVideoItem
	case (v.FromMinute == nil) != (v.ToMinute == nil):
		return in, bad("Give both the first minute and the last, or neither.")
	case v.FromMinute != nil && (*v.FromMinute < 0 || *v.ToMinute <= *v.FromMinute || *v.ToMinute > lastMinute):
		return in, bad("Give the minutes from the first to the last.")
	}
	format := formatVideo
	in.Format = &format
	return in, nil
}

// saveSource writes the book or the video an activity is on, and refuses to publish one whose type needs either and
// has neither.
func saveSource(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput, who owner) error {
	if err := saveReading(ctx, q, id, in, who); err != nil {
		return err
	}
	if in.Format != nil && *in.Format != formatVideo {
		if err := q.RemoveActivityVideo(ctx, id); err != nil {
			return fmt.Errorf("remove the video: %w", err)
		}
	}
	if in.Video != nil {
		if err := writeVideo(ctx, q, id, *in.Video, who); err != nil {
			return err
		}
	}
	if !in.Publish {
		return nil
	}
	return hasSource(ctx, q, id)
}

func writeVideo(ctx context.Context, q *dbgen.Queries, id int64, v VideoInput, who owner) error {
	school := pgtype.Int8{Int64: who.school, Valid: who.origin == "school"}
	found, err := q.TaskResources(ctx, dbgen.TaskResourcesParams{Ids: []string{v.ItemID}, School: school})
	if err != nil {
		return fmt.Errorf("the activity's video: %w", err)
	}
	if len(found) == 0 || found[0].ContentType != videoType {
		return errVideoItem
	}
	if err := q.SaveActivityVideo(ctx, dbgen.SaveActivityVideoParams{ActivityID: id, ItemID: v.ItemID, Title: found[0].Title,
		FromMinute: pgInt4(v.FromMinute), ToMinute: pgInt4(v.ToMinute)}); err != nil {
		return fmt.Errorf("save the video: %w", err)
	}
	return nil
}

// hasSource holds a published activity to the book, the video or the paper its type is on.
func hasSource(ctx context.Context, q *dbgen.Queries, id int64) error {
	format, err := q.ActivityFormatOf(ctx, id)
	if err != nil {
		return fmt.Errorf("what the activity is set as: %w", err)
	}
	switch format {
	case formatBookReport:
		r, err := loadReading(ctx, q, id)
		if err != nil {
			return err
		}
		if r == nil || r.Item == nil {
			return bad("Choose the book learners read.")
		}
	case formatVideo:
		v, err := loadVideo(ctx, q, id)
		if err != nil {
			return err
		}
		if v == nil || v.Item == nil {
			return bad("Choose the video learners watch.")
		}
	case formatPastPaper:
		return bad("Choose the past paper on its own form, so learners sit the paper itself.")
	}
	return nil
}

func loadVideo(ctx context.Context, q *dbgen.Queries, id int64) (*Video, error) {
	v, err := q.ActivityVideo(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the video: %w", err)
	}
	out := &Video{Title: v.Title, FromMinute: int32Ptr(v.FromMinute), ToMinute: int32Ptr(v.ToMinute)}
	if v.ItemID != "" {
		out.Item = &TaskResource{ID: v.ItemID, Title: v.Title, Kind: videoType}
	}
	return out, nil
}
