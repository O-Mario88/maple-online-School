import type { IconName } from './icons';

/**
 * Public pages anyone can open without signing in. Design builds show them
 * on sample data; deployment builds say "Coming soon" until the API serves them.
 */
export const PUBLIC_PREVIEWS = [
  { href: '/welcome', label: 'Home page', icon: 'sparkle' },
  { href: '/explore', label: 'Catalogue', icon: 'search' },
  { href: '/schools', label: 'For schools', icon: 'school' },
  { href: '/shorts', label: 'Maple Shorts', icon: 'play' },
  { href: '/@sarah-kimani', route: '[handle]', label: 'Teacher storefront', icon: 'person' },
  { href: '/live/p7-maths-revision-bootcamp', route: 'live/[slug]', label: 'Live bootcamp', icon: 'live' },
  { href: '/past-papers/uneb-uce/mathematics/2025', route: 'past-papers/[board]/[subject]/[year]', label: 'Past paper (free question)', icon: 'book' },
  { href: '/courses/complete-mathematics-primary-7', route: 'courses/[slug]', label: 'Subject page', icon: 'book' },
  { href: '/event', label: 'Live event', icon: 'live' },
  { href: '/digest', label: 'Weekly digest', icon: 'chat' },
  { href: '/p/digest/eyJjaGlsZCI6ImFpc2hhLW5hbXV0ZWJpIiwid2VlayI6IjIwMjYtMTEtMDIiLCJleHAiOjE3OTQ4NjI3NDAwMDB9.demo-signature', route: 'p/digest/[token]', label: 'Parent Sunday digest', icon: 'chat' },
  { href: '/pay', label: 'Fee payment link', icon: 'wallet' },
  { href: '/pay/eyJpbnZvaWNlIjoiSU5WLTIwMjYtMDAwNDU4IiwiZXhwIjoxNzk0ODYyNzQwMDAwfQ.demo-signature', route: 'pay/[token]', label: 'One-tap checkout', icon: 'wallet' },
  { href: '/verify', label: 'Certificate check', icon: 'check' },
  { href: '/help', label: 'Help and status', icon: 'flag' },
  { href: '/get-started', label: 'Get-started wizard', icon: 'sparkle' },
  { href: '/qr-sign-in', label: 'Sign in with a QR code', icon: 'qr' },
  { href: '/qr-login', label: 'Classroom QR badge login', icon: 'qr' },
  { href: '/consent', label: 'Parent consent', icon: 'hand' },
  { href: '/guardian-consent', label: 'Ask a guardian (age gate)', icon: 'people' },
  { href: '/claim-child', label: 'Link your child', icon: 'people' },
  { href: '/pricing', label: 'Pricing', icon: 'wallet' },
  { href: '/curriculums', label: 'Curriculums', icon: 'map' },
  { href: '/teachers', label: 'For teachers', icon: 'cap' },
  { href: '/about', label: 'About Maple', icon: 'sparkle' },
  { href: '/terms', label: 'Terms of Service', icon: 'clipboard' },
  { href: '/privacy', label: 'Privacy Policy', icon: 'lock' },
] as const satisfies readonly { href: string; route?: string; label: string; icon: IconName }[];
