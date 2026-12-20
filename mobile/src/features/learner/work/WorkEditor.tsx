import { Image } from '@/components/picture';
import { type ReactNode, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';

import { MathLine } from './MathText';
import type { Work, WorkState, WorkTab } from './useWork';

const NAVY = '#2A4A73';
const INK = '#13233A';
const BODY = '#334863';
const MUTED = '#5B708A';
const BORDER = '#DCE5F0';
const GREEN = '#2B7A4B';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

const INNER_TABS: readonly { key: WorkTab; label: string; icon: IconName }[] = [
  { key: 'text', label: 'Text editor', icon: 'doc' },
  { key: 'code', label: 'Code', icon: 'code' },
  { key: 'files', label: 'Files', icon: 'folder' },
  { key: 'scanner', label: 'Scanner', icon: 'scan' },
  { key: 'viva', label: 'Viva', icon: 'mic' },
];

function ToolBtn({ icon, label, onPress, disabled = false }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      style={[styles.toolBtn, disabled && styles.toolOff]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}>
      <Icon name={icon} size={15} color={INK} />
    </Pressable>
  );
}

/** Renders a mathematical display formula line cleanly, including stacked fractions like -b/2a = -20/2(-1). */
function FormulaLine({ formula, centered = true }: { formula: string; centered?: boolean }) {
  const clean = formula.replace(/^\$\$\s*/, '').trim();
  // Match "x = -b/2a = -20/2(-1) = 10." style stacked fractions
  if (clean.includes('-b/2a') && clean.includes('-20/2(-1)')) {
    return (
      <View style={[styles.eqRow, centered && styles.eqCenter]}>
        <Text style={styles.eqMath}>x  =  </Text>
        <View style={styles.frac}>
          <Text style={styles.fracTop}>−b</Text>
          <View style={styles.fracBar} />
          <Text style={styles.fracBot}>2a</Text>
        </View>
        <Text style={styles.eqMath}>  =  </Text>
        <View style={styles.frac}>
          <Text style={styles.fracTop}>−20</Text>
          <View style={styles.fracBar} />
          <Text style={styles.fracBot}>2(−1)</Text>
        </View>
        <Text style={styles.eqMath}>  =  10.</Text>
      </View>
    );
  }
  if (clean.includes('⇒')) {
    const [lhs, rhs] = clean.split('⇒');
    return (
      <View style={[styles.eqRow, centered && styles.eqCenter]}>
        <Text style={styles.eqMath}>{lhs.trim()}</Text>
        <Text style={styles.eqArrow}>   ⇒   </Text>
        <Text style={styles.eqMath}>{rhs.trim()}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.eqRow, centered && styles.eqCenter]}>
      <Text style={styles.eqMath}>{clean}</Text>
    </View>
  );
}

/** Renders the structured markdown+math document with optional inline parabola graph beside Section 2. */
function SolutionPreview({ w, s, phone }: { w: Work; s: WorkState; phone: boolean }) {
  const rawLines = s.editor.text.split('\n');
  type Section = { heading: string | null; lines: string[] };
  let docTitle: string | null = null;
  const sections: Section[] = [];
  let current: Section | null = null;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('# ') && !docTitle) {
      docTitle = line.slice(2).trim();
      continue;
    }
    if (line.startsWith('## ')) {
      current = { heading: line.slice(3).trim(), lines: [] };
      sections.push(current);
      continue;
    }
    if (line.startsWith('# ')) {
      current = { heading: line.slice(2).trim(), lines: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { heading: null, lines: [] };
      sections.push(current);
    }
    current.lines.push(line);
  }

  return (
    <View style={styles.previewWrap}>
      {docTitle ? <Text style={styles.docTitle}>{docTitle}</Text> : null}

      {sections.map((sec, idx) => {
        const showGraphBeside = Boolean(w.graph) && idx === 1 && !phone;
        const bodyContent = (
          <View style={styles.secLines}>
            {sec.lines.map((ln, j) =>
              ln.startsWith('$$') ? (
                <FormulaLine key={j} formula={ln} centered={!showGraphBeside} />
              ) : (
                <MathLine key={j} text={ln} size={13.5} color={BODY} />
              ),
            )}
          </View>
        );

        return (
          <View key={`${sec.heading ?? 'sec'}-${idx}`} style={styles.secBlock}>
            {sec.heading ? <Text style={styles.secHeading}>{sec.heading}</Text> : null}
            {showGraphBeside ? (
              <View style={styles.splitRow}>
                <View style={styles.splitLeft}>{bodyContent}</View>
                <View style={styles.splitRight}>
                  <Image
                    source={w.graph}
                    style={styles.graphImg}
                    contentFit="contain"
                    accessibilityLabel="Graph of A(x) = 20x - x² showing maximum at Vertex (10, 100)"
                  />
                </View>
              </View>
            ) : (
              <>
                {bodyContent}
                {Boolean(w.graph) && idx === 1 && phone ? (
                  <View style={styles.graphPhoneWrap}>
                    <Image
                      source={w.graph}
                      style={styles.graphImgPhone}
                      contentFit="contain"
                      accessibilityLabel="Graph of A(x) = 20x - x² showing maximum at Vertex (10, 100)"
                    />
                  </View>
                ) : null}
              </>
            )}
          </View>
        );
      })}

      {s.finalAnswer ? (
        <View style={styles.finalBox}>
          <View style={styles.finalHead}>
            <Icon name="target" size={16} color={NAVY} />
            <Text style={styles.finalTitle}>Final answer:</Text>
          </View>
          <Text style={styles.finalText}>{s.finalAnswer}</Text>
        </View>
      ) : null}
    </View>
  );
}

