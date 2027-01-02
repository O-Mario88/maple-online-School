package testkit

import (
	"bytes"
	"encoding/binary"
)

// FilmPart is one box of an MP4 film: its kind, and what it holds.
func FilmPart(kind string, holds ...[]byte) []byte {
	in := bytes.Join(holds, nil)
	return append(append(binary.BigEndian.AppendUint32(nil, uint32(len(in)+8)), kind...), in...)
}

// FilmNumbers writes numbers as a film does.
func FilmNumbers(values ...uint32) []byte {
	var out []byte
	for _, v := range values {
		out = binary.BigEndian.AppendUint32(out, v)
	}
	return out
}

// FilmTrack is a track of pictures ("vide") or sound ("soun"), packed in some way, such as avc1.
func FilmTrack(handler, packed string) []byte {
	return FilmPart("trak", FilmPart("mdia", FilmPart("hdlr", FilmNumbers(0, 0), []byte(handler), make([]byte, 12)),
		FilmPart("minf", FilmPart("stbl", FilmPart("stsd", FilmNumbers(0, 1), FilmPart(packed, make([]byte, 70)))))))
}

// Film is a made-up film of some seconds, as a phone writes one: its description after its pictures.
func Film(seconds uint32, tracks ...[]byte) []byte {
	head := FilmPart("mvhd", FilmNumbers(0, 0, 0, 600, seconds*600), make([]byte, 80))
	return bytes.Join([][]byte{FilmPart("ftyp", []byte("isom"), FilmNumbers(0)), FilmPart("mdat", make([]byte, 5000)), FilmPart("moov", append([][]byte{head}, tracks...)...)}, nil)
}
