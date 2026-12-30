'use strict';
// Filters, saved jobs and "new since your last visit". Everything personal stays in this browser.
const $ = id => document.getElementById(id);
const jobs = [...document.querySelectorAll('.job')];
const PAGE = 40, DAY = 864e5;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: works until the tab closes */ } },
};
const saved = new Set(store.get('otb-saved', [])), applied = new Set(store.get('otb-applied', []));
const count = name => window.goatcounter?.count?.({ path: name, title: name, event: true });

// Which jobs are new to this visitor: not in the set they had seen when they last came, at least 6 hours ago.
const visit = store.get('otb-visit', null), nowMs = Date.now();
let known = visit?.known ?? null;
if (!visit) store.set('otb-visit', { at: nowMs, known: null, current: jobs.map(j => j.dataset.key) });
else if (nowMs - visit.at > DAY / 4) {
  known = visit.current;
  store.set('otb-visit', { at: nowMs, known, current: jobs.map(j => j.dataset.key) });
}
const knownSet = known && new Set(known);
const newest = jobs.reduce((m, j) => j.dataset.added > m ? j.dataset.added : m, '');
const weekAgo = new Date(new Date(newest).getTime() - 7 * DAY).toISOString().slice(0, 10);
const isNew = j => knownSet ? !knownSet.has(j.dataset.key) : j.dataset.added >= weekAgo;

const FIELDS = ['q', 'tag', 'exp', 'aud', 'tier'], TICKS = ['pay', 'gig'];
let view = 'all', shown = PAGE;

function matches(j, f) {
  const d = j.dataset;
  if (view === 'saved') return saved.has(d.key);
  if (view === 'applied') return applied.has(d.key);
  if (view === 'new' && !isNew(j)) return false;
  return (f.gig || d.gig === '0') && (!f.pay || d.pay === '1') &&
    (!f.q || f.q.toLowerCase().split(/\s+/).every(w => d.q.includes(w))) &&
    (!f.tag || d.tags.split('|').includes(f.tag)) && (!f.aud || d.aud === f.aud) &&
    (!f.tier || d.tier === 'established' || (f.tier === 'own' && d.tier === 'own')) &&
    (!f.exp || (f.exp === 'young' ? d.young === '1' : d.level !== 'senior' && d.level !== 'staff'));
}

function render() {
  const f = Object.fromEntries([...FIELDS.map(k => [k, $(k).value.trim()]), ...TICKS.map(k => [k, $(k).checked])]);
  const list = jobs.filter(j => matches(j, f)), on = new Set(list.slice(0, shown));
  for (const j of jobs) {
    j.hidden = !on.has(j);
    j.querySelector('.save').setAttribute('aria-pressed', saved.has(j.dataset.key));
    j.querySelector('.applied').setAttribute('aria-pressed', applied.has(j.dataset.key));
  }
  const mine = view === 'saved' || view === 'applied';
  $('count').textContent = `${list.length} ${list.length === 1 ? 'job' : 'jobs'}`;
  $('more').hidden = list.length <= shown;
  $('more').textContent = `Show ${Math.min(PAGE, list.length - shown)} more`;
  $('filters').hidden = mine;
  const active = FIELDS.some(k => f[k]) || TICKS.some(k => f[k]);
  $('clear').hidden = mine || !active;
  $('empty').hidden = list.length > 0;
  $('empty').textContent = view === 'saved' ? 'You haven’t saved any jobs yet. Press Save on a job to keep it here.'
    : view === 'applied' ? 'Nothing here yet. Press Applied after you apply, and you’ll have a record.'
    : view === 'new' && !active ? 'Nothing new since your last visit. The list is checked daily.'
    : 'No jobs match these filters. Remove one, or clear them all.';
  for (const b of $('views').children) {
    b.setAttribute('aria-pressed', b.dataset.view === view);
    if (b.dataset.view === 'saved') b.textContent = saved.size ? `Saved (${saved.size})` : 'Saved';
    if (b.dataset.view === 'applied') b.textContent = applied.size ? `Applied (${applied.size})` : 'Applied';
  }
  const p = new URLSearchParams();   // the address always reproduces the current search, so it can be shared
  for (const k of FIELDS) if (f[k]) p.set(k, f[k]);
  for (const k of TICKS) if (f[k]) p.set(k, '1');
  if (view === 'new') p.set('view', view);
  history.replaceState(null, '', location.pathname + (p.size ? '?' + p : '') + location.hash);
}

