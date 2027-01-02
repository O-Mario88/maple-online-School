/**
 * A teacher's Resource Library in the Library's own layout (Edwin, 2 Jan 2027: "the resource thumbnails just like the
 * Library page and the exact design for mobile and desktop"): popular files where learners have Continue reading, the
 * places, types and storage in the left column, folders, then the files as the Library's wide cards with their real
 * fronts. A file's details, sharing and versions open in a small centred box.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, SearchField, useContentWidth, useShell } from '@/components/ui';
import { FILTER_COLUMN, FILTER_COLUMN_GAP } from '@/components/ui/filter-column';
import { PageNumbers } from '@/components/ui/page-numbers';
import { Sheet } from '@/components/ui/Sheet';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CatalogueTabs, GRID_GAP, LayoutSwitch, pageSizeFor } from '@/features/learner/library/explore/Catalogue';
import { CARD_MIN_WIDTH, type CardLayout } from '@/features/learner/library/explore/ResourceCard';
import { PageHead } from '@/features/school/kit/AdminKit';
import { PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_MAX_WIDTH, PAGE_TOP } from '@/lib/layout';
import { gridColumns, paginate } from '@/lib/library/explore';
import { toast } from '@/lib/toast';

import { FrontMaker } from '../front/FrontMaker';
import type { TeacherLibraryLive } from '../library-actions';
import type { LibraryFileCard, TeacherLibrary } from '../library-data';
import { UploadBox } from '../UploadBox';
import { FileBox } from './FileBox';
import { FileCard } from './FileCard';
import { LibraryColumn } from './LibraryColumn';
import { emptyWords, ordered, searched, SHELF_ORDERS, type ShelfOrder } from './shelf-data';
import { CoTeaching, Folders, PopularFiles } from './ShelfRows';

const TOP_PHONE = 16;
/** Three files to a row on a laptop, as the Library has its books. */
const MAX_COLUMNS = 3;

interface TeacherShelfProps {
  lib: TeacherLibrary;
  live?: TeacherLibraryLive;
  /** The teacher is looking at what they threw away. */
  trash?: boolean;
}

function Crumbs({ lib, onCrumb }: { lib: TeacherLibrary; onCrumb: (i: number) => void }) {
  const last = lib.breadcrumb.length - 1;
  return (
    <View style={st.crumbs}>
      {lib.breadcrumb.map((label, i) =>
        i === last ? (
          <Text key={i} style={st.here}>
            {label}
          </Text>
        ) : (
          <View key={i} style={st.crumbs}>
            <Pressable onPress={() => onCrumb(i)} accessibilityRole="button" hitSlop={6}>
              <Text style={st.crumb}>{label}</Text>
            </Pressable>
            <Icon name="chevronRight" size={14} color={Maple.secondary} />
          </View>
        ),
      )}
    </View>
  );
}

