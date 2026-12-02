/**
 * The public pricing page's sample (Dec 2026 reference): the Free card, then the three study passes
 * at the Billing page's prices. The design database stores the same words as the site's pricing
 * content (api cmd/seed-design/pricing.go); real builds take each pass's price from the plans on sale.
 */
import type { PricingPage } from '@/features/public/pricing/pricing';

import { freePlan } from './access';
import { billingHub } from './billing-hub';
import { photos } from './photos';

const pass = (id: 'basic' | 'pro' | 'premium') => {
  const p = billingHub.plans.find((x) => x.id === id);
  if (!p) throw new Error(`No ${id} pass in the billing sample`);
  return { id, name: p.name, monthly: p.monthly, currency: 'UGX', popular: p.popular };
};

export const pricingPage: PricingPage = {
  eyebrow: 'Pricing',
  title: 'Simple study passes for every',
  highlight: 'learner.',
  sub: 'Start free with sample lessons, then pick a pass. Pay by MTN MoMo, Airtel Money, M-Pesa or card, and save when you pay for a term or a year.',
  photo: photos.pricingHero,
  points: [
    { icon: 'cap', title: 'Flexible & affordable', detail: 'Plans for every learner' },
    { icon: 'clock', title: 'Learn without limits', detail: 'Access lessons anytime, anywhere' },
    { icon: 'shield', title: 'Safe & trusted', detail: 'A secure learning environment' },
    { icon: 'people', title: 'More than lessons', detail: 'Live classes, past papers and tutoring' },
  ],
  passes: { title: 'Study passes', sub: 'Every pass includes the full catalogue for your curriculum. Cancel any time.' },
  plans: [
    {
      id: 'free',
      name: 'Free',
      monthly: 0,
      currency: 'UGX',
      popular: false,
      blurb: 'Try Maple with a limited selection of lessons and resources.',
      included: [...freePlan.features, 'Shows ads'],
      excluded: [],
    },
    {
      ...pass('basic'),
      blurb: 'Build a strong foundation with essential learning resources.',
      included: ['Recorded lessons', 'Past papers', 'Digital library', 'No ads'],
      excluded: ['Live classes', 'Step-by-step solutions', 'Private tutor'],
    },
    {
      ...pass('pro'),
      blurb: 'Everything you need to learn, practise and improve with confidence.',
      included: ['All Basic features', 'Live classes', 'Step-by-step solutions', 'Assignments & feedback'],
      excluded: ['Video explainers', 'Private tutor', 'Projects & study squads'],
    },
    {
      ...pass('premium'),
      blurb: 'Get the full learning experience, plus personalised support from a tutor.',
      included: ['All Pro features', 'Private tutor', 'Step-by-step solutions', 'Question video explainers', 'Projects & study squads', 'Personalised study plan'],
      excluded: [],
    },
  ],
  also: [
    { icon: 'building', title: 'For schools', text: 'Per-learner pricing for whole classes, with timetables, rosters and fee collection.', href: '/schools', link: 'See school plans' },
    { icon: 'people', title: 'Family discount', text: 'A second child on the same family account gets 15% off any study pass.', href: null, link: null },
    { icon: 'live', title: 'Pay-as-you-go tutoring', text: 'Tutoring credits from UGX 25,000. One credit buys 15 minutes with a verified teacher.', href: null, link: null },
  ],
  questions: [
    { question: 'Can I try before I pay?', answer: 'Yes. Every subject has free sample lessons and one free past paper question a day, with no card needed.' },
    { question: 'How do I pay with mobile money?', answer: 'Choose MTN MoMo or Airtel Money at checkout and approve the prompt on your phone. Your receipt arrives straight away.' },
    { question: 'Can I switch passes?', answer: 'Upgrade at any time and only pay the difference. Downgrades start at your next renewal.' },
  ],
};
