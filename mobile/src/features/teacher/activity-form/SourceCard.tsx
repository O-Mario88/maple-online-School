/** The card that says which book a report is on, or which video an activity is on, and the part of it learners use. */
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { TextBox } from '@/features/learner/activity/parts';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import type { Draft } from './form-page';
import { Half, Pair } from './form-parts';
import { type SourceKind, sourceKind, spanOf } from './source-page';
import type { FormState } from './useActivityForm';

const NOTHING_SENT = 'Nothing can be sent to learners without it.';

function opensAt(kind: SourceKind, source: Draft['source']): string {
  const span = spanOf(source.span);
  if (kind === 'video') return `Learners open the video from the activity. Leave the minutes empty for all of it. ${NOTHING_SENT}`;
  return `${span && span !== 'wrong' ? `Learners open the book at page ${span.from}.` : 'Learners open the book from the activity.'} ${NOTHING_SENT}`;
}

const noneOf = (kind: SourceKind) => (kind === 'book' ? 'The library has no book for this class and subject yet.' : 'The library has no video for this class and subject yet.');

export function SourceCard({ s }: { s: FormState }) {
  const { draft, change, source: form } = s;
  const kind = sourceKind(draft.type);
  if (!kind) return null;
  const book = kind === 'book';
  const options = book ? form.lists.books : form.lists.videos;
  const set = (patch: Partial<Draft['source']>) => change({ source: { ...draft.source, ...patch } });
  const none = !(draft.classId && draft.subject) ? 'Choose the class and subject first.' : options.length === 0 ? noneOf(kind) : '';
  const span = <TextBox label={book ? 'Pages' : 'Minutes to watch'} value={draft.source.span} placeholder={book ? '112 to 124' : '4 to 12'} maxLength={24} onChangeText={(text) => set({ span: text })} />;
  return (
    <View style={[ui.card, styles.card]}>
      <Text style={ui.title} accessibilityRole="header">
        {book ? 'The book' : 'The video'}
      </Text>
      <SelectBox showLabel label={book ? 'Book' : 'Video'} icon={book ? 'book' : 'video'} value={draft.source.item} options={options} onChange={(item) => set({ item })} />
      {none ? <Text style={ui.text}>{none}</Text> : null}
      {book ? (
        <Pair>
          <Half>
            <TextBox label="Chapter" value={draft.source.chapter} maxLength={200} onChangeText={(chapter) => set({ chapter })} />
          </Half>
          <Half>{span}</Half>
        </Pair>
      ) : (
        span
      )}
      <Text style={ui.quiet}>{opensAt(kind, draft.source)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ card: { gap: Space.md, borderColor: Maple.blueLine } });
