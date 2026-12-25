package activities

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// ProjectsFor is the subject's projects the learner may see.
func (s *Service) ProjectsFor(ctx context.Context, p Place) ([]ProjectSummary, error) {
	return s.store.projectsFor(ctx, p)
}

// mountProjectStaff registers the routes teachers use to review teams and form groups.
func (s *Service) mountProjectStaff(r chi.Router) {
	teams := staffPrefix + "projects/"
	r.Get(teams, func(w http.ResponseWriter, r *http.Request) {
		out, err := s.store.teamsWaiting(r.Context(), identity.UserFrom(r.Context()))
		write(w, http.StatusOK, map[string]any{"results": out}, err)
	})
	r.Get(teams+"{team}/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		return s.store.team(r.Context(), user, team)
	}))
	r.Post(teams+"{team}/proposal/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		in, err := decodeReview(r)
		if err != nil {
			return nil, err
		}
		return s.store.reviewProposal(r.Context(), user, team, in)
	}))
	r.Post(teams+"{team}/milestones/{milestone}/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		milestone, ok := pathID(r, "milestone")
		if !ok {
			return nil, errNotFound
		}
		in, err := decodeReview(r)
		if err != nil {
			return nil, err
		}
		return s.store.reviewMilestone(r.Context(), user, team, milestone, in)
	}))
	r.Post(teams+"{team}/members/{learner}/defence/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		learner, ok := pathID(r, "learner")
		if !ok {
			return nil, errNotFound
		}
		var in DefenceNote
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send what the learner said, or why there is no defence.")
		}
		return s.store.hearDefence(r.Context(), user, team, learner, in)
	}))
	r.Post(teams+"{team}/return/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		in, err := decodeReview(r)
		if err != nil {
			return nil, err
		}
		in.Decision = "returned"
		return s.store.returnFinal(r.Context(), user, team, in)
	}))
	r.Post(teams+"{team}/marks/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		var in TeamMarkInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send a level for each line of the group's work.")
		}
		return s.store.markTeam(r.Context(), user, team, in)
	}))
	r.Post(teams+"{team}/rotate-roles/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		return s.store.rotateRoles(r.Context(), user, team)
	}))
	r.Post(teams+"{team}/contribution-questions/{question}/", s.staffTeam(func(r *http.Request, user identity.User, team int64) (any, error) {
		question, ok := pathID(r, "question")
		if !ok {
			return nil, errNotFound
		}
		text, err := decodeText(r)
		if err != nil {
			return nil, err
		}
		return s.store.answerContribution(r.Context(), user, team, question, text)
	}))
	r.Get(staffPrefix+"{id}/groups/", s.staffActivity(func(r *http.Request, user identity.User, id int64) (any, error) {
		return s.store.groups(r.Context(), user, id)
	}))
	r.Post(staffPrefix+"{id}/groups/", s.staffActivity(func(r *http.Request, user identity.User, id int64) (any, error) {
		var in GroupInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send the group's name and its members.")
		}
		return s.store.createGroup(r.Context(), user, id, in)
	}))
	r.Put(staffPrefix+"{id}/groups/{team}/", s.staffActivity(func(r *http.Request, user identity.User, id int64) (any, error) {
		team, ok := pathID(r, "team")
		if !ok {
			return nil, errNotFound
		}
		var in GroupInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send the group's name and its members.")
		}
		return s.store.updateGroup(r.Context(), user, id, team, in)
	}))
}

func decodeReview(r *http.Request) (ReviewInput, error) {
	var in ReviewInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return in, bad("Send your decision and feedback.")
	}
	return in, nil
}

func (s *Service) staffTeam(fn func(*http.Request, identity.User, int64) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		team, ok := pathID(r, "team")
		if !ok {
			notFound(w)
			return
		}
		out, err := fn(r, identity.UserFrom(r.Context()), team)
		write(w, http.StatusOK, out, err)
	}
}

func (s *Service) staffActivity(fn func(*http.Request, identity.User, int64) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r, "id")
		if !ok {
			notFound(w)
			return
		}
		out, err := fn(r, identity.UserFrom(r.Context()), id)
		write(w, http.StatusOK, out, err)
	}
}

