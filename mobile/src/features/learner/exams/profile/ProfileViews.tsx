/**
 * A school's profile as a learner reads it (Edwin's School Connect mockup 04, approved 19 Dec 2026): its campus and
 * centre, people, national results, projects, sports, campus life and fees, with the ways to register for exams
 * through it, save it or apply to join. The design build draws the sample; the real page passes its actions
 * (LiveProfile).
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, ErrorText, Tap, usePageTitle } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { Crumbs, Frame } from '../centres/CentresFrame';
import type { Pic } from '../examHome';
import type { ProfileFile, ProfilePage, ProfilePicture, ProfileStat } from './profile';
import { ResultsPanel } from './ResultsPanel';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface ProfileLive {
  onHome?: () => void;
  onDiscover?: () => void;
  onRegister?: () => void;
  onSave?: (on: boolean) => void;
  onAdmission?: () => void;
  onApplication?: () => void;
  onFile?: (f: ProfileFile) => void;
  registering?: boolean;
  saving?: boolean;
  /** Why the learner can't register through this school now, or empty. */
  problem?: string;
  error?: string;
}

interface Props {
  page: ProfilePage;
  live?: ProfileLive;
}

type More = 'projects' | 'teams' | 'gallery' | 'files';
type OnMore = (more: More) => void;

/** From this width the three buttons fit side by side. */
const BUTTONS_WIDTH = 600;
/** How many projects and campus pictures the page itself shows. */
const SHOWN = 3;
const CHANGE_INK = { up: Maple.successText, down: Maple.errorText, level: L.body } as const;
const CHANGE_ICON: Record<'up' | 'down' | 'level', IconName> = { up: 'arrowUp', down: 'arrowDown', level: 'minus' };

function Photo({ source, label, icon, tall }: { source?: Pic; label: string; icon: IconName; tall?: boolean }) {
  return (
    <View style={[s.photo, tall && s.photoTall]}>
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={label} /> : <Icon name={icon} size={28} color={Maple.blueLine} />}
    </View>
  );
}

function Actions({ page, live }: Props) {
  const stacked = useWindowDimensions().width < BUTTONS_WIDTH;
  return (
    <View style={[s.actions, stacked && s.actionsPhone]}>
      <Button label="Register for Exams" icon="calendar" block={stacked} disabled={!!live?.problem} busy={live?.registering} busyLabel="Starting…" onPress={() => live?.onRegister?.()} />
      <Button label={page.saved ? 'Saved' : 'Save'} icon={page.saved ? 'bookmarkOn' : 'bookmark'} block={stacked} busy={live?.saving} onPress={() => live?.onSave?.(!page.saved)} />
      <Button label="Apply for Admission" icon="cap" block={stacked} onPress={() => live?.onAdmission?.()} />
    </View>
  );
}

