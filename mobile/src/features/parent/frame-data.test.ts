import { parentFrame } from './frame-data';

describe('parentFrame', () => {
  it('maps the API frame onto the top bar: the parent, and a pill for each child with its photo', () => {
    const f = parentFrame(
      {
        me: { name: 'Grace Namukasa', email: '', phone: '', mode: '', avatar: '/api/v1/site/assets/parent/pp-mary.png', notifications: 3, unread_messages: 2 },
        children: [{ id: 'daniel', name: 'Daniel', level: 'O-Level', school: 'Maple Online School', avatar: '/api/v1/site/assets/parent/pp-daniel.png', active_term: 'Term 2, 2026' }],
      },
      'http://api',
    );
    expect(f.me).toEqual({ name: 'Grace Namukasa', mode: 'Parent Mode', avatar: { uri: 'http://api/api/v1/site/assets/parent/pp-mary.png' }, notifications: 3 });
    expect(f.list).toEqual([{ id: 'daniel', name: 'Daniel', level: 'O-Level', school: 'Maple Online School', avatar: { uri: 'http://api/api/v1/site/assets/parent/pp-daniel.png' } }]);
  });
});
