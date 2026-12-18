package netfeed

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Links signs stored files and people's photos (media.PhotoLinks).
type Links interface {
	File(id string) string
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

type authorJSON struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	Role     string  `json:"role"`
	Place    string  `json:"place"`
	PhotoURL *string `json:"photo_url"`
}

type schoolJSON struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Verified bool   `json:"verified"`
}

type resourceJSON struct {
	Name string  `json:"name"`
	Size string  `json:"size"`
	Kind string  `json:"kind"`
	URL  *string `json:"url"`
}

// PostJSON is one post as the app reads it.
type PostJSON struct {
	ID    int64  `json:"id"`
	Kind  string `json:"kind"`
	Scope string `json:"scope"`
	// Class is the class a class-scoped post was posted to; nil for a wider audience.
	Class          *int64        `json:"class"`
	Status         string        `json:"status"`
	Subject        string        `json:"subject"`
	Title          string        `json:"title"`
	Body           string        `json:"body"`
	CreatedAt      time.Time     `json:"created_at"`
	DueAt          *time.Time    `json:"due_at"`
	Author         authorJSON    `json:"author"`
	School         *schoolJSON   `json:"school"`
	LevelName      string        `json:"level_name"`
	Images         []string      `json:"images"`
	Resource       *resourceJSON `json:"resource"`
	AnswersVisible string        `json:"answers_visible"`
	Likes          int           `json:"likes"`
	Helpfuls       int           `json:"helpfuls"`
	Joins          int           `json:"joins"`
	Comments       int           `json:"comments"`
	Answers        int           `json:"answers"`
	Liked          bool          `json:"liked"`
	Helpful        bool          `json:"helpful"`
	Saved          bool          `json:"saved"`
	Joined         bool          `json:"joined"`
	Answered       bool          `json:"answered"`
	Following      bool          `json:"following"`
	Shares         int           `json:"shares"`
	Concept        *Concept      `json:"concept"`
}

func uuidText(u pgtype.UUID) string {
	b := u.Bytes
	const hex = "0123456789abcdef"
	out := make([]byte, 0, 36)
	for i, c := range b {
		if i == 4 || i == 6 || i == 8 || i == 10 {
			out = append(out, '-')
		}
		out = append(out, hex[c>>4], hex[c&0x0f])
	}
	return string(out)
}

func postJSON(r dbgen.VisiblePostsRow, file func(string) string, photos map[int64]string) PostJSON {
	p := PostJSON{
		ID: r.ID, Kind: r.Kind, Scope: r.Scope, Status: r.Status, Subject: r.Subject, Title: r.Title, Body: r.Body,
		CreatedAt: r.CreatedAt.Time, LevelName: r.LevelName, Images: make([]string, 0, len(r.Images)), AnswersVisible: r.AnswersVisible,
		Likes: int(r.Likes), Helpfuls: int(r.Helpfuls), Joins: int(r.Joins), Comments: int(r.Comments), Answers: int(r.Answers),
		Liked: r.Liked, Helpful: r.MarkedHelpful, Saved: r.Saved, Joined: r.Joined, Answered: r.Answered, Following: r.Following.Bool,
		Author: authorJSON{ID: r.AuthorID, Name: r.AuthorName, Role: r.AuthorRole, Place: r.AuthorPlace},
	}
	if r.DueAt.Valid {
		due := r.DueAt.Time
		p.DueAt = &due
	}
	if r.ClassID.Valid {
		class := r.ClassID.Int64
		p.Class = &class
	}
	if link, ok := photos[r.AuthorID]; ok {
		p.Author.PhotoURL = &link
	}
	if r.AuthorSchoolID.Valid {
		p.School = &schoolJSON{ID: r.AuthorSchoolID.Int64, Name: r.SchoolName, Kind: r.SchoolKind, Verified: r.SchoolVerified.Bool}
	}
	for _, img := range r.Images {
		p.Images = append(p.Images, file(uuidText(img)))
	}
	if r.ResourceName != "" {
		res := &resourceJSON{Name: r.ResourceName, Size: r.ResourceSize, Kind: r.ResourceKind}
		if r.ResourceMedia.Valid {
			url := file(uuidText(r.ResourceMedia))
			res.URL = &url
		}
		p.Resource = res
	}
	return p
}
