package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

type familyExtrasExport struct {
	Approvals []struct {
		ID        string `json:"id"`
		Item      string `json:"item"`
		Child     string `json:"child"`
		Requested string `json:"requested"`
		Teacher   string `json:"teacher"`
		Verified  bool   `json:"verified"`
		Rating    any    `json:"rating"`
		PriceUGX  int64  `json:"priceUGX"`
	} `json:"approvals"`
	OfficeHours []struct {
		Slot    string `json:"slot"`
		Teacher string `json:"teacher"`
		Place   string `json:"place"`
	} `json:"officeHours"`
	AttendanceFeed []struct {
		Day    string `json:"day"`
		Detail string `json:"detail"`
		Status string `json:"status"`
	} `json:"attendanceFeed"`
}

type linkedChildRow struct {
	ID       int64
	FullName string
}

func seedFamilyExtras(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, parentEmail string) (int, int, error) {
	raw, ok := exported.Pages["family"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export missing family page")
	}
	var fam familyExtrasExport
	if err := json.Unmarshal(raw, &fam); err != nil {
		return 0, 0, fmt.Errorf("parse family extras: %w", err)
	}
	var parentID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, parentEmail).Scan(&parentID); err != nil {
		return 0, 0, fmt.Errorf("find parent %s: %w", parentEmail, err)
	}

	// Resolve real approved linked children from parent_portal_parentstudentlink.
	rows, err := pool.Query(ctx, `
		SELECT su.id, su.full_name
		  FROM parent_portal_parentstudentlink l
		  JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		  JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		  JOIN accounts_user su ON su.id = sp.user_id
		 WHERE pp.user_id = $1 AND l.consent_status = 'approved'
		 ORDER BY l.id ASC`, parentID)
	if err != nil {
		return 0, 0, fmt.Errorf("load linked children for %s: %w", parentEmail, err)
	}
	var children []linkedChildRow
	for rows.Next() {
		var c linkedChildRow
		if err := rows.Scan(&c.ID, &c.FullName); err != nil {
			rows.Close()
			return 0, 0, err
		}
		children = append(children, c)
	}
	rows.Close()
	if len(children) == 0 {
		return 0, 0, fmt.Errorf("parent %s has no approved linked children", parentEmail)
	}

	matchChild := func(label string) int64 {
		needle := strings.ToLower(strings.TrimSpace(label))
		for _, c := range children {
			full := strings.ToLower(strings.TrimSpace(c.FullName))
			if full == needle || (needle != "" && strings.HasPrefix(full, needle)) {
				return c.ID
			}
		}
		return children[0].ID
	}

	approvalsAndHours := 0
	for _, a := range fam.Approvals {
		rating := fmt.Sprint(a.Rating)
		childID := matchChild(a.Child)
		if _, err := pool.Exec(ctx, `
			INSERT INTO family_booking_approvals
			    (parent_user_id, child_user_id, ref_key, item_title, requested_label, teacher_name, verified, rating_label, price_ugx, status)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
			ON CONFLICT (parent_user_id, ref_key) DO UPDATE SET
			    child_user_id = EXCLUDED.child_user_id,
			    item_title = EXCLUDED.item_title,
			    requested_label = EXCLUDED.requested_label,
			    teacher_name = EXCLUDED.teacher_name,
			    verified = EXCLUDED.verified,
			    rating_label = EXCLUDED.rating_label,
			    price_ugx = EXCLUDED.price_ugx`,
			parentID, childID, a.ID, a.Item, a.Requested, a.Teacher, a.Verified, rating, a.PriceUGX); err != nil {
			return 0, 0, err
		}
		approvalsAndHours++
	}
	for _, o := range fam.OfficeHours {
		if _, err := pool.Exec(ctx, `
			INSERT INTO family_office_hours (parent_user_id, slot_label, teacher_name, place_label, booked)
			VALUES ($1, $2, $3, $4, false)
			ON CONFLICT (parent_user_id, slot_label, teacher_name) DO UPDATE SET
			    place_label = EXCLUDED.place_label`,
			parentID, o.Slot, o.Teacher, o.Place); err != nil {
			return 0, 0, err
		}
		approvalsAndHours++
	}

	attCount := 0
	for _, child := range children {
		for idx, d := range fam.AttendanceFeed {
			if _, err := pool.Exec(ctx, `
				INSERT INTO family_attendance_records
				    (parent_user_id, child_user_id, day_label, detail, status, sort_order)
				VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (parent_user_id, child_user_id, day_label) DO UPDATE SET
				    detail = EXCLUDED.detail,
				    status = EXCLUDED.status,
				    sort_order = EXCLUDED.sort_order`,
				parentID, child.ID, d.Day, d.Detail, d.Status, idx+1); err != nil {
				return 0, 0, err
			}
			attCount++
		}
	}
	return approvalsAndHours, attCount, nil
}
