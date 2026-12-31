package library

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	foreignKeyViolation = "23503"
)

// PostgresStore implements Store.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func (s *PostgresStore) Viewer(ctx context.Context, userID int64, role string) (Viewer, error) {
	v := Viewer{UserID: userID, Role: role, Learners: []int64{}}
	var err error
	if v.Members, err = s.q.MemberSchoolIDs(ctx, userID); err != nil {
		return v, fmt.Errorf("load schools: %w", err)
	}
	if v.Staff, err = s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Staff}); err != nil {
		return v, fmt.Errorf("load staff schools: %w", err)
	}
	if v.Leaders, err = s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Leaders}); err != nil {
		return v, fmt.Errorf("load led schools: %w", err)
	}
	if v.Reviewers, err = s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.LibraryReviewers}); err != nil {
		return v, fmt.Errorf("load reviewed schools: %w", err)
	}
	switch role {
	case "student":
		v.Learners = []int64{userID}
	case "parent":
		kids, err := s.q.ApprovedChildren(ctx, userID)
		if err != nil {
			return v, fmt.Errorf("load children: %w", err)
		}
		for _, k := range kids {
			v.Learners = append(v.Learners, k.UserID)
		}
	}
	v.Classes, err = s.q.ViewerClassIDs(ctx, dbgen.ViewerClassIDsParams{ViewerID: userID, LeaderSchools: v.Leaders, LearnerIds: v.Learners})
	if err != nil {
		return v, fmt.Errorf("load classes: %w", err)
	}
	return v, nil
}

// ---- items --------------------------------------------------------------------

