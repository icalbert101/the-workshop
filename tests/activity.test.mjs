import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';

let importNumber = 0;

// Only the DOM surface used by activity.js is modeled. No browser, GPU or timers
// are needed to exercise the real exported activity state transitions.
async function harness() {
  const saved = Object.fromEntries(['document', 'fetch', 'setInterval'].map(key => [key, globalThis[key]]));
  const nodes = new Map();
  class Element {
    dataset = {};
    attributes = new Map();
    classes = new Set();
    children = new Map();
    textContent = '';
    hidden = false;
    disabled = false;
    htmlWrites = 0;
    html = '';
    classList = { toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name) };
    style = { setProperty() {} };
    set innerHTML(value) {
      this.html = value;
      this.htmlWrites++;
      if (value.includes('class="elapsed"')) this.children.set('.elapsed', new Element());
    }
    get innerHTML() { return this.html; }
    setAttribute(key, value) { this.attributes.set(key, value); }
    removeAttribute(key) { this.attributes.delete(key); }
    querySelector(selector) { return this.children.get(selector) || null; }
    before(element) { if (element.id) nodes.set('#' + element.id, element); }
  }
  for (const id of ['tool-form', 'inline-output', 'wave-caption', 'gpu-label', 'meter-memory', 'meter-gpu', 'meter-cpu', 'meter-ram']) {
    nodes.set('#' + id, new Element());
  }
  for (const key of ['gpu', 'cpu', 'ram']) nodes.get('#meter-' + key).children.set('output', new Element());
  const form = nodes.get('#tool-form');
  const button = new Element();
  button.textContent = 'Generate take';
  form.children.set('button[type="submit"]', button);
  globalThis.document = { querySelector: selector => nodes.get(selector) || null, createElement: () => new Element() };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ gpuPercent: 0, cpuPercent: 25, ramPercent: 50 }) });
  const timers = [];
  globalThis.setInterval = callback => { timers.push(callback); return timers.length; };
  const activity = await import(new URL(`../ui/activity.js?test=${++importNumber}`, import.meta.url));
  let type = 'voice';
  const cleared = [], attached = [], rendered = [];
  activity.initActivity({
    type: () => type,
    clearPreview(value) { cleared.push(value); nodes.get('#inline-output').innerHTML = ''; },
    outputHTML(job) { rendered.push(job.id); return `<audio data-job="${job.id}"></audio>`; },
    attachAudio(output) { attached.push(output.url); },
  });
  await flush();
  return {
    activity, nodes, form, button, cleared, attached, rendered,
    setType(value) { type = value; activity.mountActivity(); },
    panel: () => nodes.get('#activity-panel'),
    output: nodes.get('#inline-output'),
    async dispose() {
      await flush();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
      }
    },
  };
}

const job = (id, status, type = 'voice', date = '2026-09-28T10:00:00Z') => ({
  id, type, status, createdAt: date,
  outputs: status === 'complete' ? [{ name: 'voice.wav', url: `/api/output/${id}/voice.wav` }] : [],
});

test('stale pre-submit jobs cannot replace an accepted job with its old preview', async () => {
  const h = await harness();
  try {
    const old = job('A', 'complete');
    const next = job('B', 'queued', 'voice', '2026-09-28T11:00:00Z');
    h.activity.updateActivity([old]);
    assert.match(h.output.innerHTML, /data-job="A"/);
    h.activity.startActivity('voice');
    h.activity.acceptActivity(next);
    const attachedBeforeStalePoll = h.attached.length;
    h.activity.updateActivity([old]); // GET was issued before B's POST completed.
    assert.match(h.panel().innerHTML, /WORKING ON IT/);
    assert.equal(h.output.innerHTML, '');
    assert.equal(h.button.disabled, true);
    assert.equal(h.button.textContent, '● Working…');
    assert.equal(h.attached.length, attachedBeforeStalePoll);
    assert.equal(h.form.attributes.get('aria-busy'), 'true');
  } finally { await h.dispose(); }
});

