/**
 * Step 2, Teaching Profile (Dec 2026 reference 29): the profile photo and short bio, the subjects taught
 * (chosen from Maple's subjects, or typed when Maple doesn't list one), curricula, levels, how they'll
 * teach, languages, and their experience.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { BIO_LIMIT, CURRICULA, EXPERIENCE, LANGUAGES, LEVELS, matchingSubjects, MODES, OCCUPATIONS, toggle } from './application';
import { useSubjectNames } from './application-api';
import { CheckChip, Cols, Panel, Select, TextBox } from './FormParts';
import type { StepProps } from './step-props';

const PHOTO = 104;
const BADGE = 32;
const MAX_SUBJECTS = 12;
const SUGGESTIONS = 6;

function Photo({ application, uploads }: Pick<StepProps, 'application' | 'uploads'>) {
  const busy = uploads.busy === 'photo';
  return (
    <View style={s.photoRow}>
      <View style={s.photo}>
        {application.photo ? <Image source={application.photo} accessibilityLabel="Your profile photo" style={s.photoImage} contentFit="cover" /> : <Icon name="person" size={IconSize.feature * 2} color={Maple.secondary} />}
        <View style={s.cameraBadge}>
          <Icon name="camera" size={IconSize.inline} color={Maple.white} />
        </View>
      </View>
      <View style={s.grow}>
        {uploads.pickPhoto ? (
          <Tap label={application.photo ? 'Change Profile Photo' : 'Upload Profile Photo'} onPress={uploads.pickPhoto} disabled={busy} style={s.photoLink}>
            <Text style={s.photoLinkText}>{busy ? 'Uploading…' : application.photo ? 'Change Profile Photo' : 'Upload Profile Photo'}</Text>
            <Text style={s.star}> *</Text>
          </Tap>
        ) : (
          <Text style={s.photoLinkText}>Profile Photo</Text>
        )}
        <Text style={s.note}>{uploads.pickPhoto ? 'JPG or PNG, up to 5 MB. A clear, professional photo helps build trust.' : 'Add your photo from Maple on the web.'}</Text>
      </View>
    </View>
  );
}

function Subjects({ answers: a, change }: Pick<StepProps, 'answers' | 'change'>) {
  const all = useSubjectNames(true);
  const [query, setQuery] = useState('');
  const typed = query.trim();
  const found = typed ? matchingSubjects(all, typed, a.subjects).slice(0, SUGGESTIONS) : [];
  const full = a.subjects.length >= MAX_SUBJECTS;
  const add = (name: string) => {
    if (!full && !a.subjects.includes(name)) change({ subjects: [...a.subjects, name] });
    setQuery('');
  };
  const unlisted = typed !== '' && !all.some((n) => n.toLowerCase() === typed.toLowerCase()) && !a.subjects.includes(typed);
  return (
    <Panel icon="layers" title="Subjects You Teach" required sub="Select all subjects you can confidently teach.">
      {a.subjects.length > 0 ? (
        <View style={s.chips}>
          {a.subjects.map((name) => (
            <Tap key={name} label={`Remove ${name}`} onPress={() => change({ subjects: a.subjects.filter((n) => n !== name) })} style={s.tag} hoverStyle={s.tagHover}>
              <Text style={s.tagText}>{name}</Text>
              <Icon name="close" size={IconSize.inline} color={Maple.blueText} />
            </Tap>
          ))}
        </View>
      ) : null}
      {full ? (
        <Text style={s.note}>You&apos;ve chosen 12 subjects, the most an application holds.</Text>
      ) : (
        <TextBox label="Search and select subjects" quiet icon="search" value={query} onChange={setQuery} placeholder="Search and select subjects..." maxLength={120} onSubmitEditing={() => unlisted && add(typed)} />
      )}
      {found.length > 0 || unlisted ? (
        <View style={s.menu}>
          {found.map((name) => (
            <Tap key={name} label={`Add ${name}`} onPress={() => add(name)} style={s.option} hoverStyle={s.optionHover}>
              <Text style={s.optionText}>{name}</Text>
            </Tap>
          ))}
          {unlisted ? (
            <Tap label={`Add ${typed}`} onPress={() => add(typed)} style={s.option} hoverStyle={s.optionHover}>
              <Icon name="plus" size={IconSize.inline} color={Maple.blue} />
              <Text style={s.optionText}>Add “{typed}”</Text>
            </Tap>
          ) : null}
        </View>
      ) : null}
    </Panel>
  );
}

export function StepProfile({ answers: a, change, application, uploads }: StepProps) {
  return (
    <View style={s.stack}>
      <Panel icon="user" title="Profile Photo & Intro">
        <Cols min={300}>
          <Photo application={application} uploads={uploads} />
          <View style={s.bio}>
            <TextBox
              label="Short Bio (for your teacher profile)"
              required
              multiline
              value={a.bio}
              onChange={(bio) => change({ bio })}
              maxLength={BIO_LIMIT}
              placeholder="Introduce yourself to learners (e.g., your teaching style, experience, and what makes your classes engaging)."
            />
            <Text style={s.count}>
              {a.bio.length} / {BIO_LIMIT}
            </Text>
          </View>
        </Cols>
      </Panel>
      <Cols min={320}>
        <Subjects answers={a} change={change} />
        <Panel icon="cap" title="Curriculums / Exam Boards" required sub="Select the curricula you are experienced in.">
          <View style={s.chips}>
            {CURRICULA.map((c) => (
              <CheckChip key={c.key} label={c.label} checked={a.curricula.includes(c.key)} onPress={() => change({ curricula: toggle(a.curricula, c.key) })} />
            ))}
          </View>
        </Panel>
      </Cols>
      <Cols min={320}>
        <Panel icon="chart" title="Teaching Level(s)" required sub="Choose the learner levels you teach.">
          <View style={s.chips}>
            {LEVELS.map((l) => (
              <CheckChip key={l.key} label={l.label} checked={a.levels.includes(l.key)} onPress={() => change({ levels: toggle(a.levels, l.key) })} />
            ))}
          </View>
        </Panel>
        <Panel icon="live" title="Teaching Mode" required sub="How would you like to teach on Maple?">
          <View style={s.chips}>
            {MODES.map((m) => {
              const on = a.modes.includes(m.key);
              return (
                <Tap key={m.key} role="checkbox" checked={on} label={`${m.label}: ${m.sub}`} onPress={() => change({ modes: toggle(a.modes, m.key) })} style={[s.mode, on && s.modeOn]} hoverStyle={s.modeHover}>
                  <View style={s.modeTop}>
                    <Icon name={m.icon} size={IconSize.standard} color={Maple.blue} />
                    {on ? <Icon name="verified" size={IconSize.standard} color={Maple.blue} /> : null}
                  </View>
                  <Text style={s.modeTitle}>{m.label}</Text>
                  <Text style={s.note}>{m.sub}</Text>
                </Tap>
              );
            })}
          </View>
        </Panel>
      </Cols>
      <Cols min={320}>
        <Panel icon="globe" title="Language(s) of Teaching" required sub="Select the language(s) you'll use to teach.">
          <View style={s.chips}>
            {LANGUAGES.map((l) => (
              <CheckChip key={l.key} label={l.label} checked={a.languages.includes(l.key)} onPress={() => change({ languages: toggle(a.languages, l.key) })} />
            ))}
          </View>
          {a.languages.includes('other') ? <TextBox label="Other language" quiet value={a.other_language} onChange={(other_language) => change({ other_language })} placeholder="Specify..." maxLength={120} /> : null}
        </Panel>
        <Panel icon="briefcase" title="Teaching Experience" required>
          <Cols min={180}>
            <Select label="Years of Teaching Experience" value={a.experience} choices={EXPERIENCE} placeholder="Select years..." onChange={(experience) => change({ experience })} />
            <Select label="Current Occupation" value={a.occupation} choices={OCCUPATIONS} placeholder="Select occupation..." onChange={(occupation) => change({ occupation })} />
          </Cols>
        </Panel>
      </Cols>
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  star: { ...TypeScale.label, color: Maple.error },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  photo: { width: PHOTO, height: PHOTO, borderRadius: Radii.pill, backgroundColor: Maple.subtle, alignItems: 'center', justifyContent: 'center' },
  photoImage: { width: PHOTO, height: PHOTO, borderRadius: Radii.pill },
  cameraBadge: { position: 'absolute', right: 0, bottom: 0, width: BADGE, height: BADGE, borderRadius: Radii.pill, backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Maple.white },
  photoLink: { flexDirection: 'row', alignSelf: 'flex-start' },
  photoLinkText: { ...TypeScale.label, fontWeight: '700', color: Maple.blueText },
  note: { ...TypeScale.meta, color: Maple.secondary },
  bio: { gap: Space.xxs },
  count: { ...TypeScale.meta, color: Maple.secondary, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  tag: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: ControlHeight.compact, paddingHorizontal: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  tagHover: { backgroundColor: Maple.blueSelected },
  tagText: { ...TypeScale.label, color: Maple.blueText },
  menu: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, paddingVertical: Space.xxs },
  option: { minHeight: ControlHeight.standard, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm },
  optionHover: { backgroundColor: Maple.subtle },
  optionText: { ...TypeScale.bodySecondary, color: Maple.body },
  mode: { flexGrow: 1, flexBasis: 140, gap: Space.xxs, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge, backgroundColor: Maple.surface },
  modeOn: { borderColor: Maple.blue, borderWidth: 1.5, backgroundColor: Maple.blueSoft },
  modeHover: { borderColor: Maple.blueLine },
  modeTop: { flexDirection: 'row', justifyContent: 'space-between' },
  modeTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
});
