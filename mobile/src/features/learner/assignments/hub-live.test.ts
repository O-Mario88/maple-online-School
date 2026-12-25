import { boardProjects, libraryPractice, subjectProjects } from './hub-live';

jest.mock('../records-api', () => ({ learnerAssetSource: (url: string) => (url ? { uri: url } : null) }));

type Board = Parameters<typeof boardProjects>[0];
type Projects = Parameters<typeof subjectProjects>[0];

const project = {
  id: 'water-filter', title: 'Building a water filter', team: 'Team A', milestones_done: 2, milestones_total: 3, thumb: '/filter.jpg', tasks: [],
} as unknown as Board[number];

describe('the project cards', () => {
  it('open the learner’s own project with its team, photo and milestones', () => {
    expect(boardProjects([project])).toEqual([
      expect.objectContaining({ team: 'Team A', done: 2, total: 3, photo: { uri: '/filter.jpg' }, href: { pathname: '/learn/projects', params: { project: 'water-filter' } } }),
    ]);
  });

  it('never make up a team or milestones: tasks are counted where no milestones are recorded', () => {
    const tasks = [{ id: 1, title: 'Plan', state: 'done' }, { id: 2, title: 'Build', state: 'todo' }];
    const [card] = boardProjects([{ ...project, team: undefined, milestones_done: undefined, milestones_total: undefined, tasks } as unknown as Board[number]]);
    expect(card).toMatchObject({ team: null, done: 1, total: 2 });
  });

  it('show a subject’s project without borrowing another project’s photo', () => {
    const [card] = subjectProjects([{ id: 7, title: 'Solar oven', team_status: '', milestones: 4, handed_in: 0, subject_key: 'class-3' } as unknown as Projects[number]]);
    expect(card).toMatchObject({ team: null, photo: null, done: 0, total: 4 });
  });
});

it('gives each subject its practice counts and newest topic', () => {
  const subject = { key: 'class-9', name: 'Mathematics', level: { name: 'S3' }, topics: 6, latest_topic: 'Quadratic equations', activities: 42, exercises: 18 };
  expect(libraryPractice([subject] as unknown as Parameters<typeof libraryPractice>[0])).toEqual([
    { key: 'class-9', name: 'Mathematics', level: 'S3', topics: 6, topic: 'Quadratic equations', activities: 42, exercises: 18 },
  ]);
});
