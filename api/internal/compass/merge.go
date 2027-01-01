package compass

import (
	"reflect"
	"slices"
)

// merge puts what the learner changed on this device (base, the copy it started from, to mine) onto what is stored
// now, so a page left open never undoes what they did elsewhere since.
func merge(stored, base, mine Mine) Mine {
	out := stored
	if !reflect.DeepEqual(tidy(base).Answers, tidy(mine).Answers) {
		out.Answers = mine.Answers
	}
	out.Preferences = mergeMap(stored.Preferences, base.Preferences, mine.Preferences)
	out.Registrations = mergeMap(stored.Registrations, base.Registrations, mine.Registrations)
	out.SavedCareers = mergeList(stored.SavedCareers, base.SavedCareers, mine.SavedCareers)
	out.SavedScholarships = mergeList(stored.SavedScholarships, base.SavedScholarships, mine.SavedScholarships)
	out.ScholarshipPlans = mergeList(stored.ScholarshipPlans, base.ScholarshipPlans, mine.ScholarshipPlans)
	out.SavedPrograms = mergeList(stored.SavedPrograms, base.SavedPrograms, mine.SavedPrograms)
	out.SavedInstitutions = mergeList(stored.SavedInstitutions, base.SavedInstitutions, mine.SavedInstitutions)
	out.Communities = mergeList(stored.Communities, base.Communities, mine.Communities)
	// A career once viewed stays viewed, so nothing is ever taken off this list.
	out.Viewed = mergeList(stored.Viewed, nil, mine.Viewed)
	out.Actions = mergeActions(stored.Actions, base.Actions, mine.Actions)
	return tidy(out)
}

func mergeList(stored, base, mine []string) []string {
	out := []string{}
	for _, x := range stored {
		if slices.Contains(mine, x) || !slices.Contains(base, x) {
			out = append(out, x)
		}
	}
	for _, x := range mine {
		if !slices.Contains(base, x) && !slices.Contains(out, x) {
			out = append(out, x)
		}
	}
	return out
}

func mergeMap[V comparable](stored, base, mine map[string]V) map[string]V {
	out := map[string]V{}
	for k, v := range stored {
		_, kept := mine[k]
		if _, had := base[k]; kept || !had {
			out[k] = v
		}
	}
	for k, v := range mine {
		if was, had := base[k]; !had || was != v {
			out[k] = v
		}
	}
	return out
}

func mergeActions(stored, base, mine []Action) []Action {
	find := func(list []Action, id string) (Action, bool) {
		i := slices.IndexFunc(list, func(a Action) bool { return a.ID == id })
		if i < 0 {
			return Action{}, false
		}
		return list[i], true
	}
	changed := func(a Action) bool {
		was, had := find(base, a.ID)
		return !had || !reflect.DeepEqual(was, a)
	}
	out := []Action{}
	for _, s := range stored {
		here, kept := find(mine, s.ID)
		_, had := find(base, s.ID)
		switch {
		case kept && changed(here):
			out = append(out, here)
		case kept || !had:
			out = append(out, s)
		}
	}
	for _, a := range mine {
		if _, there := find(stored, a.ID); there || !changed(a) {
			continue
		}
		// The same step for the same program or event, added on two devices, is one step.
		if slices.ContainsFunc(out, func(o Action) bool {
			return o.Source != nil && a.Source != nil && o.Source.Kind == a.Source.Kind && o.Source.ID == a.Source.ID && addedAs(o) == addedAs(a)
		}) {
			continue
		}
		out = append(out, a)
	}
	return out
}

// addedAs is the words a step was added with, whatever the learner has made of them since.
func addedAs(a Action) string {
	if a.Source != nil && a.Source.Step != "" {
		return a.Source.Step
	}
	return a.Text
}
