// Signs people in for the audit's direct calls. Reads the accounts from ACC; prints nothing about them.
import fs from 'node:fs'; import path from 'node:path';
const ACC = process.env.ACC;
const env = Object.fromEntries(['accounts.env', 'actors.env'].flatMap((f) => fs.readFileSync(path.join(ACC, f), 'utf8').split('\n')).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')])); const badges = JSON.parse(fs.readFileSync(path.join(ACC, 'badges.json'), 'utf8'));
export const people = (API) => {
  const sign = async (a) => { const post = (p, b) => fetch(API + '/api/v1' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); if (badges[a]) { const r = await post('/auth/badge/', { badge: badges[a].badge, pin: badges[a].pin }); if (!r.ok) throw new Error(`${a} ${r.status}`); return r.json(); } const k = a.replace('seed_', '').toUpperCase(); const seed = a.startsWith('seed_') || !env[`ACTOR_${k}_EMAIL`]; const r = await post('/auth/token/', seed ? { email: env[`DESIGN_${k}_EMAIL`], password: env.DESIGN_PASSWORD } : { email: env[`ACTOR_${k}_EMAIL`], password: env[`ACTOR_${k}_PASSWORD`] }); if (!r.ok) throw new Error(`${a} ${r.status}`); return r.json(); };
  const token = async (a) => (a === 'visitor' ? '' : (await sign(a)).access); token.refresh = async (a) => (await sign(a)).refresh;
  return token;
};
export const caller = (API, tokens) => async (a, m, p, body) => { const r = await fetch(API + '/api/v1' + p, { method: m, headers: { ...(tokens[a] ? { authorization: `Bearer ${tokens[a]}` } : {}), ...(m === 'GET' ? {} : { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }) }, body: ['GET', 'DELETE'].includes(m) ? undefined : JSON.stringify(body ?? {}) }).catch(() => null); return r ? { s: r.status, t: (await r.text()).slice(0, 200) } : { s: 0, t: '' }; };
