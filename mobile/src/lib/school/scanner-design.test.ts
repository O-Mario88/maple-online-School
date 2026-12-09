import { badgesHtml, emptyQueue, enqueue, lessonLine, modeKey, outcomeLog, queuedLog, recentLog, settle } from './scanner-design';

const API = 'http://api.test';

describe('the QR Scanner on the API', () => {
  it('names each mode as the API does', () => {
    expect([modeKey('Gate Entry'), modeKey('Gate Exit'), modeKey('Lesson Check')]).toEqual(['entry', 'exit', 'lesson']);
  });

  it('shows a scan with the person, their face, the result and the time', () => {
    const log = outcomeLog(
      {
        result: 'late',
        message: 'Late by 12 min • Parent alerted',
        duplicate: false,
        mode: 'entry',
        scanned_at: '2026-12-08T04:42:00Z',
        person: { id: 7, name: 'Grace Akol', detail: 'Primary 4A • Student', role: 'student', photo: '/media/7.png' },
      },
      'k1',
      API,
    );
    expect(log).toMatchObject({ key: 'k1', mode: 'Gate Entry', result: 'late', message: 'Late by 12 min • Parent alerted', time: '7:42 AM', synced: true, duplicate: false });
    expect(log.person).toMatchObject({ name: 'Grace Akol', detail: 'Primary 4A • Student', kind: 'Student', avatar: { uri: 'http://api.test/media/7.png' } });
  });

  it('shows a scan counted already in amber, as the design does, unless it was refused', () => {
    const base = { message: 'Already scanned', mode: 'exit' as const, scanned_at: '2026-12-08T13:00:00Z', person: null };
    expect(outcomeLog({ ...base, result: 'ok', duplicate: true }, 'a', API).result).toBe('late');
    expect(outcomeLog({ ...base, result: 'denied', duplicate: true }, 'b', API).result).toBe('denied');
  });

  it('names a badge that is no one on the roll as such', () => {
    const log = outcomeLog({ result: 'denied', message: 'Not a Maple badge', duplicate: false, mode: 'entry', scanned_at: '2026-12-08T04:00:00Z', person: null }, 'x', API);
    expect(log.person).toMatchObject({ name: 'Unknown badge', detail: 'Not on this school’s roll', avatar: null });
  });

  it('lists today’s earlier scans from the API', () => {
    const [row] = recentLog([{ id: 3, name: 'Daniel Okello', mode: 'lesson', result: 'ok', scanned_at: '2026-12-08T05:41:00Z' }]);
    expect(row).toMatchObject({ key: 'scan-3', mode: 'Lesson Check', result: 'ok', time: '8:41 AM', synced: true });
    expect(row.person.name).toBe('Daniel Okello');
  });

  it('keeps scans made offline until they are sent, each once', () => {
    let q = emptyQueue;
    q = enqueue(q, { client_key: 'k1', code: 'MPL1.1.2.1.x', mode: 'entry', scanned_at: '2026-12-08T04:00:00Z' });
    q = enqueue(q, { client_key: 'k1', code: 'MPL1.1.2.1.x', mode: 'entry', scanned_at: '2026-12-08T04:00:00Z' });
    q = enqueue(q, { client_key: 'k2', person: 9, reason: 'Forgot badge', name: 'Ann Akello', mode: 'exit', scanned_at: '2026-12-08T13:00:00Z' });
    expect(q.map((s) => s.client_key)).toEqual(['k1', 'k2']);
    expect(queuedLog(q).map((x) => [x.person.name, x.result, x.synced, x.message])).toEqual([
      ['Ann Akello', 'pending', false, 'Saved offline • Checked when it syncs'],
      ['Badge scanned offline', 'pending', false, 'Saved offline • Checked when it syncs'],
    ]);
    expect(settle(q, ['k1']).map((s) => s.client_key)).toEqual(['k2']);
  });

  it('writes the lesson a Lesson Check is for as the design does', () => {
    expect(lessonLine({ class: 'Primary 5A', subject: 'English', teacher: 'Mrs. A. Nakato', room: 'Room 4', due: '2026-12-08T05:40:00Z' })).toBe(
      'Primary 5A English • Mrs. A. Nakato • Room 4 • due 8:40 AM',
    );
    expect(lessonLine({ class: 'Senior 1', subject: '', teacher: '', room: '', due: '2026-12-08T06:00:00Z' })).toBe('Senior 1 • due 9:00 AM');
    expect(lessonLine(null)).toBe('No lesson on the timetable now');
  });

  it('prints each badge with its QR code, name and class, and nothing else about them', () => {
    const html = badgesHtml([{ id: 1, name: 'Ann <Akello>', role: 'student', detail: 'Primary 4A • Student', code: 'MPL1.1.1.1.abc' }], 'Kampala Hill School');
    expect(html).toContain('<svg');
    expect(html).toContain('Ann &lt;Akello&gt;');
    expect(html).toContain('Primary 4A • Student');
    expect(html).toContain('Kampala Hill School');
    expect(html).not.toContain('MPL1.1.1.1.abc');
  });
});
