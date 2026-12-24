package main

// The learning pilot's people and what each of them did (learningpilot.go has how it is done). Every journey is a
// list of steps in the order they happened: a learner or a teacher does something through the API, then days pass.

import (
	"fmt"
	"time"
)

// The learners' answers. Maize: 4 bags, UGX 340,000 spent, UGX 60,000 profit, 17.65%. Beans: 3 bags, UGX 330,000
// spent, UGX 60,000 profit, 18.18%. With bean transport at UGX 15,000: UGX 345,000 spent, UGX 45,000, 13.04%.
var (
	maizeStrong = pilotAnswer{
		understanding: "I must choose maize or beans to trade with UGX 400,000. I can only buy whole bags, I pay for the bags and transport first, and customers only want 5 bags of maize or 3 bags of beans.",
		plan:          "For each product I will find the cost of one bag with transport, how many bags I can buy and sell, the money spent, the money received, the profit and the profit as a percentage of the money spent.",
		response:      "Both products give a profit of UGX 60,000. Beans give 18.18% and maize gives 17.65%, and beans leave UGX 70,000 unspent while maize leaves UGX 60,000. I recommend beans.",
		evidence: map[string]string{
			"written_report":       "I used the same method for both. A bag costs its price plus transport. I divided UGX 400,000 by that cost, took the whole bags, and did not go above what customers want. Then profit is money received less money spent, and the percentage is profit divided by money spent times 100.",
			"data_calculations":    "Maize: 80,000 + 5,000 = 85,000 a bag. 400,000 ÷ 85,000 = 4.7, so 4 bags. Spent 340,000. Received 4 × 100,000 = 400,000. Profit 60,000. 60,000 ÷ 340,000 × 100 = 17.65%.\nBeans: 100,000 + 10,000 = 110,000 a bag. 400,000 ÷ 110,000 = 3.6, so 3 bags. Spent 330,000. Received 3 × 130,000 = 390,000. Profit 60,000. 60,000 ÷ 330,000 × 100 = 18.18%.",
			"recommended_solution": "Beans, because the profit is the same but it comes from less money. I assumed customers really will buy 3 bags of beans. I would ask three shopkeepers how many bags they bought last month before trading.",
		},
		second: "Only beans change. A bag now costs 115,000, so 3 bags cost 345,000. I still receive 390,000, so the profit is 45,000, which is 45,000 ÷ 345,000 × 100 = 13.04%. Maize is still 60,000 and 17.65%. I change my recommendation to maize because it now has the bigger profit and the bigger percentage.",
	}
	maizeFair = pilotAnswer{
		understanding: "I have UGX 400,000 and I choose maize or beans. I buy whole bags and I pay transport too.",
		plan:          "I will find how many bags I can buy and the profit for each product.",
		response:      "Maize and beans both give UGX 60,000 profit, so either is fine. I choose maize because I can sell more bags.",
		evidence: map[string]string{
			"written_report":       "I added transport to the price of each bag and found how many bags the money buys. Then I took the money spent from the money received.",
			"data_calculations":    "Maize: 85,000 a bag, 4 bags, spent 340,000, received 400,000, profit 60,000.\nBeans: 110,000 a bag, 3 bags, spent 330,000, received 390,000, profit 60,000.",
			"recommended_solution": "Maize. I am not sure customers will buy all the bags.",
		},
		second: "Beans now cost 115,000 a bag so 3 bags cost 345,000 and the profit is 45,000. Maize is better because 60,000 is more.",
	}
	maizeWeak = pilotAnswer{
		understanding: "I must pick maize or beans to sell.",
		plan:          "I will look at the profit on one bag.",
		response:      "Beans, because one bag gives UGX 30,000 and maize gives UGX 20,000.",
		evidence: map[string]string{
			"written_report":       "I took the buying price from the selling price for one bag of each.",
			"data_calculations":    "Maize: 100,000 − 80,000 = 20,000. Beans: 130,000 − 100,000 = 30,000. I can buy 5 bags of maize or 4 bags of beans.",
			"recommended_solution": "Beans, because the profit on a bag is bigger.",
		},
		second: "Beans still give more on a bag, so I keep beans.",
	}
	maizeDraft = pilotAnswer{
		understanding: "I choose one product to trade with UGX 400,000. Whole bags only, and transport is paid before selling.",
		plan:          "Find the full cost of a bag of each, then how many bags I can buy.",
		evidence: map[string]string{
			"written_report":       "",
			"data_calculations":    "Maize: 80,000 + 5,000 = 85,000 a bag.",
			"recommended_solution": "",
		},
	}
	// Printer A: UGX 150,000 for 120, profit 90,000, 60%. Printer B: 156,000, profit 84,000, 53.85%. At 80: A 45.45%, B 53.85%.
	printerStrong = pilotAnswer{
		plan:     "Find the cost of each printer, the profit and the profit as a percentage of the cost, for 120 and then for 80.",
		response: "For 120 programmes Printer A is better. For 80 programmes Printer B is better. The club should find out how many programmes it will really sell.",
		evidence: map[string]string{
			"data_calculations":    "120 programmes: received 120 × 2,000 = 240,000. A: 30,000 + 120,000 = 150,000, profit 90,000, 60%. B: 120 × 1,300 = 156,000, profit 84,000, 53.85%.\n80 programmes: received 160,000. A: 30,000 + 80,000 = 110,000, profit 50,000, 45.45%. B: 104,000, profit 56,000, 53.85%.",
			"recommended_solution": "Printer A for 120 and Printer B for 80, because the setting-up charge is shared by fewer programmes when fewer are printed. The club should count how many tickets are sold before it orders.",
		},
	}
	printerFair = pilotAnswer{
		plan:     "Work out what each printer charges and take it from the money from selling.",
		response: "Printer A for 120 programmes and still Printer A for 80.",
		evidence: map[string]string{
			"data_calculations":    "120: received 240,000. A costs 150,000, profit 90,000, 60%. B costs 156,000, profit 84,000, 53.85%.\n80: received 160,000. A costs 80,000, profit 80,000, 100%. B costs 104,000, profit 56,000, 53.85%.",
			"recommended_solution": "Printer A both times. The club should ask how many people are coming.",
		},
	}
	// The plot is 10 m by 23 m, the fence cost UGX 297,000, and a plot 8 m wide needs 54 m.
	fenceStrong = pilotAnswer{
		plan:     "Let the width be w, write the length and the perimeter, then use the 66 m of fence.",
		response: "The plot is 10 m wide and 23 m long. The fence cost UGX 297,000. A plot 8 m wide needs 54 m of fence.",
		evidence: map[string]string{
			"data_calculations": "Length = 2w + 3. Perimeter = 2(w + 2w + 3) = 6w + 6. 6w + 6 = 66, 6w = 60, w = 10. Length = 23. Cost = 66 × 4,500 = 297,000. For w = 8: 6 × 8 + 6 = 54 m.",
			"written_report":    "I let w stand for the width in metres. I checked: 10 + 23 + 10 + 23 = 66.",
		},
	}
	fenceFirstTry = pilotAnswer{
		plan:     "Use the 66 m to find the width.",
		response: "The plot is 21 m wide.",
		evidence: map[string]string{
			"data_calculations": "Length = 2w + 3. w + 2w + 3 = 66, 3w = 63, w = 21.",
			"written_report":    "I added the width and the length.",
		},
	}
)

