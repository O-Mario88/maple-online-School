/**
 * The learner network feed's cards (a teacher's question, a level project, a classmate's resource)
 * and the sheets they open: answering a question or asking one, and reporting a post. Reactions are
 * learning ones (Helpful, Save); no follower or share counts.
 */
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, IconButton, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { answeredLine, dueLine, type FeedItem, type NetPerson, type NetProject, type NetQuestion, type NetResource } from '@/lib/network/learner-home';

import { type LearnerNetwork, MIN_ANSWER, REPORT_REASONS } from './useLearnerNetwork';

/** A server count with this learner's own mark: the server's count already has it when they'd marked it before. */
const adjusted = (count: number, now: boolean, was = false) => count + (now ? 1 : 0) - (was ? 1 : 0);

const IMAGE_W = 200;
const IMAGE_H = 132;
const AVATAR = 40;

function Author({ a, ago, id, x }: { a: NetPerson; ago: string; id: string; x: LearnerNetwork }) {
  return (
    <View style={s.author}>
      <Image decorative source={a.avatar} style={s.avatar} contentFit="cover" />
      <View style={s.flex}>
        <View style={s.nameRow}>
          <Text style={s.name}>{a.name}</Text>
          {a.badge ? <Text style={s.badge}>{a.badge}</Text> : null}
        </View>
        <Text style={s.meta}>{`${a.context} · ${ago}`}</Text>
      </View>
      <IconButton icon="more" label={`Report this post by ${a.name}`} onPress={() => x.openReport(id)} />
    </View>
  );
}

function Tag({ text, tone }: { text: string; tone: 'question' | 'project' | 'resource' }) {
  return (
    <View style={[s.tag, tone === 'project' ? s.tagProject : tone === 'resource' ? s.tagResource : s.tagQuestion]}>
      <Icon name={tone === 'project' ? 'folder' : tone === 'resource' ? 'people' : 'help'} size={12} color={tone === 'project' ? Maple.warningText : Maple.blueText} />
      <Text style={[s.tagText, tone === 'project' && s.tagTextProject]}>{text}</Text>
    </View>
  );
}

function QuestionCard({ q, x, phone }: { q: NetQuestion; x: LearnerNetwork; phone: boolean }) {
  const done = x.isAnswered(q.id);
  const due = dueLine(q.due);
  const closed = due === 'Closed';
  return (
    <View style={s.card}>
      <Author a={q.author} ago={q.ago} id={q.id} x={x} />
      <View style={[s.body, phone && s.bodyP]}>
        <View style={s.flex}>
          <Tag text={q.tag} tone="question" />
          <Text style={s.title}>{q.title}</Text>
          <Text style={s.text}>{q.prompt}</Text>
          <View style={s.action}>
            {done ? (
              <View style={s.sent}>
                <Icon name="check" size={16} color={Maple.successText} />
                <Text style={s.sentText}>Answer sent. Your teacher will give feedback.</Text>
              </View>
            ) : (
              <Button label="Answer Question" icon="edit" onPress={() => x.openAnswer(q)} disabled={closed} />
            )}
          </View>
        </View>
        {q.image ? <Image decorative source={q.image} style={phone ? s.imageP : s.image} contentFit="cover" /> : null}
      </View>
      <View style={s.foot}>
        <Icon name="people" size={14} color={Maple.secondary} />
        <Text style={s.meta}>{[answeredLine(adjusted(q.answered, done, q.mine?.answered)), due].filter(Boolean).join(' · ')}</Text>
      </View>
    </View>
  );
}

function ProjectCard({ p, x, phone }: { p: NetProject; x: LearnerNetwork; phone: boolean }) {
  const joined = x.isJoined(p.id);
  return (
    <View style={s.card}>
      <Author a={p.author} ago={p.ago} id={p.id} x={x} />
      <View style={[s.body, phone && s.bodyP]}>
        <View style={s.flex}>
          <Tag text={p.tag} tone="project" />
          <Text style={s.title}>{p.title}</Text>
          <Text style={s.text}>{p.body}</Text>
          <View style={s.action}>
            {joined ? (
              <Button label="Joined" icon="check" variant="secondary" onPress={() => undefined} disabled />
            ) : (
              <Button label="Join Project" icon="arrowRight" onPress={() => x.join(p.id)} />
            )}
          </View>
        </View>
        {p.image ? <Image decorative source={p.image} style={phone ? s.imageP : s.image} contentFit="cover" /> : null}
      </View>
    </View>
  );
}

function ResourceCard({ r, x, phone }: { r: NetResource; x: LearnerNetwork; phone: boolean }) {
  const helpful = x.isHelpful(r.id);
  const saved = x.isSaved(r.id);
  return (
    <View style={s.card}>
      <Author a={r.author} ago={r.ago} id={r.id} x={x} />
      <View style={[s.body, phone && s.bodyP]}>
        <View style={s.flex}>
          <Tag text={r.tag} tone="resource" />
          <Text style={s.text}>{r.body}</Text>
          <View style={s.file}>
            <Icon name="doc" size={20} color={Maple.error} />
            <View style={s.flex}>
              <Text style={s.fileName}>{r.file.name}</Text>
              <Text style={s.meta}>{r.file.size}</Text>
            </View>
          </View>
        </View>
        {r.image ? <Image decorative source={r.image} style={phone ? s.imageP : s.image} contentFit="cover" /> : null}
      </View>
      <View style={s.reacts}>
        <Tap onPress={() => x.toggleHelpful(r.id)} selected={helpful} label={helpful ? 'Marked helpful' : 'Mark as helpful'} style={s.react} hoverStyle={s.reactHover}>
          <Icon name="star" size={16} color={helpful ? Maple.warning : Maple.secondary} />
          <Text style={[s.reactText, helpful && s.reactOn]}>{`Helpful · ${adjusted(r.helpful, helpful, r.mine?.helpful)}`}</Text>
        </Tap>
        <View style={s.react}>
          <Icon name="chat" size={16} color={Maple.secondary} />
          <Text style={s.reactText}>{`${r.comments} comments`}</Text>
        </View>
        <Tap onPress={() => x.toggleSave(r.id)} selected={saved} label={saved ? 'Saved' : 'Save'} style={s.react} hoverStyle={s.reactHover}>
          <Icon name="bookmark" size={16} color={saved ? Maple.blueText : Maple.secondary} />
          <Text style={[s.reactText, saved && s.reactOn]}>{saved ? 'Saved' : 'Save'}</Text>
        </Tap>
      </View>
    </View>
  );
}

