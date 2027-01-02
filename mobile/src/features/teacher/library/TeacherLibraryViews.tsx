import { Image } from '@/components/picture';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ScrollHost, useBringIntoView } from '@/components/shell/bring-into-view';
import { Button, ErrorText, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { ThumbnailUploadField } from '@/features/learner/library/ThumbnailUploadField';
import { Choice, Choices, Input } from '@/features/shared/DesignForm';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { emptyPaperUpload, type PaperClass, type PaperUpload, uploadProblem } from '@/features/teacher/papers/paper-upload';
import { PaperFields } from '@/features/teacher/papers/PaperFields';
import { BLUE, BODY, INK, MUTED, Panel } from '@/features/teacher/frame/TeacherParts';
import { type ChosenThumbnail, validateThumbnail } from '@/lib/library/thumbnail';
import { toast } from '@/lib/toast';
import { DetailsTab, ShareTab, StackFace, VersionsTab } from './InspectorTabs';
import type { LibraryFileCard, TeacherLibrary } from './library-data';
import { PHONE_FILE_HALF, PhoneFileCard } from './PhoneFileCard';
import { TEACHER_LIBRARY_REF_WIDTH, s, s as deskS } from './TeacherLibraryViews.styles';
import { phoneS } from './TeacherLibraryViews.phoneStyles';
import { Maple, Space } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { useTitleType } from '@/lib/page-scale';

export { TEACHER_LIBRARY_REF_WIDTH };

export type LibraryUploadType = 'textbook' | 'notes' | 'video' | 'worksheet' | 'mock_exam';

/** What the page's controls do on the Go API; without it the sample's controls only show a note. */
export interface TeacherLibraryLive {
  openSection: (id: string) => void;
  openCrumb: (index: number) => void;
  openFolder: (id: string) => void;
  openCollection: (id: string) => void;
  openTrash: () => void;
  selectFile: (id: string) => void;
  newFolder: () => void;
  newCollection: () => void;
  /** Picks the file and uploads it; resolves to a problem to show, or null when it is done or cancelled. */
  upload: (u: { title: string; type: LibraryUploadType; thumbnail: ChosenThumbnail | null; paper?: PaperUpload }) => Promise<string | null>;
  /** The teacher's classes a past paper can be for; one uploaded with none stays in the library. */
  paperClasses: readonly PaperClass[];
  open: (id: string) => void;
  download: (id: string) => void;
  share: () => void;
  openVersion: (version: number) => void;
  addVersion: () => void;
  /** Where a file is given to the whole school, or to every Maple learner. */
  libraryReview: () => void;
  more: () => void;
  filter: () => void;
  upgradeStorage: () => void;
}

/**
 * Image 4 — Teacher Resource Library & Co-Teaching Collections (`/(teacher)/library`).
 * Manage uploaded worksheets, past papers, slide decks, and shared school department folders.
 */
export function TeacherLibraryDesk({
  lib,
  phone = false,
  live,
}: {
  lib: TeacherLibrary;
  me: TeacherMe;
  phone?: boolean;
  live?: TeacherLibraryLive;
}) {
  // Phones: the same page stacked in one column.
  const s = phone ? phoneS : deskS;
  // On a desk the title is written so it is the Accounting page's 32 on screen; a phone has its own 27.
  const type = useTitleType();
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeLeftFolder, setActiveLeftFolder] = useState('lf-1');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [inspectorTab, setInspectorTab] = useState<'Details' | 'Share' | 'Versions'>('Details');
  const [selectedFileTitle, setSelectedFileTitle] = useState(lib.selectedFile.title);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadType, setUploadType] = useState<LibraryUploadType>('textbook');
  const [uploading, setUploading] = useState(false);
  const [uploadThumb, setUploadThumb] = useState<ChosenThumbnail | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [paper, setPaper] = useState<PaperUpload>(emptyPaperUpload);
  const paperClasses = uploadType === 'mock_exam' ? (live?.paperClasses ?? []) : [];

  const [details, toDetails] = useBringIntoView();
  const choose = (file: LibraryFileCard) => {
    if (live) live.selectFile(file.id);
    else setSelectedFileTitle(file.title.replace('\n', ' '));
    // A phone has the details under the whole list, out of sight.
    if (phone) toDetails();
  };

  const submitUpload = () => {
    if (!uploadTitle.trim()) {
      setUploadError('Enter a title for this resource.');
      return;
    }
    if (uploadThumb) {
      const err = validateThumbnail(uploadType, {
        sizeBytes: uploadThumb.sizeBytes,
        width: uploadThumb.width,
        height: uploadThumb.height,
      });
      if (err) {
        setUploadError(err);
        return;
      }
    }
    const missing = paperClasses.length > 0 ? uploadProblem(paper, new Date()) : null;
    if (missing) {
      setUploadError(missing);
      return;
    }
    setUploadError(null);
    if (live) {
      setUploading(true);
      void live.upload({ title: uploadTitle.trim(), type: uploadType, thumbnail: uploadThumb, ...(paperClasses.length > 0 ? { paper } : {}) }).then((problem) => {
        setUploading(false);
        if (problem) {
          setUploadError(problem);
          return;
        }
        setUploadTitle('');
        setUploadThumb(null);
        setPaper(emptyPaperUpload());
        setUploadOpen(false);
      });
      return;
    }
    toast(
      uploadThumb
        ? `Uploaded "${uploadTitle.trim()}" with ${uploadType === 'video' ? 'landscape' : 'portrait'} thumbnail.`
        : `Uploaded "${uploadTitle.trim()}" to the library.`,
    );
    setUploadTitle('');
    setUploadThumb(null);
    setUploadOpen(false);
  };

  const filteredFiles = lib.files.filter(
    (f) =>
      (!searchQuery.trim() || f.title.toLowerCase().includes(searchQuery.trim().toLowerCase())) &&
      (activeCategory === 'all' || !f.category || f.category === activeCategory),
  );
  const shownTitle = live ? lib.selectedFile.title : selectedFileTitle;
  const selectedId = lib.selectedFile.id ?? '';

  return (
    <View style={s.page}>
      <View style={s.body}>
        {/* Center Main Column */}
        <View style={s.centerCol}>
          {/* Header Row */}
          <View style={s.headerRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={phone ? s.pageTitle : [s.pageTitle, type.title]} {...PAGE_TITLE}>
                Resource Library
              </Text>
              <Text style={phone ? s.pageSub : [s.pageSub, type.line]}>
                Manage your teaching resources, organize files, and collaborate with colleagues.
              </Text>
            </View>

            <View style={s.headerBtns}>
              <Pressable accessibilityRole="button"
                style={s.outlineTopBtn}
                onPress={() => (live ? live.openTrash() : toast('Opened Trash (3 recently deleted items).'))}>
                <Icon name="trash" size={12} color={INK} />
                <Text style={s.outlineTopBtnText}>Trash</Text>
              </Pressable>
              <Pressable accessibilityRole="button"
                style={s.outlineTopBtn}
                onPress={() => (live ? live.newFolder() : toast('Created new folder in O-Level Mathematics.'))}>
                <Icon name="folder" size={12} color={INK} />
                <Text style={s.outlineTopBtnText}>New Folder</Text>
              </Pressable>
              <Pressable accessibilityRole="button"
                style={s.uploadTopBtn}
                onPress={() => setUploadOpen(true)}>
                <Icon name="upload" size={12} color={Maple.surface} />
                <Text style={s.uploadTopBtnText}>Upload Files</Text>
              </Pressable>
            </View>
          </View>

          {/* 6 Category Filter Tiles */}
          <View style={s.categoriesRow}>
            {lib.categories.map((cat) => {
              const on = activeCategory === cat.id;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                  key={cat.id}
                  style={[s.categoryTile, on && s.categoryTileOn]}
                  onPress={() => setActiveCategory(cat.id)}>
                  <View style={[s.categoryIconBox, { backgroundColor: cat.bg }]}>
                    <Icon name={cat.icon} size={15} color={cat.color} />
                  </View>
                  <View style={{ gap: 1 }}>
                    <Text style={s.categoryTitle}>{cat.title}</Text>
                    <Text style={s.categoryCount}>{cat.countLabel}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Middle Explorer Split: Left Folders Tree + Right File Grid */}
          <View style={s.explorerSplit}>
            {/* Left Folders Tree Card */}
            <Panel style={s.foldersPanel}>
              <View style={s.foldersHeaderRow}>
                <Text style={s.foldersHeading}>Folders</Text>
                <Pressable accessibilityRole="button"
                  style={s.miniNewFolderBtn}
                  onPress={() => (live ? live.newFolder() : toast('Added new subfolder.'))}>
                  <Icon name="plus" size={9} color={BLUE} />
                  <Text style={s.miniNewFolderText}>New Folder</Text>
                </Pressable>
              </View>

              <View style={s.leftFoldersList}>
                {lib.leftFolders.map((lf) => {
                  const on = live ? lf.active : activeLeftFolder === lf.id;
                  return (
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                      key={lf.id}
                      style={[s.leftFolderRow, on && s.leftFolderRowOn]}
                      onPress={() => (live ? live.openSection(lf.id) : setActiveLeftFolder(lf.id))}>
                      <View
                        style={[
                          s.folderShapeSmall,
                          { backgroundColor: lf.color },
                        ]}
                      />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text
                          style={[
                            s.leftFolderTitle,
                            on && { color: BLUE },
                          ]}
                          numberOfLines={1}>
                          {lf.title}
                        </Text>
                        <Text style={s.leftFolderSub}>{lf.sub}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </Panel>

            {/* Right File Grid Card */}
            <Panel style={s.filesGridPanel}>
              {/* Breadcrumb */}
              <View style={s.breadcrumbRow}>
                {lib.breadcrumb.map((label, i) =>
                  i === lib.breadcrumb.length - 1 ? (
                    <Text key={i} style={s.breadcrumbCurrent}>
                      {label}
                    </Text>
                  ) : (
                    <View key={i} style={s.breadcrumbRow}>
                      <Text style={s.breadcrumbLink} onPress={live ? () => live.openCrumb(i) : undefined}>
                        {label}
                      </Text>
                      <Icon name="chevronRight" size={10} color={MUTED} />
                    </View>
                  ),
                )}
              </View>

              {/* Search & Controls */}
              <View style={s.gridControlsRow}>
                <View style={s.searchBox}>
                  <Icon name="search" size={11} color={MUTED} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search files and folders..."
                    placeholderTextColor={MUTED}
                    style={s.searchInput}
                  />
                </View>

                <Pressable accessibilityRole="button"
                  style={s.ctrlBtn}
                  onPress={() => (live ? live.filter() : toast('Filtered files by type & tag.'))}>
                  <Icon name="list" size={11} color={INK} />
                  <Text style={s.ctrlBtnText}>Filter</Text>
                </Pressable>

                <View style={s.sortSelect}>
                  <Text style={s.ctrlBtnText}>Last Modified</Text>
                  <Icon name="chevronDown" size={9} color={INK} />
                </View>

                <View style={s.viewToggleWrap}>
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: viewMode === 'grid' }} accessibilityLabel="Grid view"
                    style={[
                      s.viewIconBtn,
                      viewMode === 'grid' && s.viewIconBtnOn,
                    ]}
                    onPress={() => setViewMode('grid')}>
                    <Icon
                      name="grid"
                      size={11}
                      color={viewMode === 'grid' ? BLUE : BODY}
                    />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: viewMode === 'list' }} accessibilityLabel="List view"
                    style={[
                      s.viewIconBtn,
                      viewMode === 'list' && s.viewIconBtnOn,
                    ]}
                    onPress={() => setViewMode('list')}>
                    <Icon
                      name="list"
                      size={11}
                      color={viewMode === 'list' ? BLUE : BODY}
                    />
                  </Pressable>
                </View>
              </View>

              {/* Row 1: 4 Subfolder Cards */}
              <View style={s.fourColRow}>
                {lib.subFolders.map((sf) => (
                  <Pressable accessibilityRole="button"
                    key={sf.id}
                    style={s.subFolderCard}
                    onPress={() => (live ? live.openFolder(sf.id) : toast(`Opened folder "${sf.title}" (${sf.filesLabel}).`))}>
                    <View style={s.subFolderTop}>
                      <View style={s.bigFolderGraphic}>
                        <View
                          style={[
                            s.bigFolderTab,
                            { backgroundColor: sf.folderColor },
                          ]}
                        />
                        <View
                          style={[
                            s.bigFolderBody,
                            { backgroundColor: sf.folderColor },
                          ]}
                        />
                      </View>
                      <Text style={s.dotsMenu}>•••</Text>
                    </View>

                    <View style={s.subFolderMetaRow}>
                      <View
                        style={[
                          s.miniTypeBadge,
                          { backgroundColor: sf.badgeBg },
                        ]}>
                        <Text style={s.miniTypeBadgeText}>{sf.badgeGlyph}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.subFolderTitle} numberOfLines={1}>
                          {sf.title}
                        </Text>
                        <Text style={s.subFolderCount}>{sf.filesLabel}</Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>

              {/* Rows 2 & 3: 8 File Cards */}
              <View style={s.filesGridWrap}>
                {filteredFiles.map((file) => phone ? (
                  <PhoneFileCard key={file.id} file={file} onPress={() => choose(file)} />
                ) : (
                  <Pressable accessibilityRole="button"
                    key={file.id}
                    style={s.fileCard}
                    onPress={() => choose(file)}>
                    <FileThumbnailPreview file={file} />
                    <View style={s.fileCardBody}>
                      <View
                        style={[
                          s.fileKindBadge,
                          { backgroundColor: file.badgeColor },
                        ]}>
                        <Text style={s.fileKindBadgeText}>{file.badgeText}</Text>
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={s.fileCardTitle}>{file.title}</Text>
                        <Text style={s.fileCardMeta}>{file.meta}</Text>
                        <Text style={s.fileCardMeta}>{file.date}</Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
                {phone && filteredFiles.length % 2 ? <View style={PHONE_FILE_HALF} /> : null}
              </View>
            </Panel>
          </View>

          {/* Bottom Card: Co-Teaching Collections */}
          <Panel style={s.collectionsPanel}>
            <View style={s.collectionsHeader}>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={s.sectionTitle}>Co-Teaching Collections</Text>
                <Text style={s.pageSub}>
                  Shared resource collections with your colleagues and school departments.
                </Text>
              </View>
              <View style={s.collectionsHeaderRight}>
                <Text style={s.viewAllLink} onPress={live ? () => live.openSection('collections') : undefined}>
                  View All
                </Text>
                <Pressable accessibilityRole="button"
                  style={s.newCollectionBtn}
                  onPress={() => (live ? live.newCollection() : toast('Created new shared Co-Teaching Collection.'))}>
                  <Icon name="plus" size={11} color={Maple.surface} />
                  <Text style={s.newCollectionBtnText}>New Collection</Text>
                </Pressable>
              </View>
            </View>

            <View style={s.collectionsRow}>
              {lib.collections.map((col) => (
                <Pressable accessibilityRole="button"
                  key={col.id}
                  style={s.collectionCard}
                  onPress={() => (live ? live.openCollection(col.id) : toast(`Opened ${col.title} (${col.stats})`))}>
                  <View style={s.collectionTopRow}>
                    <View
                      style={[
                        s.collectionIconTile,
                        { backgroundColor: col.color },
                      ]}>
                      <Icon name={col.icon} size={15} color={Maple.surface} />
                    </View>
                    <View style={{ flex: 1, gap: 1 }}>
                      <View style={s.collectionTitleRow}>
                        <Text style={s.collectionTitle} numberOfLines={1}>
                          {col.title}
                        </Text>
                        <Text style={s.dotsVert}>⋮</Text>
                      </View>
                      <Text style={s.collectionSub}>{col.subtitle}</Text>
                      <Text style={s.collectionStats}>{col.stats}</Text>
                    </View>
                  </View>

                  <View style={s.avatarStackRow}>
                    {col.faces.map((face, idx) => (
                      <StackFace key={idx} face={face} first={idx === 0} s={s} />
                    ))}
                    {col.extraCount ? (
                      <View style={s.extraCountCircle}>
                        <Text style={s.extraCountText}>{col.extraCount}</Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          </Panel>
        </View>

        {/* Right Column: Selected File Inspector + Popular Resources */}
        <View ref={details} collapsable={false} style={s.rightCol}>
          {/* Card 1: Selected File Inspector */}
          <Panel style={s.inspectorCard}>
            {/* Worksheet Document Preview Box */}
            <View style={s.docPreviewSheet}>
              <View style={s.docCloseCircle}>
                <Icon name="close" size={9} color={INK} />
              </View>
              <Text style={s.docSheetHead}>{lib.selectedFile.preview.head}</Text>
              <Text style={s.docSheetTitle}>{lib.selectedFile.preview.title}</Text>
              <View style={s.docSheetBody}>
                <View style={{ flex: 1, gap: 3 }}>
                  {lib.selectedFile.preview.lines.map((line, i) => (
                    <Text key={i} style={s.docTinyLine}>
                      {line}
                    </Text>
                  ))}
                </View>
                <View style={s.docMiniGraph}>
                  <View style={s.graphAxisV} />
                  <View style={s.graphAxisH} />
                  <View style={s.graphDiagLine} />
                </View>
              </View>
            </View>

            {/* File Title Row */}
            <View style={s.inspectorTitleRow}>
              <View style={[s.wordBigTile, { backgroundColor: lib.selectedFile.badge.color }]}>
                <Text style={[s.wordBigTileText, lib.selectedFile.badge.text.length > 1 && s.wordBigTileLong]}>{lib.selectedFile.badge.text}</Text>
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={s.inspectorFileTitle} numberOfLines={1}>
                  {shownTitle}
                </Text>
                <Text style={s.inspectorFileMeta}>{lib.selectedFile.meta}</Text>
              </View>
            </View>

            {/* Inspector Tabs */}
            <View style={s.inspectorTabs}>
              {(['Details', 'Share', 'Versions'] as const).map((t) => {
                const on = inspectorTab === t;
                return (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
                    key={t}
                    style={[s.inspectorTab, on && s.inspectorTabOn]}
                    onPress={() => setInspectorTab(t)}>
                    <Text
                      style={[
                        s.inspectorTabText,
                        on && s.inspectorTabTextOn,
                      ]}>
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {inspectorTab === 'Versions' && lib.selectedFile.versions ? (
              <VersionsTab s={s} file={lib.selectedFile} live={live} />
            ) : inspectorTab === 'Share' ? (
              <ShareTab s={s} file={lib.selectedFile} live={live} />
            ) : (
              <DetailsTab s={s} file={lib.selectedFile} live={live} />
            )}

            {/* Open + Share / Download */}
            <Pressable accessibilityRole="button"
              style={s.openFileBtn}
              onPress={() => (live ? live.open(selectedId) : toast(`Opened ${selectedFileTitle}`))}>
              <Text style={s.openFileBtnText}>Open</Text>
            </Pressable>

            <View style={s.inspectorBottomBtns}>
              <Pressable accessibilityRole="button"
                style={s.secActionBtn}
                onPress={() => (live ? live.share() : toast(`Shared link to ${selectedFileTitle}`))}>
                <Icon name="share" size={11} color={INK} />
                <Text style={s.secActionText}>Share</Text>
              </Pressable>
              <Pressable accessibilityRole="button"
                style={s.secActionBtn}
                onPress={() => (live ? live.download(selectedId) : toast(`Downloaded ${selectedFileTitle}`))}>
                <Icon name="download" size={11} color={INK} />
                <Text style={s.secActionText}>Download</Text>
              </Pressable>
              <Pressable style={s.dotsSquareBtn} onPress={live ? live.more : undefined} accessibilityRole="button" accessibilityLabel="More file options">
                <Text style={s.dotsMenu}>•••</Text>
              </Pressable>
            </View>
          </Panel>

          {/* Card 2: Popular Resources */}
          <Panel style={s.popularCard}>
            <View style={s.popularHeaderRow}>
              <View style={s.popularTitleGroup}>
                <Text style={s.flameEmoji}>🔥</Text>
                <Text style={s.sectionTitle}>Popular Resources</Text>
              </View>
              <Text style={s.viewAllLink}>View All</Text>
            </View>

            <View style={s.popularList}>
              {lib.popularResources.map((pr) => (
                <View key={pr.id} style={s.popularRow}>
                  <View
                    style={[
                      s.fileKindBadge,
                      { backgroundColor: pr.badgeColor },
                    ]}>
                    <Text style={s.fileKindBadgeText}>{pr.badgeText}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={s.popularRowTitle} numberOfLines={1}>
                      {pr.title}
                    </Text>
                    <Text style={s.popularRowMeta}>{pr.meta}</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Download ${pr.title}`}
                    style={s.popularDownloadBtn}
                    onPress={() => (live ? live.download(pr.id) : toast(`Downloaded ${pr.title}`))}>
                    <Icon name="download" size={11} color={BLUE} />
                  </Pressable>
                </View>
              ))}
            </View>
          </Panel>

          {/* Card 3: Storage Usage (a desk's rail; a phone has no room for it) */}
          {phone ? null : (
            <View style={s.storageCard}>
              <Text style={s.storageTitle}>Storage Usage</Text>
              <Text style={s.storageSub}>{lib.storageUsed}</Text>
              <View style={s.storageTrack}>
                <View
                  style={[s.storageFill, { width: `${lib.storagePct}%` }]}
                />
              </View>
              <Pressable accessibilityRole="button"
                style={s.upgradeStorageBtn}
                onPress={() => (live ? live.upgradeStorage() : toast('Upgrading Educator Cloud Storage to 100 GB.'))}>
                <Icon name="trophy" size={11} color={BLUE} />
                <Text style={s.upgradeStorageText}>Upgrade Storage</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>

      <Sheet visible={uploadOpen} title="Upload Content & Thumbnail" onClose={() => setUploadOpen(false)}>
        <View style={{ gap: Space.sm }}>
          <Input
            label="Title"
            value={uploadTitle}
            onChangeText={setUploadTitle}
            placeholder="e.g. Senior 3 Mathematics Textbook"
          />
          <Type role="label">Content Type</Type>
          <Choices>
            {(
              [
                { value: 'textbook', label: 'Book / Textbook' },
                { value: 'notes', label: 'Class Notes' },
                { value: 'video', label: 'Video Lesson' },
                { value: 'worksheet', label: 'Worksheet' },
                { value: 'mock_exam', label: 'Past Paper' },
              ] as const
            ).map((t) => (
              <Choice
                key={t.value}
                label={t.label}
                on={uploadType === t.value}
                onPress={() => setUploadType(t.value)}
              />
            ))}
          </Choices>
          {paperClasses.length > 0 ? <PaperFields value={paper} classes={paperClasses} keeps onChange={setPaper} /> : null}
          <ThumbnailUploadField
            contentType={uploadType}
            value={uploadThumb}
            onChange={setUploadThumb}
          />
          {uploadError ? <ErrorText message={uploadError} /> : null}
          <Button label="Upload Resource" icon="upload" onPress={submitUpload} busy={uploading} busyLabel="Uploading…" />
        </View>
      </Sheet>
    </View>
  );
}

export function TeacherLibraryPhone({ lib, me, live }: { lib: TeacherLibrary; me: TeacherMe; live?: TeacherLibraryLive }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: Maple.canvas }}>
      <ScrollHost.Provider value={scroll}>
        <TeacherLibraryDesk lib={lib} me={me} phone live={live} />
      </ScrollHost.Provider>
    </ScrollView>
  );
}

function FileThumbnailPreview({ file }: { file: LibraryFileCard }) {
  if (file.kind === 'mp4' && file.videoThumb) {
    return (
      <View style={s.thumbBox}>
        <Image decorative
          source={file.videoThumb}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
        <View style={s.thumbVideoDur}>
          <Text style={s.thumbVideoDurText}>{file.videoDuration}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={s.thumbBox}>
      <View
        style={[
          s.thumbTopStripe,
          { backgroundColor: file.badgeColor },
        ]}
      />
      <View style={s.thumbDocLines}>
        <View style={s.thumbMiniBadge}>
          <Text style={[s.thumbMiniBadgeText, { color: file.badgeColor }]}>
            {file.badgeText}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={s.mockLineWide} />
          <View style={s.mockLineMed} />
          <View style={s.mockLineShort} />
        </View>
      </View>
      <Text style={s.thumbDots}>•••</Text>
    </View>
  );
}
