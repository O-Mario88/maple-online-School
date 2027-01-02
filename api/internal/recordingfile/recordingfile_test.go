package recordingfile

import (
	"bytes"
	"errors"
	"os"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestAFilmIsKeptWithTheLengthItReallyHas(t *testing.T) {
	dir := t.TempDir()
	kept, err := Keep(dir, bytes.NewReader(testkit.Film(2712, testkit.FilmTrack("soun", "mp4a"), testkit.FilmTrack("vide", "avc1"))), MaxUpload)
	if err != nil || kept.Seconds != 2712 || !IsName(kept.Name) || len(kept.SHA256) != 64 {
		t.Fatalf("kept = %+v, %v", kept, err)
	}
	if found, _ := os.ReadDir(dir); len(found) != 1 || found[0].Name() != kept.Name {
		t.Errorf("the folder = %v", found)
	}
	Remove(dir, "../"+kept.Name)
	Remove(dir, kept.Name)
	if found, _ := os.ReadDir(dir); len(found) != 0 {
		t.Errorf("after it was taken away = %v", found)
	}
}

func TestAFilmWrittenInPiecesSaysItsLengthInItsOwnPlace(t *testing.T) {
	head := testkit.FilmPart("mvhd", testkit.FilmNumbers(0, 0, 0, 1000, 0), make([]byte, 80))
	whole := bytes.Join([][]byte{testkit.FilmPart("ftyp", []byte("isom")), testkit.FilmPart("moov", head, testkit.FilmTrack("vide", "avc1"), testkit.FilmPart("mvex", testkit.FilmPart("mehd", testkit.FilmNumbers(0, 61500))))}, nil)
	if got, err := length(bytes.NewReader(whole), int64(len(whole))); err != nil || got != 61 {
		t.Errorf("length = %d, %v", got, err)
	}
}

func TestWhatIsNotAFilmEveryDevicePlaysIsRefusedAndNotKept(t *testing.T) {
	good := testkit.Film(60, testkit.FilmTrack("vide", "avc1"))
	huge := append(testkit.FilmPart("ftyp", []byte("isom")), append(testkit.FilmNumbers(1), append([]byte("moov"), 0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff)...)...)
	for name, c := range map[string]struct {
		file  []byte
		limit int64
		want  error
	}{
		"words":                          {[]byte("These are only some words, in a file named class.mp4."), MaxUpload, ErrNotFilm},
		"nothing":                        {nil, MaxUpload, ErrNotFilm},
		"a WebM film":                    {append([]byte{0x1a, 0x45, 0xdf, 0xa3}, make([]byte, 200)...), MaxUpload, ErrNotFilm},
		"sound alone":                    {testkit.Film(60, testkit.FilmTrack("soun", "mp4a")), MaxUpload, ErrNotFilm},
		"an iPhone's High Efficiency":    {testkit.Film(60, testkit.FilmTrack("vide", "hvc1")), MaxUpload, ErrCodec},
		"no length":                      {testkit.Film(0, testkit.FilmTrack("vide", "avc1")), MaxUpload, ErrNoLength},
		"a film cut off while sending":   {good[:len(good)-40], MaxUpload, ErrNotFilm},
		"a part that claims to be huge":  {huge, MaxUpload, ErrNotFilm},
		"larger than Maple takes":        {good, 1000, ErrTooLarge},
		"two days, which no class lasts": {testkit.Film(2*24*3600, testkit.FilmTrack("vide", "avc1")), MaxUpload, ErrNoLength},
	} {
		dir := t.TempDir()
		if _, err := Keep(dir, bytes.NewReader(c.file), c.limit); !errors.Is(err, c.want) {
			t.Errorf("%s: %v, want %v", name, err, c.want)
		}
		if left, _ := os.ReadDir(dir); len(left) != 0 {
			t.Errorf("%s: left behind %v", name, left)
		}
	}
}
