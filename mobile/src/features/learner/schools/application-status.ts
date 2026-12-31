/** What the School Network says about an application once it is sent: where the school's decision stands. */
import type { NetApplication } from './networkData';

type Status = NetApplication['status'];

const LINE: Partial<Record<NonNullable<Status>, (school: string) => string>> = {
  admitted: (school) => `Place offered by ${school}`,
  declined: (school) => `No place offered by ${school}`,
  enrolled: (school) => `Enrolled at ${school}`,
};

const TITLE: Partial<Record<NonNullable<Status>, string>> = { admitted: 'Place offered', declined: 'No place offered', enrolled: 'Enrolled' };

const TEXT: Partial<Record<NonNullable<Status>, (school: string) => string>> = {
  admitted: (school) => `${school} has offered you a place. It will confirm your enrolment when you join.`,
  declined: (school) => `${school} could not offer you a place this time. You can apply to another school.`,
  enrolled: (school) => `${school} has confirmed your enrolment.`,
};

/** One line: "Submitted to X", or the school's decision. */
export const sentLine = (status: Status, school: string): string => (status && LINE[status]?.(school)) || `Submitted to ${school}`;

export const sentTitle = (status: Status): string => (status && TITLE[status]) || 'Application submitted';

export const sentText = (status: Status, school: string): string =>
  (status && TEXT[status]?.(school)) || `${school} has your application. They decide on admission and will reply in your Messages.`;
