package netfeed

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	minConceptNodes = 2
	maxConceptNodes = 8
	maxConceptLabel = 40
)

// conceptTones are the colours the app draws a concept map's nodes in.
var conceptTones = []string{"blue", "amber", "green", "teal", "rose"}

// Concept is a teacher's concept map: a centre idea and the ideas linked to it.
type Concept struct {
	Centre string        `json:"centre"`
	Nodes  []ConceptNode `json:"nodes"`
}

type ConceptNode struct {
	Label string `json:"label"`
	Tone  string `json:"tone"`
}

// clean trims the map and says what's wrong with it, if anything.
func (c *Concept) clean() (*Concept, string) {
	out := &Concept{Centre: strings.TrimSpace(c.Centre)}
	if out.Centre == "" || utf8.RuneCountInString(out.Centre) > maxConceptLabel || len(c.Nodes) < minConceptNodes || len(c.Nodes) > maxConceptNodes {
		return nil, "A concept map needs a centre idea and two to eight linked ideas."
	}
	for _, n := range c.Nodes {
		label := strings.TrimSpace(n.Label)
		if label == "" || utf8.RuneCountInString(label) > maxConceptLabel || !slices.Contains(conceptTones, n.Tone) {
			return nil, "Name each linked idea in under 40 characters and give it one of the map's colours."
		}
		out.Nodes = append(out.Nodes, ConceptNode{Label: label, Tone: n.Tone})
	}
	return out, ""
}

// setConcept keeps a new post's concept map.
func (s *PostgresStore) setConcept(ctx context.Context, post int64, c *Concept) error {
	raw, err := json.Marshal(c)
	if err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `UPDATE net_posts SET concept = $2 WHERE id = $1`, post, raw); err != nil {
		return fmt.Errorf("concept map: %w", err)
	}
	return nil
}

type postExtra struct {
	concept                          *Concept
	likes, comments, shares, answers int
}

// extras reads what the feed query leaves out: each post's concept map, the reactions, comments, shares and
// answers it brought from before Maple's records, and the times it was shared since.
func (s *PostgresStore) extras(ctx context.Context, ids []int64) (map[int64]postExtra, error) {
	rows, err := s.pool.Query(ctx, `SELECT p.id, p.concept, p.likes_before, p.comments_before,
		p.shares_before + (SELECT count(*) FROM net_shares s WHERE s.post_id = p.id)::int, p.answers_before
		FROM net_posts p WHERE p.id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("post extras: %w", err)
	}
	defer rows.Close()
	found := map[int64]postExtra{}
	for rows.Next() {
		var (
			id  int64
			raw []byte
			e   postExtra
		)
		if err := rows.Scan(&id, &raw, &e.likes, &e.comments, &e.shares, &e.answers); err != nil {
			return nil, fmt.Errorf("post extras: %w", err)
		}
		if raw != nil {
			e.concept = &Concept{}
			if err := json.Unmarshal(raw, e.concept); err != nil {
				return nil, fmt.Errorf("concept map of post %d: %w", id, err)
			}
		}
		found[id] = e
	}
	return found, rows.Err()
}

// withExtras returns the posts with their concept maps and full counts.
func (s *PostgresStore) withExtras(ctx context.Context, posts []PostJSON) ([]PostJSON, error) {
	ids := make([]int64, len(posts))
	for i, p := range posts {
		ids[i] = p.ID
	}
	found, err := s.extras(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]PostJSON, len(posts))
	for i, p := range posts {
		e := found[p.ID]
		p.Concept, p.Shares = e.concept, e.shares
		p.Likes += e.likes
		p.Comments += e.comments
		p.Answers += e.answers
		out[i] = p
	}
	return out, nil
}

// Share records that the viewer shared a post they can see.
func (s *PostgresStore) Share(ctx context.Context, v Viewer, post int64) error {
	if _, err := s.One(ctx, v, post); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `INSERT INTO net_shares (post_id, user_id) VALUES ($1, $2)`, post, v.ID); err != nil {
		return fmt.Errorf("share: %w", err)
	}
	return nil
}

func (h *Handler) share(w http.ResponseWriter, r *http.Request) {
	v, id, err := h.target(r)
	if err == nil {
		err = h.store.Share(r.Context(), v, id)
	}
	if err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
