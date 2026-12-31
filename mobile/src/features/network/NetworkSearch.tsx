import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SearchField, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Elevation } from '@/constants/theme';
import { api } from '@/lib/api/client';
import { mockData } from '@/lib/mock';
import { foundGroups, MIN_SEARCH, type NetworkFound, sampleFound } from '@/lib/network/search';

/** How long typing has to pause before the server is asked. */
const PAUSE_MS = 250;
const LIST_HEIGHT = 520;

async function search(words: string): Promise<NetworkFound> {
  if (mockData()) return sampleFound(words);
  const { data, error } = await api.GET('/api/v1/network/search/', { params: { query: { q: words } } });
  if (!data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'The search didn’t go through. Try again.');
  return data;
}

/** The School Network's search box with what it finds below it, in groups (Edwin's approved drawing, 31 Dec 2026). */
export function NetworkSearch({ label }: { label: string }) {
  const [text, setText] = useState('');
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<ComponentRef<typeof View>>(null);
  const typed = text.trim();
  useEffect(() => {
    const t = setTimeout(() => setWords(typed), PAUSE_MS);
    return () => clearTimeout(t);
  }, [typed]);
  // A press anywhere else, or Escape, puts the list away.
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return undefined;
    const away = (e: Event) => {
      const el = box.current as unknown as HTMLElement | null;
      if (el && !el.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const enough = words.length >= MIN_SEARCH;
  const query = useQuery({ queryKey: ['network', 'search', words], queryFn: () => search(words), enabled: enough, placeholderData: keepPreviousData, retry: false });
  const groups = query.data ? foundGroups(query.data) : [];
  const said = query.error ? query.error.message : query.isPending ? 'Searching…' : groups.length === 0 ? `Nothing found for “${words}”.` : null;
  const go = (href: string) => {
    setOpen(false);
    setText('');
    router.push(href as Href);
  };
  return (
    <View ref={box} style={s.box}>
      <SearchField
        label={label}
        placeholder={label}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onSubmitEditing={() => {
          setWords(typed);
          setOpen(true);
        }}
      />
      {open && enough && typed.length >= MIN_SEARCH ? (
        <View style={s.list} role="region" accessibilityLabel="Search results">
          <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {said ? (
              <Text style={s.said} accessibilityLiveRegion="polite">
                {said}
              </Text>
            ) : null}
            {query.error
              ? null
              : groups.map((g) => (
                  <View key={g.title}>
                    <Text style={s.group}>{g.title}</Text>
                    {g.rows.map((r) => (
                      <Tap key={r.key} role="link" onPress={() => go(r.href)} style={s.row} hoverStyle={s.hover}>
                        <Text style={s.title}>{r.title}</Text>
                        {r.detail ? <Text style={s.detail}>{r.detail}</Text> : null}
                      </Tap>
                    ))}
                  </View>
                ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { position: 'relative' },
  list: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: 6,
    maxHeight: LIST_HEIGHT,
    paddingHorizontal: Space.md,
    paddingTop: Space.xxs,
    paddingBottom: Space.xs,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    ...Elevation.raised,
  },
  group: { ...TypeScale.meta, color: Maple.secondary, fontWeight: '600', marginTop: 10, marginBottom: 2 },
  row: { paddingVertical: Space.xs, gap: 2, borderBottomWidth: 1, borderBottomColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  title: { ...TypeScale.label, color: Maple.navy, fontWeight: '600' },
  detail: { ...TypeScale.meta, color: Maple.secondary },
  said: { ...TypeScale.label, color: Maple.body, paddingVertical: Space.sm },
});
