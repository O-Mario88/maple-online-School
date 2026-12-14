import { type Href, router } from 'expo-router';

import { Badge, Button, Card, Loading, Row, Screen } from '@/components/ui';
import { useSchools } from '@/lib/school/queries';
import { useMembers, useSetMemberStatus } from '@/lib/school/roster-queries';
import { toast } from '@/lib/toast';

export function LiveAdminSettings() {
  const schools = useSchools();
  const members = useMembers();
  const setStatus = useSetMemberStatus();

  return (
    <Screen title="School Settings & Roles" subtitle="Manage staff and learner access across your school">
      {schools.isPending || members.isPending ? <Loading label="Loading school settings" /> : null}
      <Card title="School memberships" icon="people" action={<Button label="Invite staff" compact onPress={() => router.push('/admin/onboarding' as Href)} />}>
        {(members.data ?? []).map((m) => (
          <Row
            key={m.id}
            icon="person"
            title={m.full_name}
            detail={`${m.email} · ${m.role}`}
            badge={
              m.status === 'pending' ? (
                <Badge label="Pending acceptance" tone="warning" />
              ) : (
                <Button
                  label={m.status === 'active' ? 'Suspend' : 'Reactivate'}
                  compact
                  variant="secondary"
                  onPress={() =>
                    void setStatus
                      .submit({ id: m.id, status: m.status === 'active' ? 'suspended' : 'active' })
                      .then((r) => (r.status === 'failed' ? toast(r.error.message) : toast('Membership updated.')))
                  }
                />
              )
            }
          />
        ))}
      </Card>
    </Screen>
  );
}
