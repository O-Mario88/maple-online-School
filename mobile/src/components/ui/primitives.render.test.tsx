import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from './primitives';
import { SheetButton } from './Sheet';

describe('Button (rendered)', () => {
  it('shows its label as a button and calls its action when pressed', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does nothing when disabled', async () => {
    const onPress = jest.fn();
    await render(<Button label="Save" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('Button with an action that takes time (submit once)', () => {
  function slowAction() {
    let finish!: () => void;
    const onPress = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    return { onPress, finish: () => finish() };
  }

  it('ignores a second press while the first is still running, then accepts presses again', async () => {
    const { onPress, finish } = slowAction();
    await render(<Button label="Record payment" busyLabel="Recording…" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Record payment' });
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Recording…')).toBeTruthy();
    expect(button.props.accessibilityState).toEqual({ disabled: true, busy: true });

    await act(async () => finish());
    expect(screen.getByText('Record payment')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Record payment' }));
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('shows the busy wording while its form says it is saving', async () => {
    await render(<Button label="Publish assignment" busyLabel="Saving…" busy onPress={jest.fn()} />);
    expect(screen.getByText('Saving…')).toBeTruthy();
  });
});

describe('SheetButton with an action that takes time', () => {
  it('sends once when pressed twice', async () => {
    let finish!: () => void;
    const onPress = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await render(<SheetButton primary label="Create invoices" busyLabel="Creating…" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Create invoices' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Creating…' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(screen.getByRole('button', { name: 'Create invoices' })).toBeTruthy();
  });
});
