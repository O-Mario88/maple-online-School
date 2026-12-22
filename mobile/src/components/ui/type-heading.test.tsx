/** A figure drawn at page-title size is not the page's heading (audit D-41: one h1 a page). */
import { render, screen } from '@testing-library/react-native';

import { Type } from './Type';

describe('Type headings', () => {
  it('makes a page title a heading', async () => {
    await render(<Type role="pageTitle">Grade submissions</Type>);
    expect(screen.getByRole('header', { name: 'Grade submissions' })).toBeTruthy();
  });

  it('draws a figure at page-title size without making it a heading', async () => {
    await render(
      <Type role="pageTitle" heading={false}>
        42
      </Type>,
    );
    expect(screen.queryByRole('header')).toBeNull();
    expect(screen.getByText('42')).toBeTruthy();
  });
});
