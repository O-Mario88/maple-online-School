import { router } from 'expo-router';

import { Badge, Body, Button, Card, ErrorText, Grid, Loading, ProgressBar, Row, Screen, Segmented, Stat, useShell } from '@/components/ui';
import { CommandCurriculumCard } from '@/features/command/CommandCurriculumCard';
import { LiveCommandHome } from '@/features/command/home/LiveCommandHome';
import { CmdHead, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { useUnreadCount } from '@/lib/inbox/queries';
import { HomeStats } from '@/features/home/HomeStats';
import { LearnersEntryCard } from '@/features/insights/LearnersEntryCard';
import { LiveParentHome } from '@/features/parent/LiveParentHome';
import {
  PARENT_HOME_REF_WIDTH,
  ParentHomeDesk,
  ParentHomePhone,
} from '@/features/parent/ParentHomeViews';
import { LiveDashboard, SampleDashboard } from '@/features/learner/home/LearnerHome';
import { RefScale } from '@/features/public/home/RefScale';
import { mockData } from '@/lib/mock';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { LiveSchoolHomeAudit, LiveSchoolHomeClassMastery, LiveSchoolHomeStats } from '@/features/school/live/LiveSchoolHome';
import { SchoolCurriculumCard } from '@/features/school/live/SchoolCurriculumCard';
import { ReportsSection } from '@/features/shared/ReportsSection';
import { TodaySection } from '@/features/shared/TodaySection';
import { ClassesSection } from '@/features/teacher/ClassesSection';
import { LiveTeacherHome, SampleTeacherHome } from '@/features/teacher/home/TeacherHome';
import type { Me } from '@/lib/api/client';
import { useAuth, useMe } from '@/lib/auth/auth-context';
import { addressName, greeting, humanize } from '@/lib/home';
import { type Portal, PORTAL_LABELS } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';
import { homeFor } from '@/lib/roles';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

// Each portal's home uses the matching role's title and subtitle.
const PORTAL_ROLE: Readonly<Record<Portal, string>> = {
  learner: 'student',
  teacher: 'teacher',
  parent: 'parent',
  school: 'institution',
  command: 'admin',
};

export default function HomeScreen() {
  const me = useMe();
  const { portal, portals, setPortal } = usePortal();
  const { wide } = useShell();
  const { signOut } = useAuth();
  const { width } = useWindowDimensions();
  const unread = useUnreadCount();

  if (me.isPending) {
    return (
      <Screen>
        <Loading label="Loading your account" />
      </Screen>
    );
  }
  if (me.isError) {
    return (
      <Screen title="Something went wrong">
        <ErrorText message={me.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => me.refetch()} />
      </Screen>
    );
  }

  const user = me.data;
  const now = new Date();
  const firstName = addressName(user.full_name);
  const home = homeFor(PORTAL_ROLE[portal]);
  if (portal === 'learner') {
    // The learner home: the design's sample in design builds, the API in real ones.
    const sample = mockData()?.learner.learnerDashboard;
    return sample ? <SampleDashboard d={sample} /> : <LiveDashboard firstName={firstName} />;
  }
  if (portal === 'teacher') {
    // The teacher home: standardized to the learner typography & layout, on sample data or the Go API.
    const sample = mockData()?.teacher.teacherHome;
    return sample ? <SampleTeacherHome h={sample} /> : <LiveTeacherHome firstName={firstName} />;
  }
  if (portal === 'parent') {
    const parentHome = mockData()?.family.parentHome;
    if (!parentHome) return <LiveParentHome />;
    // Design build: the parent dashboard reference (Image 2), with multi-child switcher and cross-school QR/login claiming.
    if (!wide) return <ParentHomePhone p={parentHome} />;
    return (
      <PageScroll style={{ backgroundColor: Maple.blueSoft }}>
        <RefScale width={width} refWidth={PARENT_HOME_REF_WIDTH}>
          <ParentHomeDesk p={parentHome} />
        </RefScale>
      </PageScroll>
    );
  }
  // School dashboard sits in the same admin frame (sidebar, top bar, signed-in
  // person) as every other school page, so moving between them never swaps the shell.
  if (portal === 'school') {
    const schoolAdmin = mockData()?.schoolAdmin;
    const roleLabel = user.memberships[0]?.role ? humanize(user.memberships[0].role) : 'School Admin';
    const adminMe = schoolAdmin?.me ?? {
      name: user.full_name,
      role: roleLabel,
      initial: firstName.slice(0, 1).toUpperCase(),
      notifications: 0,
    };
    const title = `${greeting(now)}, ${firstName}`;
    const body = (
      <View style={dash.body}>
        <HomeStats portal={portal} user={user} />
        <PortalHome portal={portal} user={user} />
      </View>
    );
    if (!wide) {
      return (
        <AdminPhone me={adminMe}>
          <PageHead phone title={title} subtitle={home.subtitle} />
          {body}
        </AdminPhone>
      );
    }
    return (
      <AdminDesk me={adminMe} search="Search students, payments, or reports..." active="Dashboard">
        <PageHead title={title} subtitle={home.subtitle} />
        {body}
      </AdminDesk>
    );
  }
  // Maple Command home sits in the same dark Command frame as every /command/* page so the sidebar never swaps.
  if (portal === 'command') {
    const cmdMe = {
      name: user.full_name,
      role: 'Global Administrator',
      notifications: unread.data ?? 0,
    };
    const title = `${greeting(now)}, ${firstName}`;
    const body = (
      <View style={dash.body}>
        <HomeStats portal={portal} user={user} />
        <PortalHome portal={portal} user={user} />
      </View>
    );
    if (!wide) {
      return (
        <CommandPhone me={cmdMe}>
          <PageHead phone title={title} subtitle={home.subtitle} />
          {body}
        </CommandPhone>
      );
    }
    return (
      <CommandDesk me={cmdMe} search="Search schools, users, invoices, audit logs, or pages..." active="Home">
        <CmdHead icon="home" section="Home" title={title} subtitle={home.subtitle} />
        {body}
      </CommandDesk>
    );
  }
  const today = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Screen
      width="wide"
      eyebrow={`${today} · ${home.title}`}
      title={`${greeting(now)}, ${firstName}`}
      subtitle={home.subtitle}>
      {/* Design builds switch modes with the mode button in the header, so the chips would repeat it. */}
      {!wide && portals.length > 1 && !mockData() ? (
        <Segmented
          label="Switch portal"
          options={portals.map((p) => ({ value: p, label: PORTAL_LABELS[p] }))}
          value={portal}
          onChange={setPortal}
        />
      ) : null}
      <HomeStats portal={portal} user={user} />
      <PortalHome portal={portal} user={user} />
      {!wide ? <Button label="Sign out" variant="secondary" icon="logout" onPress={signOut} /> : null}
    </Screen>
  );
}

