import { emptyForm, formProblems, type ActivityForm } from './activity-form';
import { PBL_CRITERIA, PBL_STAGES, pblCriteria, projectStandards, stageMilestones } from './pbl-standards';
import { briefProblems, emptyMilestone, emptyProject, type MilestoneForm } from './project-form';

const milestone = (title: string, evidence: MilestoneForm['evidence'] = 'research_notes'): MilestoneForm => ({ ...emptyMilestone(), title, evidence });

const project = (over: Partial<ActivityForm> = {}): ActivityForm => ({ ...emptyForm('project'), ...over });

const met = (f: ActivityForm) => Object.fromEntries(projectStandards(f).map((s) => [s.key, s.met]));

describe('the Project-Based Learning standards', () => {
  it('lists the seven standards of the guidelines, in their order', () => {
    expect(projectStandards(project()).map((s) => s.name)).toEqual([
      'Driving question',
      'Sustained inquiry',
      'Authenticity',
      'Voice and choice',
      'Reflection',
      'Critique and revision',
      'Public product',
    ]);
  });

  it('says what a new project still lacks, and that critique and revision come with every project', () => {
    expect(met(project())).toEqual({
      driving_question: false,
      sustained_inquiry: false,
      authenticity: false,
      voice_and_choice: true,
      reflection: false,
      critique_and_revision: true,
      public_product: false,
    });
    const missing = projectStandards(project()).filter((s) => !s.met);
    expect(missing.every((s) => s.advice.length > 0)).toBe(true);
  });

  it('finds each standard in the brief the teacher writes', () => {
    const f = project({
      scenario: 'The school compound floods every rainy season.',
      project: {
        ...emptyProject(),
        drivingQuestion: 'How can we keep our classrooms dry?',
        reflectionPrompt: 'What would you do differently?',
        milestones: [milestone('Ask'), milestone('Look', 'observation_records'), milestone('Build', 'design_description'), milestone('Show', 'presentation_notes')],
      },
    });
    expect(Object.values(met(f)).every(Boolean)).toBe(true);
  });

  it('needs three written milestones for sustained inquiry and counts no blank one', () => {
    const three = project({ project: { ...emptyProject(), milestones: [milestone('Ask'), milestone('Look'), emptyMilestone()] } });
    expect(met(three).sustained_inquiry).toBe(false);
    expect(met(project({ project: { ...emptyProject(), proposalRequired: false } })).voice_and_choice).toBe(false);
  });
});

describe('the guidelines’ starting points', () => {
  it('starts the milestones from the seven stages of the eight-week timeline, ending with a public presentation', () => {
    const m = stageMilestones();
    expect(m).toHaveLength(PBL_STAGES.length);
    expect(m).toHaveLength(7);
    expect(m.at(-1)?.evidence).toBe('presentation_notes');
    expect(briefProblems({ ...emptyProject(), type: 'research', milestones: m })).toEqual([]);
    expect(stageMilestones()).not.toBe(m);
  });

  it('starts the rubric from the five criteria, each worded at Maple’s three levels', () => {
    const c = pblCriteria();
    expect(c.map((x) => x.name)).toEqual(PBL_CRITERIA.map((x) => x.name));
    expect(c.map((x) => x.name)).toEqual(['Research and information', 'Planning and critical thinking', 'Written plan or report', 'The product', 'Presentation']);
    for (const x of c) {
      expect([x.evidence, x.furtherPractice, x.developing, x.demonstrating].every((t) => t.trim().length > 0)).toBe(true);
      expect(x.outcome).toBeNull();
    }
  });

  it('leaves a project built from both starting points with nothing in the way of saving', () => {
    const f = project({ title: 'Dry classrooms', classLevel: 6, subject: 1, criteria: pblCriteria(), project: { ...emptyProject(), type: 'research', milestones: stageMilestones() } });
    expect(formProblems(f, false)).toEqual([]);
  });
});
