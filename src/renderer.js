const $ = (id) => document.getElementById(id);

let settings = null;
let clientInfo = null;
let currentAuthUrl = '';
let launching = false;
let gameRunning = false;
let stoppingGame = false;
let runningGameVersion = null;
let installedMods = [];
let modStatuses = {};
let lastSearchResults = [];
let modBrowseLoaded = false;
let modSearchPage = 1;
let modSearchTotalPages = 1;
let modSearchTotal = 0;
let modSearchPageSize = 24;
let modSearchQuery = '';
let activeModTab = 'install';
let modsTargetVersion = null;
let activeContentType = 'mods';
let contentProvider = 'modrinth';
let toastTimer = null;
let skinViewer = null;
let skinLoadSerial = 0;
let skinChangeState = { accountId: null, filePath: null, dataUrl: null, variant: 'classic' };
let cosmeticsSkinViewer = null;
let cosmeticsPreviewKey = '';
let cosmeticsPreviewSerial = 0;
let cosmeticsProfile = null;
let cosmeticsAccountId = null;
let cosmeticsLoading = false;

let socialState = {
  endpoint: 'http://nyc1.nightly.host:25597',
  connection: 'disconnected',
  secure: false,
  accountId: null,
  me: null,
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  error: null
};
let socialActiveTab = 'friends';
let socialSearchResults = [];
let socialChatUserId = null;
let socialMessages = [];
let socialTypingTimer = null;
let socialTypingSent = false;
let socialConnectAccountId = null;


// ---------------------------------------------------------
// SpectorClient UI sound engine
// Uses Web Audio so the launcher does not need bundled .wav/.mp3 files.
// ---------------------------------------------------------
let uiAudioContext = null;
let lastHoverSoundAt = 0;
let lastGameSoundState = '';

function soundEnabled() {
  return settings?.soundsEnabled !== false && Number(settings?.soundVolume ?? 42) > 0;
}

function soundLevel(multiplier = 1) {
  const raw = Math.max(0, Math.min(100, Number(settings?.soundVolume ?? 42))) / 100;
  return raw * 0.08 * multiplier;
}

function getAudioContext() {
  if (!soundEnabled()) return null;
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!uiAudioContext) uiAudioContext = new AudioCtx();
  if (uiAudioContext.state === 'suspended') uiAudioContext.resume().catch(() => {});
  return uiAudioContext;
}

function synthTone(ctx, frequency, start, duration, volume, type = 'sine') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.012, duration * 0.28));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2200;
  gain.connect(filter);
  filter.connect(ctx.destination);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); filter.disconnect(); };
  osc.start(start);
  osc.stop(start + duration + 0.01);
}

function playUiSound(name = 'click') {
  if (name === 'hover' && settings?.hoverSounds === false) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.004;
  const patterns = {
    hover: [[640,0,.022,.12,'sine']],
    click: [[380,0,.038,.4,'sine'],[190,.008,.034,.16,'sine']],
    play: [[392,0,.12,.42,'sine'],[587.33,.055,.19,.27,'sine']],
    stop: [[330,0,.09,.3,'sine'],[220,.045,.12,.2,'sine']],
    success: [[659.25,0,.12,.3,'sine'],[880,.07,.19,.23,'sine']],
    error: [[246.94,0,.13,.32,'sine'],[220,.09,.15,.22,'sine']],
    install: [[440,0,.07,.3,'sine'],[554.37,.045,.11,.22,'sine']],
    theme: [[523.25,0,.08,.24,'sine'],[783.99,.04,.13,.18,'sine']]
  };
  const pattern = patterns[name] || patterns.click;
  for (const [freq, offset, dur, strength, type] of pattern) {
    synthTone(ctx, freq, now + offset, dur, soundLevel(strength), type);
  }
}

function syncSoundUi() {
  const enabled = settings?.soundsEnabled !== false;
  const volume = Math.max(0, Math.min(100, Number(settings?.soundVolume ?? 42)));
  if ($('soundsEnabled')) $('soundsEnabled').checked = enabled;
  if ($('soundVolume')) $('soundVolume').value = String(volume);
  if ($('soundVolumeValue')) $('soundVolumeValue').textContent = `${Math.round(volume)}%`;
  if ($('soundVolume')) $('soundVolume').disabled = !enabled;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}

function showToast(message, timeout = 2600) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), timeout);
}

function selectedAccount() {
  return settings?.accounts?.find((a) => a.id === settings.selectedAccountId) || null;
}

function skinHeadUrl(account, size = 80) {
  return account?.uuid ? `https://mc-heads.net/avatar/${encodeURIComponent(account.uuid)}/${size}${account.skinChangedAt ? `?v=${encodeURIComponent(account.skinChangedAt)}` : ''}` : '';
}

function skinBodyUrl(account) {
  return account?.uuid ? `https://mc-heads.net/body/${encodeURIComponent(account.uuid)}/260${account.skinChangedAt ? `?v=${encodeURIComponent(account.skinChangedAt)}` : ''}` : '';
}

function ensureSkinViewer() {
  if (skinViewer) return skinViewer;
  const canvas = $('skinViewerCanvas');
  const lib = globalThis.skinview3d;
  if (!canvas || !lib?.SkinViewer) return null;

  try {
    skinViewer = new lib.SkinViewer({
      canvas,
      width: 320,
      height: 400,
      alpha: true,
      renderPaused: true,
      pixelRatio: Math.min(globalThis.devicePixelRatio || 1, 1.5)
    });
    // Both signed-in player skins and the bundled signed-out skin use this
    // exact same interactive skinview3d canvas and drag-to-rotate controls.
    skinViewer.controls.enabled = true;
    skinViewer.controls.enableRotate = true;
    skinViewer.controls.enableZoom = false;
    skinViewer.controls.enablePan = false;
    canvas.style.touchAction = 'none';
    skinViewer.zoom = 0.82;
    skinViewer.fov = 55;
    skinViewer.autoRotate = false;
    skinViewer.renderer.setClearColor(0x000000, 0);
    const viewer = skinViewer;
    viewer.controls.addEventListener?.('change', () => { if (!viewer.disposed) viewer.render?.(); });
    return skinViewer;
  } catch (error) {
    console.warn('3D skin preview unavailable; using 2D fallback:', error);
    skinViewer = null;
    return null;
  }
}

async function loadInteractiveSkin(account) {
  const viewer = ensureSkinViewer();
  if (!viewer) return false;
  const key = account ? `${account.id}:${account.skinChangedAt || ""}:${account.skinUrl || ""}` : "steve";
  if (viewer.spectorSkinKey === key) return true;
  const serial = ++skinLoadSerial;
  try {
    // A bundled Steve texture gives signed-out users the same rotating 3D
    // player preview, without relying on a Microsoft account or a CDN.
    const dataUrl = account ? await window.launcher.getSkinData(account.id) : (globalThis.spectorDefaultSteveSkinDataUrl || 'assets/steve-default.png');
    if (serial !== skinLoadSerial || !dataUrl) return false;
    // Keep Steve/classic-width arms for the user's 64x64 signed-out skin;
    // signed-in players retain the exact previous account skin behaviour.
    if (account) await viewer.loadSkin(dataUrl);
    else await viewer.loadSkin(dataUrl, { model: 'default' });
    if (serial !== skinLoadSerial) {
      if (viewer.disposed) viewer.resetSkin?.();
      return false;
    }
    viewer.controls.enabled = true;
    viewer.controls.enableRotate = true;
    viewer.controls.enableZoom = false;
    viewer.controls.enablePan = false;
    viewer.spectorSkinKey = key;
    viewer.render?.();
    return true;
  } catch {
    return false;
  }
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function formatDownloads(value) {
  const n = Number(value || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return String(n);
}

function supportedGameVersions() {
  const values = Array.isArray(clientInfo?.supportedVersions)
    ? clientInfo.supportedVersions.map((entry) => String(entry.gameVersion || '')).filter(Boolean)
    : [];
  return values.length
    ? values.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    : ['1.8.9', '1.21.11', '26.2', '26.3', '26.4', '26.4.1'];
}

function normalizeGameVersion(value) {
  const candidate = String(value || '');
  const supported = supportedGameVersions();
  return supported.includes(candidate) ? candidate : (clientInfo?.defaultGameVersion || '26.3');
}

function selectedGameVersion() {
  return normalizeGameVersion(settings?.selectedGameVersion);
}

function gameVersionDetails(gameVersion) {
  const selected = normalizeGameVersion(gameVersion);
  return clientInfo?.supportedVersions?.find((entry) => entry.gameVersion === selected) || {
    gameVersion: selected,
    label: `SpectorClient ${selected}`,
    modsDirectory: `SpectorClient data/instances/${selected}/mods`,
    resourcepacksDirectory: 'SpectorClient data/resourcepacks',
    shadersDirectory: 'SpectorClient data/shaderpacks'
  };
}

// v1.6.60: inline version switchers. The Play and Content menus share the
// supported-version source, but select independent targets. No Versions page.
const versionMenuConfig = Object.freeze({
  play: { triggerId: 'versionBtn', menuId: 'playVersionMenu' },
  mods: { triggerId: 'changeModVersionBtn', menuId: 'modsVersionMenu' }
});

function versionMenuOpen(kind) {
  const menuId = versionMenuConfig[kind]?.menuId;
  return Boolean(menuId && $(menuId) && !$(menuId).classList.contains('hidden'));
}

function closeVersionDropdowns(restoreFocus = false) {
  for (const { triggerId, menuId } of Object.values(versionMenuConfig)) {
    const trigger = $(triggerId);
    const menu = $(menuId);
    if (!menu || !trigger) continue;
    const wasOpen = !menu.classList.contains('hidden');
    menu.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && wasOpen) trigger.focus();
  }
}

function versionLoaderLabel(gameVersion) {
  const loader = gameVersionDetails(gameVersion)?.loader;
  return loader === 'forge' || gameVersion === '1.8.9' ? 'Forge' : 'Fabric';
}

function renderVersionDropdowns() {
  const versions = supportedGameVersions();
  for (const [kind, { triggerId, menuId }] of Object.entries(versionMenuConfig)) {
    const menu = $(menuId);
    const trigger = $(triggerId);
    if (!menu || !trigger) continue;
    const selected = kind === 'play' ? selectedGameVersion() : (modsTargetVersion || selectedGameVersion());
    menu.replaceChildren();
    for (const version of versions) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'version-dropdown-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(version === selected));
      option.dataset.dropdownVersion = version;
      option.dataset.versionMenuKind = kind;
      if (version === selected) option.classList.add('active');
      const name = document.createElement('span');
      name.className = 'version-option-name';
      name.textContent = version;
      const loader = document.createElement('small');
      loader.className = 'version-option-loader';
      loader.textContent = versionLoaderLabel(version);
      option.append(name, loader);
      menu.append(option);
    }
  }
}

function toggleVersionDropdown(kind, force) {
  const cfg = versionMenuConfig[kind];
  if (!cfg) return;
  const wasOpen = versionMenuOpen(kind);
  closeVersionDropdowns();
  const open = typeof force === 'boolean' ? force : !wasOpen;
  if (!open) return;
  renderVersionDropdowns();
  $(cfg.menuId).classList.remove('hidden');
  $(cfg.triggerId).setAttribute('aria-expanded', 'true');
}

async function applyVersionDropdownSelection(kind, version) {
  if (!supportedGameVersions().includes(version)) return;
  closeVersionDropdowns(true);
  if (kind === 'play') {
    const previous = settings.selectedGameVersion;
    if (version === selectedGameVersion()) return;
    try {
      settings.selectedGameVersion = version;
      settings = await window.launcher.saveSettings(collectSettings());
      renderSelectedVersionUI();
      showToast(`Using SpectorClient ${version}.`);
    } catch (error) {
      settings.selectedGameVersion = previous;
      renderSelectedVersionUI();
      showToast(`Could not change Minecraft version: ${error.message}`, 4600);
    }
  } else if (kind === 'mods') {
    if (version === modsTargetVersion) return;
    try {
      await selectModsVersion(version);
    } catch (error) {
      if ($('modManagerStatus')) $('modManagerStatus').textContent = `Could not load version: ${error.message}`;
      showToast(`Could not load ${version} content: ${error.message}`, 4600);
    }
  }
}

function renderSelectedVersionUI() {
  const gameVersion = selectedGameVersion();
  if ($('selectedVersionLabel')) $('selectedVersionLabel').textContent = gameVersion;
  if ($('settingsSelectedVersion')) $('settingsSelectedVersion').textContent = gameVersion;
  const loader = gameVersionDetails(gameVersion)?.loader || (gameVersion === '1.8.9' ? 'forge' : 'fabric');
  if ($('settingsLoader')) $('settingsLoader').textContent = loader === 'forge' ? 'Forge' : 'Fabric';
  if ($('settingsLoaderSupport')) $('settingsLoaderSupport').textContent = loader === 'forge' ? 'Forge 11.15.1.2318 • Java 8' : 'Fabric API automatic';
  if ($('homeFeaturedVersion')) $('homeFeaturedVersion').textContent = `MINECRAFT ${gameVersion}`;
  renderVersionDropdowns();
  updatePlayState();
}

const CONTENT_UI = Object.freeze({
  mods: { label: 'Mods', singular: 'mod', folderName: 'mods', fabric: true },
  resourcepacks: { label: 'Resource Packs', singular: 'resource pack', folderName: 'resourcepacks', fabric: false },
  shaders: { label: 'Shaders', singular: 'shader', folderName: 'shaderpacks', fabric: false }
});

