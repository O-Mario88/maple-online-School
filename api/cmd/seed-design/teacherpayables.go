package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
)

// The Teacher Payables & Liability Register (commandCenter.platformFinance.commercial): the seven sample teachers
// with their pictures, classes, earnings, payouts, reserves, disputes and holds; the payout batches; the platform's
// figures and its earnings trend. The teachers and batches are stored; the rest of each figure is brought forward
// (maple_brought_forward, page "teacher-payables", period "all"). The sample's today is the last day of its trend's
// last month, and moves to the seed's today.

const (
	sampleTeacherPayablesToday = "2026-10-31"
	sampleBatchDate            = "Jan 2, 2006"
	teacherPhotos              = "teachers/"
	// sampleClassEvery is how many days apart a sample teacher's classes fall, the newest two days ago.
	sampleClassEvery = 7
	sampleClassFirst = 2
	sampleLastPaid   = 3
	millions         = 1_000_000
	sampleMethod     = "mtn"
)

// clearSampleTeacher removes what was stored for a sample teacher before, so the seed can run again.
var clearSampleTeacher = []string{
	`DELETE FROM wallet_entries WHERE user_id = $1`,
	`DELETE FROM teacher_payout_requests WHERE teacher_id = $1`,
	`DELETE FROM teacher_payout_methods WHERE teacher_id = $1`,
	`DELETE FROM teacher_earning_records WHERE teacher_id = $1`,
	`DELETE FROM teacher_payable_entries WHERE teacher_id = $1`,
	`DELETE FROM teacher_payable_accounts WHERE teacher_id = $1`,
}

type sampleTeacherPayables struct {
	Teachers []struct {
		ID       string   `json:"id"`
		Name     string   `json:"name"`
		Subject  string   `json:"subject"`
		Sessions int      `json:"sessions"`
		Earned   int64    `json:"earned"`
		Paid     int64    `json:"paid"`
		Reserve  int64    `json:"reserve"`
		Dispute  int64    `json:"dispute"`
		Hold     string   `json:"hold"`
		Photo    assetRef `json:"photo"`
	} `json:"teachers"`
	Stats []struct {
		Label string `json:"label"`
		Value string `json:"value"`
		Delta string `json:"delta"`
	} `json:"tpStats"`
	Totals struct {
		Teachers int64 `json:"teachers"`
		Awaiting int64 `json:"awaiting"`
		Reserve  int64 `json:"reserve"`
		Dispute  int64 `json:"dispute"`
		Eligible int64 `json:"eligible"`
		Pending  int64 `json:"pending"`
		OnHold   int64 `json:"onHold"`
	} `json:"tpTotals"`
	Trend struct {
		Labels      []string  `json:"labels"`
		Earnings    []float64 `json:"earnings"`
		Payouts     []float64 `json:"payouts"`
		Outstanding []float64 `json:"outstanding"`
	} `json:"tpTrend"`
	Batches []struct {
		ID       string `json:"id"`
		Teachers int32  `json:"teachers"`
		Amount   int64  `json:"amount"`
		Date     string `json:"date"`
		Status   string `json:"status"`
	} `json:"tpBatches"`
	// Approvers are the admins who can second a payout batch ("Samuel Mugisha (CFO)").
	Approvers []string `json:"-"`
}

// designTeacherAvatar is the design teacher's picture, from the teacher home sample.
func designTeacherAvatar(pages pagesExport) (string, error) {
	var teacher struct {
		TeacherHome struct {
			Me struct {
				Avatar assetRef `json:"avatar"`
			} `json:"me"`
		} `json:"teacherHome"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || teacher.TeacherHome.Me.Avatar.Path == "" {
		return "", fmt.Errorf("the export has no picture of the design teacher: %v", err)
	}
	return teacher.TeacherHome.Me.Avatar.Path, nil
}

// designTeacherPhoto is where the design teacher's picture is kept for the register, beside the sample teachers'.
func designTeacherPhoto(id int64, asset string) string {
	return fmt.Sprintf("%stch-%06d%s", teacherPhotos, id, path.Ext(asset))
}

// storeDesignTeacher puts the design teacher on the register with their picture, after the sample teachers (whom
// the seed stores afresh, so the register keeps listing them first). Whatever Maple holds back for them is kept.
func storeDesignTeacher(ctx context.Context, tx pgx.Tx, email, avatar string) (map[string]string, error) {
	var id int64
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&id); err != nil {
		return nil, fmt.Errorf("find the design teacher: %w", err)
	}
	var subject, reason, hold string
	var reserve, dispute int64
	err := tx.QueryRow(ctx, `DELETE FROM teacher_payable_accounts WHERE teacher_id = $1
		RETURNING subject, reserve_ugx, dispute_ugx, dispute_reason, hold`, id).Scan(&subject, &reserve, &dispute, &reason, &hold)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("the design teacher's register account: %w", err)
	}
	photo := designTeacherPhoto(id, avatar)
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_payable_accounts (teacher_id, code, subject, photo_key, reserve_ugx, dispute_ugx, dispute_reason, hold)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, id, fmt.Sprintf("TCH-%06d", id), subject, photo, reserve, dispute, reason, hold); err != nil {
		return nil, fmt.Errorf("put the design teacher on the register: %w", err)
	}
	return map[string]string{photo: avatar}, nil
}

// approverOf splits an approver as the design writes them ("Samuel Mugisha (CFO)") into their name and title.
func approverOf(label string) (name, title string) {
	name, rest, found := strings.Cut(label, " (")
	if found {
		title = strings.TrimSuffix(rest, ")")
	}
	return strings.TrimSpace(name), strings.TrimSpace(title)
}

// storeSampleApprovers stores the design's approvers as Maple admins who can't sign in (an unusable password), each
// with their title, so a batch above the limit can name one of them as its second approver.
func storeSampleApprovers(ctx context.Context, tx pgx.Tx, s sampleTeacherPayables) error {
	for _, a := range s.Approvers {
		name, title := approverOf(a)
		id, err := upsertPerson(ctx, tx, name, "admin")
		if err != nil {
			return err
		}
		if title == "" {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_officer_titles (user_id, title) VALUES ($1, $2)
			ON CONFLICT (user_id) DO UPDATE SET title = EXCLUDED.title`, id, title); err != nil {
			return fmt.Errorf("%s's title: %w", name, err)
		}
	}
	return nil
}

