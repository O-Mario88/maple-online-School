/**
 * Parent Automated "Week in Learning" Report & Private Send Encouragement Card (§51–58):
 * Separates learning engagement from demonstrated mastery, highlights week-over-week growth,
 * protects private reading notes / peer Study Squad conversations / restricted answer keys,
 * and enables parents to send private constructive encouragement.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Grid, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import {
  formatMinutes,
  useParentWeeklyReport,
  useSendEncouragement,
} from '@/lib/mastery/collaborative';
import { toast } from '@/lib/toast';

/** The weekly report on the parent's child; the design build shows its sample report. */
export function ParentWeeklyReportPanel({ childId }: { childId?: number }) {
  const query = useParentWeeklyReport(childId);
  const send = useSendEncouragement(childId);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sent, setSent] = useState(false);

  const report = query.data;
  if (query.isError) {
    return (
      <View style={st.panel}>
        <Type role="bodySecondary">Couldn’t load this week’s report. Please try again.</Type>
      </View>
    );
  }
  if (!report) return null;
  const a = report.achievements;
  const imp = report.academic_improvement;

  const handleSend = () => {
    send.mutate(report.suggested_encouragement, {
      onSuccess: () => {
        setSent(true);
        setSheetOpen(false);
        toast('Encouragement sent privately to your child.');
      },
      onError: (e) => toast(e.message),
    });
  };

  return (
    <View style={st.panel}>
      <View style={st.head}>
        <View style={st.iconTile}>
          <Icon name="heart" size={IconSize.standard} color={Maple.blue} />
        </View>
        <View style={st.grow}>
          <Type role="eyebrow">AUTOMATED WEEKLY LEARNING SUMMARY</Type>
          <Type role="sectionTitle">{report.title}</Type>
          <Type role="meta">{report.academic_class}</Type>
        </View>
        {imp.delta_pts != null ? (
          <Badge
            label={`${imp.previous_mastery_pct ?? 0}% → ${imp.current_mastery_pct ?? 0}% (${imp.delta_pts >= 0 ? '+' : ''}${imp.delta_pts} pts)`}
            tone={imp.delta_pts >= 0 ? 'good' : 'info'}
          />
        ) : null}
        {report.suggested_encouragement ? (
          <Button
            label={sent ? 'Encouragement Sent' : 'Send Encouragement'}
            size="compact"
            icon="heart"
            variant={sent ? 'secondary' : 'primary'}
            onPress={() => setSheetOpen(true)}
          />
        ) : null}
      </View>

      {/* Weekly Achievements Grid */}
      <Grid min={150}>
        <Tile label="Books Completed" value={String(a.books_completed)} />
        <Tile label="Notes Studied" value={String(a.notes_studied)} />
        <Tile label="Active Learning" value={formatMinutes(a.active_learning_minutes)} />
        <Tile label="Videos Completed" value={String(a.videos_completed)} />
        <Tile label="Live Classes" value={`${a.live_classes_attended}/${a.live_classes_eligible}`} />
        <Tile label="Assignments Passed" value={String(a.assignments_passed)} />
        <Tile label="Exercises 100%" value={String(a.exercises_fully_passed)} />
        <Tile label="Past Papers Passed" value={String(a.past_papers_passed)} />
        <Tile label="Study Squad" value={String(a.study_squad_contributions)} />
        <Tile label="Skills Mastered" value={String(a.new_skills_mastered)} highlight />
      </Grid>

      <View style={st.messageBox}>
        <Type role="label">A Message for You as a Parent</Type>
        <Type role="bodySecondary">
          {report.parent_message || 'This week’s message isn’t available right now. The figures above are up to date.'}
        </Type>
        <Type role="meta">{`Study Squad: ${report.study_squad_summary}`}</Type>
      </View>

      <View style={st.privacyRow}>
        <Icon name="lock" size={IconSize.inline - 2} color={Maple.secondary} />
        <Type role="meta" style={st.grow}>
          {report.privacy_notice}
        </Type>
      </View>

      <Sheet visible={sheetOpen} title="Send Encouragement" onClose={() => setSheetOpen(false)}>
        <View style={st.sheetBody}>
          <Type role="bodySecondary">
            Your message will appear privately in your child’s Maple workspace (never shared publicly).
          </Type>
          <View style={st.quoteBox}>
            <Type role="label">{`“${report.suggested_encouragement}”`}</Type>
          </View>
          <View style={st.actions}>
            <Button label="Cancel" variant="secondary" size="compact" onPress={() => setSheetOpen(false)} />
            <Button
              label={send.isPending ? 'Sending…' : 'Send Private Message'}
              size="compact"
              onPress={handleSend}
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

function Tile({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={[st.tile, highlight && st.tileHighlight]}>
      <Type role="meta">{label}</Type>
      <Type role="cardTitle">{value}</Type>
    </View>
  );
}

const st = StyleSheet.create({
  panel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  iconTile: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 200, gap: 2 },
  tile: {
    flexGrow: 1,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xxs,
  },
  tileHighlight: {
    backgroundColor: Maple.successSoft,
    borderColor: Palette.green200,
  },
  messageBox: {
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: Space.xxs,
  },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  sheetBody: { gap: Space.sm },
  quoteBox: {
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.warningSoft,
    borderWidth: 1,
    borderColor: Palette.amber200,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.xs },
});
