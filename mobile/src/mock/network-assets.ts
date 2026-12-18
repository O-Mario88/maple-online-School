/**
 * The School Network samples' shared people, schools, photos and helpers (references 1–6).
 * Illustrative.
 */
import { iconArt } from '@/components/picture';
import type { FeedAuthor, NavItem, RailCard, SchoolCard } from '@/lib/network/feed';

type Photo = number;

export const PROFILE = '/network/schools/riverside';

export const img = {
  daniel: require('@/assets/images/mock/pp-daniel.png') as Photo,
  achieng: require('@/assets/images/mock/livehub-tutor-1.png') as Photo,
  otieno: require('@/assets/images/mock/livehub-tutor-2.png') as Photo,
  samuel: require('@/assets/images/mock/pp-samuel.png') as Photo,
  wanjiku: require('@/assets/images/mock/home-teacher-2.png') as Photo,
  amina: require('@/assets/images/mock/pp-nakato.png') as Photo,
  crest: require('@/assets/images/mock/net-crest-riverside.png') as Photo,
  robotics: require('@/assets/images/mock/net-robotics.jpg') as Photo,
  trophy: require('@/assets/images/mock/net-trophy.jpg') as Photo,
  fair: require('@/assets/images/mock/net-science-fair.jpg') as Photo,
  classroom: require('@/assets/images/mock/net-teacher-class.jpg') as Photo,
  plant: require('@/assets/images/mock/net-plant.jpg') as Photo,
  recycle: require('@/assets/images/mock/net-recycle.jpg') as Photo,
  campus: require('@/assets/images/network-campus.jpg') as Photo,
  heroLearners: require('@/assets/images/network-hero-learners.jpg') as Photo,
  heroTeacher: require('@/assets/images/network-hero-teacher.jpg') as Photo,
  heroLearner: require('@/assets/images/network-learner-hero.jpg') as Photo,
  stories: require('@/assets/images/network-stories.jpg') as Photo,
  faces: [require('@/assets/images/mock/class-face-1.jpg') as Photo, require('@/assets/images/mock/class-face-2.jpg') as Photo, require('@/assets/images/mock/class-face-3.jpg') as Photo],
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
/** Daniel's teacher at Kampala Hill School, who teaches his live classes (learner home, Live Classes). */
export const achieng: FeedAuthor = { name: 'Ms. Achieng', badge: 'Teacher', context: 'Kampala Hill School', avatar: img.achieng };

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