function normalizeContentTypeUi(value) {
  return Object.prototype.hasOwnProperty.call(CONTENT_UI, value) ? value : 'mods';
}

function contentUi() {
  return CONTENT_UI[normalizeContentTypeUi(activeContentType)];
}

function contentFolderForVersion(gameVersion) {
  const details = gameVersionDetails(gameVersion);
  if (activeContentType === 'resourcepacks') return details.resourcepacksDirectory || clientInfo?.resourcepacksDirectory || 'SpectorClient data/resourcepacks';
  if (activeContentType === 'shaders') return details.shadersDirectory || clientInfo?.shadersDirectory || 'SpectorClient data/shaderpacks';
  return details.modsDirectory || `SpectorClient data/instances/${gameVersion}/mods`;
}

function providerName() {
  return contentProvider === 'curseforge' ? 'CurseForge' : 'Modrinth';
}

function providerLogo(provider) {
  return provider === 'curseforge' ? 'https://www.curseforge.com/favicon.ico' : 'https://modrinth.com/favicon.ico';
}

function installedProjectKeys() {
  return new Set(installedMods.filter((item) => item.projectId).map((item) => `${item.source || 'modrinth'}:${item.projectId}`));
}

function syncContentUiLabels() {
  const meta = contentUi();
  const provider = providerName();
  const globalContent = activeContentType !== 'mods';
  if ($('contentTypeLabel')) $('contentTypeLabel').textContent = meta.label;
  document.querySelectorAll('[data-content-type-shortcut]').forEach((button) => {
    const active = button.dataset.contentTypeShortcut === activeContentType;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-content-type-option]').forEach((button) => {
    const active = button.dataset.contentTypeOption === activeContentType;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if ($('installModsTab')) $('installModsTab').textContent = `Discover ${meta.label}`;
  if ($('installedContentTitle')) $('installedContentTitle').textContent = `Installed ${meta.label}`;
  if ($('contentBrowseTitle')) $('contentBrowseTitle').textContent = `Browse ${provider}`;
  if ($('openModsFolderBtn')) $('openModsFolderBtn').textContent = `Open ${meta.folderName} folder`;
  if ($('contentVersionQuestion')) $('contentVersionQuestion').textContent = globalContent
    ? `Which Minecraft version should ${meta.label.toLowerCase()} compatibility target?`
    : `Which SpectorClient version do you want to browse ${meta.label.toLowerCase()} for?`;
  if ($('contentVersionHint')) $('contentVersionHint').textContent = globalContent
    ? `${meta.label} install into one global shared folder. This choice only filters compatible downloads.`
    : 'Mods stay isolated per Minecraft version.';

  // Keep version cards readable: directory paths remain internal to installs/folder actions.
  const chooserText = (version) => globalContent
    ? `Minecraft ${version} compatibility`
    : `${version === '1.8.9' ? 'Forge' : 'Fabric'} • Minecraft ${version}`;
  if ($('modChooserPath26')) $('modChooserPath26').textContent = chooserText('26.2');
  if ($('modChooserPath263')) $('modChooserPath263').textContent = chooserText('26.3');
  if ($('modChooserPath12111')) $('modChooserPath12111').textContent = chooserText('1.21.11');
  if ($('modChooserPath189')) $('modChooserPath189').textContent = chooserText('1.8.9');

  document.querySelectorAll('[data-content-provider]').forEach((button) => {
    const active = button.dataset.contentProvider === contentProvider;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function setContentTypeMenuOpen(open) {
  const menu = $('contentTypeMenu');
  const button = $('contentTypeButton');
  if (!menu || !button) return;
  menu.classList.toggle('hidden', !open);
  button.setAttribute('aria-expanded', open ? 'true' : 'false');
}

async function setActiveContentType(nextType) {
  const next = normalizeContentTypeUi(nextType);
  if (next === activeContentType) {
    setContentTypeMenuOpen(false);
    return;
  }
  activeContentType = next;
  modBrowseLoaded = false;
  modStatuses = {};
  lastSearchResults = [];
  modSearchQuery = '';
  modSearchPage = 1;
  syncContentUiLabels();
  setContentTypeMenuOpen(false);
  if (modsTargetVersion) await selectModsVersion(modsTargetVersion);
}

function resetModsVersionSelection() {
  modsTargetVersion = null;
  modBrowseLoaded = false;
  installedMods = [];
  modStatuses = {};
  lastSearchResults = [];
  modSearchPage = 1;
  modSearchTotalPages = 1;
  modSearchTotal = 0;
  modSearchQuery = '';
  $('modManagerContent')?.classList.remove('hidden');
  renderVersionDropdowns();
  if ($('openModsFolderBtn')) $('openModsFolderBtn').disabled = true;
  if ($('modsDescription')) $('modsDescription').textContent = `Browse ${contentUi().label.toLowerCase()} for Minecraft ${selectedGameVersion()}.`;
  syncContentUiLabels();
  if ($('installedTabCount')) $('installedTabCount').textContent = '0';
  if ($('modSearchInput')) $('modSearchInput').value = '';
}

async function selectModsVersion(gameVersion) {
  modsTargetVersion = normalizeGameVersion(gameVersion);
  const details = gameVersionDetails(modsTargetVersion);
  const meta = contentUi();
  const globalContent = activeContentType !== 'mods';
  modBrowseLoaded = false;
  installedMods = [];
  modStatuses = {};
  lastSearchResults = [];
  modSearchPage = 1;
  modSearchTotalPages = 1;
  modSearchTotal = 0;
  modSearchQuery = '';
  $('modManagerContent')?.classList.remove('hidden');
  renderVersionDropdowns();
  $('openModsFolderBtn').disabled = false;
  $('modSelectedVersionLabel').textContent = globalContent
    ? `Global ${meta.label}`
    : (details.label || `SpectorClient ${modsTargetVersion}`);
  $('modsDescription').innerHTML = globalContent
    ? `<b>${escapeHtml(meta.label)}</b> are shared across versions. Browsing Minecraft <b>${escapeHtml(modsTargetVersion)}</b> compatible downloads.`
    : `Managing <b>${escapeHtml(meta.label)}</b> for <b>${escapeHtml(details.label || `SpectorClient ${modsTargetVersion}`)}</b> (${versionLoaderLabel(modsTargetVersion)}).`;
  $('modSearchInput').placeholder = `Search ${providerName()} for Minecraft ${modsTargetVersion} ${meta.label.toLowerCase()}...`;
  if ($('modBrowseSubtitle')) $('modBrowseSubtitle').textContent = '';
  $('modManagerStatus').textContent = `Loading installed ${meta.label.toLowerCase()}…`;
  syncContentUiLabels();
  activeModTab = 'install';
  await refreshInstalledMods();
  setModTab('install');
}

function socialHeadUrl(user, size = 64) {
  const id = String(user?.id || user?.uuid || '').trim();
  return id ? `https://mc-heads.net/avatar/${encodeURIComponent(id)}/${size}` : '';
}

function socialPresenceInfo(user) {
  const presence = user?.presence || {};
  const online = Boolean(presence.online);
  const status = online ? (presence.status || 'online') : 'offline';
  const activity = presence.activity || null;
  const detail = online
    ? (activity?.text || activity?.server || (status === 'dnd' ? 'Do not disturb' : status === 'idle' ? 'Idle' : 'Online'))
    : (user?.lastSeen ? 'Offline' : 'Offline');
  return { online, status, detail, activity };
}

function socialMessageTime(value) {
  const date = new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function setSocialTab(tab) {
  socialActiveTab = ['friends', 'requests', 'add'].includes(tab) ? tab : 'friends';
  document.querySelectorAll('[data-social-tab]').forEach((button) => {
    button.classList.toggle('active', button.dataset.socialTab === socialActiveTab);
  });
  document.querySelectorAll('[data-social-panel]').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.socialPanel === socialActiveTab);
  });
}

function socialFriendById(userId) {
  return (socialState.friends || []).find((friend) => String(friend.id) === String(userId)) || null;
}

function renderSocialFriends() {
  const host = $('socialFriendsList');
  if (!host) return;
  const friends = [...(socialState.friends || [])].sort((a, b) => {
    const ao = socialPresenceInfo(a).online ? 1 : 0;
    const bo = socialPresenceInfo(b).online ? 1 : 0;
    return bo - ao || String(a.username || '').localeCompare(String(b.username || ''));
  });
  $('socialFriendCount').textContent = String(friends.length);
  window.spectorVisuals.updateUnread(socialState);

  if (!friends.length) {
    host.innerHTML = '<div class="social-empty-mini">No friends yet.<br>Use Add to find another SpectorClient user.</div>';
    return;
  }

  host.innerHTML = friends.map((friend) => {
    const presence = socialPresenceInfo(friend);
    return `
      <button class="social-person-row social-open-chat" data-user-id="${escapeHtml(friend.id)}">
        <span class="social-avatar-wrap">
          <img class="social-avatar" src="${socialHeadUrl(friend, 64)}" alt="" />
          <i class="social-presence-dot ${escapeHtml(presence.status)}"></i>
        </span>
        <span class="social-person-copy">
          <b>${escapeHtml(friend.username || 'Unknown')}</b>
          <span>${escapeHtml(presence.detail)}</span>
        </span>
        <span class="chevron">›</span>
      </button>`;
  }).join('');

  window.spectorVisuals.updateUnread();
  host.querySelectorAll('.social-open-chat').forEach((button) => {
    button.addEventListener('click', () => openSocialChat(button.dataset.userId));
  });
}

function renderSocialRequests() {
  const host = $('socialRequestsList');
  if (!host) return;
  const incoming = socialState.incoming || [];
  const outgoing = socialState.outgoing || [];
  $('socialRequestCount').textContent = String(incoming.length);

  if (!incoming.length && !outgoing.length) {
    host.innerHTML = '<div class="social-empty-mini">No pending friend requests.</div>';
    return;
  }

  const incomingHtml = incoming.map((user) => `
    <div class="social-person-row">
      <span class="social-avatar-wrap"><img class="social-avatar" src="${socialHeadUrl(user, 64)}" alt="" /></span>
      <span class="social-person-copy"><b>${escapeHtml(user.username || 'Unknown')}</b><span>Incoming request</span></span>
      <span class="social-mini-actions">
        <button class="social-mini-btn primary social-accept" data-user-id="${escapeHtml(user.id)}">✓</button>
        <button class="social-mini-btn danger social-deny" data-user-id="${escapeHtml(user.id)}">×</button>
      </span>
    </div>`).join('');
  const outgoingHtml = outgoing.map((user) => `
    <div class="social-person-row">
      <span class="social-avatar-wrap"><img class="social-avatar" src="${socialHeadUrl(user, 64)}" alt="" /></span>
      <span class="social-person-copy"><b>${escapeHtml(user.username || 'Unknown')}</b><span>Request sent</span></span>
      <span class="social-mini-actions"><span class="hint">PENDING</span></span>
    </div>`).join('');
  host.innerHTML = incomingHtml + outgoingHtml;

  host.querySelectorAll('.social-accept').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try { await window.launcher.acceptFriendRequest(button.dataset.userId); }
    catch (error) { showToast(error.message); }
  }));
  host.querySelectorAll('.social-deny').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try { await window.launcher.denyFriendRequest(button.dataset.userId); }
    catch (error) { showToast(error.message); }
  }));
}

function renderSocialSearchResults() {
  const host = $('socialSearchResults');
  if (!host) return;
  if (!socialSearchResults.length) {
    host.innerHTML = '<div class="social-empty-mini">Search for a Minecraft username.</div>';
    return;
  }

  host.innerHTML = socialSearchResults.map((user) => {
    let action = '<button class="social-mini-btn primary social-add-user" data-user-id="' + escapeHtml(user.id) + '">Add</button>';
    if (user.friendship === 'friends') action = '<button class="social-mini-btn social-open-chat-search" data-user-id="' + escapeHtml(user.id) + '">Message</button>';
    if (user.friendship === 'outgoing') action = '<span class="hint">PENDING</span>';
    if (user.friendship === 'incoming') action = '<button class="social-mini-btn primary social-accept-search" data-user-id="' + escapeHtml(user.id) + '">Accept</button>';
    return `
      <div class="social-person-row">
        <span class="social-avatar-wrap"><img class="social-avatar" src="${socialHeadUrl(user, 64)}" alt="" /></span>
        <span class="social-person-copy"><b>${escapeHtml(user.username || 'Unknown')}</b><span>${escapeHtml(user.friendship === 'friends' ? socialPresenceInfo(user).detail : 'Spector Satellite user')}</span></span>
        <span class="social-mini-actions">${action}</span>
      </div>`;
  }).join('');

  host.querySelectorAll('.social-add-user').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await window.launcher.sendFriendRequest(button.dataset.userId);
      showToast('Friend request sent.');
      socialSearchResults = socialSearchResults.map((user) => String(user.id) === button.dataset.userId ? { ...user, friendship: 'outgoing' } : user);
      renderSocialSearchResults();
    } catch (error) { showToast(error.message); button.disabled = false; }
  }));
  host.querySelectorAll('.social-accept-search').forEach((button) => button.addEventListener('click', async () => {
    button.disabled = true;
    try { await window.launcher.acceptFriendRequest(button.dataset.userId); showToast('Friend request accepted.'); }
    catch (error) { showToast(error.message); button.disabled = false; }
  }));
  host.querySelectorAll('.social-open-chat-search').forEach((button) => button.addEventListener('click', () => openSocialChat(button.dataset.userId)));
}

