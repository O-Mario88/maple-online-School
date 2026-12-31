package signup

import (
	"context"
	"fmt"
	"time"
)

// AdminLinks emails someone the links they can also ask for themselves, when a Maple admin sends them
// (Command › User Management). Unlike the person's own request, a failed send is reported.
type AdminLinks struct {
	Store  Store
	Links  Signer
	Mail   Mailer
	AppURL string
	Now    func() time.Time
}

func (a AdminLinks) now() time.Time {
	if a.Now != nil {
		return a.Now()
	}
	return time.Now()
}

// SendReset emails a link to choose a new password.
func (a AdminLinks) SendReset(ctx context.Context, user int64) error {
	acct, err := a.Store.Account(ctx, user)
	if err != nil {
		return fmt.Errorf("account %d: %w", user, err)
	}
	link := fmt.Sprintf("%s/reset-password?token=%s", a.AppURL, a.Links.Make(Reset, acct, a.now()))
	return a.Mail.Send(ctx, Message{To: acct.Email, Subject: "Choose a new Maple Online School password", Body: fmt.Sprintf(
		"Hi %s,\n\nMaple has reset the password for your account to keep it safe, and signed it out on every device. "+
			"To choose a new password, open this link within 2 hours (after that use \"Forgot password\"):\n\n%s\n", acct.FullName, link)})
}

// SendActivation emails the link that confirms the person's address.
func (a AdminLinks) SendActivation(ctx context.Context, user int64) error {
	acct, err := a.Store.Account(ctx, user)
	if err != nil {
		return fmt.Errorf("account %d: %w", user, err)
	}
	return a.Mail.Send(ctx, activation(acct, a.AppURL, a.Links, a.now()))
}

// SendFounderVerified tells a school founder that Maple has checked them and the schools they lead, so they can set up
// their school and invite its staff.
func (a AdminLinks) SendFounderVerified(ctx context.Context, user int64) error {
	acct, err := a.Store.Account(ctx, user)
	if err != nil {
		return fmt.Errorf("account %d: %w", user, err)
	}
	return a.Mail.Send(ctx, Message{To: acct.Email, Subject: "Maple has verified your school account", Body: fmt.Sprintf(
		"Hi %s,\n\nMaple has checked your school account. A school you already lead can now invite its staff. If "+
			"you have still to set yours up, you can do that now, and Maple will check it before it invites its staff:\n\n"+
			"%s/admin/onboarding\n", acct.FullName, a.AppURL)})
}

// activation is the email that confirms a new account's address.
func activation(acct Account, appURL string, links Signer, now time.Time) Message {
	link := fmt.Sprintf("%s/activate?token=%s", appURL, links.Make(Activate, acct, now))
	return Message{To: acct.Email, Subject: "Activate your Maple Online School account", Body: fmt.Sprintf(
		"Hi %s,\n\nWelcome to Maple Online School. Activate your account by opening this link within 7 days:\n\n%s\n\n"+
			"If you didn't sign up, ignore this email.\n", acct.FullName, link)}
}

// parentActivation is a new parent's activation email: it also says how to link their child, since the link may open
// on another device than the one they typed the code on. The code itself stays on the card.
func parentActivation(acct Account, appURL string, links Signer, now time.Time) Message {
	m := activation(acct, appURL, links, now)
	m.Body += fmt.Sprintf("\nOnce you have signed in, link your child with the code on their Parent Claim card:\n\n%s/claim-child\n", appURL)
	return m
}
