/**
 * A page's layout follows the school Accounting page, the design standard (Edwin, 23 Dec 2026): beside a sidebar the
 * title starts 26 in and 22 down, and a form's narrow column starts at that same left edge instead of sitting in the
 * middle of the page.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { PAGE_MAX_WIDTH } from '@/lib/layout';

import { PageColumns, Screen, ShellContext } from './screen';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
  usePathname: () => '/inbox',
}));

type Node = { props: { style?: unknown; contentContainerStyle?: unknown }; parent: Node | null };

/** The styles of everything around an element, nearest first; a scroll's content box counts as one. */
function stylesAround(start: Node): Record<string, unknown>[] {
  const styles: Record<string, unknown>[] = [];
  for (let node = start.parent; node; node = node.parent) {
    for (const given of [node.props.style, node.props.contentContainerStyle]) {
      const style = StyleSheet.flatten(given as never) as Record<string, unknown> | undefined;
      if (style) styles.push(style);
    }
  }
  return styles;
}

function around(text: string): Record<string, unknown>[] {
  return stylesAround(screen.getByText(text) as unknown as Node);
}

function draw(ui: React.ReactElement, shell: { inShell: boolean; wide: boolean; contentWidth?: number }) {
  return render(<ShellContext.Provider value={shell}>{ui}</ShellContext.Provider>);
}

const DESK = { inShell: true, wide: true, contentWidth: 1300 };

describe('a page beside a sidebar', () => {
  it('starts 26 in and 22 down, as the Accounting page does', async () => {
    await draw(
      <Screen title="Fees" width="wide">
        <Text>Term 3 tuition</Text>
      </Screen>,
      DESK,
    );
    const box = around('Term 3 tuition').find((s) => s.maxWidth === PAGE_MAX_WIDTH);
    expect(box).toMatchObject({ paddingHorizontal: 26, paddingTop: 22 });
  });

  it("keeps a form's column narrow but starts it at the page's left edge, not in the middle", async () => {
    await draw(
      <Screen title="Notifications">
        <Text>Mathematics live class</Text>
      </Screen>,
      DESK,
    );
    const styles = around('Mathematics live class');
    expect(styles.find((s) => s.maxWidth === 720)).toMatchObject({ alignSelf: 'flex-start', width: '100%' });
    // The page itself is the full width, so the title sits where every other page's does.
    expect(styles.find((s) => s.maxWidth === PAGE_MAX_WIDTH)).toMatchObject({ paddingHorizontal: 26 });
    const title = stylesAround(screen.getByRole('header', { name: 'Notifications' }) as unknown as Node);
    expect(title.some((s) => s.maxWidth === 720)).toBe(false);
  });
});

describe('a page with nothing beside it', () => {
  it('keeps its narrow column in the middle on a public page', async () => {
    await draw(
      <Screen title="Pay">
        <Text>Invoice</Text>
      </Screen>,
      { inShell: false, wide: false },
    );
    const styles = around('Invoice');
    expect(styles.find((s) => s.maxWidth === 720)).toMatchObject({ alignSelf: 'center' });
  });

  it('is 18 in on a phone', async () => {
    await draw(
      <Screen title="Fees">
        <Text>Term 3 tuition</Text>
      </Screen>,
      { inShell: true, wide: false, contentWidth: 390 },
    );
    expect(around('Term 3 tuition').some((s) => s.paddingHorizontal === 18)).toBe(true);
  });
});

describe('the two columns of a page', () => {
  const columns = (
    <PageColumns railTop={<Text>Overall</Text>} rail={<Text>Remarks</Text>}>
      <Text>Subjects</Text>
    </PageColumns>
  );
  const order = () => screen.getAllByText(/Overall|Subjects|Remarks/).map((n) => n.props.children);

  it('puts the main content beside a 360 rail on a laptop, as the Accounting page does', async () => {
    await draw(columns, DESK);
    expect(around('Remarks').find((s) => s.width === 360)).toBeTruthy();
    expect(around('Overall').find((s) => s.width === 360)).toBeTruthy();
    expect(around('Subjects').find((s) => s.width === 360)).toBeUndefined();
    expect(around('Subjects').find((s) => s.flexDirection === 'row')).toBeTruthy();
    expect(order()).toEqual(['Subjects', 'Overall', 'Remarks']);
  });

  it('stacks them on a phone in reading order, with no rail', async () => {
    await draw(columns, { inShell: true, wide: false, contentWidth: 390 });
    expect(around('Remarks').find((s) => s.width === 360)).toBeUndefined();
    expect(around('Subjects').find((s) => s.flexDirection === 'row')).toBeUndefined();
    expect(order()).toEqual(['Overall', 'Subjects', 'Remarks']);
  });
});
