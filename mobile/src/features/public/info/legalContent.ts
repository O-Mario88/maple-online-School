import type { IconName } from '@/lib/icons';

export type InfoCard = { icon: IconName; title: string; body: string; href?: string; link?: string };
export type InfoBlock =
  | { kind: 'cards'; title: string; sub?: string; cards: readonly InfoCard[] }
  | { kind: 'plans'; title: string; sub: string }
  | { kind: 'steps'; title: string; steps: readonly { title: string; body: string }[] }
  | { kind: 'stats'; stats: readonly { value: string; label: string }[] }
  | { kind: 'faq'; title: string; items: readonly { q: string; a: string }[] }
  | { kind: 'legal'; updated: string; sections: readonly { title: string; body: string }[] };
export type InfoLink = { label: string; href: string };
export type InfoPageData = {
  nav?: 'Pricing' | 'Curriculums' | 'For Teachers' | 'About';
  icon: IconName;
  eyebrow: string;
  title: string;
  sub: string;
  cta?: InfoLink;
  second?: InfoLink;
  blocks: readonly InfoBlock[];
};

export const LIVE_INFO_PAGES: Record<'terms' | 'privacy' | 'about' | 'teachers' | 'pricing', InfoPageData> = {
  terms: {
    icon: 'clipboard',
    eyebrow: 'Legal · Draft for legal review',
    title: 'Terms of Service',
    sub: 'The agreement between you and Maple Global Online School when you use our website and apps.',
    blocks: [
      {
        kind: 'legal',
        updated: '30 November 2026',
        sections: [
          { title: 'Your account', body: 'You must give accurate details when you sign up. Learners under 18 join through an invitation from their school or a parent or guardian account.' },
          { title: 'School fees and payments', body: 'Payments recorded or completed through Maple are receipted in your school currency. Refunds and reversals are managed by your school administrator.' },
          { title: 'Using Maple safely', body: 'Keep conversations respectful and within Maple, and do not share personal contact details with learners. We may suspend content or accounts that break safeguarding rules.' },
          { title: 'Content and intellectual property', body: 'Lessons and resources are provided for educational use. Teachers and schools retain ownership of materials they publish.' },
          { title: 'Contact', body: 'Questions about these terms can be sent through the Help Center.' },
        ],
      },
    ],
  },
  privacy: {
    icon: 'lock',
    eyebrow: 'Legal · Draft for legal review',
    title: 'Privacy Policy',
    sub: 'What we collect, why we collect it and the choices you and your school have.',
    blocks: [
      {
        kind: 'legal',
        updated: '30 November 2026',
        sections: [
          { title: 'What we collect', body: 'Your name, contact details, date of birth (for learners), school memberships and learning progress so we can deliver classes, assessments and reports.' },
          { title: 'Children’s privacy', body: 'We collect only the information needed for a learner’s schooling. Parents and guardians linked to a learner can review or request deletion of their child’s records.' },
          { title: 'Who we share it with', body: 'Your teachers and school leaders see your academic progress and attendance. Payment processors receive only what is required to process a fee payment. We never sell personal data.' },
          { title: 'Data retention', body: 'We retain account data while your account or school membership is active, and delete or anonymize personal data within 90 days of account closure.' },
          { title: 'Your choices', body: 'Update your profile in Settings, or request a copy or deletion of your data from the Help Center.' },
        ],
      },
    ],
  },
  about: {
    nav: 'About',
    icon: 'sparkle',
    eyebrow: 'About Maple',
    title: 'Quality education. Real progress.',
    sub: 'Maple Online School connects learners, parents, teachers and schools with curriculum-aligned lessons, live classes and school administration tools.',
    cta: { label: 'Start Free', href: '/sign-up' },
    blocks: [
      {
        kind: 'cards',
        title: 'What we stand for',
        cards: [
          { icon: 'heart', title: 'Clear lessons and steady practice', body: 'Structured lessons, assignments and feedback help every learner make measurable progress.' },
          { icon: 'shield', title: 'Safeguarding by design', body: 'Age checks, verified teachers and schools, and scoped school spaces protect learners.' },
          { icon: 'cloud', title: 'Built for real connections', body: 'Designed to run reliably across web, iOS and Android on everyday connections.' },
        ],
      },
    ],
  },
  teachers: {
    nav: 'For Teachers',
    icon: 'cap',
    eyebrow: 'For teachers',
    title: 'Teach live, assign work and track progress on Maple',
    sub: 'Run your classes, share resources and stay connected with learners and families.',
    cta: { label: 'Create teacher account', href: '/sign-up' },
    second: { label: 'Browse curriculums', href: '/curriculums' },
    blocks: [
      {
        kind: 'cards',
        title: 'Tools for everyday teaching',
        cards: [
          { icon: 'book', title: 'Lesson studio & assignments', body: 'Publish structured lesson plans, quizzes and assignments aligned to your curriculum.' },
          { icon: 'live', title: 'Live sessions', body: 'Schedule and host live classes for your enrolled learners.' },
          { icon: 'chart', title: 'Markbook & report cards', body: 'Grade submissions and compile term report cards with class insights.' },
        ],
      },
    ],
  },
  pricing: {
    nav: 'Pricing',
    icon: 'wallet',
    eyebrow: 'Pricing',
    title: 'Plans for learners, families and schools',
    sub: 'Explore free lessons and public resources, or connect your school to Maple.',
    cta: { label: 'Start Free', href: '/sign-up' },
    second: { label: 'Browse curriculums', href: '/curriculums' },
    blocks: [
      {
        kind: 'cards',
        title: 'How Maple works for you',
        cards: [
          { icon: 'cap', title: 'For learners & families', body: 'Join your school’s classes, submit assignments, read from the digital library and view report cards.' },
          { icon: 'school', title: 'For schools', body: 'Manage timetables, rosters, attendance, report cards and double-entry school fee accounting in one place.' },
        ],
      },
    ],
  },
};