function TextPane({ w, s, phone }: { w: Work; s: WorkState; phone: boolean }) {
  const [preview, setPreview] = useState(true);
  const [tall, setTall] = useState(false);
  const [heading, setHeading] = useState(true);
  const e = s.editor;

  return (
    <View>
      <View style={[styles.toolbar, phone && styles.toolbarP]}>
        <ToolBtn icon="undo" label="Undo" onPress={e.undo} disabled={!e.canUndo} />
        <ToolBtn icon="redo" label="Redo" onPress={e.redo} disabled={!e.canRedo} />
        <View style={styles.sep} />
        <Pressable
          style={styles.headingPick}
          onPress={() => {
            e.prefix('## ');
            setHeading(!heading);
          }}
          accessibilityRole="button"
          accessibilityLabel="Toggle Heading 2">
          <Text style={styles.headingPickText}>{heading ? 'Heading 2' : 'Paragraph'}</Text>
          <Icon name="chevronDown" size={12} color={BODY} />
        </Pressable>
        <View style={styles.sep} />
        <ToolBtn icon="bold" label="Bold" onPress={() => e.wrap('**')} />
        <ToolBtn icon="italic" label="Italic" onPress={() => e.wrap('*')} />
        <ToolBtn icon="underline" label="Underline" onPress={() => e.wrap('__')} />
        <View style={styles.sep} />
        <ToolBtn icon="listBullet" label="Bulleted list" onPress={() => e.prefix('• ')} />
        <ToolBtn icon="listNumber" label="Numbered list" onPress={() => e.prefix('1. ')} />
        <View style={styles.sep} />
        <ToolBtn icon="link" label="Insert link" onPress={() => e.insert(' https://')} />
        <Pressable
          style={styles.sigmaBtn}
          onPress={() => e.insert(' $$ A(x) = ')}
          accessibilityRole="button"
          accessibilityLabel="Insert equation">
          <Icon name="sigma" size={15} color={INK} />
          <Icon name="chevronDown" size={11} color={BODY} />
        </Pressable>
        <View style={styles.flex} />
        <Pressable
          style={[styles.previewToggle, preview && styles.previewToggleOn]}
          onPress={() => setPreview(!preview)}
          accessibilityRole="button"
          accessibilityLabel={preview ? 'Switch to text editor' : 'Show formatted preview'}>
          <Icon name="eye" size={14} color={INK} />
          <Text style={styles.previewToggleText}>{preview ? 'Preview' : 'Edit'}</Text>
        </Pressable>
        <ToolBtn
          icon={tall ? 'shrink' : 'expand'}
          label={tall ? 'Collapse editor' : 'Expand editor'}
          onPress={() => setTall(!tall)}
        />
      </View>

      {preview ? (
        <Pressable onPress={() => setPreview(false)} accessibilityRole="button" accessibilityHint="Tap to edit your solution">
          <SolutionPreview w={w} s={s} phone={phone} />
        </Pressable>
      ) : (
        <View style={[styles.editWrap, tall && styles.editWrapTall]}>
          <TextInput
            style={styles.textArea}
            value={e.text}
            onChangeText={e.setText}
            onSelectionChange={(ev) => e.setSel(ev.nativeEvent.selection)}
            multiline
            autoFocus
            textAlignVertical="top"
            accessibilityLabel="Solution editor"
          />
          <View style={styles.finalEditRow}>
            <Text style={styles.finalEditLabel}>Final answer:</Text>
            <TextInput
              style={styles.finalEditInput}
              value={s.finalAnswer}
              onChangeText={s.setFinalAnswer}
              placeholder="State your final answer with units"
              placeholderTextColor="#8FA3BA"
              accessibilityLabel="Final answer"
            />
          </View>
        </View>
      )}
    </View>
  );
}

