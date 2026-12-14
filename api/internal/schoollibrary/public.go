package schoollibrary

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

// recommendationNote is how a learner's library labels reading their school recommended.
const recommendationNote = "Recommended by your school"

// publicKinds file Maple's public resources under the design's kinds.
var publicKinds = map[string]string{
	"textbook": "textbook", "mock_exam": "past_paper", "notes": "lesson_plan", "slides": "lesson_plan", "video": "video",
	"worksheet": "question_bank", "revision": "question_bank", "assignment": "question_bank",
}

// publicItem is Maple's public library: items Maple published for every school, which learners can open (a file or a
// link), leaving out teachers' guides.
const publicItem = `i.visibility_scope = 'global' AND i.publication_status = 'published' AND i.moderation_status = 'approved'
	AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
	AND (lf.item_id IS NOT NULL OR i.external_url <> '')`

// PublicResource is one of Maple's public resources and the school's classes it is recommended to.
type PublicResource struct {
	ID            string  `json:"id"`
	Title         string  `json:"title"`
	Format        string  `json:"format"`
	SizeBytes     *int64  `json:"size_bytes"`
	Kind          string  `json:"kind"`
	Cover         *string `json:"cover_url"`
	RecommendedTo []int64 `json:"recommended_to"`
}

// PublicPage is the Maple Public Library tab.
type PublicPage struct {
	Resources []PublicResource `json:"resources"`
	Matching  int64            `json:"matching"`
	Classes   []Option         `json:"classes"`
}

