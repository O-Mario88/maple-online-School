/**
 * The school leader's curriculum at a glance on their home (/), from the API: schemes of work waiting for approval
 * (docs/curriculum-cbc.md 6d), library items waiting for academic review (6c), classes with their subjects set (6a)
 * and learner arrangements (6b, for the headteacher, deputy and director of studies only). Each row opens the page
 * that does the work. Nothing is counted until it has loaded.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { Badge, Card, ErrorText, Loading, Row } from '@/components/ui';
import type { Me } from '@/lib/api/client';
import { useSchemes } from '@/lib/curriculum/schemes-queries';
import { useReviewQueue } from '@/lib/library/queries';
import { accommodationSchools, leaderSchools } from '@/lib/roles';
import { useSchoolAccommodations } from '@/lib/school/accommodations-queries';
import { useSchoolOfferings } from '@/lib/school/offerings-queries';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Rows({ schoolId, schoolName, canArrange }: { schoolId: number; schoolName: string; canArrange: boolean }) {
  const schemes = useSchemes(true);
  const reviews = useReviewQueue(true);
  const offerings = useSchoolOfferings(schoolId);
  const accommodations = useSchoolAccommodations(schoolId, canArrange);
  const queries = canArrange ? [schemes, reviews, offerings, accommodations] : [schemes, reviews, offerings];
  const failed = queries.find((q) => q.isError)?.error;
  const loading = queries.some((q) => q.isPending);

  const card = (body: ReactNode) => (
    <Card title="Curriculum" subtitle={schoolName} icon="map">
      {body}
    </Card>
  );
  if (failed) return card(<ErrorText message={failed.message} />);
  if (loading) return card(<Loading label="Loading your school's curriculum" />);

  const own = (schemes.data?.schemes ?? []).filter((s) => s.school_id === schoolId);
  const waiting = own.filter((s) => s.status === 'submitted').length;
  const approved = own.filter((s) => s.status === 'approved').length;
  const toReview = (reviews.data?.items ?? []).filter((item) => item.owner_institution === schoolId).length;
  const reviewed = (reviews.data?.reviewed_libraries ?? []).includes(schoolId);
  const classes = offerings.data?.classes ?? [];
  const set = classes.filter((c) => c.set).length;
  const arrangements = (accommodations.data?.accommodations ?? []).filter((a) => !a.withdrawn_at).length;

  return card(
    <>
      <Row
        icon="clipboard"
        title="Schemes of work"
        detail={own.length > 0 ? `${waiting} waiting for approval · ${approved} approved` : 'No schemes of work written yet'}
        badge={own.length > 0 ? <Badge label={waiting > 0 ? `${waiting} waiting` : 'Up to date'} tone={waiting > 0 ? 'warning' : 'good'} /> : undefined}
        onPress={() => router.push('/curriculum')}
      />
      <Row
        icon="library"
        title="Library review"
        detail={reviewed ? `${plural(toReview, 'item')} waiting for review before learners see them` : 'Items are published without academic review'}
        badge={<Badge label={toReview > 0 ? `${toReview} to review` : reviewed ? 'Review on' : 'Review off'} tone={toReview > 0 ? 'warning' : reviewed ? 'good' : 'neutral'} />}
        onPress={() => router.push('/library-review')}
      />
      <Row
        icon="book"
        title="Subjects by class"
        detail={classes.length > 0 ? `${set} of ${plural(classes.length, 'class', 'classes')} have their subjects set` : 'Choose the subjects your school teaches in each class'}
        onPress={() => router.push('/admin/academics')}
      />
      {canArrange ? (
        <Row
          icon="people"
          title="Learner arrangements"
          detail={arrangements > 0 ? `${plural(arrangements, 'arrangement')} in place` : 'Arrange General Science or Sign Language for eligible learners'}
          badge={<Badge label={`${arrangements} active`} tone={arrangements > 0 ? 'good' : 'neutral'} />}
          onPress={() => router.push('/admin/academics')}
        />
      ) : null}
    </>,
  );
}

/** The card for the first school the user leads; nothing for anyone else. */
export function SchoolCurriculumCard({ user }: { user: Me }) {
  const school = leaderSchools(user.memberships)[0];
  if (!school) return null;
  const canArrange = accommodationSchools(user.memberships).some((s) => s.id === school.id);
  return <Rows schoolId={school.id} schoolName={school.name} canArrange={canArrange} />;
}
