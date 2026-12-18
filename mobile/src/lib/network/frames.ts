/**
 * The fixed part of each School Network page (the Nov 2026 references): its menu, hero, cards, composer
 * and tabs, word for word. The sample build and real builds both draw from here, so the copy is
 * identical; only the person, posts and right-hand cards come from the sample or the API.
 */
import type { Picture } from '@/components/picture';
import type { IconName } from '@/lib/icons';

import type { FeedHome, NavItem, RailCard } from './feed';

const img = {
  heroLearners: require('@/assets/images/network-hero-learners.jpg') as Picture,
  heroTeacher: require('@/assets/images/network-hero-teacher.jpg') as Picture,
  campus: require('@/assets/images/network-campus.jpg') as Picture,
  stories: require('@/assets/images/network-stories.jpg') as Picture,
};

/** Where "My School" goes until a school has its own profile link. */
export const MY_SCHOOL = '/learn/schools';

/** A listed school's School Network profile. */
export const profileHref = (slug: string) => `/network/schools/${slug}`;

export type FeedFrame = Omit<FeedHome, 'person' | 'account' | 'posts' | 'right' | 'composer' | 'strip'> & {
  composer?: { placeholder: string; tools: readonly IconName[] };
  /** The right column's cards that are the page's own (promos), before any data cards. */
  promos?: readonly RailCard[];
};

export function nav(items: readonly [string, string, IconName, string, number?][]): NavItem[] {
  return items.map(([key, label, icon, href, count]) => ({ key, label, icon, href, ...(count ? { count } : {}) }));
}

const learner: FeedFrame = {
  role: 'learner',
  nav: [
    {
      items: nav([
        ['home', 'Home Feed', 'home', '/network'],
        ['network', 'My Network', 'people', '/network/learning'],
        ['messages', 'Messages', 'chat', '/messages', 3],
        ['groups', 'Groups', 'people', '/learn/squads'],
        ['discussions', 'Discussions', 'chat', '/learn/squads'],
        ['events', 'Events', 'calendar', '/learn/live'],
        ['opportunities', 'Opportunities', 'calendar', '/learn/schools'],
        ['schools', 'Explore Schools', 'building', '/learn/schools'],
        ['saved', 'Saved', 'bookmark', '/network'],
      ]),
    },
    {
      title: 'MY LEARNING NETWORK',
      items: nav([
        ['my-school', 'My School', 'building', MY_SCHOOL],
        ['my-teachers', 'My Teachers', 'people', '/network/learning'],
        ['my-classmates', 'My Classmates', 'people', '/learn/course'],
        ['my-groups', 'My Groups', 'grid', '/learn/squads'],
      ]),
    },
  ],
  railPromo: { title: 'Discover Schools & Universities', body: 'Explore, follow, and apply to leading schools and institutions on Maple.', action: 'Explore Now', art: img.campus, icon: 'megaphone' },
  search: 'Search for schools, people, posts, groups, events, or opportunities...',
  create: true,
  hero: {
    lead: 'Learn · Connect · Collaborate ·',
    accent: 'Apply',
    sub: 'A vibrant community for learners, teachers, parents, schools and institutions to share, learn and grow together.',
    image: img.heroLearners,
    tiles: [
      { label: 'Follow Schools & Institutions', icon: 'building' },
      { label: 'Join Discussions', icon: 'chat' },
      { label: 'Study Groups', icon: 'people' },
      { label: 'Ask a Teacher', icon: 'cap' },
      { label: 'Events & Webinars', icon: 'calendar' },
      { label: 'Opportunities', sub: '(Scholarships, Competitions)', icon: 'trophy' },
    ],
  },
  composer: { placeholder: 'Share a question, idea, achievement or learning resource...', tools: ['image', 'play', 'edit', 'chart'] },
  tabs: [
    { key: 'all', label: 'For You', icon: 'cap' },
    { key: 'following', label: 'Following', icon: 'people' },
    { key: 'schools', label: 'Schools', icon: 'building' },
    { key: 'teachers', label: 'Teachers', icon: 'cap' },
    { key: 'learners', label: 'Learners', icon: 'people' },
    { key: 'events', label: 'Events', icon: 'calendar' },
    { key: 'opportunities', label: 'Opportunities', icon: 'trophy' },
  ],
};