func (h *Handler) public(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	var out PublicPage
	if err == nil {
		out.Resources, out.Matching, err = h.publicResources(ctx, v.school, readQuery(r), "")
	}
	if err == nil {
		out.Classes, err = h.options(ctx, `SELECT id, title FROM classes_class WHERE institution_id = $1 ORDER BY lower(title), id`, v.school)
	}
	if err != nil {
		answer(w, "public library", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// publicResources lists Maple's public resources matching the search and kind (featured, then newest), or the one
// resource id names.
func (h *Handler) publicResources(ctx context.Context, school int64, in query, id string) ([]PublicResource, int64, error) {
	var types []string
	for t, k := range publicKinds {
		if k == in.kind {
			types = append(types, t)
		}
	}
	rows, err := h.pool.Query(ctx, `SELECT i.id::text, i.title, coalesce(lf.content_type, ''), lf.size_bytes, i.content_type,
			coalesce(i.thumbnail, ''), count(*) OVER ()
		FROM resources_contentitem i LEFT JOIN library_files lf ON lf.item_id = i.id
		WHERE `+publicItem+`
			AND ($1 = '' OR i.title ILIKE '%' || $1 || '%' ESCAPE '\')
			AND ($2 = '' OR i.content_type = ANY($3))
			AND ($4 = '' OR i.id = NULLIF($4, '')::uuid)
		ORDER BY i.is_featured DESC, i.published_at DESC NULLS LAST, lower(i.title), i.id
		LIMIT $5 OFFSET $6`, likeEscape(in.search), in.kind, types, id, in.limit, in.offset)
	if err != nil {
		return nil, 0, fmt.Errorf("public resources: %w", err)
	}
	var matching int64
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (PublicResource, error) {
		var p PublicResource
		var mime, contentType, thumb string
		err := row.Scan(&p.ID, &p.Title, &mime, &p.SizeBytes, &contentType, &thumb, &matching)
		p.Kind, p.Format, p.Cover, p.RecommendedTo = publicKinds[contentType], publicFormat(mime, contentType), library.CoverURL(p.ID, thumb), []int64{}
		return p, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("public resources: %w", err)
	}
	if err := h.recommendedTo(ctx, school, list); err != nil {
		return nil, 0, err
	}
	return list, matching, nil
}

// publicFormat is the file's format, or what a linked resource is.
func publicFormat(mime, contentType string) string {
	switch {
	case mime != "":
		return formatOf(mime)
	case contentType == "video":
		return "Video"
	}
	return "Link"
}

func (h *Handler) recommendedTo(ctx context.Context, school int64, list []PublicResource) error {
	ids := make([]string, len(list))
	at := map[string]int{}
	for n, p := range list {
		ids[n], at[p.ID] = p.ID, n
	}
	rows, err := h.pool.Query(ctx, `SELECT item_id::text, class_id FROM school_library_recommendations
		WHERE institution_id = $1 AND item_id = ANY($2::uuid[]) ORDER BY class_id`, school, ids)
	if err != nil {
		return fmt.Errorf("recommendations: %w", err)
	}
	var id string
	var class int64
	_, err = pgx.ForEachRow(rows, []any{&id, &class}, func() error {
		p := &list[at[id]]
		p.RecommendedTo = append(p.RecommendedTo, class)
		return nil
	})
	if err != nil {
		return fmt.Errorf("recommendations: %w", err)
	}
	return nil
}

// recommend sets the school's classes a public resource is recommended to; an empty list takes it back.
func (h *Handler) recommend(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	id := itemID(r)
	var res PublicResource
	if err == nil {
		res, err = h.publicResource(ctx, v.school, id)
	}
	var in struct {
		Classes []int64 `json:"classes"`
	}
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = invalid("Send the classes to recommend it to.")
	}
	var classes []int64
	if err == nil {
		classes, err = h.targets(ctx, v, shareIn{Audience: "classes", Targets: in.Classes})
	}
	if err == nil {
		err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return recommendTo(ctx, tx, v, id, classes) })
	}
	if err == nil {
		res, err = h.publicResource(ctx, v.school, id)
	}
	if err != nil {
		answer(w, "recommend", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func (h *Handler) publicResource(ctx context.Context, school int64, id string) (PublicResource, error) {
	if id == "" {
		return PublicResource{}, errNotFound
	}
	list, _, err := h.publicResources(ctx, school, query{limit: 1}, id)
	if err != nil {
		return PublicResource{}, err
	}
	if len(list) == 0 {
		return PublicResource{}, errNotFound
	}
	return list[0], nil
}

// recommendTo records the classes and puts the resource in their learners' library as reading the school
// recommended, taking it back from the learners of classes no longer chosen.
func recommendTo(ctx context.Context, tx pgx.Tx, v viewer, id string, classes []int64) error {
	rows, err := tx.Query(ctx, `DELETE FROM school_library_recommendations WHERE institution_id = $1 AND item_id = $2::uuid
		AND NOT (class_id = ANY($3)) RETURNING class_id`, v.school, id, classes)
	if err != nil {
		return fmt.Errorf("unrecommend: %w", err)
	}
	gone, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("unrecommend: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_library_recommendations (item_id, class_id, institution_id, recommended_by)
		SELECT $1::uuid, c, $2, $3 FROM unnest($4::bigint[]) c ON CONFLICT DO NOTHING`, id, v.school, v.id, classes); err != nil {
		return fmt.Errorf("recommend: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE resources_contentassignment SET is_active = false, updated_at = now()
		WHERE content_item_id = $1::uuid AND assigned_by_type = 'institution' AND target_class_id = ANY($2)`, id, gone); err != nil {
		return fmt.Errorf("unrecommend: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO resources_contentassignment (
			id, assigned_by_type, assignment_type, priority, note, due_date, is_active, created_at, updated_at,
			assigned_by_id, content_item_id, student_id, target_class_id)
		SELECT DISTINCT ON (e.student_id) gen_random_uuid(), 'institution', 'recommended', 'medium', $4, NULL, true, now(), now(),
			$3, $1::uuid, e.student_id, e.enrolled_class_id
		FROM classes_classenrollment e WHERE e.enrolled_class_id = ANY($2) AND e.status = 'active'
		ORDER BY e.student_id, e.enrolled_class_id
		ON CONFLICT (content_item_id, student_id, assigned_by_type) DO UPDATE SET
			assignment_type = 'recommended', note = EXCLUDED.note, is_active = true, target_class_id = EXCLUDED.target_class_id,
			assigned_by_id = EXCLUDED.assigned_by_id, updated_at = now()`, id, classes, v.id, recommendationNote); err != nil {
		return fmt.Errorf("recommend: %w", err)
	}
	return nil
}
