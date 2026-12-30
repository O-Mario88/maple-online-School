/** The code on a school's Parent Claim card: what a parent types, and the pages it travels between. */
export const CLAIM_CODE_LENGTH = 8;

/** A code as typed or scanned ("a7k9-m3d2") in the form the pages keep it: capitals and digits, no longer than one is. */
export function cleanClaimCode(typed: string, length: number = CLAIM_CODE_LENGTH): string {
  return typed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, length);
}

/** The claim page with the code filled in, as the card's QR code opens it. */
export const claimLinkFor = (code: string): string => `/claim-child?code=${encodeURIComponent(code)}`;

/** A new parent account made with the code. */
export const parentSignUpFor = (code: string): string => `/sign-up?role=parent&code=${encodeURIComponent(code)}`;
