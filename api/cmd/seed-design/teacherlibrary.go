package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// The Resource Library sample (pages.teacher.teacherLibrary) is the design teacher's library open at a
// folder of My Resources. Its folder's name is written into the page, not the sample, so it is named here.
const (
	sampleLibraryFolder   = "O-Level Mathematics"
	teacherLibraryBlobDir = "library/design-teacher-library/"
	teacherLibraryThumbs  = "teacher-library/"
	// libraryColleagueEmail is how the sample's colleagues sign in; their names are not in the sample.
	libraryColleagueEmail = "library.colleague.%s@" + designEmailDomain
)

// libraryColleagueNames name the colleagues the sample shows only by their faces.
var libraryColleagueNames = map[string]string{
	"daniel": "Daniel Okello", "aisha": "Aisha Nansubuga", "grace": "Grace Atim",
	"emmanuel": "Emmanuel Kato", "peter": "Peter Kiggundu",
}

type libFolderSeed struct {
	name         string
	files        int64
	color, badge string
}

type libFileSeed struct {
	name, title, mime, contentType string
	size                           int64
	at                             time.Time
	duration                       int32
	thumb                          string // the sample's picture: a video's still, a PDF's front
	subject, level                 string
}

type libSelectedSeed struct {
	libFileSeed
	description   string
	tags, preview []string
}

type libCollectionSeed struct {
	title, icon, color string
	resources          int64
	members            []string // colleagues, besides the teacher who keeps it
}

type teacherLibrarySeed struct {
	storage    int64
	categories map[string]int64
	sections   map[string]int64
	folders    []libFolderSeed
	files      []libFileSeed
	selected   libSelectedSeed
	sharedWith []string
	// colleagues are the faces the sample shows besides the teacher's, in the order it first shows them.
	colleagues  []string
	photos      map[string]string // colleague -> their picture in the app
	collections []libCollectionSeed
	popular     []string // file names, most downloaded first
}

type libAsset struct {
	Path string `json:"$asset"`
}

type teacherLibraryExport struct {
	StorageUsed string `json:"storageUsed"`
	Categories  []struct {
		ID         string `json:"id"`
		CountLabel string `json:"countLabel"`
	} `json:"categories"`
	LeftFolders []struct {
		Title string `json:"title"`
		Sub   string `json:"sub"`
	} `json:"leftFolders"`
	SubFolders []struct {
		Title       string `json:"title"`
		FilesLabel  string `json:"filesLabel"`
		FolderColor string `json:"folderColor"`
		BadgeBg     string `json:"badgeBg"`
	} `json:"subFolders"`
	Files []struct {
		Title         string    `json:"title"`
		Meta          string    `json:"meta"`
		Date          string    `json:"date"`
		Kind          string    `json:"kind"`
		VideoThumb    *libAsset `json:"videoThumb"`
		VideoDuration string    `json:"videoDuration"`
		Subject       string    `json:"subject"`
		Level         string    `json:"level"`
	} `json:"files"`
	Selected struct {
		Title       string     `json:"title"`
		Meta        string     `json:"meta"`
		Type        string     `json:"type"`
		Subject     string     `json:"subject"`
		Level       string     `json:"level"`
		Tags        []string   `json:"tags"`
		Description string     `json:"description"`
		Faces       []libAsset `json:"sharedFaces"`
		Extra       string     `json:"sharedExtra"`
	} `json:"selectedFile"`
	Collections []struct {
		Title string     `json:"title"`
		Stats string     `json:"stats"`
		Color string     `json:"color"`
		Icon  string     `json:"icon"`
		Faces []libAsset `json:"faces"`
	} `json:"collections"`
	Popular []struct {
		Title string `json:"title"`
		Meta  string `json:"meta"`
	} `json:"popularResources"`
}