const parent: FeedFrame = {
  role: 'parent',
  roles: [
    { label: 'Learner', icon: 'person' },
    { label: 'Parent', icon: 'people' },
    { label: 'Teacher', icon: 'cap' },
    { label: 'School', icon: 'building' },
    { label: 'Institution', icon: 'library' },
  ],
  nav: [
    {
      items: nav([
        ['home', 'Home Feed', 'home', '/network'],
        ['discover', 'Discover', 'globe', '/learn/schools'],
        ['events', 'Events', 'calendar', '/learn/live'],
        ['opportunities', 'Opportunities', 'cap', '/learn/schools'],
        ['hub', 'Learning Hub', 'edit', '/network/learning'],
        ['communities', 'Communities', 'people', '/learn/squads'],
        ['messages', 'Messages', 'chat', '/messages', 3],
      ]),
    },
    {
      title: 'MY NETWORK',
      items: nav([
        ['classes', 'My Classes', 'people', '/learn/course'],
        ['groups', 'My Groups', 'people', '/learn/squads'],
        ['saved', 'Saved', 'bookmark', '/network'],
      ]),
    },
  ],
  search: 'Search for schools, institutions, people, content, or opportunities...',
  create: true,
  hero: {
    lead: 'A Connected Community\nfor',
    accent: 'Education',
    sub: 'Learners, parents, teachers, schools and institutions coming together to learn, share, showcase and grow education for everyone.',
    image: img.campus,
    side: {
      kind: 'list',
      items: [
        { label: 'Learn', icon: 'cap' },
        { label: 'Collaborate', icon: 'people' },
        { label: 'Showcase', icon: 'megaphone' },
        { label: 'Grow', icon: 'chart' },
      ],
    },
  },
  cards: [
    { title: 'For Learners', sub: 'Learn • Compete • Grow', icon: 'cap', tone: 'blue' },
    { title: 'For Parents', sub: 'Support • Engage • Guide', icon: 'people', tone: 'amber' },
    { title: 'For Teachers', sub: 'Teach • Share • Inspire', icon: 'person', tone: 'green' },
    { title: 'For Schools', sub: 'Showcase • Enrol • Connect', icon: 'building', tone: 'rose' },
    { title: 'For Institutions', sub: 'Recruit • Partner • Innovate', icon: 'library', tone: 'teal' },
  ],
  composer: { placeholder: 'Share a learning moment, achievement, event, or opportunity...', tools: ['image', 'play', 'calendar', 'chart'] },
  tabs: [
    { key: 'all', label: 'All', icon: 'layers' },
    { key: 'following', label: 'Following', icon: 'people' },
    { key: 'schools', label: 'Schools', icon: 'building' },
    { key: 'institutions', label: 'Institutions', icon: 'library' },
    { key: 'learning', label: 'Learning', icon: 'book' },
    { key: 'events', label: 'Events', icon: 'calendar' },
    { key: 'opportunities', label: 'Opportunities', icon: 'rocket' },
  ],
  promos: [{ kind: 'promo', title: 'Education in Action', body: 'Real stories, innovations and impact from our community.', action: 'Explore Stories', art: img.stories }],
};

