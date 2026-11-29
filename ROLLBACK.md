## v1.6.65 rollback

The complete original v1.6.64 source is preserved as a separate ZIP. v1.6.65 does not remove Minecraft saves or installed user content; it only performs version-filtered, removable default-mod reconciliation and renames the sidebar tab to Content. Per-version `launcher-data/default-mods-<version>.json` state remains compatible with v1.6.64, including opt-outs. To revert the launcher, extract the v1.6.64 source into a separate folder; do not delete `APPDATA/spectorclient` or reuse a published GitHub release tag.

---

## v1.6.64 rollback

Complete v1.6.63 source is saved separately. The added default-Modrinth installer stores per-version opt-out markers in launcher-data and uses the existing per-instance mods folders. No user files are deleted by this source update. Revert to v1.6.63 source if desired; the old runtime ignores these new marker files. Do not overwrite game folders or user saves when rolling back.

---

## v1.6.63 rollback

The previous complete Electron-only v1.6.62 source remains available in Google Drive. Reverting to that full ZIP restores the prior Steve artwork and previous 3D input styling. This update does not modify game directories, accounts, saves, settings, mods, or player data.

---

## v1.6.62 rollback

This release is built from the complete v1.6.61 source without deleting any previous files. To revert, use the original v1.6.61 source archive (saved separately) and rebuild/publish as a new version instead of reusing an existing GitHub release tag.

## v1.6.60 — Dropdown-only version switching

The previous complete **v1.6.59** source archive is retained in Google Drive unchanged. To restore the old Versions sidebar/page, extract it into a separate directory; do not replace user Minecraft data, mods, account records, or settings. To keep newer backend updates while reverting only this UI later, restore v1.6.59 `src/index.html`, `src/renderer.js`, and their original navigation/version CSS, and remove `src/refinements-v1660.css` from the stylesheet links. Always publish a rollback under a new unused version/tag.

---

# Roll back SpectorClient Launcher v1.6.59 (Forge 1.8.9)

The complete untouched previous version is `SpectorClient-Launcher-v1.6.58-Logs-Redesign-Full-Source.zip`, already saved on Google Drive. Use that archive to restore the previous three-edition launcher. Do **not** delete `APPDATA/spectorclient` or your version-specific `instances/1.8.9` data when switching source builds; remove only application binaries or source code if reverting. You can also switch among versions from the updated launcher without losing instance files.

The Forge 1.8.9 code is isolated in `src/legacy-forge.js`; the other changes add a fourth selectable edition, Java 8 runtime management, and Forge-filtered content search. For a subsequent published rollback, use a new patch version rather than reusing a GitHub tag.

---

## Rollback from v1.6.58

The exact, complete v1.6.57 Electron source is kept as `SpectorClient-Launcher-v1.6.57-ROLLBACK-BACKUP.zip`. Restore that ZIP to revert the Logs presentation. Game processes, accounts, mods, and settings were not migrated or altered.

# v1.6.57 Electron-only restoration

SpectorClient v1.6.57 is based on the **full v1.6.55 Electron source** (44 original files), not on the experimental v1.6.56 Tauri app. There are no Tauri or Rust source files in the current release. v1.6.56 remains a separately archived experimental source ZIP, not a runtime dependency, updater target, or forced migration. The original Microsoft accounts, game installations, mods, profiles, RAM settings, Satellite and Electron update behavior are retained.

To revert to v1.6.55 exactly, keep the original `SpectorClient-Launcher-v1.6.55-Full-Source.zip` separately. Don't reuse an existing public GitHub tag when publishing a rollback; bump to another unused version. No user-data conversion is necessary to use this Electron-only version.

---

# SpectorClient — v1.6.45 redesign and safe rollback

**Complete v1.6.44 backup preserved separately.** Archive: `SpectorClient-Launcher-v1.6.44-ROLLBACK-BACKUP.zip` (SHA-256 `d7b1d174d11fd5dc159dd5547b692f3bab460ca1a7e5893bf33f52127f2e470c`). It is byte-for-byte identical to the complete original v1.6.44 source archive.

## Revert the whole launcher

Close the launcher. Extract the complete v1.6.44 backup to a separate folder and build it using `npm install` and `npm start` to preview. If you want to *publish* a rollback, restore the old HTML/CSS but **bump package.json to a new unused version**; do not overwrite GitHub's `v1.6.44` or `v1.6.45` tags.

## Revert visuals while preserving latest backend

- Original `src/styles.css` is intact.
- v1.6.44 visual overrides remain in `src/overhaul.css`.
- v1.6.45 visual overrides are isolated in `src/redesign-v1645.css`.
- Visible Skins and 3D character were removed from the v1.6.45 HTML, but the old Cosmetics source, Microsoft skin/cape API calls and handlers are retained in the launcher code for restoration.
- Use the original v1.6.44 `src/index.html` and remove the v1.6.45 CSS link to return to the previous layout; keep any later backend patches when reverting.

The rollback ZIP is **not included inside** the v1.6.45 ZIP to avoid packaging an obsolete launcher into the released application. Keep both downloads.

## v1.6.46 refinements