var librarySections = map[string]string{
	"My Resources": "mine", "Shared with Me": "shared", "School Department": "department",
	"Class Resources": "class", "Co-Teaching Collections": "collections", "Favorites": "favorites",
}

// The sample's colours, as the folders and collections keep them.
var (
	libraryFolderColors = map[string]string{"#2D4A6E": "blue", "#FCD34D": "yellow"}
	libraryBadges       = map[string]string{"#2D4A6E": "notes", "#EA580C": "slides", "#DC3545": "pdf", "#D97706": "revision"}
	libraryCollColors   = map[string]string{"#2D4A6E": "blue", "#0F7A38": "green", "#D97706": "amber"}
	libraryTypes        = map[string]string{"Worksheet": "worksheet", "Past Paper": "mock_exam", "Slide Deck": "slides",
		"Video": "video", "Notes": "notes", "Document": "document"}
	libraryMimes = map[string]string{
		"pdf":  "application/pdf",
		"docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
		"xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		"png":  "image/png",
		"mp4":  "video/mp4",
	}
	// libraryKinds are what each kind of sample file is kept as.
	libraryKinds = map[string]string{"pdf": "mock_exam", "docx": "worksheet", "xlsx": "worksheet", "pptx": "slides", "png": "notes", "mp4": "video"}
)

// The selected file's preview, as the design draws it: its heading, title and first questions.
var sampleLibraryPreview = []string{"O-Level Maths", "Worksheet 3 – Functions",
	"1. Given f(x) = 2x + 3, find f(4) and f(−2).", "2. Solve g(x) = x² − 4x for g(x) = 0.",
	"3. Sketch the graph of y = 2x − 1.", "4. Find the inverse f⁻¹(x)."}

var leadingNumber = regexp.MustCompile(`^\s*([0-9][0-9,]*(?:\.[0-9]+)?)`)

func leadingCount(s string) (int64, error) {
	m := leadingNumber.FindStringSubmatch(s)
	if m == nil {
		return 0, fmt.Errorf("no count in %q", s)
	}
	return strconv.ParseInt(strings.ReplaceAll(m[1], ",", ""), 10, 64)
}

var sizeUnits = map[string]float64{"KB": 1e3, "MB": 1e6, "GB": 1e9}
var sizePattern = regexp.MustCompile(`([0-9]+(?:\.[0-9]+)?)\s*(KB|MB|GB)`)

// sampleBytes reads the first size the sample writes ("2.4 MB"), in decimal bytes.
func sampleBytes(s string) (int64, error) {
	m := sizePattern.FindStringSubmatch(s)
	if m == nil {
		return 0, fmt.Errorf("no size in %q", s)
	}
	n, err := strconv.ParseFloat(m[1], 64)
	return int64(n*sizeUnits[m[2]] + 0.5), err
}

var libraryDate = regexp.MustCompile(`[0-9]{1,2} [A-Z][a-z]{2} [0-9]{4}`)

// libraryDay is the date the sample writes, at nine in the morning in Kampala.
func libraryDay(s string) (time.Time, error) {
	d := libraryDate.FindString(s)
	t, err := time.ParseInLocation("2 Jan 2006", d, time.FixedZone("EAT", 3*60*60))
	if err != nil {
		return t, fmt.Errorf("date in %q: %w", s, err)
	}
	return t.Add(9 * time.Hour), nil
}

// colleagueKey is who a sample face is: "teacher-home-daniel.png" is daniel.
func colleagueKey(asset string) string {
	return strings.TrimPrefix(strings.TrimSuffix(path.Base(asset), path.Ext(asset)), "teacher-home-")
}

