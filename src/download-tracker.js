'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');

// In-memory activity history only. Retry closures stay in the main process;
// renderer snapshots never contain retry arguments, account tokens, or arbitrary IPC.
function createDownloadTracker(publish, now = Date.now) {
  const tasks = new Map();
  const active = new Map();
  const files = new Map();
  const context = new AsyncLocalStorage();
  let serial = 0;
  let scheduled = null;
  const snapshot = () => [...tasks.values()].map(({ retry, key, ...task }) => ({ ...task, retryable: task.state === 'error' && Boolean(retry) })).reverse();
  const flush = () => { clearTimeout(scheduled); scheduled = null; publish(snapshot()); };
  const changed = () => { if (!scheduled) scheduled = setTimeout(flush, 100); };
  function trim() {
    for (const [id, task] of tasks) {
      if (tasks.size <= 30) break;
      if (task.state !== 'active') tasks.delete(id);
    }
  }
  function begin(key, title, kind, retry, metadata = {}) {
    const task = { id: `task-${++serial}`, key, title, kind, iconUrl: metadata.iconUrl || '', state: 'active', text: 'Preparing…', percent: null, updatedAt: now(), retry };
    tasks.set(task.id, task); trim(); changed();
    return task;
  }
  function update(task, patch) {
    Object.assign(task, patch, { updatedAt: now() });
    if (task.percent != null) task.percent = Number.isFinite(Number(task.percent)) ? Math.max(0, Math.min(100, Number(task.percent))) : null;
    if (task.state !== 'active') trim();
    changed();
  }
  function run(key, title, kind, operation, retryable = true, metadata = {}) {
    if (active.has(key)) return active.get(key);
    const task = begin(key, title, kind, retryable ? () => run(key, title, kind, operation, true, metadata) : null, metadata);
    const promise = Promise.resolve().then(() => context.run(task, () => operation((patch) => update(task, patch)))).then(result => {
      update(task, { state: 'complete', text: 'Complete', percent: 100 });
      return result;
    }, error => {
      update(task, { state: 'error', text: error?.message || String(error), percent: null });
      throw error;
    }).finally(() => active.delete(key));
    active.set(key, promise);
    return promise;
  }
  function describeCurrent(metadata) {
    const task = context.getStore();
    if (task?.state === 'active') update(task, metadata);
  }
  function file(key, title, operation, metadata = {}) {
    const parent = context.getStore();
    if (parent?.kind === 'content' && parent.state === 'active') {
      update(parent, { title, iconUrl: metadata.iconUrl || parent.iconUrl });
    }
    if (files.has(key)) return files.get(key);
    const promise = (parent?.kind === 'content' && parent.state === 'active'
      ? Promise.resolve().then(() => operation(patch => update(parent, patch)))
      : run(key, title, 'file', operation, false, metadata)).finally(() => files.delete(key));
    files.set(key, promise);
    return promise;
  }
  function observe(channel, data) {
    if (!data) return;
    // Existing setup messages supply stages, while file/Minecraft downloads
    // supply percentages. Only match the corresponding active operation.
    if (channel === 'install-state' || channel === 'mod-install-state') {
      for (const task of tasks.values()) {
        if (task.state !== 'active' || task.kind === 'launcher' || task.kind === 'file') continue;
        if (task.kind === 'java' && !String(data.step || '').includes(task.title)) continue;
        if (task.kind === 'content' && channel !== 'mod-install-state') continue;
        if (task.kind === 'content' && data.gameVersion && !task.key.includes(':' + data.gameVersion + ':')) continue;
        if (task.kind === 'content' && data.projectId && !task.key.endsWith(':' + data.projectId)) continue;
        update(task, { text: data.text || data.message || data.step || task.text, percent: data.percent ?? null });
      }
    }
  }
  function updater(data) {
    if (!data || data.state === 'checking') return;
    let task = [...tasks.values()].find(t => t.kind === 'launcher' && t.state === 'active');
    if (data.state === 'current') {
      if (task) update(task, { state: 'complete', text: data.text || 'Up to date', percent: 100 });
      return;
    }
    if (!task && ['available', 'downloading', 'downloaded', 'waiting-for-game', 'error', 'retrying'].includes(data.state)) task = begin('launcher', 'Launcher update', 'launcher', null);
    if (!task) return;
    update(task, { text: data.text || data.state, percent: data.percent ?? null, state: data.state === 'error' ? 'error' : data.state === 'installing-update' ? 'complete' : 'active' });
  }
  function game(data) {
    if (!data) return;
    let task = [...tasks.values()].find(t => t.key === 'game' && t.state === 'active');
    if (!task && ['installing','authenticating','launching'].includes(data.state)) task = begin('game', 'Minecraft preparation', 'game', null);
    if (!task) return;
    update(task, { text: data.text || data.state, state: data.state === 'error' ? 'error' : ['running','stopped'].includes(data.state) ? 'complete' : 'active', percent: data.state === 'running' ? 100 : null });
  }
  async function retry(id) {
    const task = tasks.get(String(id));
    if (!task || task.state !== 'error' || !task.retry) throw new Error('This task cannot be retried.');
    const retryTask = task.retry;
    tasks.delete(task.id); changed();
    await retryTask();
    return snapshot();
  }
  return { run, file, describeCurrent, observe, updater, game, snapshot, retry, flush, clear: () => { for (const [id,t] of tasks) if (t.state !== 'active') tasks.delete(id); flush(); return snapshot(); } };
}
module.exports = { createDownloadTracker };
