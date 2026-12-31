/**
 * The learning steps on the two sample assignments, for the design build's `?steps=guided`. An assignment
 * has them only where its teacher asked for them, so the sample draws without them otherwise.
 */
const step = <K extends string>(key: K, label: string, prompt: string, open = true) => ({ key, label, prompt, open });

export const assignmentThinking = {
  garden: {
    mode: 'guided' as const,
    steps: [step('understand', 'Understand', 'What is fixed in this garden, and what can change?'), step('plan', 'Plan', 'Which quantity will you call x, and what will you find first?'), step('solve', 'Solve', ''), step('reflect', 'Reflect', '', false)],
    understanding: 'The fence is always 40 m. I must choose the length and width that give the largest area.',
    plan: '',
    reflection: '',
  },
  forces: {
    mode: 'guided' as const,
    steps: [step('understand', 'Understand', ''), step('plan', 'Plan', ''), step('solve', 'Solve', ''), step('reflect', 'Reflect', 'Where did the units go wrong, and how will you check them?')],
    understanding: 'Find the acceleration of the cart from the force and its mass.',
    plan: 'Write what is given, choose F = ma, make a the subject, then put the numbers in.',
    reflection: '',
  },
};
