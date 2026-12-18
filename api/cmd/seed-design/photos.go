package main

// The design learner's and teacher's photos: the sample pages show each beside their name in the header,
// so their accounts carry the same picture (accounts_user.photo_key, a site image).

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// accountPhotoDir is where account photos are stored among the site's images.
const accountPhotoDir = "people/"

type accountPhoto struct{ key, path string }

// accountPhotosFromExport reads the sample photos of the learner and teacher accounts, by account role.
func accountPhotosFromExport(pages pagesExport) (map[string]accountPhoto, error) {
	var learner struct {
		LearnerHome struct {
			Avatar *assetRef `json:"avatar"`
		} `json:"learnerHome"`
	}
	var teacher struct {
		TeacherHome struct {
			Me struct {
				Avatar *assetRef `json:"avatar"`
			} `json:"me"`
		} `json:"teacherHome"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return nil, fmt.Errorf("the sample learner: %w", err)
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil {
		return nil, fmt.Errorf("the sample teacher: %w", err)
	}
	out := map[string]accountPhoto{}
	for role, a := range map[string]*assetRef{"student": learner.LearnerHome.Avatar, "teacher": teacher.TeacherHome.Me.Avatar} {
		if a == nil || a.Path == "" {
			return nil, errors.New("the sample pages have no photo for the " + role)
		}
		out[role] = accountPhoto{key: accountPhotoDir + strings.ToLower(path.Base(a.Path)), path: a.Path}
	}
	return out, nil
}

// seedAccountPhotos stores the photos and gives them to the accounts, by role, that the emails name.
func seedAccountPhotos(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, emails map[string]string) error {
	photos, err := accountPhotosFromExport(pages)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for role, p := range photos {
			if err := storeSiteAssets(ctx, tx, appRoot, map[string]string{p.key: p.path}); err != nil {
				return err
			}
			tag, err := tx.Exec(ctx, `UPDATE accounts_user SET photo_key = $1 WHERE email = $2`, p.key, emails[role])
			if err != nil {
				return fmt.Errorf("the %s's photo: %w", role, err)
			}
			if tag.RowsAffected() != 1 {
				return fmt.Errorf("no %s account %q for the photo", role, emails[role])
			}
		}
		return nil
	})
}

// ledgerPhotoFromExport reads the Student Ledger sample's learner and photo.
func ledgerPhotoFromExport(pages pagesExport) (string, accountPhoto, error) {
	var admin struct {
		Ledger struct {
			Student struct {
				Name   string    `json:"name"`
				Avatar *assetRef `json:"avatar"`
			} `json:"student"`
		} `json:"ledger"`
	}
	if err := json.Unmarshal(pages.Pages["schoolAdmin"], &admin); err != nil {
		return "", accountPhoto{}, fmt.Errorf("the ledger sample: %w", err)
	}
	s := admin.Ledger.Student
	if s.Name == "" || s.Avatar == nil || s.Avatar.Path == "" {
		return "", accountPhoto{}, errors.New("the ledger sample has no learner photo")
	}
	return s.Name, accountPhoto{key: accountPhotoDir + strings.ToLower(path.Base(s.Avatar.Path)), path: s.Avatar.Path}, nil
}

// seedLedgerPhoto gives the ledger's learner, the Primary 4A namesake of the design learner, the ledger sample's photo
// as his profile photo, which the ledger shows beside his name.
func (s *seeder) seedLedgerPhoto(appRoot string) error {
	name, photo, err := ledgerPhotoFromExport(s.pages)
	if err != nil {
		return err
	}
	learner, err := s.schoolLearner(name)
	if err != nil {
		return err
	}
	return s.sharedProfilePhoto(mediaBlobs(), learner, filepath.Join(appRoot, photo.path))
}
