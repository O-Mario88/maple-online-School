package curriculum

import (
	"reflect"
	"testing"
)

// A topic of a group of the school's choice names its group's topics in order; a topic with optional subtopics names
// them, one to pick; any other topic leaves nothing to the school.
func TestTopicChoicesNameWhatTheSchoolPicksFrom(t *testing.T) {
	rows := []choiceRow{
		{Name: "Athletics"},
		{Name: "Basketball", Group: "s3-pe-games-1", GroupName: "Two games", Pick: 2},
		{Name: "Rugby", Group: "s3-pe-games-1", GroupName: "Two games", Pick: 2},
		{Name: "Hockey", Group: "s3-pe-games-1", GroupName: "Two games", Pick: 2},
		{Name: "Domestic Animal Rearing", Optional: []string{"Poultry", "Rabbits"}},
	}
	games := &TopicChoice{Kind: "topic", Name: "Two games", Pick: 2, Options: []string{"Basketball", "Rugby", "Hockey"}}
	want := []*TopicChoice{nil, games, games, games,
		{Kind: "subtopic", Pick: 1, Options: []string{"Poultry", "Rabbits"}}}
	if got := topicChoices(rows); !reflect.DeepEqual(got, want) {
		t.Fatalf("topicChoices() = %+v, want %+v", got, want)
	}
}
