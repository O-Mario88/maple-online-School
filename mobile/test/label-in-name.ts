/**
 * Label in Name (WCAG 2.5.3), as axe checks it on the built page: a control that shows words and also
 * sets a label of its own must say those words, in order, in that label, so a person using voice
 * control can say what they see. The app's way is to set no label at all and let the control be read
 * by its words (df662cbd); this lists the controls that break the rule on what is rendered now.
 */
import { screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';

type Control = ReturnType<typeof screen.getAllByRole>[number];

const ROLES = ['button', 'link', 'tab'] as const;

/** The string a Text draws, nested Text included. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object' && 'props' in node) return textOf((node.props as { children?: ReactNode }).children);
  return '';
}

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** The words a control shows to a screen reader, outermost Text only so nested Text isn't counted twice. */
function shownWords(control: Control): string {
  const texts = within(control).queryAllByText(/\S/);
  const outer = texts.filter((t) => !texts.some((o) => o !== t && within(o).queryAllByText(/\S/).includes(t)));
  return tidy(outer.map((t) => textOf(t.props.children)).join(' '));
}

/** Each rendered control whose own label leaves out the words it shows, as "label ≠ words". */
export function labelsMissingTheirWords(): string[] {
  return ROLES.flatMap((role) =>
    screen.queryAllByRole(role).flatMap((control) => {
      const label = control.props.accessibilityLabel ?? control.props['aria-label'];
      if (typeof label !== 'string') return [];
      const words = shownWords(control);
      // Like axe, a control that shows only symbols (a "+" or "−" stepper) is named by its label alone.
      if (!/[\p{L}\p{N}]/u.test(words)) return [];
      return tidy(label).includes(words) ? [] : [`${label} ≠ ${words}`];
    }),
  );
}