function CodePane({ s }: { s: WorkState }) {
  const lines = Math.max(8, s.code.split('\n').length);
  return (
    <View style={styles.codeBox}>
      <View style={styles.gutter}>
        {Array.from({ length: lines }, (_, i) => (
          <Text key={i} style={styles.lineNo}>
            {i + 1}
          </Text>
        ))}
      </View>
      <TextInput
        style={styles.codeInput}
        value={s.code}
        onChangeText={s.setCode}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="// Optional code verification, e.g. const area = (x) => 20 * x - x * x;"
        placeholderTextColor="#7A93B0"
        accessibilityLabel="Code editor"
      />
    </View>
  );
}

export function FilesList({ s }: { w?: Work; s: WorkState; compact?: boolean }) {
  return (
    <View style={styles.filesPane}>
      {s.submitFiles.map((f) => (
        <View key={f.id} style={styles.fileCard}>
          <Icon name={f.kind === 'image' ? 'image' : f.kind === 'video' ? 'mic' : 'doc'} size={18} color={NAVY} />
          <View style={styles.flex}>
            <Text style={styles.fileCardTitle}>{f.name}</Text>
            <Text style={styles.fileCardMeta}>{f.size}</Text>
          </View>
          {f.kind === 'other' ? (
            <Pressable onPress={() => s.removeFile(f.id)} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`}>
              <Icon name="trash" size={15} color="#B83232" />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Center "My work" card with live Saved indicator, 5 inner mode tabs, toolbar, and rich solution view. */
export function WorkEditor({ w, s, phone = false, scanner, viva }: { w: Work; s: WorkState; phone?: boolean; scanner: ReactNode; viva: ReactNode }) {
  return (
    <View>
      <View style={styles.headRow}>
        <Text style={styles.cardTitle}>My work</Text>
        <View style={styles.savedRow}>
          <Icon name="check" size={13} color={GREEN} />
          <Text style={styles.savedText}>{s.saved}</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabStrip}
        contentContainerStyle={styles.tabStripContent}
        accessibilityRole="tablist"
        accessibilityLabel="My work modes">
        {INNER_TABS.map((t) => {
          const active = s.tab === t.key;
          return (
            <Pressable
              key={t.key}
              style={[styles.innerTab, active && styles.innerTabActive]}
              onPress={() => s.setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}>
              <Icon name={t.icon} size={14} color={active ? INK : MUTED} />
              <Text style={[styles.innerTabText, active && styles.innerTabTextActive]}>{t.label}</Text>
              {active ? <View style={styles.innerTabLine} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {s.tab === 'text' ? <TextPane w={w} s={s} phone={phone} /> : null}
      {s.tab === 'code' ? <CodePane s={s} /> : null}
      {s.tab === 'files' ? (
        <View style={styles.paneWrap}>
          <FilesList w={w} s={s} />
          <Pressable style={styles.uploadBtn} onPress={() => s.addFile()} accessibilityRole="button">
            <Icon name="upload" size={15} color={NAVY} />
            <Text style={styles.uploadBtnText}>Upload a file</Text>
          </Pressable>
        </View>
      ) : null}
      {s.tab === 'scanner' ? <View style={styles.paneWrap}>{scanner}</View> : null}
      {s.tab === 'viva' ? <View style={styles.paneWrap}>{viva}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: INK, letterSpacing: -0.2 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  savedText: { fontSize: 12.5, color: MUTED, fontWeight: '500' },
  tabStrip: { borderBottomWidth: 1, borderBottomColor: BORDER },
  tabStripContent: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  innerTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 10,
    position: 'relative',
  },
  innerTabActive: { backgroundColor: '#F7FAFE' },
  innerTabText: { fontSize: 13, fontWeight: '500', color: MUTED },
  innerTabTextActive: { color: INK, fontWeight: '700' },
  innerTabLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2.5, backgroundColor: NAVY },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginTop: 10,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FAFBFD',
  },
  toolbarP: { flexWrap: 'wrap', rowGap: 6 },
  toolBtn: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 4 },
  toolOff: { opacity: 0.35 },
  sep: { width: 1, height: 18, marginHorizontal: 3, backgroundColor: BORDER },
  headingPick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    height: 26,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  headingPickText: { fontSize: 12.5, color: INK, fontWeight: '500' },
  sigmaBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, height: 26 },
  previewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
  },
  previewToggleOn: { backgroundColor: '#EEF3F9' },
  previewToggleText: { fontSize: 12.5, fontWeight: '600', color: INK },
  previewWrap: { paddingTop: 16, paddingHorizontal: 4, gap: 14 },
  docTitle: { fontSize: 18.5, fontWeight: '800', color: INK, letterSpacing: -0.3 },
  secBlock: { gap: 8 },
  secHeading: { fontSize: 14.5, fontWeight: '700', color: INK },
  secLines: { gap: 8 },
  eqRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingVertical: 4 },
  eqCenter: { justifyContent: 'center' },
  eqMath: { fontFamily: SERIF, fontStyle: 'italic', fontSize: 15, color: INK },
  eqArrow: { fontSize: 15, color: INK },
  frac: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  fracTop: { fontFamily: SERIF, fontStyle: 'italic', fontSize: 13.5, color: INK, lineHeight: 16 },
  fracBar: { width: '100%', minWidth: 26, height: 1.2, backgroundColor: INK, marginVertical: 1.5 },
  fracBot: { fontFamily: SERIF, fontStyle: 'italic', fontSize: 13.5, color: INK, lineHeight: 16 },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  splitLeft: { flex: 1, gap: 8 },
  splitRight: { width: 252, alignItems: 'center' },
  graphImg: { width: 252, height: 184 },
  graphPhoneWrap: { marginTop: 6, alignItems: 'center' },
  graphImgPhone: { width: '100%', height: 210 },
  finalBox: {
    marginTop: 4,
    padding: 13,
    borderRadius: 8,
    backgroundColor: '#EDF4FC',
    borderWidth: 1,
    borderColor: '#C9DCF2',
    gap: 4,
  },
  finalHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  finalTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  finalText: { fontSize: 13.5, lineHeight: 20, color: INK },
  editWrap: { marginTop: 12, gap: 10 },
  editWrapTall: { minHeight: 460 },
  textArea: {
    minHeight: 300,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#B8CBE2',
    backgroundColor: '#FFFFFF',
    fontSize: 13.5,
    lineHeight: 21,
    color: INK,
  },
  finalEditRow: { gap: 4 },
  finalEditLabel: { fontSize: 12.5, fontWeight: '700', color: INK },
  finalEditInput: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#B8CBE2',
    backgroundColor: '#EDF4FC',
    fontSize: 13,
    color: INK,
  },
  codeBox: {
    marginTop: 12,
    minHeight: 240,
    flexDirection: 'row',
    borderRadius: 8,
    backgroundColor: '#13233A',
    overflow: 'hidden',
  },
  gutter: { width: 38, paddingTop: 10, paddingRight: 10, alignItems: 'flex-end', backgroundColor: '#0E1B2E' },
  lineNo: { fontFamily: MONO, fontSize: 12, lineHeight: 20, color: '#6E85A3' },
  codeInput: { flex: 1, padding: 10, fontFamily: MONO, fontSize: 12.5, lineHeight: 20, color: '#E8F0FA' },
  paneWrap: { marginTop: 14, gap: 12 },
  filesPane: { gap: 8 },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FAFBFD',
  },
  fileCardTitle: { fontSize: 13, fontWeight: '600', color: INK },
  fileCardMeta: { fontSize: 11.5, color: MUTED, marginTop: 1 },
  uploadBtn: {
    height: 40,
    borderRadius: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#9FB6D1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F6F9FD',
  },
  uploadBtnText: { fontSize: 13, fontWeight: '600', color: NAVY },
});