// The teachers' assessments of the pilot's task, a level for each of its six criteria in the rubric's order: keeps
// to the limits, explains a method, calculates spending and profit, compares profit with return, names an
// assumption, responds to the changed condition.
var (
	taskAllDemonstrating = []string{levelDemo, levelDemo, levelDemo, levelDemo, levelDemo, levelDemo}
	taskEqualProfitsOnly = []string{levelDemo, levelDev, levelDemo, levelDev, levelDev, levelDev}
	taskOneBagOnly       = []string{levelFurther, levelDev, levelFurther, levelFurther, levelFurther, levelFurther}
	taskOneBagCorrected  = []string{levelDev, levelDev, levelFurther, levelFurther, levelFurther, levelFurther}
	taskWeakAssumption   = []string{levelDemo, levelDemo, levelDemo, levelDemo, levelDev, levelDemo}
)

// practiceSchool has the practice school's Senior One Mathematics class do the pilot. Its learner who signs in has
// a follow-up open today; one classmate has done the whole journey, one is waiting to be assessed, and one was
// assessed, had the assessment corrected and then let the follow-up's window pass.
func (p *pilot) practiceSchool() error {
	var class, teacher int64
	if err := p.s.pool.QueryRow(p.s.ctx, `
		SELECT c.id, c.teacher_id FROM classes_class c
		JOIN institutions_institution i ON i.id = c.institution_id
		JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		JOIN curriculum_subject sub ON sub.id = o.subject_id
		WHERE i.name = $1 AND l.name = $2 AND sub.code = $3`, practiceSchoolName, pilotLevel, pilotSubjectCode).Scan(&class, &teacher); err != nil {
		return fmt.Errorf("its %s Mathematics class: %w", pilotLevel, err)
	}
	learners, err := p.classLearners(class, teacher)
	if err != nil {
		return err
	}
	var signsIn pilotLearner
	var classmates []pilotLearner
	for _, l := range learners {
		if l.email == p.s.accountEmails["learner_s1"] {
			signsIn = l
		} else {
			classmates = append(classmates, l)
		}
	}
	if signsIn.id == 0 || len(classmates) < 3 {
		return fmt.Errorf("its %s Mathematics class needs the learner who signs in and 3 classmates, and has %d learners", pilotLevel, len(learners))
	}
	return steps(
		func() error { return p.followUpOpenToday(teacher, signsIn) },
		func() error { return p.wholeJourney(teacher, classmates[0]) },
		func() error { return p.waitingToBeAssessed(classmates[1]) },
		func() error { return p.correctedThenMissed(teacher, classmates[2]) },
	)
}

