package workfiles

import (
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"
)

const maxName = 120

// SafeName is a sender's name for a file made safe to keep and show.
func SafeName(name string) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`/\"<>:|?*`, r) {
			return -1
		}
		return r
	}, filepath.Base(strings.ReplaceAll(name, `\`, "/")))
	if name = strings.TrimSpace(name); name == "" || name == "." {
		return "file"
	}
	if runes := []rune(name); len(runes) > maxName {
		ext := []rune(filepath.Ext(name))
		if len(ext) > maxName/4 {
			ext = nil
		}
		name = string(runes[:maxName-len(ext)]) + string(ext)
	}
	return name
}

// Serve sends a private file: drawn by the browser only when it is a picture, a recording or a PDF, otherwise
// downloaded. It is a learner's or a teacher's own work, so no copy stays on a device other people use.
func Serve(w http.ResponseWriter, name, contentType string, data []byte) {
	how := "attachment"
	if opensInPage(contentType) {
		how = "inline"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(how, map[string]string{"filename": name}))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	_, _ = w.Write(data)
}