func teacherLibraryFromExport(raw json.RawMessage, ownerPhoto string) (teacherLibrarySeed, error) {
	var x teacherLibraryExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return teacherLibrarySeed{}, fmt.Errorf("read the library sample: %w", err)
	}
	lib := teacherLibrarySeed{categories: map[string]int64{}, sections: map[string]int64{}, photos: map[string]string{}}
	var err error
	if lib.storage, err = sampleBytes(x.StorageUsed); err != nil {
		return lib, err
	}
	for _, c := range x.Categories {
		if lib.categories[c.ID], err = leadingCount(c.CountLabel); err != nil {
			return lib, err
		}
	}
	for _, f := range x.LeftFolders {
		id, ok := librarySections[f.Title]
		if !ok {
			return lib, fmt.Errorf("the library has no section %q", f.Title)
		}
		if lib.sections[id], err = leadingCount(f.Sub); err != nil {
			return lib, err
		}
	}
	if err := lib.readFolders(x); err != nil {
		return lib, err
	}
	if err := lib.readFiles(x); err != nil {
		return lib, err
	}
	if err := lib.readSelected(x); err != nil {
		return lib, err
	}
	lib.readColleagues(x, ownerPhoto)
	if err := lib.readSharing(x, ownerPhoto); err != nil {
		return lib, err
	}
	return lib, lib.readPopular(x)
}

func (lib *teacherLibrarySeed) readFolders(x teacherLibraryExport) error {
	for _, f := range x.SubFolders {
		n, err := leadingCount(f.FilesLabel)
		if err != nil {
			return err
		}
		c, cok := libraryFolderColors[f.FolderColor]
		b, bok := libraryBadges[f.BadgeBg]
		if !cok || !bok {
			return fmt.Errorf("folder %q has a colour the library doesn't keep", f.Title)
		}
		lib.folders = append(lib.folders, libFolderSeed{name: f.Title, files: n, color: c, badge: b})
	}
	return nil
}

func (lib *teacherLibrarySeed) readFiles(x teacherLibraryExport) error {
	for _, f := range x.Files {
		file, err := libraryFile(strings.ReplaceAll(f.Title, "\n", " "), f.Meta+" "+f.Date)
		if err != nil {
			return err
		}
		if f.Kind != strings.TrimPrefix(path.Ext(file.name), ".") {
			return fmt.Errorf("file %q is not a %s", file.name, f.Kind)
		}
		if strings.Contains(file.name, "Mark Scheme") || strings.Contains(file.name, "Past Paper") || file.mime != libraryMimes["pdf"] {
			file.contentType = libraryKinds[f.Kind]
		} else {
			file.contentType = "document"
		}
		file.subject, file.level = f.Subject, f.Level
		if f.VideoThumb != nil {
			file.thumb = f.VideoThumb.Path
		}
		if f.VideoDuration != "" {
			var m, s int32
			if _, err := fmt.Sscanf(f.VideoDuration, "%d:%d", &m, &s); err != nil {
				return fmt.Errorf("video %q length %q: %w", file.name, f.VideoDuration, err)
			}
			file.duration = m*60 + s
		}
		lib.files = append(lib.files, file)
	}
	return nil
}

// libraryFile is a sample file from its name and a line holding its size and date.
func libraryFile(name, meta string) (libFileSeed, error) {
	ext := strings.TrimPrefix(path.Ext(name), ".")
	mime, ok := libraryMimes[ext]
	if !ok {
		return libFileSeed{}, fmt.Errorf("the library keeps no %q file (%s)", ext, name)
	}
	size, err := sampleBytes(meta)
	if err != nil {
		return libFileSeed{}, err
	}
	at, err := libraryDay(meta)
	if err != nil {
		return libFileSeed{}, err
	}
	return libFileSeed{name: name, title: strings.TrimSuffix(name, path.Ext(name)), mime: mime, size: size, at: at}, nil
}

func (lib *teacherLibrarySeed) readSelected(x teacherLibraryExport) error {
	s := x.Selected
	file, err := libraryFile(s.Title, s.Meta)
	if err != nil {
		return err
	}
	ct, ok := libraryTypes[s.Type]
	if !ok {
		return fmt.Errorf("the library has no type %q", s.Type)
	}
	file.contentType, file.subject, file.level = ct, s.Subject, s.Level
	lib.selected = libSelectedSeed{libFileSeed: file, description: s.Description,
		tags: s.Tags, preview: sampleLibraryPreview}
	return nil
}