function toast(text) {
  $('toast').textContent = text; $('toast').hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { $('toast').hidden = true; }, 2600);
}

async function share(j) {
  const url = `${location.origin}${location.pathname}#${j.id}`;
  const text = `${j.querySelector('h3').textContent}, ${j.querySelector('.co').firstChild.textContent.trim()}: remote, ` +
    { bd: 'names Bangladesh', world: 'open worldwide', asia: 'open to Asia or APAC' }[j.dataset.aud];
  count('share');
  if (navigator.share) { try { await navigator.share({ title: text, text, url }); } catch { /* cancelled */ } return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link copied'); }
  catch { window.prompt('Copy this link', url); }
}

function toggle(set, name, key) {
  set.has(key) ? set.delete(key) : set.add(key);
  store.set(name, [...set]);
  if (set.has(key)) count(name === 'otb-saved' ? 'save' : 'applied');
  render();
}

$('jobs').addEventListener('click', ev => {
  const j = ev.target.closest('.job');
  if (!j) return;
  if (ev.target.closest('.save')) toggle(saved, 'otb-saved', j.dataset.key);
  else if (ev.target.closest('.applied')) toggle(applied, 'otb-applied', j.dataset.key);
  else if (ev.target.closest('.share')) share(j);
  else if (ev.target.closest('a[target]')) count('open-job');
});
$('filters').addEventListener('submit', ev => ev.preventDefault());
$('filters').addEventListener('input', () => { shown = PAGE; render(); });
$('views').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { view = b.dataset.view; shown = PAGE; render(); } });
$('more').addEventListener('click', () => {
  const next = jobs.filter(j => !j.hidden).length; shown += PAGE; render();
  jobs.filter(j => !j.hidden)[next]?.querySelector('h3 a').focus();
});
$('clear').addEventListener('click', () => { for (const k of FIELDS) $(k).value = ''; for (const k of TICKS) $(k).checked = false; shown = PAGE; render(); $('q').focus(); });

const start = new URLSearchParams(location.search);
for (const k of FIELDS) if (start.has(k)) { $(k).value = start.get(k); if ($(k).selectedIndex === -1) $(k).value = ''; }
for (const k of TICKS) $(k).checked = start.get(k) === '1';
if (start.get('view') === 'new') view = 'new';

if (nowMs - new Date(document.body.dataset.built).getTime() > 3 * DAY) $('stale').hidden = false;
const n = knownSet ? jobs.filter(j => isNew(j) && j.dataset.gig === '0').length : 0;
if (n) { $('fresh').textContent = `${n} new ${n === 1 ? 'job' : 'jobs'} since your last visit. Press New to see ${n === 1 ? 'it' : 'them'}.`; $('fresh').hidden = false; }
const report = document.body.dataset.report;
for (const j of jobs) {
  const acts = j.querySelector('.acts'); acts.hidden = false;
  if (report) {
    const a = Object.assign(document.createElement('a'), { textContent: 'Report a problem with this job', target: '_blank', rel: 'noopener',
      href: report.replace('{job}', encodeURIComponent(j.querySelector('h3').textContent)).replace('{id}', j.dataset.key) });
    j.querySelector('.why').append(a);
  }
}
$('filters').hidden = false; $('views').hidden = false;
render();
// A shared link to one job: make sure it's visible even if it's further down the list.
const target = /^#job-[0-9a-f]+$/.test(location.hash) && document.querySelector(location.hash);
if (target) { target.hidden = false; target.scrollIntoView(); }
else if (location.hash.startsWith('#job-')) toast('That job has closed or is no longer listed');
