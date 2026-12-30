package activities

import (
	"slices"
	"strings"
)

// Whether a teacher must watch a practical done (§30): a supervised one is assessed only once a teacher records how
// they saw it carried out.
const (
	SupervisionSupervised  = "supervised"
	SupervisionIndependent = "independent"
)

// verificationMethods are how a teacher may have seen a practical done. A video is never proof on its own (§30).
var verificationMethods = []string{"in_person", "live_lesson"}

// The evidence each kind of activity may ask for. A practical's record is what learners observe, measure, make of
// it and conclude.
var (
	integrationEvidence = []string{"written_report", "data_calculations", "observations", "recommended_solution", "comparison_table", "research_report"}
	practicalEvidence   = []string{"observations", "data_calculations", "analysis", "conclusion"}
)

const (
	maxPreparation      = 2000
	maxAlternative      = 2000
	maxVerificationNote = 1000
)

// PracticalInput is a practical's brief: its learning objectives, the preparation, the safety precautions, whether a
// teacher must watch it done, and another way to do it for a learner who cannot do it as written. Its procedure is
// the activity's tasks and its required materials the activity's materials.
type PracticalInput struct {
	Objectives  []string `json:"objectives"`
	Preparation string   `json:"preparation"`
	Safety      string   `json:"safety"`
	Supervision string   `json:"supervision"`
	Alternative string   `json:"alternative"`
}

func checkPractical(p PracticalInput) (PracticalInput, error) {
	p.Objectives = nonBlank(p.Objectives)
	p.Preparation, p.Safety, p.Alternative = strings.TrimSpace(p.Preparation), strings.TrimSpace(p.Safety), strings.TrimSpace(p.Alternative)
	if p.Supervision == "" {
		p.Supervision = SupervisionSupervised
	}
	switch {
	case p.Supervision != SupervisionSupervised && p.Supervision != SupervisionIndependent:
		return p, bad("Say whether a teacher must watch the practical done.")
	case len(p.Objectives) > maxObjectives:
		return p, bad("A practical has at most %d objectives.", maxObjectives)
	case len(p.Preparation) > maxPreparation:
		return p, bad("Keep the preparation under %d characters.", maxPreparation)
	case len(p.Safety) > maxSafety:
		return p, bad("Keep the safety precautions under %d characters.", maxSafety)
	case len(p.Alternative) > maxAlternative:
		return p, bad("Keep the alternative under %d characters.", maxAlternative)
	}
	for _, o := range p.Objectives {
		if len(o) > maxObjective1 {
			return p, bad("Keep each objective under %d characters.", maxObjective1)
		}
	}
	return p, nil
}

// publishablePractical says what a published practical still lacks (§30).
func publishablePractical(in ActivityInput) error {
	switch {
	case len(in.Practical.Objectives) == 0:
		return bad("Add at least one learning objective before publishing.")
	case in.Materials == "":
		return bad("List the materials learners need before publishing.")
	case in.Practical.Safety == "":
		return bad("Give the safety precautions before publishing.")
	case len(in.Tasks) == 0:
		return bad("Add at least one procedure step before publishing.")
	case len(in.EvidenceKinds) == 0:
		return bad("Choose what learners record before publishing.")
	case len(in.TopicIDs) == 0:
		return bad("Choose the topic the practical covers before publishing.")
	case len(in.Rubric.Criteria) == 0:
		return bad("Add at least one assessment criterion before publishing.")
	}
	return assessesOutcome(in)
}

// checkEvidenceKinds keeps the evidence to what the activity's kind may ask for.
func checkEvidenceKinds(kind string, kinds []string) error {
	allowed, names := integrationEvidence, "written report, data and calculations, observations, comparison table, research report or a recommended solution"
	if kind == KindPractical {
		allowed, names = practicalEvidence, "observations, data and calculations, analysis or a conclusion"
	}
	for _, k := range kinds {
		if !slices.Contains(allowed, k) {
			return bad("Choose the evidence from the list: %s.", names)
		}
	}
	return nil
}

// VerificationInput is how a teacher saw a learner carry out a practical, and whether the learner used its
// alternative.
type VerificationInput struct {
	Method          string `json:"method"`
	AlternativeUsed bool   `json:"alternative_used"`
	Note            string `json:"note"`
}

// CheckVerification cleans a teacher's verification. Only a practical carries one, and a supervised practical is
// assessed only once one is recorded, now or before.
func CheckVerification(v *VerificationInput, kind string, supervised, recorded bool, outcome string) (*VerificationInput, error) {
	if v == nil {
		if kind == KindPractical && supervised && !recorded && outcome == "assessed" {
			return nil, bad("Record how you saw the learner carry out this practical before assessing it. A video alone is not proof.")
		}
		return nil, nil
	}
	if kind != KindPractical {
		return nil, bad("Only a practical is verified.")
	}
	out := *v
	out.Note = strings.TrimSpace(out.Note)
	switch {
	case !slices.Contains(verificationMethods, out.Method):
		return nil, bad("Say whether you saw it in person or in a live lesson. A video alone is not proof.")
	case len(out.Note) > maxVerificationNote:
		return nil, bad("Keep the verification note under %d characters.", maxVerificationNote)
	}
	return &out, nil
}