export function TeacherShelf({ lib, live, trash: inTrash = false }: TeacherShelfProps) {
  const { wide } = useShell();
  const window = useContentWidth();
  const [section, setSection] = useState(lib.leftFolders[0]?.id ?? '');
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<ShelfOrder>('newest');
  const [layout, setLayout] = useState<CardLayout>('grid');
  const [page, setPage] = useState(1);
  const [browsing, setBrowsing] = useState(false);
  const [details, setDetails] = useState<LibraryFileCard>();
  const [uploading, setUploading] = useState(false);

  const pad = wide ? PAGE_GUTTER : PAGE_GUTTER_PHONE;
  const inner = Math.max(CARD_MIN_WIDTH, Math.min(window, PAGE_MAX_WIDTH) - pad * 2);
  const column = wide && inner >= FILTER_COLUMN + FILTER_COLUMN_GAP + CARD_MIN_WIDTH;
  const width = column ? inner - FILTER_COLUMN - FILTER_COLUMN_GAP : inner;
  const cols = layout === 'list' ? 1 : gridColumns(width, CARD_MIN_WIDTH, GRID_GAP, MAX_COLUMNS);
  const card = Math.floor((width - GRID_GAP * (cols - 1)) / cols);

  const inType = (id: string) => lib.files.filter((f) => id === 'all' || f.category === id);
  const ofType = inType(type);
  // How many of each type are in the place shown, which is what choosing one shows.
  const types = lib.categories.map((c) => ({ ...c, count: inType(c.id).length }));
  const paged = paginate(ordered(searched(ofType, query), order), page, pageSizeFor(width, layout));
  const first =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setPage(1);
      set(v);
    };
  const say = (words: string) => toast(words);
  const folders = searched(lib.subFolders, query);
  const popular = inTrash ? [] : (lib.popularFiles ?? []);
  // Another place starts from its first page with nothing searched for.
  const goTo = (go: () => void) => {
    setPage(1);
    setQuery('');
    go();
  };
  const openSection = (id: string) => goTo(() => (live ? live.openSection(id) : setSection(id)));
  const show = (f: LibraryFileCard) => {
    live?.selectFile(f.id);
    setDetails(f);
  };
  const search = <SearchField label="Search files and folders" placeholder="Search files and folders" value={query} onChangeText={first(setQuery)} />;
  const active = live ? (lib.leftFolders.find((f) => f.active)?.id ?? '') : section;
  const side = (withSearch: boolean) => (
    <LibraryColumn lib={lib} types={types} section={active} onSection={openSection} type={type} onType={first(setType)} onStorage={() => (live ? live.upgradeStorage() : say('Upgrade storage'))} search={withSearch ? search : undefined} />
  );
  const none = emptyWords(query, type, inTrash);
  const count = paged.total === 0 ? 'No files' : `${paged.from}–${paged.to} of ${paged.total} ${paged.total === 1 ? 'file' : 'files'}`;

  const trash = <Button label={inTrash ? 'Leave Trash' : 'Trash'} icon="trash" variant="secondary" block={!wide} onPress={() => goTo(() => (live ? live.openTrash() : say('Trash')))} />;
  const folder = <Button label="New Folder" icon="folder" variant="secondary" block={!wide} onPress={() => (live ? live.newFolder() : say('New Folder'))} />;
  const upload = <Button label="Upload Files" icon="upload" block={!wide} onPress={() => setUploading(true)} />;
  const tools = wide ? (
    <View style={st.tools}>
      {trash}
      {folder}
      {upload}
    </View>
  ) : (
    <View style={st.stackTools}>
      {upload}
      <View style={st.tools}>
        <View style={st.half}>{folder}</View>
        <View style={st.half}>{trash}</View>
      </View>
    </View>
  );

  return (
    <PageScroll style={st.ground} keyboardShouldPersistTaps="handled">
      <View style={[st.page, { paddingHorizontal: pad, paddingTop: wide ? PAGE_TOP : TOP_PHONE }]}>
        <PageHead
          title="Resource Library"
          subtitle="Manage your teaching resources, organize files, and collaborate with colleagues."
          phone={!wide}
          right={wide ? tools : undefined}
        />
        {wide ? null : tools}
        <PopularFiles files={popular} width={inner} wide={wide} onDetails={show} onDownload={(f) => (live ? live.download(f.id) : say('Downloaded'))} />
        <View style={column ? st.withColumn : st.stack}>
          {column ? (
            <View style={st.column} role="group" accessibilityLabel="Browse your library">
              {side(true)}
            </View>
          ) : (
            <View style={st.stackTools}>
              {search}
              <Pressable onPress={() => setBrowsing(true)} style={st.browse} accessibilityRole="button">
                <Icon name="sliders" size={15} color={Maple.navy} />
                <Text style={st.browseText}>Places and types</Text>
              </Pressable>
            </View>
          )}
          <View style={column ? st.files : st.stack}>
            <Crumbs lib={lib} onCrumb={(i) => goTo(() => live?.openCrumb(i))} />
            <Folders folders={folders} width={width} onOpen={(f) => goTo(() => (live ? live.openFolder(f.id) : say(f.title)))} />
            <View style={st.head}>
              <CatalogueTabs tabs={SHELF_ORDERS} tab={order} onTab={first(setOrder)} />
              <View style={st.headRight}>
                <Text style={st.count}>{count}</Text>
                <LayoutSwitch layout={layout} onLayout={first(setLayout)} />
              </View>
            </View>
            {paged.total === 0 ? (
              <View style={st.empty}>
                <Text style={st.here}>{none.title}</Text>
                <Text style={st.crumb}>{none.hint}</Text>
              </View>
            ) : (
              <View style={st.grid}>
                {paged.items.map((f) => (
                  <FileCard key={f.id} file={f} width={card} layout={layout} onDetails={() => show(f)} onOpen={() => (live ? live.open(f.id) : say('Opened'))} onFavorite={inTrash ? undefined : () => (live ? live.favorite(f, !f.favorite) : say('Added to your favorites.'))} />
                ))}
              </View>
            )}
            <PageNumbers page={paged.page} pages={paged.pages} onPage={setPage} label="Pages of files" />
          </View>
        </View>
        <CoTeaching collections={lib.collections} width={inner} onOpen={(c) => goTo(() => (live ? live.openCollection(c.id) : say(c.title)))} onAll={() => openSection('collections')} onNew={() => (live ? live.newCollection() : say('New Collection'))} />
      </View>
      <Sheet visible={browsing && !column} title="Places and types" onClose={() => setBrowsing(false)}>
        {side(false)}
        <Button label={`Show ${paged.total} ${paged.total === 1 ? 'file' : 'files'}`} onPress={() => setBrowsing(false)} />
      </Sheet>
      {details ? <FileBox key={details.id} card={details} file={lib.selectedFile} live={live} onClose={() => setDetails(undefined)} /> : null}
      <UploadBox visible={uploading} live={live} onClose={() => setUploading(false)} />
      {live ? <FrontMaker files={[...paged.items, ...popular]} save={live.saveFront} /> : null}
    </PageScroll>
  );
}

const st = StyleSheet.create({
  ground: { backgroundColor: Maple.canvas },
  page: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', gap: 28, paddingBottom: 110 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  half: { flex: 1 },
  withColumn: { flexDirection: 'row', alignItems: 'flex-start', gap: FILTER_COLUMN_GAP },
  column: { width: FILTER_COLUMN, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  files: { flex: 1, minWidth: 0, gap: Space.md },
  stack: { gap: Space.md },
  stackTools: { gap: 10 },
  browse: { height: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  browseText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  crumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  crumb: { ...TypeScale.bodySecondary, color: Maple.secondary },
  here: { ...TypeScale.cardTitle, color: Maple.navy },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: Space.md, rowGap: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: 6, marginLeft: 'auto' },
  count: { ...TypeScale.meta, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 40, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
});
