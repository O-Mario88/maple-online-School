package schoollibrary

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

// schoolLevels are the library levels a school at each school level may use. A school with no level, or one at every
// level, may use all of them.
var schoolLevels = map[string][]string{
	"primary":   {"primary"},
	"secondary": {"lower_secondary", "upper_secondary"},
}

// NetworkResource is a resource another Maple school holds in its library.
type NetworkResource struct {
	ID        string        `json:"id"`
	Title     string        `json:"title"`
	Format    string        `json:"format"`
	SizeBytes int64         `json:"size_bytes"`
	Kind      string        `json:"kind"`
	Level     string        `json:"level"`
	Cover     *string       `json:"cover_url"`
	School    Option        `json:"school"`
	Request   *RequestState `json:"request"`
}

// NetworkPage is the Other Schools tab.
type NetworkPage struct {
	Resources []NetworkResource `json:"resources"`
	Matching  int64             `json:"matching"`
}

// levelsFor is the library levels open to a school, or nil for every level.
func (h *Handler) levelsFor(ctx context.Context, school int64) ([]string, error) {
	var level string
	if err := h.pool.QueryRow(ctx, `SELECT school_level FROM institutions_institution WHERE id = $1`, school).Scan(&level); err != nil {
		return nil, fmt.Errorf("school level: %w", err)
	}
	return schoolLevels[level], nil
}

