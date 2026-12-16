/**
 * School admin › School Profile in real builds: the design's own School Profile Management (SchoolProfileDesk on a
 * desk, SchoolProfilePhone on a phone, each in the school-admin frame) on the school's School Network profile from
 * the Go API. Save Changes keeps a draft, Publish Updates puts it on the listing, View Public Profile opens the
 * listing, Set on Map pins the school, and results and gallery photos go to Maple to check. While the page loads, or
 * when it doesn't, the frame stays and says so.
 */
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Input } from '@/features/shared/DesignForm';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { useProfileActions, useSchoolProfile } from '@/features/school/profile/profile-api';
import { formFromDesign, type MapPin, profileFromApi } from '@/features/school/profile/profile-data';
import { type ProfileLive, SchoolProfileDesk, SchoolProfilePhone } from '@/features/school/profile/ProfileViews';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

const TITLE = 'School Profile Management';
const SEARCH = 'Search for learners, classes, resources, or school network...';
const PICTURES = '.png,.jpg,.jpeg,.webp';
const NO_PICKER = 'Choosing a picture works in the web app for now.';

type Dialog = 'map' | 'results' | null;

function SchoolProfile({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const page = useSchoolProfile(school.id);
  const act = useProfileActions(school.id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pin, setPin] = useState<MapPin | null | undefined>(undefined);
  const design = useMemo(() => (page.data ? profileFromApi(page.data, API_URL) : null), [page.data]);
  const person = me.data ? adminMe(me.data, school.id, unread.data ?? 0) : { name: '', role: '', initial: '', notifications: 0 };

  const data = page.data;
  const map = pin === undefined ? (data?.form.map ?? null) : pin;
  const live = useMemo<ProfileLive | null>(() => {
    if (!data) return null;
    const curricula = data.form.curricula;
    return {
      save: (s) => act.save(formFromDesign(s, curricula, map)),
      publish: (s) => act.publish(formFromDesign(s, curricula, map)),
      viewPublic: () => {
        if (!data.slug) {
          toast('Your school isn’t on the School Network yet.');
          return;
        }
        router.push(`/learn/schools?profile=${data.slug}` as Href);
      },
      setOnMap: () => setDialog('map'),
      curricula: () => toast('Curricula are verified by Maple. Ask support to add one.'),
      submitResults: () => setDialog('results'),
      addPhotos: () => {
        if (!pickUpload) {
          toast(NO_PICKER);
          return;
        }
        void pickUpload(PICTURES).then(async (picture) => {
          if (!picture) return;
          toast((await act.sendPhoto(picture)).detail);
        });
      },
    };
  }, [data, act, map]);

  if (design && live) {
    const a = { me: person, schoolProfile: design };
    return (
      <>
        {wide ? <SchoolProfileDesk a={a} live={live} /> : <SchoolProfilePhone a={a} live={live} />}
        <MapSheet visible={dialog === 'map'} pin={map} onClose={() => setDialog(null)} onSet={setPin} />
        <ResultsSheet visible={dialog === 'results'} onClose={() => setDialog(null)} send={act.sendResults} />
      </>
    );
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your school profile." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading your school profile" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active="School Profile">
      <PageHead title={TITLE} subtitle="Create and manage your school’s public profile on the Maple School Network." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Your public profile on the Maple School Network." phone />
      {body}
    </AdminPhone>
  );
}

const coordinate = (typed: string, limit: number): number | null => {
  const n = Number(typed.trim());
  return typed.trim() !== '' && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};

/** Set on Map: the school's pin, typed or taken from this device; it is kept with the next save or publish. */
function MapSheet({ visible, pin, onClose, onSet }: { visible: boolean; pin: MapPin | null; onClose: () => void; onSet: (p: MapPin | null) => void }) {
  const [lat, setLat] = useState(pin ? String(pin.lat) : '');
  const [lng, setLng] = useState(pin ? String(pin.lng) : '');
  const [problem, setProblem] = useState<string | null>(null);
  const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
  const here = () =>
    geo?.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(5));
        setLng(p.coords.longitude.toFixed(5));
      },
      () => setProblem('This device didn’t share its location. Type the coordinates instead.'),
    );
  const set = () => {
    const la = coordinate(lat, 90);
    const ln = coordinate(lng, 180);
    if (la === null || ln === null) {
      setProblem('Enter a latitude from -90 to 90 and a longitude from -180 to 180.');
      return;
    }
    onSet({ lat: la, lng: ln });
    setProblem(null);
    onClose();
    toast('Pin set. Save Changes or Publish Updates to keep it.');
  };
  return (
    <Sheet visible={visible} title="Set on Map" onClose={onClose}>
      <View style={styles.sheet}>
        <Input label="Latitude" value={lat} onChangeText={setLat} placeholder="e.g. 0.05120" keyboardType="numbers-and-punctuation" />
        <Input label="Longitude" value={lng} onChangeText={setLng} placeholder="e.g. 32.46370" keyboardType="numbers-and-punctuation" />
        {problem ? <ErrorText message={problem} /> : null}
        {geo ? <Button label="Use this device’s location" icon="pin" variant="secondary" onPress={here} /> : null}
        <Button label="Set Pin" icon="check" onPress={set} />
      </View>
    </Sheet>
  );
}

/** Submit new results for verification: the exam, year, pass rate and source, with a picture of the official results. */
function ResultsSheet({ visible, onClose, send }: { visible: boolean; onClose: () => void; send: ReturnType<typeof useProfileActions>['sendResults'] }) {
  const [exam, setExam] = useState('');
  const [year, setYear] = useState('');
  const [rate, setRate] = useState('');
  const [source, setSource] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const y = Number(year);
    const r = Number(rate);
    if (!exam.trim() || !source.trim() || !/^\d{4}$/.test(year.trim()) || rate.trim() === '' || !Number.isInteger(r) || r < 0 || r > 100) {
      setProblem('Give the exam, a four-digit year, a whole pass rate from 0 to 100 and where the results come from.');
      return;
    }
    if (!pickUpload) {
      setProblem(NO_PICKER);
      return;
    }
    const picture = await pickUpload(PICTURES);
    if (!picture) return;
    setBusy(true);
    const out = await send({ exam: exam.trim(), year: y, passRate: r, source: source.trim(), picture });
    setBusy(false);
    if (!out.ok) {
      setProblem(out.detail);
      return;
    }
    setExam('');
    setYear('');
    setRate('');
    setSource('');
    setProblem(null);
    onClose();
    toast(out.detail);
  };
  return (
    <Sheet visible={visible} title="Submit New Results" onClose={onClose}>
      <View style={styles.sheet}>
        <Input label="Exam" value={exam} onChangeText={setExam} placeholder="e.g. UCE" />
        <Input label="Year" value={year} onChangeText={setYear} placeholder="e.g. 2026" keyboardType="number-pad" />
        <Input label="Pass rate (%)" value={rate} onChangeText={setRate} placeholder="e.g. 94" keyboardType="number-pad" />
        <Input label="Source" value={source} onChangeText={setSource} placeholder="e.g. UNEB UCE 2026 results" />
        {problem ? <ErrorText message={problem} /> : null}
        <Button label="Choose Results Picture and Send" icon="upload" busy={busy} onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

/** Real builds: School Profile for the school the person leads or registers at. */
export function LiveSchoolProfile() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="building" title="For school leaders and registrars" body="Your school's leaders and registrar keep its School Network profile." />
      </Screen>
    );
  }
  return school ? <SchoolProfile key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
  sheet: { gap: 12 },
});
