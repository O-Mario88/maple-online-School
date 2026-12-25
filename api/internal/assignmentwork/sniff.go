package assignmentwork

import (
	"bytes"
	"net/http"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

const plainText = "text/plain; charset=utf-8"

// office are the documents that are zip files inside, by the ending that tells them apart.
var office = map[string]string{
	".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	".odt":  "application/vnd.oasis.opendocument.text",
}

var oldOffice = map[string]string{".doc": "application/msword", ".xls": "application/vnd.ms-excel", ".ppt": "application/vnd.ms-powerpoint"}

// written are the endings of files read as plain text, whatever they hold.
var written = map[string]bool{".txt": true, ".csv": true, ".md": true, ".py": true, ".js": true, ".java": true, ".c": true, ".cpp": true}

// known are the kinds told from a file's own first bytes. Phones record sound into the same boxes as film.
var known = map[string]string{
	"image/jpeg": "image/jpeg", "image/png": "image/png", "image/webp": "image/webp", "application/pdf": "application/pdf",
	"video/webm": "audio/webm", "video/mp4": "audio/mp4", "audio/mp4": "audio/mp4", "audio/mpeg": "audio/mpeg",
	"application/ogg": "audio/ogg", "audio/wave": "audio/wav",
}

var oleMark = []byte("\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1")

// sniff is the kind of file data is, told by what it holds and never by what the sender says; "" when it isn't one a
// learner can hand in.
func sniff(data []byte, name string) string {
	ext := strings.ToLower(filepath.Ext(name))
	if written[ext] && utf8.Valid(data) && bytes.IndexByte(data, 0) < 0 {
		return plainText
	}
	detected, _, _ := strings.Cut(http.DetectContentType(data), ";")
	switch {
	case known[detected] != "":
		return known[detected]
	case detected == "application/zip":
		return office[ext]
	case bytes.HasPrefix(data, oleMark):
		return oldOffice[ext]
	case bytes.HasPrefix(data, []byte("\x00\x00\x00")) && len(data) > 11 && string(data[4:8]) == "ftyp" && strings.HasPrefix(string(data[8:11]), "M4A"):
		return "audio/mp4"
	}
	return ""
}

// opensInPage says whether a browser may draw the file itself; anything else is only ever downloaded.
func opensInPage(contentType string) bool {
	return strings.HasPrefix(contentType, "image/") || strings.HasPrefix(contentType, "audio/") || contentType == "application/pdf"
}