// network lists the resources every other Maple school holds at this school's levels, textbooks included, newest
// first. A resource for no particular level is open to every school.
func (h *Handler) network(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	var out NetworkPage
	if err == nil {
		out.Resources, out.Matching, err = h.networkResources(ctx, v.school, readQuery(r), "")
	}
	if err == nil {
		err = h.withRequests(ctx, v.school, out.Resources)
	}
	if err != nil {
		answer(w, "other schools", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// networkResources lists other schools' resources open to the school matching the search and kind, or the one
// resource id names.
func (h *Handler) networkResources(ctx context.Context, school int64, in query, id string) ([]NetworkResource, int64, error) {
	levels, err := h.levelsFor(ctx, school)
	if err != nil {
		return nil, 0, err
	}
	rows, err := h.pool.Query(ctx, `SELECT i.id::text, i.title, lf.content_type, lf.size_bytes, si.kind, si.level,
			coalesce(i.thumbnail, ''), o.id, o.name, count(*) OVER ()
		FROM school_library_items si JOIN resources_contentitem i ON i.id = si.item_id
			JOIN library_files lf ON lf.item_id = i.id JOIN institutions_institution o ON o.id = si.institution_id
		WHERE si.institution_id <> $1 AND i.archived_at IS NULL AND o.is_active
			AND (si.level = '' OR $2::text[] IS NULL OR si.level = ANY($2))
			AND ($3 = '' OR si.kind = $3) AND ($4 = '' OR si.level = $4)
			AND ($5 = '' OR i.title ILIKE '%' || $5 || '%' ESCAPE '\')
			AND ($6 = '' OR i.id = NULLIF($6, '')::uuid)
		ORDER BY si.added_at DESC, i.id
		LIMIT $7 OFFSET $8`, school, levels, in.kind, in.level, likeEscape(in.search), id, in.limit, in.offset)
	if err != nil {
		return nil, 0, fmt.Errorf("other schools: %w", err)
	}
	var matching int64
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (NetworkResource, error) {
		var n NetworkResource
		var mime, thumb string
		err := row.Scan(&n.ID, &n.Title, &mime, &n.SizeBytes, &n.Kind, &n.Level, &thumb, &n.School.ID, &n.School.Name, &matching)
		n.Format, n.Cover = formatOf(mime), library.CoverURL(n.ID, thumb)
		return n, err
	})
	if err != nil {
		return nil, 0, fmt.Errorf("other schools: %w", err)
	}
	return list, matching, nil
}

// Request is a school taking a resource another school holds, seen from one of the two schools.
type Request struct {
	ID          int64     `json:"id"`
	Direction   string    `json:"direction"`
	Status      string    `json:"status"`
	RequestedAt time.Time `json:"requested_at"`
	Resource    struct {
		ID    string `json:"id"`
		Title string `json:"title"`
		Kind  string `json:"kind"`
	} `json:"resource"`
	School Option    `json:"school"`
	Thread []Message `json:"thread"`
}

// Message is one turn in a request's conversation, from either school or from Maple.
type Message struct {
	From struct {
		ID    int64  `json:"id"`
		Name  string `json:"name"`
		Maple bool   `json:"maple"`
	} `json:"from"`
	Text   string    `json:"text"`
	SentAt time.Time `json:"sent_at"`
}

// RequestState is where a school's request for a resource stands.
type RequestState struct {
	ID     int64  `json:"id"`
	Status string `json:"status"`
}

const (
	maxMessage = 2000
	maxThreads = 100
	// openToEveryone is Maple's answer to every request: libraries are open to every Maple school at their levels.
	openToEveryone = "Approved. Every Maple school's library is open to schools teaching its level, so your school can use this resource now."
)

var errMessage = refusal{status: http.StatusBadRequest, code: "invalid", detail: "Write a message of up to 2,000 characters."}

// withRequests marks the resources the school has already asked for.
func (h *Handler) withRequests(ctx context.Context, school int64, list []NetworkResource) error {
	ids := make([]string, len(list))
	at := map[string]int{}
	for n, r := range list {
		ids[n], at[r.ID] = r.ID, n
	}
	rows, err := h.pool.Query(ctx, `SELECT item_id::text, id, status FROM school_library_requests
		WHERE requester_id = $1 AND item_id = ANY($2::uuid[])`, school, ids)
	if err != nil {
		return fmt.Errorf("requests made: %w", err)
	}
	var id string
	var state RequestState
	_, err = pgx.ForEachRow(rows, []any{&id, &state.ID, &state.Status}, func() error {
		s := state
		list[at[id]].Request = &s
		return nil
	})
	if err != nil {
		return fmt.Errorf("requests made: %w", err)
	}
	return nil
}

// access takes another school's resource for this school, with the school's message. A resource is open to every
// school at its level, so the request is approved at once; asking again gives the same request.
func (h *Handler) access(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	id := itemID(r)
	var in struct {
		Message string `json:"message"`
	}
	if err == nil && r.ContentLength > 0 && httpx.DecodeJSON(r, &in) != nil {
		err = errMessage
	}
	text := strings.TrimSpace(in.Message)
	if err == nil && utf8.RuneCountInString(text) > maxMessage {
		err = errMessage
	}
	var found []NetworkResource
	if err == nil && id != "" {
		found, _, err = h.networkResources(ctx, v.school, query{limit: 1}, id)
	}
	if err == nil && len(found) == 0 {
		err = errNotFound
	}
	var req int64
	created := false
	if err == nil {
		res := found[0]
		if text == "" {
			text = fmt.Sprintf("We would like our school to use “%s”.", res.Title)
		}
		err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
			var e error
			req, created, e = openRequest(ctx, tx, v, res, text)
			return e
		})
	}
	var out Request
	if err == nil {
		out, err = h.request(ctx, v.school, req)
	}
	if err != nil {
		answer(w, "request access", err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	httpx.WriteJSON(w, status, out)
}

// openRequest records the request with the school's message and Maple's approval, or finds the one already made.
func openRequest(ctx context.Context, tx pgx.Tx, v viewer, res NetworkResource, text string) (int64, bool, error) {
	var req int64
	err := tx.QueryRow(ctx, `INSERT INTO school_library_requests (item_id, requester_id, owner_id, requested_by)
		VALUES ($1::uuid, $2, $3, NULLIF($4, 0)) ON CONFLICT (item_id, requester_id) DO NOTHING RETURNING id`,
		res.ID, v.school, res.School.ID, v.id).Scan(&req)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `SELECT id FROM school_library_requests WHERE item_id = $1::uuid AND requester_id = $2`,
			res.ID, v.school).Scan(&req)
		if err != nil {
			return 0, false, fmt.Errorf("the request made: %w", err)
		}
		return req, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("request: %w", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO school_library_request_messages (request_id, institution_id, author_id, body, sent_at)
		VALUES ($1, $2, NULLIF($3, 0), $4, now()), ($1, NULL, NULL, $5, now() + interval '1 microsecond')`, req, v.school, v.id, text, openToEveryone)
	if err != nil {
		return 0, false, fmt.Errorf("request messages: %w", err)
	}
	return req, true, reachTakers(ctx, tx, v, res.ID)
}

// TakeResource records a school taking another school's resource as Request Access does, by the person by (0 for no
// one): the school's message, Maple's approval and the resource reaching the school's classes and teachers at its
// level. It gives the request, and whether it is new.
func TakeResource(ctx context.Context, tx pgx.Tx, school, by int64, item string, owner int64, message string) (int64, bool, error) {
	return openRequest(ctx, tx, viewer{id: by, school: school}, NetworkResource{ID: item, School: Option{ID: owner}}, message)
}

// libraryLevel is the library level of a class's education level (el).
const libraryLevel = `CASE el.name WHEN 'Primary' THEN 'primary' WHEN 'Lower Secondary' THEN 'lower_secondary'
	WHEN 'Advanced Secondary' THEN 'upper_secondary' END`

// takenClasses are the classes, in the schools that took the resource ($1), at the resource's level; a resource for
// no particular level reaches all their classes.
const takenClasses = `SELECT c.id FROM school_library_requests r JOIN school_library_items si ON si.item_id = r.item_id
	JOIN classes_class c ON c.institution_id = r.requester_id
	JOIN curriculum_classlevel cl ON cl.id = c.class_level_id JOIN curriculum_educationlevel el ON el.id = cl.level_id
	WHERE r.item_id = $1::uuid AND r.status = 'approved' AND (si.level = '' OR si.level = ` + libraryLevel + `)`

// reachTakers gives a resource the school took to its classes at the resource's level, for their learners, and to
// those classes' teachers, in their Resource Library's Shared with Me.
func reachTakers(ctx context.Context, tx pgx.Tx, v viewer, id string) error {
	if err := classVisibility(ctx, tx, id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_item_shares (item_id, user_id, shared_by)
		SELECT DISTINCT $1::uuid, c.teacher_id, $3::bigint FROM classes_class c
		WHERE $3 <> 0 AND c.institution_id = $2 AND c.teacher_id IS NOT NULL AND c.id IN (`+takenClasses+`)
		ON CONFLICT DO NOTHING`, id, v.school, v.id); err != nil {
		return fmt.Errorf("teachers at its level: %w", err)
	}
	return nil
}

// requests lists the school's requests both ways, most recently active first, with their conversations.
func (h *Handler) requests(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	var list []Request
	if err == nil {
		list, err = h.requestList(ctx, v.school, 0)
	}
	if err != nil {
		answer(w, "requests", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"requests": list})
}

// reply adds the school's message to a request it made or received.
func (h *Handler) reply(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	v, err := h.keeper(ctx, r)
	req, _ := strconv.ParseInt(chi.URLParam(r, "request"), 10, 64)
	var in struct {
		Text string `json:"text"`
	}
	if err == nil && httpx.DecodeJSON(r, &in) != nil {
		err = errMessage
	}
	text := strings.TrimSpace(in.Text)
	if err == nil && (text == "" || utf8.RuneCountInString(text) > maxMessage) {
		err = errMessage
	}
	var out Request
	if err == nil {
		out, err = h.request(ctx, v.school, req)
	}
	if err == nil {
		_, err = h.pool.Exec(ctx, `INSERT INTO school_library_request_messages (request_id, institution_id, author_id, body)
			VALUES ($1, $2, $3, $4)`, req, v.school, v.id, text)
	}
	if err == nil {
		out, err = h.request(ctx, v.school, req)
	}
	if err != nil {
		answer(w, "reply", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

// request is one of the school's requests, or errRequestNotFound.
func (h *Handler) request(ctx context.Context, school, id int64) (Request, error) {
	if id <= 0 {
		return Request{}, errRequestNotFound
	}
	list, err := h.requestList(ctx, school, id)
	if err != nil {
		return Request{}, err
	}
	if len(list) == 0 {
		return Request{}, errRequestNotFound
	}
	return list[0], nil
}

var errRequestNotFound = refusal{status: http.StatusNotFound, code: "not_found", detail: "That request isn't one your school made or received."}

// requestList is the school's requests both ways (or the one id names), most recently active first.
func (h *Handler) requestList(ctx context.Context, school, id int64) ([]Request, error) {
	rows, err := h.pool.Query(ctx, `SELECT r.id, CASE WHEN r.requester_id = $1 THEN 'outgoing' ELSE 'incoming' END, r.status,
			r.requested_at, i.id::text, i.title, coalesce(si.kind, ''), o.id, o.name
		FROM school_library_requests r JOIN resources_contentitem i ON i.id = r.item_id
			LEFT JOIN school_library_items si ON si.item_id = r.item_id
			JOIN institutions_institution o ON o.id = CASE WHEN r.requester_id = $1 THEN r.owner_id ELSE r.requester_id END
		WHERE $1 IN (r.requester_id, r.owner_id) AND ($2 = 0 OR r.id = $2)
		ORDER BY (SELECT max(m.sent_at) FROM school_library_request_messages m WHERE m.request_id = r.id) DESC NULLS LAST, r.id DESC
		LIMIT $3`, school, id, maxThreads)
	if err != nil {
		return nil, fmt.Errorf("requests: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Request, error) {
		var q Request
		err := row.Scan(&q.ID, &q.Direction, &q.Status, &q.RequestedAt, &q.Resource.ID, &q.Resource.Title, &q.Resource.Kind,
			&q.School.ID, &q.School.Name)
		q.Thread = []Message{}
		return q, err
	})
	if err != nil {
		return nil, fmt.Errorf("requests: %w", err)
	}
	return list, h.withThreads(ctx, list)
}

// withThreads fills in each request's conversation, oldest first.
func (h *Handler) withThreads(ctx context.Context, list []Request) error {
	ids := make([]int64, len(list))
	at := map[int64]int{}
	for n, q := range list {
		ids[n], at[q.ID] = q.ID, n
	}
	rows, err := h.pool.Query(ctx, `SELECT m.request_id, coalesce(m.institution_id, 0), coalesce(o.name, 'Maple'), m.body, m.sent_at
		FROM school_library_request_messages m LEFT JOIN institutions_institution o ON o.id = m.institution_id
		WHERE m.request_id = ANY($1) ORDER BY m.sent_at, m.id`, ids)
	if err != nil {
		return fmt.Errorf("conversations: %w", err)
	}
	var req int64
	var m Message
	_, err = pgx.ForEachRow(rows, []any{&req, &m.From.ID, &m.From.Name, &m.Text, &m.SentAt}, func() error {
		msg := m
		msg.From.Maple = msg.From.ID == 0
		q := &list[at[req]]
		q.Thread = append(q.Thread, msg)
		return nil
	})
	if err != nil {
		return fmt.Errorf("conversations: %w", err)
	}
	return nil
}
