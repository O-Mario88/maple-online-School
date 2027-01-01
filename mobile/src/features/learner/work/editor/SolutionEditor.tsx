/**
 * The typed page in the phone apps, in a web view: a box of a fixed height to type in, or as tall as the work when only
 * read. Android's web view keeps every drag that starts on it, so there the page being typed in grows with the work too,
 * and a drag moves the page around it.
 */
import { Platform, StyleSheet, View } from 'react-native';

import { useLineInView } from '@/components/shell/useLineInView';
import { wrapText } from '@/lib/dom-text';

import type { SolutionPageProps } from './editor-props';
import SolutionDom from './SolutionDom';

const TYPING_HEIGHT = 560;

export function SolutionEditor({ onChange, onFull, ...page }: SolutionPageProps) {
  const [box, caretAt] = useLineInView();
  const grows = !page.full && (!page.editable || Platform.OS === 'android');
  return (
    <View ref={box} collapsable={false} style={page.full ? styles.full : grows ? undefined : styles.typing}>
      <SolutionDom
        {...page}
        solution={wrapText(page.solution)}
        finalAnswer={wrapText(page.finalAnswer)}
        picture={wrapText(page.picture)}
        pictureName={wrapText(page.pictureName)}
        fills={!grows}
        onChange={async (solution, answer) => onChange(solution, answer)}
        onFull={async () => onFull()}
        onCaret={async (top, bottom) => caretAt(top, bottom)}
        // On iOS, react-native-webview, as in PdfPages.tsx.
        dom={{ useExpoDOMWebView: Platform.OS !== 'ios', bounces: false, hideKeyboardAccessoryView: true, nestedScrollEnabled: !grows, ...(grows ? { matchContents: true, scrollEnabled: false } : { style: styles.full }) }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, minHeight: 0 },
  typing: { height: TYPING_HEIGHT },
});
