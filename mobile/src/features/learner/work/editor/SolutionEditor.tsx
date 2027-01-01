/** The typed page in the phone apps, in a web view: a fixed height to type in, or as tall as the work when only read. */
import { Platform, StyleSheet, View } from 'react-native';

import type { SolutionPageProps } from './editor-props';
import SolutionDom from './SolutionDom';

const TYPING_HEIGHT = 560;

export function SolutionEditor({ onChange, onFull, ...page }: SolutionPageProps) {
  const inside = page.editable;
  return (
    <View style={page.full ? styles.full : inside ? styles.typing : undefined}>
      <SolutionDom
        {...page}
        fills={inside}
        onChange={async (solution, answer) => onChange(solution, answer)}
        onFull={async () => onFull()}
        // On iOS, react-native-webview, as in PdfPages.tsx.
        dom={{ useExpoDOMWebView: Platform.OS !== 'ios', bounces: false, hideKeyboardAccessoryView: true, ...(inside ? { style: styles.full } : { matchContents: true, scrollEnabled: false }) }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, minHeight: 0 },
  typing: { height: TYPING_HEIGHT },
});
