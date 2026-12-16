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
// subjects are the set-up the wizard seeds. The subjects the page offers as chips are the electives their
// school teaches in their class, stored as the school's offering there with the class's compulsory subjects.

type accountExport struct {
	Profile struct {
		Grade     string `json:"grade"`
		School    string `json:"school"`
		LearnerID string `json:"learnerId"`
		Phone     string `json:"phone"`
	} `json:"profile"`
	Subjects  []string `json:"subjects"`
	Goal      int32    `json:"goal"`
	StudyTime string   `json:"studyTime"`
}

type accountSeed struct {
	learnerID, phone, studyTime string
	goal                        int32
	school, class               string
	electives                   []string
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
	return accountSeed{
		learnerID: e.Profile.LearnerID, phone: phone, goal: e.Goal, studyTime: studyTime,
		school: e.Profile.School, class: e.Profile.Grade, electives: e.Subjects,
	}, nil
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
		return storeOffering(ctx, tx, id, a)
	})
	if err != nil {
		return "", err
	}
	return a.studyTime, nil
}

// storeOffering stores the learner's school's offering in their set-up's class: the class's compulsory
// subjects and the sample's electives, each of which must be one of the class's electives.
func storeOffering(ctx context.Context, tx pgx.Tx, learner int64, a accountSeed) error {
	if len(a.electives) == 0 {
		return nil
	}
	var school, class int64
	var className string
	err := tx.QueryRow(ctx, `SELECT i.id, s.class_level_id, cl.name FROM institutions_institution i, account_setups s
		JOIN curriculum_classlevel cl ON cl.id = s.class_level_id
		WHERE i.name = $1 AND s.account_id = $2`, a.school, learner).Scan(&school, &class, &className)
	if err != nil {
		return fmt.Errorf("the learner's school %q and set-up class: %w", a.school, err)
	}
	if className != a.class {
		return fmt.Errorf("the sample account is in %s but the learner's set-up is %s", a.class, className)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_offering_classes (institution_id, class_level_id) VALUES ($1, $2)
		ON CONFLICT (institution_id, class_level_id) DO NOTHING`, school, class); err != nil {
		return fmt.Errorf("the school's offering class %s: %w", className, err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO school_subject_offerings (institution_id, class_level_id, subject_id)
		SELECT $1, $2, sc.subject_id FROM curriculum_subjectcombination sc JOIN curriculum_subject sub ON sub.id = sc.subject_id
		WHERE sc.class_level_id = $2 AND (sc.is_core OR sub.name = ANY($3))
		ON CONFLICT DO NOTHING`, school, class, a.electives)
	if err != nil {
		return fmt.Errorf("the school's offering in %s: %w", className, err)
	}
	var found int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM curriculum_subjectcombination sc JOIN curriculum_subject sub ON sub.id = sc.subject_id
		WHERE sc.class_level_id = $1 AND NOT sc.is_core AND sub.name = ANY($2)`, class, a.electives).Scan(&found); err != nil {
		return fmt.Errorf("the class's electives: %w", err)
	}
	if found != len(a.electives) {
		return fmt.Errorf("%s doesn't offer all of %v as electives", className, a.electives)
	}
	return nil
}
