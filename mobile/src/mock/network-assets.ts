/**
 * The School Network samples' shared people, schools, photos and helpers (references 1–6).
 * Illustrative.
 */
import { iconArt } from '@/components/picture';
import type { FeedAuthor, NavItem, RailCard, SchoolCard } from '@/lib/network/feed';

type Photo = number;

export const PROFILE = '/network/schools/riverside';

export const img = {
  daniel: require('./images/pp-daniel.png') as Photo,
  achieng: require('./images/livehub-tutor-1.png') as Photo,
  otieno: require('./images/livehub-tutor-2.png') as Photo,
  samuel: require('./images/pp-samuel.png') as Photo,
  wanjiku: require('./images/home-teacher-2.png') as Photo,
  amina: require('./images/pp-nakato.png') as Photo,
  crest: require('./images/net-crest-riverside.png') as Photo,
  robotics: require('./images/net-robotics.jpg') as Photo,
  trophy: require('./images/net-trophy.jpg') as Photo,
  fair: require('./images/net-science-fair.jpg') as Photo,
  classroom: require('./images/net-teacher-class.jpg') as Photo,
  plant: require('./images/net-plant.jpg') as Photo,
  recycle: require('./images/net-recycle.jpg') as Photo,
  campus: require('@/assets/images/network-campus.jpg') as Photo,
  heroLearners: require('@/assets/images/network-hero-learners.jpg') as Photo,
  heroTeacher: require('@/assets/images/network-hero-teacher.jpg') as Photo,
  heroLearner: require('@/assets/images/network-learner-hero.jpg') as Photo,
  stories: require('@/assets/images/network-stories.jpg') as Photo,
  faces: [require('./images/class-face-1.jpg') as Photo, require('./images/class-face-2.jpg') as Photo, require('./images/class-face-3.jpg') as Photo],
};

/** Schools without a crest in the references' set get an icon tile in their colours. */
export const crestOf = {
  hillview: iconArt('school', 'amber'),
  lakeside: iconArt('building', 'blue'),
  greenfields: iconArt('leaf', 'green'),
  bright: iconArt('leaf', 'teal'),
  eau: iconArt('cap', 'amber'),
  brookfield: iconArt('school', 'blue'),
};

export const riverside: FeedAuthor = { name: 'Riverside Secondary School', verified: true, context: 'Secondary School', avatar: img.crest, school: true };
export const achieng: FeedAuthor = { name: 'Ms. Achieng S.', verified: true, badge: 'Teacher', context: 'Riverside Secondary School', avatar: img.achieng };

/** A post's photo set: the lead, two beside it and six more. */
export const gallery = [img.robotics, img.trophy, img.campus, img.fair, img.classroom, img.robotics, img.trophy, img.campus, img.fair];

export function riversideCard(action: string, links: readonly string[], featured: boolean): SchoolCard {
  return {
    name: 'Riverside Secondary School',
    verified: true,
    kind: 'Secondary School',
    place: 'Nairobi, Kenya',
    blurb: 'A leading secondary school nurturing confident, creative and globally prepared learners.',
    photo: img.campus,
    crest: img.crest,
    stats: [
      { value: '1,200', label: 'Learners', icon: 'cap' },
      { value: 'A Level,', label: 'IGCSE', icon: 'award' },
      { value: 'Boarding', label: '& Day', icon: 'building' },
      { value: 'STEM, Arts', label: '& Sports', icon: 'leaf' },
    ],
    action,
    follow: featured,
    links,
    featured,
  };
}

export function trending(title: string, tags: readonly [string, number][]): RailCard {
  return { kind: 'trending', title, tags: tags.map(([tag, posts]) => ({ tag, posts })) };
}

export function nav(items: readonly [string, string, NavItem['icon'], string, number?][]): NavItem[] {
  return items.map(([key, label, icon, href, count]) => ({ key, label, icon, href, ...(count ? { count } : {}) }));
}
