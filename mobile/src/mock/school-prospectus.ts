/**
 * What the School Network's sample schools show of their life beyond results (Edwin's School Connect mockups 04, 05
 * and 18, approved 19 Dec 2026), by School Network slug: their teachers, sports, clubs and Competency-Based Curriculum
 * projects. The seeder (api/cmd/seed-design/prospectus.go) stores it on the schools of mock/school-network.ts, so the
 * comparison and the profile read the same records. Illustrative.
 */
import type { ImageSourcePropType } from 'react-native';

import { photos } from './photos';

export interface SampleProject {
  readonly title: string;
  readonly area: string;
  readonly classLabel: string;
  readonly photo?: ImageSourcePropType;
}

export interface SampleProspectus {
  readonly teachers: number;
  readonly sports: readonly string[];
  readonly clubs: readonly string[];
  /** In the order the school shows them. */
  readonly projects: readonly SampleProject[];
}

const { irrigation, solar, jam } = photos.prospectus.projects;

export const schoolProspectus: Readonly<Record<'lakeview' | 'greenhill' | 'kigezi', SampleProspectus>> = {
  lakeview: {
    teachers: 87,
    sports: ['Football', 'Netball', 'Athletics', 'Rugby', 'Basketball'],
    clubs: ['Robotics', 'Debate', 'Environmental', 'Music'],
    projects: [
      { title: 'Smart Irrigation for School Gardens', area: 'Agriculture', classLabel: 'Senior 3', photo: irrigation },
      { title: 'Solar Power for Boarding Houses', area: 'Physics', classLabel: 'Senior 4', photo: solar },
      { title: 'Value Addition: Pineapple Jam', area: 'Entrepreneurship', classLabel: 'Senior 2', photo: jam },
    ],
  },
  greenhill: {
    teachers: 52,
    sports: ['Football', 'Rugby', 'Netball', 'Volleyball', 'Athletics'],
    clubs: ['Debate', 'Entrepreneurship', 'Music'],
    projects: [
      { title: 'Solar Water Pump', area: 'Physics', classLabel: 'Senior 4' },
      { title: 'Green Campus', area: 'Geography', classLabel: 'Senior 2' },
      { title: 'Community Health Outreach', area: 'Biology', classLabel: 'Senior 3' },
    ],
  },
  kigezi: {
    teachers: 108,
    sports: ['Football', 'Basketball', 'Netball', 'Lawn Tennis', 'Athletics'],
    clubs: ['Young Farmers', 'Debate', 'Art & Design'],
    projects: [
      { title: 'School Poultry Unit', area: 'Agriculture', classLabel: 'Senior 3' },
      { title: 'Plastic Recycling', area: 'Chemistry', classLabel: 'Senior 2' },
      { title: 'Digital Heritage Archive', area: 'History', classLabel: 'Senior 4' },
    ],
  },
};
