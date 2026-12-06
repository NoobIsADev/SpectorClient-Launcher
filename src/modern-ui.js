/* Shared visual preferences and friends panel. Existing renderer owns gameplay. */
(() => {
  const $ = id => document.getElementById(id);
  const defaults = { layoutDensity: 'comfortable', accentColor: '', backgroundDim: 35, customBackground: '', friendsCollapsed: false };
  let preferences = { ...defaults };
  let initialized = false;
  let saveTimer;
  let writeQueue = Promise.resolve();
  let revision = 0;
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
    if (!avatar && !image.matches('.mod-icon')) return;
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
    if (/^(?:spector-background:\/\/local\/current\?v=\d+|data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+)$/.test(preferences.customBackground)) root.style.setProperty('--hero-image', `url("${preferences.customBackground}")`); else root.style.removeProperty('--hero-image');
    if ($('accentColor')) $('accentColor').value = preferences.accentColor || getComputedStyle(root).getPropertyValue('--v-accent').trim();
    if ($('backgroundDim')) $('backgroundDim').value = String(preferences.backgroundDim);
    if ($('backgroundDimValue')) $('backgroundDimValue').textContent = `${preferences.backgroundDim}%`;
    if ($('backgroundName')) $('backgroundName').textContent = preferences.customBackground ? 'Custom image · saved on this device' : 'Original landscape';
    void migrateBackground(preferences.customBackground);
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
  window.spectorVisuals = { apply: value => apply(revision ? {} : value), preferences: () => ({ ...preferences }), setFriendsOpen, updateUnread, socialEvent, closeChat: () => { activeChatId = null; }, isChatVisible: () => $('friendsPanelToggle')?.getAttribute('aria-expanded') === 'true' && !document.hidden, readMessages: id => { activeChatId = id; unread.delete(String(id)); updateUnread(); } };
  $('accentColor').addEventListener('input',event => save({accentColor:event.target.value}));
  $('resetAccentBtn').addEventListener('click',() => save({accentColor:''}));
  $('backgroundDim').addEventListener('input',event => save({backgroundDim:Number(event.target.value)}));
  $('resetBackgroundBtn').addEventListener('click',() => save({customBackground:''}));
  $('resetAppearanceBtn').addEventListener('click',() => { save(defaults); syncFriends(!narrow()); });
  $('chooseBackgroundBtn').addEventListener('click', () => $('backgroundFileInput').click());
  $('backgroundFileInput').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const button = $('chooseBackgroundBtn');
    button.disabled = true;
    try {
      const bytes = await prepareBackgroundImage(file);
      const url = await window.launcher.saveBackgroundImage(bytes);
      save({ customBackground: url });
    } catch (error) { notify(error.message); }
    finally { event.target.value = ''; button.disabled = false; }
  });
  // Convert backgrounds saved by earlier releases once, keeping settings small.
  let migratingBackground = false;
  async function migrateBackground(value) {
    if (migratingBackground || !String(value).startsWith('data:image/')) return;
    migratingBackground = true;
    const before = revision;
    try {
      const bytes = await prepareBackgroundImage(value);
      if (before !== revision) return;
      const url = await window.launcher.saveBackgroundImage(bytes);
      if (before === revision) save({ customBackground: url });
    } catch (error) { notify(error.message); }
    finally { migratingBackground = false; }
  }
  matchMedia('(max-width: 1050px)').addEventListener('change',() => syncFriends(!narrow() && !preferences.friendsCollapsed));
})();