test('completed result and audio restore exactly once across unchanged polls', async () => {
  const h = await harness();
  try {
    const running = job('B', 'running');
    h.activity.startActivity('voice');
    h.activity.acceptActivity(running);
    h.activity.updateActivity([running]);
    const complete = { ...running, status: 'complete', outputs: [{ url: '/new-take.wav' }] };
    h.activity.updateActivity([complete]);
    assert.match(h.panel().innerHTML, /FINISHED · SAVED/);
    assert.match(h.output.innerHTML, /data-job="B"/);
    assert.deepEqual(h.attached, ['/new-take.wav']);
    const writes = h.output.htmlWrites, panelWrites = h.panel().htmlWrites;
    h.activity.updateActivity([{ ...complete, log: 'Another status poll' }]);
    h.activity.updateActivity([complete]);
    assert.equal(h.output.htmlWrites, writes, 'polling must retain the existing player');
    assert.equal(h.panel().htmlWrites, panelWrites, 'unchanged completion must not retrigger live announcements');
    assert.deepEqual(h.rendered, ['B']);
    assert.deepEqual(h.attached, ['/new-take.wav']);
    assert.equal(h.button.disabled, false);
    assert.equal(h.button.textContent, 'Generate take');
    assert.equal(h.form.attributes.get('aria-busy'), 'false');
  } finally { await h.dispose(); }
});

test('request error and cancellation are distinct terminal states with no old output', async () => {
  const h = await harness();
  try {
    h.activity.updateActivity([job('A', 'complete')]);
    h.activity.startActivity('voice');
    h.activity.failActivity('voice', 'Missing <engine> & model');
    assert.match(h.panel().innerHTML, /COULD NOT FINISH/);
    assert.match(h.panel().innerHTML, /Missing &lt;engine&gt; &amp; model/);
    assert.equal(h.output.innerHTML, '');
    assert.equal(h.button.disabled, false);
    h.activity.startActivity('voice'); // Clears the request error before retrying.
    h.activity.acceptActivity(job('B', 'running', 'voice', '2026-09-28T11:00:00Z'));
    h.activity.updateActivity([job('B', 'cancelled', 'voice', '2026-09-28T11:00:00Z')]);
    assert.match(h.panel().innerHTML, /STOPPED/);
    assert.doesNotMatch(h.panel().innerHTML, /FINISHED · SAVED/);
    assert.equal(h.output.innerHTML, '');
    assert.equal(h.button.disabled, false);
  } finally { await h.dispose(); }
});

test('a job in another app disables generation without claiming this app is generating', async () => {
  const h = await harness();
  try {
    h.activity.startActivity('voice');
    h.setType('video-generate');
    assert.equal(h.button.disabled, true, 'pending POST also reserves the studio');
    assert.equal(h.button.textContent, 'Studio busy…');
    h.activity.acceptActivity(job('V', 'running'));
    assert.equal(h.button.disabled, true);
    assert.equal(h.form.attributes.get('aria-busy'), 'false');
    assert.equal(h.panel().hidden, true);
    h.activity.updateActivity([job('V', 'complete')]);
    assert.equal(h.button.disabled, false);
    assert.equal(h.output.innerHTML, '');
    assert.equal(h.attached.length, 0, 'background voice completion must not load a player on the video page');
  } finally { await h.dispose(); }
});

test('newest matching job wins regardless of persisted input order; elapsed time is not live', async () => {
  const h = await harness();
  try {
    const latest = { ...job('B', 'running', 'voice', '2026-09-28T11:00:00Z'), startedAt: new Date(Date.now() - 65000).toISOString() };
    h.activity.updateActivity([job('A', 'complete'), latest]);
    assert.match(h.panel().innerHTML, /WORKING ON IT/);
    assert.equal(h.output.innerHTML, '');
    assert.match(h.panel().innerHTML, /class="elapsed" aria-live="off"/);
    assert.match(h.panel().querySelector('.elapsed').textContent, /1m \d+s elapsed/);
    const writes = h.panel().htmlWrites;
    h.activity.updateActivity([{ ...latest, log: 'next line' }, job('A', 'complete')]);
    assert.equal(h.panel().htmlWrites, writes, 'elapsed/log polling must not replace the live heading');
  } finally { await h.dispose(); }
});
