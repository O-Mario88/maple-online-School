package main

import "testing"

func TestACentresYearlyRatesStartAtTheSamplesFirstYear(t *testing.T) {
	r := sampleCentreResults{FirstYear: 2021}
	r.Evidence.Path = "report.jpg"
	years, err := r.years([]int{86, 88, 91})
	if err != nil || len(years) != 3 || years[0] != (sampleYearResult{2021, 86}) || years[2] != (sampleYearResult{2023, 91}) {
		t.Errorf("each rate has its year: %v %v", years, err)
	}
	if _, err := r.years([]int{101}); err == nil {
		t.Error("a rate over 100% is refused")
	}
	if _, err := (sampleCentreResults{FirstYear: 2021}).years([]int{90}); err == nil {
		t.Error("results without evidence are refused")
	}
	if years, err := (sampleCentreResults{}).years(nil); err != nil || years != nil {
		t.Errorf("a centre without results needs nothing: %v %v", years, err)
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