func (lib *teacherLibrarySeed) readColleagues(x teacherLibraryExport, ownerPhoto string) {
	add := func(faces []libAsset) {
		for _, f := range faces {
			k := colleagueKey(f.Path)
			if f.Path == ownerPhoto || lib.photos[k] != "" {
				continue
			}
			lib.photos[k] = f.Path
			lib.colleagues = append(lib.colleagues, k)
		}
	}
	add(x.Selected.Faces)
	for _, c := range x.Collections {
		add(c.Faces)
	}
}

// withFaces is the colleagues shown, then as many more as the sample counts, in the order the sample
// first shows them.
func (lib *teacherLibrarySeed) withFaces(faces []libAsset, ownerPhoto string, total int) ([]string, error) {
	var out []string
	for _, f := range faces {
		if f.Path != ownerPhoto {
			out = append(out, colleagueKey(f.Path))
		}
	}
	for _, c := range lib.colleagues {
		if len(out) >= total {
			break
		}
		if !contains(out, c) {
			out = append(out, c)
		}
	}
	if len(out) != total {
		return nil, fmt.Errorf("the sample counts %d colleagues but shows %d", total, len(out))
	}
	return out, nil
}

func contains(list []string, v string) bool {
	for _, s := range list {
		if s == v {
			return true
		}
	}
	return false
}

func (lib *teacherLibrarySeed) readSharing(x teacherLibraryExport, ownerPhoto string) error {
	shown := 0
	for _, f := range x.Selected.Faces {
		if f.Path != ownerPhoto {
			shown++
		}
	}
	extra, _ := leadingCount(strings.TrimPrefix(x.Selected.Extra, "+"))
	var err error
	if lib.sharedWith, err = lib.withFaces(x.Selected.Faces, ownerPhoto, shown+int(extra)); err != nil {
		return fmt.Errorf("the selected file: %w", err)
	}
	for _, c := range x.Collections {
		parts := strings.Split(c.Stats, "•")
		if len(parts) != 2 {
			return fmt.Errorf("collection %q stats %q", c.Title, c.Stats)
		}
		resources, err := leadingCount(parts[0])
		if err != nil {
			return err
		}
		teachers, err := leadingCount(parts[1])
		if err != nil {
			return err
		}
		members, err := lib.withFaces(c.Faces, ownerPhoto, int(teachers)-1)
		if err != nil {
			return fmt.Errorf("collection %q: %w", c.Title, err)
		}
		colour, ok := libraryCollColors[c.Color]
		if !ok {
			return fmt.Errorf("collection %q has a colour the library doesn't keep", c.Title)
		}
		lib.collections = append(lib.collections, libCollectionSeed{title: c.Title, icon: c.Icon, color: colour, resources: resources, members: members})
	}
	return nil
}

// readPopular finds each popular resource among the files: by name, or where the sample renamed it,
// by its size and date.
func (lib *teacherLibrarySeed) readPopular(x teacherLibraryExport) error {
	for _, p := range x.Popular {
		size, err := sampleBytes(p.Meta)
		if err != nil {
			return err
		}
		at, err := libraryDay(p.Meta)
		if err != nil {
			return err
		}
		found := ""
		for _, f := range lib.files {
			if f.name == p.Title {
				found = f.name
				break
			}
			if found == "" && f.size == size && f.at.Equal(at) {
				found = f.name
			}
		}
		if found == "" {
			return fmt.Errorf("popular resource %q is not one of the library's files", p.Title)
		}
		lib.popular = append(lib.popular, found)
	}
	return nil
}