function renderSocialMessages() {
  const host = $('socialMessages');
  if (!host) return;
  const meId = String(socialState.me?.id || selectedAccount()?.uuid || '');
  if (!socialMessages.length) {
    host.innerHTML = '<div class="social-empty-mini">No messages yet.</div>';
    return;
  }
  host.innerHTML = socialMessages.map((message) => `
    <div class="social-message ${String(message.from) === meId ? 'mine' : ''}" data-message-id="${escapeHtml(message.id || '')}">
      ${escapeHtml(message.text || '')}
      <time>${escapeHtml(socialMessageTime(message.createdAt))}</time>
    </div>`).join('');
  host.scrollTop = host.scrollHeight;
}

function renderSocialChatHeader() {
  if (!socialChatUserId) return;
  const friend = socialFriendById(socialChatUserId);
  if (!friend) {
    closeSocialChat();
    return;
  }
  const presence = socialPresenceInfo(friend);
  $('socialChatName').textContent = friend.username || 'Friend';
  $('socialChatAvatar').src = socialHeadUrl(friend, 64);
  $('socialChatPresence').textContent = presence.detail;
}

async function openSocialChat(userId) {
  window.spectorVisuals.readMessages(userId);
  const friend = socialFriendById(userId) || socialSearchResults.find((user) => String(user.id) === String(userId));
  if (!friend || friend.friendship && friend.friendship !== 'friends') return;
  socialChatUserId = String(userId);
  socialMessages = [];
  $('socialHome').classList.add('hidden');
  $('socialChat').classList.remove('hidden');
  $('socialMessages').innerHTML = '<div class="social-empty-mini">Loading messages…</div>';
  renderSocialChatHeader();
  try {
    const data = await window.launcher.getMessages(socialChatUserId, 50, '');
    socialMessages = Array.isArray(data.messages) ? data.messages.slice(-300) : [];
    renderSocialMessages();
    await window.launcher.markMessagesRead(socialChatUserId).catch(() => {});
    setTimeout(() => $('socialMessageInput')?.focus(), 50);
  } catch (error) {
    $('socialMessages').innerHTML = `<div class="social-empty-mini">${escapeHtml(error.message)}</div>`;
  }
}

function closeSocialChat() {
  window.spectorVisuals?.closeChat();
  if (socialChatUserId && socialTypingSent) window.launcher.setTyping(socialChatUserId, false).catch(() => {});
  socialTypingSent = false;
  socialChatUserId = null;
  socialMessages = [];
  clearTimeout(socialTypingTimer);
  $('socialTyping')?.classList.add('hidden');
  $('socialChat')?.classList.add('hidden');
  $('socialHome')?.classList.remove('hidden');
}

function renderSocial() {
  const account = selectedAccount();
  const connection = socialState.connection || 'disconnected';
  const presenceMode = ['online', 'dnd', 'idle', 'invisible'].includes(socialState.presenceMode)
    ? socialState.presenceMode
    : (['online', 'dnd', 'idle', 'invisible'].includes(settings?.socialPresenceMode) ? settings.socialPresenceMode : 'online');

  const modeLabels = { online: 'ONLINE', dnd: 'DND', idle: 'IDLE', invisible: 'INVISIBLE' };
  let headerMode = presenceMode;
  let headerLabel = modeLabels[presenceMode] || 'ONLINE';
  if (!account || connection === 'signed-out') { headerMode = 'offline'; headerLabel = 'SIGN IN'; }
  else if (connection === 'connecting') { headerMode = 'connecting'; headerLabel = 'CONNECTING'; }
  else if (connection === 'offline' || connection === 'disconnected') { headerMode = socialState.error ? 'error' : 'offline'; headerLabel = 'OFFLINE'; }
  else if (connection === 'invisible') { headerMode = 'invisible'; headerLabel = 'INVISIBLE'; }

  const dot = $('socialLiveDot');
  if (dot) dot.className = `live-dot ${headerMode}`;
  if ($('socialConnectionLabel')) $('socialConnectionLabel').textContent = headerLabel;
  const statusButton = $('socialStatusBtn');
  if (statusButton) statusButton.disabled = !account;
  document.querySelectorAll('[data-social-presence]').forEach((button) => {
    button.classList.toggle('active', button.dataset.socialPresence === presenceMode);
  });

  const showMain = Boolean(account);
  $('socialSignedOut')?.classList.toggle('hidden', showMain);
  $('socialMain')?.classList.toggle('hidden', !showMain);
  if (!showMain) return;

  const me = socialState.me || { id: account.uuid, username: account.name };
  $('socialSelfAvatar').src = socialHeadUrl(me, 64);
  $('socialSelfName').textContent = me.username || account.name;

  let statusText = 'Connecting to Satellite…';
  if (connection === 'online') {
    statusText = presenceMode === 'dnd' ? 'Do not disturb' : presenceMode === 'idle' ? 'Idle' : 'Satellite connected';
  }
  if (connection === 'invisible') statusText = 'Appearing offline';
  if (connection === 'offline') statusText = socialState.error || 'Satellite offline';
  if (connection === 'disconnected') statusText = 'Satellite disconnected';
  $('socialSelfStatus').textContent = statusText;
  $('socialSelfStatus').classList.remove('social-unsecure-note');

  renderSocialFriends();
  renderSocialRequests();
  renderSocialSearchResults();
  setSocialTab(socialActiveTab);
  if (socialChatUserId) renderSocialChatHeader();
}

async function syncSocialConnection(force = false) {
  const account = selectedAccount();
  if (!account) {
    socialConnectAccountId = null;
    socialState = { ...socialState, connection: 'signed-out', accountId: null, me: null, friends: [], incoming: [], outgoing: [], blocked: [], error: null };
    closeSocialChat();
    renderSocial();
    return;
  }
  if (!force && socialConnectAccountId === account.id && ['online', 'connecting', 'invisible'].includes(socialState.connection)) return;
  socialConnectAccountId = account.id;
  try {
    const next = force ? await window.launcher.reconnectSocial() : await window.launcher.connectSocial();
    if (next) socialState = next;
  } catch (error) {
    socialState = { ...socialState, connection: 'offline', accountId: account.id, error: error.message };
  }
  renderSocial();
}

function showView(name, options = {}) {
  if (name === 'versions') name = 'home'; // no separate Versions page in v1.6.60
  if (name === 'cosmetics') name = 'accounts';
  closeVersionDropdowns();
  if (!$(`view-${name}`)) return;
  document.querySelectorAll('.view').forEach((view) => view.classList.remove('active'));
  document.querySelectorAll('.rail-btn[data-view]').forEach((button) => {
    button.classList.remove('active');
    button.removeAttribute('aria-current');
  });
  const view = $(`view-${name}`);
  if (matchMedia('(max-width: 1050px)').matches) closeResponsiveSocialPanel();
  view.classList.add('active');
  const nav = document.querySelector(`.rail-btn[data-view="${name}"]`);
  if (nav) { nav.classList.add('active'); nav.setAttribute('aria-current', 'page'); }
  $('accountDropdown').classList.add('hidden');
  syncPreviewVisibility();
  syncEmbeddedLogs();

  if (name === 'mods') {
    // Default Content to the Play version. The Mods dropdown can target another
    // version without modifying the selected Play version.
    const targetVersion = normalizeGameVersion(options.modsVersion || selectedGameVersion());
    resetModsVersionSelection();
    void selectModsVersion(targetVersion).catch((error) => {
      resetModsVersionSelection();
      if ($('modsDescription')) {
        $('modsDescription').textContent = `Could not load content for SpectorClient ${targetVersion}: ${error.message}`;
      }
      showToast(`Could not load content: ${error.message}`);
    });
  }
  if (name === 'cosmetics') {
    renderCosmetics();
    void refreshCosmetics().catch((error) => {
      showToast(`Could not load Skins: ${error.message}`, 4800);
    });
  }
}

document.querySelectorAll('.rail-btn[data-view]').forEach((button) => {
  button.addEventListener('click', () => {
    showView(button.dataset.view);
  });
});

function renderTopAccount() {
  const account = selectedAccount();
  $('topAccountName').textContent = account?.name || 'Sign in';
  const old = $('topAccountAvatar');
  if (account) {
    const img = document.createElement('img');
    img.id = 'topAccountAvatar';
    img.className = 'tiny-avatar';
    img.src = skinHeadUrl(account, 64);
    img.alt = account.name;
    img.onerror = () => {
      const fallback = document.createElement('span');
      fallback.id = 'topAccountAvatar';
      fallback.className = 'tiny-avatar placeholder';
      fallback.textContent = account.name.slice(0, 1).toUpperCase();
      img.replaceWith(fallback);
    };
    old.replaceWith(img);
  } else {
    const fallback = document.createElement('img');
    fallback.id = 'topAccountAvatar';
    fallback.className = 'tiny-avatar';
    fallback.src = 'assets/steve-head.png';
    fallback.alt = 'Default Steve skin';
    old.replaceWith(fallback);
  }
}

async function renderPlayer() {
  if (document.hidden || globalThis.spectorWindowVisible === false || !$('view-home')?.classList.contains('active')) return;
  const account = selectedAccount();
  $('homeAccountName').textContent = account?.name || 'No account selected';
  const canvas = $('skinViewerCanvas');
  const fallback = $('playerSkinFallback');
  const placeholder = $('skinPlaceholder');

  skinLoadSerial += 1;
  canvas.classList.add('hidden');
  fallback.classList.add('hidden');
  fallback.removeAttribute('src');

  placeholder.classList.add('hidden');
  const pendingSkin = loadInteractiveSkin(account);
  const serial = skinLoadSerial;
  const loaded = await pendingSkin;
  if (serial !== skinLoadSerial) return;
  if (loaded && selectedAccount()?.id === (account?.id || undefined)) {
    canvas.classList.remove('hidden');
    return;
  }

  // Local Steve image also works if WebGL/skinview3d is unavailable or offline.
  // Signed-in players keep their account-specific fallback body preview.
  if (selectedAccount()?.id !== (account?.id || undefined)) return;
  fallback.classList.remove('hidden');
  fallback.src = account ? skinBodyUrl(account) : 'assets/steve-body.png';
  fallback.alt = account ? `${account.name}'s Minecraft skin` : 'Default Steve Minecraft skin';
  fallback.onerror = () => {
    fallback.classList.add('hidden');
    placeholder.classList.remove('hidden');
  };
}

function renderAccountDropdown() {
  const drop = $('accountDropdown');
  const accounts = settings?.accounts || [];
  if (!accounts.length) {
    drop.innerHTML = `
      <div class="account-drop-item" id="quickAddAccount">
        <span class="tiny-avatar placeholder">+</span>
        <div><b>Add Microsoft account</b><small>Sign in to Minecraft Java</small></div>
      </div>`;
    $('quickAddAccount').addEventListener('click', startAddAccount);
    return;
  }

  drop.innerHTML = accounts.map((account) => `
    <button class="account-drop-item ${account.id === settings.selectedAccountId ? 'selected' : ''}" data-account-id="${escapeHtml(account.id)}">
      <img class="tiny-avatar" src="${skinHeadUrl(account, 64)}" alt="" />
      <div><b>${escapeHtml(account.name)}</b><small>${account.id === settings.selectedAccountId ? 'Selected' : 'Switch account'}</small></div>
    </button>
  `).join('') + `<button id="manageAccountsBtn" class="account-drop-manage">MANAGE ACCOUNTS</button>`;

  drop.querySelectorAll('[data-account-id]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await window.launcher.selectAccount(button.dataset.accountId);
        settings.selectedAccountId = button.dataset.accountId;
        cosmeticsProfile = null;
        cosmeticsAccountId = null;
        resetCosmeticsSkinSelection();
        renderAllAccountUI();
        drop.classList.add('hidden');
      } catch (error) {
        showToast(error.message);
      }
    });
  });
  $('manageAccountsBtn').addEventListener('click', () => showView('accounts'));
}

