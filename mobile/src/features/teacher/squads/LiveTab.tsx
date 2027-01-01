/** "Live sessions": the squad's discussion as it runs, with its pinned question, who is there, and the chat beside it. */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, IconTap, LinkButton, PageButton, PageCard } from '@/features/learner/activity/parts';
import type { IconName } from '@/lib/icons';

import { initialsOf, type LiveMessage, type LivePerson, type LiveSession, squadOf } from './squads-page';
import { MarkOf } from './squads-parts';
import type { SquadsPageState } from './useSquadsPage';

const MESSAGE_MAX = 2000;
const FACES = ['👍', '👏', '🙂', '🤔', '✅'] as const;

function VideoTile({ person, across }: { person: LivePerson; across: 2 | 3 }) {
  const name = person.host ? `${person.by.name} · Host` : person.by.name;
  const says = [name, person.speaking && 'speaking', person.muted && 'muted', person.hand && 'hand raised'].filter(Boolean).join(', ');
  return (
    <View style={[styles.cell, across === 3 ? styles.third : styles.half]}>
      <View style={[styles.video, person.speaking && styles.speaking]} accessible accessibilityLabel={says}>
        {person.picture ? (
          <Image source={person.picture} decorative style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={styles.disc}>
            <Text aria-hidden style={styles.initials}>{initialsOf(person.by.name)}</Text>
          </View>
        )}
        <View style={styles.plates}>
          <View style={styles.plate}>
            {person.hand ? <Icon name="hand" size={14} color={Maple.goldSoft} /> : null}
            <Text style={styles.plateText} numberOfLines={1}>
              {name}
            </Text>
          </View>
          {person.muted ? (
            <View style={styles.plate}>
              <Icon name="micOff" size={14} color={Maple.white} />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Control({ icon, label, on = false, onPress }: { icon: IconName; label: string; on?: boolean; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={label} selected={on} style={[styles.control, on && styles.controlOn]} hoverStyle={styles.controlHover}>
      <Icon name={icon} size={20} color={Maple.navy} />
      <Text style={styles.controlText}>{label}</Text>
    </Tap>
  );
}

function Controls({ s, onChat }: { s: SquadsPageState; onChat: () => void }) {
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [hand, setHand] = useState(false);
  const [more, setMore] = useState(false);
  return (
    <View style={ui.stack}>
      <View style={styles.controls}>
        <Control icon={muted ? 'micOff' : 'mic'} label={muted ? 'Unmute' : 'Mute'} on={muted} onPress={() => setMuted(!muted)} />
        <Control icon={camera ? 'video' : 'videoOff'} label={camera ? 'Camera' : 'Camera off'} on={!camera} onPress={() => setCamera(!camera)} />
        <Control icon="screen" label={sharing ? 'Stop sharing' : 'Share'} on={sharing} onPress={() => setSharing(!sharing)} />
        <Control icon="hand" label={hand ? 'Lower hand' : 'Raise hand'} on={hand} onPress={() => setHand(!hand)} />
        <Control icon="more" label="More" on={more} onPress={() => setMore(!more)} />
        <View style={styles.split} />
        <Tap onPress={() => void s.actions.endSession().catch(() => undefined)} label="End session" style={styles.end} hoverStyle={styles.endHover}>
          <Icon name="hangUp" size={18} color={Maple.white} />
          <Text style={styles.endText}>End session</Text>
        </Tap>
      </View>
      {more ? (
        <View style={[ui.wrap, styles.more]}>
          <LinkButton label="Show the chat" plain onPress={onChat} />
        </View>
      ) : null}
    </View>
  );
}

export function LiveMain({ s, live, phone, onChat }: { s: SquadsPageState; live: LiveSession; phone: boolean; onChat: () => void }) {
  const squad = squadOf(s.view.squads, live.squad);
  const task = s.view.tasks.find((t) => t.id === live.task);
  return (
    <>
      <View style={ui.card}>
        <View style={ui.between}>
          <View style={[ui.row, ui.grow, styles.title]}>
            <View style={styles.live}>
              <Text style={styles.liveText}>● LIVE</Text>
            </View>
            <Text style={ui.title} accessibilityRole="header">
              {live.title}
            </Text>
          </View>
          <View style={ui.row}>
            <Icon name="clock" size={18} color={Maple.secondary} />
            <Text style={ui.strong}>{live.clock}</Text>
            <Icon name="barsUp" size={18} color={Maple.success} />
          </View>
        </View>
        <View style={ui.row}>
          <Icon name="video" size={20} color={Maple.blue} />
          <Text style={ui.text}>{`${squad?.name ?? ''} • ${live.people.length} participants`}</Text>
        </View>
        {live.pinned ? (
          <View style={styles.pinned}>
            <Icon name="pushPin" size={18} color={Maple.navy} />
            <Text style={[ui.text, ui.grow]}>
              <Text style={styles.pinnedLabel}>PINNED QUESTION: </Text>
              {live.pinned}
            </Text>
          </View>
        ) : null}
        <View style={styles.grid}>
          {live.people.map((p) => (
            <VideoTile key={p.by.name} person={p} across={phone ? 2 : 3} />
          ))}
        </View>
        <Controls s={s} onChat={onChat} />
      </View>
      {task ? (
        <View style={[ui.card, styles.task]}>
          <MarkOf mark={task.mark} />
          <View style={[ui.grow, ui.stackTight, styles.taskName]}>
            <Text style={ui.strong}>{task.title}</Text>
            <Text style={ui.quiet}>{`Group project · ${squad?.name ?? ''}`}</Text>
          </View>
          <PageButton look="quiet" trailing="external" label="View task" onPress={() => s.openTask(task.id)} />
        </View>
      ) : null}
    </>
  );
}

export type LivePanel = 'chat' | 'people' | 'files';

function FileRow({ name }: { name: string }) {
  return (
    <View style={styles.file}>
      <Icon name="doc" size={18} color={Maple.errorText} />
      <Text style={[ui.label, ui.grow]}>{name}</Text>
    </View>
  );
}

function Said({ m }: { m: LiveMessage }) {
  return (
    <View style={styles.said}>
      <Face face={m.by.face} name={m.by.name} size={36} />
      <View style={[ui.grow, ui.stackTight]}>
        <View style={ui.wrap}>
          <Text style={ui.strong}>{m.by.name}</Text>
          {m.teacher ? (
            <View style={styles.role}>
              <Text style={styles.roleText}>Teacher</Text>
            </View>
          ) : null}
          <Text style={ui.quiet}>{m.time}</Text>
        </View>
        <View style={styles.bubble}>
          <Text style={ui.text}>{m.text}</Text>
          {m.file ? <FileRow name={m.file} /> : null}
        </View>
      </View>
    </View>
  );
}

function Composer({ s }: { s: SquadsPageState }) {
  const [text, setText] = useState('');
  const [faces, setFaces] = useState(false);
  const attach = s.actions.attach;
  const send = () => {
    const words = text.trim();
    if (!words) return;
    void s.actions
      .say(words)
      .then(() => setText(''))
      .catch(() => undefined);
  };
  return (
    <View style={ui.stack}>
      {faces ? (
        <View style={ui.wrap}>
          {FACES.map((f) => (
            <Tap key={f} onPress={() => setText((t) => `${t}${f}`)} label={`Add ${f}`} style={styles.face} hoverStyle={styles.controlHover}>
              <Text style={ui.text}>{f}</Text>
            </Tap>
          ))}
        </View>
      ) : null}
      <View style={styles.composer}>
        <TextInput value={text} onChangeText={setText} onSubmitEditing={send} placeholder="Message the squad..." placeholderTextColor={Maple.muted} accessibilityLabel="Message the squad" maxLength={MESSAGE_MAX} style={[ui.input, styles.box]} />
        {attach ? <IconTap icon="paperclip" label="Share a file" onPress={() => void attach().catch(() => undefined)} /> : null}
        <IconTap icon="smile" label="Add a face" onPress={() => setFaces(!faces)} />
        <Tap onPress={send} disabled={!text.trim()} label="Send" style={[styles.send, !text.trim() && styles.sendOff]} hoverStyle={styles.sendHover}>
          <Icon name="send" size={18} color={text.trim() ? Maple.white : Maple.disabledText} />
        </Tap>
      </View>
    </View>
  );
}

export function LiveSide({ s, live, panel, setPanel }: { s: SquadsPageState; live: LiveSession; panel: LivePanel; setPanel: (panel: LivePanel) => void }) {
  const files = live.messages.filter((m) => m.file);
  const hand = live.people.find((p) => p.hand);
  const tabs: readonly { readonly key: LivePanel; readonly label: string }[] = [
    { key: 'chat', label: 'Chat' },
    { key: 'people', label: `People (${live.people.length})` },
    { key: 'files', label: 'Files' },
  ];
  return (
    <View style={ui.card}>
      <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Beside the session">
        {tabs.map((t) => (
          <Tap key={t.key} role="tab" selected={t.key === panel} label={t.label} onPress={() => setPanel(t.key)} style={styles.tab}>
            <Text style={[styles.tabText, t.key === panel && styles.tabTextOn]}>{t.label}</Text>
            {t.key === panel ? <View style={styles.tabUnder} /> : null}
          </Tap>
        ))}
      </View>
      {hand ? (
        <View style={styles.raised}>
          <Icon name="hand" size={18} color={Maple.warningText} />
          <Text style={[ui.text, ui.grow]}>{`${hand.by.name} raised a hand`}</Text>
          <LinkButton plain label="Acknowledge" onPress={() => void s.actions.acknowledge(hand.by.name).catch(() => undefined)} />
        </View>
      ) : null}
      {panel === 'chat' ? (
        <>
          <View style={ui.stack}>
            {live.messages.map((m) => (
              <Said key={m.id} m={m} />
            ))}
          </View>
          <Composer s={s} />
        </>
      ) : null}
      {panel === 'people'
        ? live.people.map((p) => (
            <View key={p.by.name} style={ui.row}>
              <Face face={p.by.face} name={p.by.name} size={36} />
              <Text style={[ui.strong, ui.grow]}>{p.by.name}</Text>
              <Text style={ui.quiet}>{p.host ? 'Host' : p.hand ? 'Hand raised' : p.muted ? 'Muted' : 'Speaking'}</Text>
            </View>
          ))
        : null}
      {panel === 'files' ? files.length > 0 ? files.map((m) => <FileRow key={m.id} name={`${m.file} · ${m.by.name}`} />) : <Text style={ui.text}>No file has been shared.</Text> : null}
    </View>
  );
}

/** When nothing is running: the next discussion, or how to plan one. */
export function NoSession({ s }: { s: SquadsPageState }) {
  const next = s.view.upcoming;
  return (
    <PageCard title="No session is running" icon="video">
      <Text style={ui.text}>{next ? `Next: ${next.title}, ${squadOf(s.view.squads, next.squad)?.name ?? ''} · ${next.when}${next.call ? '' : ', in the squad’s chat'}` : 'No discussion is planned.'}</Text>
      {next?.call ? (
        <View style={ui.row}>
          <PageButton icon="playLine" label="Start session" onPress={s.actions.startSession} />
        </View>
      ) : null}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  title: { minWidth: 220 },
  live: { paddingHorizontal: Space.sm, paddingVertical: 3, borderRadius: Radii.control, backgroundColor: Maple.errorText },
  liveText: { ...TypeScale.meta, fontWeight: '700', color: Maple.white },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  pinnedLabel: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -Space.xxs },
  cell: { padding: Space.xxs },
  third: { width: '33.333%' },
  half: { width: '50%' },
  video: { aspectRatio: 3 / 2, borderRadius: Radii.controlLarge, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.navy, borderWidth: 3, borderColor: Maple.navy },
  speaking: { borderColor: Maple.success },
  disc: { width: 64, height: 64, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSelected },
  initials: { ...TypeScale.sectionTitle, fontWeight: '700', color: Maple.navy },
  plates: { position: 'absolute', left: Space.xxs, right: Space.xxs, bottom: Space.xxs, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xxs },
  plate: { minHeight: 24, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingHorizontal: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.navy },
  plateText: { ...TypeScale.meta, fontWeight: '600', color: Maple.white, flexShrink: 1 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-around', gap: Space.xs, padding: Space.xs, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  control: { minWidth: 72, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: Space.xs, borderRadius: Radii.controlLarge },
  controlOn: { backgroundColor: Maple.blueSelected },
  controlHover: { backgroundColor: Maple.blueSoft },
  controlText: { ...TypeScale.meta, color: Maple.navy },
  split: { width: 1, height: 32, backgroundColor: Maple.border },
  end: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.lg, borderRadius: Radii.controlLarge, backgroundColor: Maple.errorText },
  endHover: { backgroundColor: Maple.error },
  endText: { ...TypeScale.button, color: Maple.white },
  more: { justifyContent: 'center' },
  task: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  taskName: { minWidth: 180 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Maple.border },
  tab: { flex: 1, minHeight: ControlHeight.touch, alignItems: 'center', justifyContent: 'center' },
  tabText: { ...TypeScale.label, fontWeight: '500', color: Maple.secondary },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabUnder: { position: 'absolute', left: 0, right: 0, bottom: 0, height: TabIndicator.thickness, backgroundColor: Maple.navy },
  raised: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.goldTint },
  said: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  bubble: { gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  role: { paddingHorizontal: Space.xs, paddingVertical: 1, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  roleText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  composer: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, padding: Space.xxs, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong },
  box: { flex: 1, minWidth: 0, borderWidth: 0 },
  face: { width: ControlHeight.touch, height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  send: { width: ControlHeight.touch, height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.controlLarge, backgroundColor: Maple.blue },
  sendOff: { backgroundColor: Maple.disabledSurface },
  sendHover: { backgroundColor: Maple.blueHover },
});
