package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/onboarding"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolprofile"
)

// onboardingPlan is a plan card on the wizard's step four: its line, whether it is the one recommended, and what it
// lists.
type onboardingPlan struct {
	Key         string   `json:"key"`
	Body        string   `json:"body"`
	Recommended bool     `json:"recommended"`
	Features    []string `json:"features"`
}

// onboardingSeed is the School Onboarding sample: a new school its administrator is setting up, still on step one.
type onboardingSeed struct {
	admin                     string
	school                    schoolprofile.Basics
	level, country, track     string
	motto, primary, secondary string
	crest, banner             string
	centreNumber              string
	plans                     []onboardingPlan
	// learners are step five's, each with their own plan to pay for.
	learners []payingLearner
}

type sampleAsset struct {
	Asset string `json:"$asset"`
}

func onboardingFromExport(portal json.RawMessage) (onboardingSeed, error) {
	var page struct {
		School struct {
			Onboarding struct {
				Me struct {
					Name string `json:"name"`
				} `json:"me"`
				Profile struct {
					Name         string      `json:"name"`
					Type         string      `json:"type"`
					Country      string      `json:"country"`
					City         string      `json:"city"`
					Address      string      `json:"address"`
					Motto        string      `json:"motto"`
					Website      string      `json:"website"`
					Primary      string      `json:"primary"`
					Secondary    string      `json:"secondary"`
					Crest        sampleAsset `json:"crest"`
					Banner       sampleAsset `json:"banner"`
					CentreNumber string      `json:"examCentreNumber"`
				} `json:"profile"`
				Plans []onboardingPlan `json:"plans"`
			} `json:"onboarding"`
			LearnerPlans struct {
				Learners []payingLearner `json:"learners"`
			} `json:"learnerPlans"`
		} `json:"school"`
	}
	if err := json.Unmarshal(portal, &page); err != nil {
		return onboardingSeed{}, fmt.Errorf("the onboarding sample: %w", err)
	}
	o := page.School.Onboarding
	p := o.Profile
	if o.Me.Name == "" || p.Name == "" || p.CentreNumber == "" {
		return onboardingSeed{}, errors.New("the onboarding sample names no school, administrator or exam centre number")
	}
	level, code, track, err := onboarding.Place(p.Type, p.Country)
	if err != nil {
		return onboardingSeed{}, fmt.Errorf("the onboarding sample's %s: %w", p.Name, err)
	}
	return onboardingSeed{
		admin:   o.Me.Name,
		school:  schoolprofile.Basics{Name: p.Name, Type: p.Type, Country: p.Country, Town: p.City, Address: p.Address, Website: p.Website},
		level:   level,
		country: code,
		track:   track,
		motto:   p.Motto, primary: p.Primary, secondary: p.Secondary,
		crest: p.Crest.Asset, banner: p.Banner.Asset,
		centreNumber: p.CentreNumber,
		plans:        o.Plans,
		learners:     page.School.LearnerPlans.Learners,
	}, nil
}

