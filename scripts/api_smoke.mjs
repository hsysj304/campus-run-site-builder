#!/usr/bin/env node
/**
 * api_smoke.mjs — validate the public API shape of a campus-run style site.
 * Usage: node api_smoke.mjs --base https://qgxy-run.app.workbuddy.host --sharecode 2JFYQ6AOGR
 */
const args = Object.fromEntries(process.argv.slice(2).map((v, i, a) => (v.startsWith('--') ? [v.slice(2), a[i + 1]] : null)).filter(Boolean));
if (!args.base) {
  console.error('Usage: node api_smoke.mjs --base <origin> [--path /api/public] [--sharecode <code>]');
  process.exit(2);
}
const base = args.base.replace(/\/+$/, '');
const pathName = args.path || '/api/public';
const url = new URL(base + pathName);
if (args.sharecode) url.searchParams.set('sharecode', args.sharecode);
url.searchParams.set('_t', String(Date.now()));

const errors = [];
const warnings = [];
const ok = (cond, msg) => { if (!cond) errors.push(msg); };

try {
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) { console.error(`HTTP ${res.status} for ${url.origin}${url.pathname}`); process.exit(1); }
  const j = await res.json();
  for (const k of ['settings', 'stats', 'leaderboard', 'classBoard', 'recent', 'rules']) ok(j[k] != null, `missing key: ${k}`);
  const s = j.settings || {};
  const st = j.stats || {};
  for (const k of ['eventName', 'goalKm', 'startDate', 'endDate', 'dailyKmLimit', 'recentDays']) ok(s[k] != null, `settings.${k} missing`);
  for (const k of ['signupCount', 'participantCount', 'approvedRuns', 'approvedKm', 'rejectedCount', 'goalKm', 'progress']) {
    ok(typeof st[k] === 'number', `stats.${k} must be number`);
  }
  ok(Array.isArray(j.leaderboard), 'leaderboard must be array');
  ok(Array.isArray(j.classBoard), 'classBoard must be array');
  ok(Array.isArray(j.recent), 'recent must be array');
  if (st.signupCount != null && st.participantCount != null && st.participantCount > st.signupCount) errors.push('participantCount > signupCount');
  if (st.approvedKm != null && st.goalKm) {
    const calc = Math.round((st.approvedKm / st.goalKm) * 100);
    if (Math.abs(calc - st.progress) > 1) warnings.push(`progress=${st.progress} but approvedKm/goalKm≈${calc}%`);
  }
  const lb = Array.isArray(j.leaderboard) ? j.leaderboard : [];
  for (let i = 1; i < lb.length; i++) if ((lb[i].km ?? 0) > (lb[i - 1].km ?? 0)) warnings.push('leaderboard not sorted desc');
  const cb = Array.isArray(j.classBoard) ? j.classBoard : [];
  for (let i = 1; i < cb.length; i++) if ((cb[i].km ?? 0) > (cb[i - 1].km ?? 0)) warnings.push('classBoard not sorted desc');

  console.log(JSON.stringify({
    event: s.eventName, window: `${s.startDate} → ${s.endDate}`,
    rules: { dailyKmLimit: s.dailyKmLimit, recentDays: s.recentDays, autoReview: s.autoReview, checkMap: s.checkMap },
    stats: {
      signupCount: st.signupCount, participantCount: st.participantCount, approvedRuns: st.approvedRuns,
      approvedKm: st.approvedKm, rejectedCount: st.rejectedCount, progress: st.progress
    },
    topPerson: lb[0], topClass: cb[0]
  }, null, 2));
  if (warnings.length) console.log('WARNINGS:', warnings);
  if (errors.length) { console.error('ERRORS:', errors); process.exit(1); }
  console.log('SMOKE OK');
  if (args.out) (await import('node:fs')).writeFileSync(args.out, JSON.stringify(j, null, 2));
} catch (e) {
  console.error('REQUEST FAILED:', e.message);
  process.exit(1);
}