// placeholderFile is a small file of the right kind standing in for a sample file: the sample has no
// real documents, so each says it is not one.
func placeholderFile(name, mime string) ([]byte, error) {
	note := "Maple design sample: " + name + ". Not a real document."
	switch mime {
	case "application/pdf":
		return placeholderDocument(name), nil
	case "image/png":
		img := image.NewRGBA(image.Rect(0, 0, 8, 8))
		for i := range img.Pix {
			img.Pix[i] = 0xE2
		}
		img.Set(0, 0, color.RGBA{0x2D, 0x4A, 0x6E, 0xFF})
		var b bytes.Buffer
		err := png.Encode(&b, img)
		return b.Bytes(), err
	case "video/mp4":
		box := []byte{0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'm', 'p', '4', '2', 0, 0, 0, 0, 'm', 'p', '4', '2', 'i', 's', 'o', 'm'}
		return append(box, note...), nil
	}
	if !strings.HasPrefix(mime, "application/vnd.openxmlformats") {
		return nil, fmt.Errorf("no placeholder for %s", mime)
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	w, err := z.Create("README.txt")
	if err == nil {
		_, err = w.Write([]byte(note))
	}
	if err == nil {
		err = z.Close()
	}
	return b.Bytes(), err
}

// seedTeacherLibrary puts the design teacher's Resource Library back as the sample has it. What the
// sample counts beyond its records (files, folders, storage from before) is brought forward.
func (s *seeder) seedTeacherLibrary(pages pagesExport, appRoot, teacherEmail, passwordHash string) (int, error) {
	var teacher struct {
		Library json.RawMessage `json:"teacherLibrary"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.Library) == 0 {
		return 0, fmt.Errorf("the export has no Resource Library: %v", err)
	}
	const ownerPhoto = "assets/images/mock/teacher-home-sarah.png"
	lib, err := teacherLibraryFromExport(teacher.Library, ownerPhoto)
	if err != nil {
		return 0, err
	}
	blobs := mediaBlobs()
	colleagues := map[string]int64{}
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		assets := map[string]string{}
		for _, f := range lib.files {
			if f.thumb != "" {
				assets[teacherLibraryThumbs+path.Base(f.thumb)] = f.thumb
			}
		}
		if err := storeSiteAssets(s.ctx, tx, appRoot, assets); err != nil {
			return err
		}
		return storeTeacherLibrary(s.ctx, tx, blobs, lib, teacherEmail, passwordHash, colleagues)
	})
	if err != nil {
		return 0, err
	}
	// The sample shows the teacher's own face beside her colleagues'; she keeps a photo she already has.
	var owner int64
	var hasPhoto bool
	if err := s.pool.QueryRow(s.ctx, `SELECT u.id, EXISTS (SELECT 1 FROM profile_photos p WHERE p.user_id = u.id)
		FROM accounts_user u WHERE u.email = $1`, teacherEmail).Scan(&owner, &hasPhoto); err != nil {
		return 0, fmt.Errorf("the design teacher: %w", err)
	}
	photos := map[int64]string{}
	if !hasPhoto {
		photos[owner] = ownerPhoto
	}
	for k, id := range colleagues {
		photos[id] = lib.photos[k]
	}
	for id, asset := range photos {
		file, err := assetFile(appRoot, asset)
		if err != nil {
			return 0, err
		}
		if err := s.sharedProfilePhoto(blobs, id, file); err != nil {
			return 0, fmt.Errorf("photo %s: %w", asset, err)
		}
	}
	return len(lib.files) + 1, nil
}

// sharedProfilePhoto gives a user a sample photo as their own, reusing the stored picture when another
// sample person already has the same one.
func (s *seeder) sharedProfilePhoto(blobs media.DiskBlobs, user int64, file string) error {
	data, err := os.ReadFile(file) // #nosec G304 -- a sample image path from the design export
	if err != nil {
		return err
	}
	sum := sha256.Sum256(data)
	var id string
	err = s.pool.QueryRow(s.ctx, `SELECT id::text FROM media_files WHERE storage_key = $1`, "design-"+hex.EncodeToString(sum[:16])).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.profilePhoto(blobs, user, file)
	}
	if err != nil {
		return err
	}
	return s.exec(`INSERT INTO profile_photos (user_id, media_id) VALUES ($1, $2::uuid)
		ON CONFLICT (user_id) DO UPDATE SET media_id = EXCLUDED.media_id`, user, id)
}

func storeTeacherLibrary(ctx context.Context, tx pgx.Tx, blobs media.Blobs, lib teacherLibrarySeed, teacherEmail, passwordHash string, colleagues map[string]int64) error {
	var owner int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&owner); err != nil {
		return fmt.Errorf("the design teacher: %w", err)
	}
	for _, k := range lib.colleagues {
		id, err := libraryColleague(ctx, tx, k, passwordHash)
		if err != nil {
			return err
		}
		colleagues[k] = id
	}
	// Start again from the sample: the library's records are the teacher's own, so they go first.
	for _, q := range []string{
		`DELETE FROM resources_contentitem i WHERE i.uploaded_by_id = $1 AND EXISTS
			(SELECT 1 FROM library_files lf WHERE lf.item_id = i.id AND lf.storage_key LIKE '` + teacherLibraryBlobDir + `%')`,
		`DELETE FROM teacher_library_folders WHERE owner_id = $1`,
		`DELETE FROM teacher_library_collections WHERE owner_id = $1`,
		`DELETE FROM teacher_brought_forward WHERE teacher_id = $1 AND measure LIKE 'library\_%'`,
	} {
		if _, err := tx.Exec(ctx, q, owner); err != nil {
			return fmt.Errorf("clear the library: %w", err)
		}
	}
	top, folders, err := storeLibraryFolders(ctx, tx, owner, lib)
	if err != nil {
		return err
	}
	items := map[string]string{}
	for _, f := range lib.files {
		if items[f.name], err = storeLibraryFile(ctx, tx, blobs, owner, f, top); err != nil {
			return err
		}
	}
	// The selected file is the first one the sample's worksheets folder holds.
	selected, err := storeLibraryFile(ctx, tx, blobs, owner, lib.selected.libFileSeed, folders[0])
	if err != nil {
		return err
	}
	if err := storeSelectedFile(ctx, tx, owner, selected, lib, colleagues); err != nil {
		return err
	}
	if err := storeLibraryCollections(ctx, tx, owner, lib, colleagues); err != nil {
		return err
	}
	if err := storeLibraryDownloads(ctx, tx, lib, items, colleagues); err != nil {
		return err
	}
	return storeLibraryBroughtForward(ctx, tx, owner, lib)
}

// libraryColleague is the teacher behind one of the sample's faces.
func libraryColleague(ctx context.Context, tx pgx.Tx, key, passwordHash string) (int64, error) {
	name, ok := libraryColleagueNames[key]
	if !ok {
		return 0, fmt.Errorf("the library sample shows a colleague (%s) with no name", key)
	}
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ($1, false, $2, $3, 'UG', 'teacher', false, true, false, now(), true, now())
		ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, role = 'teacher', is_active = true
		RETURNING id`, passwordHash, fmt.Sprintf(libraryColleagueEmail, key), name).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the colleague %s: %w", name, err)
	}
	return id, nil
}

