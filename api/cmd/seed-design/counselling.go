package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's Counselor & Sessions (learner.careerCompass.counseling): its counsellors become Maple's checked
// counsellors (career_counsellors, their photos in site_assets), their times become free times (moved so the first
// falls tomorrow at the sample's hour in East Africa Time, the rest keeping their distance from it), and the sample's
// booking becomes the design learner's. The sample's ratings, session counts, prices and included sessions aren't
// stored: Maple has none of them to show.

var eat = time.FixedZone("EAT", 3*60*60)

const sessionMinutes = 45

// designSessionID is the design learner's session, fixed so the real-build crawl can open /counseling/900001
// (e2e/real/routes.json); it is only written to a *_design database, far above any id the sequence hands out there.
const designSessionID = 900001

type sampleCounsellor struct {
	ID        string
	Name      string
	Title     string
	About     string
	Location  string
	Languages []string
	Focus     []string
	Areas     []string
	Photo     string
	Verified  time.Time
}

type sampleSlot struct {
	ID         string
	Counsellor string
	At         time.Time
}

type sampleBooking struct {
	Slot  string
	Topic string
}

type counsellingSeed struct {
	counsellors []sampleCounsellor
	slots       []sampleSlot
	booked      []sampleBooking
	pictures    map[string]string
}

