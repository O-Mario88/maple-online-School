/**
 * Sample copy for the public information pages the top bar and footers link to:
 * For Teachers, Terms of Service and Privacy Policy. (Curriculums ships its own copy:
 * features/public/curriculums/content.ts; About ships mock/about.ts.)
 */
import type { IconName } from '@/lib/icons';

export type InfoCard = { icon: IconName; title: string; body: string; href?: string; link?: string };
export type InfoBlock =
  | { kind: 'cards'; title: string; sub?: string; cards: readonly InfoCard[] }
  | { kind: 'steps'; title: string; steps: readonly { title: string; body: string }[] }
  | { kind: 'stats'; stats: readonly { value: string; label: string }[] }
  | { kind: 'faq'; title: string; items: readonly { q: string; a: string }[] }
  | { kind: 'legal'; updated: string; sections: readonly { title: string; body: string }[] };
export type InfoLink = { label: string; href: string };
export type InfoPageData = {
  /** The top bar link to light up; legal pages light none. */
  nav?: 'Pricing' | 'Curriculums' | 'For Teachers';
  icon: IconName;
  eyebrow: string;
  title: string;
  sub: string;
  cta?: InfoLink;
  second?: InfoLink;
  blocks: readonly InfoBlock[];
};

const teachers: InfoPageData = {
  nav: 'For Teachers',
  icon: 'cap',
  eyebrow: 'For teachers',
  title: 'Teach live, sell subjects and get paid on Maple',
  sub: 'Your own storefront, a classroom built for teaching, and payouts to mobile money every week.',
  cta: { label: 'Apply to teach', href: '/sign-up' },
  second: { label: 'See a teacher storefront', href: '/@sarah-kimani' },
  blocks: [
    {
      kind: 'cards',
      title: 'Everything you need to teach online',
      cards: [
        { icon: 'person', title: 'Your storefront', body: 'A public page with your subjects, reviews and booking calendar. Direct bookings through your link are commission-free.' },
        { icon: 'live', title: 'Live classroom', body: 'Whiteboard, breakout rooms, polls and recordings, built to run well on mobile data.' },
        { icon: 'wallet', title: 'Weekly payouts', body: 'Earnings are paid every Friday to MTN MoMo, Airtel Money or your bank.' },
      ],
    },
    {
      kind: 'steps',
      title: 'How to start',
      steps: [
        { title: 'Apply', body: 'Tell us what you teach and upload your teaching certificate.' },
        { title: 'Get verified', body: 'We check your documents within two working days and add the verified badge.' },
        { title: 'Publish and teach', body: 'Set your prices, publish your first subject and open your calendar.' },
      ],
    },
  ],
};

const terms: InfoPageData = {
  icon: 'clipboard',
  eyebrow: 'Legal',
  title: 'Terms of Service',
  sub: 'The agreement between you and Maple Global Online School when you use our website and apps.',
  blocks: [
    {
      kind: 'legal',
      updated: '1 October 2026',
      sections: [
        { title: 'Your account', body: 'You must give accurate details when you sign up. Learners under 18 need a parent or guardian to agree to these terms for them.' },
        { title: 'Study passes and payments', body: 'Passes renew at the end of each cycle until you cancel. Prices include applicable taxes. Refunds are available within 7 days of a first purchase.' },
        { title: 'Using Maple safely', body: 'Be kind, keep conversations on Maple and do not share contact details with learners. We may remove content or accounts that break these rules.' },
        { title: 'Content', body: 'Lessons and resources are for your personal study. Teachers keep the rights to the subjects they publish.' },
        { title: 'Contact', body: 'Questions about these terms can be sent from the Help page.' },
      ],
    },
  ],
};

const privacy: InfoPageData = {
  icon: 'lock',
  eyebrow: 'Legal',
  title: 'Privacy Policy',
  sub: 'What we collect, why we collect it and the choices you have.',
  blocks: [
    {
      kind: 'legal',
      updated: '1 October 2026',
      sections: [
        { title: 'What we collect', body: 'Your name, contact details, school and curriculum, and how you use lessons, so we can show progress and recommend what to study next.' },
        { title: 'Children', body: 'We collect only what a learner needs to study. A parent or guardian can see, download or delete their child’s data at any time.' },
        { title: 'Who we share it with', body: 'Your teachers and school see your progress. Payment providers receive what they need to take a payment. We never sell personal data.' },
        { title: 'How long we keep it', body: 'We keep your data while your account is open, and delete it within 90 days of closing the account.' },
        { title: 'Your choices', body: 'Change your details in Settings, or ask for a copy or deletion of your data from the Help page.' },
      ],
    },
  ],
};

export const infoPages = { teachers, terms, privacy };
