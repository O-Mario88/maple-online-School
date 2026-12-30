import { useMemo, useState } from 'react';

import { filterBooks } from '@/lib/library/shelf';
import type { LibraryHub, ShelfBook } from '@/lib/library/hub';
import type { MockData } from '@/mock';

export type Hub = LibraryHub;
export type Book = ShelfBook;
/** The design build's library, with the in-app reader and flashcards (no API serves those yet). */
export type SampleHub = MockData['learner']['libraryHub'];

const DEFAULT_LANGUAGES: readonly string[] = ['English'];

const toggle = (list: readonly string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** The class choice that shows every class's books. */
export const ALL_CLASSES = '';

/**
 * The library's filters, following the curriculum: class → subject → topic, then resource type, language and
 * publisher. A learner starts on their own class; anyone without one (staff, or a learner not yet in a class) on
 * every class.
 */
export function useShelf(hub: Hub, start: { subject?: string; query?: string; publisher?: string; type?: string } = {}) {
  const own = hub.ownLevels.find((lv) => hub.levels.includes(lv));
  const defaultLevel = own ?? ALL_CLASSES;
  const [subject, setSubjectState] = useState<string | undefined>(start.subject);
  const [level, setLevelState] = useState<string>(defaultLevel);
  const [topic, setTopicState] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState(start.query ?? '');
  const [types, setTypes] = useState<readonly string[]>(start.type ? [start.type] : []);
  const [languages, setLanguages] = useState<readonly string[]>(DEFAULT_LANGUAGES);
  const [publishers, setPublishers] = useState<readonly string[]>(start.publisher ? [start.publisher] : []);

  const setSubject = (v: string | undefined) => {
    setSubjectState((s) => (s === v ? undefined : v));
    setTopicState(undefined);
  };
  const setLevel = (v: string) => {
    setLevelState(v);
    setTopicState(undefined);
  };
  const setTopic = (v: string | undefined) => {
    setTopicState((t) => (t === v ? undefined : v));
  };
  /** A select's choice: sets the subject (none for every subject) rather than toggling it. */
  const chooseSubject = (v: string | undefined) => {
    setSubjectState(v);
    setTopicState(undefined);
  };

  /** Topics available for the active class level (and subject if selected). */
  const topics = useMemo(() => {
    const matching = filterBooks(hub.books, { subject, level });
    return [...new Set(matching.map((b) => b.topic).filter((t): t is string => Boolean(t)))];
  }, [hub.books, subject, level]);

  const byId = (id: string) => hub.books.find((b) => b.id === id);
  const pick = (ids: readonly string[]) => ids.map(byId).filter((b): b is Book => b != null);
  const searching =
    subject != null ||
    topic != null ||
    query.trim() !== '' ||
    level !== defaultLevel ||
    types.length > 0 ||
    publishers.length > 0 ||
    languages.join() !== DEFAULT_LANGUAGES.join();
  const results = filterBooks(hub.books, { subject, level, topic, query, types, languages, publishers });

  return {
    subject,
    setSubject,
    chooseSubject,
    chooseTopic: setTopicState,
    defaultLevel,
    level,
    setLevel,
    topic,
    setTopic,
    topics,
    query,
    setQuery,
    types,
    toggleType: (v: string) => setTypes((t) => toggle(t, v)),
    /** A select's choice: one kind of resource, or none for every kind. */
    chooseType: (v: string | undefined) => setTypes(v ? [v] : []),
    allTypes: () => setTypes([]),
    languages,
    toggleLanguage: (v: string) => setLanguages((t) => toggle(t, v)),
    publishers,
    togglePublisher: (v: string) => setPublishers((t) => toggle(t, v)),
    reset: () => {
      setSubjectState(undefined);
      setLevelState(defaultLevel);
      setTopicState(undefined);
      setQuery('');
      setTypes([]);
      setLanguages(DEFAULT_LANGUAGES);
      setPublishers([]);
    },
    searching,
    results,
    byId,
    pick,
  };
}

export type ShelfState = ReturnType<typeof useShelf>;
