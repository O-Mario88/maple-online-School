package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// The design teacher's verification (Teach › Verification): an application to teach that is still a draft,
// with the documents the sample's Verification Status shows as uploaded, at the times it gives. A document's
// bytes are a placeholder PDF that says it is not a real document: the sample has no files, and the local
// database must never hold anything that looks like a real person's identity document.

// verificationKinds maps a Verification Status step to the kind of document it waits for, and the file name
// the design gives that upload.
var verificationKinds = map[string]struct{ kind, fileName string }{
	"Identity Verification":   {"government_id", "National_ID_Front_Back.pdf"},
	"Academic Qualifications": {"academic", "BSc_Education_Makerere.pdf"},
	"Teaching Credentials":    {"teaching_license", "MoES_Teaching_License_2026.pdf"},
}

const uploadedPrefix = "Document uploaded • "

type verificationDocSeed struct {
	step       string
	kind       string
	fileName   string
	uploadedAt time.Time
}

// teacherVerificationFromExport is the documents the sample shows as uploaded, in its order.
func teacherVerificationFromExport(raw json.RawMessage) ([]verificationDocSeed, error) {
	var sample struct {
		StatusItems []struct {
			Title    string `json:"title"`
			Subtitle string `json:"subtitle"`
			Done     bool   `json:"done"`
		} `json:"statusItems"`
	}
	if err := json.Unmarshal(raw, &sample); err != nil {
		return nil, fmt.Errorf("sample verification: %w", err)
	}
	var out []verificationDocSeed
	for _, item := range sample.StatusItems {
		doc, ok := verificationKinds[item.Title]
		if !ok || !item.Done {
			continue
		}
		label, found := strings.CutPrefix(item.Subtitle, uploadedPrefix)
		if !found {
			return nil, fmt.Errorf("sample verification step %q is done but gives no upload time", item.Title)
		}
		at, err := time.ParseInLocation("2 Jan 2006, 3:04 PM", strings.TrimSpace(label), kampala)
		if err != nil {
			return nil, fmt.Errorf("sample verification step %q upload time: %w", item.Title, err)
		}
		out = append(out, verificationDocSeed{step: item.Title, kind: doc.kind, fileName: doc.fileName, uploadedAt: at})
	}
	return out, nil
}

// placeholderDocument is a one-page PDF that says what it stands in for and that it is not a real document.
func placeholderDocument(step string) []byte {
	text := "Maple design sample: " + step + ". Not a real document."
	stream := "BT /F1 14 Tf 72 720 Td (" + text + ") Tj ET"
	objects := []string{
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		"<< /Length " + strconv.Itoa(len(stream)) + " >>\nstream\n" + stream + "\nendstream",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	}
	var b strings.Builder
	b.WriteString("%PDF-1.4\n")
	offsets := make([]int, len(objects))
	for i, obj := range objects {
		offsets[i] = b.Len()
		fmt.Fprintf(&b, "%d 0 obj\n%s\nendobj\n", i+1, obj)
	}
	xref := b.Len()
	fmt.Fprintf(&b, "xref\n0 %d\n0000000000 65535 f \n", len(objects)+1)
	for _, off := range offsets {
		fmt.Fprintf(&b, "%010d 00000 n \n", off)
	}
	fmt.Fprintf(&b, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(objects)+1, xref)
	return []byte(b.String())
}

// seedTeacherVerification puts the design teacher's application back as the sample has it: a draft whose
// documents are exactly the sample's uploads. Their answers are kept.
func seedTeacherVerification(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, blobs media.Blobs, teacherEmail string) (int, error) {
	var teacher struct {
		Verification json.RawMessage `json:"verificationKyc"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.Verification) == 0 {
		return 0, fmt.Errorf("the export has no sample verification: %v", err)
	}
	docs, err := teacherVerificationFromExport(teacher.Verification)
	if err != nil {
		return 0, err
	}
	var stale []string
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var user int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&user); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO teacher_applications (user_id) VALUES ($1)
			ON CONFLICT (user_id) DO UPDATE SET status = 'draft', submitted_at = NULL, decided_at = NULL,
			    decided_by = NULL, decline_reason = '', updated_at = now()`, user); err != nil {
			return fmt.Errorf("design teacher's application: %w", err)
		}
		rows, err := tx.Query(ctx, `DELETE FROM teacher_application_documents WHERE user_id = $1 RETURNING storage_key`, user)
		if err != nil {
			return fmt.Errorf("clear the design teacher's documents: %w", err)
		}
		removed, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return fmt.Errorf("clear the design teacher's documents: %w", err)
		}
		kept := map[string]bool{}
		for _, d := range docs {
			data := placeholderDocument(d.step)
			sum := sha256.Sum256(data)
			key := fmt.Sprintf("teacher-applications/design/%d-%s.pdf", user, d.kind)
			if err := blobs.Put(ctx, key, data); err != nil {
				return fmt.Errorf("store the %s placeholder: %w", d.kind, err)
			}
			kept[key] = true
			if _, err := tx.Exec(ctx, `
				INSERT INTO teacher_application_documents (user_id, kind, file_name, content_type, size_bytes, sha256, storage_key, created_at)
				VALUES ($1, $2, $3, 'application/pdf', $4, $5, $6, $7)`,
				user, d.kind, d.fileName, len(data), hex.EncodeToString(sum[:]), key, d.uploadedAt); err != nil {
				return fmt.Errorf("seed the %s document: %w", d.kind, err)
			}
		}
		for _, key := range removed {
			if !kept[key] {
				stale = append(stale, key)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	// The bytes of documents the reseed dropped go once the rows are gone.
	for _, key := range stale {
		if err := blobs.Delete(ctx, key); err != nil {
			return 0, fmt.Errorf("remove a dropped document's file: %w", err)
		}
	}
	return len(docs), nil
}
