package teacherlearners

import "testing"

func TestALearnersPhotoLinksToTheStoredPicture(t *testing.T) {
	if got := avatarLink("/teacher-learners/a.png"); got != "/api/v1/site/assets/teacher-learners/a.png" {
		t.Errorf("avatarLink = %q, want the site assets route", got)
	}
	if got := avatarLink(""); got != "" {
		t.Errorf("no photo gave %q", got)
	}
}
