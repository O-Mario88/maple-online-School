// The app's own rule, copied from mobile/src/lib/squad.ts for the audit's false-positive check (S06).
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i, PHONE_RUN = /\+?\d[\d\s().-]{6,}\d/g, LINK = /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|org|net|co|ug|io|me|ly)(\/\S*)?\b/i, UNKIND = /\b(stupid|idiot|dumb|loser|ugly|shut up|hate you)\b/i;
function moderate(raw) { const t = raw.trim(); if (!t) return 'empty'; if (t.length > 500) return 'long';
  if ((t.match(PHONE_RUN) ?? []).some((r) => r.replace(/\D/g, '').length >= 9) || EMAIL.test(t)) return 'contact'; if (LINK.test(t)) return 'link'; if (UNKIND.test(t)) return 'unkind'; return 'ok'; }
for (const s of ['At 60 cards A = 20,000 + 60 x 500 = 50,000 and B = 60 x 750 = 45,000.', 'Equal at 80 cards: 20,000 + 40,000 = 60,000', '0.125 - 0.0625 - 0.03125 = 0.03125', '3.14159265 is pi to 8 places', '(120 - 45) - (300 - 180) - 40 = ?', '123456789 divided by 9', '1 000 000 - 250 000 - 125 000', 'That is a dumb mistake I made, sorry', 'call me on 0772 123 456', 'zero seven seven two, one two three, four five six', 'find me on whats app same name', 'the ugly duckling is our set book'])
  console.log(moderate(s).padEnd(8), s);