const school: FeedFrame = {
  role: 'school',
  nav: [
    {
      items: nav([
        ['home', 'Home Feed', 'home', '/network'],
        ['discover', 'Discover Schools', 'globe', '/learn/schools'],
        ['events', 'Events', 'calendar', '/network/school'],
        ['admissions', 'Admissions', 'cap', '/network/school'],
        ['partnerships', 'Partnerships', 'people', '/network/school'],
        ['messages', 'Messages', 'chat', '/messages', 3],
      ]),
    },
    {
      title: 'MY INSTITUTION',
      items: nav([
        ['profile', 'My Profile', 'building', MY_SCHOOL],
        ['posts', 'Manage Posts', 'edit', '/network/school'],
        ['insights', 'Insights & Reach', 'chart', '/network/school'],
        ['settings', 'Settings', 'settings', '/admin/settings'],
      ]),
    },
  ],
  railPromo: { title: 'A trusted network for schools and institutions', checks: ['Showcase your school', 'Connect with the next level', 'Build your learner pipeline'], art: img.campus },
  search: 'Search schools, institutions, posts, or events...',
  create: false,
  hero: {
    lead: 'The Connected\nSchool',
    accent: 'Community',
    sub: 'A verified network for primary schools, secondary schools, and higher institutions to showcase, connect, and grow together.',
    image: img.campus,
    side: {
      kind: 'pipeline',
      items: [
        { label: 'Primary Schools', icon: 'person' },
        { label: 'Secondary Schools', icon: 'cap' },
        { label: 'Institutions', icon: 'library' },
      ],
    },
  },
  composer: { placeholder: 'Share an update, achievement, event, or opportunity...', tools: ['image', 'play', 'calendar', 'chart'] },
  tabs: [
    { key: 'all', label: 'All Posts' },
    { key: 'primary', label: 'Primary Schools', icon: 'people' },
    { key: 'secondary', label: 'Secondary Schools', icon: 'cap' },
    { key: 'institutions', label: 'Institutions', icon: 'library' },
  ],
  filter: 'Following',
  promos: [{ kind: 'promo', title: 'Grow Your School’s Reach', body: 'Showcase programs, achievements, facilities, and admissions to the right audience.', action: 'Create a Post', art: img.campus, icon: 'megaphone' }],
};

// Teacher links follow the institution teacher proposal (15 Dec 2026): My Classes opens the class hub, Assignments the
// assignments hub (creating one is an action there), and staff are never sent to the learners' school browser.
const teacher: FeedFrame = {
  role: 'teacher',
  nav: [
    {
      items: nav([
        ['home', 'Home Feed', 'home', '/network'],
        ['network', 'My Network', 'people', '/network/teaching'],
        ['qa', 'Q&A with Learners', 'help', '/network/teaching', 12],
        ['resources', 'Resources', 'book', '/teach/library'],
        ['ideas', 'Teaching Ideas', 'sparkle', '/network/teaching'],
        ['collaborations', 'Collaborations', 'people', '/network/teaching'],
        ['pd', 'Professional Development', 'chart', '/network/teaching'],
        ['events', 'Events & Webinars', 'calendar', '/teach/calendar'],
        ['opportunities', 'Opportunities', 'calendar', '/network'],
      ]),
    },
    {
      title: 'MY TEACHING SPACE',
      items: nav([
        ['my-school', 'My School', 'building', MY_SCHOOL],
        ['my-classes', 'My Classes', 'people', '/teach/class-spaces'],
        ['assignments', 'Assignments', 'clipboard', '/teach/assignments'],
        ['analytics', 'Learning Analytics', 'chart', '/teach/grading'],
        ['saved', 'Saved', 'bookmark', '/network'],
      ]),
    },
  ],
  railPromo: { title: 'Grow as an Educator', body: 'Share, learn, and collaborate with a global community of teachers.', action: 'Explore PD', art: img.heroTeacher },
  search: 'Search for schools, teachers, resources, posts, or opportunities...',
  create: true,
  hero: {
    lead: 'A Community for',
    accent: 'Teachers',
    break: true,
    sub: 'Support learners, share resources, solve classroom challenges, and collaborate with fellow educators across schools and institutions.',
    image: img.heroTeacher,
    side: {
      kind: 'list',
      items: [
        { label: 'Ask Learners', icon: 'help' },
        { label: 'Share Resources', icon: 'layers' },
        { label: 'Post an Idea', icon: 'sparkle' },
        { label: 'Collaborate', icon: 'people' },
        { label: 'Improve Outcomes', icon: 'chart' },
      ],
    },
  },
  cards: [
    { title: 'Ask a Question', sub: 'Get input from learners', icon: 'help', tone: 'blue' },
    { title: 'Share a Resource', sub: 'Notes, plans, tools & more', icon: 'layers', tone: 'amber' },
    { title: 'Post a Teaching Idea', sub: 'Strategies, classroom tips', icon: 'sparkle', tone: 'green' },
    { title: 'Find a Collaborator', sub: 'Co-teach, research, projects', icon: 'people', tone: 'rose' },
    { title: 'Discover PD', sub: 'Webinars, courses, insights', icon: 'chart', tone: 'teal' },
  ],
  composer: { placeholder: 'Share a tip, resource, question or classroom idea...', tools: ['image', 'play', 'calendar', 'chart'] },
  tabs: [
    { key: 'all', label: 'For You', icon: 'target' },
    { key: 'from-learners', label: 'From Learners', icon: 'people' },
    { key: 'ideas', label: 'Teaching Ideas', icon: 'sparkle' },
    { key: 'resources', label: 'Resources', icon: 'book' },
    { key: 'collaborations', label: 'Collaborations', icon: 'people' },
    { key: 'my-school', label: 'My School', icon: 'building' },
  ],
  filter: 'All Posts',
};

