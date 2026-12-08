package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's certificate check (publicPages.credential, /verify), stored as a certificate the design learner
// holds (certificates). A check names the holder from their account, so it shows the design learner's name, not
// the sample's; the sample's signature line isn't stored, as Maple signs nothing yet.

// sampleIssued is how the sample writes a date ("14 Aug 2026").
const sampleIssued = "2 Jan 2006"

// The certificate IDs Maple prints, as the table holds them.
var certificateCode = regexp.MustCompile(`^[A-Z0-9][A-Z0-9-]{3,31}$`)

type sampleCertificateRow struct {
	Code         string
	Title        string
	Issuer       string
	IssuedOn     time.Time
	Competencies []string
}

func sampleCertificate(pages pagesExport) (sampleCertificateRow, error) {
	var public struct {
		Credential *struct {
			ID           string   `json:"id"`
			Title        string   `json:"title"`
			Issuer       string   `json:"issuer"`
			Issued       string   `json:"issued"`
			Competencies []string `json:"competencies"`
		} `json:"credential"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return sampleCertificateRow{}, fmt.Errorf("the sample's public pages: %w", err)
	}
	c := public.Credential
	if c == nil {
		return sampleCertificateRow{}, errors.New("the sample has no certificate (publicPages.credential)")
	}
	if !certificateCode.MatchString(c.ID) {
		return sampleCertificateRow{}, fmt.Errorf("the sample certificate's ID %q isn't one Maple prints", c.ID)
	}
	issued, err := time.Parse(sampleIssued, c.Issued)
	if err != nil {
		return sampleCertificateRow{}, fmt.Errorf("the sample certificate's date %q: %w", c.Issued, err)
	}
	return sampleCertificateRow{Code: c.ID, Title: c.Title, Issuer: c.Issuer, IssuedOn: issued, Competencies: c.Competencies}, nil
}

// seedCertificate stores the sample's certificate as the design learner's, replacing an earlier run's.
func seedCertificate(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, learnerEmail string) (string, error) {
	c, err := sampleCertificate(pages)
	if err != nil {
		return "", err
	}
	tag, err := pool.Exec(ctx, `
		INSERT INTO certificates (code, holder_id, title, issuer, issued_on, competencies)
		SELECT $1, id, $2, $3, $4, $5 FROM accounts_user WHERE email = $6
		ON CONFLICT (code) DO UPDATE SET holder_id = EXCLUDED.holder_id, title = EXCLUDED.title, issuer = EXCLUDED.issuer,
		  issued_on = EXCLUDED.issued_on, competencies = EXCLUDED.competencies, withdrawn_at = NULL`,
		c.Code, c.Title, c.Issuer, c.IssuedOn, c.Competencies, learnerEmail)
	if err != nil {
		return "", fmt.Errorf("the sample certificate: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return "", fmt.Errorf("no design learner %s for the sample certificate", learnerEmail)
	}
	return c.Code, nil
}