func (s *PostgresStore) List(ctx context.Context, v Viewer, f Filter, page httpx.Page) ([]Item, int64, error) {
	search := pgtype.Text{}
	if f.Search != nil {
		search = pgtype.Text{String: "%" + likeEscape(*f.Search) + "%", Valid: true}
	}
	ids := uuids(f.IDs)
	count, err := s.q.CountLibraryItems(ctx, dbgen.CountLibraryItemsParams{
		ViewerID: v.UserID, LeaderSchools: v.Leaders, IsAdmin: v.isAdmin(), MemberSchools: v.Members, ClassIds: v.Classes, SeesGuides: v.seesGuides(),
		Search: search, ContentType: text(f.ContentType), SubjectID: id(f.Subject), TopicID: id(f.Topic),
		ClassLevelID: id(f.ClassLevel), Status: text(f.Status), MineOnly: f.MineOnly, Ids: ids,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("count items: %w", err)
	}
	rows, err := s.q.ListLibraryItems(ctx, dbgen.ListLibraryItemsParams{
		ViewerID: v.UserID, LeaderSchools: v.Leaders, IsAdmin: v.isAdmin(), MemberSchools: v.Members, ClassIds: v.Classes, SeesGuides: v.seesGuides(),
		Search: search, ContentType: text(f.ContentType), SubjectID: id(f.Subject), TopicID: id(f.Topic),
		ClassLevelID: id(f.ClassLevel), Status: text(f.Status), MineOnly: f.MineOnly, Ids: ids,
		PageLimit: page.Limit, PageOffset: page.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list items: %w", err)
	}
	out := make([]Item, 0, len(rows))
	for _, r := range rows {
		out = append(out, toItem(dbgen.GetLibraryItemRow(r)))
	}
	if out, err = s.enrich(ctx, v, out); err != nil {
		return nil, 0, err
	}
	return out, count, nil
}

// SubjectOfClass is a subject at a class level.
type SubjectOfClass struct{ Level, Subject int64 }

// Counts is how many items the viewer may see in each subject, by content type, under the rules List follows.
func (s *PostgresStore) Counts(ctx context.Context, v Viewer, places []SubjectOfClass) (map[SubjectOfClass]map[string]int64, error) {
	levels, subjects := make([]int64, 0, len(places)), make([]int64, 0, len(places))
	for _, p := range places {
		levels, subjects = append(levels, p.Level), append(subjects, p.Subject)
	}
	rows, err := s.q.CountLibrarySubjects(ctx, dbgen.CountLibrarySubjectsParams{
		LevelIds: levels, SubjectIds: subjects,
		ViewerID: v.UserID, LeaderSchools: v.Leaders, IsAdmin: v.isAdmin(), MemberSchools: v.Members, ClassIds: v.Classes, SeesGuides: v.seesGuides(),
	})
	if err != nil {
		return nil, fmt.Errorf("count subjects: %w", err)
	}
	out := make(map[SubjectOfClass]map[string]int64, len(places))
	for _, r := range rows {
		p := SubjectOfClass{Level: r.LevelID, Subject: r.SubjectID}
		if out[p] == nil {
			out[p] = map[string]int64{}
		}
		out[p][r.ContentType] = r.Items
	}
	return out, nil
}

func (s *PostgresStore) Get(ctx context.Context, v Viewer, itemID pgtype.UUID) (Item, error) {
	r, err := s.q.GetLibraryItem(ctx, dbgen.GetLibraryItemParams{
		ID: itemID, ViewerID: v.UserID, LeaderSchools: v.Leaders, IsAdmin: v.isAdmin(), MemberSchools: v.Members, ClassIds: v.Classes, SeesGuides: v.seesGuides(),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Item{}, ErrNotFound
	}
	if err != nil {
		return Item{}, fmt.Errorf("get item: %w", err)
	}
	items, err := s.enrich(ctx, v, []Item{toItem(r)})
	if err != nil {
		return Item{}, err
	}
	return items[0], nil
}

func (s *PostgresStore) Create(ctx context.Context, by int64, d Draft) (pgtype.UUID, error) {
	var newID pgtype.UUID
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		var err error
		newID, err = q.CreateLibraryItem(ctx, dbgen.CreateLibraryItemParams{
			Title: d.Title, Description: d.Description, ContentType: d.ContentType, OwnerType: d.OwnerType,
			VisibilityScope: d.Scope, PublicationStatus: d.Status, ModerationStatus: d.Moderation,
			ExternalUrl: d.ExternalURL, Language: d.Language, ClassLevelID: id(d.ClassLevel),
			OwnerInstitutionID: id(d.OwnerInstitution), SubjectID: id(d.Subject), TopicID: id(d.Topic), UploadedByID: by,
		})
		if err != nil {
			return writeErr(err, "create item")
		}
		if err := savePlacement(ctx, q, newID, d); err != nil {
			return err
		}
		if err := saveParts(ctx, q, newID, by, d); err != nil {
			return err
		}
		if err := saveStage(ctx, q, newID, stageOnSave(nil, d)); err != nil {
			return err
		}
		return logChange(ctx, q, newID, by, "created", nil, d, "")
	})
	return newID, err
}

// Update saves d over before and records what changed.
func (s *PostgresStore) Update(ctx context.Context, by int64, before Item, d Draft, action, notes string) error {
	itemID, err := parseID(before.ID)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := updateItem(ctx, q, itemID, d); err != nil {
			return err
		}
		if err := savePlacement(ctx, q, itemID, d); err != nil {
			return err
		}
		if err := saveParts(ctx, q, itemID, by, d); err != nil {
			return err
		}
		if err := saveStage(ctx, q, itemID, stageOnSave(&before, d)); err != nil {
			return err
		}
		old := draftOf(before)
		return logChange(ctx, q, itemID, by, action, &old, d, notes)
	})
}

func updateItem(ctx context.Context, q *dbgen.Queries, itemID pgtype.UUID, d Draft) error {
	err := q.UpdateLibraryItem(ctx, dbgen.UpdateLibraryItemParams{
		ID: itemID, Title: d.Title, Description: d.Description, ContentType: d.ContentType, OwnerType: d.OwnerType,
		VisibilityScope: d.Scope, PublicationStatus: d.Status, ModerationStatus: d.Moderation,
		RejectionReason: d.RejectionReason, ExternalUrl: d.ExternalURL, Language: d.Language,
		ClassLevelID: id(d.ClassLevel), OwnerInstitutionID: id(d.OwnerInstitution), SubjectID: id(d.Subject), TopicID: id(d.Topic),
	})
	if err != nil {
		return writeErr(err, "update item")
	}
	return nil
}

func (s *PostgresStore) Archive(ctx context.Context, by int64, item Item) error {
	itemID, err := parseID(item.ID)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.ArchiveLibraryItem(ctx, itemID); err != nil {
			return fmt.Errorf("archive item: %w", err)
		}
		return q.LogLibraryChange(ctx, dbgen.LogLibraryChangeParams{
			Action: "archived", Notes: "", ContentItemID: itemID, PerformedByID: pgtype.Int8{Int64: by, Valid: true},
		})
	})
}