// textBody is a request carrying one piece of a learner's writing.
type textBody struct {
	Text string `json:"text"`
}

func decodeText(r *http.Request) (string, error) {
	var in textBody
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return "", bad("Send your writing as text.")
	}
	return in.Text, nil
}

// teamText is what a learner writes for their team, and what their page last read there (nil from an app that doesn't say).
type teamText struct {
	Text string  `json:"text"`
	Was  *string `json:"was"`
}

func decodeTeamText(r *http.Request) (teamText, error) {
	var in teamText
	if err := httpx.DecodeJSON(r, &in); err != nil {
		return in, bad("Send your writing as text.")
	}
	return in, nil
}

// mountProjectLearner registers the learner's project routes under a subject's address.
func (s *Service) mountProjectLearner(r chi.Router, prefix string, resolve Resolve) {
	base := prefix + "projects/{activity}/"
	at := func(fn func(*http.Request, Place, int64) (any, error)) http.HandlerFunc {
		return s.learner(resolve, fn)
	}
	withText := func(fn func(context.Context, Place, int64, string) (ProjectView, error)) http.HandlerFunc {
		return at(func(r *http.Request, p Place, id int64) (any, error) {
			text, err := decodeText(r)
			if err != nil {
				return nil, err
			}
			return fn(r.Context(), p, id, text)
		})
	}
	withProposal := func(fn func(context.Context, Place, int64, teamProposal) (ProjectView, error)) http.HandlerFunc {
		return at(func(r *http.Request, p Place, id int64) (any, error) {
			var in teamProposal
			if err := httpx.DecodeJSON(r, &in); err != nil {
				return nil, bad("Send your proposal's title, aim, method and resources.")
			}
			return fn(r.Context(), p, id, in)
		})
	}
	withMilestone := func(fn func(context.Context, Place, int64, int64, teamText) (ProjectView, error)) http.HandlerFunc {
		return at(func(r *http.Request, p Place, id int64) (any, error) {
			milestone, ok := pathID(r, "milestone")
			if !ok {
				return nil, errNotFound
			}
			in, err := decodeTeamText(r)
			if err != nil {
				return nil, err
			}
			return fn(r.Context(), p, id, milestone, in)
		})
	}
	withReport := func(fn func(context.Context, Place, int64, teamText) (ProjectView, error)) http.HandlerFunc {
		return at(func(r *http.Request, p Place, id int64) (any, error) {
			in, err := decodeTeamText(r)
			if err != nil {
				return nil, err
			}
			return fn(r.Context(), p, id, in)
		})
	}
	r.Get(base, at(func(r *http.Request, p Place, id int64) (any, error) { return s.store.openProject(r.Context(), p, id) }))
	r.Post(base+"start/", at(func(r *http.Request, p Place, id int64) (any, error) { return s.store.startProject(r.Context(), p, id) }))
	r.Put(base+"proposal/", withProposal(s.store.saveProposal))
	r.Post(base+"proposal/submit/", withProposal(s.store.sendProposal))
	r.Put(base+"milestones/{milestone}/", withMilestone(s.store.saveMilestone))
	r.Post(base+"milestones/{milestone}/submit/", withMilestone(s.store.sendMilestone))
	r.Post(base+"first-answer/", withText(s.store.answerFirst))
	r.Post(base+"journal/", withText(s.store.addJournal))
	r.Put(base+"contribution/", at(func(r *http.Request, p Place, id int64) (any, error) {
		var in ContributionInput
		if err := httpx.DecodeJSON(r, &in); err != nil {
			return nil, bad("Send your contribution and your view of each criterion.")
		}
		return s.store.saveContribution(r.Context(), p, id, in)
	}))
	r.Post(base+"contribution/question/", withText(s.store.askContribution))
	r.Put(base+"final/", withReport(s.store.saveFinal))
	r.Post(base+"final/submit/", withReport(s.store.sendFinal))
	r.Post(base+"defence/", withText(s.store.defend))
	r.Put(base+"reflection/", withText(s.store.reflectOnProject))
}
