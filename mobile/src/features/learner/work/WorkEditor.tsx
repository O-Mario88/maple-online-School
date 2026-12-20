import { Image } from '@/components/picture';
import { type ReactNode, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { mmss } from '@/lib/feedback';
import type { IconName } from '@/lib/icons';

import { MathLine } from './MathText';
import type { Work, WorkState, WorkTab } from './useWork';

const NAVY = '#1E3E66';
const DARK_EDITOR = '#10203A';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const SOFT_BG = '#F3F7FC';
const TEAL_SOFT = '#E6F6EF';
const TEAL_TEXT = '#16684C';
const BLUE_SOFT = '#EAF1FA';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

const INNER_TABS: readonly { key: WorkTab; label: string; icon: IconName }[] = [
  { key: 'text', label: 'Text', icon: 'textSize' },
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
  if (clean.includes('-b/2a') && clean.includes('-20/2(-1)')) {
    return (
      <View style={[styles.eqRow, centered && styles.eqCenter]}>
        <Text style={styles.eqMath}>x = </Text>
        <View style={styles.frac}>
          <Text style={styles.fracTop}>−b</Text>
          <View style={styles.fracBar} />
          <Text style={styles.fracBot}>2a</Text>
        </View>
        <Text style={styles.eqMath}> = </Text>
        <View style={styles.frac}>
          <Text style={styles.fracTop}>−20</Text>
          <View style={styles.fracBar} />
          <Text style={styles.fracBot}>2(−1)</Text>
        </View>
        <Text style={styles.eqMath}> = 10.</Text>
      </View>
    );
  }
  if (clean.includes('⇒')) {
    const [lhs, rhs] = clean.split('⇒');
    return (
      <View style={[styles.eqRow, centered && styles.eqCenter]}>
        <Text style={styles.eqMath}>{lhs.trim()}</Text>
        <Text style={styles.eqArrow}> ⇒ </Text>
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

/** Screen 4: Code editor (Python 3 selector, main.py badge, dark editor, Expected output card, 6 lines · UTF-8 + Attach code). */
function CodePane({ w, s }: { w: Work; s: WorkState }) {
  const [expanded, setExpanded] = useState(false);
  const lineCount = Math.max(1, s.code.split('\n').length);

  return (
    <View style={styles.codeWrap}>
      <View style={styles.codeTopBar}>
        <Pressable style={styles.langPick} onPress={s.cycleCodeLanguage} accessibilityRole="button" accessibilityLabel="Switch programming language">
          <Text style={styles.langPickText}>{s.codeLanguage}</Text>
          <Icon name="chevronDown" size={13} color={BODY} />
        </Pressable>
        <View style={styles.filenamePill}>
          <Text style={styles.filenameText}>{s.codeFilename}</Text>
        </View>
        <Pressable
          style={styles.expandBtn}
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Collapse code editor' : 'Expand code editor'}>
          <Icon name={expanded ? 'shrink' : 'expand'} size={15} color={BODY} />
        </Pressable>
      </View>

      <View style={[styles.codeBox, expanded && styles.codeBoxExpanded]}>
        <View style={styles.gutter}>
          {Array.from({ length: Math.max(6, lineCount) }, (_, i) => (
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
          placeholder="# Write your solution code here"
          placeholderTextColor="#7A93B0"
          accessibilityLabel="Code editor"
        />
      </View>

      <View style={styles.expectedBox}>
        <Text style={styles.expectedTitle}>Expected output</Text>
        <Text style={styles.expectedVal}>{w.expectedOutput || '10   100'}</Text>
        <Text style={styles.expectedHint}>
          {w.expectedOutputHint || 'Check that both sides add up to 20 metres.'}
        </Text>
      </View>

      <View style={styles.codeFooter}>
        <Text style={styles.codeMeta}>{`${lineCount} ${lineCount === 1 ? 'line' : 'lines'} · UTF-8`}</Text>
        <Pressable style={styles.attachCodeBtn} onPress={s.attachCode} accessibilityRole="button">
          <Icon name="plus" size={14} color="#FFFFFF" />
          <Text style={styles.attachCodeText}>Attach code</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Screen 5: Files upload dropzone + Included in your submission list (Garden solution, Working pages, Viva recording, Garden plan.pdf). */
function FilesPane({ s }: { s: WorkState }) {
  const [menuFileId, setMenuFileId] = useState<string | null>(null);
  const textFile = s.submitFiles.find((f) => f.kind === 'text');
  const scanFile = s.submitFiles.find((f) => f.kind === 'image');
  const otherFiles = s.submitFiles.filter((f) => f.kind === 'other');

  return (
    <View style={styles.filesWrap}>
      <View style={styles.dropzone}>
        <Icon name="cloudUpload" size={24} color={NAVY} />
        <Text style={styles.dropTitle}>Drop your files here</Text>
        <Text style={styles.dropSub}>Attach supporting diagrams, notes or photos.</Text>
        <Pressable style={styles.uploadPrimaryBtn} onPress={() => s.addFile()} accessibilityRole="button">
          <Icon name="upload" size={14} color="#FFFFFF" />
          <Text style={styles.uploadPrimaryText}>Upload a file</Text>
        </Pressable>
      </View>

      <Text style={styles.includedHeading}>Included in your submission</Text>

      <View style={styles.includedList}>
        <View style={styles.includedRow}>
          <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
            <Icon name="doc" size={16} color={NAVY} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.includedTitle}>{textFile?.name || 'Garden solution'}</Text>
            <Text style={styles.includedMeta}>{textFile?.size || 'Text · Saved'}</Text>
          </View>
          <Pressable style={styles.rowOutlineBtn} onPress={() => s.setTab('text')} accessibilityRole="button">
            <Text style={styles.rowOutlineText}>Edit</Text>
          </Pressable>
        </View>

        <View style={[styles.includedRow, styles.includedBorder]}>
          <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
            <Icon name="scan" size={16} color={TEAL_TEXT} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.includedTitle}>{scanFile?.name || 'Working pages'}</Text>
            <Text style={styles.includedMeta}>{scanFile?.size || `${s.scanner.pages.length} scans · 1.8 MB`}</Text>
          </View>
          <Pressable style={styles.rowOutlineBtn} onPress={() => s.setTab('scanner')} accessibilityRole="button">
            <Text style={styles.rowOutlineText}>Edit</Text>
          </Pressable>
        </View>

        <View style={[styles.includedRow, styles.includedBorder]}>
          <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
            <Icon name="mic" size={16} color={NAVY} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.includedTitle}>Viva recording</Text>
            <Text style={styles.includedMeta}>
              {s.vivaAttached ? `${mmss(Math.max(1, s.viva.seconds || 48))} · Audio` : 'Still required'}
            </Text>
          </View>
          <Pressable style={styles.rowOutlineBtn} onPress={() => s.setTab('viva')} accessibilityRole="button">
            <Text style={styles.rowOutlineText}>{s.vivaAttached ? 'Edit' : 'Record'}</Text>
          </Pressable>
        </View>

        {otherFiles.map((f) => (
          <View key={f.id} style={[styles.includedRow, styles.includedBorder]}>
            <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
              <Icon name="paperclip" size={16} color={TEAL_TEXT} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.includedTitle}>{f.name}</Text>
              <Text style={styles.includedMeta}>{f.size}</Text>
            </View>
            {menuFileId === f.id ? (
              <Pressable
                style={styles.removeBtn}
                onPress={() => {
                  s.removeFile(f.id);
                  setMenuFileId(null);
                }}
                accessibilityRole="button">
                <Text style={styles.removeBtnText}>Remove</Text>
              </Pressable>
            ) : (
              <Pressable
                style={styles.moreBtn}
                onPress={() => setMenuFileId(f.id)}
                accessibilityRole="button"
                accessibilityLabel={`More options for ${f.name}`}>
                <Icon name="more" size={16} color={BODY} />
              </Pressable>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Center "My work" card matching Screens 3–8 across desktop, tablet, and phone. */
export function WorkEditor({ w, s, phone = false, scanner, viva }: { w: Work; s: WorkState; phone?: boolean; scanner: ReactNode; viva: ReactNode }) {
  return (
    <View>
      <View style={styles.headRow}>
        <Text style={styles.cardTitle}>My work</Text>
        <View style={styles.savedPill}>
          <Icon name="check" size={12} color={TEAL_TEXT} />
          <Text style={styles.savedText}>{s.saved}</Text>
        </View>
      </View>

      <ScrollView
        horizontal={!phone}
        showsHorizontalScrollIndicator={false}
        style={styles.tabStrip}
        contentContainerStyle={[styles.tabStripContent, phone && styles.tabStripPhone]}
        accessibilityRole="tablist"
        accessibilityLabel="My work modes">
        {INNER_TABS.map((t) => {
          const active = s.tab === t.key;
          return (
            <Pressable
              key={t.key}
              style={[styles.innerTab, phone && styles.innerTabPhone]}
              onPress={() => s.setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}>
              <Icon name={t.icon} size={14} color={active ? INK : MUTED} />
              <Text style={[styles.innerTabText, phone && styles.innerTabTextPhone, active && styles.innerTabTextActive]}>
                {t.label}
              </Text>
              {active ? <View style={styles.innerTabLine} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {s.tab === 'text' ? <TextPane w={w} s={s} phone={phone} /> : null}
      {s.tab === 'code' ? <CodePane w={w} s={s} /> : null}
      {s.tab === 'files' ? <FilesPane s={s} /> : null}
      {s.tab === 'scanner' ? <View style={styles.paneWrap}>{scanner}</View> : null}
      {s.tab === 'viva' ? <View style={styles.paneWrap}>{viva}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  cardTitle: { fontSize: 17, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  savedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: TEAL_SOFT,
  },
  savedText: { fontSize: 12, color: TEAL_TEXT, fontWeight: '700' },
  tabStrip: { borderBottomWidth: 1, borderBottomColor: BORDER },
  tabStripContent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabStripPhone: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', gap: 2 },
  innerTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 10,
    position: 'relative',
  },
  innerTabPhone: {
    flex: 1,
    flexDirection: 'column',
    gap: 4,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  innerTabText: { fontSize: 13, fontWeight: '600', color: MUTED },
  innerTabTextPhone: { fontSize: 11.5 },
  innerTabTextActive: { color: INK, fontWeight: '700' },
  innerTabLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2.5, backgroundColor: NAVY, borderRadius: 2 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginTop: 12,
    borderRadius: 8,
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
  docTitle: { fontSize: 18, fontWeight: '800', color: INK, letterSpacing: -0.3 },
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
  splitRight: { width: 244, alignItems: 'center' },
  graphImg: { width: 244, height: 180 },
  graphPhoneWrap: { marginTop: 6, alignItems: 'center' },
  graphImgPhone: { width: '100%', height: 210 },
  finalBox: {
    marginTop: 4,
    padding: 14,
    borderRadius: 10,
    backgroundColor: SOFT_BG,
    borderWidth: 1,
    borderColor: '#D6E3F0',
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
    backgroundColor: SOFT_BG,
    fontSize: 13,
    color: INK,
  },
  codeWrap: { marginTop: 14, gap: 12 },
  codeTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  langPick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  langPickText: { fontSize: 13, fontWeight: '600', color: INK },
  filenamePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: SOFT_BG,
  },
  filenameText: { fontFamily: MONO, fontSize: 12.5, fontWeight: '600', color: BODY },
  expandBtn: { width: 32, height: 32, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  codeBox: {
    minHeight: 204,
    flexDirection: 'row',
    borderRadius: 11,
    backgroundColor: DARK_EDITOR,
    overflow: 'hidden',
    paddingVertical: 12,
  },
  codeBoxExpanded: { minHeight: 340 },
  gutter: { width: 36, paddingRight: 10, alignItems: 'flex-end' },
  lineNo: { fontFamily: MONO, fontSize: 12.5, lineHeight: 24, color: '#617796' },
  codeInput: { flex: 1, paddingRight: 14, paddingTop: 0, fontFamily: MONO, fontSize: 13, lineHeight: 24, color: '#E8F1FC' },
  expectedBox: { padding: 14, borderRadius: 10, backgroundColor: SOFT_BG, gap: 4 },
  expectedTitle: { fontSize: 13, fontWeight: '700', color: INK },
  expectedVal: { fontFamily: MONO, fontSize: 13, color: INK, marginTop: 2 },
  expectedHint: { fontSize: 12.5, color: BODY, marginTop: 4 },
  codeFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  codeMeta: { fontSize: 12.5, color: MUTED },
  attachCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  attachCodeText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  filesWrap: { marginTop: 14, gap: 14 },
  dropzone: {
    paddingVertical: 24,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B5C7DC',
    backgroundColor: '#F5F8FC',
    alignItems: 'center',
    gap: 6,
  },
  dropTitle: { fontSize: 15, fontWeight: '800', color: INK, marginTop: 2 },
  dropSub: { fontSize: 12.5, color: BODY, textAlign: 'center' },
  uploadPrimaryBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  uploadPrimaryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  includedHeading: { fontSize: 14.5, fontWeight: '800', color: INK, marginTop: 2 },
  includedList: { gap: 0 },
  includedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  includedBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  tile: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  includedTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  includedMeta: { fontSize: 12, color: MUTED, marginTop: 1 },
  rowOutlineBtn: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowOutlineText: { fontSize: 12.5, fontWeight: '600', color: INK },
  moreBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  removeBtn: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 7,
    backgroundColor: '#FDECEC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { fontSize: 12, fontWeight: '700', color: '#B83232' },
  paneWrap: { marginTop: 14, gap: 12 },
});