function renderAccounts() {
  const list = $('accountsList');
  if (!settings?.accounts?.length) {
    list.innerHTML = `<div class="empty-state compact-empty"><div><b>No Microsoft accounts yet</b><span>Use “Add Microsoft account” to sign in.</span></div></div>`;
    return;
  }

  list.innerHTML = settings.accounts.map((account) => `
    <div class="account-card ${account.id === settings.selectedAccountId ? 'selected' : ''}">
      <div class="account-card-top">
        <img class="account-avatar" src="${skinHeadUrl(account, 96)}" alt="" />
        <div><h3>${escapeHtml(account.name)}</h3><p>${escapeHtml(account.uuid)}</p></div>
      </div>
      <div class="account-actions">
        <button class="secondary-btn select-account" data-id="${escapeHtml(account.id)}">${account.id === settings.selectedAccountId ? 'Selected' : 'Use account'}</button>
        <button class="danger-btn remove-account" data-id="${escapeHtml(account.id)}">Remove</button>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.select-account').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await window.launcher.selectAccount(button.dataset.id);
        settings.selectedAccountId = button.dataset.id;
        cosmeticsProfile = null;
        cosmeticsAccountId = null;
        renderAllAccountUI();
      } catch (error) {
        showToast(error.message);
      }
    });
  });

  list.querySelectorAll('.open-cosmetics').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        if (settings.selectedAccountId !== button.dataset.id) {
          await window.launcher.selectAccount(button.dataset.id);
          settings.selectedAccountId = button.dataset.id;
          cosmeticsProfile = null;
          cosmeticsAccountId = null;
          renderAllAccountUI();
        }
        showView('cosmetics');
      } catch (error) {
        showToast(error.message);
      }
    });
  });

  list.querySelectorAll('.remove-account').forEach((button) => {
    button.addEventListener('click', async () => {
      const account = settings.accounts.find((a) => a.id === button.dataset.id);
      if (!window.confirm(`Remove ${account?.name || 'this account'} from SpectorClient?`)) return;
      try {
        settings = await window.launcher.removeAccount(button.dataset.id);
        cosmeticsProfile = null;
        cosmeticsAccountId = null;
        resetCosmeticsSkinSelection();
        renderAllAccountUI();
      } catch (error) {
        showToast(error.message);
      }
    });
  });
}

// In the Skins page, the large preview switches from the equipped skin to
// the selected (unsaved) PNG. It never uploads until Apply skin is clicked.
function syncCosmeticsPreview(account) {
  if (!account || !$('view-cosmetics')?.classList.contains('active')) return;
  const pending = Boolean(skinChangeState.filePath && skinChangeState.accountId === account.id);
  const key = pending
    ? `${account.id}:pending:${skinChangeState.filePath}:${skinChangeState.variant}`
    : `${account.id}:current:${account.skinChangedAt || ''}`;
  if (key === cosmeticsPreviewKey) return;
  cosmeticsPreviewKey = key;
  const serial = ++cosmeticsPreviewSerial;
  const fallback = $('cosmeticsCurrentSkin');
  const canvas = $('cosmeticsViewerCanvas');
  if (!canvas || !fallback) return;
  fallback.classList.remove('hidden');
  canvas.classList.add('hidden');
  if (pending) {
    fallback.src = skinChangeState.dataUrl || skinBodyUrl(account);
    fallback.alt = 'Selected skin texture (not applied yet)';
  } else {
    fallback.src = skinBodyUrl(account);
    fallback.alt = 'Current Minecraft skin';
  }

  const lib = globalThis.skinview3d;
  if (!lib?.SkinViewer) {
    $('cosmeticsPreviewCaption').textContent = pending
      ? 'PNG selected · Click Apply skin to save it'
      : 'Your currently equipped Minecraft skin';
    return;
  }

  try {
    if (!cosmeticsSkinViewer) {
      cosmeticsSkinViewer = new lib.SkinViewer({ canvas, width: 290, height: 315, alpha: true, renderPaused: true, pixelRatio: 1 });
      cosmeticsSkinViewer.controls.enableRotate = true;
      cosmeticsSkinViewer.controls.enablePan = false;
      cosmeticsSkinViewer.controls.enableZoom = false;
      cosmeticsSkinViewer.zoom = 0.84;
      cosmeticsSkinViewer.fov = 55;
      cosmeticsSkinViewer.renderer.setClearColor(0x000000, 0);
      const viewer = cosmeticsSkinViewer;
      viewer.controls.addEventListener('change', () => { if (!viewer.disposed) viewer.render(); });
    }
  } catch (error) {
    console.warn('Skins: 3D preview unavailable:', error);
    return;
  }

  void (async () => {
    try {
      const texture = pending ? skinChangeState.dataUrl : await window.launcher.getSkinData(account.id);
      if (serial !== cosmeticsPreviewSerial || !texture) return;
      const variant = pending ? skinChangeState.variant : (account.skinVariant || 'classic');
      await cosmeticsSkinViewer.loadSkin(texture, { model: variant === 'slim' ? 'slim' : 'default' });
      if (serial !== cosmeticsPreviewSerial || !$('view-cosmetics')?.classList.contains('active')) return;
      cosmeticsSkinViewer.render();
      canvas.classList.remove('hidden');
      fallback.classList.add('hidden');
      $('cosmeticsPreviewCaption').textContent = pending
        ? 'Unsaved preview · Drag to rotate'
        : 'Your currently equipped skin · Drag to rotate';
    } catch (error) {
      if (serial !== cosmeticsPreviewSerial) return;
      console.warn('Skins: showing fallback preview:', error);
      fallback.classList.remove('hidden');
      canvas.classList.add('hidden');
      $('cosmeticsPreviewCaption').textContent = pending
        ? 'Selected skin texture · Not applied yet'
        : 'Your currently equipped Minecraft skin';
    }
  })();
}

function updateCosmeticsSkinControls() {
  const account = selectedAccount();
  const pending = Boolean(account && skinChangeState.filePath && skinChangeState.accountId === account.id);
  const isClassic = skinChangeState.variant !== 'slim';
  document.querySelectorAll('[data-cosmetic-skin-variant]').forEach((item) => {
    const active = item.dataset.cosmeticSkinVariant === (isClassic ? 'classic' : 'slim');
    item.classList.toggle('active', active);
    item.disabled = !pending;
    item.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  if ($('applyCosmeticsSkinBtn')) $('applyCosmeticsSkinBtn').disabled = !pending;
  if ($('cancelCosmeticsSkinBtn')) $('cancelCosmeticsSkinBtn').classList.toggle('hidden', !pending);
  if ($('cosmeticsSkinStatus')) {
    $('cosmeticsSkinStatus').textContent = pending
      ? `Ready to apply · ${isClassic ? 'Classic (Steve)' : 'Slim (Alex)'} arms · Nothing has changed yet.`
      : 'Choose a PNG above to enable Apply skin.';
    $('cosmeticsSkinStatus').classList.toggle('ready', pending);
  }
  if ($('cosmeticsSkinFile')) $('cosmeticsSkinFile').classList.toggle('selected', pending);
  if ($('cosmeticsPreviewBadge')) {
    $('cosmeticsPreviewBadge').textContent = pending ? 'UNSAVED PREVIEW' : 'CURRENT SKIN';
    $('cosmeticsPreviewBadge').classList.toggle('pending', pending);
  }
  if ($('cosmeticsPreviewCaption')) $('cosmeticsPreviewCaption').textContent = pending
    ? 'Unsaved preview · Click Apply skin to save'
    : 'Your currently equipped Minecraft skin';
}

function resetCosmeticsSkinSelection() {
  skinChangeState = { accountId: null, filePath: null, dataUrl: null, variant: 'classic' };
  const preview = $('cosmeticsSkinUploadPreview');
  const placeholder = $('cosmeticsSkinUploadPlaceholder');
  if (preview) {
    preview.removeAttribute('src');
    preview.classList.add('hidden');
  }
  if (placeholder) placeholder.classList.remove('hidden');
  if ($('cosmeticsSkinFileName')) $('cosmeticsSkinFileName').textContent = 'No file selected';
  if ($('cosmeticsSkinFileMeta')) $('cosmeticsSkinFileMeta').textContent = 'Click here to pick your skin PNG';
  cosmeticsPreviewKey = '';
  ++cosmeticsPreviewSerial;
  updateCosmeticsSkinControls();
  if (selectedAccount()) syncCosmeticsPreview(selectedAccount());
}

function capePreviewMarkup(cape, extraClass = '') {
  const url = escapeHtml(cape?.url || '');
  return `<div class="cape-texture-preview ${extraClass}"><img src="${url}" alt="${escapeHtml(cape?.alias || 'Minecraft cape')} preview" /></div>`;
}

function renderCosmetics() {
  const account = selectedAccount();
  const signedOut = $('cosmeticsSignedOut');
  const content = $('cosmeticsContent');
  if (!signedOut || !content) return;

  if (!account) {
    signedOut.classList.remove('hidden');
    content.classList.add('hidden');
    ++cosmeticsPreviewSerial;
    cosmeticsPreviewKey = '';
    return;
  }
  if (skinChangeState.filePath && skinChangeState.accountId !== account.id) resetCosmeticsSkinSelection();

  signedOut.classList.add('hidden');
  content.classList.remove('hidden');
  $('cosmeticsAccountAvatar').src = skinHeadUrl(account, 96);
  $('cosmeticsAccountName').textContent = account.name || 'Minecraft Player';
  $('cosmeticsAccountUuid').textContent = account.uuid || '';
  updateCosmeticsSkinControls();
  syncCosmeticsPreview(account);

  const activeSkin = cosmeticsProfile?.skins?.find((skin) => String(skin.state || '').toUpperCase() === 'ACTIVE') || cosmeticsProfile?.skins?.[0];
  const variant = String(activeSkin?.variant || account.skinVariant || 'classic').toUpperCase();
  const selectedVariant = skinChangeState.filePath && skinChangeState.accountId === account.id ? skinChangeState.variant.toUpperCase() : null;
  $('cosmeticsSkinModelBadge').textContent = selectedVariant ? `PREVIEW · ${selectedVariant}` : (variant === 'SLIM' ? 'SLIM · ALEX ARMS' : 'CLASSIC · STEVE ARMS');

  const capeGrid = $('capeGrid');
  if (cosmeticsLoading) {
    capeGrid.innerHTML = '<div class="cosmetics-loading">Loading owned capes…</div>';
    $('disableCapeBtn').disabled = true;
    $('activeCapeSummary').classList.add('hidden');
    return;
  }

  const capes = Array.isArray(cosmeticsProfile?.capes) ? cosmeticsProfile.capes : [];
  const activeCape = capes.find((cape) => String(cape.state || '').toUpperCase() === 'ACTIVE') || null;
  $('disableCapeBtn').disabled = !activeCape;

  const summary = $('activeCapeSummary');
  if (activeCape) {
    summary.innerHTML = `${capePreviewMarkup(activeCape, 'small')}<div><small>ACTIVE CAPE</small><b>${escapeHtml(activeCape.alias || 'Minecraft Cape')}</b><span>Currently visible on your Minecraft Java profile.</span></div>`;
    summary.classList.remove('hidden');
  } else {
    summary.innerHTML = '<div class="cosmetics-no-cape-icon" aria-hidden="true">—</div><div><small>ACTIVE CAPE</small><b>No cape equipped</b><span>Choose one of your owned capes below, if available.</span></div>';
    summary.classList.remove('hidden');
  }

  if (!capes.length) {
    capeGrid.innerHTML = '<div class="cosmetics-empty-capes"><b>No capes owned</b><span>This Minecraft account does not currently have any Java Edition capes available to equip.</span></div>';
    return;
  }

  capeGrid.innerHTML = capes.map((cape) => {
    const active = String(cape.state || '').toUpperCase() === 'ACTIVE';
    return `<button class="cape-card ${active ? 'active' : ''}" type="button" data-cape-id="${escapeHtml(cape.id || '')}" ${active ? 'aria-current="true"' : ''}>
      ${capePreviewMarkup(cape)}
      <div class="cape-card-copy"><b>${escapeHtml(cape.alias || 'Minecraft Cape')}</b><span>${active ? 'Equipped to this account' : 'Owned · Click to equip'}</span></div>
      <em>${active ? 'Equipped ✓' : 'Equip cape'}</em>
    </button>`;
  }).join('');

  capeGrid.querySelectorAll('[data-cape-id]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (button.classList.contains('active')) return;
      const capeId = button.dataset.capeId;
      const cape = capes.find((entry) => String(entry.id) === String(capeId));
      button.disabled = true;
      const original = button.querySelector('em')?.textContent || 'Use';
      if (button.querySelector('em')) button.querySelector('em').textContent = 'Applying…';
      try {
        const result = await window.launcher.applyCape(account.id, capeId);
        if (result?.account) settings.accounts = settings.accounts.map((entry) => entry.id === result.account.id ? result.account : entry);
        cosmeticsProfile = result?.profile || cosmeticsProfile;
        cosmeticsAccountId = account.id;
        renderAllAccountUI();
        playUiSound('success');
        showToast(`${cape?.alias || 'Cape'} equipped.`, 3600);
      } catch (error) {
        button.disabled = false;
        if (button.querySelector('em')) button.querySelector('em').textContent = original;
        playUiSound('error');
        showToast(error.message, 5200);
      }
    });
  });
}

async function refreshCosmetics() {
  const account = selectedAccount();
  if (!account) {
    cosmeticsProfile = null;
    cosmeticsAccountId = null;
    cosmeticsLoading = false;
    renderCosmetics();
    return;
  }
  cosmeticsLoading = true;
  renderCosmetics();
  try {
    const result = await window.launcher.getCosmetics(account.id);
    if (selectedAccount()?.id !== account.id) return;
    cosmeticsProfile = result?.profile || null;
    cosmeticsAccountId = account.id;
    if (result?.account) settings.accounts = settings.accounts.map((entry) => entry.id === result.account.id ? result.account : entry);
  } finally {
    cosmeticsLoading = false;
    renderAllAccountUI();
  }
}

function renderAllAccountUI() {
  renderTopAccount();
  if ($('homeAccountName')) $('homeAccountName').textContent = selectedAccount()?.name || 'No account selected';
  renderAccounts();
  renderAccountDropdown();
  // Keep the Play-screen character live when accounts change; the old Skins management page stays hidden.
  void renderPlayer().catch((error) => console.warn('Could not render player preview:', error));
  updatePlayState();
  void syncSocialConnection(false);
}

const THEME_NAMES = { classic: 'Classic', 'classic-pink': 'Classic Pink', crimson: 'Crimson', prince: 'Prince' };

function normalizeTheme(value) {
  return 'classic';
}

function applyTheme(themeValue = settings?.theme) {
  const theme = normalizeTheme(themeValue);
  document.documentElement.dataset.theme = theme;

  if ($('themeNameValue')) $('themeNameValue').textContent = THEME_NAMES[theme];
  document.querySelectorAll('[data-theme-option]').forEach((button) => {
    const selected = button.dataset.themeOption === theme;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-checked', selected ? 'true' : 'false');
  });

  return theme;
}

function applyAppearanceSettings() {
  const animations = settings?.animationsEnabled !== false;
  applyTheme(settings?.theme);
  // v1.4.2+: the launcher is intentionally 100% opaque.
  document.documentElement.style.setProperty('--background-opacity', '1');
  document.body.classList.remove('full-transparency');
  document.body.classList.toggle('no-animations', !animations);
  if ($('animationsEnabled')) $('animationsEnabled').checked = animations;
  syncSoundUi();
  if ($('hoverSounds')) $('hoverSounds').checked = settings?.hoverSounds !== false;
  window.spectorVisuals?.apply(settings);
}

function syncScaleUi(scale) {
  const value = Math.round((Number(scale) || 1) * 100);
  if ($('uiScale')) $('uiScale').value = String(value);
  if ($('uiScaleValue')) $('uiScaleValue').textContent = `${value}%`;
}

function fillSettings() {
  ['minRamGb', 'maxRamGb', 'java25Path', 'java21Path', 'java8Path', 'width', 'height'].forEach((id) => {
    $(id).value = settings?.[id] ?? '';
  });
  $('fullscreen').checked = Boolean(settings?.fullscreen);
  $('closeLauncherOnStart').checked = Boolean(settings?.closeLauncherOnStart);
  $('serverAddress').value = settings?.serverAddress || '';
  $('gameDirectory').textContent = clientInfo?.gameDirectory || settings?.gameDirectory || 'SpectorClient data';
  syncScaleUi(settings?.uiScale || 1);
  applyAppearanceSettings();
  renderSelectedVersionUI();
}

function renderPlatformPaths() {
  const versions = Array.isArray(clientInfo?.supportedVersions) ? clientInfo.supportedVersions : [];
  const byVersion = Object.fromEntries(versions.map((entry) => [String(entry.gameVersion || ''), entry]));
  const path26 = byVersion['26.2']?.modsDirectory || 'SpectorClient data/instances/26.2/mods';
  const path263 = byVersion['26.3']?.modsDirectory || 'SpectorClient data/instances/26.3/mods';
  const path12111 = byVersion['1.21.11']?.modsDirectory || 'SpectorClient data/instances/1.21.11/mods';
  const path189 = byVersion['1.8.9']?.modsDirectory || 'SpectorClient data/instances/1.8.9/mods';
  if ($('versionModsPath26')) $('versionModsPath26').textContent = path26;
  if ($('versionModsPath263')) $('versionModsPath263').textContent = path263;
  if ($('versionModsPath12111')) $('versionModsPath12111').textContent = path12111;
  if ($('versionModsPath189')) $('versionModsPath189').textContent = path189;
  if ($('modChooserPath26')) $('modChooserPath26').textContent = 'Fabric • Minecraft 26.2';
  if ($('modChooserPath263')) $('modChooserPath263').textContent = 'Fabric • Minecraft 26.3';
  if ($('modChooserPath12111')) $('modChooserPath12111').textContent = 'Fabric • Minecraft 1.21.11';
  if ($('modChooserPath189')) $('modChooserPath189').textContent = 'Forge • Minecraft 1.8.9';
}

function collectSettings() {
  return {
    ...settings,
    ...window.spectorVisuals.preferences(),
    hoverSounds: $('hoverSounds').checked,
    selectedGameVersion: selectedGameVersion(),
    minRamGb: Number($('minRamGb').value),
    maxRamGb: Number($('maxRamGb').value),
    java25Path: $('java25Path').value.trim(),
    java21Path: $('java21Path').value.trim(),
    java8Path: $('java8Path').value.trim(),
    width: Number($('width').value),
    height: Number($('height').value),
    fullscreen: $('fullscreen').checked,
    closeLauncherOnStart: $('closeLauncherOnStart').checked,
    logsPopout: true,
    serverAddress: $('serverAddress').value.trim(),
    uiScale: Number($('uiScale').value) / 100,
    animationsEnabled: $('animationsEnabled').checked,
    soundsEnabled: $('soundsEnabled').checked,
    soundVolume: Number($('soundVolume').value),
    theme: normalizeTheme(settings?.theme)
  };
}

function updatePlayState() {
  const account = selectedAccount();
  const button = $('playBtn');
  const icon = button.querySelector('.play-icon');
  const label = button.querySelector('b');
  const selectedVersion = selectedGameVersion();
  const displayVersion = gameRunning ? (runningGameVersion || selectedVersion) : selectedVersion;

  button.classList.toggle('stop-state', gameRunning || stoppingGame);
  button.classList.toggle('signed-out', !account && !gameRunning && !launching);

  if (gameRunning) {
    button.disabled = stoppingGame;
    icon.textContent = '■';
    label.textContent = stoppingGame ? 'STOPPING…' : 'STOP';
    $('playSubtext').textContent = stoppingGame
      ? 'Closing Minecraft…'
      : `Minecraft ${displayVersion} is running${account ? ` • ${account.name}` : ''}`;
    return;
  }

  button.disabled = launching;
  icon.textContent = !account ? '' : launching ? '…' : '▶';
  label.textContent = !account ? 'SIGN IN' : launching ? 'STARTING…' : 'PLAY';
  button.setAttribute('aria-label', !account ? 'Sign in with Microsoft to play' : 'Launch or stop Minecraft');
  $('playSubtext').textContent = account
    ? (launching ? `Preparing Minecraft ${displayVersion}…` : `Minecraft ${displayVersion} • ${account.name}`)
    : 'Sign in with Microsoft to play';
}

async function saveSettings(showStatus = true) {
  const next = collectSettings();
  if (!Number.isFinite(next.minRamGb) || !Number.isFinite(next.maxRamGb)) throw new Error('RAM values must be numbers.');
  if (next.maxRamGb < next.minRamGb) throw new Error('Maximum RAM must be at least the minimum RAM.');
  settings = await window.launcher.saveSettings(next);
  applyAppearanceSettings();
  syncScaleUi(settings.uiScale || 1);
  renderAllAccountUI();
  renderSelectedVersionUI();
  if (showStatus) showToast('Settings saved.');
}


async function startAddAccount() {
  try {
    $('accountDropdown').classList.add('hidden');
    $('authModal').classList.remove('hidden');
    $('authMessage').textContent = 'Starting Microsoft sign-in…';
    $('authCode').classList.add('hidden');
    $('openAuthLinkBtn').classList.add('hidden');
    await window.launcher.addAccount();
    settings = await window.launcher.getSettings();
    cosmeticsProfile = null;
    cosmeticsAccountId = null;
    resetCosmeticsSkinSelection();
    renderAllAccountUI();
    $('authModal').classList.add('hidden');
    showToast(`Signed in as ${selectedAccount()?.name || 'Microsoft account'}.`);
  } catch (error) {
    $('authMessage').textContent = error.message;
  }
}

function setModTab(tab) {
  if (!modsTargetVersion) return;
  activeModTab = tab === 'installed' ? 'installed' : 'install';
  document.querySelectorAll('[data-mod-tab]').forEach((button) => {
    const active = button.dataset.modTab === activeModTab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-mod-panel]').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.modPanel === activeModTab);
  });

  if (activeModTab === 'installed') {
    refreshInstalledMods();
  } else if (!modBrowseLoaded) {
    modBrowseLoaded = true;
    searchMods('');
  }
}

function installedProjectIds() {
  return installedProjectKeys();
}

async function refreshModStatuses(projectIds) {
  const ids = [...new Set((projectIds || []).filter(Boolean))];
  if (!ids.length || !modsTargetVersion) return;
  try {
    const latest = await window.launcher.getContentStatuses(modsTargetVersion, activeContentType, contentProvider, ids);
    modStatuses = { ...modStatuses, ...(latest || {}) };
  } catch (error) {
    console.warn(`Could not check ${providerName()} content update status:`, error);
  }
}

function isBuiltInContentItem(item) {
  if (activeContentType !== 'mods' || !item) return false;
  // Use the core-file classification returned by main.js for installed mods.
  if (item.core || item.builtIn) return true;
  const source = item.source || contentProvider;
  const projectId = String(item.projectId || '');
  const slug = String(item.slug || item.projectSlug || '').toLowerCase();
  // Fabric API ships with the selected SpectorClient version, even before the
  // first launch or before a background install finishes.
  if (slug === 'fabric-api' || (source === 'modrinth' && projectId === 'fabric-api')) return true;
  // Search results can be cross-referenced with core files in Installed.
  if (projectId && installedMods.some((mod) => mod.core && mod.projectId === projectId && (mod.source || 'modrinth') === source)) return true;
  // SpectorClient is managed by the launcher, not the mod browser.
  if (slug === 'spectorclient' && installedMods.some((mod) => mod.core && /^spectorclient(?:-|\.)/i.test(mod.filename || ''))) return true;
  return false;
}

function updateButtonForInstalledMod(mod) {
  if (isBuiltInContentItem(mod)) return '<span class="core-pill built-in-status">Built-In</span>';
  if (!mod.projectId || (mod.source || 'modrinth') !== contentProvider) return '';
  const status = modStatuses[mod.projectId];
  if (status && !status.error && status.installed && !status.updateAvailable) {
    return `<button class="update-mod-btn is-installed" disabled>Installed</button>`;
  }
  const label = status?.updateAvailable ? 'Update' : 'Update';
  return `<button class="update-mod-btn" data-project-id="${escapeHtml(mod.projectId)}" data-title="${escapeHtml(mod.title)}">${label}</button>`;
}

function renderInstalledMods() {
  const host = $('installedMods');
  const meta = contentUi();
  $('installedCount').textContent = `${installedMods.length} ${meta.singular}${installedMods.length === 1 ? '' : 's'}`;
  const tabCount = $('installedTabCount');
  if (tabCount) tabCount.textContent = String(installedMods.length);
  if (!installedMods.length) {
    const extra = activeContentType === 'mods' ? ' Core client files will appear after your first launch.' : '';
    host.innerHTML = `<div class="empty-state"><div><b>No ${escapeHtml(meta.label.toLowerCase())} installed yet</b><span>Install content from Modrinth or CurseForge.${extra}</span></div></div>`;
    return;
  }

  host.innerHTML = installedMods.map((item) => {
    const icon = item.iconUrl
      ? `<img class="mod-icon" src="${escapeHtml(item.iconUrl)}" alt="" />`
      : `<div class="mod-icon">${escapeHtml((item.title || item.filename).slice(0, 1).toUpperCase())}</div>`;
    const tags = `${item.core ? '<span class="core-pill">CORE</span>' : ''}${item.dependency ? '<span class="dep-pill">DEPENDENCY</span>' : ''}${item.preinstalled && !item.core ? '<span class="dep-pill">PREINSTALLED</span>' : ''}`;
    const detail = [item.versionNumber, item.size ? formatBytes(item.size) : item.directory ? 'Folder' : '', item.filename].filter(Boolean).join(' • ');
    let actions = isBuiltInContentItem(item) ? '<span class="core-pill built-in-status">Built-In</span>' : '';
    if (!isBuiltInContentItem(item)) {
      const update = updateButtonForInstalledMod(item);
      actions = `<div class="installed-mod-actions">${update}<button class="remove-mod-btn" data-filename="${escapeHtml(item.filename)}">Remove</button></div>`;
    }
    return `
      <div class="installed-mod">
        ${icon}
        <div class="installed-mod-copy"><b>${escapeHtml(item.title)}${tags}</b><small>${escapeHtml(detail)}</small></div>
        ${actions}
      </div>`;
  }).join('');

  host.querySelectorAll('.update-mod-btn').forEach((button) => {
    button.addEventListener('click', async () => {
      const projectId = button.dataset.projectId;
      const title = button.dataset.title || contentUi().singular;
      button.disabled = true;
      button.textContent = 'Updating…';
      $('modManagerStatus').textContent = `Updating ${title} from ${providerName()}…`;
      try {
        const result = await window.launcher.installContent(modsTargetVersion, activeContentType, contentProvider, projectId);
        installedMods = result.items || await window.launcher.listContent(modsTargetVersion, activeContentType);
        await refreshModStatuses(installedMods.filter((item) => item.projectId && (item.source || 'modrinth') === contentProvider).map((item) => item.projectId));
        renderInstalledMods();
        renderSearchResults();
        const label = result.action === 'verified' ? 'already up to date' : 'updated';
        $('modManagerStatus').textContent = `${result.installed?.title || title} ${label}.`;
        showToast(`${result.installed?.title || title} ${label}.`);
      } catch (error) {
        $('modManagerStatus').textContent = `Update failed: ${error.message}`;
        renderInstalledMods();
      }
    });
  });

  host.querySelectorAll('.remove-mod-btn').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!window.confirm(`Remove ${button.dataset.filename}?`)) return;
      button.disabled = true;
      try {
        installedMods = await window.launcher.removeContent(modsTargetVersion, activeContentType, button.dataset.filename);
        renderInstalledMods();
        renderSearchResults();
        $('modManagerStatus').textContent = `${contentUi().singular[0].toUpperCase()}${contentUi().singular.slice(1)} removed.`;
      } catch (error) {
        $('modManagerStatus').textContent = error.message;
        button.disabled = false;
      }
    });
  });
}

async function refreshInstalledMods() {
  if (!modsTargetVersion) return;
  try {
    installedMods = await window.launcher.listContent(modsTargetVersion, activeContentType);
    await refreshModStatuses(installedMods.filter((item) => item.projectId && (item.source || 'modrinth') === contentProvider && !item.core).map((item) => item.projectId));
    renderInstalledMods();
    renderSearchResults();
  } catch (error) {
    $('installedMods').innerHTML = `<div class="empty-state"><div><b>Could not read the ${escapeHtml(contentUi().folderName)} folder</b><span>${escapeHtml(error.message)}</span></div></div>`;
  }
}

document.addEventListener('spector-content-updated', () => {
  if (modsTargetVersion) void refreshInstalledMods();
});

function buildPageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current - 2, current - 1, current, current + 1, current + 2]);
  return [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
}

function renderModPagination() {
  const host = $('modPagination');
  if (!host) return;
  if (modSearchTotalPages <= 1 || !modSearchTotal) {
    host.classList.add('hidden');
    host.innerHTML = '';
    return;
  }

  const pages = buildPageNumbers(modSearchPage, modSearchTotalPages);
  let previousPage = 0;
  const pageButtons = pages.map((page) => {
    const gap = previousPage && page - previousPage > 1 ? '<span class="page-gap">…</span>' : '';
    previousPage = page;
    return `${gap}<button class="mod-page-number${page === modSearchPage ? ' active' : ''}" data-page="${page}" ${page === modSearchPage ? 'disabled' : ''}>${page}</button>`;
  }).join('');

  host.innerHTML = `
    <button class="mod-page-nav" data-page="${modSearchPage - 1}" ${modSearchPage <= 1 ? 'disabled' : ''}>‹ Prev</button>
    <div class="mod-page-numbers">${pageButtons}</div>
    <span class="mod-page-summary">Page ${modSearchPage} of ${modSearchTotalPages}</span>
    <button class="mod-page-nav" data-page="${modSearchPage + 1}" ${modSearchPage >= modSearchTotalPages ? 'disabled' : ''}>Next ›</button>`;
  host.classList.remove('hidden');

  host.querySelectorAll('button[data-page]:not(:disabled)').forEach((button) => {
    button.addEventListener('click', () => searchMods(modSearchQuery, Number(button.dataset.page) || 1, false));
  });
}

function renderSearchResults() {
  const host = $('modSearchResults');
  const meta = contentUi();
  if (!lastSearchResults.length) {
    host.innerHTML = `<div class="empty-state compact-empty"><div><b>No results on this page</b><span>Try another search or page.</span></div></div>`;
    renderModPagination();
    return;
  }

  const installed = installedProjectKeys();
  const hasFabricApi = activeContentType === 'mods' && installedMods.some((item) => item.filename.toLowerCase().startsWith('fabric-api-'));

  host.innerHTML = lastSearchResults.map((item) => {
    const source = item.source || contentProvider;
    const key = `${source}:${item.projectId}`;
    const isInstalled = installed.has(key) || (activeContentType === 'mods' && item.slug === 'fabric-api' && hasFabricApi);
    const status = modStatuses[item.projectId];
    const builtIn = isBuiltInContentItem(item);
    const installedCurrent = Boolean(isInstalled && status?.installedVersionId && status?.latestVersionId && status.installedVersionId === status.latestVersionId);
    const actionLabel = builtIn ? 'Built-In' : installedCurrent ? 'Installed' : isInstalled ? 'Update' : 'Install';
    const actionClass = builtIn ? ' is-installed is-built-in' : installedCurrent ? ' is-installed' : isInstalled ? ' is-update' : '';
    const icon = item.iconUrl
      ? `<img class="mod-icon" src="${escapeHtml(item.iconUrl)}" alt="" />`
      : `<div class="mod-icon">${escapeHtml(item.title.slice(0, 1).toUpperCase())}</div>`;
    return `
      <article class="mod-card">
        ${icon}
        <div class="mod-card-main">
          <div class="mod-card-title-line"><h4>${escapeHtml(item.title)}</h4><span class="mod-card-author">by ${escapeHtml(item.author)}</span></div>
          <p>${escapeHtml(item.description)}</p>
          <div class="mod-card-foot">
            <span class="content-meta"><span class="downloads">${formatDownloads(item.downloads)} downloads</span></span>
            <div class="mod-actions">
              <button class="mod-page-btn" data-page-url="${escapeHtml(item.pageUrl || '')}">Page</button>
              <button class="install-mod-btn${actionClass}" data-project-id="${escapeHtml(item.projectId)}" data-installed="${isInstalled ? 'true' : 'false'}" ${builtIn || installedCurrent ? 'disabled' : ''}>${actionLabel}</button>
            </div>
          </div>
        </div>
      </article>`;
  }).join('');

  host.querySelectorAll('.mod-page-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const url = button.dataset.pageUrl || '';
      if (/^https:\/\//i.test(url)) window.launcher.openExternal(url);
    });
  });

  host.querySelectorAll('.install-mod-btn').forEach((button) => {
    button.addEventListener('click', async () => {
      const projectId = button.dataset.projectId;
      const item = lastSearchResults.find((entry) => entry.projectId === projectId);
      const wasInstalled = button.dataset.installed === 'true';
      button.disabled = true;
      button.textContent = wasInstalled ? 'Updating…' : 'Installing…';
      $('modManagerStatus').textContent = `${wasInstalled ? 'Updating' : 'Installing'} ${item?.title || meta.singular} from ${providerName()}…`;
      try {
        const result = await window.launcher.installContent(modsTargetVersion, activeContentType, contentProvider, projectId);
        installedMods = result.items || await window.launcher.listContent(modsTargetVersion, activeContentType);
        await refreshModStatuses(installedMods.filter((entry) => entry.projectId && (entry.source || 'modrinth') === contentProvider).map((entry) => entry.projectId));
        renderInstalledMods();
        renderSearchResults();
        const verb = result.action === 'updated' ? 'updated' : result.action === 'verified' ? 'already up to date' : 'installed';
        $('modManagerStatus').textContent = `${result.installed?.title || item?.title || meta.label} ${verb} from ${providerName()}.`;
        showToast(`${result.installed?.title || item?.title || meta.label} ${verb}.`);
      } catch (error) {
        $('modManagerStatus').textContent = `${wasInstalled ? 'Update' : 'Install'} failed: ${error.message}`;
        renderSearchResults();
      }
    });
  });

  renderModPagination();
}

async function searchMods(query = $('modSearchInput').value, page = 1, resetOnQueryChange = true) {
  if (!modsTargetVersion) return;
  const meta = contentUi();
  const q = String(query || '').trim();
  const queryChanged = q !== modSearchQuery;
  if (resetOnQueryChange && queryChanged) page = 1;
  modSearchQuery = q;
  modSearchPage = Math.max(1, Number.parseInt(page, 10) || 1);

  $('modSearchBtn').disabled = true;
  $('modManagerStatus').textContent = q
    ? `Searching ${providerName()} for “${q}” — page ${modSearchPage}…`
    : `Loading popular ${meta.label.toLowerCase()} from ${providerName()} for ${modsTargetVersion} — page ${modSearchPage}…`;
  $('modSearchResults').innerHTML = Array.from({length: 6}, () => '<div class="mod-card skeleton-card" aria-hidden="true"><i></i><div><b></b><span></span><span></span></div></div>').join('') + '<span class="sr-only" role="status">Loading compatible content…</span>'; 
  $('modPagination').classList.add('hidden');
  try {
    const result = await window.launcher.searchContent(modsTargetVersion, activeContentType, contentProvider, q, modSearchPage);
    lastSearchResults = Array.isArray(result) ? result : (result?.items || []);
    modSearchTotal = Array.isArray(result) ? lastSearchResults.length : Number(result?.total || 0);
    modSearchTotalPages = Array.isArray(result) ? 1 : Math.max(1, Number(result?.totalPages || 1));
    modSearchPageSize = Array.isArray(result) ? Math.max(1, lastSearchResults.length) : Math.max(1, Number(result?.pageSize || 24));
    modSearchPage = Array.isArray(result) ? 1 : Math.max(1, Number(result?.page || modSearchPage));
    modStatuses = {};
    await refreshModStatuses(lastSearchResults.map((item) => item.projectId));
    renderSearchResults();
    const startIndex = modSearchTotal ? ((modSearchPage - 1) * modSearchPageSize) + 1 : 0;
    const endIndex = Math.min(modSearchTotal, startIndex + lastSearchResults.length - 1);
    $('modManagerStatus').textContent = modSearchTotal
      ? `Showing ${startIndex}–${endIndex} of ${modSearchTotal} compatible ${meta.label.toLowerCase()} from ${providerName()}.`
      : `No compatible ${meta.label.toLowerCase()} found.`;
  } catch (error) {
    lastSearchResults = [];
    modSearchTotal = 0;
    modSearchTotalPages = 1;
    $('modSearchResults').innerHTML = `<div class="empty-state compact-empty"><div><b>${providerName()} search failed</b><span>${escapeHtml(error.message)}</span></div></div>`;
    $('modPagination').classList.add('hidden');
    $('modManagerStatus').textContent = error.message;
  } finally {
    $('modSearchBtn').disabled = false;
  }
}

// Global subtle UI feedback. Hover is throttled so moving across a dense mod list
// never becomes noisy. More important actions get distinct cues.
document.addEventListener('mouseover', (event) => {
  const target = event.target.closest('button, .account-switcher, .rail-btn');
  if (!target || target.disabled || target.contains(event.relatedTarget)) return;
  const now = performance.now();
  if (now - lastHoverSoundAt < 75) return;
  lastHoverSoundAt = now;
  playUiSound('hover');
});

document.addEventListener('click', (event) => {
  const target = event.target.closest('button, .account-switcher');
  if (!target || target.disabled) return;
  if (target.id === 'playBtn') {
    playUiSound(gameRunning ? 'stop' : 'play');
    return;
  }
  if (target.matches('[data-theme-option]')) return; // dedicated theme cue above
  if (target.matches('.install-mod-btn, .update-mod-btn')) {
    playUiSound('install');
    return;
  }
  if (target.matches('.remove-mod-btn')) {
    playUiSound('stop');
    return;
  }
  playUiSound('click');
});

// Top account switcher
$('accountSwitcher').addEventListener('click', (event) => {
  event.stopPropagation();
  renderAccountDropdown();
  $('accountDropdown').classList.toggle('hidden');
});

document.addEventListener('click', (event) => {
  if (!event.target.closest('.account-switch-wrap')) $('accountDropdown').classList.add('hidden');
});

// v1.6.45 — responsive Satellite drawer and optional expanded conversation.
function closeResponsiveSocialPanel() { window.spectorVisuals.setFriendsOpen(false); }
function toggleResponsiveSocialPanel(force) { window.spectorVisuals.setFriendsOpen(force); }
$('friendsPanelToggle')?.addEventListener('click', () => toggleResponsiveSocialPanel());
$('socialRailCloseBtn')?.addEventListener('click', closeResponsiveSocialPanel);
$('socialRailBackdrop')?.addEventListener('click', closeResponsiveSocialPanel);
$('socialChatExpandBtn')?.addEventListener('click', () => {
  const expanded = document.querySelector('.app-shell')?.classList.toggle('chat-expanded');
  $('socialChatExpandBtn').setAttribute('aria-pressed', String(Boolean(expanded)));
  $('socialChatExpandBtn').title = expanded ? 'Restore conversation size' : 'Expand conversation';
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.defaultPrevented && matchMedia('(max-width: 1050px)').matches) closeResponsiveSocialPanel();
});

// Window controls
$('minimizeBtn').addEventListener('click', () => window.launcher.windowControl('minimize'));
$('maximizeBtn').addEventListener('click', () => window.launcher.windowControl('maximize'));
$('closeBtn').addEventListener('click', () => window.launcher.windowControl('close'));
window.launcher.onWindowMaximized((maximized) => { $('maximizeBtn').textContent = maximized ? '❐' : '□'; });
window.launcher.onUiScale((data) => {
  if (!settings) return;
  const preferred = Number(data.preferredScale ?? data.scale) || 1;
  settings.uiScale = preferred;
  syncScaleUi(preferred);

  if (data.autoFitted) {
    showToast(`Auto-fit: ${data.percent}% (preferred ${data.preferredPercent}%)`, 1300);
  } else {
    showToast(`Launcher scale: ${data.percent}%`, 1100);
  }
});

// v1.6.60: dropdowns on the Play version button and Mods Change version button.
for (const [kind, { triggerId }] of Object.entries(versionMenuConfig)) {
  $(triggerId).addEventListener('click', (event) => {
    event.stopPropagation();
    toggleVersionDropdown(kind);
  });
}
for (const [kind, { menuId }] of Object.entries(versionMenuConfig)) {
  $(menuId).addEventListener('click', (event) => {
    const option = event.target.closest('[data-dropdown-version]');
    if (!option) return;
    event.stopPropagation();
    void applyVersionDropdownSelection(kind, option.dataset.dropdownVersion);
  });
}
document.addEventListener('click', (event) => {
  if (!event.target.closest('.version-picker-wrap')) closeVersionDropdowns();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { closeVersionDropdowns(true); return; }
  for (const [kind, { triggerId, menuId }] of Object.entries(versionMenuConfig)) {
    const trigger = $(triggerId);
    const menu = $(menuId);
    if (!trigger || !menu) continue;
    const focused = document.activeElement;
    const inPicker = trigger === focused || menu.contains(focused);
    if (!inPicker) continue;
    if (!versionMenuOpen(kind) && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      toggleVersionDropdown(kind, true);
      const options = [...menu.querySelectorAll('[data-dropdown-version]')];
      (event.key === 'ArrowUp' ? options.at(-1) : options[0])?.focus();
      return;
    }
    if (!versionMenuOpen(kind)) continue;
    const options = [...menu.querySelectorAll('[data-dropdown-version]')];
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      let index = options.indexOf(focused);
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = options.length - 1;
      else index = (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options[index]?.focus();
      return;
    }
  }
});

$('playBtn').addEventListener('click', async () => {
  if (!gameRunning && !selectedAccount()) {
    await startAddAccount();
    return;
  }
  if (gameRunning) {
    try {
      stoppingGame = true;
      updatePlayState();
      $('status').textContent = 'Stopping SpectorClient…';
      await window.launcher.stopGame();
    } catch (error) {
      stoppingGame = false;
      $('status').textContent = `Stop failed: ${error.message}`;
      updatePlayState();
    }
    return;
  }

  try {
    await saveSettings(false);
    launching = true;
    updatePlayState();
    $('status').textContent = 'Preparing SpectorClient…';
    await window.launcher.launchGame(collectSettings());
  } catch (error) {
    $('status').textContent = `Launch failed: ${error.message}`;
    launching = false;
    gameRunning = false;
    stoppingGame = false;
    updatePlayState();
  }
});

// Accounts
$('addAccountBtn').addEventListener('click', startAddAccount);
$('closeAuthModalBtn').addEventListener('click', () => $('authModal').classList.add('hidden'));
$('openAuthLinkBtn').addEventListener('click', () => currentAuthUrl && window.launcher.openExternal(currentAuthUrl));

// Mods
document.querySelectorAll('[data-mod-tab]').forEach((button) => {
  button.addEventListener('click', () => setModTab(button.dataset.modTab));
});
$('openModsFolderBtn').addEventListener('click', () => modsTargetVersion && window.launcher.openContentFolder(modsTargetVersion, activeContentType));
$('refreshModsBtn').addEventListener('click', refreshInstalledMods);
$('modSearchBtn').addEventListener('click', () => searchMods($('modSearchInput').value, 1));
$('modSearchInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') searchMods($('modSearchInput').value, 1);
});

$('contentTypeButton').addEventListener('click', (event) => {
  event.stopPropagation();
  const open = $('contentTypeMenu').classList.contains('hidden');
  setContentTypeMenuOpen(open);
});
document.querySelectorAll('[data-content-type-shortcut]').forEach((button) => {
  button.addEventListener('click', async () => {
    try { await setActiveContentType(button.dataset.contentTypeShortcut); }
    catch (error) { showToast(`Could not change content type: ${error.message}`); }
  });
});
document.querySelectorAll('[data-content-type-option]').forEach((button) => {
  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    try {
      await setActiveContentType(button.dataset.contentTypeOption);
    } catch (error) {
      showToast(`Could not switch content type: ${error.message}`);
    }
  });
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('#contentTypePicker')) setContentTypeMenuOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setContentTypeMenuOpen(false);
});

document.querySelectorAll('[data-content-provider]').forEach((button) => {
  button.addEventListener('click', async () => {
    const next = button.dataset.contentProvider === 'curseforge' ? 'curseforge' : 'modrinth';
    if (next === contentProvider) return;
    contentProvider = next;
    modBrowseLoaded = false;
    modStatuses = {};
    lastSearchResults = [];
    modSearchQuery = '';
    modSearchPage = 1;
    syncContentUiLabels();
    if (modsTargetVersion) {
      $('modSearchInput').placeholder = `Search ${providerName()} for Minecraft ${modsTargetVersion} ${contentUi().label.toLowerCase()}...`;
      await refreshInstalledMods();
      setModTab('install');
    }
  });
});

// Settings / misc
$('saveSettingsBtn').addEventListener('click', async () => {
  try { await saveSettings(); }
  catch (error) { showToast(error.message); }
});
$('animationsEnabled').addEventListener('change', () => {
  settings.animationsEnabled = $('animationsEnabled').checked;
  applyAppearanceSettings();
});

$('hoverSounds').addEventListener('change', () => { settings.hoverSounds = $('hoverSounds').checked; });
$('soundsEnabled').addEventListener('change', () => {
  settings.soundsEnabled = $('soundsEnabled').checked;
  syncSoundUi();
  if (settings.soundsEnabled) playUiSound('success');
});
$('soundVolume').addEventListener('input', () => {
  settings.soundVolume = Number($('soundVolume').value);
  $('soundVolumeValue').textContent = `${$('soundVolume').value}%`;
});
$('soundVolume').addEventListener('change', () => playUiSound('click'));
$('uiScale').addEventListener('input', () => {
  $('uiScaleValue').textContent = `${$('uiScale').value}%`;
});
async function runJavaAction(major, action, button) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = action === 'repair' ? 'Repairing…' : 'Installing…';
  try {
    const result = action === 'repair'
      ? await window.launcher.repairJava(major)
      : await window.launcher.installJava(major);
    playUiSound('success');
    showToast(`Java ${major} ${action === 'repair' ? 'repaired' : 'installed'} and verified.`);
    return result;
  } catch (error) {
    playUiSound('error');
    showToast(error.message, 4800);
    return null;
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

$('chooseJava25Btn').addEventListener('click', async () => {
  const selected = await window.launcher.chooseJava(25);
  if (selected) $('java25Path').value = selected;
});
$('chooseJava21Btn').addEventListener('click', async () => {
  const selected = await window.launcher.chooseJava(21);
  if (selected) $('java21Path').value = selected;
});
$('chooseJava8Btn').addEventListener('click', async () => {
  const selected = await window.launcher.chooseJava(8);
  if (selected) $('java8Path').value = selected;
});
$('installJava25Btn').addEventListener('click', () => runJavaAction(25, 'install', $('installJava25Btn')));
$('repairJava25Btn').addEventListener('click', () => runJavaAction(25, 'repair', $('repairJava25Btn')));
$('installJava21Btn').addEventListener('click', () => runJavaAction(21, 'install', $('installJava21Btn')));
$('repairJava21Btn').addEventListener('click', () => runJavaAction(21, 'repair', $('repairJava21Btn')));
$('installJava8Btn').addEventListener('click', () => runJavaAction(8, 'install', $('installJava8Btn')));
$('repairJava8Btn').addEventListener('click', () => runJavaAction(8, 'repair', $('repairJava8Btn')));
$('changeGameFolderBtn').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const status = $('storageStatus');
  const previous = status.textContent;
  button.disabled = true;
  try {
    status.textContent = 'Choose where to move your files…';
    const moving = await window.launcher.changeGameFolder();
    status.textContent = moving ? 'Restarting to move your files…' : previous;
  } catch (error) {
    status.textContent = error.message;
  } finally { button.disabled = false; }
});
$('openClientFolderBtn').addEventListener('click', () => window.launcher.openClientFolder());
$('openFolderRailBtn').addEventListener('click', () => window.launcher.openClientFolder());
$('clearLogsBtn').addEventListener('click', async () => { await window.launcher.clearLogs(); });

$('cosmeticsSignInBtn').addEventListener('click', () => showView('accounts'));
$('changeCosmeticsAccountBtn').addEventListener('click', () => showView('accounts'));
$('cosmeticsSkinFile').addEventListener('click', () => {
  if (!$('chooseCosmeticsSkinBtn').disabled) $('chooseCosmeticsSkinBtn').click();
});
$('cosmeticsSkinFile').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (!$('chooseCosmeticsSkinBtn').disabled) $('chooseCosmeticsSkinBtn').click();
  }
});
$('cancelCosmeticsSkinBtn').addEventListener('click', () => {
  resetCosmeticsSkinSelection();
  renderCosmetics();
  showToast('Skin preview discarded. Your Minecraft skin was not changed.');
});

document.querySelectorAll('[data-cosmetic-skin-variant]').forEach((button) => {
  button.addEventListener('click', () => {
    if (!skinChangeState.filePath) return;
    skinChangeState.variant = button.dataset.cosmeticSkinVariant === 'slim' ? 'slim' : 'classic';
    $('cosmeticsSkinModelBadge').textContent = `PREVIEW · ${skinChangeState.variant.toUpperCase()}`;
    updateCosmeticsSkinControls();
    syncCosmeticsPreview(selectedAccount());
  });
});

$('chooseCosmeticsSkinBtn').addEventListener('click', async () => {
  const account = selectedAccount();
  if (!account) return showToast('Select a Minecraft account first.');
  const button = $('chooseCosmeticsSkinBtn');
  button.disabled = true;
  $('cosmeticsSkinFile').setAttribute('aria-busy', 'true');
  try {
    const selected = await window.launcher.chooseSkinFile();
    if (!selected) return;
    // The native dialog validates the PNG dimensions and format in main.js.
    if (selectedAccount()?.id !== account.id) return showToast('Account changed. Please select your PNG again.');
    const defaultVariant = String(account.skinVariant || 'classic').toLowerCase() === 'slim' ? 'slim' : 'classic';
    skinChangeState = { accountId: account.id, filePath: selected.filePath, dataUrl: selected.dataUrl, variant: defaultVariant };
    cosmeticsPreviewKey = ''; // Re-selected PNG may have changed while keeping the same path.
    $('cosmeticsSkinUploadPreview').src = selected.dataUrl;
    $('cosmeticsSkinUploadPreview').classList.remove('hidden');
    $('cosmeticsSkinUploadPlaceholder').classList.add('hidden');
    $('cosmeticsSkinFileName').textContent = selected.fileName || 'skin.png';
    $('cosmeticsSkinFileMeta').textContent = `${selected.width} × ${selected.height} PNG · Ready to preview`;
    $('cosmeticsSkinModelBadge').textContent = `PREVIEW · ${defaultVariant.toUpperCase()}`;
    updateCosmeticsSkinControls();
    syncCosmeticsPreview(account);
  } catch (error) {
    playUiSound('error');
    showToast(error.message, 5200);
  } finally {
    button.disabled = false;
    $('cosmeticsSkinFile').removeAttribute('aria-busy');
  }
});

$('applyCosmeticsSkinBtn').addEventListener('click', async () => {
  const account = selectedAccount();
  if (!account || !skinChangeState.filePath) return;
  if (skinChangeState.accountId !== account.id) {
    resetCosmeticsSkinSelection();
    return showToast('The selected account changed. Choose the skin again.');
  }
  const button = $('applyCosmeticsSkinBtn');
  button.disabled = true;
  button.textContent = 'Applying…';
  $('cosmeticsSkinStatus').textContent = 'Uploading your skin to your Minecraft account…';
  try {
    const result = await window.launcher.applySkin(account.id, skinChangeState.filePath, skinChangeState.variant);
    if (result?.account) settings.accounts = settings.accounts.map((entry) => entry.id === result.account.id ? result.account : entry);
    if (result?.profile) cosmeticsProfile = result.profile;
    cosmeticsAccountId = account.id;
    resetCosmeticsSkinSelection();
    renderAllAccountUI();
    playUiSound('success');
    showToast('Minecraft skin updated. Restart Minecraft if it is already running.', 4200);
  } catch (error) {
    playUiSound('error');
    showToast(error.message, 5200);
  } finally {
    button.textContent = 'Apply skin';
    updateCosmeticsSkinControls();
    if (selectedAccount()) syncCosmeticsPreview(selectedAccount());
  }
});

$('disableCapeBtn').addEventListener('click', async () => {
  const account = selectedAccount();
  if (!account) return;
  const button = $('disableCapeBtn');
  button.disabled = true;
  const original = button.textContent;
  button.textContent = 'Removing…';
  try {
    const result = await window.launcher.applyCape(account.id, null);
    if (result?.account) settings.accounts = settings.accounts.map((entry) => entry.id === result.account.id ? result.account : entry);
    cosmeticsProfile = result?.profile || cosmeticsProfile;
    cosmeticsAccountId = account.id;
    renderAllAccountUI();
    playUiSound('success');
    showToast('Cape hidden.');
  } catch (error) {
    playUiSound('error');
    showToast(error.message, 5200);
  } finally {
    button.textContent = original;
    renderCosmetics();
  }
});

$('refreshCosmeticsBtn').addEventListener('click', async () => {
  const button = $('refreshCosmeticsBtn');
  button.disabled = true;
  const original = button.textContent;
  button.textContent = 'Refreshing…';
  try {
    await refreshCosmetics();
    showToast('Minecraft cosmetics refreshed.');
  } catch (error) {
    showToast(error.message, 5200);
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
});

const socialStatusBtn = $('socialStatusBtn');
const socialPresenceMenu = $('socialPresenceMenu');
function setSocialPresenceMenuOpen(open) {
  if (!socialPresenceMenu || !socialStatusBtn) return;
  const nextOpen = Boolean(open) && !socialStatusBtn.disabled;
  socialPresenceMenu.classList.toggle('hidden', !nextOpen);
  socialStatusBtn.setAttribute('aria-expanded', String(nextOpen));
}
socialStatusBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  setSocialPresenceMenuOpen(socialPresenceMenu?.classList.contains('hidden'));
});
document.querySelectorAll('[data-social-presence]').forEach((button) => {
  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    const mode = button.dataset.socialPresence;
    const buttons = [...document.querySelectorAll('[data-social-presence]')];
    buttons.forEach((item) => { item.disabled = true; });
    try {
      const next = await window.launcher.setSocialPresenceMode(mode);
      settings = { ...(settings || {}), socialPresenceMode: mode };
      if (next) socialState = next;
      setSocialPresenceMenuOpen(false);
      renderSocial();
    } catch (error) {
      showToast(error.message || 'Could not change presence.');
    } finally {
      buttons.forEach((item) => { item.disabled = false; });
    }
  });
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('.social-presence-menu-wrap')) setSocialPresenceMenuOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setSocialPresenceMenuOpen(false);
  }
});
document.querySelectorAll('[data-social-tab]').forEach((button) => {
  button.addEventListener('click', () => setSocialTab(button.dataset.socialTab));
});
$('socialSearchForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const query = $('socialSearchInput').value.trim();
  if (!query) {
    socialSearchResults = [];
    renderSocialSearchResults();
    return;
  }
  $('socialSearchResults').innerHTML = '<div class="social-empty-mini">Searching…</div>';
  try {
    const result = await window.launcher.searchSocialUsers(query);
    socialSearchResults = Array.isArray(result.users) ? result.users : [];
    renderSocialSearchResults();
  } catch (error) {
    socialSearchResults = [];
    $('socialSearchResults').innerHTML = `<div class="social-empty-mini">${escapeHtml(error.message)}</div>`;
  }
});
$('socialChatBackBtn').addEventListener('click', closeSocialChat);
$('socialRemoveFriendBtn').addEventListener('click', async () => {
  if (!socialChatUserId) return;
  const friend = socialFriendById(socialChatUserId);
  if (!friend) return;
  if (!window.confirm(`Remove ${friend.username || 'this player'} from your friends?`)) return;
  try {
    await window.launcher.removeFriend(socialChatUserId);
    closeSocialChat();
    showToast('Friend removed.');
  } catch (error) { showToast(error.message); }
});
$('socialMessageForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!socialChatUserId) return;
  const input = $('socialMessageInput');
  const message = input.value.trim();
  if (!message) return;
  input.value = '';
  if (socialTypingSent) {
    socialTypingSent = false;
    window.launcher.setTyping(socialChatUserId, false).catch(() => {});
  }
  try {
    const result = await window.launcher.sendMessage(socialChatUserId, message);
    if (result?.message && !socialMessages.some((entry) => entry.id === result.message.id)) {
      socialMessages.push(result.message);
      if (socialMessages.length > 300) socialMessages.splice(0, socialMessages.length - 300);
      renderSocialMessages();
    }
  } catch (error) {
    input.value = message;
    showToast(error.message);
  }
});
$('socialMessageInput').addEventListener('input', () => {
  if (!socialChatUserId) return;
  if (!socialTypingSent) {
    socialTypingSent = true;
    window.launcher.setTyping(socialChatUserId, true).catch(() => {});
  }
  clearTimeout(socialTypingTimer);
  socialTypingTimer = setTimeout(() => {
    if (socialChatUserId && socialTypingSent) window.launcher.setTyping(socialChatUserId, false).catch(() => {});
    socialTypingSent = false;
  }, 900);
});

window.launcher.onSocialState((next) => {
  if (!next) return;
  socialState = next;
  const account = selectedAccount();
  if (account && next.accountId) socialConnectAccountId = account.id;
  renderSocial();
});
window.launcher.onSocialEvent((packet) => {
  window.spectorVisuals?.socialEvent(packet, socialChatUserId, socialState.me?.id);
  if (!packet?.type) return;
  if (packet.type === 'message.new' && packet.message) {
    const message = packet.message;
    const meId = String(socialState.me?.id || selectedAccount()?.uuid || '');
    const otherId = String(message.from) === meId ? String(message.to) : String(message.from);
    if (socialChatUserId && otherId === String(socialChatUserId)) {
      if (!socialMessages.some((entry) => entry.id === message.id)) {
        socialMessages.push(message);
      if (socialMessages.length > 300) socialMessages.splice(0, socialMessages.length - 300);
        renderSocialMessages();
      }
      if (String(message.to) === meId && (window.spectorVisuals?.isChatVisible() ?? true)) window.launcher.markMessagesRead(socialChatUserId).catch(() => {});
    }
  }
  if (packet.type === 'typing' && socialChatUserId && String(packet.userId) === String(socialChatUserId)) {
    $('socialTyping').classList.toggle('hidden', !packet.typing);
    if (packet.typing) {
      clearTimeout(socialTypingTimer);
      socialTypingTimer = setTimeout(() => $('socialTyping').classList.add('hidden'), 1800);
    }
  }
  if (packet.type === 'friend.removed' && socialChatUserId && String(packet.userId) === String(socialChatUserId)) closeSocialChat();
});

window.launcher.onAuthCode((data) => {
  currentAuthUrl = data.directVerificationUri || data.verificationUri;
  $('authModal').classList.remove('hidden');
  $('authMessage').textContent = data.message || 'Microsoft sign-in opened in your browser. Sign in and continue.';
  if (data.userCode) {
    $('authCode').textContent = data.userCode;
    $('authCode').classList.remove('hidden');
  }
  $('openAuthLinkBtn').textContent = 'Open Microsoft sign-in';
  $('openAuthLinkBtn').classList.remove('hidden');
});

window.launcher.onAuthState((data) => {
  if (data.state === 'complete') {
    $('authMessage').textContent = `Signed in as ${data.account.name}.`;
    playUiSound('success');
  }
  if (data.state === 'error') {
    $('authMessage').textContent = data.message;
    playUiSound('error');
  }
});

window.launcher.onInstallState((data) => {
  // File preparation is intentionally silent on the Home screen.
  // Game state below still surfaces launch failures and running status.
  if (data?.step === 'Error' && $('status')) {
    $('status').textContent = data.message || 'Client setup failed.';
    playUiSound('error');
  }
});

window.launcher.onModInstallState((data) => {
  if (!modsTargetVersion || (data.gameVersion && data.gameVersion !== modsTargetVersion)) return;
  if (data.contentType && data.contentType !== activeContentType) return;
  if (data.provider && data.provider !== contentProvider) return;
  $('modManagerStatus').textContent = data.text || data.state || 'Installing mod…';
});

window.launcher.onGameState((data) => {
  $('status').textContent = data.text || data.state;

  if (data.state !== lastGameSoundState) {
    if (data.state === 'running') playUiSound('success');
    if (data.state === 'error') playUiSound('error');
    if (data.state === 'stopped' && lastGameSoundState === 'stopping') playUiSound('click');
    lastGameSoundState = data.state;
  }

  if (data.state === 'running') {
    runningGameVersion = data.gameVersion || selectedGameVersion();
    launching = false;
    stoppingGame = false;
    gameRunning = true;
    updatePlayState();
    return;
  }

  if (data.state === 'stopping') {
    launching = false;
    stoppingGame = true;
    gameRunning = true;
    updatePlayState();
    return;
  }

  if (['stopped', 'error'].includes(data.state)) {
    runningGameVersion = null;
    launching = false;
    stoppingGame = false;
    gameRunning = false;
    updatePlayState();
    return;
  }

  if (['installing', 'authenticating', 'launching'].includes(data.state)) {
    if (data.gameVersion) runningGameVersion = data.gameVersion;
    launching = true;
    stoppingGame = false;
    gameRunning = false;
    updatePlayState();
  }
});

window.launcher.onUpdateState((data) => {
  if (!data?.state) return;

  // Normal update lifecycle messages are delivered through native desktop
  // notifications by the Electron main process. Keep in-app toasts only for
  // failures/retry states so the user is not shown duplicate update popups.
  if (data.state === 'retrying') showToast(data.text || 'Update check will retry automatically.', 3600);
  if (data.state === 'error') {
    playUiSound('error');
    showToast(data.text || 'Could not check for launcher updates. Retrying automatically.', 4200);
  }
});

const embeddedLogStore = createLogStore();
let embeddedLogTimer = null;
let embeddedLogRevision = 0;
function renderEmbeddedLogs() {
  embeddedLogTimer = null;
  if (document.hidden || globalThis.spectorWindowVisible === false || !$('view-logs')?.classList.contains('active')) return;
  const output = $('logOutput');
  output.textContent = embeddedLogStore.entries.map(entry => '[' + entry.type + '] ' + entry.line).join('\n') || 'No logs yet.';
  output.scrollTop = output.scrollHeight;
}
function syncEmbeddedLogs() {
  const active = !document.hidden && globalThis.spectorWindowVisible !== false && $('view-logs')?.classList.contains('active');
  const revision = ++embeddedLogRevision;
  embeddedLogStore.clear();
  clearTimeout(embeddedLogTimer);
  $('logOutput').textContent = 'No logs yet.';
  void window.launcher.subscribeLogs(Boolean(active)).then(history => {
    if (revision !== embeddedLogRevision || !active) return;
    const pending = embeddedLogStore.entries.slice();
    embeddedLogStore.clear();
    const ids = new Set();
    for (const entry of [...history, ...pending]) if (!ids.has(entry.id)) { ids.add(entry.id); embeddedLogStore.append(entry); }
    renderEmbeddedLogs();
  }).catch(error => console.warn('Could not subscribe to logs:', error));
}
window.launcher.onGameLog(data => {
  if (document.hidden || globalThis.spectorWindowVisible === false || !$('view-logs')?.classList.contains('active')) return;
  embeddedLogStore.append(data);
  if (!embeddedLogTimer) embeddedLogTimer = setTimeout(renderEmbeddedLogs, 100);
});
window.launcher.onLogsCleared(() => {
  embeddedLogStore.clear();
  $('logOutput').textContent = 'No logs yet.';
});

async function ensureNotificationPermission() {
  try {
    const status = await window.launcher.getNotificationStatus?.();
    if (!status?.supported) return;
    // Windows exposes an explicit notification permission prompt/settings page.
    // Linux desktop notification servers do not provide a portable permission API.
    if (status.platform !== 'win32') return;
    if (typeof window.Notification === 'undefined') return;

    let permission = window.Notification.permission;
    if (permission === 'default') {
      permission = await window.Notification.requestPermission();
    }

    if (permission === 'denied') {
      await window.launcher.showNotificationPermissionHelp?.();
    }
  } catch (error) {
    console.warn('Could not request notification permission:', error);
  }
}


(async function init() {
  try {
    const [loadedSettings, loadedClientInfo, gameStatus, loadedSocialState] = await Promise.all([
      window.launcher.getSettings(),
      window.launcher.getClientInfo(),
      window.launcher.getGameStatus(),
      window.launcher.getSocialState()
    ]);
    settings = loadedSettings;
    clientInfo = loadedClientInfo;
    if (loadedSocialState) socialState = loadedSocialState;
    gameRunning = Boolean(gameStatus?.running);
    runningGameVersion = gameStatus?.gameVersion || null;
    stoppingGame = false;
    fillSettings();
    renderPlatformPaths();
    renderAllAccountUI();
    renderSocial();
    renderVersionDropdowns();
    // Ask Chromium/Electron for notification permission where the OS exposes a
    // request flow. Linux native notifications work through the desktop server.
    ensureNotificationPermission();
  } catch (error) {
    $('status').textContent = `Startup error: ${error.message}`;
  }
})();

function releasePreview(viewer, canvasId) {
  if (!viewer) return;
  viewer.dispose();
  viewer.composer?.dispose();
  viewer.renderer.forceContextLoss?.();
  const canvas = $(canvasId);
  if (canvas) canvas.replaceWith(canvas.cloneNode(false));
}
function syncPreviewVisibility() {
  const home = !document.hidden && globalThis.spectorWindowVisible !== false && $('view-home')?.classList.contains('active');
  if (!home && skinViewer) {
    skinLoadSerial++;
    releasePreview(skinViewer, 'skinViewerCanvas');
    skinViewer = null;
  }
  if (home && settings) void renderPlayer();
  if ((document.hidden || globalThis.spectorWindowVisible === false || !$('view-cosmetics')?.classList.contains('active')) && cosmeticsSkinViewer) {
    cosmeticsPreviewSerial++;
    releasePreview(cosmeticsSkinViewer, 'cosmeticsViewerCanvas');
    cosmeticsSkinViewer = null;
    cosmeticsPreviewKey = '';
  }
}
document.addEventListener('visibilitychange', () => {
  syncPreviewVisibility();
  syncEmbeddedLogs();
  if (document.hidden) uiAudioContext?.suspend().catch(() => {});
});
window.launcher.onWindowVisibility?.(visible => {
  globalThis.spectorWindowVisible = visible;
  syncPreviewVisibility();
  syncEmbeddedLogs();
  if (!visible) uiAudioContext?.suspend().catch(() => {});
});
window.addEventListener('beforeunload', () => {
  releasePreview(skinViewer, 'skinViewerCanvas');
  releasePreview(cosmeticsSkinViewer, 'cosmeticsViewerCanvas');
  uiAudioContext?.close().catch(() => {});
});
