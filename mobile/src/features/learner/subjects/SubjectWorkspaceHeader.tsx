/**
 * Persistent Subject Workspace header (Reference Images 1 & 2):
 * - Breadcrumb bar: Subjects > Class > Subject [> Term > Topic]
 * - Compact Subject Header banner: icon badge, Subject name + class pill, curriculum label,
 *   and real computed Terms / Topics / Learning Outcomes / Resources metrics
 * - 8 persistent Subject Navigation Tabs + Subject Settings button
 * - Compact panel collapse & Focus Mode controls
 */
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap, Type } from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { levelLabel, type LibrarySubject } from './subject-library';
import { subjectLook } from './SubjectParts';
import { type HeaderMetrics, WORKSPACE_TABS, type WorkspaceTab } from './subject-workspace';

interface SubjectWorkspaceHeaderProps {
  subject: LibrarySubject;
  curriculum: string;
  metrics: HeaderMetrics;
  activeTab: WorkspaceTab;
  selectedTerm: 1 | 2 | 3 | null;
  selectedTopicName: string | null;
  wide: boolean;
  focusMode: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onClearTopic: () => void;
  onOpenSettings: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleFocus: () => void;
}

export function SubjectWorkspaceHeader({
  subject,
  curriculum,
  metrics,
  activeTab,
  selectedTerm,
  selectedTopicName,
  wide,
  focusMode,
  leftOpen,
  rightOpen,
  onSelectTab,
  onClearTopic,
  onOpenSettings,
  onToggleLeft,
  onToggleRight,
  onToggleFocus,
}: SubjectWorkspaceHeaderProps) {
  const [strip, placed] = useOpenTabInView(activeTab);
  const look = subjectLook(subject.name);
  const fullLevel = levelLabel(subject.level.name);

  if (focusMode) {
    return (
      <View style={st.focusBar}>
        <View style={st.focusLeft}>
          <Tap
            role="link"
            label={`Return to ${subject.name} resources`}
            onPress={onToggleFocus}
            style={st.crumbLink}
            hoverStyle={st.hoverSoft}>
            <Icon name="chevronLeft" size={IconSize.inline} color={Maple.blueText} />
            <Type role="label">{`${subject.name} (${subject.level.name})`}</Type>
          </Tap>
          {selectedTopicName ? (
            <Type role="meta" lines={1}>{`· ${selectedTopicName}`}</Type>
          ) : null}
        </View>
        <Button
          label="Exit Focus Mode"
          icon="shrink"
          variant="secondary"
          size="compact"
          onPress={onToggleFocus}
        />
      </View>
    );
  }

  return (
    <View style={st.wrap}>
      {/* Breadcrumb + Workspace Controls */}
      <View style={st.crumbBar}>
        <View style={st.crumbs}>
          <Tap
            role="link"
            label="Back to Subjects"
            onPress={() => router.push('/learn/subjects')}
            style={st.crumbLink}
            hoverStyle={st.hoverSoft}>
            <Icon name="arrowLeft" size={IconSize.inline} color={Maple.blueText} />
            <Type role="meta">Subjects</Type>
          </Tap>
          <Icon name="chevronRight" size={IconSize.inline - 2} color={Maple.faint} />
          <Tap
            role="link"
            label={`${fullLevel} subjects`}
            onPress={() => router.push({ pathname: '/learn/subjects', params: { level: String(subject.level.id) } })}
            style={st.crumbLink}
            hoverStyle={st.hoverSoft}>
            <Type role="meta">{fullLevel}</Type>
          </Tap>
          <Icon name="chevronRight" size={IconSize.inline - 2} color={Maple.faint} />
          <Tap
            role="button"
            label={`${subject.name}, show all terms and topics`}
            onPress={onClearTopic}
            style={st.crumbLink}
            hoverStyle={st.hoverSoft}>
            <Type role="label">{subject.name}</Type>
          </Tap>
          {selectedTerm ? (
            <>
              <Icon name="chevronRight" size={IconSize.inline - 2} color={Maple.faint} />
              <Type role="meta">{`Term ${selectedTerm}`}</Type>
            </>
          ) : null}
          {selectedTopicName ? (
            <>
              <Icon name="chevronRight" size={IconSize.inline - 2} color={Maple.faint} />
              <Type role="meta" lines={1}>
                {selectedTopicName}
              </Type>
            </>
          ) : null}
        </View>

        <View style={st.controls}>
          {wide ? (
            <>
              <Tap
                role="button"
                label={leftOpen ? 'Collapse curriculum panel' : 'Show curriculum panel'}
                onPress={onToggleLeft}
                style={[st.ctrlBtn, !leftOpen && st.ctrlBtnOff]}
                hoverStyle={st.hoverSoft}>
                <Icon
                  name={leftOpen ? 'panelLeftClose' : 'panelLeftOpen'}
                  size={IconSize.inline}
                  color={Maple.blueText}
                />
                <Type role="meta">{leftOpen ? 'Curriculum' : 'Show Curriculum'}</Type>
              </Tap>
              <Tap
                role="button"
                label={rightOpen ? 'Collapse context panel' : 'Show context panel'}
                onPress={onToggleRight}
                style={[st.ctrlBtn, !rightOpen && st.ctrlBtnOff]}
                hoverStyle={st.hoverSoft}>
                <Icon name="layers" size={IconSize.inline} color={Maple.blueText} />
                <Type role="meta">{rightOpen ? 'Context' : 'Show Context'}</Type>
              </Tap>
              <Tap
                role="button"
                label="Enter Focus Mode"
                onPress={onToggleFocus}
                style={st.ctrlBtn}
                hoverStyle={st.hoverSoft}>
                <Icon name="expand" size={IconSize.inline} color={Maple.blueText} />
                <Type role="meta">Focus</Type>
              </Tap>
            </>
          ) : (
            <>
              <Tap
                role="button"
                label="Open Curriculum Structure"
                onPress={onToggleLeft}
                style={st.ctrlBtn}
                hoverStyle={st.hoverSoft}>
                <Icon name="layers" size={IconSize.inline} color={Maple.blueText} />
                <Type role="meta">Topics</Type>
              </Tap>
              <Tap
                role="button"
                label="Open Learning Tools"
                onPress={onToggleRight}
                style={st.ctrlBtn}
                hoverStyle={st.hoverSoft}>
                <Icon name="bulb" size={IconSize.inline} color={Maple.blueText} />
                <Type role="meta">Context</Type>
              </Tap>
            </>
          )}
        </View>
      </View>

      {/* Compact Subject Header Banner (Reference Images 1 & 2) */}
      <View style={st.banner}>
        <View style={st.identity}>
          <View style={st.iconBadge}>
            <Icon name={look.icon} size={IconSize.feature} color={Maple.white} />
          </View>
          <View style={st.idText}>
            <View style={st.titleRow}>
              <Type role="displayCard" lines={1}>
                {subject.name}
              </Type>
              <View style={st.classPill}>
                <Type role="label">{subject.level.name}</Type>
              </View>
            </View>
            <Type role="bodySecondary" lines={1}>
              {[fullLevel, curriculum].filter(Boolean).join(' · ')}
            </Type>
          </View>
        </View>

        <View style={[st.metrics, !wide && st.metricsPhone]}>
          <MetricCell icon="book" value={String(metrics.terms)} label="Terms" even={!wide} />
          <MetricCell icon="layers" value={String(metrics.topics)} label="Topics" divided even={!wide} />
          <MetricCell icon="target" value={String(metrics.outcomes)} label="Outcomes" divided even={!wide} />
          <MetricCell icon="clipboard" value={String(metrics.resources)} label="Resources" divided even={!wide} />
        </View>
      </View>

      {/* 8 Persistent Subject Navigation Tabs + Subject Settings */}
      <View style={st.tabStrip}>
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          accessibilityLabel="Parts of this subject"
          contentContainerStyle={st.tabList}>
          {WORKSPACE_TABS.map((t) => {
            const on = activeTab === t.key;
            return (
              <View key={t.key} onLayout={placed(t.key)}>
                <Tap
                  role="tab"
                  selected={on}
                  label={t.label}
                  onPress={() => onSelectTab(t.key)}
                  style={[st.tab, on && st.tabActive]}
                  hoverStyle={on ? undefined : st.hoverSoft}>
                  <Icon
                    name={t.icon}
                    size={IconSize.inline}
                    color={on ? Maple.white : Maple.secondary}
                  />
                  <Type role="label" tone={on ? 'onDark' : 'default'}>
                    {t.label}
                  </Type>
                </Tap>
              </View>
            );
          })}
        </ScrollView>
        <Tap
          role="button"
          label="Subject Settings"
          onPress={onOpenSettings}
          style={st.settingsBtn}
          hoverStyle={st.hoverSoft}>
          <Icon name="settings" size={IconSize.inline} color={Maple.secondary} />
          {wide ? <Type role="meta">Subject Settings</Type> : null}
        </Tap>
      </View>
    </View>
  );
}

