/** Sample data for Class Mastery Heatmap & 1-Click Intervention Centre (/(teacher)/learners). */
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';

import { photos } from './photos';
import { Maple } from '@/constants/maple';

export interface MasteryStudentRow {
  id: string;
  name: string;
  photo: number;
  drawerPhoto?: number;
  scores: readonly [number, number, number, number, number, number, number, number];
  overall: number;
  status: 'On Track' | 'Needs Support' | 'At Risk';
}

export const masteryHeatmap = {
  course: 'O-Level Mathematics',
  term: 'Term 3',
  studentsCount: 32,
  sideNav: [
    { label: 'All My Students', icon: 'people' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Learner Progress', icon: 'chart' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Mastery Heatmap', icon: 'grid' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Intervention Centre', icon: 'book' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Parent Updates', icon: 'chat' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Reports', icon: 'clipboard' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Notes', icon: 'notes' as IconName, go: '/teach/learners' as TeacherDest },
    { label: 'Groups', icon: 'people' as IconName, go: '/teach/class-spaces' as TeacherDest },
    { label: 'Settings', icon: 'settings' as IconName, go: '/teach/learners' as TeacherDest },
  ],
  myClasses: [
    { id: 'mc-1', title: 'O-Level Mathematics', color: Maple.blue, active: true },
    { id: 'mc-2', title: 'O-Level Science', color: Maple.successText, active: false },
    { id: 'mc-3', title: 'Form 3 Advanced Maths', color: Maple.warning, active: false },
    { id: 'mc-4', title: 'Holiday Bootcamp', color: Maple.error, active: false },
  ],
  kpis: [
    { id: 'total', value: '32', label: 'Total Students', icon: 'people' as IconName, color: Maple.blue, bg: Maple.blueSelected },
    { id: 'ontrack', value: '18', label: 'On Track (56%)', icon: 'check' as IconName, color: Maple.successText, bg: Maple.successSoft },
    { id: 'support', value: '8', label: 'Needs Support (25%)', icon: 'info' as IconName, color: Maple.warning, bg: Maple.warningSoft },
    { id: 'atrisk', value: '5', label: 'At Risk (16%)', icon: 'alert' as IconName, color: Maple.error, bg: Maple.errorSoft },
    { id: 'nodata', value: '1', label: 'Not Enough Data (3%)', icon: 'help' as IconName, color: Maple.secondary, bg: Maple.blueSoft },
  ],
  competencies: [
    { key: 'num', label: 'Number\n& Algebra', singleLine: 'Number & Algebra', avg: 76, avgTone: 'green' as const },
    { key: 'eq', label: 'Equations\n& Inequalities', singleLine: 'Equations & Inequalities', avg: 71, avgTone: 'green' as const },
    { key: 'fn', label: 'Functions', singleLine: 'Functions', avg: 75, avgTone: 'green' as const },
    { key: 'gr', label: 'Graphs', singleLine: 'Graphs', avg: 75, avgTone: 'green' as const },
    { key: 'geo', label: 'Geometry\n& Measures', singleLine: 'Geometry & Measures', avg: 73, avgTone: 'green' as const },
    { key: 'trig', label: 'Trigonometry', singleLine: 'Trigonometry', avg: 67, avgTone: 'yellow' as const },
    { key: 'stat', label: 'Statistics', singleLine: 'Statistics', avg: 72, avgTone: 'green' as const },
    { key: 'prob', label: 'Problem\nSolving', singleLine: 'Problem Solving', avg: 78, avgTone: 'green' as const },
  ],
  overallAvg: 73,
  students: [
    {
      id: 'm-1',
      name: 'Amina K.',
      photo: photos.teacherHome.aisha,
      scores: [92, 88, 95, 90, 85, 78, 88, 92],
      overall: 89,
      status: 'On Track',
    },
    {
      id: 'm-2',
      name: 'Daniel O.',
      photo: photos.teacherHome.daniel,
      drawerPhoto: photos.teacherHome.sarah,
      scores: [66, 58, 72, 70, 62, 55, 60, 68],
      overall: 64,
      status: 'Needs Support',
    },
    {
      id: 'm-3',
      name: 'Grace A.',
      photo: photos.teacherHome.grace,
      scores: [94, 90, 88, 86, 91, 84, 89, 93],
      overall: 89,
      status: 'On Track',
    },
    {
      id: 'm-4',
      name: 'James T.',
      photo: photos.teacherHome.emmanuel,
      scores: [48, 44, 56, 54, 46, 41, 49, 57],
      overall: 49,
      status: 'At Risk',
    },
    {
      id: 'm-5',
      name: 'Mary N.',
      photo: photos.classTiles[4],
      scores: [89, 92, 85, 87, 90, 82, 88, 91],
      overall: 88,
      status: 'On Track',
    },
    {
      id: 'm-6',
      name: 'Peter K.',
      photo: photos.teacherHome.peter,
      scores: [71, 64, 68, 72, 69, 60, 66, 74],
      overall: 68,
      status: 'Needs Support',
    },
    {
      id: 'm-7',
      name: 'Sarah L.',
      photo: photos.classTiles[2],
      scores: [95, 90, 92, 88, 94, 91, 90, 96],
      overall: 92,
      status: 'On Track',
    },
    {
      id: 'm-8',
      name: 'David M.',
      photo: photos.classTiles[1],
      scores: [48, 45, 52, 50, 47, 40, 49, 55],
      overall: 48,
      status: 'At Risk',
    },
    {
      id: 'm-9',
      name: 'Esther W.',
      photo: photos.classFaces[2],
      scores: [83, 78, 80, 82, 79, 76, 81, 85],
      overall: 81,
      status: 'On Track',
    },
    {
      id: 'm-10',
      name: 'Isaac R.',
      photo: photos.classTiles[3],
      scores: [69, 62, 66, 70, 64, 58, 62, 68],
      overall: 65,
      status: 'Needs Support',
    },
  ] as MasteryStudentRow[],
};

export type MasteryHeatmap = typeof masteryHeatmap;
