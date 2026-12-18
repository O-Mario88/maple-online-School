/**
 * Sample data for the learner's Account pages: profile, learning preferences and settings for Daniel (Senior 3), the
 * same learner every other learner page shows. The subjects are the electives his school offers in S3; the
 * compulsory ones are locked in, so none of them is a chip, and he takes no elective (his plan lists his five subjects).
 */
export const learnerAccount = {
  profile: { name: 'Daniel Okello', grade: 'S3', school: 'Kampala Hill School', learnerId: 'MLP-UG-2026-004812', guardian: 'Grace Namukasa (Mum) · approved', phone: '+256 772 ••• 418' },
  grades: ['S2', 'S3', 'S4', 'S5', 'S6'],
  curriculum: 'Uganda CBC · Uganda',
  subjects: ['Entrepreneurship', 'Information and Communication Technology', 'Kiswahili', 'Religious Education'],
  chosen: ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'English'],
  goals: [15, 30, 45, 60],
  goal: 30,
  studyTimes: ['Before school', 'After school', 'Evening', 'Weekends'],
  studyTime: 'After school',
  settings: [
    // Off, as the live room's design shows the teacher's video (Low-data mode opens it on the whiteboard).
    { label: 'Low-data mode', detail: 'Audio and whiteboard only in live classes', on: false },
    { label: 'Download lessons on Wi-Fi only', detail: 'Saves your mobile data', on: true },
    { label: 'Study reminders', detail: 'A nudge at your study time', on: true },
    { label: 'Show me on squad leaderboards', detail: 'Squad mates see your weekly points', on: true },
    { label: 'Messages from teachers by SMS', detail: 'When you have no internet', on: false },
  ],
};