function PortalHome({ portal, user }: { portal: Portal; user: Me }) {
  const mock = mockData();
  switch (portal) {
    case 'school': {
      const lead = mock?.school.leadership;
      const audit = mock?.school.audit;
      return (
        <>
          {lead ? (
            <Grid min={180}>
              <Stat label="Student attendance" value={`${Math.round(lead.studentAttendance * 100)}%`} detail="Across 6 streams" icon="check" tone="good" />
              <Stat label="Teacher attendance" value={`${Math.round(lead.teacherAttendance * 100)}%`} detail="Active today" icon="people" tone="info" />
              <Stat label="Syllabus coverage" value={`${Math.round(lead.syllabusCoverage * 100)}%`} detail="Term 3 target: 75%" icon="book" tone="accent" />
              <Stat label="Fee collection" value={`${Math.round(lead.feeCollection * 100)}%`} detail="Term 3 invoices" icon="wallet" tone="good" />
            </Grid>
          ) : (
            <LiveSchoolHomeStats />
          )}
          <Grid min={380}>
            <TodaySection />
            <LearnersEntryCard />
            <QuickActions
              actions={[
                { title: 'School fees', detail: 'Bill classes, record payments, export the ledger', href: '/admin/finance/fees', icon: 'wallet' },
                { title: 'Staff and set-up', detail: 'Invite teachers and manage your school', href: '/admin/onboarding', icon: 'school' },
                { title: 'Curriculum', detail: 'The Uganda subjects your classes follow', href: '/curriculum', icon: 'map' },
                { title: 'Messages', detail: 'Every conversation between staff and families', href: '/messages', icon: 'chat' },
              ]}
            />
            {lead ? (
              <Card title="Class mastery & syllabus coverage" icon="chart">
                {lead.byClass.map((c) => (
                  <ProgressBar
                    key={c.class}
                    label={`${c.class} · Attendance ${Math.round(c.attendance * 100)}% · Mastery ${Math.round(c.mastery * 100)}%`}
                    value={c.coverage}
                    tone={c.coverage >= 0.7 ? 'good' : 'warning'}
                  />
                ))}
              </Card>
            ) : (
              <LiveSchoolHomeClassMastery />
            )}
            <ClassesSection />
            <ReportsSection staff />
            <SchoolsCard user={user} />
            {audit ? (
              <Card title="Recent school audit log" icon="shield">
                {audit.map((a) => (
                  <Row key={`${a.when}-${a.action}`} title={a.action} detail={`${a.who} · ${a.when}`} />
                ))}
              </Card>
            ) : (
              <LiveSchoolHomeAudit />
            )}
            {/* Not in the dashboard's design: after the cards it shows, so its first screen stays the design's. */}
            {!mock ? <SchoolCurriculumCard user={user} /> : null}
          </Grid>
        </>
      );
    }
    case 'parent':
      return null;
    case 'command': {
      const cmd = mock?.command;
      if (!cmd) {
        return (
          <>
            <LiveCommandHome />
            <Grid min={380}>
              <CommandCurriculumCard />
              <QuickActions
                actions={[
                  { title: 'Curriculum', detail: 'National curricula schools start from', href: '/curriculum', icon: 'map' },
                  { title: 'Library moderation', detail: 'Review items shared with every school', href: '/learn/library', icon: 'library' },
                ]}
              />
            </Grid>
          </>
        );
      }
      return (
        <>
          <Grid min={180}>
            {cmd.northStar.map((n) => (
              <Stat key={n.label} label={n.label} value={n.value} detail={n.delta || undefined} icon="chart" tone="accent" />
            ))}
          </Grid>
          <Grid min={380}>
            <Card title="Trust & safety queue" icon="flag">
              {cmd.trustQueue.map((t) => (
                <Row
                  key={t.id}
                  title={`${t.kind} · ${t.subject}`}
                  detail={t.ai}
                  badge={<Badge label={t.priority} tone={t.priority === 'urgent' || t.priority === 'high' ? 'warning' : 'neutral'} />}
                  onPress={() => router.navigate('/command/trust')}
                />
              ))}
            </Card>
            <Card title="School adoption pipeline" icon="school">
              {cmd.pipeline.map((p) => (
                <Row
                  key={p.school}
                  title={p.school}
                  detail={`${p.teachersActive} active teachers · ${p.learners} learners`}
                  badge={<Badge label={p.stage} tone={p.stage === 'Contract' ? 'good' : 'accent'} />}
                  onPress={() => router.navigate('/command/institutions')}
                />
              ))}
            </Card>
            <Card title="Platform operations health" icon="live">
              {cmd.ops.map((o) => (
                <Row
                  key={o.label}
                  title={o.label}
                  detail={o.value}
                  badge={<Badge label={o.ok ? 'Healthy' : 'Attention'} tone={o.ok ? 'good' : 'warning'} />}
                  onPress={() => router.navigate('/command/ops')}
                />
              ))}
            </Card>
            <QuickActions
              actions={[
                { title: 'Curriculum', detail: 'National curricula schools start from', href: '/curriculum', icon: 'map' },
                { title: 'Library moderation', detail: 'Review items shared with every school', href: '/learn/library', icon: 'library' },
              ]}
            />
          </Grid>
        </>
      );
    }
    default:
      return null;
  }
}

interface QuickAction {
  title: string;
  detail: string;
  href: '/fees' | '/admin/finance/fees' | '/admin/onboarding' | '/curriculum' | '/learn/library' | '/messages';
  icon: 'wallet' | 'school' | 'map' | 'library' | 'chat';
}

function QuickActions({ actions }: { actions: readonly QuickAction[] }) {
  return (
    <Card title="Quick actions" icon="sparkle">
      {actions.map((a) => (
        <Row key={a.href} icon={a.icon} title={a.title} detail={a.detail} onPress={() => router.navigate(a.href)} />
      ))}
    </Card>
  );
}


function SchoolsCard({ user }: { user: Me }) {
  return (
    <Card title="Your schools" icon="school">
      {user.memberships.length === 0 ? (
        <Body muted>You haven’t joined a school yet.</Body>
      ) : (
        user.memberships.map((m) => (
          <Row
            key={`${m.institution_id}-${m.role}`}
            title={m.institution_name}
            detail={humanize(m.role)}
            badge={m.status === 'active' ? undefined : <Badge label={humanize(m.status)} tone="warning" />}
          />
        ))
      )}
    </Card>
  );
}

const dash = StyleSheet.create({ body: { gap: 16, marginTop: 16 } });
