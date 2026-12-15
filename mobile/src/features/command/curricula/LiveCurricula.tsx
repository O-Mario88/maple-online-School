/**
 * Maple Command › Global Curriculum & Living Past-Paper Master Taxonomies in real builds: the design's own page
 * (CurriculaDesk on a desk, CurriculaPhone on a phone, each in the Command frame) on the frameworks from the Go API,
 * with every control going to the API or saving what it says. While the page loads, or when it doesn't, the frame
 * stays and says so.
 */
import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { type CurriculaData, CurriculaDesk, type CurriculaLive, CurriculaPhone } from '@/features/command/views/CurriculaViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import { useCurriculaActions, useCurriculaPage } from './curricula-api';
import { curriculaDesign, frameworkJson, subjectTemplateCsv, templateFileName } from './curricula-data';

const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
const SEARCH = 'Search curricula, subjects, grades, or past papers...';
/** The framework whose syllabus Maple holds in full: Uganda's, on the curriculum page. */
const SYLLABUS_HELD = 'uneb';
const SAVE_FAILED = 'Couldn’t save the file. Please try again.';

function useLive(): CurriculaLive {
  const act = useCurriculaActions();
  return useMemo<CurriculaLive>(
    () => ({
      ...act,
      exportTemplate: (f, subjects, versions) => {
        const name = `${f.short}-template-v${f.version}.json`;
        const bytes = new TextEncoder().encode(frameworkJson(f, subjects, versions)).buffer as ArrayBuffer;
        saveFile(name, bytes, 'application/json')
          .then((why) => toast(why ?? `${f.short} template exported (JSON).`))
          .catch(() => toast(SAVE_FAILED));
      },
      downloadTemplate: (f, s, extra) => {
        const name = templateFileName(f, s);
        saveCsv(name, subjectTemplateCsv(f, s, extra))
          .then(() => toast(`${name} saved: ${s.name}’s grades and topics.`))
          .catch(() => toast(SAVE_FAILED));
      },
      viewSyllabus: (f) => {
        if (f.id === SYLLABUS_HELD) return router.push('/curriculum');
        toast(`The ${f.short} syllabus isn’t loaded into Maple yet.`);
      },
    }),
    [act],
  );
}

export function LiveCurricula(_: { title?: string }) {
  const { wide } = useShell();
  const q = useCurriculaPage();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  const design = useMemo(() => (q.data ? curriculaDesign(q.data, API_URL) : null), [q.data]);
  const live = useLive();
  if (design && design.frameworks.length > 0) {
    const c: CurriculaData = { me: person, curricula: design };
    return wide ? <CurriculaDesk c={c} live={live} /> : <CurriculaPhone c={c} live={live} />;
  }
  const body = q.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load the curricula." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </View>
  ) : design ? (
    <ErrorText message="No curricula are set up yet." />
  ) : (
    <Loading label="Loading the curricula" />
  );
  return wide ? (
    <CommandDesk me={person} search={SEARCH} active="Curricula">
      <CmdHead
        icon="library"
        title="Global Curriculum & Living Past-Paper Master Taxonomies"
        subtitle="Manage shared national curriculum templates, subject taxonomies, and living past-paper banks for schools and teachers to clone from."
      />
      {body}
    </CommandDesk>
  ) : (
    <CommandPhone me={person}>{body}</CommandPhone>
  );
}

const styles = StyleSheet.create({
  state: { gap: 12, alignItems: 'flex-start' },
});
