package main

import (
	"testing"
	"time"
)

func bulkOf(country, role string, confirmed bool) bulkAccount {
	a := bulkAccount{country: country, role: role}
	if confirmed {
		at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
		a.verifiedAt = &at
	}
	return a
}

func tally(list []bulkAccount) (roles, learners map[string]int, confirmed int) {
	roles, learners = map[string]int{}, map[string]int{}
	for _, a := range list {
		roles[a.role]++
		if a.verifiedAt != nil {
			confirmed++
			if a.role == studentRole {
				learners[a.country]++
			}
		}
	}
	return
}

func TestLearnersAreSettledWithoutChangingAnyOtherCount(t *testing.T) {
	var list []bulkAccount
	for range 10 {
		list = append(list, bulkOf("KE", studentRole, true), bulkOf("KE", parentRole, true), bulkOf("KE", studentRole, false),
			bulkOf("RW", studentRole, true), bulkOf("RW", parentRole, true))
	}
	rolesBefore, _, confirmedBefore := tally(list)
	// Kenya needs more than its own unconfirmed; Rwanda has three too many.
	if err := settleLearners(list, len(list), map[string]int{"KE": 20, "RW": 7}); err != nil {
		t.Fatal(err)
	}
	roles, learners, confirmed := tally(list)
	if learners["KE"] != 20 || learners["RW"] != 7 {
		t.Errorf("confirmed learners %v, want KE 20 and RW 7", learners)
	}
	if roles[studentRole] != rolesBefore[studentRole] || roles[parentRole] != rolesBefore[parentRole] || confirmed != confirmedBefore {
		t.Errorf("roles %v and %d confirmed, were %v and %d", roles, confirmed, rolesBefore, confirmedBefore)
	}
}

func TestLearnersWhoDoNotFitAreRefused(t *testing.T) {
	list := []bulkAccount{bulkOf("KE", studentRole, true), bulkOf("KE", parentRole, true)}
	if err := settleLearners(list, len(list), map[string]int{"KE": 5}); err == nil {
		t.Error("five learners were found among one")
	}
}

func TestOnlyConfirmedTeachersAreVerified(t *testing.T) {
	list := []bulkAccount{bulkOf("KE", teacherRole, false), bulkOf("KE", teacherRole, true), bulkOf("KE", teacherRole, true), bulkOf("KE", studentRole, true)}
	if err := verifyTeachers(list, map[string]int{"KE": 1}); err != nil {
		t.Fatal(err)
	}
	if list[0].teaches != nil || list[1].teaches == nil || list[2].teaches != nil || list[3].teaches != nil {
		t.Errorf("verified the wrong ones: %+v", list)
	}
	if err := verifyTeachers(list, map[string]int{"KE": 3}); err == nil {
		t.Error("three were found among two")
	}
}