// storeLibraryFolders makes the folder the sample is open at, inside My Resources, and its subfolders;
// the teacher was last there.
func storeLibraryFolders(ctx context.Context, tx pgx.Tx, owner int64, lib teacherLibrarySeed) (int64, []int64, error) {
	var top int64
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_library_folders (owner_id, section, name, color, badge, created_at)
		VALUES ($1, 'mine', $2, 'yellow', 'notes', '2026-09-01 09:00+03') RETURNING id`, owner, sampleLibraryFolder).Scan(&top); err != nil {
		return 0, nil, fmt.Errorf("folder %s: %w", sampleLibraryFolder, err)
	}
	var ids []int64
	for i, f := range lib.folders {
		// The selected file is one of the worksheets folder's files; the rest are from before.
		before := f.files
		if i == 0 {
			before--
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_library_folders (owner_id, parent_id, section, name, color, badge, files_brought_forward, created_at)
			VALUES ($1, $2, 'mine', $3, $4, $5, $6, '2026-09-01 09:00+03'::timestamptz + make_interval(mins => $7)) RETURNING id`,
			owner, top, f.name, f.color, f.badge, before, i+1).Scan(&id); err != nil {
			return 0, nil, fmt.Errorf("folder %s: %w", f.name, err)
		}
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return 0, nil, errors.New("the library sample has no folders")
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_last_folder (user_id, folder_id) VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET folder_id = EXCLUDED.folder_id, at = now()`, owner, top); err != nil {
		return 0, nil, err
	}
	return top, ids, nil
}

func storeLibraryFile(ctx context.Context, tx pgx.Tx, blobs media.Blobs, owner int64, f libFileSeed, folder int64) (string, error) {
	data, err := placeholderFile(f.name, f.mime)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(data)
	key := teacherLibraryBlobDir + hex.EncodeToString(sum[:16])
	if err := blobs.Put(ctx, key, data); err != nil {
		return "", fmt.Errorf("store %s: %w", f.name, err)
	}
	thumb := ""
	if f.thumb != "" {
		thumb = teacherLibraryThumbs + path.Base(f.thumb)
	}
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		  visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		  vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, uploaded_by_id,
		  thumbnail, duration_seconds)
		VALUES (gen_random_uuid(), $1, '', $2, 'teacher', '', 'private', 'published', '', '', '', $4, '', 'none', 'en', 1, false,
		  $7, $7, $7, $3, NULLIF($5, ''), NULLIF($6, 0))
		RETURNING id::text`, f.title, f.contentType, owner, f.mime, thumb, f.duration, f.at).Scan(&id); err != nil {
		return "", fmt.Errorf("file %s: %w", f.name, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, created_at, file_name)
		VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`, id, f.mime, f.size, hex.EncodeToString(sum[:]), key, owner, f.at, f.name); err != nil {
		return "", fmt.Errorf("file %s: %w", f.name, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_folder_items (folder_id, item_id, added_at) VALUES ($1, $2::uuid, $3)`, folder, id, f.at); err != nil {
		return "", fmt.Errorf("file %s in its folder: %w", f.name, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_item_details (item_id, subject, level, tags, preview_lines) VALUES ($1::uuid, $2, $3, '{}', '{}')`,
		id, f.subject, f.level); err != nil {
		return "", fmt.Errorf("the details of %s: %w", f.name, err)
	}
	return id, nil
}

// storeSelectedFile gives the selected file its details and sharing, and makes it the one the teacher opened last.
func storeSelectedFile(ctx context.Context, tx pgx.Tx, owner int64, id string, lib teacherLibrarySeed, colleagues map[string]int64) error {
	sel := lib.selected
	if _, err := tx.Exec(ctx, `UPDATE resources_contentitem SET description = $2 WHERE id = $1::uuid`, id, sel.description); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE teacher_library_item_details SET tags = $2, preview_lines = $3 WHERE item_id = $1::uuid`,
		id, sel.tags, sel.preview); err != nil {
		return fmt.Errorf("the selected file's details: %w", err)
	}
	for i, k := range lib.sharedWith {
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_item_shares (item_id, user_id, shared_by, shared_at)
			VALUES ($1::uuid, $2, $3, $4::timestamptz + make_interval(mins => $5))`, id, colleagues[k], owner, sel.at, i+1); err != nil {
			return fmt.Errorf("share the selected file: %w", err)
		}
	}
	_, err := tx.Exec(ctx, `INSERT INTO teacher_library_activity (item_id, user_id, kind) VALUES ($1::uuid, $2, 'open')`, id, owner)
	return err
}

func storeLibraryCollections(ctx context.Context, tx pgx.Tx, owner int64, lib teacherLibrarySeed, colleagues map[string]int64) error {
	for i, c := range lib.collections {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_library_collections (owner_id, title, icon, color, resources_brought_forward, created_at)
			VALUES ($1, $2, $3, $4, $5, '2026-09-01 09:00+03'::timestamptz + make_interval(mins => $6)) RETURNING id`,
			owner, c.title, c.icon, c.color, c.resources, i).Scan(&id); err != nil {
			return fmt.Errorf("collection %s: %w", c.title, err)
		}
		members := []int64{owner}
		for _, k := range c.members {
			members = append(members, colleagues[k])
		}
		for j, m := range members {
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_collection_members (collection_id, user_id, joined_at)
				VALUES ($1, $2, '2026-09-01 09:00+03'::timestamptz + make_interval(mins => $3))`, id, m, j); err != nil {
				return fmt.Errorf("collection %s's members: %w", c.title, err)
			}
		}
	}
	return nil
}

// storeLibraryDownloads gives the popular files downloads by colleagues, most to the first.
func storeLibraryDownloads(ctx context.Context, tx pgx.Tx, lib teacherLibrarySeed, items map[string]string, colleagues map[string]int64) error {
	for i, name := range lib.popular {
		for n := 0; n < len(lib.popular)-i; n++ {
			who := colleagues[lib.colleagues[n%len(lib.colleagues)]]
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_library_activity (item_id, user_id, kind, at)
				VALUES ($1::uuid, $2, 'download', '2026-10-13 10:00+03'::timestamptz + make_interval(mins => $3))`, items[name], who, n); err != nil {
				return fmt.Errorf("downloads of %s: %w", name, err)
			}
		}
	}
	return nil
}

