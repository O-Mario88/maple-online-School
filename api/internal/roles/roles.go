// Package roles names the school membership roles and what each group may do.
// Keep in sync with mobile/src/lib/roles.ts.
package roles

// Leaders run a school: they manage classes, enrolment and every register.
var Leaders = []string{"headteacher", "deputy", "dos", "exam_officer", "ict_admin"}

// Teachers teach classes and mark work.
var Teachers = []string{"class_teacher", "subject_teacher", "librarian", "counselor"}

// Staff is everyone who works at a school (leaders, teachers and the registrar).
var Staff = append(append(append([]string{}, Leaders...), Teachers...), "registrar")

// Finance runs a school's fees: billing, recording payments and the ledger.
var Finance = []string{"headteacher", "deputy", "registrar"}

// Admissions confirms who belongs to a learner: leaders and the registrar
// approve or decline a parent's link to a child at their school.
var Admissions = append(append([]string{}, Leaders...), "registrar")

// Accommodations decide which learners take an alternative such as General Science or Sign Language, and are the
// only ones who see it (docs/curriculum-cbc.md phase 6b): the headteacher, deputy and director of studies.
var Accommodations = []string{"headteacher", "deputy", "dos"}

// LibraryReviewers decide whether their school reviews its library before learners see it, and review what its
// teachers add (docs/curriculum-cbc.md phase 6c): the headteacher, deputy and director of studies.
var LibraryReviewers = []string{"headteacher", "deputy", "dos"}

// SchemeWriters write schemes of work and plan lessons for their school's classes (docs/curriculum-cbc.md phase
// 6d): its class and subject teachers, headteacher, deputy and director of studies.
var SchemeWriters = []string{"class_teacher", "subject_teacher", "headteacher", "deputy", "dos"}

// SchemeApprovers approve their school's schemes of work and read every one of them (phase 6d).
var SchemeApprovers = []string{"headteacher", "deputy", "dos"}

// Office runs a school's fees and admissions without leading it (the registrar). They see the
// school's classes, to bill and admit by class, but don't change them.
var Office = []string{"registrar"}

// CoCurricularLeads run their school's co-curricular programme and may keep any activity on it (docs/curriculum-ncdc.md
// section 14, N8a): the headteacher, deputy and director of studies. Each activity's patrons keep their own.
var CoCurricularLeads = []string{"headteacher", "deputy", "dos"}

// Assessors record a Kenyan school's school-based assessment towards its national assessments
// (docs/kenya-assessment-chain.md, A3): its class and subject teachers, headteacher, deputy, director of studies and
// examinations officer.
var Assessors = []string{"class_teacher", "subject_teacher", "headteacher", "deputy", "dos", "exam_officer"}
