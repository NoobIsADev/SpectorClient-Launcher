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

  // Serialize scans and removals for one instance. A Play request can share a
  // forced scan, but cannot inherit a background scan's cooldown decisions.
  function enqueue(version, kind, operation) {
    const pending = inFlight.get(version);
    if (pending && kind !== 'remove' && (pending.kind === kind || pending.kind === 'force')) {
      return pending.promise;
    }
    const promise = (pending ? pending.promise.catch(() => {}) : Promise.resolve())
      .then(operation).finally(() => {
        if (inFlight.get(version)?.promise === promise) inFlight.delete(version);
      });
    inFlight.set(version, { kind, promise });
    return promise;
  }

  function ensureVersion(gameVersion, loader, { recheckUnavailable = false } = {}) {
    const version = String(gameVersion);
    return enqueue(version, recheckUnavailable ? 'force' : 'scan', async () => {
      const state = stateObject(await readState(version));
      const result = { installed: [], alreadyPresent: [], removed: [], unsupported: [], deferred: [], failed: [] };
      const blockedProjects = new Set();
      const candidates = [];
      async function persist(projectId, status, fields = {}) {
        state.projects[projectId] = { status, checkedAt: now(), ...fields };
        await writeState(version, state);
      }
      function reportFailure(projectId, error) {
        const detail = String(error?.message || error);
        result.failed.push({ projectId, error: detail });
        report({ version, projectId, type: 'error', text: `Optional default mod ${projectId}: ${detail}` });
      }
      async function retainInstalled(projectId, existing) {
        const previous = state.projects[projectId];
        await markPreinstalled(version, projectId);
        if (previous?.status !== 'installed' || (existing.filename && previous.filename !== existing.filename)) {
          await persist(projectId, 'installed', existing.filename ? { filename: existing.filename } : {});
        }
        result.alreadyPresent.push(projectId);
      }

      // Discover ALL removals first. An earlier Sodium add-on must not pull a
      // deleted Sodium JAR back in as its dependency on the same launch.
      for (const projectId of DEFAULT_MODRINTH_PROJECTS) {
        const previous = state.projects[projectId] || {};
        if (previous.status === 'removed') {
          blockedProjects.add(projectId);
          result.removed.push(projectId);
          continue;
        }
        let existing;
        try {
          existing = await findInstalled(version, projectId, previous.filename);
        } catch (error) {
          // An unreadable directory is not evidence of removal or permission
          // to overwrite a previously installed mod.
          blockedProjects.add(projectId);
          reportFailure(projectId, error);
          continue;
        }
        if (existing?.present) {
          await retainInstalled(projectId, existing);
          continue;
        }
        if (previous.status === 'installed' || existing?.wasRegistered) {
          blockedProjects.add(projectId);
          await persist(projectId, 'removed');
          result.removed.push(projectId);
          continue;
        }
        const cooldown = previous.status === 'unsupported' ? UNSUPPORTED_RECHECK_MS
          : previous.status === 'error' ? ERROR_RETRY_MS : 0;
        if (!recheckUnavailable && cooldown && now() - previous.checkedAt < cooldown) {
          result.deferred.push(projectId);
          continue;
        }
        candidates.push(projectId);
      }

      let installedDependenciesPossible = false;
      for (const projectId of candidates) {
        try {
          // Another default might just have installed this one as a dependency.
          if (installedDependenciesPossible) {
            const existing = await findInstalled(version, projectId);
            if (existing?.present) {
              await retainInstalled(projectId, existing);
              continue;
            }
            if (existing?.wasRegistered) {
              blockedProjects.add(projectId);
              await persist(projectId, 'removed');
              result.removed.push(projectId);
              continue;
            }
          }
          const compatible = await resolveVersion(version, loader, projectId);
          if (!compatible) {
            await persist(projectId, 'unsupported');
            result.unsupported.push(projectId);
            continue;
          }
          report({ version, projectId, type: 'installing', text: `Installing optional default mod ${projectId} for Minecraft ${version}…` });
          installedDependenciesPossible = true;
          const installed = await installVersion(version, compatible, { blockedProjects });
          await markPreinstalled(version, projectId);
          await persist(projectId, 'installed', installed?.filename ? { filename: installed.filename } : {});
          result.installed.push(projectId);
        } catch (error) {
          await persist(projectId, 'error', { detail: String(error?.message || error) });
          reportFailure(projectId, error);
        }
      }
      report({ version, type: 'complete', text: `Default mods checked for ${version}: ${result.installed.length} installed, ${result.unsupported.length} unavailable, ${result.failed.length} retry later.` });
      return result;
    });
  }

  async function markRemoved(gameVersion, projectId) {
    const version = String(gameVersion);
    const id = String(projectId || '');
    if (!PROJECT_SET.has(id)) return false;
    return enqueue(version, 'remove', async () => {
      const state = stateObject(await readState(version));
      await writeState(version, {
        ...state,
        projects: { ...state.projects, [id]: { status: 'removed', checkedAt: now() } }
      });
      return true;
    });
  }

  return { ensureVersion, markRemoved, projectIds: DEFAULT_MODRINTH_PROJECTS };
}

module.exports = { DEFAULT_MODRINTH_PROJECTS, SCHEMA, selectCompatibleVersion, createDefaultModManager };