// libraryCategory is the tile a sample file counts under, as the library sorts them.
func libraryCategory(contentType string) string {
	switch contentType {
	case "worksheet":
		return "worksheets"
	case "mock_exam":
		return "past-papers"
	case "slides":
		return "slides"
	case "video":
		return "videos"
	}
	return "docs"
}

// storeLibraryBroughtForward keeps what the sample counts beyond the records seeded here.
func storeLibraryBroughtForward(ctx context.Context, tx pgx.Tx, owner int64, lib teacherLibrarySeed) error {
	all := append([]libFileSeed{lib.selected.libFileSeed}, lib.files...)
	forward := map[string]int64{"library_storage_bytes": lib.storage}
	seeded := map[string]int64{}
	for _, f := range all {
		forward["library_storage_bytes"] -= f.size
		seeded[libraryCategory(f.contentType)]++
	}
	var tiles int64
	for _, c := range []string{"worksheets", "past-papers", "slides", "videos", "docs"} {
		forward["library_files:"+c] = lib.categories[c] - seeded[c]
		tiles += lib.categories[c]
	}
	// The sample's "All Resources" counts more than its tiles add up to: the rest are other files.
	forward["library_files:other"] = lib.categories["all"] - tiles
	folders := map[string]int64{"mine": int64(len(lib.folders)) + 1, "collections": int64(len(lib.collections))}
	for id, n := range lib.sections {
		if id != "favorites" {
			forward["library_folders:"+id] = n - folders[id]
		}
	}
	for m, n := range forward {
		if n < 0 {
			return fmt.Errorf("the library sample counts less (%s) than its own records", m)
		}
		if n == 0 {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_brought_forward (teacher_id, measure, period, amount) VALUES ($1, $2, 'all', $3)`, owner, m, n); err != nil {
			return fmt.Errorf("bring forward %s: %w", m, err)
		}
	}
	return nil
}