// followUpOpenToday: the task was assessed two weeks ago and its follow-up opened yesterday.
func (p *pilot) followUpOpenToday(teacher int64, l pilotLearner) error {
	var work int64
	return steps(
		func() (err error) { work, err = p.does(l, p.task, maizeFair); return },
		func() error { return p.age(l, 2) },
		func() error {
			return p.assess(teacher, work, p.task, "assessed", "Your figures are right for both products. You stopped at the equal profits: compare what each profit is as a percentage of the money you spent.",
				taskEqualProfitsOnly, [4]int16{2, 3, 2, 0})
		},
		func() error { return p.followUp(teacher, work) },
		func() error { return p.age(l, 13) },
	)
}

// wholeJourney: an earlier task done alone, the pilot's task with prompts, and the follow-up done in its window.
func (p *pilot) wholeJourney(teacher int64, l pilotLearner) error {
	var earlier, task, transfer int64
	return steps(
		func() (err error) { earlier, err = p.does(l, p.earlier, fenceStrong); return },
		func() error { return p.age(l, 1) },
		func() error {
			return p.assess(teacher, earlier, p.earlier, "assessed", "Clear working, and you checked the answer in the plot.",
				p.levels(p.earlier, levelDemo), [4]int16{3, 3, 3, 1})
		},
		func() error { return p.age(l, 9) },
		func() (err error) { task, err = p.does(l, p.task, maizeStrong); return },
		func() error { return p.age(l, 2) },
		func() error {
			return p.assess(teacher, task, p.task, "assessed", "A complete comparison. You weighed the equal profits against the return and the cash left over, and changed your choice when the transport changed.",
				taskAllDemonstrating, [4]int16{3, 3, 3, 1})
		},
		func() error { return p.followUp(teacher, task) },
		func() error { return p.age(l, 13) },
		func() (err error) { transfer, err = p.does(l, p.transfer, printerStrong); return },
		func() error { return p.age(l, 1) },
		func() error {
			return p.assess(teacher, transfer, p.transfer, "assessed", "You saw that the better printer changes with the number sold, and said why.",
				p.levels(p.transfer, levelDemo), [4]int16{3, 3, 3, 1})
		},
		func() error { return p.age(l, 14) },
	)
}

// waitingToBeAssessed: handed in yesterday with the second part, and waiting for the teacher.
func (p *pilot) waitingToBeAssessed(l pilotLearner) error {
	return steps(
		func() error { _, err := p.does(l, p.task, maizeFair); return err },
		func() error { return p.age(l, 1) },
	)
}

// correctedThenMissed: assessed, then the assessment corrected the next day; the follow-up's window passed with
// nothing handed in.
func (p *pilot) correctedThenMissed(teacher int64, l pilotLearner) error {
	const feedback = "Work out a whole trade, not one bag: add the transport and see how many bags the money buys."
	var work int64
	return steps(
		func() (err error) { work, err = p.does(l, p.task, maizeWeak); return },
		func() error { return p.age(l, 2) },
		func() error {
			return p.assess(teacher, work, p.task, "assessed", feedback, taskOneBagOnly, [4]int16{1, 1, 1, 0})
		},
		func() error { return p.age(l, 1) },
		func() error {
			return p.correct(teacher, work, p.task, "The level for keeping to the limits was entered for the wrong learner.",
				feedback, taskOneBagCorrected, [4]int16{1, 1, 1, 0})
		},
		func() error { return p.followUp(teacher, work) },
		func() error { return p.age(l, 25) },
	)
}

