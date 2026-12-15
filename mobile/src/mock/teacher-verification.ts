/** Sample data for Image 2: Teacher Verification & KYC Credentials Upload (/(teacher)/verification). */
import { VERIFICATION_COPY, type VerificationKyc } from '@/features/teacher/verification/verification-data';

import { photos } from './photos';

export const verificationKyc: VerificationKyc = {
  avatar: photos.teacherHome.sarah,
  name: 'Sarah N.',
  username: '@sarahn',
  roleTitle: 'Mathematics Teacher & Online Tutor',
  ...VERIFICATION_COPY,
  statusItems: [
    {
      id: 'vs-1',
      title: 'Identity Verification',
      subtitle: 'Document uploaded • 2 Oct 2026, 10:24 AM',
      done: true,
    },
    {
      id: 'vs-2',
      title: 'Academic Qualifications',
      subtitle: 'Not submitted',
      done: false,
    },
    {
      id: 'vs-3',
      title: 'Teaching Credentials',
      subtitle: 'Not submitted',
      done: false,
    },
    {
      id: 'vs-4',
      title: 'Review & Approval',
      subtitle: 'Pending submission',
      done: false,
    },
  ],
};

export type { VerificationKyc };

