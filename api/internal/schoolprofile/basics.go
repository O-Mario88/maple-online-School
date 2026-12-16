package schoolprofile

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// Basics are the details the onboarding wizard's first step asks for that the School Profile also keeps.
type Basics struct {
	Name, Type, Country, Town, Address, Website string
}

// SaveBasics writes the wizard's details into the school's profile draft, keeping the rest of the draft (or of the
// listing, when there is no draft) as it is. The listing changes only when the school publishes from School Profile.
func SaveBasics(ctx context.Context, tx pgx.Tx, school, user int64, b Basics) error {
	st, err := load(ctx, tx, school)
	if err != nil {
		return err
	}
	f := st.page.Form
	f.Name, f.Type, f.Country, f.Town, f.Address = b.Name, b.Type, b.Country, b.Town, b.Address
	f.Contact.Website = b.Website
	body, err := json.Marshal(f)
	if err != nil {
		return fmt.Errorf("the draft: %w", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO network_profile_drafts (school_id, form, saved_by) VALUES ($1, $2, $3)
		ON CONFLICT (school_id) DO UPDATE SET form = EXCLUDED.form, saved_by = EXCLUDED.saved_by, saved_at = now()`,
		school, body, user)
	if err != nil {
		return fmt.Errorf("save the draft: %w", err)
	}
	return nil
}

// ReadBasics is the wizard's details as the School Profile has them: from its draft, or from the listing.
func ReadBasics(ctx context.Context, tx pgx.Tx, school int64) (Basics, error) {
	st, err := load(ctx, tx, school)
	if err != nil {
		return Basics{}, err
	}
	f := st.page.Form
	return Basics{Name: f.Name, Type: f.Type, Country: f.Country, Town: f.Town, Address: f.Address, Website: f.Contact.Website}, nil
}
