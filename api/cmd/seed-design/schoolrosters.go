package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

// School Admin › Roster Manager (schoolAdmin.roster):
// seeds the active CSV staging batch, its reviewable rows, and the recent import history.

type rosterRowSeed struct {
	N      int    `json:"n"`
	First  string `json:"first"`
	Last   string `json:"last"`
	Cls    string `json:"cls"`
	Dob    string `json:"dob"`
	Gender string `json:"gender"`
	Phone  string `json:"phone"`
	Email  string `json:"email"`
	Status string `json:"status"`
}

type rosterRecentSeed struct {
	Name   string `json:"name"`
	When   string `json:"when"`
	Status string `json:"status"`
	Detail string `json:"detail"`
}

type schoolRosterSeed struct {
	File struct {
		Name string `json:"name"`
		Size string `json:"size"`
		Rows int    `json:"rows"`
	} `json:"file"`
	Mapping [][]string `json:"mapping"`
	Summary struct {
		Total      int `json:"total"`
		Ready      int `json:"ready"`
		Review     int `json:"review"`
		Duplicates int `json:"duplicates"`
		Missing    int `json:"missing"`
	} `json:"summary"`
	Rows   []rosterRowSeed    `json:"rows"`
	Recent []rosterRecentSeed `json:"recent"`
}

func schoolRosterFromExport(raw json.RawMessage) (schoolRosterSeed, error) {
	var root struct {
		Roster schoolRosterSeed `json:"roster"`
	}
	if err := json.Unmarshal(raw, &root); err != nil {
		return schoolRosterSeed{}, fmt.Errorf("parse schoolAdmin.roster: %w", err)
	}
	if len(root.Roster.Rows) == 0 {
		return schoolRosterSeed{}, fmt.Errorf("schoolAdmin.roster has no rows")
	}
	return root.Roster, nil
}

func seedSchoolRosters(ctx context.Context, pool *pgxpool.Pool, exported pagesExport) (int, int, error) {
	raw, ok := exported.Pages["schoolAdmin"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no schoolAdmin page")
	}
	data, err := schoolRosterFromExport(raw)
	if err != nil {
		return 0, 0, err
	}

	var instID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM institutions_institution ORDER BY id LIMIT 1`).Scan(&instID); err != nil {
		return 0, 0, fmt.Errorf("find primary institution: %w", err)
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Idempotent reset for this institution's design roster batches.
	if _, err := tx.Exec(ctx, `DELETE FROM school_roster_batches WHERE institution_id = $1`, instID); err != nil {
		return 0, 0, err
	}

	// Count preview rows by status so brought-forward offsets reproduce exact summary figures.
	var readyRows, reviewRows, dupRows int
	for _, r := range data.Rows {
		switch r.Status {
		case "Ready":
			readyRows++
		case "Missing email":
			reviewRows++
		case "Duplicate":
			dupRows++
		}
	}
	readyOffset := maxInt(0, data.Summary.Ready-readyRows)
	reviewOffset := maxInt(0, data.Summary.Review-reviewRows)
	dupOffset := maxInt(0, data.Summary.Duplicates-dupRows)
	mappingJSON, _ := json.Marshal(data.Mapping)

	var stagingID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO school_roster_batches (
			institution_id, audience, file_name, file_size, total_rows,
			ready_offset, review_offset, duplicates_offset, missing_count,
			status, when_label, detail_label, mapping_json
		) VALUES ($1, 'Students', $2, $3, $4, $5, $6, $7, $8, 'Staging', 'Today', '', $9)
		RETURNING id`,
		instID, data.File.Name, data.File.Size, data.Summary.Total,
		readyOffset, reviewOffset, dupOffset, data.Summary.Missing, mappingJSON,
	).Scan(&stagingID); err != nil {
		return 0, 0, fmt.Errorf("insert staging batch: %w", err)
	}

	for idx, r := range data.Rows {
		if _, err := tx.Exec(ctx, `
			INSERT INTO school_roster_rows (
				batch_id, institution_id, row_num, first_name, last_name,
				class_label, dob, gender, parent_phone, parent_email, status, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
			stagingID, instID, r.N, r.First, r.Last, r.Cls, r.Dob, r.Gender, r.Phone, r.Email, r.Status, idx+1,
		); err != nil {
			return 0, 0, fmt.Errorf("insert roster row %d: %w", r.N, err)
		}
	}

	// Insert recent history in reverse order so ORDER BY id DESC shows newest first.
	for i := len(data.Recent) - 1; i >= 0; i-- {
		rec := data.Recent[i]
		status := rec.Status
		if status != "Completed" && status != "Completed (with errors)" {
			status = "Completed"
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO school_roster_batches (
				institution_id, audience, file_name, file_size, total_rows,
				status, when_label, detail_label
			) VALUES ($1, 'Students', $2, '', 0, $3, $4, $5)`,
			instID, rec.Name, status, rec.When, rec.Detail,
		); err != nil {
			return 0, 0, fmt.Errorf("insert recent import: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, err
	}
	return len(data.Rows), len(data.Recent), nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
