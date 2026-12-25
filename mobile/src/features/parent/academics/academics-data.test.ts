import { academicsStartTab, adaptParentAcademics, type ApiParentAcademicsResponse } from './academics-data';

describe('adaptParentAcademics', () => {
  const sample: ApiParentAcademicsResponse = {
    me: {
      name: 'Mary N.',
      email: 'parent@maple.school',
      phone: '+256 772 345 678',
      mode: 'Parent Mode',
      avatar: '/api/v1/site/assets/parent/pp-mary.png',
      notifications: 3,
      unread_messages: 3,
    },
    children: [
      {
        id: 'daniel',
        student_user_id: 5,
        name: 'Daniel',
        level: 'O-Level',
        school: 'Maple Online School',
        avatar: '/api/v1/site/assets/parent/pp-daniel.png',
        active_term: 'Term 2, 2026',
      },
    ],
    selected_child_id: 'daniel',
    term: 'Term 2, 2026',
    available_terms: ['Term 2, 2026', 'Term 1, 2026'],
    subjects: [{ subject: 'Mathematics', score: 86, delta: 12, tone: 'blue', icon: 'calculator' }],
    homework: [{ id: 1, title: 'Maths Worksheet', topic: 'Algebra', subject: 'Mathematics', due: 'Today', date: 'Today', status: 'Due Today', tone: 'blue', icon: 'doc', teacher: '', instructions: '' }],
    grades: [{ id: 2, assessment: 'Mathematics Test 1', title: 'Mathematics Test', topic: 'Algebra', subject: 'Mathematics', score: 92, grade: 'A', date: '24 Oct', tone: 'blue', icon: 'doc', teacher: '', comment: 'Good understanding of fractions.', paper: '', voice: '', voice_seconds: 0 }],
    teacher_notes: [{ id: 3, teacher: 'Ms. Sarah N.', role: 'Mathematics Teacher', avatar: '/api/v1/site/assets/parent/pp-sarah.png', duration: '0:20', text: 'Great work!', date: '24 Oct' }],
    feedback: {
      grade_id: 2,
      title: 'Mathematics Test 1',
      topic: 'Algebra – Fractions',
      status: 'Graded',
      score: '92%',
      date: '24 Oct',
      duration: '0:20',
      text: 'Good understanding of fractions.',
      paper: '/api/v1/site/assets/parent/pp-paper.png',
      voice: '',
      voice_seconds: 0,
    },
    report_card: { id: 10, title: 'Term 1 Report Card', year: 'Academic Year 2026', status: 'Published', date: '15 Sept 2026', size: '2.0 MB', file: '/api/v1/family/academics/report-cards/10/download/' },
    past_reports: [{ id: 11, term: 'Term 3, 2025', size: '2.1 MB', file: '/api/v1/family/academics/report-cards/11/download/' }],
  };

  it('maps API payload onto ParentAcademicsPortalData with resolved URLs and IDs', () => {
    const out = adaptParentAcademics(sample, 'http://localhost:8088');
    expect(out.term).toBe('Term 2, 2026');
    expect(out.academics.subjects[0].score).toBe(86);
    expect(out.academics.feedback.paper).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent/pp-paper.png' });
    expect(out.academics.reportCard.id).toBe(10);
    expect(out.academics.pastReports[0].id).toBe(11);
  });

  it('shows a child with no school term or marks nothing of the sample’s', () => {
    const none = { ...sample, term: '', available_terms: [], subjects: [], homework: [], grades: [], teacher_notes: [], past_reports: [] };
    const out = adaptParentAcademics(
      {
        ...none,
        feedback: { grade_id: 0, title: 'No marked work yet', topic: '', status: '', score: '', date: '', duration: '', text: '', paper: '', voice: '', voice_seconds: 0 },
        report_card: { id: 0, title: 'Term Report Card', year: '', status: 'Not published yet', date: '', size: '', file: '' },
      },
      'http://localhost:8088',
    );
    expect(out.term).toBe('All work');
    expect(out.academics.feedback).toMatchObject({ paper: undefined, gradeId: undefined, voice: undefined });
    expect(out.academics.reportCard.file).toBeUndefined();
  });
});

describe('the tab the page opens on', () => {
  it('follows the menu’s ?tab=, and opens on Overview for anything else', () => {
    expect(academicsStartTab('assignments')).toBe('Assignments');
    expect(academicsStartTab('grades')).toBe('Grades');
    expect(academicsStartTab('report-cards')).toBe('Report Cards');
    expect(academicsStartTab('skill-tree')).toBe('Skill Tree');
    expect(academicsStartTab(undefined)).toBe('Overview');
    expect(academicsStartTab('settings')).toBe('Overview');
  });
});