// The second school's people, in the order they are enrolled. The first signs in.
var pilotSchoolLearners = []string{"Ivan Okello", "Mercy Namara", "Paul Sserwadda"}

// pilotSchool makes a second school with a Senior One Mathematics class of its own. Its learner who signs in has a
// draft; one classmate improved returned work on the earlier task, did the pilot's task and handed the follow-up in
// after its window; one has not started.
func (p *pilot) pilotSchool() error {
	class, teacher, err := p.newPilotClass()
	if err != nil {
		return err
	}
	learners, err := p.classLearners(class, teacher)
	if err != nil {
		return err
	}
	if len(learners) != len(pilotSchoolLearners) {
		return fmt.Errorf("its class has %d learners, want %d", len(learners), len(pilotSchoolLearners))
	}
	// A draft saved today: the Understand step and a plan, with nothing handed in.
	if err := p.save(learners[0], p.task, maizeDraft); err != nil {
		return fmt.Errorf("%s's draft: %w", learners[0].name, err)
	}
	return p.improvedThenLate(teacher, learners[1])
}

// newPilotClass makes the second school, its term, its teacher who signs in and its Senior One Mathematics class
// with its learners.
func (p *pilot) newPilotClass() (class, teacher int64, err error) {
	s := p.s
	now := time.Now()
	school, err := s.scalar(`INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
		VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', 'secondary', false, now()) RETURNING id`, pilotSchoolName)
	if err != nil {
		return 0, 0, fmt.Errorf("the school: %w", err)
	}
	term, err := s.scalar(`INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ($1, $2, $3, true, $4) RETURNING id`, fmt.Sprintf("Term 3 %d", now.Year()), now.AddDate(0, 0, -termDaysBefore), now.AddDate(0, 0, termDaysAfter), school)
	if err != nil {
		return 0, 0, fmt.Errorf("its term: %w", err)
	}
	s.terms[school] = term
	s.accountEmails["pilot_teacher"] = "teacher.pilot@" + designEmailDomain
	s.accountEmails["pilot_learner"] = "learner.pilot@" + designEmailDomain
	if teacher, err = p.account("Tr. Rebecca Atim", s.accountEmails["pilot_teacher"], "teacher"); err != nil {
		return 0, 0, err
	}
	if err := s.member(teacher, school, "subject_teacher"); err != nil {
		return 0, 0, err
	}
	level, err := s.level(pilotLevel)
	if err != nil {
		return 0, 0, err
	}
	offered, err := s.scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id)
		SELECT true, $1, id FROM curriculum_subject WHERE code = $2 RETURNING id`, school, pilotSubjectCode)
	if err != nil {
		return 0, 0, fmt.Errorf("its Mathematics: %w", err)
	}
	class, err = s.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, institution_subject_id)
		VALUES ('Mathematics', 'institution', true, now(), $1, $2, $3, $4) RETURNING id`, level, school, teacher, offered)
	if err != nil {
		return 0, 0, fmt.Errorf("its class: %w", err)
	}
	s.classSchool[class] = school
	for i, name := range pilotSchoolLearners {
		email := emailFor(name + " pilot")
		if i == 0 {
			email = s.accountEmails["pilot_learner"]
		}
		id, err := p.account(name, email, "student")
		if err != nil {
			return 0, 0, err
		}
		if err := s.member(id, school, "student"); err != nil {
			return 0, 0, err
		}
		if err := s.enrolID(class, id); err != nil {
			return 0, 0, err
		}
	}
	return class, teacher, nil
}

// improvedThenLate: the earlier task returned once, improved and assessed; the pilot's task assessed; and the
// follow-up handed in on day 25, after its window closed on day 21.
func (p *pilot) improvedThenLate(teacher int64, l pilotLearner) error {
	var earlier, task, transfer int64
	return steps(
		func() (err error) { earlier, err = p.does(l, p.earlier, fenceFirstTry); return },
		func() error { return p.age(l, 1) },
		func() error {
			return p.assess(teacher, earlier, p.earlier, "returned", "The fence goes all the way round the plot. Write the perimeter, not the width plus the length.",
				[]string{levelDev, levelDev, levelFurther}, [4]int16{})
		},
		func() error { return p.age(l, 1) },
		func() (err error) { earlier, err = p.does(l, p.earlier, fenceStrong); return },
		func() error { return p.age(l, 1) },
		func() error {
			return p.assess(teacher, earlier, p.earlier, "assessed", "You found the mistake and put it right.",
				p.levels(p.earlier, levelDemo), [4]int16{3, 3, 3, 0})
		},
		func() error { return p.age(l, 5) },
		func() (err error) { task, err = p.does(l, p.task, maizeStrong); return },
		func() error { return p.age(l, 2) },
		func() error {
			return p.assess(teacher, task, p.task, "assessed", "Correct and well explained.", taskAllDemonstrating, [4]int16{3, 3, 3, 1})
		},
		func() error { return p.followUp(teacher, task) },
		func() error { return p.age(l, 23) },
		func() (err error) { transfer, err = p.does(l, p.transfer, printerFair); return },
		func() error { return p.age(l, 1) },
		func() error {
			levels := p.levels(p.transfer, levelDev)
			levels[1] = levelDemo // the percentages at 120 are right
			return p.assess(teacher, transfer, p.transfer, "assessed", "Right at 120. At 80 the setting-up charge was left out of Printer A, so the choice did not change when it should have.",
				levels, [4]int16{2, 2, 2, 0})
		},
		func() error { return p.age(l, 3) },
	)
}