/** References 1–4: each role's home feed. */
export const FEED_FRAMES = { learner, parent, school, teacher } as const;

/** References 5 and 6: the teacher's own space. */
const teacherSpace: FeedFrame = {
  role: 'teacher',
  nav: [
    {
      items: nav([
        ['home', 'Home', 'home', '/network/teaching'],
        ['classes', 'My Classes', 'people', '/teach/class-spaces'],
        // The design teacher's open questions, as her space's Active Questions counts them.
        ['qa', 'Q&A with Learners', 'help', '/network/teaching', 12],
        ['projects', 'Projects & Assignments', 'clipboard', '/teach/assignments'],
        ['ideas', 'Teaching Ideas', 'sparkle', '/network'],
        ['resources', 'Resources Library', 'book', '/teach/library'],
        ['collaborations', 'Collaborations', 'people', '/network'],
        ['pd', 'Professional Development', 'chart', '/network'],
        ['opportunities', 'Teaching Opportunities', 'briefcase', '/network'],
        ['events', 'Events', 'calendar', '/teach/calendar'],
        // The design teacher's four unread conversations, as her live menu and the top bar's chat count them.
        ['messages', 'Messages', 'chat', '/messages', 4],
      ]),
    },
  ],
  search: 'Search learners, teachers, resources...',
  create: false,
  hero: {
    lead: 'Teach · Support ·',
    accent: 'Collaborate · Grow',
    break: true,
    sub: 'A professional space for teachers to support learners, share ideas and improve learning together.',
    image: img.heroTeacher,
  },
  cards: [
    { title: 'Ask My Learners', sub: '(Question / Quiz)', icon: 'help', tone: 'blue' },
    { title: 'Create Project', sub: '(Class or Level)', icon: 'clipboard', tone: 'amber' },
    { title: 'Share a Resource', sub: '(Notes, Worksheets, Video)', icon: 'layers', tone: 'green' },
    { title: 'Post a Teaching Idea', sub: '(Method, Tip, Strategy)', icon: 'sparkle', tone: 'teal' },
    { title: 'Collaborate', sub: '(With Teachers)', icon: 'people', tone: 'rose' },
  ],
  tabs: [
    { key: 'all', label: 'Feed' },
    { key: 'from-learners', label: 'Questions' },
    { key: 'collaborations', label: 'Projects' },
    { key: 'ideas', label: 'Ideas' },
    { key: 'resources', label: 'Resources' },
  ],
};