// sampleCounselling reads the sample's counselling, with its times moved to after now.
func sampleCounselling(pages pagesExport, now time.Time) (counsellingSeed, error) {
	var learner struct {
		CareerCompass struct {
			Counseling *struct {
				Counselors []struct {
					ID        string   `json:"id"`
					Name      string   `json:"name"`
					Title     string   `json:"title"`
					About     string   `json:"about"`
					Location  string   `json:"location"`
					Languages []string `json:"languages"`
					Focus     []string `json:"focus"`
					Areas     []string `json:"areas"`
					Photo     assetRef `json:"photo"`
					Checked   string   `json:"checked"`
				} `json:"counselors"`
				Slots []struct {
					ID          string `json:"id"`
					CounselorID string `json:"counselorId"`
					At          string `json:"at"`
				} `json:"slots"`
				Booked []struct {
					SlotID string `json:"slotId"`
					Topic  string `json:"topic"`
				} `json:"booked"`
			} `json:"counseling"`
		} `json:"careerCompass"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return counsellingSeed{}, fmt.Errorf("the sample learner's pages: %w", err)
	}
	c := learner.CareerCompass.Counseling
	if c == nil || len(c.Counselors) == 0 {
		return counsellingSeed{}, errors.New("the sample has no counsellors (learner.careerCompass.counseling)")
	}
	out := counsellingSeed{pictures: map[string]string{}}
	known := map[string]bool{}
	for _, p := range c.Counselors {
		if p.ID == "" || p.Name == "" || p.Photo.Path == "" {
			return counsellingSeed{}, fmt.Errorf("sample counsellor %q has no id, name or photo", p.Name)
		}
		key := "counsellors/" + p.ID + path.Ext(p.Photo.Path)
		out.pictures[key] = p.Photo.Path
		known[p.ID] = true
		out.counsellors = append(out.counsellors, sampleCounsellor{
			ID: p.ID, Name: p.Name, Title: p.Title, About: p.About, Location: p.Location,
			Languages: p.Languages, Focus: p.Focus, Areas: p.Areas, Photo: key, Verified: checkedMonth(p.Checked),
		})
	}
	var first time.Time
	for _, s := range c.Slots {
		at, err := time.ParseInLocation("2006-01-02T15:04", s.At, eat)
		if err != nil {
			return counsellingSeed{}, fmt.Errorf("sample time %s: %w", s.ID, err)
		}
		if !known[s.CounselorID] {
			return counsellingSeed{}, fmt.Errorf("sample time %s belongs to no counsellor (%q)", s.ID, s.CounselorID)
		}
		if first.IsZero() || at.Before(first) {
			first = at
		}
		out.slots = append(out.slots, sampleSlot{ID: s.ID, Counsellor: s.CounselorID, At: at})
	}
	shift := daysBetween(first, now.In(eat).AddDate(0, 0, 1))
	for i := range out.slots {
		out.slots[i].At = out.slots[i].At.AddDate(0, 0, shift)
	}
	for _, b := range c.Booked {
		out.booked = append(out.booked, sampleBooking{Slot: b.SlotID, Topic: b.Topic})
	}
	return out, nil
}

// daysBetween is how many calendar days from a's date to b's.
func daysBetween(a, b time.Time) int {
	da := time.Date(a.Year(), a.Month(), a.Day(), 0, 0, 0, 0, time.UTC)
	db := time.Date(b.Year(), b.Month(), b.Day(), 0, 0, 0, 0, time.UTC)
	return int(db.Sub(da).Hours() / 24)
}

// checkedMonth reads "Credentials verified by Maple · Sep 2026" as the first of that month, or zero.
func checkedMonth(checked string) time.Time {
	_, month, ok := strings.Cut(checked, "·")
	if !ok {
		return time.Time{}
	}
	t, err := time.Parse("Jan 2006", strings.TrimSpace(month))
	if err != nil {
		return time.Time{}
	}
	return t
}

// seedCounselling replaces the sample counsellors, their times and the design learner's booking.
func seedCounselling(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	s, err := sampleCounselling(pages, now)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, s.pictures); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM career_counsellors WHERE photo_key LIKE 'counsellors/%'`); err != nil {
			return fmt.Errorf("clear the sample counsellors: %w", err)
		}
		ids := map[string]int64{}
		for _, p := range s.counsellors {
			var verified *time.Time
			if !p.Verified.IsZero() {
				verified = &p.Verified
			}
			var id int64
			if err := tx.QueryRow(ctx, `INSERT INTO career_counsellors (name, title, about, location, languages, focus, areas, photo_key, verified_on)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
				p.Name, p.Title, p.About, p.Location, nonNil(p.Languages), nonNil(p.Focus), nonNil(p.Areas), p.Photo, verified).Scan(&id); err != nil {
				return fmt.Errorf("counsellor %s: %w", p.Name, err)
			}
			ids[p.ID] = id
		}
		slots := map[string]int64{}
		for _, sl := range s.slots {
			var id int64
			if err := tx.QueryRow(ctx, `INSERT INTO career_counselling_slots (counsellor_id, starts_at, minutes) VALUES ($1, $2, $3) RETURNING id`,
				ids[sl.Counsellor], sl.At, sessionMinutes).Scan(&id); err != nil {
				return fmt.Errorf("time %s: %w", sl.ID, err)
			}
			slots[sl.ID] = id
		}
		for i, b := range s.booked {
			slot, ok := slots[b.Slot]
			if !ok {
				return fmt.Errorf("the sample booking's time %s isn't offered", b.Slot)
			}
			room, err := seedRoom()
			if err != nil {
				return err
			}
			tag, err := tx.Exec(ctx, `INSERT INTO career_counselling_bookings (id, slot_id, learner_id, topic, room)
				SELECT $5, $1, id, $3, $4 FROM accounts_user WHERE email = $2`, slot, learnerEmail, b.Topic, room, designSessionID+i)
			if err != nil {
				return fmt.Errorf("the design learner's session: %w", err)
			}
			if tag.RowsAffected() != 1 {
				return fmt.Errorf("no design learner %s", learnerEmail)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(s.counsellors), nil
}

func nonNil(xs []string) []string {
	if xs == nil {
		return []string{}
	}
	return xs
}

func seedRoom() (string, error) {
	const letters = "abcdefghijklmnopqrstuvwxyz0123456789"
	var b strings.Builder
	b.WriteString("maple-")
	for range 20 {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(letters))))
		if err != nil {
			return "", err
		}
		b.WriteByte(letters[n.Int64()])
	}
	return b.String(), nil
}
