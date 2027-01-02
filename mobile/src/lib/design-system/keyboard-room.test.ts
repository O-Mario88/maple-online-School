/// <reference types="node" />
/**
 * On a phone the keyboard takes the lower half of the screen. A page that doesn't make room hides the box a person is
 * typing in: on the iPhone a learner wrote why they chose their plan without seeing a word of it (25 Dec 2026). Every
 * scroll down a page makes room for the keyboard itself, except the ones listed here with the reason.
 */
import fs from 'fs';
import path from 'path';

import { sourceFiles, SRC } from '../../../test/shipped-files';

const MENU = 'a menu: nothing to type in it';
const LIFTED = 'its message box sits under the list, and AboveKeyboard lifts both';
const EXEMPT: Readonly<Record<string, string>> = {
  'components/shell/ContextSwitcher.tsx': MENU,
  'components/shell/LearnerChrome.tsx': MENU,
  'components/shell/Sidebar.tsx': MENU,
  'features/command/navigation/CommandSidebar.tsx': MENU,
  'features/command/users-growth/PickMenu.tsx': MENU,
  'features/school/navigation/SchoolSidebar.tsx': MENU,
  'components/shell/PageScroll.tsx': 'the iPhone page passes it down',
  'features/auth/AuthPage.tsx': 'the page around it lifts it already',
  'features/public/shorts/ShortsViewer.tsx': 'full-screen videos: comments open in a sheet',
  'features/learner/lessons/ShortsFeed.tsx': 'one full Short at a time: its search is typed in a box of its own on a phone',
  'features/messages/ConversationPane.tsx': LIFTED,
  'features/parent/messages/MessagesParts.tsx': 'its conversation is lifted by MessagesViews, which holds it',
  'features/learner/careers/CounselingCall.tsx': 'its chat is typed in the video call itself; only the design build draws one here',
};

const SCROLL = /<(?:ScrollView|FlatList|SectionList)\b((?:[^<>]|=>|<(?=\w+>))*?)>/g;

function scrollsWithoutRoom(): string[] {
  return sourceFiles().flatMap((file) => {
    const name = path.relative(SRC, file);
    if (name in EXEMPT) return [];
    const text = fs.readFileSync(file, 'utf8');
    return [...text.matchAll(SCROLL)]
      .filter(([, props]) => !/\bhorizontal\b/.test(props) && !/automaticallyAdjustKeyboardInsets/.test(props))
      .map((m) => `${name}:${text.slice(0, m.index).split('\n').length}`);
  });
}

describe('room for the keyboard', () => {
  it('is made by every scroll down a page', () => {
    expect(scrollsWithoutRoom()).toEqual([]);
  });

  // Without this the first press after typing only puts the keyboard away: a teacher pressed Submit twice (iPhone, 1 Jan 2027).
  it('lets a button be pressed while the keyboard is up', () => {
    const deaf = sourceFiles().flatMap((file) => {
      const name = path.relative(SRC, file);
      const text = fs.readFileSync(file, 'utf8');
      return EXEMPT[name] === MENU
        ? []
        : [...text.matchAll(SCROLL)]
            .filter(([, props]) => !/\bhorizontal\b/.test(props) && !/keyboardShouldPersistTaps="(?:handled|always)"/.test(props))
            .map((m) => `${name}:${text.slice(0, m.index).split('\n').length}`);
    });
    expect(deaf).toEqual([]);
  });

  it('is made by AboveKeyboard where a message box sits under the list', () => {
    const lifted = Object.keys(EXEMPT).filter((name) => EXEMPT[name] === LIFTED);
    expect(lifted.filter((name) => !fs.readFileSync(path.join(SRC, name), 'utf8').includes('<AboveKeyboard'))).toEqual([]);
  });

  // The squad's chat is part of its page: each message sent pushed the box under the keyboard (iPhone, 1 Jan 2027).
  it.each([
    ['features/learner/squad/SquadRoom.tsx', '<TypingScroll'],
    ['features/learner/activity/ActivityPage.tsx', '<PageScroll'],
  ])('follows the message box as the chat above it grows in %s', (name, scroll) => {
    expect(fs.readFileSync(path.join(SRC, name), 'utf8')).toContain(scroll);
  });
});
