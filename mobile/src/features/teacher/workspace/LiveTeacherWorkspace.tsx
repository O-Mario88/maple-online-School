import { type ComponentType, createContext, useContext, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { API_URL } from '@/lib/api/client';

import {
  adaptTeacherMe,
  postTeacherAction,
  putTeacherWorkspaceSection,
  resolveTeacherAssets,
  type TeacherWorkspaceModule,
  useTeacherWorkspace,
} from './teacher-workspace-api';

export interface TeacherWorkspaceLiveContextValue {
  module: TeacherWorkspaceModule;
  saveSection: (section: Record<string, unknown>) => Promise<void>;
  runAction: (path: string, payload: Record<string, unknown>) => Promise<void>;
}

const TeacherWorkspaceLiveContext = createContext<TeacherWorkspaceLiveContextValue | null>(null);

/** Returns live Go API persistence helpers when rendered on real data, or `null` in mock design builds. */
export function useTeacherWorkspaceLive(): TeacherWorkspaceLiveContextValue | null {
  return useContext(TeacherWorkspaceLiveContext);
}

interface TeacherWorkspaceRouteProps<T> {
  module: TeacherWorkspaceModule;
  refWidth: number;
  bg?: string;
  loadingLabel: string;
  sample?: { section: T; me: TeacherMe } | null;
  renderDesk: (section: T, me: TeacherMe) => React.ReactNode;
  renderPhone: (section: T, me: TeacherMe) => React.ReactNode;
}

function FrameBody<T>({
  wide,
  width,
  refWidth,
  bg,
  section,
  me,
  renderDesk,
  renderPhone,
}: {
  wide: boolean;
  width: number;
  refWidth: number;
  bg: string;
  section: T;
  me: TeacherMe;
  renderDesk: (section: T, me: TeacherMe) => React.ReactNode;
  renderPhone: (section: T, me: TeacherMe) => React.ReactNode;
}) {
  if (!wide) return <>{renderPhone(section, me)}</>;
  return (
    <PageScroll style={{ backgroundColor: bg }}>
      <RefScale width={width} refWidth={refWidth}>
        {renderDesk(section, me)}
      </RefScale>
    </PageScroll>
  );
}

function LiveTeacherWorkspaceInner<T>({
  module,
  refWidth,
  bg = CANVAS,
  loadingLabel,
  renderDesk,
  renderPhone,
}: Omit<TeacherWorkspaceRouteProps<T>, 'sample'>) {
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const query = useTeacherWorkspace(module);

  const adapted = useMemo(() => {
    if (!query.data) return null;
    return {
      section: resolveTeacherAssets(query.data.section, API_URL) as T,
      me: adaptTeacherMe(query.data.me, API_URL),
    };
  }, [query.data]);

  const liveCtx = useMemo<TeacherWorkspaceLiveContextValue>(
    () => ({
      module,
      saveSection: async (section) => {
        await putTeacherWorkspaceSection(module, section);
        void query.refetch();
      },
      runAction: async (path, payload) => {
        await postTeacherAction(path, payload);
        void query.refetch();
      },
    }),
    [module, query],
  );

  if (query.isPending && !adapted) {
    return (
      <View style={[styles.stateWrap, { backgroundColor: bg }]}>
        <Loading label={loadingLabel} />
      </View>
    );
  }
  if (query.isError || !adapted) {
    return (
      <View style={[styles.stateWrap, { backgroundColor: bg }]}>
        <ErrorText message={query.error?.message ?? `Could not load ${loadingLabel.toLowerCase()}.`} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  return (
    <TeacherWorkspaceLiveContext.Provider value={liveCtx}>
      <FrameBody
        wide={wide}
        width={width}
        refWidth={refWidth}
        bg={bg}
        section={adapted.section}
        me={adapted.me}
        renderDesk={renderDesk}
        renderPhone={renderPhone}
      />
    </TeacherWorkspaceLiveContext.Provider>
  );
}

/**
 * Renders any Teacher Portal approved design view: uses `sample` in mock design builds,
 * or loads live Postgres data from `/api/v1/teacher/workspace/{module}/` in real builds.
 */
export function LiveTeacherWorkspace<T>({
  sample,
  bg = CANVAS,
  ...rest
}: TeacherWorkspaceRouteProps<T>) {
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (sample) {
    return (
      <FrameBody
        wide={wide}
        width={width}
        refWidth={rest.refWidth}
        bg={bg}
        section={sample.section}
        me={sample.me}
        renderDesk={rest.renderDesk}
        renderPhone={rest.renderPhone}
      />
    );
  }
  return <LiveTeacherWorkspaceInner {...rest} bg={bg} />;
}

interface LiveHostProps<T> {
  refWidth: number;
  bg: string;
  sample?: { section: T; me: TeacherMe } | null;
  desk: ComponentType<{ h: T }>;
  phone: ComponentType<{ h: T }>;
}

/** Renders the Teacher Live Host Console (mock or live `/api/v1/teacher/workspace/host/`). */
export function LiveTeacherHostWorkspace<T>({ refWidth, bg, sample, desk: Desk, phone: Phone }: LiveHostProps<T>) {
  return (
    <LiveTeacherWorkspace<T>
      module="host"
      refWidth={refWidth}
      bg={bg}
      sample={sample}
      loadingLabel="Loading live host console"
      renderDesk={(section) => <Desk h={section} />}
      renderPhone={(section) => <Phone h={section} />}
    />
  );
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
