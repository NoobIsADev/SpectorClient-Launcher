'use strict';

// Opt-out-friendly, version-specific Modrinth presets. These are ordinary mods,
// NOT protected launcher/core mods. A user's removal always wins over defaults.
const DEFAULT_MODRINTH_PROJECTS = Object.freeze([
  '7MoE34WK', // Gnetum
  'AtOSAunf', // Optimized Block Entities
  'AANobbMI', // Sodium
  'PtjYWJkn', // Sodium Extra
  'EIa1eiMm', // Sodium Shadowy Path Blocks
  'UlfKEvQE', // Sciophobia
  'alhWWxax'  // Cull Fewer Leaves
]);
const PROJECT_SET = new Set(DEFAULT_MODRINTH_PROJECTS);
const SCHEMA = 1;
const ERROR_RETRY_MS = 15 * 60 * 1000;
const UNSUPPORTED_RECHECK_MS = 7 * 24 * 60 * 60 * 1000;

function stateObject(value) {
  return {
    schema: SCHEMA,
    projects: value && typeof value === 'object' && value.projects && typeof value.projects === 'object' && !Array.isArray(value.projects)
      ? { ...value.projects } : {}
  };
}

function selectCompatibleVersion(versions, gameVersion, loader) {
  const compatible = (Array.isArray(versions) ? versions : []).filter((version) => {
    if (!version || !Array.isArray(version.game_versions) || !version.game_versions.includes(gameVersion)) return false;
    if (!Array.isArray(version.loaders) || !version.loaders.includes(loader)) return false;
    // Only install a runnable mod JAR, never sources, Javadoc or resource packs.
    return Array.isArray(version.files) && version.files.some((file) =>
      typeof file?.filename === 'string' && /\.jar$/i.test(file.filename)
      && !['sources-jar', 'dev-jar', 'javadoc-jar', 'signature'].includes(file.file_type)
    );
  });
  compatible.sort((a, b) => new Date(b.date_published || 0).getTime() - new Date(a.date_published || 0).getTime());
  return compatible.find((version) => version.version_type === 'release') || compatible[0] || null;
}

function createDefaultModManager({ readState, writeState, findInstalled, resolveVersion, installVersion, markPreinstalled, report = () => {}, now = () => Date.now() }) {
  const inFlight = new Map();
  if (![readState, writeState, findInstalled, resolveVersion, installVersion, markPreinstalled].every((fn) => typeof fn === 'function')) {
    throw new TypeError('Missing default Modrinth mod installer dependency');
  }

  async function ensureVersion(gameVersion, loader, { recheckUnavailable = false } = {}) {
    const version = String(gameVersion);
    if (inFlight.has(version)) return inFlight.get(version);
    const task = (async () => {
      const state = stateObject(await readState(version));
      const result = { installed: [], alreadyPresent: [], removed: [], unsupported: [], deferred: [], failed: [] };
      const persist = async (projectId, status, detail = '') => {
        state.projects[projectId] = { status, checkedAt: now(), ...(detail ? { detail } : {}) };
        await writeState(version, state);
      };
      for (const projectId of DEFAULT_MODRINTH_PROJECTS) {
        const previous = state.projects[projectId] || {};
        // Only an explicit Remove action opts out. Never infer a user opt-out
        // from a missing JAR or a stale registry entry: after an update, missing
        // optional defaults should be repaired on the next startup/Play/Content.
        if (previous.status === 'removed') { result.removed.push(projectId); continue; }
        try {
          // Always verify physical presence, even if the last scan said
          // "installed". Older launches may have left an installed marker
          // behind when a mod file went missing.
          const existing = await findInstalled(version, projectId);
          if (existing?.present) {
            await markPreinstalled(version, projectId);
            if (previous.status !== 'installed') await persist(projectId, 'installed');
            result.alreadyPresent.push(projectId);
            continue;
          }
          // Respect retry windows for offline requests and incompatible
          // versions, unless a launcher update is explicitly rechecking them.
          // A vanished previously installed JAR is always eligible for repair.
          const nextCheck = previous.status === 'unsupported' ? UNSUPPORTED_RECHECK_MS : previous.status === 'error' ? ERROR_RETRY_MS : 0;
          if (!recheckUnavailable && previous.status !== 'installed'
              && nextCheck && Number.isFinite(previous.checkedAt)
              && now() - previous.checkedAt < nextCheck) {
            result.deferred.push(projectId);
            continue;
          }
          const compatible = await resolveVersion(version, loader, projectId);
          if (!compatible) {
            await persist(projectId, 'unsupported');
            result.unsupported.push(projectId);
            continue;
          }
          report({ version, projectId, type: 'installing', text: `Installing optional default mod ${projectId} for Minecraft ${version}…` });
          const blockedProjects = new Set(DEFAULT_MODRINTH_PROJECTS.filter((id) => state.projects[id]?.status === 'removed'));
          await installVersion(version, compatible, { blockedProjects });
          await markPreinstalled(version, projectId);
          await persist(projectId, 'installed');
          result.installed.push(projectId);
        } catch (error) {
          // Network failures do not block Minecraft. Retry at the next eligible launch.
          const detail = String(error?.message || error);
          await persist(projectId, 'error', detail);
          result.failed.push({ projectId, error: detail });
          report({ version, projectId, type: 'error', text: `Optional default mod ${projectId}: ${detail}` });
        }
      }
      report({ version, type: 'complete', text: `Default mods checked for ${version}: ${result.installed.length} installed, ${result.unsupported.length} unavailable, ${result.failed.length} retry later.` });
      return result;
    })();
    inFlight.set(version, task);
    try { return await task; } finally { if (inFlight.get(version) === task) inFlight.delete(version); }
  }

  async function markRemoved(gameVersion, projectId) {
    const version = String(gameVersion);
    const id = String(projectId || '');
    if (!PROJECT_SET.has(id)) return false;
    // A removal must not race with an in-flight preinstall and get overwritten.
    const pending = inFlight.get(version);
    if (pending) await pending.catch(() => {});
    const state = stateObject(await readState(version));
    state.projects[id] = { status: 'removed', checkedAt: now() };
    await writeState(version, state);
    return true;
  }

  return { ensureVersion, markRemoved, projectIds: DEFAULT_MODRINTH_PROJECTS };
}

module.exports = { DEFAULT_MODRINTH_PROJECTS, SCHEMA, selectCompatibleVersion, createDefaultModManager };
