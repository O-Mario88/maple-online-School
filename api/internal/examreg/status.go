// Package examreg is Maple School Connect's national examination registration (Edwin's brief, 18 Dec 2026): an
// independent learner applies through a school Maple has verified as an examination centre, the school reviews
// the application and sees the learner in person, and the school records official registration with the
// board's evidence. A preliminary application, the school's acceptance and official registration are always
// told apart, Maple implies no link with UNEB, and registering for an examination never enrols the learner.
package examreg

import "slices"

// The application's states, in the order of the journey, then the other outcomes.
const (
	stDraft         = "draft"
	stSubmitted     = "submitted"
	stUnderReview   = "under_review"
	stInfoRequired  = "info_required"
	stReturned      = "returned"
	stAccepted      = "accepted"
	stScheduled     = "appointment_scheduled"
	stVerified      = "verification_completed"
	stOfficialWait  = "official_pending"
	stOfficial      = "official_confirmed"
	stRejected      = "rejected"
	stWithdrawn     = "withdrawn"
	stMissed        = "appointment_missed"
	stExpired       = "expired"
	stWaitlisted    = "waitlisted"
	stUnsuccessful  = "unsuccessful"
	partyLearner    = "learner"
	partySchool     = "school"
	partyNobody     = "none"
	noteKind        = "exam_registration"
	learnerAppsLink = "/learn/applications"
	schoolAppsLink  = "/admin/exam-applications"
)

// closed states end an application; a learner may start another for the same sitting.
var closed = []string{stRejected, stWithdrawn, stExpired, stUnsuccessful}

// holdsPlace is an application counted against the centre's places for its sitting.
var holdsPlace = []string{stAccepted, stScheduled, stVerified, stOfficialWait, stOfficial, stMissed}

// editable is an application the learner may still change and send documents for.
var editable = []string{stDraft, stInfoRequired, stReturned}

// nextParty is who must act next.
func nextParty(status string) string {
	switch status {
	case stDraft, stInfoRequired, stReturned, stAccepted, stMissed, stScheduled:
		return partyLearner
	case stSubmitted, stUnderReview, stWaitlisted, stVerified, stOfficialWait:
		return partySchool
	}
	return partyNobody
}

// nextAction is the next step in words, for the person who must take it.
var nextAction = map[string]string{
	stDraft:        "Finish your application and submit it.",
	stSubmitted:    "The school will review your application.",
	stUnderReview:  "The school is reviewing your application.",
	stInfoRequired: "Send the information the school asked for, then submit again.",
	stReturned:     "Correct your application, then submit again.",
	stAccepted:     "Book a time to take your original documents to the school.",
	stScheduled:    "Go to the school at your appointment with your original documents.",
	stVerified:     "The school is completing your registration with the examination board.",
	stOfficialWait: "Waiting for the examination board to confirm your registration.",
	stOfficial:     "You are officially registered.",
	stRejected:     "The school did not accept this application.",
	stWithdrawn:    "You withdrew this application.",
	stMissed:       "You missed your appointment. Book another time.",
	stExpired:      "The registration window closed before this application was completed.",
	stWaitlisted:   "The school's places are full. You are on its waiting list.",
	stUnsuccessful: "The examination board did not register this application.",
}

// schoolAction is what a centre may do, from which states, and to which state.
type schoolAction struct {
	from []string
	to   string
	text string
}

var schoolActions = map[string]schoolAction{
	"review":           {from: []string{stSubmitted}, to: stUnderReview, text: "The school started reviewing your application."},
	"request_info":     {from: []string{stSubmitted, stUnderReview}, to: stInfoRequired, text: "The school needs more information."},
	"return":           {from: []string{stSubmitted, stUnderReview}, to: stReturned, text: "The school returned your application for correction."},
	"accept":           {from: []string{stSubmitted, stUnderReview, stWaitlisted}, to: stAccepted, text: "The school accepted your preliminary application. This is not yet official registration: book a time to take your original documents."},
	"reject":           {from: []string{stSubmitted, stUnderReview, stInfoRequired, stReturned, stWaitlisted}, to: stRejected, text: "The school did not accept your application."},
	"waitlist":         {from: []string{stSubmitted, stUnderReview}, to: stWaitlisted, text: "The school's places are full. You are on its waiting list."},
	"verified":         {from: []string{stScheduled, stMissed}, to: stVerified, text: "The school checked your original documents."},
	"missed":           {from: []string{stScheduled}, to: stMissed, text: "You missed your appointment. Book another time."},
	"official_pending": {from: []string{stVerified}, to: stOfficialWait, text: "The school sent your registration to the examination board."},
	"confirm":          {from: []string{stVerified, stOfficialWait}, to: stOfficial, text: "Your registration with the examination board is confirmed."},
	"unsuccessful":     {from: []string{stVerified, stOfficialWait}, to: stUnsuccessful, text: "The examination board did not register this application."},
}

func isClosed(status string) bool { return slices.Contains(closed, status) }
