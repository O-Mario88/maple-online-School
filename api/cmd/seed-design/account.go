package main

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	learneraccount "github.com/O-Mario88/maple-online-School/api/internal/account"
)

// The design's learner account page (learner.learnerAccount, /learn/account), stored for the design
// learner (internal/account): the learner ID and phone their school's records hold, and their daily
// goal and study time. Their name, school and guardian are the seeded school's; their class and
// subjects are the set-up the wizard seeds.

type accountExport struct {
	Profile struct {
		LearnerID string `json:"learnerId"`
		Phone     string `json:"phone"`
	} `json:"profile"`
	Goal      int32  `json:"goal"`
	StudyTime string `json:"studyTime"`
}

type accountSeed struct {
	learnerID, phone, studyTime string
	goal                        int32
}

// accountFromExport reads the sample's records and preferences, the study time as the API names it.
func accountFromExport(raw json.RawMessage) (accountSeed, error) {
	var e accountExport
	if err := json.Unmarshal(raw, &e); err != nil {
		return accountSeed{}, fmt.Errorf("read the sample account: %w", err)
	}
	studyTime := strings.ReplaceAll(strings.ToLower(e.StudyTime), " ", "_")
	if !slices.Contains(learneraccount.DailyGoals, e.Goal) || !slices.Contains(learneraccount.StudyTimes, studyTime) {
		return accountSeed{}, fmt.Errorf("the sample account's goal %d or study time %q is not one Maple offers", e.Goal, e.StudyTime)
	}
	// The sample shows the phone masked ("+256 772 ••• 418"): its hidden digits are stored as zeros, so the
	// account page masks it back to what the sample shows.
	phone := strings.ReplaceAll(e.Profile.Phone, "•", "0")
	return accountSeed{learnerID: e.Profile.LearnerID, phone: phone, goal: e.Goal, studyTime: studyTime}, nil
}

// seedAccount stores the sample's account for the learner with email; it returns their study time.
func seedAccount(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, email string) (string, error) {
	var learner struct {
		Account json.RawMessage `json:"learnerAccount"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.Account) == 0 {
		return "", fmt.Errorf("the export has no sample learner account: %v", err)
	}
	a, err := accountFromExport(learner.Account)
	if err != nil {
		return "", err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var id int64
		if err := tx.QueryRow(ctx, `UPDATE accounts_user SET phone = $2 WHERE email = $1 RETURNING id`, email, a.phone).Scan(&id); err != nil {
			return fmt.Errorf("learner %s: %w", email, err)
		}
		if _, err := tx.Exec(ctx, `UPDATE accounts_studentprofile SET student_id_number = $2 WHERE user_id = $1`, id, a.learnerID); err != nil {
			return fmt.Errorf("learner ID: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO learner_preferences (account_id, daily_goal_minutes, study_time) VALUES ($1, $2, $3)
			ON CONFLICT (account_id) DO UPDATE SET daily_goal_minutes = EXCLUDED.daily_goal_minutes, study_time = EXCLUDED.study_time`, id, a.goal, a.studyTime); err != nil {
			return fmt.Errorf("preferences: %w", err)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return a.studyTime, nil
}