/** Reference 5: the school's own dashboard, signed in as its admin. */
const schoolSpace: FeedFrame = {
  role: 'school',
  nav: [
    {
      items: nav([
        ['back', 'School Dashboard', 'arrowLeft', '/'],
        ['home', 'Network Home', 'home', '/network/school'],
        ['profile', 'Public School Profile', 'building', MY_SCHOOL],
        ['posts', 'Posts & Updates', 'edit', '/network'],
        ['admissions', 'Admissions', 'cap', '/admin/admissions'],
        ['messages', 'Messages', 'chat', '/messages'],
        ['settings', 'Settings', 'settings', '/admin/settings'],
      ]),
    },
  ],
  search: 'Search schools, people, opportunities...',
  create: false,
  hero: {
    lead: 'Showcase · Enrol ·',
    accent: 'Partner · Grow',
    break: true,
    sub: 'Promote your school, engage with learners and parents, attract talent and build lasting partnerships.',
    image: img.campus,
  },
  cards: [
    { title: 'Create Post', sub: '', icon: 'edit', tone: 'blue' },
    { title: 'Publish Event', sub: '', icon: 'calendar', tone: 'amber' },
    { title: 'Add Job (Vacancy)', sub: '', icon: 'briefcase', tone: 'green' },
    { title: 'Update Admissions', sub: '', icon: 'cap', tone: 'teal' },
    { title: 'Invite Partner', sub: '', icon: 'people', tone: 'rose' },
  ],
  tabs: [
    { key: 'all', label: 'School Feed' },
    { key: 'my-school', label: 'About' },
    { key: 'learning', label: 'Admissions' },
    { key: 'opportunities', label: 'Opportunities' },
    { key: 'events', label: 'Events' },
  ],
};

/** References 5 and 6: the teacher's and the school's own spaces. */
export const SPACE_FRAMES = { teacher: teacherSpace, school: schoolSpace } as const;

export interface PageParts {
  person: FeedHome['person'];
  account?: FeedHome['account'];
  /** The person's school: its profile link, name and crest for the menu. */
  school?: { name: string; href: string; crest?: Picture };
  posts: FeedHome['posts'];
  /** The data cards, after the page's own promos. */
  right: readonly RailCard[];
  /** The teacher space's "My Classes" row. */
  strip?: FeedHome['strip'];
  /** Real builds: the menu's counts by item key. Without it the design's sample counts stay. */
  counts?: Readonly<Record<string, number>>;
}

/** The menu's counts: the real ones when a page passes them (zero shows none), else the frame's own. */
function withCounts(sections: FeedHome['nav'], counts?: PageParts['counts']): FeedHome['nav'] {
  if (!counts) return sections;
  return sections.map((sec) => ({
    ...sec,
    items: sec.items.map(({ count: _sample, ...i }) => (counts[i.key] ? { ...i, count: counts[i.key] } : i)),
  }));
}

/** The menu with the person's own school: its profile behind "My School", and on the community page its own row. */
export function navWithSchool(frame: FeedFrame, school?: PageParts['school']): FeedHome['nav'] {
  if (!school) return frame.nav;
  return frame.nav.map((sec) => {
    const items = sec.items.map((i) => (i.key === 'my-school' || i.key === 'profile' ? { ...i, href: school.href } : i));
    const own = frame.role === 'parent' && sec.title === 'MY NETWORK';
    return { ...sec, items: own ? [{ key: 'school', label: school.name, icon: 'building' as const, href: school.href, crest: school.crest }, ...items] : items };
  });
}

/** A whole home feed: the frame's fixed copy with the person, their posts and the right-hand cards. */
export function feedHome(frame: FeedFrame, parts: PageParts): FeedHome {
  const { promos = [], composer, ...fixed } = frame;
  return {
    ...fixed,
    nav: withCounts(navWithSchool(frame, parts.school), parts.counts),
    person: parts.person,
    ...(parts.account ? { account: parts.account } : {}),
    ...(composer ? { composer: { ...composer, avatar: parts.person.avatar } } : {}),
    ...(parts.strip ? { strip: parts.strip } : {}),
    posts: parts.posts,
    right: [...promos, ...parts.right],
  };
}
