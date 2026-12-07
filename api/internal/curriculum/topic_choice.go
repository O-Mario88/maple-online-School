package curriculum

// TopicChoice is what a syllabus leaves to the school on a topic (migration 00076, docs/curriculum-ncdc.md NR10).
// Kind "topic": the topic is one of a group the school teaches Pick of, and Options are the group's topics in the
// curriculum's order. Kind "subtopic": the school teaches one of the topic's optional subtopics, its Options.
// Which a school picked is not recorded yet.
type TopicChoice struct {
	Kind    string   `json:"kind"`
	Name    string   `json:"name"`
	Pick    int      `json:"pick"`
	Options []string `json:"options"`
}

// choiceRow is a topic as the coverage and scheme queries read it: its name and what it leaves to the school.
type choiceRow struct {
	Name, Group, GroupName string
	Pick                   int
	Optional               []string
}

// topicChoices is each topic's choice, in the rows' order, nil where a topic leaves nothing to the school. A group's
// topics share one choice. The rows are the curriculum's topics in order; group codes are unique to a class's
// subject, so rows of several subjects may be passed together.
func topicChoices(rows []choiceRow) []*TopicChoice {
	groups := map[string]*TopicChoice{}
	out := make([]*TopicChoice, len(rows))
	for i, r := range rows {
		switch {
		case r.Group != "":
			c, ok := groups[r.Group]
			if !ok {
				c = &TopicChoice{Kind: "topic", Name: r.GroupName, Pick: r.Pick}
				groups[r.Group] = c
			}
			c.Options = append(c.Options, r.Name)
			out[i] = c
		case len(r.Optional) > 0:
			out[i] = &TopicChoice{Kind: "subtopic", Pick: 1, Options: r.Optional}
		}
	}
	return out
}
