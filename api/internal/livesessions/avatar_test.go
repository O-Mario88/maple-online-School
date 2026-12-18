package livesessions

import "testing"

func TestAHostLearnersPhotoLinksToTheStoredPicture(t *testing.T) {
	if got := avatarLink("people/grace.jpg"); got != "/api/v1/site/assets/people/grace.jpg" {
		t.Errorf("avatarLink = %q, want the site assets route", got)
	}
}