// independentLearner makes a Senior One learner with no school, whose own set-up has Mathematics, and the tutor who
// set them work in it: the API lets that tutor assess the learner's work on Maple's activities. The learner's
// follow-up is scheduled and has not opened yet.
func (p *pilot) independentLearner() error {
	l, tutor, err := p.newIndependentLearner()
	if err != nil {
		return err
	}
	var task int64
	return steps(
		func() (err error) { task, err = p.does(l, p.task, maizeStrong); return },
		func() error { return p.age(l, 2) },
		func() error {
			return p.assess(tutor, task, p.task, "assessed", "Correct throughout. Next time say how you would check your assumption with numbers.",
				taskWeakAssumption, [4]int16{3, 3, 3, 1})
		},
		func() error { return p.followUp(tutor, task) },
		// Day 8 after the hand-in: the follow-up opens on day 14, so the learner has not been told of it.
		func() error { return p.age(l, 6) },
	)
}

// newIndependentLearner makes the learner, their set-up, their tutor, and the work the tutor set them a month ago.
func (p *pilot) newIndependentLearner() (pilotLearner, int64, error) {
	s := p.s
	none := pilotLearner{}
	s.accountEmails["pilot_independent"] = "learner.independent@" + designEmailDomain
	s.accountEmails["pilot_tutor"] = "tutor.mathematics@" + designEmailDomain
	id, err := p.account("Grace Auma", s.accountEmails["pilot_independent"], "student")
	if err != nil {
		return none, 0, err
	}
	var subject int64
	if err := s.pool.QueryRow(s.ctx, `SELECT id FROM curriculum_subject WHERE code = $1`, pilotSubjectCode).Scan(&subject); err != nil {
		return none, 0, fmt.Errorf("Mathematics: %w", err)
	}
	if err := s.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, el.track_id, cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id JOIN curriculum_country c ON c.id = t.country_id
		WHERE cl.name = $2 AND c.code = 'UG' ORDER BY t.id LIMIT 1`, id, pilotLevel); err != nil {
		return none, 0, fmt.Errorf("their set-up: %w", err)
	}
	if err := s.exec(`INSERT INTO account_setup_subjects (account_id, subject_id) VALUES ($1, $2)`, id, subject); err != nil {
		return none, 0, fmt.Errorf("their set-up's Mathematics: %w", err)
	}
	tutor, err := p.account("Tr. Samuel Kato", s.accountEmails["pilot_tutor"], "teacher")
	if err != nil {
		return none, 0, err
	}
	set := time.Now().AddDate(0, 0, -30)
	work, err := s.scalar(`INSERT INTO assessments_assessment (title, instructions, type, source, max_score, is_published, created_by_id, created_at, due_at, topic_id)
		SELECT 'Algebra 1: Forming equations', 'Answer every question and show your working.', $1, $2, 100, true, $3, $4, $5, t.id
		FROM curriculum_topic t WHERE t.code = $6 RETURNING id`, assessmentKind, assessmentSource, tutor, set, set.AddDate(0, 0, 3), pilotTutorTopic)
	if err != nil {
		return none, 0, fmt.Errorf("the tutor's work: %w", err)
	}
	score := 78.0
	if err := s.practiceAnswer(work, id, set.AddDate(0, 0, 2), &score); err != nil {
		return none, 0, fmt.Errorf("their answer to the tutor's work: %w", err)
	}
	p.learners = append(p.learners, id)
	p.assessor[id] = tutor
	return pilotLearner{id: id, name: "Grace Auma", email: s.accountEmails["pilot_independent"], key: fmt.Sprintf("subject-%d", subject)}, tutor, nil
}