function MetricCell({
  icon,
  value,
  label,
  divided = false,
  even = false,
}: {
  icon: IconName;
  value: string;
  label: string;
  divided?: boolean;
  even?: boolean;
}) {
  return (
    <View
      style={[st.metric, even && st.metricEven, divided && st.metricRule]}
      accessible
      accessibilityLabel={`${label}: ${value}`}>
      <Icon name={icon} size={IconSize.inline} color={Maple.blue} />
      <Type role="cardTitle">{value}</Type>
      <Type role="meta">{label}</Type>
    </View>
  );
}

const BADGE_SIZE = 48;

const st = StyleSheet.create({
  wrap: { gap: Space.xs },
  focusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.md,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
  },
  focusLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  crumbBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.xs,
  },
  crumbs: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xxs, flex: 1, minWidth: 180 },
  crumbLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xxs,
    borderRadius: Radii.control,
  },
  controls: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.white,
  },
  ctrlBtnOff: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.md,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.md,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    backgroundColor: Maple.blueSoft,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flex: 1, minWidth: 220 },
  iconBadge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: Radii.card,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idText: { flex: 1, minWidth: 0, gap: Space.xxs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, flexWrap: 'wrap' },
  classPill: {
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Maple.warningSoft,
  },
  metrics: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs, maxWidth: '100%' },
  metric: {
    alignItems: 'center',
    paddingHorizontal: Space.sm,
    gap: Space.xxs,
    minWidth: 64,
  },
  /** A phone's row holds all four, each an equal share. */
  metricsPhone: { width: '100%', flexWrap: 'nowrap', gap: 0 },
  metricEven: { flex: 1, minWidth: 0, paddingHorizontal: Space.xxs },
  metricRule: { borderLeftWidth: 1, borderLeftColor: Maple.blueLine },
  tabStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
  },
  tabList: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingRight: Space.xs },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
  },
  tabActive: { backgroundColor: Maple.blue },
  settingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  hoverSoft: { backgroundColor: Maple.blueSoft },
});
