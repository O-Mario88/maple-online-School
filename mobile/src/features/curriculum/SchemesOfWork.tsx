import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui';
import { Choice, Choices, FORM, FormCard, FormLabel, FormMessage, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { useMe } from '@/lib/auth/auth-context';
import { groupSchemes, SCHEME_NOTICE, type SchemeChoice, schemeLine, type SchemeSummary, STATUS } from '@/lib/curriculum/schemes';
import { useCreateScheme, useSchemes } from '@/lib/curriculum/schemes-queries';
import { schemeSchools } from '@/lib/roles';

/**
 * Curriculum › Schemes of Work (§47, docs/curriculum-cbc.md 6d): a school's teachers plan a term of one class and
 * subject from the verified curriculum, and its headteacher, deputy and director of studies approve them. Shown
 * only to a school's teachers and leaders; the server refuses anyone else.
 */
interface SchemesProps {
  onOpen: (id: number) => void;
  /** A button elsewhere on the page asks for the new-scheme form (audit A90). */
  starting?: boolean;
  /** The form that button opened has closed. */
  onStarted?: () => void;
}

export function SchemesOfWork({ onOpen, starting = false, onStarted }: SchemesProps) {
  const me = useMe();
  const writes = me.data ? schemeSchools(me.data.memberships).length > 0 : false;
  const page = useSchemes(writes);
  const [creating, setCreating] = useState(false);
  if (!writes) return null;
  const groups = groupSchemes(page.data?.schemes ?? []);
  const close = () => {
    setCreating(false);
    onStarted?.();
  };
  const choices = page.data?.choices ?? [];
  const manySchools = choices.length > 1;

  return (
    <View style={styles.wrap}>
      <FormCard title="Schemes of Work">
        <Text style={styles.body}>{SCHEME_NOTICE}</Text>
        {page.isPending ? <ActivityIndicator color={FORM.blue} accessibilityLabel="Loading the schemes of work" /> : null}
        <FormMessage text={page.error?.message} />
        <SchemeList title="Waiting for your approval" schemes={groups.waiting} manySchools={manySchools} onOpen={onOpen} action="Review" />
        <SchemeList title="Your schemes" schemes={groups.mine} manySchools={manySchools} onOpen={onOpen} action="Open" />
        {page.data && groups.mine.length === 0 ? <Text style={styles.muted}>You have not started a scheme of work yet.</Text> : null}
        <SchemeList title="Your school’s schemes" schemes={groups.school} manySchools={manySchools} onOpen={onOpen} action="Open" />
        {choices.length > 0 ? (
          <View style={styles.actions}>
            <OutlineButton label="New Scheme of Work" onPress={() => setCreating(true)} />
          </View>
        ) : null}
      </FormCard>
      <NewSchemeSheet
        visible={creating || starting}
        choices={choices}
        onClose={close}
        onCreated={(id) => {
          close();
          onOpen(id);
        }}
      />
    </View>
  );
}

interface ListProps {
  title: string;
  schemes: readonly SchemeSummary[];
  manySchools: boolean;
  action: string;
  onOpen: (id: number) => void;
}

function SchemeList({ title, schemes, manySchools, action, onOpen }: ListProps) {
  if (schemes.length === 0) return null;
  return (
    <View>
      <FormLabel>{title}</FormLabel>
      {schemes.map((s, i) => {
        const name = `${s.class_name} ${s.subject_name}`;
        const status = STATUS[s.status];
        return (
          <View key={s.id} style={[styles.row, i > 0 && styles.rule]}>
            <View style={styles.rowText}>
              <View style={styles.titleRow}>
                <Text style={styles.title}>{name}</Text>
                <Badge label={status.label} tone={status.tone} />
              </View>
              <Text style={styles.muted}>{schemeLine(s)}</Text>
              {manySchools ? <Text style={styles.muted}>{s.school_name}</Text> : null}
            </View>
            <OutlineButton label={action} accessibilityLabel={`${action} the ${name} scheme of work, ${s.term_name}`} onPress={() => onOpen(s.id)} />
          </View>
        );
      })}
    </View>
  );
}

interface SheetProps {
  visible: boolean;
  choices: readonly SchemeChoice[];
  onClose: () => void;
  onCreated: (id: number) => void;
}

/** A term, a class the school teaches and one of its subjects, and whether to start from the curriculum's topics. */
function NewSchemeSheet({ visible, choices, onClose, onCreated }: SheetProps) {
  const create = useCreateScheme();
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const [termId, setTermId] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [fromCurriculum, setFromCurriculum] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  const school = choices.find((c) => c.school_id === schoolId) ?? (choices.length === 1 ? choices[0] : undefined);
  const klass = school?.classes.find((c) => c.id === classId);

  const pickSchool = (id: number) => {
    setSchoolId(id);
    setTermId(null);
    setClassId(null);
    setSubjectId(null);
  };
  const pickClass = (id: number) => {
    setClassId(id);
    setSubjectId(null);
  };

  const start = async () => {
    if (!school || termId == null || !klass || subjectId == null) {
      setProblem('Choose a term, a class and a subject.');
      return;
    }
    setProblem(null);
    const sent = await create.submit({ term_id: termId, class_level_id: klass.id, subject_id: subjectId, from_curriculum: fromCurriculum });
    if (sent.status === 'done') onCreated(sent.value.id);
  };

  return (
    <FormSheet visible={visible} title="New Scheme of Work" onClose={onClose}>
      <View style={styles.sheet}>
        {choices.length > 1 ? (
          <>
            <FormLabel>School</FormLabel>
            <Choices>
              {choices.map((c) => (
                <Choice key={c.school_id} label={c.school_name} on={school?.school_id === c.school_id} onPress={() => pickSchool(c.school_id)} />
              ))}
            </Choices>
          </>
        ) : null}
        {school ? (
          <>
            <FormLabel>Term</FormLabel>
            {school.terms.length === 0 ? <Text style={styles.muted}>{school.school_name} has no terms yet. Its leaders add them under Academics.</Text> : null}
            <Choices>
              {school.terms.map((t) => (
                <Choice key={t.id} label={t.name} on={termId === t.id} onPress={() => setTermId(t.id)} />
              ))}
            </Choices>
            <FormLabel>Class</FormLabel>
            {school.classes.length === 0 ? <Text style={styles.muted}>You teach no class at {school.school_name} yet. Its leaders set who teaches each class.</Text> : null}
            <Choices>
              {school.classes.map((c) => (
                <Choice key={c.id} label={c.name} on={classId === c.id} onPress={() => pickClass(c.id)} />
              ))}
            </Choices>
          </>
        ) : null}
        {klass ? (
          <>
            <FormLabel>Subject</FormLabel>
            <Choices>
              {klass.subjects.map((s) => (
                <Choice key={s.id} label={s.name} on={subjectId === s.id} onPress={() => setSubjectId(s.id)} />
              ))}
            </Choices>
          </>
        ) : null}
        <FormLabel>Weeks</FormLabel>
        <Choices>
          <Choice label="The term’s curriculum topics" on={fromCurriculum} onPress={() => setFromCurriculum(true)} />
          <Choice label="Start with no weeks" on={!fromCurriculum} onPress={() => setFromCurriculum(false)} />
        </Choices>
        <Text style={styles.muted}>
          {fromCurriculum
            ? 'The curriculum’s topics for the term, in its order, over the weeks their periods take, with each topic’s competency and learning outcomes. Move, add and remove weeks to fit your term.'
            : 'Add each week yourself from the class and subject’s topics.'}
        </Text>
        <FormMessage text={problem ?? create.error?.message} />
        <PrimaryButton label="Start the Scheme" busy={create.busy} onPress={start} />
      </View>
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 16 },
  body: { fontSize: 13.5, lineHeight: 20, color: FORM.body },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  title: { flexShrink: 1, fontSize: 14.5, fontWeight: '700', color: FORM.ink },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 220, gap: 3 },
  rule: { borderTopWidth: 1, borderTopColor: FORM.line },
  sheet: { gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
