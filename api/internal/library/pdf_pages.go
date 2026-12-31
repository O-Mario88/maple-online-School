package library

import (
	"bytes"
	"compress/zlib"
	"io"
	"regexp"
	"strconv"
)

// How many pages a PDF has, so that Maple can tell how much of a book a learner has read without taking the reader's
// word for it. A PDF keeps its pages in a tree whose root says how many there are (/Type /Pages … /Count n). The tree is
// written in the file as it is or, in newer files, inside compressed object streams.

var (
	objectStart  = []byte(" obj")
	objectEnd    = []byte("endobj")
	streamStart  = []byte("stream")
	streamEnd    = []byte("endstream")
	pageTree     = regexp.MustCompile(`/Type\s*/Pages\b`)
	pageCount    = regexp.MustCompile(`/Count\s+(\d{1,6})\b`)
	objectStream = regexp.MustCompile(`/Type\s*/ObjStm\b`)
)

// maxObjectStream is the most of one compressed object stream that is read: far past any page tree, and a limit on
// what a hostile file can make the server unpack.
const maxObjectStream = 32 << 20

// pdfPages counts a PDF's pages, or answers 0 when it can't tell (an encrypted or damaged file).
func pdfPages(data []byte) int {
	most := 0
	for rest := data; ; {
		at := bytes.Index(rest, objectStart)
		if at < 0 {
			return most
		}
		rest = rest[at+len(objectStart):]
		end := bytes.Index(rest, objectEnd)
		if end < 0 {
			end = len(rest)
		}
		most = max(most, countIn(rest[:end]))
		rest = rest[end:]
	}
}

// countIn is the page count one object holds: its own, or those of the objects packed inside it.
func countIn(object []byte) int {
	head, body, packed := bytes.Cut(object, streamStart)
	if !packed {
		return treeCount(object)
	}
	if !objectStream.Match(head) {
		return 0
	}
	body = bytes.TrimLeft(body, "\r\n")
	if end := bytes.LastIndex(body, streamEnd); end >= 0 {
		body = body[:end]
	}
	z, err := zlib.NewReader(bytes.NewReader(body))
	if err != nil {
		return treeCount(body)
	}
	defer z.Close()
	// What was unpacked before a fault is still worth reading.
	open, _ := io.ReadAll(io.LimitReader(z, maxObjectStream))
	return treeCount(open)
}

// treeCount is the largest count beside a page tree: the root's, because each branch counts only its own pages.
func treeCount(text []byte) int {
	most := 0
	for _, at := range pageTree.FindAllIndex(text, -1) {
		if m := pageCount.FindSubmatch(dictionary(text, at[0])); m != nil {
			if n, err := strconv.Atoi(string(m[1])); err == nil {
				most = max(most, n)
			}
		}
	}
	return most
}

// dictionary is the << … >> around a place in the text, or the rest of the text when it isn't closed.
func dictionary(text []byte, at int) []byte {
	start, depth := 0, 0
	for i := at; i > 0; i-- {
		switch {
		case text[i] == '>' && text[i-1] == '>':
			depth++
			i--
		case text[i] == '<' && text[i-1] == '<':
			if depth == 0 {
				start = i - 1
				i = 0
				break
			}
			depth--
			i--
		}
	}
	depth = 0
	for i := start; i+1 < len(text); i++ {
		switch {
		case text[i] == '<' && text[i+1] == '<':
			depth++
			i++
		case text[i] == '>' && text[i+1] == '>':
			depth--
			i++
			if depth <= 0 {
				return text[start : i+1]
			}
		}
	}
	return text[start:]
}