The v1.6.46 patch preserves the entire v1.6.45 codebase and re-enables the existing Play-screen 3D character preview (not the Skins manager). A complete unchanged v1.6.45 source ZIP is the suggested rollback point for the latest changes. For a previous design, the original v1.6.44 rollback archive is also available separately. The styling changes are isolated in `src/refinements-v1646.css`; do not delete other project files when reverting.

## v1.6.47 compact-card rollback

The full untouched v1.6.46 source ZIP is separately available as `SpectorClient-Launcher-v1.6.46-ROLLBACK-BACKUP.zip`. To restore the previous version tiles, use its `src/index.html`, `src/renderer.js`, and remove `src/refinements-v1647.css` from the stylesheet links; if publishing as an update, assign a new unused version number instead of reusing the v1.6.46 tag. All launcher core files remain available in either source archive.

## v1.6.48 minimal Content controls and logo centering rollback

The original untouched full v1.6.47 ZIP is retained separately as `SpectorClient-Launcher-v1.6.47-ROLLBACK-BACKUP.zip`. To undo only these visual refinements while keeping later backend changes, remove the `refinements-v1648.css` link from `src/index.html` and restore the previous `mod-selected-version-row` markup from v1.6.47 (the backend IDs and selection handlers are unchanged). To restore the previous logo asset preparation, use v1.6.47's `scripts/fetch-brand.js`; the original external logo URL remains the same. Never reuse an existing GitHub release tag for a published rollback.

## v1.6.49 exact-background rollback

The complete, untouched v1.6.48 source ZIP is provided separately as `SpectorClient-Launcher-v1.6.48-ROLLBACK-BACKUP.zip`. To revert only the Play page image and typography, remove `refinements-v1649.css` from `src/index.html`, restore the previous `player-heading` HTML (the account and version ID hooks remain), and restore the old `preparePlayerBackground()` call in `scripts/fetch-brand.js`. Never edit the original supplied screenshot if exact pixel/file integrity matters.

## v1.6.50 Content provider bar rollback

A complete byte-identical backup of v1.6.49 is separately supplied as
`SpectorClient-Launcher-v1.6.49-ROLLBACK-BACKUP.zip`.
To revert only this visual change in an extracted v1.6.50 project, remove
`<link rel="stylesheet" href="refinements-v1650.css" />` from `src/index.html`.
The original Modrinth/CurseForge provider buttons and backend files were unchanged.


## v1.6.51 text-only header rollback

An exact complete v1.6.50 source backup is provided separately as `SpectorClient-Launcher-v1.6.50-ROLLBACK-BACKUP.zip`. To restore just the decorative corner images in a later version, copy the `rail-logo` and `top-brand-logo` markup from v1.6.50 `src/index.html` and remove the `refinements-v1651.css` link. Keep any later launcher code changes and assign a new unused version if publishing.


## v1.6.52 official mod download resilience

A complete untouched v1.6.51 source ZIP is retained separately. To revert, extract that version in a new directory; do not delete the actual user data in APPDATA/spectorclient. This update touches only main-process SpectorClient download handling, an isolated helper, tests, README, and package version; no UI or saved Minecraft data is migrated.

## v1.6.53 Minecraft 26.3 JVM argument rollback

The exact complete v1.6.52 source (40 files) is backed up separately as `SpectorClient-Launcher-v1.6.52-ROLLBACK-BACKUP.zip`. Reverting the source does not require changing installed Minecraft mods, Java runtimes, resource packs, accounts or settings. Extract the old complete ZIP into a separate folder and preview it with `npm install && npm start`. If publishing an older implementation, use a new unused version/tag; never overwrite an existing GitHub release. To revert just this JVM change while retaining other fixes, restore `src/main.js` and `package.json` from v1.6.52 and omit `src/launch-jvm.js` and `scripts/verify-v1653.js`, then bump to a new release version. This removes the StackShadowPages safeguard for 26.3.


## v1.6.54 JVM argument verification rollback

An unchanged v1.6.53 complete-source backup is provided separately as `SpectorClient-Launcher-v1.6.53-ROLLBACK-BACKUP.zip`. It retains the original StackShadowPages v1.6.53 implementation. Keep source rollback separate from Minecraft data and never reuse a released GitHub version tag.


## v1.6.55 Windows-only JVM fix rollback

A complete untouched, byte-identical v1.6.54 source backup is supplied as `SpectorClient-Launcher-v1.6.54-ROLLBACK-BACKUP.zip`. The new launch behavior only gates the existing JVM argument handler to Windows Minecraft 26.3; it does not alter your installed Java, Minecraft versions, mods, user settings, images or accounts. To revert the change, use the v1.6.54 source in a separate folder. If publishing a rollback, bump the version to a new unused tag.


### v1.6.61 rollback
The untouched v1.6.60 full-source ZIP is the code rollback. Shared-world folder
migrations change files in the user's game-data directory, so reverting code
does not undo those on-disk changes. Back up SpectorClient data (especially
`/saves`) before restoring a previous build. Each migrated world stays in the
canonical root `saves` directory; keep those folders safe.