export function FeedCard({ item, x, phone = false }: { item: FeedItem; x: LearnerNetwork; phone?: boolean }) {
  if (x.isReported(item.id)) return null;
  if (item.kind === 'question') return <QuestionCard q={item} x={x} phone={phone} />;
  if (item.kind === 'project') return <ProjectCard p={item} x={x} phone={phone} />;
  return <ResourceCard r={item} x={x} phone={phone} />;
}

/** Answering a teacher's question, or asking one. */
export function AnswerSheet({ x }: { x: LearnerNetwork }) {
  const q = x.answering;
  const open = q != null || x.asking;
  return (
    <Sheet visible={open} title={q ? 'Your answer' : 'Ask a question'} onClose={x.close}>
      {q ? <Text style={s.sheetPrompt}>{`${q.title} ${q.prompt}`}</Text> : <Text style={s.sheetPrompt}>{`Your teachers for ${x.home.learner.level || 'your class'} will see your question and answer it.`}</Text>}
      <TextInput
        value={x.draft}
        onChangeText={x.setDraft}
        multiline
        placeholder={q ? 'Write your explanation in your own words…' : 'What would you like help with?'}
        placeholderTextColor={Maple.muted}
        accessibilityLabel={q ? 'Your answer' : 'Your question'}
        style={s.input}
        textAlignVertical="top"
      />
      <Text style={s.meta}>{q ? 'Only your teacher sees your answer until you have answered.' : `At least ${MIN_ANSWER} characters.`}</Text>
      <View style={s.sheetButtons}>
        <Button label="Cancel" variant="secondary" onPress={x.close} />
        <Button label={q ? 'Send answer' : 'Send question'} onPress={() => void x.send()} disabled={!x.canSend} busy={x.sending} />
      </View>
    </Sheet>
  );
}

/** Reporting a post to Maple's moderators. */
export function ReportSheet({ x }: { x: LearnerNetwork }) {
  return (
    <Sheet visible={x.reporting != null} title="Report this post" onClose={x.closeReport}>
      <Text style={s.sheetPrompt}>A Maple moderator will look at it. You won’t see it again.</Text>
      {REPORT_REASONS.map((r) => (
        <Tap key={r} onPress={() => void x.sendReport(r)} style={s.reason} hoverStyle={s.reactHover}>
          <Icon name="flag" size={16} color={Maple.errorText} />
          <Text style={s.reasonText}>{r}</Text>
        </Tap>
      ))}
    </Sheet>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  card: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.md, gap: Space.sm },
  author: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: Radii.pill },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  name: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  badge: { ...TypeScale.meta, color: Maple.warningText, backgroundColor: Maple.warningSoft, paddingHorizontal: Space.xs, borderRadius: Radii.pill, overflow: 'hidden' },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  body: { flexDirection: 'row', gap: Space.md },
  bodyP: { flexDirection: 'column' },
  tag: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 4, paddingHorizontal: Space.xs, paddingVertical: 2, borderRadius: Radii.pill },
  tagQuestion: { backgroundColor: Maple.blueSoft },
  tagProject: { backgroundColor: Maple.warningSoft },
  tagResource: { backgroundColor: Maple.blueSoft },
  tagText: { ...TypeScale.meta, color: Maple.blueText, fontWeight: '600' },
  tagTextProject: { color: Maple.warningText },
  title: { ...TypeScale.displayCard, color: Maple.navy, marginTop: Space.xs },
  text: { ...TypeScale.body, color: Maple.body, marginTop: Space.xxs },
  action: { marginTop: Space.sm, alignSelf: 'flex-start' },
  sent: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  sentText: { ...TypeScale.label, color: Maple.successText },
  image: { width: IMAGE_W, height: IMAGE_H, borderRadius: Radii.control },
  imageP: { width: '100%', height: IMAGE_H, borderRadius: Radii.control },
  foot: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingTop: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginTop: Space.sm, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.subtle, borderWidth: 1, borderColor: Maple.border },
  fileName: { ...TypeScale.label, color: Maple.navy },
  reacts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.lg, paddingTop: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  react: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 32, paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  reactHover: { backgroundColor: Maple.blueSoft },
  reactText: { ...TypeScale.meta, color: Maple.secondary },
  reactOn: { color: Maple.navy, fontWeight: '600' },
  sheetPrompt: { ...TypeScale.body, color: Maple.body, marginBottom: Space.sm },
  input: { ...TypeScale.body, color: Maple.navy, minHeight: 120, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, padding: Space.sm, marginBottom: Space.xs },
  sheetButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.sm, marginTop: Space.md },
  reason: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  reasonText: { ...TypeScale.label, color: Maple.navy },
});
