import { Image } from '@/components/picture';
import { createElement, type ReactNode, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { fetchAuthorizedMediaUrl } from '@/features/learner/records-api';
import { mmss } from '@/lib/feedback';
import type { IconName } from '@/lib/icons';

import { MathLine } from './MathText';
import type { Work, WorkState, WorkTab } from './useWork';

const NAVY = '#2A4A73';
const DARK_EDITOR = '#10203A';
const INK = '#13233A';
const BODY = '#334863';
const MUTED = '#5B708A';
const BORDER = '#DCE5F0';
const SOFT_BG = '#EDF4FC';
const GREEN = '#2B7A4B';
const BLUE_SOFT = '#EAF1FA';
const GREEN_SOFT = '#DEF3E5';
const GREEN_TEXT = '#1B6B3B';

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

const FILE_INPUT_ID = 'maple-assignment-file-input';

/** Real File Upload pane: OS file chooser + drag-and-drop uploading real bytes to Postgres + View/Download & Delete. */
function FilesPane({ s }: { s: WorkState }) {
  const isWeb = Platform.OS === 'web';
  const [dragging, setDragging] = useState(false);

  const triggerPicker = () => {
    if (typeof document !== 'undefined') {
      (document.getElementById(FILE_INPUT_ID) as HTMLInputElement | null)?.click();
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      await s.uploadRealFile(f, f.name, 'file');
    }
  };

  const openUploadedFile = async (url?: string, name?: string) => {
    if (!url || !isWeb) return;
    const objUrl = url.startsWith('blob:') ? url : await fetchAuthorizedMediaUrl(url);
    if (!objUrl) {
      s.toast(`Could not open ${name || 'file'}`);
      return;
    }
    window.open(objUrl, '_blank', 'noopener,noreferrer');
  };

  const dropzoneContent = (
    <View style={[styles.dropzone, dragging && styles.dropzoneActive]}>
      <Icon name="cloudUpload" size={24} color={NAVY} />
      <Text style={styles.dropTitle}>Drop your files here</Text>
      <Text style={styles.dropSub}>Attach PDFs, Word documents, diagrams, notes or photos (up to 15 MB).</Text>
      <Pressable
        style={styles.uploadPrimaryBtn}
        onPress={() => (isWeb ? triggerPicker() : s.toast('Choose a file from your device'))}
        disabled={s.uploading}
        accessibilityRole="button">
        <Icon name="upload" size={14} color="#FFFFFF" />
        <Text style={styles.uploadPrimaryText}>{s.uploading ? 'Uploading…' : 'Upload a file'}</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.filesWrap}>
      {isWeb
        ? createElement('input', {
            id: FILE_INPUT_ID,
            type: 'file',
            multiple: true,
            accept: '.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt,.py,.csv,.m4a,.mp3,.webm',
            style: { display: 'none' },
            'aria-label': 'Upload assignment file',
            onChange: (e: { target: HTMLInputElement }) => {
              const list = e.target.files;
              void handleFiles(list);
              e.target.value = '';
            },
          })
        : null}

      {isWeb
        ? createElement(
            'div',
            {
              onDragOver: (e: DragEvent) => {
                e.preventDefault();
                setDragging(true);
              },
              onDragLeave: () => setDragging(false),
              onDrop: (e: DragEvent) => {
                e.preventDefault();
                setDragging(false);
                void handleFiles(e.dataTransfer?.files ?? null);
              },
            },
            dropzoneContent,
          )
        : dropzoneContent}

      <Text style={styles.includedHeading}>Included in your submission</Text>

      <View style={styles.includedList}>
        {s.submitFiles.map((f, idx) => {
          const isVoice = f.kind === 'video';
          const isImage = f.kind === 'image';
          const isOther = f.kind === 'other';
          const iconName: IconName = isVoice ? 'mic' : isImage ? 'scan' : isOther ? 'paperclip' : 'doc';
          return (
            <View key={f.id} style={[styles.includedRow, idx > 0 && styles.includedBorder]}>
              <View style={[styles.tile, { backgroundColor: isImage || isOther ? GREEN_SOFT : BLUE_SOFT }]}>
                <Icon name={iconName} size={16} color={isImage || isOther ? GREEN_TEXT : NAVY} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.includedTitle} numberOfLines={1}>
                  {f.name}
                </Text>
                <Text style={styles.includedMeta}>{f.size}</Text>
              </View>
              {f.url ? (
                <Pressable
                  style={styles.rowOutlineBtn}
                  onPress={() => void openUploadedFile(f.url, f.name)}
                  accessibilityRole="button">
                  <Text style={styles.rowOutlineText}>View</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={styles.rowOutlineBtn}
                  onPress={() => s.setTab(isVoice ? 'viva' : isImage ? 'scanner' : 'text')}
                  accessibilityRole="button">
                  <Text style={styles.rowOutlineText}>Edit</Text>
                </Pressable>
              )}
              {f.uploadId || isOther ? (
                <Pressable
                  style={styles.trashBtn}
                  onPress={() => void s.removeFile(f.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${f.name}`}>
                  <Icon name="trash" size={15} color="#B83232" />
                </Pressable>
              ) : null}
            </View>
          );
        })}

        {!s.vivaAttached ? (
          <View style={[styles.includedRow, styles.includedBorder]}>
            <View style={[styles.tile, { backgroundColor: BLUE_SOFT }]}>
              <Icon name="mic" size={16} color={NAVY} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.includedTitle}>Viva voice note</Text>
              <Text style={styles.includedMeta}>Not yet recorded</Text>
            </View>
            <Pressable style={styles.rowOutlineBtn} onPress={() => s.setTab('viva')} accessibilityRole="button">
              <Text style={styles.rowOutlineText}>Record</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.includedRow, styles.includedBorder]}>
            <View style={[styles.tile, { backgroundColor: GREEN_SOFT }]}>
              <Icon name="mic" size={16} color={GREEN_TEXT} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.includedTitle}>Viva voice note</Text>
              <Text style={styles.includedMeta}>{`${mmss(Math.max(1, s.voiceSeconds))} · Recorded`}</Text>
            </View>
            <Pressable style={styles.rowOutlineBtn} onPress={() => s.setTab('viva')} accessibilityRole="button">
              <Text style={styles.rowOutlineText}>Listen</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

/** Center "My work" card matching authoritative reference Image 3 with real File Upload, Camera Scanner, and Voice Note Viva. */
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
      {s.tab === 'code' ? <CodePane w={w} s={s} /> : null}
      {s.tab === 'files' ? <FilesPane s={s} /> : null}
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
    backgroundColor: SOFT_BG,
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
  filenamePill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 7, backgroundColor: '#F3F7FC' },
  filenameText: { fontFamily: MONO, fontSize: 12.5, fontWeight: '600', color: BODY },
  expandBtn: { width: 32, height: 32, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  codeBox: {
    minHeight: 204,
    flexDirection: 'row',
    borderRadius: 10,
    backgroundColor: DARK_EDITOR,
    overflow: 'hidden',
    paddingVertical: 12,
  },
  codeBoxExpanded: { minHeight: 340 },
  gutter: { width: 36, paddingRight: 10, alignItems: 'flex-end' },
  lineNo: { fontFamily: MONO, fontSize: 12.5, lineHeight: 24, color: '#617796' },
  codeInput: { flex: 1, paddingRight: 14, paddingTop: 0, fontFamily: MONO, fontSize: 13, lineHeight: 24, color: '#E8F1FC' },
  expectedBox: { padding: 14, borderRadius: 10, backgroundColor: '#F3F7FC', borderWidth: 1, borderColor: BORDER, gap: 4 },
  expectedTitle: { fontSize: 13, fontWeight: '700', color: INK },
  expectedVal: { fontFamily: MONO, fontSize: 13, color: INK, marginTop: 2 },
  expectedHint: { fontSize: 12.5, color: BODY, marginTop: 4 },
  codeFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  codeMeta: { fontSize: 12.5, color: MUTED },
  attachCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: NAVY,
  },
  attachCodeText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  filesWrap: { marginTop: 14, gap: 14 },
  dropzone: {
    paddingVertical: 22,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#9FB6D1',
    backgroundColor: '#F6F9FD',
    alignItems: 'center',
    gap: 6,
  },
  dropzoneActive: { borderColor: NAVY, backgroundColor: '#EBF3FC' },
  dropTitle: { fontSize: 15, fontWeight: '700', color: INK, marginTop: 2 },
  dropSub: { fontSize: 12.5, color: BODY, textAlign: 'center' },
  uploadPrimaryBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: NAVY,
  },
  uploadPrimaryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  includedHeading: { fontSize: 14.5, fontWeight: '700', color: INK, marginTop: 2 },
  includedList: { gap: 0 },
  includedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  includedBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  tile: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  includedTitle: { fontSize: 13, fontWeight: '700', color: INK },
  includedMeta: { fontSize: 12, color: MUTED, marginTop: 1 },
  rowOutlineBtn: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD7E6',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowOutlineText: { fontSize: 12, fontWeight: '600', color: INK },
  trashBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  paneWrap: { marginTop: 14, gap: 12 },
});
