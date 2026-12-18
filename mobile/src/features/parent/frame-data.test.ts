import { childLearner, childSync, parentChildKind, parentFrame } from './frame-data';

describe('parentFrame', () => {
  it('maps the API frame onto the top bar: the parent, and a pill for each child with its photo', () => {
    const f = parentFrame(
      {
        me: { name: 'Grace Namukasa', email: '', phone: '', mode: '', avatar: '/api/v1/site/assets/parent/pp-mary.png', notifications: 3, unread_messages: 2 },
        children: [{ id: 'daniel', student_user_id: 41, name: 'Daniel', level: 'O-Level', school: 'Maple Online School', avatar: '/api/v1/site/assets/parent/pp-daniel.png', active_term: 'Term 2, 2026' }],
      },
      'http://api',
    );
    expect(f.me).toEqual({ name: 'Grace Namukasa', mode: 'Parent Mode', avatar: { uri: 'http://api/api/v1/site/assets/parent/pp-mary.png' }, notifications: 3 });
    expect(f.list).toEqual([{ id: 'daniel', name: 'Daniel', level: 'O-Level', school: 'Maple Online School', avatar: { uri: 'http://api/api/v1/site/assets/parent/pp-daniel.png' } }]);
  });

  it("names the chosen child's learner account, or the first child's when the choice isn't one of theirs", () => {
    const f = { learners: [{ key: 'daniel', learner: 41 }, { key: 'grace', learner: 42 }] };
    expect(childLearner(f, 'grace')).toBe(42);
    expect(childLearner(f, 'someone-else')).toBe(41);
    expect(childLearner({ learners: [] }, 'daniel')).toBeUndefined();
    expect(childLearner(undefined, 'daniel')).toBeUndefined();
  });

  it("keeps each child's learner account for the pages that read the child's records", () => {
    const f = parentFrame(
      {
        me: { name: 'M', email: '', phone: '', mode: '', avatar: '', notifications: 0, unread_messages: 0 },
        children: [
          { id: 'daniel', student_user_id: 41, name: 'Daniel', level: 'S3', school: '', avatar: '', active_term: '' },
          { id: 'new', student_user_id: null, name: 'New', level: '', school: '', avatar: '', active_term: '' },
        ],
      },
      'http://api',
    );
    expect(f.learners).toEqual([{ key: 'daniel', learner: 41 }]);
  });
});

describe('keeping the chosen child across devices', () => {
  test('nothing happens until the saved menu is known, or when the parent has no children', () => {
    expect(childSync(null, 'daniel', undefined)).toEqual({ lastSeen: null });
  });

  test('opens on the child last saved, once', () => {
    expect(childSync(null, 'daniel', 'student-7')).toEqual({ lastSeen: 'student-7', restore: 'student-7' });
    expect(childSync(null, 'student-7', 'student-7')).toEqual({ lastSeen: 'student-7' });
    expect(childSync('student-7', 'student-7', 'student-7')).toEqual({ lastSeen: 'student-7' });
  });

  test('saves a child the parent picks, and nothing when the pick is what was saved', () => {
    expect(childSync('student-7', 'student-9', 'student-7')).toEqual({ lastSeen: 'student-9', save: 'student-9' });
    expect(childSync('student-9', 'student-9', 'student-9')).toEqual({ lastSeen: 'student-9' });
    expect(childSync('student-9', 'student-7', 'student-7')).toEqual({ lastSeen: 'student-7' });
  });
});

describe('which parent the menu is for', () => {
  test('is the one the API names for the chosen child: school (pays the school) or independent (pays Maple)', () => {
    expect(parentChildKind({ child: 'student-1', child_name: 'Brian', schools: [{ id: 1, name: 'Kampala Hill School' }], kind: 'school' })).toBe('school');
    expect(parentChildKind({ child: 'student-2', child_name: 'Amina', schools: [], kind: 'independent' })).toBe('independent');
  });

  test('is unknown until the API has named the chosen child, and for a parent with no children', () => {
    expect(parentChildKind(undefined)).toBeUndefined();
  });
});