function Head({ page, live, phone }: Props & { phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <View>
      <Crumbs live={live} here={page.name} />
      <View style={phone ? s.headPhone : s.head}>
        <Text style={[s.title, phone && s.titlePhone, s.shrink, titleType]} {...PAGE_TITLE}>
          {page.title}
        </Text>
        <Actions page={page} live={live} />
      </View>
      {live?.error ? <ErrorText message={live.error} /> : null}
      {live?.problem ? (
        <View style={s.problem}>
          <Text style={[s.small, s.shrink]}>{live.problem}</Text>
          {live.onApplication ? (
            <Tap label="Open your application" onPress={live.onApplication} hoverStyle={s.hover}>
              <Text style={s.link}>Open your application</Text>
            </Tap>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Identity({ page, phone }: { page: ProfilePage; phone?: boolean }) {
  return (
    <View style={[s.identity, !phone && s.identityDesk]}>
      <View style={s.crest}>
        {page.crest ? <Image source={page.crest} style={s.crestImage} contentFit="contain" accessibilityLabel={`${page.name} crest`} /> : <Icon name="campus" size={44} color={Maple.blueLine} />}
      </View>
      <View style={s.identityText}>
        <Text style={s.name}>{page.name}</Text>
        {page.verified ? (
          <View style={s.tight}>
            <Icon name="verified" size={20} color={Maple.success} />
            <Text style={s.verified}>Verified Centre</Text>
          </View>
        ) : null}
        {page.tagline ? <Text style={s.small}>{page.tagline}</Text> : null}
        <View style={s.facts}>
          {page.facts.map((f) => (
            <View key={f.label} style={s.fact}>
              <Icon name={f.icon} size={18} color={L.ink} />
              <Text style={s.factLabel}>{f.label}</Text>
              <Text style={[s.factValue, f.boxed && s.factBox]}>{f.value}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function Hero({ page, phone }: { page: ProfilePage; phone?: boolean }) {
  return (
    <View style={[s.panel, phone ? s.heroPhone : s.hero]}>
      <View style={[s.cover, phone ? s.coverPhone : s.coverDesk]}>
        {page.cover ? <Image source={page.cover} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`${page.name} campus`} /> : <Icon name="campus" size={64} color={Maple.blueLine} />}
      </View>
      <Identity page={page} phone={phone} />
    </View>
  );
}

/** A figure about the school; the learning resources open the files it shares, when there are any. */
function Stat({ stat, onOpen }: { stat: ProfileStat; onOpen?: () => void }) {
  const { change } = stat;
  const body = (
    <>
      <Icon name={stat.icon} size={32} color={L.ink} />
      <View style={s.shrink}>
        <View style={s.tight}>
          <Text style={s.small}>{stat.label}</Text>
          {onOpen ? <Icon name="chevronRight" size={16} color={Maple.blueText} /> : null}
        </View>
        <Text style={change || stat.note ? s.figure : s.body}>{stat.value}</Text>
        {change ? (
          <View style={s.tight}>
            <Icon name={CHANGE_ICON[change.direction]} size={14} color={CHANGE_INK[change.direction]} />
            <Text style={[s.meta, { color: CHANGE_INK[change.direction] }]}>{change.text} YoY</Text>
          </View>
        ) : null}
        {stat.note ? <Text style={s.meta}>{stat.note}</Text> : null}
      </View>
    </>
  );
  if (!onOpen) return <View style={s.stat}>{body}</View>;
  return (
    <Tap label={`${stat.label}: open the school’s files`} onPress={onOpen} style={s.stat} hoverStyle={s.hover}>
      {body}
    </Tap>
  );
}

function Ticks({ items }: { items: readonly string[] }) {
  return (
    <View style={s.ticks}>
      {items.map((t) => (
        <View key={t} style={s.tight}>
          <Icon name="verified" size={20} color={Maple.success} />
          <Text style={s.small}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Numbers({ page, phone, onMore }: { page: ProfilePage; phone?: boolean; onMore: OnMore }) {
  return (
    <View style={[s.panel, s.numbers, phone && s.numbersPhone]}>
      {page.stats.map((x) => (
        <Stat key={x.key} stat={x} onOpen={x.key === 'resources' && page.files.length ? () => onMore('files') : undefined} />
      ))}
      <Ticks items={page.ticks} />
    </View>
  );
}

/** A titled card, with the way to see all of it when there is something to see. */
function Card({ icon, title, about, fill, more, onMore, children }: { icon: IconName; title: string; about?: string; fill?: boolean; more?: string; onMore?: () => void; children: ReactNode }) {
  return (
    <View style={[s.panel, s.card, fill && s.fill]}>
      <View style={s.cardHead}>
        <Icon name={icon} size={24} color={L.ink} />
        <Text style={[s.cardTitle, s.grow]} accessibilityRole="header">
          {title}
          {about ? <Text style={s.cardAbout}> ({about})</Text> : null}
        </Text>
        {more && onMore ? (
          <Tap label={more} onPress={onMore} hoverStyle={s.hover} style={s.tight}>
            <Text style={s.link}>{more}</Text>
            <Icon name="arrowRight" size={16} color={Maple.blueText} />
          </Tap>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const Missing = ({ children }: { children: string }) => <Text style={s.small}>{children}</Text>;

function Pictures({ items, icon }: { items: readonly ProfilePicture[]; icon: IconName }) {
  return (
    <View style={s.pictures}>
      {items.slice(0, SHOWN).map((x) => (
        <View key={x.title} style={s.picture}>
          <Photo source={x.photo} label={x.title} icon={icon} />
          <Text style={s.pictureTitle}>{x.title}</Text>
        </View>
      ))}
    </View>
  );
}

function List({ items }: { items: readonly string[] }) {
  return (
    <View style={s.list}>
      {items.map((x) => (
        <View key={x} style={s.tight}>
          <Icon name="verified" size={16} color={Maple.success} />
          <Text style={s.metaInk}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

function Life({ page, onMore }: { page: ProfilePage; onMore: OnMore }) {
  const { projects, sports, clubs, campus } = page;
  return (
    <>
      <Card icon="layers" title="CBC Projects" more={projects.length ? 'View All Projects' : undefined} onMore={() => onMore('projects')}>
        {projects.length ? <Pictures items={projects} icon="bulb" /> : <Missing>The school has not published a project yet.</Missing>}
      </Card>
      <Card icon="trophy" title="Athletics" more={sports.length + clubs.length ? 'View Teams' : undefined} onMore={() => onMore('teams')}>
        {sports.length ? (
          <View style={s.athletics}>
            <View style={s.grow}>
              <Photo source={page.sportsPhoto} label={`Sport at ${page.name}`} icon="trophy" tall />
            </View>
            <List items={sports} />
          </View>
        ) : (
          <Missing>The school has not listed its sports yet.</Missing>
        )}
      </Card>
      <Card icon="people" title="Campus Life" more={campus.length ? 'View Gallery' : undefined} onMore={() => onMore('gallery')}>
        {campus.length ? <Pictures items={campus} icon="building" /> : <Missing>The school has not shown its campus yet.</Missing>}
      </Card>
    </>
  );
}

function Fees({ fees, fill }: { fees: ProfilePage['fees']; fill?: boolean }) {
  return (
    <Card icon="wallet" title="Fees" about={fees.period} fill={fill}>
      {fees.lines.length ? (
        <View>
          {fees.lines.map((l) => (
            <View key={l.label} style={s.feeLine}>
              <Text style={[s.small, s.grow]}>{l.label}</Text>
              <Text style={s.amount}>{l.amount}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Missing>The school has not published its fees for a year yet.</Missing>
      )}
      {fees.includes ? (
        <View style={s.note}>
          <Icon name="info" size={20} color={Maple.blueText} />
          <Text style={[s.metaInk, s.shrink]}>
            <Text style={s.bold}>Includes: </Text>
            {fees.includes}
          </Text>
        </View>
      ) : null}
      {fees.verified ? (
        <View style={[s.note, s.noteGood]}>
          <Icon name="verified" size={20} color={Maple.successText} />
          <View style={s.shrink}>
            <Text style={s.goodTitle}>Verified Fees Structure</Text>
            <Text style={s.metaInk}>Checked by Maple against the school’s own published fees.</Text>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

function Results({ page, fill }: { page: ProfilePage; fill?: boolean }) {
  return (
    <View style={[s.panel, s.card, fill && s.fill]}>
      {page.results ? (
        <ResultsPanel results={page.results} />
      ) : (
        <>
          <Text style={s.cardTitle} accessibilityRole="header">
            National Results
          </Text>
          <Missing>Maple has not verified results for this school yet.</Missing>
        </>
      )}
    </View>
  );
}

const MORE_TITLE: Record<More, string> = { projects: 'CBC Projects', teams: 'Teams and clubs', gallery: 'Campus Life', files: 'School files' };

/** All of a card's items, in a sheet over the page. */
function MoreSheet({ page, more, onFile, onClose }: { page: ProfilePage; more?: More; onFile?: (f: ProfileFile) => void; onClose: () => void }) {
  if (!more) return null;
  if (more === 'files')
    return (
      <Sheet visible title={MORE_TITLE.files} onClose={onClose}>
        {page.files.map((f) => (
          <Tap key={f.title} label={`Open ${f.title}`} onPress={() => onFile?.(f)} style={s.file} hoverStyle={s.hover}>
            <Icon name="doc" size={22} color={L.ink} />
            <View style={s.grow}>
              <Text style={s.caption}>{f.title}</Text>
              <Text style={s.meta}>{f.note}</Text>
            </View>
            <Icon name="download" size={20} color={Maple.blueText} />
          </Tap>
        ))}
      </Sheet>
    );
  const pictures = more === 'gallery' ? page.campus : page.projects;
  return (
    <Sheet visible title={MORE_TITLE[more]} onClose={onClose}>
      {more === 'teams' ? (
        <>
          <Text style={s.caption}>Sports</Text>
          {page.sports.length ? <List items={page.sports} /> : <Missing>The school has not listed its sports yet.</Missing>}
          <Text style={s.caption}>Clubs</Text>
          {page.clubs.length ? <List items={page.clubs} /> : <Missing>The school has not listed its clubs yet.</Missing>}
        </>
      ) : (
        pictures.map((x) => (
          <View key={x.title} style={s.sheetItem}>
            <Photo source={x.photo} label={x.title} icon={more === 'gallery' ? 'building' : 'bulb'} tall />
            <Text style={s.caption}>{x.title}</Text>
            {x.note ? <Text style={s.meta}>{x.note}</Text> : null}
          </View>
        ))
      )}
    </Sheet>
  );
}

/** The profile under its heading, as the learner's page and the school's own preview show it. */
export function ProfileBody({ page, live, phone }: Props & { phone?: boolean }) {
  const [more, setMore] = useState<More>();
  return (
    <>
      <Hero page={page} phone={phone} />
      <Numbers page={page} phone={phone} onMore={setMore} />
      {phone ? (
        <>
          <Results page={page} />
          <Life page={page} onMore={setMore} />
          <Fees fees={page.fees} />
        </>
      ) : (
        <View style={s.columns}>
          <View style={s.wide}>
            <Results page={page} fill />
          </View>
          <View style={s.middle}>
            <Life page={page} onMore={setMore} />
          </View>
          <View style={s.side}>
            <Fees fees={page.fees} fill />
          </View>
        </View>
      )}
      <MoreSheet page={page} more={more} onFile={live?.onFile} onClose={() => setMore(undefined)} />
    </>
  );
}

export function ProfileDesk({ page, live }: Props) {
  return (
    <Frame>
      <Head page={page} live={live} />
      <ProfileBody page={page} live={live} />
    </Frame>
  );
}

export function ProfilePhone({ page, live }: Props) {
  return (
    <Frame phone>
      <Head page={page} live={live} phone />
      <ProfileBody page={page} live={live} phone />
    </Frame>
  );
}

const s = StyleSheet.create({
  title: { ...TypeScale.pageTitle, color: L.navy },
  titlePhone: { ...TypeScale.displayTitlePhone },
  name: { ...TypeScale.sectionTitle, color: L.navy },
  body: { ...TypeScale.body, color: L.body },
  small: { ...TypeScale.bodySecondary, color: L.navy },
  meta: { ...TypeScale.meta, color: L.body },
  metaInk: { ...TypeScale.meta, color: L.navy },
  bold: { fontWeight: '700' },
  link: { ...TypeScale.label, fontWeight: '700', color: Maple.blueText },
  hover: { backgroundColor: Maple.blueSelected },
  shrink: { flexShrink: 1, minWidth: 0 },
  grow: { flex: 1, minWidth: 0 },
  tight: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  panel: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  headPhone: { gap: Space.md },
  actions: { flexDirection: 'row', gap: Space.sm },
  actionsPhone: { flexDirection: 'column' },
  problem: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, marginTop: Space.sm },
  hero: { flexDirection: 'row', padding: Space.xs, gap: Space.md },
  heroPhone: { padding: Space.xs },
  cover: { borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  coverDesk: { flex: 1.9, minHeight: 250 },
  coverPhone: { height: 200 },
  identity: { flexDirection: 'row', gap: Space.md, padding: Space.sm },
  identityDesk: { flex: 1, minWidth: 0 },
  identityText: { flex: 1, minWidth: 0, gap: Space.xs },
  crest: { width: 72, alignItems: 'center' },
  crestImage: { width: 72, height: 72 },
  verified: { ...TypeScale.cardTitle, color: Maple.successText },
  facts: { gap: Space.sm, marginTop: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  fact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  factLabel: { ...TypeScale.bodySecondary, color: L.navy, minWidth: 116 },
  factValue: { ...TypeScale.bodySecondary, color: L.navy, flexGrow: 1, flexShrink: 1, flexBasis: 120, minWidth: 120 },
  factBox: { fontWeight: '700', backgroundColor: Maple.blueSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.lg, paddingHorizontal: Space.lg, paddingVertical: Space.md },
  numbersPhone: { gap: Space.md, padding: Space.md },
  stat: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  figure: { ...TypeScale.kpi, color: L.navy },
  ticks: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm },
  wide: { flex: 1.74, minWidth: 0 },
  middle: { flex: 1.6, minWidth: 0, gap: Space.sm },
  side: { flex: 1, minWidth: 0 },
  card: { padding: Space.md, gap: Space.sm },
  fill: { flexGrow: 1 },
  cardAbout: { ...TypeScale.cardTitle },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  pictures: { flexDirection: 'row', gap: Space.xs },
  picture: { flex: 1, minWidth: 0, gap: Space.xs },
  photo: { height: 88, borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  photoTall: { height: 128 },
  caption: { ...TypeScale.label, color: L.navy },
  pictureTitle: { ...TypeScale.meta, letterSpacing: -0.2, fontWeight: '600', color: L.navy },
  athletics: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  list: { gap: Space.xs },
  feeLine: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  amount: { ...TypeScale.bodySecondary, fontWeight: '700', color: L.navy },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  noteGood: { backgroundColor: Maple.successSoft },
  goodTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.successText },
  sheetItem: { gap: Space.xs },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, borderBottomWidth: 1, borderBottomColor: Maple.border },
});
