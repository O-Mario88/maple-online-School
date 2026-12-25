package main

import "testing"

func TestACentresYearlyRatesStartAtTheSamplesFirstYear(t *testing.T) {
	r := sampleCentreResults{FirstYear: 2021}
	r.Evidence.Path = "report.jpg"
	years, err := r.years([]int{86, 88, 91}, []sampleGrades{{Candidates: 392, Distinctions: 82, Credits: 180, Passes: 75}, {Candidates: 416, Distinctions: 100, Credits: 200, Passes: 66}, {Candidates: 438, Distinctions: 123, Credits: 219, Passes: 57}})
	if err != nil || len(years) != 3 || years[0].Year != 2021 || years[0].Rate != 86 || years[0].Grades.Credits != 180 || years[2].Year != 2023 {
		t.Errorf("each rate has its year: %v %v", years, err)
	}
	if _, err := r.years([]int{101}, nil); err == nil {
		t.Error("a rate over 100% is refused")
	}
	if _, err := (sampleCentreResults{FirstYear: 2021}).years([]int{90}, nil); err == nil {
		t.Error("results without evidence are refused")
	}
	if years, err := (sampleCentreResults{}).years(nil, nil); err != nil || years != nil {
		t.Errorf("a centre without results needs nothing: %v %v", years, err)
	}
	if _, err := r.years([]int{86, 88}, []sampleGrades{{Candidates: 392, Distinctions: 82, Credits: 180, Passes: 75}}); err == nil {
		t.Error("grades for only some of the years are refused")
	}
}

func TestACentresOwnChargeReplacesTheSittingsUsualOne(t *testing.T) {
	own := int64(15000)
	r := sampleExamRequirement{CentreChargeUGX: 20000}
	if got := (sampleExamCentre{ChargeUGX: &own}).charge(r); got != 15000 {
		t.Errorf("its own charge: %d", got)
	}
	if got := (sampleExamCentre{}).charge(r); got != 20000 {
		t.Errorf("the usual charge: %d", got)
	}
}