// seedOnboarding stores the School Onboarding sample: the school its administrator (a verified school account) is
// setting up, led by them as its Principal, with its details, logo and banner saved as step one would save them but
// no step marked done, as the sample shows; and each school plan's card (its line, features and whether it is
// recommended). It answers the administrator's sign-in email.
func (s *seeder) seedOnboarding(pages pagesExport, appRoot string) (string, error) {
	o, err := onboardingFromExport(pages.Pages["portal"])
	if err != nil {
		return "", err
	}
	admin, err := s.person(o.admin, "institution", "")
	if err != nil {
		return "", err
	}
	learners, err := s.payingLearners(o.learners)
	if err != nil {
		return "", err
	}
	blobs := mediaBlobs()
	pictures := map[string]string{}
	for kind, path := range map[string]string{"crest": o.crest, "banner": o.banner} {
		file, err := assetFile(appRoot, path)
		if err != nil {
			return "", err
		}
		if pictures[kind], err = s.storeImage(blobs, admin, file); err != nil {
			return "", fmt.Errorf("the onboarding sample's %s: %w", kind, err)
		}
	}
	err = pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		school, err := onboardingSchool(s, tx, o, admin)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(s.ctx, `UPDATE institutions_institution SET motto = $2, primary_color = $3, secondary_color = $4,
				logo = $5, banner = $6::uuid WHERE id = $1`,
			school, o.motto, o.primary, o.secondary, pictures["crest"], pictures["banner"]); err != nil {
			return fmt.Errorf("brand %s: %w", o.school.Name, err)
		}
		if err := schoolprofile.SaveBasics(s.ctx, tx, school, admin, o.school); err != nil {
			return fmt.Errorf("%s's profile draft: %w", o.school.Name, err)
		}
		if err := storeCentreNumber(s.ctx, tx, school, sampleCentre{number: o.centreNumber, address: o.school.Address, boards: []string{"UNEB"}, exams: []string{"PLE"}}); err != nil {
			return fmt.Errorf("%s's exam centre number: %w", o.school.Name, err)
		}
		// The new school is as far into its free month as the sample's school is, so its free-trial strip reads as the
		// design's does whatever day the seed runs (audit D-36).
		start := pgtype.Date{Time: trialStartFor(time.Now(), s.data.Access.TrialDaysUsed["school"]), Valid: true}
		if err := dbgen.New(tx).UpsertSchoolSubscription(s.ctx, dbgen.UpsertSchoolSubscriptionParams{SchoolID: pgtype.Int8{Int64: school, Valid: true}, TrialStart: start}); err != nil {
			return fmt.Errorf("%s's free month: %w", o.school.Name, err)
		}
		if err := storePayingLearners(s, tx, school, admin, o.learners, learners); err != nil {
			return err
		}
		return storeOnboardingPlans(s, tx, o.plans)
	})
	if err != nil {
		return "", err
	}
	email := emailFor(canonical(o.admin))
	s.accountEmails["onboarding"] = email
	return email, nil
}

// onboardingSchool finds the sample school, or creates it as the wizard's step one would, led by its administrator.
func onboardingSchool(s *seeder, tx pgx.Tx, o onboardingSeed, admin int64) (int64, error) {
	var school int64
	err := tx.QueryRow(s.ctx, `SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, o.school.Name).Scan(&school)
	if errors.Is(err, pgx.ErrNoRows) {
		school, err = dbgen.New(tx).CreateSchool(s.ctx, dbgen.CreateSchoolParams{Name: o.school.Name, CountryCode: o.country, CurriculumTrack: o.track, SchoolLevel: o.level})
		if err != nil {
			return 0, fmt.Errorf("create %s: %w", o.school.Name, err)
		}
	} else if err != nil {
		return 0, fmt.Errorf("find %s: %w", o.school.Name, err)
	}
	if _, err := dbgen.New(tx).AddMembership(s.ctx, dbgen.AddMembershipParams{UserID: admin, InstitutionID: school, Role: "headteacher", Status: "active"}); err != nil {
		return 0, fmt.Errorf("%s leads %s: %w", o.admin, o.school.Name, err)
	}
	return school, nil
}

// storeOnboardingPlans gives each school plan the card step four shows.
func storeOnboardingPlans(s *seeder, tx pgx.Tx, plans []onboardingPlan) error {
	for _, p := range plans {
		tag, err := tx.Exec(s.ctx, `UPDATE access_plans SET blurb = $2, features = $3, popular = $4 WHERE id = $1 AND payer = 'school' AND per_school`,
			p.Key, p.Body, p.Features, p.Recommended)
		if err != nil {
			return fmt.Errorf("the %s plan's card: %w", p.Key, err)
		}
		if tag.RowsAffected() != 1 {
			return fmt.Errorf("the onboarding sample's plan %q isn't on sale", p.Key)
		}
	}
	return nil
}