func teacherPayablesFromExport(pages pagesExport) (sampleTeacherPayables, error) {
	var center struct {
		PlatformFinance struct {
			Commercial sampleTeacherPayables `json:"commercial"`
			Corporate  struct {
				Approvers []string `json:"approvers"`
			} `json:"corporate"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return sampleTeacherPayables{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	s := center.PlatformFinance.Commercial
	s.Approvers = center.PlatformFinance.Corporate.Approvers
	tr := s.Trend
	if len(s.Teachers) == 0 || len(s.Stats) < 2 || len(s.Batches) == 0 || len(tr.Labels) == 0 ||
		len(tr.Earnings) != len(tr.Labels) || len(tr.Payouts) != len(tr.Labels) || len(tr.Outstanding) != len(tr.Labels) {
		return s, fmt.Errorf("the sample payables: %d teachers, %d tiles, %d batches, %d trend months", len(s.Teachers), len(s.Stats), len(s.Batches), len(tr.Labels))
	}
	return s, nil
}

// splitEarnings spreads what a teacher earned across their classes, the last class taking what doesn't divide.
func splitEarnings(earned int64, classes int) []int64 {
	if classes < 1 {
		classes = 1
	}
	each := earned / int64(classes)
	out := make([]int64, classes)
	for i := range out {
		out[i] = each
	}
	out[classes-1] += earned - each*int64(classes)
	return out
}

// trendForward is what each of the trend's months brings forward: the sample's month (in millions) less what the
// stored records put in it. The sample's last month is this month (trend:00), the one before trend:01, and so on.
func trendForward(s sampleTeacherPayables, rec books.TeacherPayablesPage) map[string]int64 {
	out := map[string]int64{}
	last := len(rec.Trend) - 1
	n := len(s.Trend.Labels)
	for i := range n {
		ago := n - 1 - i
		got := books.PayableMonth{}
		if last-ago >= 0 {
			got = rec.Trend[last-ago]
		}
		key := fmt.Sprintf("trend:%02d:", ago)
		out[key+"earnings"] = int64(math.Round(s.Trend.Earnings[i]*millions)) - got.EarningsUGX
		out[key+"payouts"] = int64(math.Round(s.Trend.Payouts[i]*millions)) - got.PayoutsUGX
		out[key+"outstanding"] = int64(math.Round(s.Trend.Outstanding[i]*millions)) - got.OutstandingUGX
	}
	return out
}

// storeSampleTeachers stores the sample teachers on the register, replacing what was stored for them before, and
// returns the pictures to store.
func storeSampleTeachers(ctx context.Context, tx pgx.Tx, s sampleTeacherPayables, today time.Time) (map[string]string, error) {
	photos := map[string]string{}
	for i, x := range s.Teachers {
		id, err := upsertPerson(ctx, tx, x.Name, "teacher")
		if err != nil {
			return nil, err
		}
		for _, clear := range clearSampleTeacher {
			if _, err := tx.Exec(ctx, clear, id); err != nil {
				return nil, fmt.Errorf("clear %s's register: %w", x.Name, err)
			}
		}
		photo := ""
		if x.Photo.Path != "" {
			photo = teacherPhotos + strings.ToLower(x.ID) + path.Ext(x.Photo.Path)
			photos[photo] = x.Photo.Path
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_payable_accounts (teacher_id, code, subject, photo_key, reserve_ugx, dispute_ugx, hold)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			id, x.ID, x.Subject, photo, x.Reserve, x.Dispute, x.Hold); err != nil {
			return nil, fmt.Errorf("%s on the register: %w", x.Name, err)
		}
		for k, amount := range splitEarnings(x.Earned, x.Sessions) {
			at := today.AddDate(0, 0, -(sampleClassFirst + k*sampleClassEvery))
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, student_count, amount_minor, status, earned_at)
				VALUES ($1, 'marketplace_class', $2, 1, $3, 'completed', $4)`, id, x.Subject+" class", amount, at.Add(12*time.Hour)); err != nil {
				return nil, fmt.Errorf("%s's class %d: %w", x.Name, k+1, err)
			}
		}
		phone := fmt.Sprintf("+25670000%04d", i+1)
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_payout_methods (teacher_id, provider, label, account_detail, is_primary)
			VALUES ($1, $2, 'MTN MoMo', $3, true)`, id, sampleMethod, phone); err != nil {
			return nil, fmt.Errorf("%s's payout method: %w", x.Name, err)
		}
		if x.Paid > 0 {
			if _, err := tx.Exec(ctx, `INSERT INTO teacher_payout_requests (teacher_id, method_id, provider, destination, amount_minor, status, reference, created_at)
				VALUES ($1, (SELECT id FROM teacher_payout_methods WHERE teacher_id = $1), $2, $3, $4, 'completed', $5, $6)`,
				id, sampleMethod, phone, x.Paid, "PAY-SAMPLE-"+x.ID, today.AddDate(0, 0, -sampleLastPaid).Add(12*time.Hour)); err != nil {
				return nil, fmt.Errorf("%s's payouts: %w", x.Name, err)
			}
		}
	}
	return photos, nil
}

// storeSampleBatches stores the payout batches as the sample has them, moved by shift days.
func storeSampleBatches(ctx context.Context, tx pgx.Tx, s sampleTeacherPayables, shift int) error {
	for _, b := range s.Batches {
		on, err := time.Parse(sampleBatchDate, b.Date)
		if err != nil {
			return fmt.Errorf("batch %s's date: %w", b.ID, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM teacher_payout_batches WHERE reference = $1`, b.ID); err != nil {
			return fmt.Errorf("clear batch %s: %w", b.ID, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_payout_batches (reference, scheduled_on, status, teachers, amount_ugx) VALUES ($1, $2, $3, $4, $5)`,
			b.ID, on.AddDate(0, 0, shift), b.Status, b.Teachers, b.Amount); err != nil {
			return fmt.Errorf("batch %s: %w", b.ID, err)
		}
	}
	return nil
}

// payablesForward is what the register brings forward: the sample's figures less what the stored records count.
func payablesForward(s sampleTeacherPayables, rec books.TeacherPayablesPage) (map[string]int64, error) {
	f, t := rec.Figures, s.Totals
	earned, err := wholeUGX(s.Stats[0].Value)
	if err != nil {
		return nil, err
	}
	paid, err := wholeUGX(s.Stats[1].Value)
	if err != nil {
		return nil, err
	}
	earnedBefore, err := lastYearsSpending(earned, s.Stats[0].Delta, false)
	if err != nil {
		return nil, err
	}
	paidBefore, err := lastYearsSpending(paid, s.Stats[1].Delta, false)
	if err != nil {
		return nil, err
	}
	out := trendForward(s, rec)
	for measure, v := range map[string]int64{
		"earned": earned - f.EarnedUGX, "paid": paid - f.PaidUGX,
		"previous:earned": earnedBefore - f.PreviousEarnedUGX, "previous:paid": paidBefore - f.PreviousPaidUGX,
		"awaiting": t.Awaiting - f.AwaitingUGX, "reserve": t.Reserve - f.ReserveUGX, "dispute": t.Dispute - f.DisputeUGX,
		"teachers": t.Teachers - f.Teachers, "eligible": t.Eligible - f.Eligible, "pending": t.Pending - f.Pending, "on_hold": t.OnHold - f.OnHold,
	} {
		out[measure] = v
	}
	return out, nil
}

func seedTeacherPayables(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, teacherEmail string, now time.Time) (int, error) {
	s, err := teacherPayablesFromExport(pages)
	if err != nil {
		return 0, err
	}
	avatar, err := designTeacherAvatar(pages)
	if err != nil {
		return 0, err
	}
	shift, err := dayShift(sampleTeacherPayablesToday, now)
	if err != nil {
		return 0, err
	}
	y, m, d := now.In(eat).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		photos, err := storeSampleTeachers(ctx, tx, s, today)
		if err != nil {
			return err
		}
		designPhoto, err := storeDesignTeacher(ctx, tx, teacherEmail, avatar)
		if err != nil {
			return err
		}
		maps.Copy(photos, designPhoto)
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		if err := storeSampleApprovers(ctx, tx, s); err != nil {
			return err
		}
		if err := storeSampleBatches(ctx, tx, s, shift); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = 'teacher-payables'`); err != nil {
			return fmt.Errorf("clear the register's figures: %w", err)
		}
		rec, err := books.RecordedTeacherPayables(ctx, tx, today)
		if err != nil {
			return fmt.Errorf("count the register: %w", err)
		}
		forward, err := payablesForward(s, rec)
		if err != nil {
			return err
		}
		for measure, amount := range forward {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('teacher-payables', $1, 'all', $2)`,
				measure, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
		}
		return nil
	})
	return len(s.Teachers), err
}
