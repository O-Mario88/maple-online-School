package counselling

import (
	"net/http"
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// staffPlatformRoles read the guide without a school membership: teachers, school accounts and Maple's admins.
var staffPlatformRoles = []string{"teacher", "institution", "admin"}

// Section is one part of the guide: Maple's own words, with the pages of NCDC's books they follow.
type Section struct {
	Key    string   `json:"key"`
	Title  string   `json:"title"`
	Pages  string   `json:"pages"`
	Points []string `json:"points"`
}

// Guide is GET /api/v1/counselling/guide/: for every member of staff, never for learners or parents.
type Guide struct {
	Title    string    `json:"title"`
	Source   string    `json:"source"`
	Sections []Section `json:"sections"`
}

const (
	bookGC     = "Integration of Guidance and Counselling (NCDC, 2019)"
	bookSchool = "Lower Secondary school-time guideline"
)

// staffGuide is written in Maple's words; no NCDC text is stored. Each section names the pages it follows.
var staffGuide = Guide{
	Title:  "Guidance and counselling: a guide for staff",
	Source: "Written by Maple for school staff, following " + bookGC + " and the " + bookSchool + ". Page numbers are the books' printed pages.",
	Sections: []Section{
		{
			Key: "purpose", Title: "What counselling at school is for", Pages: bookGC + " pp. 3–4; " + bookSchool + " pp. 11–12",
			Points: []string{
				"Counselling supports a learner, or a small group, to handle what is hard for them now: their studies, their future, or how they feel and get on with others.",
				"Maple records each session under one of three areas: academic, career or psychosocial.",
				"The aim is the learner's own growth: understanding themselves better, changing what holds them back, and reaching what they are able to do.",
				"Hold sessions in the co-curricular block (2:55–4:30 pm in Lower Secondary), in a quiet place where you cannot be overheard, so no lesson is missed.",
			},
		},
		{
			Key: "before", Title: "Before a session", Pages: bookGC + " p. 35",
			Points: []string{
				"A learner may come to you, or you may notice a learner who needs help and invite them.",
				"Choose a private, calm place and enough time. Put your phone away.",
				"If you fear a learner is being harmed or may harm themselves, do not wait for a session: raise it at once through Safeguarding & Support, which is how Maple keeps every safety concern.",
				"Counsel only within what you are trained and allowed to do. Know before you start where you would refer a learner.",
			},
		},
		{
			Key: "stages", Title: "The three stages of a session", Pages: bookGC + " pp. 35–36",
			Points: []string{
				"Opening: greet the learner, offer a seat, say who you are and that you are here as a counsellor. Ask them about themselves rather than assuming you know. If you invited them, say why; if they came to you, ask what they would like to talk about.",
				"Understanding: help the learner tell their story at their own pace. Ask open questions, check you understood by saying it back in your own words, keep your words simple, and look together at the different ways forward.",
				"Ending: help the learner choose a way forward and plan the first step, give them a skill or task to try if you will meet again, refer them if they need more than you can give, and prepare them for the end of the session.",
				"Ask before you write anything down. Maple keeps notes of a session only when the learner agreed to them.",
			},
		},
		{
			Key: "obstacles", Title: "What gets in the way", Pages: bookGC + " p. 36",
			Points: []string{
				"A language or age gap between you and the learner.",
				"Your own manner: impatience, judging or seeming too busy.",
				"Too little training or experience for what the learner brings.",
				"The learner expecting more than counselling can do.",
				"Too little trust between you. Trust is built slowly and lost quickly.",
			},
		},
		{
			Key: "attitudes", Title: "The attitudes that help", Pages: bookGC + " pp. 36–38",
			Points: []string{
				"Respect: wish the learner well and do not press your own values on them.",
				"Genuineness: be the same person in what you say and what you do, so the learner can trust you.",
				"Warmth: welcome the learner as they are. \"Come in, sit down, tell me\" helps; \"I'm busy, be quick\" closes the door.",
				"Empathy: try to see the situation as the learner sees it, and let them know you understand, without taking on their feelings as your own.",
				"Sharing a little of your own experience can help a learner open up, if it is short and keeps the focus on them.",
				"Gentle challenge: when what a learner says and what they do do not match, point it out calmly and ask about it, never as a threat.",
			},
		},
		{
			Key: "listening", Title: "Listening and responding", Pages: bookGC + " pp. 38–41",
			Points: []string{
				"Notice how something is said as well as the words: tone, silences, posture and face can change the meaning completely.",
				"Respond in different ways as the session needs: say back what you heard, ask to learn more, name the feeling you notice, encourage, or offer a possible meaning for the learner to consider.",
				"Show with your body and attention that you are with the learner.",
				"Ask open questions that begin with how, what or tell me about. Ask few of them: a string of questions feels like an interrogation.",
				"Now and then, sum up what has been said: at the start of a later session, when the talk is going round in circles, or when the learner is stuck.",
			},
		},
		{
			Key: "relationship", Title: "Keeping the relationship safe", Pages: bookGC + " pp. 42–43",
			Points: []string{
				"Build rapport: introduce yourself, talk briefly about ordinary things, and take what the learner says seriously.",
				"Promise confidentiality and keep it. What is said stays between you, except where a learner's safety is at risk, which goes to Safeguarding & Support. Tell the learner this limit at the start.",
				"Stay aware of your own feelings and of the learner's, and keep yours in hand.",
				"Allow silence. It often gives the learner room to go further.",
				"Help the learner choose what matters most to work on first.",
				"Respect the learner's culture and language; in a refugee or mixed community, take time to understand differences.",
				"Never take advantage of a learner in any way: harassment, abuse, favours or bribes are wrong and punishable by law.",
			},
		},
		{
			Key: "referral", Title: "Referring a learner", Pages: bookGC + " pp. 42–43",
			Points: []string{
				"Refer when a learner needs help beyond your role or training: health, money, legal trouble or a deeper difficulty.",
				"Refer, too, if the learner is becoming too dependent on you or the relationship is becoming too personal.",
				"Agree the referral with the learner where you can, and record in Maple only where you referred them, not why.",
			},
		},
		{
			Key: "follow-up", Title: "Following up and closing", Pages: bookGC + " pp. 42–43",
			Points: []string{
				"Do not leave a learner hanging: set a follow-up date and keep it. Maple reminds your school's leaders that a follow-up is due, never with whom.",
				"Counselling should have an end. Work towards the learner managing on their own, and when they can, tell them so and close the record.",
			},
		},
		{
			Key: "styles", Title: "Individual and group counselling", Pages: bookGC + " p. 44",
			Points: []string{
				"Individual counselling deals directly with one learner's situation and helps them build skills for their own life.",
				"Group counselling brings learners with a shared concern together, so they see they are not alone, speak openly and help one another grow.",
				"In a group, agree at the start that what is said there stays there.",
			},
		},
		{
			Key: "life-skills", Title: "Life skills to build", Pages: bookGC + " pp. 7–16",
			Points: []string{
				"Knowing and living with oneself: knowing one's strengths and weaknesses, accepting oneself and valuing oneself.",
				"Knowing and living with others: getting on with people, communicating well and standing firm against pressure.",
				"Thinking clearly and deciding well: weighing the options and their consequences before choosing.",
				"Teach these in lessons and model them yourself; counselling helps a learner use them in their own situation.",
			},
		},
		{
			Key: "learners", Title: "Knowing your learners", Pages: bookGC + " pp. 8, 17–18",
			Points: []string{
				"Ask yourself about each learner: who they are, where they come from, what they have been through, and what they fear and hope for.",
				"Adolescents are working out who they are and what they want from life; help them try roles and set goals without losing their values.",
				"Some learners carry heavy loads: loss of home or family, violence they witnessed, heading a household, early marriage, illness or a special educational need. They may need more patience.",
				"Start with yourself: before helping others, look honestly at your own beliefs, strengths and limits.",
			},
		},
		{
			Key: "substances", Title: "Drugs and other substances", Pages: bookGC + " pp. 29–32",
			Points: []string{
				"Young people try substances to fit in, to numb hard feelings, or in the false belief that they help with study or shyness.",
				"Help learners find healthy ways to cope: talking to someone, exercise, clubs and the life skills above.",
				"Prepare them, ahead of time, with a reason and the words to say no to friends.",
				"Give them honest information on the health and legal harm, and help them see the risks in their own family and surroundings.",
				"Refer a learner who is already dependent to health workers, with their parents where it is safe.",
			},
		},
	},
}

// getGuide serves the guide to every member of staff: anyone with a teacher, school or admin account, or on a
// school's staff. Learners and parents never see it.
func (h *Handler) getGuide(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if err := forStaff(user); err != nil {
		writeError(w, err)
		return
	}
	if !slices.Contains(staffPlatformRoles, user.Role) {
		staff, err := dbgen.New(h.pool).CounselStaff(r.Context(), dbgen.CounselStaffParams{UserID: user.ID, StaffRoles: roles.Staff})
		if err != nil {
			writeError(w, err)
			return
		}
		if !staff {
			writeError(w, errNotStaff)
			return
		}
	}
	httpx.WriteJSON(w, http.StatusOK, staffGuide)
}
