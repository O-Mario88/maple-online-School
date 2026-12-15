import { adaptParentHome, type ApiParentHomeResponse } from './home-data';

describe('adaptParentHome', () => {
  const sample: ApiParentHomeResponse = {
    week_range: '20 – 26 Oct 2026',
    unread_notifications: 4,
    sidebar_books_art: '/api/v1/site/assets/parent-home/pdash-sidebar-promo.jpg',
    hero_books_art: '/api/v1/site/assets/parent-home/pdash-hero-books.jpg',
    children_profiles: [
      {
        id: 'mary',
        tabName: 'Mary N.',
        tabGrade: 'Primary 6',
        firstName: 'Mary',
        fullName: 'Mary N.',
        grade: 'Primary 6',
        school: 'Maple Online School',
        gradeAndSchool: 'Primary 6 • Maple Online School',
        claimSource: 'Platform Login Claim',
        claimToken: 'MPL-8821',
        admissionNo: 'MOS-2026-0184',
        avatar: '/api/v1/site/assets/parent-home/pdash-mary-avatar.jpg',
        heroPhoto: '/api/v1/site/assets/parent-home/pdash-hero-mary.jpg',
        statusBadge: 'Active Learner',
        weekSummaryTitle: 'A great week, Mary!',
        weekSummaryBody: 'Completed 8 of 9 activities.',
        overallCompletion: 89,
        achievementsCount: 3,
        weeklyDelta: '+12%',
        subjects: [{ id: 's1', subject: 'Mathematics', score: '86%', delta: '+14%', color: '#1D4ED8', bg: '#EFF6FF', icon: 'grid' }],
        teacherMessage: {
          heading: "A message from Mary's teacher",
          teacherName: 'Ms. Sarah N.',
          teacherRole: 'Mathematics Teacher',
          avatar: '/api/v1/site/assets/parent-home/teacher-home-sarah.png',
          duration: '0:00 / 0:20',
          quote: 'Great work!',
        },
        upcomingActivities: [],
        recentWork: [],
        achievements: [],
        homeTips: { subtitle: 'Support Mary at home.', items: ['Practice 10 minutes daily'] },
        continueReading: {
          title: 'Fractions and Decimals',
          meta: 'Mathematics • Chapter 3',
          progress: 0.68,
          percentLabel: '68%',
          thumb: '/api/v1/site/assets/parent-home/lib-c-fractions.png',
        },
        completedReading: [],
      },
    ],
    claimable_child: null,
  };

  it('maps Go API payload to approved ParentHomeData with resolved asset URLs', () => {
    const out = adaptParentHome(sample, 'http://localhost:8088');
    expect(out.weekRange).toBe('20 – 26 Oct 2026');
    expect(out.sidebarBooksArt).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent-home/pdash-sidebar-promo.jpg' });
    expect(out.childrenProfiles).toHaveLength(1);
    expect(out.childrenProfiles[0].avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent-home/pdash-mary-avatar.jpg' });
    expect(out.childrenProfiles[0].continueReading.thumb).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent-home/lib-c-fractions.png' });
    expect(out.nav.length).toBeGreaterThan(5);
  });
});
