/**
 * The same box written in on two devices, given what it held when both last agreed (`base`). Where only one changed it,
 * that one's words stand; where both did, both stay in the box for the learner to choose from.
 */
export function joinWords(base = '', mine = '', theirs = ''): string {
  const [was, own, other] = [base.trim(), mine.trim(), theirs.trim()];
  if (own === other || other === was) return mine;
  if (own === was || other.includes(own)) return theirs;
  if (own.includes(other)) return mine;
  return `${theirs}\n\n${mine}`;
}