func logChange(ctx context.Context, q *dbgen.Queries, itemID pgtype.UUID, by int64, action string, before *Draft, after Draft, notes string) error {
	newValue, err := json.Marshal(after)
	if err != nil {
		return fmt.Errorf("encode change: %w", err)
	}
	var oldValue []byte
	if before != nil {
		if oldValue, err = json.Marshal(before); err != nil {
			return fmt.Errorf("encode change: %w", err)
		}
	}
	err = q.LogLibraryChange(ctx, dbgen.LogLibraryChangeParams{
		Action: action, OldValue: oldValue, NewValue: newValue, Notes: notes,
		ContentItemID: itemID, PerformedByID: pgtype.Int8{Int64: by, Valid: true},
	})
	if err != nil {
		return fmt.Errorf("record change: %w", err)
	}
	return nil
}

// ---- progress -------------------------------------------------------------------

func (s *PostgresStore) Continue(ctx context.Context, v Viewer) ([]Continue, error) {
	rows, err := s.q.ContinueLearning(ctx, dbgen.ContinueLearningParams{StudentID: v.UserID, MemberSchools: v.Members, ClassIds: v.Classes})
	if err != nil {
		return nil, fmt.Errorf("continue list: %w", err)
	}
	out := make([]Continue, 0, len(rows))
	for _, r := range rows {
		out = append(out, Continue{
			Item: uuidString(r.ContentItemID), Title: r.Title, ContentType: r.ContentType, ExternalURL: r.ExternalUrl,
			hasFile: r.HasFile, DurationSeconds: optInt(r.DurationSeconds), CompletionPercentage: decimal(r.CompletionPercentage),
			LastPosition: r.LastPosition, LastAccessed: optTime(r.LastAccessed),
		})
	}
	return out, nil
}

// ---- conversions ------------------------------------------------------------------

func toItem(r dbgen.GetLibraryItemRow) Item {
	return Item{
		ID: uuidString(r.ID), Title: r.Title, Description: r.Description, ContentType: r.ContentType, OwnerType: r.OwnerType,
		VisibilityScope: r.VisibilityScope, PublicationStatus: r.PublicationStatus, ModerationStatus: r.ModerationStatus,
		RejectionReason: r.RejectionReason, hasFile: r.HasFile, ExternalURL: r.ExternalUrl,
		DurationSeconds: optInt(r.DurationSeconds), Language: r.Language, IsFeatured: r.IsFeatured,
		CreatedAt: r.CreatedAt.Time, UpdatedAt: r.UpdatedAt.Time, PublishedAt: optTime(r.PublishedAt),
		ClassLevel: optID(r.ClassLevelID), OwnerInstitution: optID(r.OwnerInstitutionID), Subject: optID(r.SubjectID),
		Topic: optID(r.TopicID), UploadedBy: r.UploadedByID, UploaderName: r.UploaderName,
		Cover:       cover(uuidString(r.ID), r.Thumbnail),
		SubjectName: r.SubjectName, TopicName: r.TopicName, ClassLevelName: r.ClassLevelName,
		Parts: []string{}, StageReviews: []Review{},
	}
}

// parseID reads a UUID from the URL or a request body.
func parseID(s string) (pgtype.UUID, error) {
	var u pgtype.UUID
	if err := u.Scan(strings.TrimSpace(s)); err != nil || !u.Valid {
		return u, ErrNotFound
	}
	return u, nil
}

// uuids is the filter's ids as UUIDs: nil (no filter) for nil, and never nil otherwise, so an empty or
// unreadable list matches nothing rather than everything.
func uuids(ids []string) []pgtype.UUID {
	if ids == nil {
		return nil
	}
	out := make([]pgtype.UUID, 0, len(ids))
	for _, s := range ids {
		if u, err := parseID(s); err == nil {
			out = append(out, u)
		}
	}
	return out
}

func uuidString(u pgtype.UUID) string {
	if !u.Valid {
		return ""
	}
	h := hex.EncodeToString(u.Bytes[:])
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:32]
}

func writeErr(err error, action string) error {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) && pgErr.SQLState() == foreignKeyViolation {
		return ErrBadRef
	}
	return fmt.Errorf("%s: %w", action, err)
}

func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

func numeric(f float64) (pgtype.Numeric, error) {
	var n pgtype.Numeric
	if err := n.Scan(strconv.FormatFloat(f, 'f', 2, 64)); err != nil {
		return n, fmt.Errorf("convert number: %w", err)
	}
	return n, nil
}

