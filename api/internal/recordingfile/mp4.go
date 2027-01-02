package recordingfile

import (
	"encoding/binary"
	"fmt"
	"io"
	"math"
)

const (
	boxHeader = 8
	// maxMovie caps the part of a film that describes it, which is read whole. Hours of film need a few megabytes.
	maxMovie = 64 << 20
	maxHours = 24
)

// plays are the ways of packing pictures that phones and browsers can all unpack. An iPhone's own "High Efficiency"
// (hvc1) is not one: many Android phones and computers show it black.
var plays = map[string]bool{"avc1": true, "avc3": true}

// box is one part of an MP4 or MOV film: its kind, and where what it holds begins and ends.
type box struct {
	kind       string
	begin, end int64
}

// boxAt reads the box that begins at a place in a film that ends at end.
func boxAt(r io.ReaderAt, at, end int64) (box, error) {
	head := make([]byte, 2*boxHeader)
	if at+boxHeader > end {
		return box{}, ErrNotFilm
	}
	n, err := r.ReadAt(head, at)
	if n < boxHeader {
		return box{}, fmt.Errorf("%w: %v", ErrNotFilm, err)
	}
	b := box{kind: string(head[4:8]), begin: at + boxHeader}
	size := int64(binary.BigEndian.Uint32(head))
	switch {
	case size == 0: // the rest of the film
		size = end - at
	case size == 1: // the size is too large for its usual place
		if n < len(head) {
			return box{}, ErrNotFilm
		}
		long := binary.BigEndian.Uint64(head[boxHeader:])
		if long > math.MaxInt64 {
			return box{}, ErrNotFilm
		}
		size, b.begin = int64(long), at+2*boxHeader
	}
	b.end = at + size
	if b.end < b.begin || size > end-at {
		return box{}, ErrNotFilm
	}
	return b, nil
}

// within gives the first box of a kind inside another, or false.
func within(r io.ReaderAt, in box, kind string) (box, bool, error) {
	for at := in.begin; at < in.end; {
		b, err := boxAt(r, at, in.end)
		if err != nil {
			return box{}, false, err
		}
		if b.kind == kind {
			return b, true, nil
		}
		at = b.end
	}
	return box{}, false, nil
}

// bytesAt reads n bytes of a box from a place in it.
func bytesAt(r io.ReaderAt, b box, from, n int64) ([]byte, error) {
	if b.begin+from+n > b.end {
		return nil, ErrNotFilm
	}
	out := make([]byte, n)
	if _, err := r.ReadAt(out, b.begin+from); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrNotFilm, err)
	}
	return out, nil
}

// length reads how long a film runs, in whole seconds, and refuses one that many devices cannot play.
func length(r io.ReaderAt, size int64) (int32, error) {
	film := box{end: size}
	if first, err := boxAt(r, 0, size); err != nil || (first.kind != "ftyp" && first.kind != "wide" && first.kind != "moov" && first.kind != "mdat") {
		return 0, ErrNotFilm
	}
	movie, found, err := within(r, film, "moov")
	if err != nil {
		return 0, err
	}
	if !found || movie.end-movie.begin > maxMovie {
		return 0, ErrNotFilm
	}
	if err := playable(r, movie); err != nil {
		return 0, err
	}
	head, found, err := within(r, movie, "mvhd")
	if err != nil || !found {
		return 0, ErrNotFilm
	}
	units, scale, err := clock(r, head)
	if err != nil {
		return 0, err
	}
	if units == 0 {
		if units, err = inPieces(r, movie); err != nil {
			return 0, err
		}
	}
	if scale == 0 || units == 0 || units == math.MaxUint32 || units == math.MaxUint64 || units/uint64(scale) > maxHours*3600 {
		return 0, ErrNoLength
	}
	return int32(max(1, units/uint64(scale))), nil // at most a day, so it fits
}

// clock reads how many units a film runs for, and how many units a second has.
func clock(r io.ReaderAt, head box) (units uint64, scale uint32, err error) {
	version, err := bytesAt(r, head, 0, 1)
	if err != nil {
		return 0, 0, err
	}
	if version[0] == 1 {
		b, err := bytesAt(r, head, 20, 12)
		if err != nil {
			return 0, 0, err
		}
		return binary.BigEndian.Uint64(b[4:]), binary.BigEndian.Uint32(b), nil
	}
	b, err := bytesAt(r, head, 12, 8)
	if err != nil {
		return 0, 0, err
	}
	return uint64(binary.BigEndian.Uint32(b[4:])), binary.BigEndian.Uint32(b), nil
}

// inPieces reads the length of a film written piece by piece, which its beginning could not know: it says so in a part
// of its own, where the program that wrote it came back to fill that in.
func inPieces(r io.ReaderAt, movie box) (uint64, error) {
	pieces, found, err := within(r, movie, "mvex")
	if err != nil || !found {
		return 0, err
	}
	head, found, err := within(r, pieces, "mehd")
	if err != nil || !found {
		return 0, err
	}
	b, err := bytesAt(r, head, 0, 8)
	if err != nil {
		return 0, err
	}
	if b[0] == 1 {
		if b, err = bytesAt(r, head, 4, 8); err != nil {
			return 0, err
		}
		return binary.BigEndian.Uint64(b), nil
	}
	return uint64(binary.BigEndian.Uint32(b[4:])), nil
}

// playable looks through a film's tracks for its pictures. A film without any is a sound file.
func playable(r io.ReaderAt, movie box) error {
	for at := movie.begin; at < movie.end; {
		track, err := boxAt(r, at, movie.end)
		if err != nil {
			return err
		}
		at = track.end
		if track.kind != "trak" {
			continue
		}
		how, err := packing(r, track)
		if err != nil {
			return err
		}
		if how == "" {
			continue
		}
		if !plays[how] {
			return ErrCodec
		}
		return nil
	}
	return ErrNotFilm
}

// packing is how a track's pictures are packed, or nothing for a track of sound or anything else.
func packing(r io.ReaderAt, track box) (string, error) {
	media, found, err := within(r, track, "mdia")
	if err != nil || !found {
		return "", err
	}
	kind, found, err := within(r, media, "hdlr")
	if err != nil || !found {
		return "", err
	}
	what, err := bytesAt(r, kind, 8, 4)
	if err != nil || string(what) != "vide" {
		return "", err
	}
	in := media
	for _, next := range []string{"minf", "stbl", "stsd"} {
		if in, found, err = within(r, in, next); err != nil || !found {
			return "", err
		}
	}
	first, err := bytesAt(r, in, 12, 4)
	return string(first), err
}
