/* Shared visual preferences and activity panel. Existing renderer owns gameplay. */
(() => {
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const defaults = { layoutDensity: 'comfortable', accentColor: '', backgroundDim: 35, customBackground: '', friendsCollapsed: false };
  let preferences = { ...defaults };
  let initialized = false;
  let saveTimer;
  let writeQueue = Promise.resolve();
  let revision = 0;
  let tasks = [];
  let focusBeforePanel;
  const unread = new Map();
  const seenMessages = new Set();
  let activeChatId = null;
  let owner = null;
  const narrow = () => matchMedia('(max-width: 1050px)').matches;
  const notify = message => { const toast = $('toast'); if (toast) { toast.textContent = message; toast.classList.remove('hidden'); setTimeout(() => toast.classList.add('hidden'),4000); } };
  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    const avatar = image.matches('.social-avatar,.account-avatar,.tiny-avatar');
    if (!avatar && !image.matches('.mod-icon,.task-artwork')) return;
    const fallback = avatar ? 'assets/steve-head.png' : 'assets/spector-logo.png';
    if (!image.src.endsWith(fallback)) image.src = fallback;
  }, true);
  function apply(value = {}) {
    for (const key of Object.keys(defaults)) if (value[key] !== undefined) preferences[key] = value[key];
    const root = document.documentElement;
    preferences.layoutDensity = 'comfortable';
    root.dataset.density = 'comfortable';
    if (preferences.accentColor) root.style.setProperty('--v-accent', preferences.accentColor); else root.style.removeProperty('--v-accent');
    root.style.setProperty('--hero-dim', String(Math.max(0,Math.min(75,Number(preferences.backgroundDim))) / 100));
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(preferences.customBackground)) root.style.setProperty('--hero-image', `url("${preferences.customBackground}")`); else root.style.removeProperty('--hero-image');
    if ($('accentColor')) $('accentColor').value = preferences.accentColor || getComputedStyle(root).getPropertyValue('--v-accent').trim();
    if ($('backgroundDim')) $('backgroundDim').value = String(preferences.backgroundDim);
    if ($('backgroundDimValue')) $('backgroundDimValue').textContent = `${preferences.backgroundDim}%`;
    if ($('backgroundName')) $('backgroundName').textContent = preferences.customBackground ? 'Custom image · saved on this device' : 'Original landscape';
    if (!initialized) { initialized = true; syncFriends(!preferences.friendsCollapsed && !narrow()); }
  }
  function syncFriends(open) {
    const shell = document.querySelector('.app-shell');
    if (!shell) return;
    shell.classList.toggle('friends-collapsed', !open);
    shell.classList.toggle('social-open', open && narrow());
    $('friendsPanelToggle')?.setAttribute('aria-expanded', String(open));
    $('friendsPanelToggle')?.setAttribute('aria-label', open ? 'Hide friends and messages' : 'Show friends and messages');
    $('right-rail')?.setAttribute('aria-hidden', String(!open));
    if ($('right-rail')) $('right-rail').inert = !open;
    $('socialRailBackdrop')?.classList.toggle('hidden', !(open && narrow()));
  }
  function save(patch) {
    revision++;
    apply({ ...preferences, ...patch });
    clearTimeout(saveTimer);
    const currentRevision = revision;
    saveTimer = setTimeout(() => {
      const pending = { ...preferences };
      writeQueue = writeQueue.catch(() => {}).then(async () => {
        await window.launcher.saveAppearance(pending);
        if (currentRevision === revision) $('backgroundName')?.removeAttribute('data-unsaved');
      }).catch(error => notify(`Appearance could not be saved: ${error.message}`));
    }, 250);
  }
  function setFriendsOpen(force) {
    const open = typeof force === 'boolean' ? force : $('friendsPanelToggle')?.getAttribute('aria-expanded') !== 'true';
    syncFriends(open);
    if (open && activeChatId) {
      unread.delete(String(activeChatId)); updateUnread();
      window.launcher.markMessagesRead(activeChatId).catch(() => {});
    }
    if (!narrow()) save({ friendsCollapsed: !open });
    if (!open && $('right-rail')?.contains(document.activeElement)) $('friendsPanelToggle')?.focus();
  }
  function updateUnread(state) {
    if (state?.accountId && owner !== state.accountId) { owner = state.accountId; activeChatId = null; unread.clear(); seenMessages.clear(); }
    const total = [...unread.values()].reduce((a,b) => a+b,0);
    const button = $('friendsPanelToggle');
    if (button) { button.dataset.unread = total > 99 ? '99+' : String(total); button.classList.toggle('has-unread',total > 0); }
    document.querySelectorAll('.social-open-chat').forEach(row => {
      let badge = row.querySelector('.unread-badge');
      const count = unread.get(row.dataset.userId) || 0;
      if (!count) { badge?.remove(); return; }
      if (!badge) { badge = document.createElement('span'); badge.className = 'unread-badge'; row.append(badge); }
      badge.textContent = count > 99 ? '99+' : count;
      badge.setAttribute('aria-label', `${count} unread messages`);
    });
  }
  function socialEvent(packet, activeUser, me) {
    const message = packet?.message || packet?.data?.message;
    if (!message || !/message/.test(packet.type || '') || String(message.from) === String(me)) return;
    if (message.id && seenMessages.has(message.id)) return;
    if (message.id) { seenMessages.add(message.id); if (seenMessages.size > 500) seenMessages.delete(seenMessages.values().next().value); }
    const id = String(message.from || '');
    const panelVisible = $('friendsPanelToggle')?.getAttribute('aria-expanded') === 'true';
    if (id && (id !== String(activeUser) || !panelVisible || document.hidden)) unread.set(id,(unread.get(id) || 0)+1);
    updateUnread();
  }
  function taskIcon(task) {
    const validArtwork = /^https:\/\//i.test(task.iconUrl || '') || /^assets\/[A-Za-z0-9._-]+\.png$/.test(task.iconUrl || '');
    const artwork = task.kind === 'launcher' ? 'assets/spector-logo.png' : validArtwork ? task.iconUrl : ['content','file'].includes(task.kind) ? 'assets/spector-logo.png' : '';
    if (artwork) return '<img class="task-artwork" src="'+escape(artwork)+'" alt="" />';
    return task.kind === 'java' ? 'J' : '◈';
  }
  function renderTasks(value) {
    tasks = Array.isArray(value) ? value : [];
    const active = tasks.filter(t => t.state === 'active').length;
    $('downloadCount').textContent = String(active);
    $('downloadCount').classList.toggle('hidden',!active);
    $('downloadSummary').textContent = active ? `${active} task${active === 1 ? '' : 's'} in progress` : tasks.some(t => t.state === 'error') ? 'Some tasks need attention' : 'All caught up';
    $('downloadsToggle').classList.toggle('is-downloading', active > 0);
    if (!tasks.length) {
      $('downloadTasks').innerHTML = '<div class="download-empty"><span aria-hidden="true">↓</span><h3>All caught up</h3><p>Game files, Java, content, and launcher updates appear here as they download.</p></div>';
      return;
    }
    $('downloadTasks').innerHTML = tasks.map(task => `<article class="download-task ${escape(task.state)}"><div class="task-icon" aria-hidden="true">${taskIcon(task)}</div><div class="task-copy"><div class="task-heading"><b>${escape(task.title)}</b><span>${task.state === 'complete' ? '✓' : task.state === 'error' ? 'Needs attention' : task.percent == null ? 'Working' : `${Math.round(task.percent)}%`}</span></div><p>${escape(task.text)}</p>${task.state === 'active' ? `<div class="task-progress ${task.percent == null ? 'indeterminate' : ''}" role="progressbar" aria-label="${escape(task.title)}" ${task.percent == null ? '' : `aria-valuenow="${Math.round(task.percent)}" aria-valuemin="0" aria-valuemax="100"`}><i style="width:${task.percent == null ? 34 : task.percent}%"></i></div>` : ''}${task.retryable ? `<button type="button" class="text-btn retry-task" data-id="${escape(task.id)}">Retry download ↗</button>` : ''}</div></article>`).join('');
  }
  function toggleDownloads(open) {
    const panel = $('downloadsPanel');
    const next = open ?? panel.classList.contains('hidden');
    panel.classList.toggle('hidden',!next);
    $('downloadsBackdrop').classList.toggle('hidden',!next);
    $('downloadsToggle').setAttribute('aria-expanded',String(next));
    if (next) { focusBeforePanel = document.activeElement; panel.focus(); } else focusBeforePanel?.focus();
  }
  window.spectorVisuals = { apply: value => apply(revision ? {} : value), preferences: () => ({ ...preferences }), setFriendsOpen, updateUnread, socialEvent, closeChat: () => { activeChatId = null; }, isChatVisible: () => $('friendsPanelToggle')?.getAttribute('aria-expanded') === 'true' && !document.hidden, readMessages: id => { activeChatId = id; unread.delete(String(id)); updateUnread(); } };
  $('downloadsToggle').addEventListener('click',() => toggleDownloads());
  $('closeDownloadsBtn').addEventListener('click',() => toggleDownloads(false));
  $('downloadsBackdrop').addEventListener('click',() => toggleDownloads(false));
  $('clearDownloadsBtn').addEventListener('click',async () => { try { renderTasks(await window.launcher.clearDownloads()); } catch(e) { notify(e.message); } });
  $('downloadTasks').addEventListener('click',async event => {
    const button = event.target.closest('.retry-task');
    if (!button) return;
    button.disabled = true;
    const content = tasks.find(task => task.id === button.dataset.id)?.kind === 'content';
    try {
      renderTasks(await window.launcher.retryDownload(button.dataset.id));
      if (content) document.dispatchEvent(new Event('spector-content-updated'));
    } catch(error) { notify(error.message); }
  });
  document.addEventListener('keydown', event => {
    const panel = $('downloadsPanel');
    if (panel.classList.contains('hidden')) return;
    if (event.key === 'Escape') { event.preventDefault(); toggleDownloads(false); }
    if (event.key === 'Tab') {
      const items = [...panel.querySelectorAll('button:not(:disabled)')];
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first?.focus(); }
    }
  });
  $('accentColor').addEventListener('input',event => save({accentColor:event.target.value}));
  $('resetAccentBtn').addEventListener('click',() => save({accentColor:''}));
  $('backgroundDim').addEventListener('input',event => save({backgroundDim:Number(event.target.value)}));
  $('resetBackgroundBtn').addEventListener('click',() => save({customBackground:''}));
  $('resetAppearanceBtn').addEventListener('click',() => { save(defaults); syncFriends(!narrow()); });
  $('chooseBackgroundBtn').addEventListener('click',async () => {
    try { const image = await window.launcher.chooseBackground(); if (image?.dataUrl) save({customBackground:image.dataUrl}); } catch(error) { notify(error.message); }
  });
  matchMedia('(max-width: 1050px)').addEventListener('change',() => syncFriends(!narrow() && !preferences.friendsCollapsed));
  window.launcher.onDownloads(renderTasks);
  window.launcher.getDownloads().then(renderTasks).catch(error => notify(`Activity unavailable: ${error.message}`));
})();