func decimal(n pgtype.Numeric) string {
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return "0.00"
	}
	return strconv.FormatFloat(f.Float64, 'f', 2, 64)
}

// cover is where an item's thumbnail is served: an uploaded library thumbnail or a site picture.
func cover(itemID, key string) *string {
	if strings.HasPrefix(key, thumbPrefix) {
		version := strings.TrimPrefix(key, thumbPrefix)
		u := itemsPrefix + itemID + "/thumbnail/?v=" + version
		return &u
	}
	if !site.ValidAssetKey(key) {
		return nil
	}
	u := site.AssetURL(key)
	return &u
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func id(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}

func optID(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func optInt(v pgtype.Int4) *int32 {
	if !v.Valid {
		return nil
	}
	return &v.Int32
}

func optTime(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

// ---- files ---------------------------------------------------------------------------

// SaveFile stores an item's file. A new file takes away an approval, which covered the item as it was reviewed.
func (s *PostgresStore) SaveFile(ctx context.Context, item pgtype.UUID, by int64, f StoredFile) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		if err := q.SaveLibraryFile(ctx, dbgen.SaveLibraryFileParams{
			ItemID: item, ContentType: f.ContentType, SizeBytes: int32(f.Size), Sha256: f.SHA256, StorageKey: f.Key, UploadedBy: by, PageCount: int32(f.Pages), // #nosec G115 -- at most maxFileBytes, and a page takes many bytes
		}); err != nil {
			return fmt.Errorf("save file: %w", err)
		}
		if err := q.ClearItemApproval(ctx, item); err != nil {
			return fmt.Errorf("clear approval: %w", err)
		}
		return nil
	})
}

func (s *PostgresStore) File(ctx context.Context, item pgtype.UUID) (StoredFile, error) {
	r, err := s.q.LibraryFile(ctx, item)
	if errors.Is(err, pgx.ErrNoRows) {
		return StoredFile{}, ErrNotFound
	}
	if err != nil {
		return StoredFile{}, fmt.Errorf("get file: %w", err)
	}
	return StoredFile{ContentType: r.ContentType, Size: int(r.SizeBytes), SHA256: r.Sha256, Key: r.StorageKey}, nil
}

// FileVersion is an earlier version of an item's file.
func (s *PostgresStore) FileVersion(ctx context.Context, item pgtype.UUID, version int32) (StoredFile, error) {
	r, err := s.q.LibraryFileVersion(ctx, dbgen.LibraryFileVersionParams{ItemID: item, Version: version})
	if errors.Is(err, pgx.ErrNoRows) {
		return StoredFile{}, ErrNotFound
	}
	if err != nil {
		return StoredFile{}, fmt.Errorf("get an earlier version: %w", err)
	}
	return StoredFile{ContentType: r.ContentType, Size: int(r.SizeBytes), SHA256: r.Sha256, Key: r.StorageKey}, nil
}

// ---- offline -------------------------------------------------------------------------

// ErrNoFile means the person can see the item, but Maple holds no file of it to save.
var ErrNoFile = errors.New("library: no file")

// OfflineBook is a book a person may save offline: its title and the version of the file Maple holds.
type OfflineBook struct {
	Title  string
	SHA256 string
}

// OfflineBook is the book with this id when the person can see it (ErrNotFound otherwise) and Maple holds
// its file (ErrNoFile otherwise).
func (s *PostgresStore) OfflineBook(ctx context.Context, userID int64, role, item string) (OfflineBook, error) {
	itemID, err := parseID(item)
	if err != nil {
		return OfflineBook{}, ErrNotFound
	}
	v, err := s.Viewer(ctx, userID, role)
	if err != nil {
		return OfflineBook{}, err
	}
	it, err := s.Get(ctx, v, itemID)
	if err != nil {
		return OfflineBook{}, err
	}
	f, err := s.File(ctx, itemID)
	if errors.Is(err, ErrNotFound) {
		return OfflineBook{}, ErrNoFile
	}
	if err != nil {
		return OfflineBook{}, err
	}
	return OfflineBook{Title: it.Title, SHA256: f.SHA256}, nil
}

// CoverURL is where an item's thumbnail is served, or nil when it has none.
func CoverURL(itemID, key string) *string { return cover(itemID, key) }

// NewThumbKey is a fresh place for an uploaded thumbnail's bytes; ext is ".jpg", ".png" or ".webp".
func NewThumbKey(ext string) (string, error) { return thumbKey(ext) }
