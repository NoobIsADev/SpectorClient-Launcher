## v1.6.80

Minecraft 26.4.1 is available in Play and Content with Fabric, managed Java 25, and the [SpectorClient mod download](https://spectorclient.com/mod/download).

## v1.6.79

The release workflow generates notes before creating its draft and protects published releases when a job is retried.

## v1.6.78

Game storage moves the launcher profile and game files together. The launcher restarts to close its databases, verifies the copy, then removes matching originals. Account credentials, the account list and the storage locator stay in the original account folder. Existing v1.6.77 custom folders upgrade on startup.

## v1.6.77

In Settings, use Game storage → Change folder to copy game data into a new SpectorClient folder on the drive you choose. Shared saves, per-version mods and managed runtimes move together. The previous files remain as a backup. Accounts stay in the standard launcher profile used by the in-game switcher. Minecraft receives the active game root in `SPECTORCLIENT_GAME_DIR` and the account profile path in `SPECTORCLIENT_LAUNCHER_DATA`.

## v1.6.76

Play and Content list Minecraft versions from oldest to newest. Fresh installs select 26.3. Existing installs keep their saved version.

## v1.6.75

Run `PUSH-AND-RELEASE.bat` from the extracted source folder to publish this version. The script uploads `main` and its release tag together, prints the uploaded commit, and follows the release workflow for that commit. A duplicate tag stops the upload before either remote ref changes.

## v1.6.74

- Open a SpectorClient shortcut again to bring the launcher back when it is hidden or minimized, or when only the Logs window is open.
- Windows updates refresh the target, icon and application identity of existing SpectorClient Desktop, Start Menu and standard taskbar shortcuts.
- Select Minecraft 26.4 in Play or Content to use Fabric and Java 25. Its SpectorClient mod comes from [the official download](https://spectorclient.com/mod/download).
- Each game launch retries optional default mods that were unavailable for the selected Minecraft version and loader. Removing a default through Content or deleting its installed JAR opts that version out of future automatic installs, including installs as another default's dependency.

## v1.6.73 — Download crash fix

Version 1.6.72 referenced `previousPercent` in the file downloader while declaring it in the separate Java-archive downloader. A response with a Content-Length header could throw `ReferenceError: previousPercent is not defined` during launch preparation or content installation. The resulting callback exception could also surface as `Parse Error: JS Exception`.

The progress counter now belongs to each file transfer. Download streams use Node's pipeline error handling; interrupted responses, disk failures and progress callback exceptions reject the operation and remove the partial file. Existing files remain in place until the replacement download completes. HTTPS redirects, silent installs, whole-percent progress coalescing and concurrent-download deduplication remain supported. All v1.6.72 UI, memory, background and Satellite changes are retained.

`npm run verify:downloads` runs the actual downloader against a local HTTPS server, including multiple chunks, parallel transfers, unknown-length responses, redirects, timeouts, interrupted streams, callback/disk errors, cleanup and recovery. It requires no accounts or public network services. The certificates under `scripts/fixtures` are self-signed localhost test fixtures and are excluded from the packaged application. This check also runs in the regression suite and LF/CRLF verification.

The Windows installer is a local unsigned build; no release has been published. Live Minecraft gameplay, Microsoft login and live service behavior were not exercised by these offline checks.

---

## v1.6.72 — Memory, notifications and backgrounds

- Removed the Downloads button, panel, tracking service and its IPC endpoints. File downloads, Java installation, content installs and automatic launcher updates retain their original progress/status flows. Concurrent requests still share one download/install and release their promise entries on completion or failure.
- Logs retain at most 1,500 entries and 512 Ki characters of message text, truncating individual lines at 8 Ki characters. Home no longer receives or stores hidden log output. The detached console batches rendering, shows the latest 600 matching rows and preserves search, source/severity filters, clear and autoscroll within retained history.
- Player previews render on texture/drag changes and release their WebGL resources when hidden, minimized or navigating away. Returning to Home recreates the same draggable player. Repeated settings updates reuse the loaded skin. Project metadata and open-chat messages have bounded caches; hidden windows suspend UI audio.
- Satellite messages, friend requests, acceptances and game/server activity use native desktop notifications. In-app Satellite popup duplicates are removed. Notifications remain quiet during Minecraft launch/gameplay and in DND; chat, presence and unread badges stay live.
- Background uploads support Chromium's image formats, including PNG, JPEG, WebP, GIF, AVIF, BMP, SVG and ICO. Images of any aspect ratio are centered and zoomed to fill Home, with edge cropping where needed. The old 3 MB limit is removed. Uploads are normalized to a static PNG with a maximum 2,048-pixel edge, saved separately on disk and referenced by a short local asset URL. Existing base64 backgrounds migrate automatically. Animated images use a still frame.

Validation: 25 offline regression scripts passed against LF and CRLF fixtures, including original launch/account/content/updater contracts. Electron UI, four window/zoom layout combinations, actual-main IPC/branding/log-window smoke tests, background formats/proportions/persistence/migration, and log/preview lifecycle stress tests passed on Windows. Test profiles are isolated from real player data. A 4,000-message synthetic stress run retained 522,951 log characters rather than 5,167,500 and eliminated 8,299,056 characters of hidden DOM text; renderer private memory was about 42 MiB lower after that workload. This is one local measurement, not a fixed total-RAM saving.

Commands: `npm run verify:ui`, `npm run verify:line-endings`, `npm run verify:electron`, `npm run verify:layout`, `npm run verify:backgrounds`, `npm run verify:memory`, and `node scripts/verify-main-smoke.cjs`. The memory comparison uses v1.6.71 only when its development checkout is present; otherwise it verifies the new implementation alone.

The Windows installer is a local unsigned build. No release is published by these files; old Electron installations receive it after the normal release to the unchanged GitHub update feed. Live Microsoft sign-in, real Minecraft gameplay, live Satellite delivery and Linux/macOS runtime were not exercised in these offline checks.

---

## v1.6.71 — Windows CI line-ending fix

The v1.6.70 Windows release job failed in verify-v1643.js because its source assertion expected LF line endings, while the Windows checkout used CRLF. Regression source reads now normalize CRLF without changing binary reads or weakening the assertions. Git checkout rules keep text files LF (Windows batch files CRLF), and new checks execute all 24 regression scripts against both LF and CRLF source fixtures. A non-publishing Windows/Linux/macOS verification workflow runs on branches and pull requests. No launcher runtime or UI changes are included in this patch.

The v1.6.70 tag remains unchanged. Use the v1.6.71 source for the next release; rerunning the old tag alone will still use the old tests.

---

## v1.6.70 — Presence header alignment

Replaced the Friends-header close and dropdown text glyphs with SVG icons. The status dot, label, chevron and close icon now use an explicit shared center line. Opening the dropdown rotates its chevron without shifting it vertically. Other v1.6.69 features and settings remain.

---

## v1.6.69 — Streamlined content, downloads and settings

- Each content install now uses one named activity row. Its file transfer updates that same row; it no longer creates an extra Content/version entry. Task artwork comes from the mod provider, and launcher-update rows use the normal SpectorClient logo. Retry still reruns the whole install; concurrent file transfers to the same destination remain shared.
- Removed per-item Minecraft/loader pills in Content and moved download totals into their place. The Change version trigger now sizes to its text and chevron.
- Removed layout density and the launcher theme picker. The launcher uses comfortable spacing and the Classic palette, including when loading older saved settings. The accent override remains available.
- Background selection/reset controls now share a button style. UI scale, background dimming and volume share the same native slider design.
- Removed sound preview. Hover sounds are enabled on upgrade by default; the hover toggle, volume control and global sound mute remain available. Explicit hover choices saved after this migration are respected.
- Packaged updater settings are parsed as YAML rather than checked with fragile line patterns; release feed identity is still verified. The built Windows app includes its updater metadata.

Validated with provider installer-body tests, original launcher regression checks, isolated real-main persistence/migration tests, and Electron UI checks for task artwork, removed settings, compact version controls, matching sliders/buttons, and responsive layouts. Live gameplay and installed-to-installed auto-update are not exercised here. No release has been published.

---

## v1.6.68 — Alignment and Windows branding fixes

Removed the added S badge beside the wordmark. Centered the player horizontally on the home canvas. Corrected Satellite tab/count alignment, tab-row height, Add search spacing and matching control heights, avatar/text spacing, content icon columns and text gaps, content action alignment, and control spacing. Added a multi-resolution Windows ICO for executable/installer icons and explicit running-window/taskbar icon identity using an external icon resource. Existing Electron functionality and updater identity remain.

Layout validation measures element bounds at 1240×760, 820×560, 80% zoom, and 125% zoom. Run npm run verify:layout. Platform filesystem checks remain as documented below. No release has been published.

---

## v1.6.67 — Clean home background

Removed the added headline, tagline, descriptive copy, Explore content shortcut, Java edition/version badge, readiness label, and rotation hint from the home background. The refreshed Sign In/Play and version controls, original status text, draggable character, background, and other v1.6.66 features remain.

---

## v1.6.66 — Electron visual refresh

This update stays on Electron. The original game launch stack, four Minecraft editions, account system, content providers, default mods, Satellite, Java management, logs, themes, and updater identity remain in place.

- Redesigned Home with the original landscape, draggable character, and joined Play/version controls.
- Consistent colors, spacing, typography, navigation, content cards, compatibility badges, image fallbacks, and loading skeletons. The original UI foundations are bundled into one loaded stylesheet, followed by the modern design system.
- Collapsible desktop Satellite panel; responsive drawer, presence indicators, session unread badges, and existing messaging/request controls.
- Download/activity center with actual file, Java, game preparation, content, and launcher-update progress. Failed Java/content operations can retry their original operation. History is in memory for this launcher session. Automatic launcher updates retain the existing safety checks and notifications.
- Appearance preferences: comfortable/compact layout, optional accent override, live background dimming, and a local PNG/JPEG/WebP background (up to 3 MB). Original artwork remains byte-identical. These controls save automatically; existing general settings and audio controls use Save settings.
- Softer filtered Web Audio taps and short two-tone launch/success/error cues. Hover sounds are opt-in. Volume and sound-disable controls remain functional.
- Reduced-motion support, visible keyboard focus, a keyboard-accessible Downloads dialog, and smaller-window layouts.

Run locally: `npm ci`, then `npm start`. Edit `src/modern.css` and run `npm run build:ui` to rebuild the consolidated `src/ui.css`. Existing branding/release commands also rebuild it automatically.

Validation: all 23 regression scripts passed on Windows, including preservation of 152 original element IDs, 54 Electron invoke APIs, updater identity/feed, original image hashes, launch simulations, mod compatibility, and download retry/concurrency tests. Electron UI tests passed with isolated fixture data for Home, Accounts, Content, Settings, version menus, Downloads, themes, density, custom backgrounds, audio initialization, Satellite badges, 820×560 sizing, and reduced motion. An actual main-process smoke test verified isolated settings writes, appearance IPC, activity snapshots, and detached logs. POSIX symlink scenarios require a POSIX host; native Windows junction scenarios passed.

Not validated here: live Microsoft login, real Minecraft gameplay, live Satellite service/content installs, Linux/macOS runtime, or an installed-to-installed auto-update. The included Windows installer is a local build; no release has been published. Existing Electron users receive this version only after the normal release artifacts are published to the existing GitHub feed.

Tests: `npm run verify:ui`, `npm run verify:electron`, and `node scripts/verify-main-smoke.cjs`. UI tests use isolated QA data and sample accounts; they never use real player accounts. The source archive excludes dependencies, build output, and test profiles. Keep your original v1.6.65 ZIP for rollback.

---

## v1.6.65 — Upgrade-time default mod repair and Content navigation

- Renamed the **sidebar** tab from **Mods** to **Content**. The Mods, Resource Packs, and Shaders category tabs remain unchanged and the internal `view-mods` routing is preserved.
- After upgrading to v1.6.65, the launcher starts an **asynchronous background reconciliation** for the selected Minecraft edition and other editions that already have installed files or saved mod state. It does not download defaults into otherwise-unused empty instance folders, and it does not block the UI from opening. On normal startup, it also detects missing files for previously installed defaults.
- The seven original removable Modrinth defaults are checked against the **actual installed JAR**, not just a saved `installed` marker. If a JAR is missing or the registry is stale, the launcher resolves an exact Minecraft version/loader match and restores the compatible version. Unsupported matches remain skipped; network failures retry later.
- **Remove means Remove:** a default explicitly removed in the Content page remains opted out for that version. Mods missing through an interrupted installation, an old registry, or filesystem cleanup do not count as opt-outs. Manually reinstall an opted-out mod through Modrinth if you want it again.
- On a launcher version upgrade, previously unavailable projects are rechecked once for newly compatible versions instead of staying behind the normal seven-day unsupported-result cache. On other startups, the existing network retry/cooldown settings apply.
- No changes to the Built-In SpectorClient mod or Fabric API policy. Forge 1.8.9 still uses Forge-only matches and **never automatically downloads Fabric API**. Mods remain per-version. Account data, worlds, cosmetics, Microsoft login, Satellite, update delivery, and Windows/Linux/macOS build settings remain unchanged.

**Verification:** `npm run verify:ui` includes the new v1.6.65 offline startup and reconciliation tests. Actual Modrinth downloads and native Electron/Minecraft launches still require real-device testing. An untouched v1.6.64 full-source ZIP is kept separately for rollback.

---

## v1.6.64 — Removable default Modrinth mods

Seven user-selected Modrinth IDs are now **preinstalled on first use of a compatible Minecraft instance**, not protected Built-In mods: `7MoE34WK`, `AtOSAunf`, `AANobbMI`, `PtjYWJkn`, `EIa1eiMm`, `UlfKEvQE`, and `alhWWxax`. The launcher queries Modrinth for exact matching Minecraft version **and mod loader**, prefers latest stable matching release, and skips projects that do not publish a compatible JAR. Minecraft 1.8.9 continues to use Forge (no Fabric API); modern versions retain Fabric. Each game version has an independent mods folder and an opt-out state file in `launcher-data/default-mods-<version>.json`.

On first launch or first opening the Mods page for a version, the launcher installs compatible defaults and required dependencies using its original Modrinth installer. Installed defaults appear with a **PREINSTALLED** tag and a normal **Remove** button. Removed defaults are never automatically reinstalled; users can reinstall them manually from Modrinth. An offline error is recorded for later retry instead of cancelling Minecraft. This does not add any default to the hardcoded Built-In/core list and does not change the existing app auto-updater.

Test locally with `npm run verify:ui`, then `npm start`; internet-enabled Modrinth installations and actual Minecraft sessions still require testing. The entire prior v1.6.63 source and all existing mod settings, profiles, account features, and platform build definitions are preserved. To revert, use the separate untouched v1.6.63 full-source backup; do not reuse a published version tag.

---

## v1.6.63 — user-provided Steve skin with draggable 3D preview

- `src/assets/steve-default.png` contains the **exact user-uploaded 64x64 PNG bytes**, SHA-256 `026b457125b520ab384990254bbbf9cb3415f06c5335ee9de7074c7c5dc96f6b` (no cropping, recompression, or image re-encoding of the actual skin texture).
- The signed-out player uses the very same `skinview3d` canvas as signed-in players; drag with mouse or touch to rotate, with Steve/classic 4px arms. A small generated `src/steve-skin-data.js` contains those identical PNG bytes as a data URL so Chromium/WebGL can load it even if `file://` texture loading is restricted.
- Regenerated `steve-head.png` and `steve-body.png` from this skin for static *fallback only*; they are not the 3D texture.
- Existing grey SIGN IN button, Microsoft login, Minecraft launches, account skins, Modrinth/CurseForge, Satellite, and updater functionality preserved.
- `refinements-v1663.css` prevents backgrounds/decorations from intercepting drag input.

**Build/preview:** `npm install && npm start`; source checks: `npm run verify:ui`. Native Electron and 3D GPU runtime still need real-device verification.

---

## v1.6.62 — Satellite quiet mode and signed-out Steve

- Satellite desktop notifications and incoming-message/friend-request toasts are suppressed during Minecraft launch preparation and while the Minecraft child process is running, then resume after it exits. Satellite friends, messages, realtime status and all non-Satellite notifications remain intact.
- The signed-out Play-screen character and small account avatar now show a bundled Steve skin without internet access; the original 3D player renderer is used where available, with an offline paper-doll fallback.
- Signed-out Play is a grey **SIGN IN** action that opens the existing Microsoft account login; after sign-in the normal themed Play control returns.
- Satellite spelling is standardized across the UI.
- All existing game versions, JVM arguments, shared data, mod management, updater and cross-platform packaging are preserved. Full regression checks: `npm run verify:ui`.

# SpectorClient Launcher v1.6.60 — Dropdown version selection

- **Versions page removed** from the sidebar and source HTML. Use the compact version dropdown directly on the Play version button instead. No new settings or Minecraft instance migrations are required.
- **Mods/Content switcher:** the existing **Change version** button now opens an inline dropdown rather than taking over the page with a large version-card chooser. Mods loads directly for the currently selected Play edition; choosing a different Content target **does not change the Play version**.
- Both dropdowns use the launcher’s charcoal/cyan theme (including other selectable theme colors), indicate the current version, and list **26.3, 26.2, 1.21.11 (Fabric), and 1.8.9 (Forge)** using the actual supported-version list from the main process.
- Dropdown behavior includes click-to-open, outside-click dismissal, Escape to close, arrow-key/Home/End navigation, and visible focus/selected states. Play selection saves through the original `settings:save` IPC; Content selection calls the existing `selectModsVersion()` path and maintains loader/version filters for Modrinth/CurseForge.
- Removed long path text from the Mods header (Open Mods Folder still works). Forge 1.8.9 searching and legacy Java/mod handling remain unchanged, including **no Fabric API** for 1.8.9.
- The original Electron launch backend, update/feed workflow, user accounts, Java runtimes, resource packs, shaders, Satellite, game process tracking, all other source files, and the original 4,454,146-byte Minecraft background remain preserved.
- Verify with `npm run verify:ui` (all 17 suites) and `npm start` for a native Electron preview. The browser UI was checked using mocked IPC at 820×560, 1040×650, and 1440×900; no signed installers or real Minecraft launches were performed for this change.
- Complete untouched **v1.6.59** ZIP is retained in Google Drive as a rollback source. Use a new release tag for any rollback instead of republishing existing tags.

---

# SpectorClient Launcher v1.6.59 — Minecraft 1.8.9 Forge support

- Added an independent **Minecraft 1.8.9** edition to the Play version selector, Versions cards, and Mods version chooser; older editions (1.21.11, 26.2, 26.3) continue to use Fabric unchanged.
- **Minecraft 1.8.9 uses Forge 11.15.1.2318**, the newest Forge release officially listed for Minecraft 1.8.9. The launch engine requires Forge's **universal** JAR; it is fetched from Forge's official Maven repository and verified against the published SHA-1 (`beda619c465af293e63952dd573c137c17c0a4cd`) before installation.
- The actual Play handler selects a separate managed **Java 8** runtime or an explicitly configured Java 8 executable. The launcher retains the existing RAM allocation, game process tracking, Microsoft session, logs, and existing Java 21/25 launch behavior for newer editions.
- The version-specific SpectorClient mod comes from `https://spectorclient.com/mod/download/legacy`; Forge JAR validation is used rather than requiring `fabric.mod.json`.
- **No Fabric API download or installation occurs for Minecraft 1.8.9**, including launch preparation, opening Content, searching, installing mods, and the background API refresh. The existing Fabric API behavior is retained for 1.21.11, 26.2 and 26.3.
- Modrinth and CurseForge mod searches and install choices are filtered by **Forge and Minecraft 1.8.9**; resource packs and shaders still use their appropriate type/version filters. 1.8.9 mods and Forge configuration are isolated from other Minecraft instances; Minecraft's older `options.txt` is not shared with newer editions.
- `scripts/verify-v1659.js` provides offline regression coverage for Forge JAR integrity, legacy mod download, Java 8, actual Play/Stop tracking, and Forge/1.8.9 content filters. Run `npm run verify:ui` to execute all available tests. Native Java 8/Forge gameplay and the live legacy mod endpoint still need real-world verification.
- Complete original v1.6.58 source is preserved in Google Drive for rollback; do not overwrite an existing GitHub release tag.

---

## v1.6.58 — Unified Logs interface (Electron only)

- Restyled the detached Logs window to match the black/charcoal launcher with theme-aware cyan/Crimson/Prince/Pink accents.
- Larger readable console output, simplified controls, responsive search, source and severity filters, clear logs, auto-scroll, and live counts retained.
- Aligned the archived in-app Logs view with the same design. No changes to Minecraft launching, logging IPC, Java arguments, or game process tracking.
- No Rust/Tauri code. v1.6.57 complete source is retained as the rollback backup.

# SpectorClient Launcher v1.6.57 — Electron Only

## v1.6.57 — Tauri/Rust migration canceled

This release is **Electron only**, restored from the complete original v1.6.55 Electron source and assigned a new patch version. The experimental v1.6.56 Rust/Tauri preview is **not** included and is **not** installed by this release.

- Preserved all launcher UI, Minecraft 1.21.11/26.2/26.3 Fabric launching, Microsoft account login, mod management, managed Java, Satellite, logs, and profiles.
- Preserved the Windows-only `-XX:StackShadowPages=32` minimum for Minecraft 26.3 and original JVM behavior on Linux and macOS.
- Retained Electron updater releases, Windows NSIS, Linux x86_64 AppImage, and universal macOS DMG/ZIP configurations.
- **No automatic Electron-to-Rust transition**, no Tauri updater or Rust dependencies. Installed Minecraft data and launcher settings are unchanged.
- Check the sources with `npm run verify:ui`. The full Electron release and game run still require real-world OS and Minecraft testing.

---

## Historical v1.6.55 changes

SpectorClient is an Electron launcher for Minecraft **1.21.11, 26.2 and 26.3**. It retains the Microsoft account system, per-version Fabric content manager, auto-downloaded Java runtimes, Spector Satellite friends/messaging, logs, themes and the existing GitHub publication workflow.

## v1.6.55 — Restore original Linux/macOS Java launch arguments

- **Windows + Minecraft 26.3:** retain the v1.6.53–1.6.54 fix: `-XX:StackShadowPages=32` as the minimum, exactly one effective flag before Fabric's Java main class. A saved higher value is preserved. Windows continues normalizing conflicting saved JVM/game arguments and checking the final assembled command before spawning Java.
- **Linux and macOS + Minecraft 26.3:** restore the exact launch-option defaults from v1.6.52: `customArgs: []` and `customLaunchArgs: []`. The launcher does **not** add, normalize, or move any `StackShadowPages` argument; it does **not** register a final-argv mutation/verification listener on these operating systems. This also avoids restoring previously ignored per-profile JVM settings there. Minecraft/Fabric supply their normal platform-specific JVM options unchanged.
- **Minecraft 1.21.11 and 26.2 on every OS:** unchanged from prior releases.
- **Other behavior:** continue using the same Fabric launcher, user-selected RAM, Java installation, game files, resource packs, Microsoft login, original tracked game child process, exit/playtime notifications, and Stop behavior. No account or instance-data migration is needed.
- **Testing:** `npm run verify:ui` includes a new cross-platform mocked Play-handler test for Windows (`win32`), Linux (`linux`), and macOS (`darwin`) across all supported Minecraft versions, saved profiles, and process exit tracking. This verifies code behavior but cannot replace running Minecraft on each OS.
- **Rollback:** an untouched full v1.6.54 source ZIP is supplied separately. No release tag is reused.

> Historical v1.6.53 and v1.6.54 sections below describe their original all-platform implementation. Since v1.6.55, that JVM enforcement applies **only to Windows Minecraft 26.3**.

## v1.6.54 — Final JVM argument placement hardening

- The Play button still launches the **original** Fabric/Minecraft child process, with `-XX:StackShadowPages` guaranteed to be a single JVM flag **before `-cp` and the Java main class** on Minecraft 26.3. The actual game version (`opts.version.number`) determines whether to apply the fix, not the saved profile display name.
- Validate the classpath/main-class structure before launch, normalize duplicate/low values from both JVM and accidentally misfiled game arguments, and retain higher values and every other launch argument. On failure, abort rather than launch with an unverified command. The Logs window records the resulting JVM flag and its position without exposing credentials or full classpath.
- Added `scripts/verify-v1654.js` regression tests for real Play-handler logic, duplicate/conflicting flags before/after the main class, saved profiles, Java RAM, player process/exit tracking, and unchanged 26.2/1.21.11 behavior.
- As before, a full in-game Minecraft 26.3 launch must be confirmed on Windows. Source tests alone cannot guarantee OS/driver stability.

## v1.6.53 — Minecraft 26.3 StackShadowPages (actual Play-button launch path)

- The Play button continues to use Electron `game:launch` and `minecraft-launcher-core` 3.18.2 with the original Java process. **No new Java wrapper or respawn:** Stop, exit codes, playtime and status notifications still track the returned Minecraft child.
- For actual Minecraft **26.3**, set JVM `-XX:StackShadowPages=32` before the Java main class on the **first launch**. Values below 32, malformed values and duplicates are normalized to one effective setting; a user's higher value (such as 48 or 64) is preserved.
- The fix is applied twice defensively: `opts.customArgs` (MCLC's JVM option list, *not* `customLaunchArgs`) and the mutable final `arguments` event emitted by MCLC immediately before Java `spawn`. This ensures exactly one effective StackShadowPages option precedes `-cp` and Fabric's `KnotClient` main class, including when saved custom flags conflict.
- Select the **real Minecraft version** (`opts.version.number`) rather than a Fabric profile identifier or display name. Older saved selected labels such as `SpectorClient 26.3` are recognized as 26.3, so they cannot accidentally fall back to the 26.2 instance.
- Saved 26.3 JVM arguments and explicitly selected launch profiles, including optional `javaArgs`, `jvmArgs`, `jvmArguments`, `customArgs`, are retained; accidental StackShadowPages options in saved *game* arguments are relocated to the JVM list without removing other game flags. RAM memory settings, other JVM options, Fabric files, mod installation and Quick Play server arguments stay intact.
- Minecraft **1.21.11 and 26.2** keep their prior launch command behavior, with no StackShadowPages normalization or new defaults applied.
- `npm run verify:ui` runs every earlier regression suite plus a test that executes the **actual** Play IPC handler using a simulated Fabric/MCLC Java launch and original exit event. The real Minecraft install, Java 25, network and GPU are not required for these source checks.
- For an immediate rollback, extract the separate untouched `SpectorClient-Launcher-v1.6.52-ROLLBACK-BACKUP.zip`. **Never overwrite the user's APPDATA/spectorclient data or a released GitHub tag.**

## v1.6.52 — resilient official mod downloads

- Each launch checks the existing version-specific SpectorClient endpoint and retries transient connection, DNS, and HTTP 5xx/429 errors up to three times with short backoff.
- Downloads are staged, verified as genuine ZIP-format **Fabric JARs** (`fabric.mod.json` required), and installed without deleting the last working mod before the new one is ready.
- If the site remains unavailable, the launcher explicitly offers **Use installed mod** when a verified per-version copy exists; otherwise it offers Continue without mod / Cancel. The former copy is never silently used without consent.
- If the user explicitly chooses Continue without mod, old SpectorClient copies are preserved outside the mods directory in `launcher-data/mod-backups/<game version>` rather than destroyed.
- Download redirects must stay HTTPS. This does not repair server outages: if all attempts fail, the launcher reports the error and preserves the available choices.
- Run `npm run verify:ui` for the local simulated retry, failure, downloaded-JAR-validation and atomic-update regression tests. The Windows/Linux/macOS launcher builds still bundle the helper under `src/`.
- The **v1.6.51 full ZIP** is the untouched rollback backup; the source of every previous launcher feature remains present.

## v1.6.50 — clean Content provider selector

- Removed the redundant full-width black background, border and padding around the Modrinth/CurseForge provider buttons.
- Provider buttons, active selection, search results and integration behavior remain intact.
- The override is isolated in `src/refinements-v1650.css`, so it can be reverted independently.
- Complete v1.6.49 ZIP is retained separately as a byte-identical rollback backup.

## v1.6.49 exact user-provided background and cleaner Play/Version buttons

- **Exact bytes:** `src/assets/home-player-background.png` is an unmodified copy of the PNG supplied for the Play screen. SHA-256: `ab22566e1d525e4101e741571f208ab632aab96aed2f32a7c28c2f033c7a8793` (4454146 bytes). It is included directly in the source and Electron application; neither the CSS nor `scripts/fetch-brand.js` modifies it. CSS uses background `cover` for responsive layout without modifying the file itself.
- **Play screen:** the duplicate large SpectorClient logo/heading and "CURRENT ACCOUNT" label/name have been removed above the model. The full-color landscape appears behind the interactive rotating player. Top-bar branding and account selector remain.
- **Cleaner buttons:** removed decorative arrow glyphs from Manage mods, Choose, Back to Play, Open mods folder, Refresh, Browse files and Cape equip labels; button actions still work.
- **Build:** `scripts/fetch-brand.js` still fetches the ordinary launcher logo, but now verifies the SHA-256 of the bundled landscape instead of downloading the old Play background. The old background helper is retained in source for rollback.
- **Preservation:** all v1.6.48 files and backend features are retained. The prior complete v1.6.48 source archive is separately available for rollback.

## v1.6.48 streamlined Content header and centered logos

- **Only one version control:** removed the redundant “FABRIC CONTENT” badge and the dark Mods version bar; the existing **Change version** button retains its original click handler.
- **Simplified active version overview:** removed the dark background/backplate behind the featured SpectorClient logo, leaving its version label and status intact.
- **Actual image centering:** all launcher logo placements have consistent flex/grid alignment and no incidental padding. The existing `scripts/fetch-brand.js` now also centers the visible PNG artwork (after the original 10% zoom) when fetching the **same** logo URL, so transparent padding within the image won't make it look shifted in menus.
- **Preservation:** no account, mod, Minecraft, launch, theme, Satellite, or release functionality is removed. The full v1.6.47 ZIP is the rollback baseline.

`src/refinements-v1648.css` contains only the latest UI overrides. `scripts/center-logo-artwork.js` is an isolated image alignment helper; the original logo URL is unchanged.

## v1.6.47 compact version cards

- **Versions:** removed redundant descriptions and the three repeated feature checklists from the **26.3**, **26.2**, and **1.21.11** tiles. Removed the full mods-directory path boxes so they cannot spill out of the cards.
- **Layout:** shrunk the version cards to match the simpler design; **Use version** and **Manage mods** remain functional.
- **Mods version chooser:** shortened the subtitles so they show the Minecraft version or compatibility without exposing long filesystem paths.
- **No functionality removed:** actual per-version mods directories, Open mods folder, version switching, and all installation paths remain in the backend and Settings. Existing themes, launcher features, responsive chat and 3D player remain as before.
- **Rollback:** the untouched v1.6.46 source ZIP is provided separately.

`src/refinements-v1647.css` contains the small card layout override; all previous stylesheets are retained.

## v1.6.46 visual refinement

- **Play character is back:** restores the original rotating 3D Minecraft player model (with a 2D avatar fallback), without bringing back the removed Skins navigation page. The original skinview3d runtime is included from the project's existing npm dependency.
- **Mods screen uses its full width:** removes the entire promotional “Your Library / Customize your game” card and gives the search/installed lists the recovered space. “Switch version” remains accessible beside the currently managed version.
- **Play version control is simpler:** removes the extra “CHANGE” caption while keeping version switching functional.
- **Download totals:** removes the low-quality downward arrow next to download counts, retaining the numbers.
- **Settings icon:** swaps the incorrect emblem for a standard 8-tooth gear SVG.
- **Safe change:** all previous launcher features, Windows/Linux/macOS build config, Microsoft login, launch logic, responsive Satellite messaging, and Logs-close/Built-In fixes remain in source. A v1.6.45 rollback ZIP is provided separately.

`src/refinements-v1646.css` contains the additional layout adjustments so earlier visual layers are preserved.

## v1.6.45 visual redesign

- **Versions:** clear active-version overview and three version-specific cards, each with **Use** and **Manage mods** buttons. All existing version identifiers and instances are unchanged.
- **Mods & Content:** new category tabs for Mods, Resource Packs and Shaders; improved version chooser; content browsing and installed tabs; Modrinth and CurseForge sources; search, pagination and Built-In statuses all use the original backend.
- **Sidebar:** refreshed outlined icons for Play, Versions, Mods, Accounts and Settings.
- **Title bar:** original Spector-style minimize/maximize/close buttons on the **right**, refined for dark UI. No redundant version or “Minecraft Launcher” title text.
- **Skins management:** the dedicated Skins page remains hidden (the interactive Minecraft character on Play has been restored in v1.6.46). Old cosmetics source and IPC APIs remain archived.
- **Satellite:** larger, higher-contrast message text, readable timestamps, a larger composer, an expand-conversation control and a Friends drawer on narrow windows.
- **Responsive UI:** resizes from 820×560 upward; on narrower sizes the right-hand Friends panel moves to an accessible overlay so the active page has room. Version cards and Content layouts adapt with scroll where required.

The underlying Minecraft launching and auto-update code is not replaced. `src/styles.css` and `src/overhaul.css` are retained; `src/redesign-v1645.css` adds the visual changes on top; `src/refinements-v1646.css` includes the latest refinements.

## Build and preview

With Node.js installed, extract the **complete** source ZIP and run:

```sh
npm install
npm run verify:ui
npm start
```

To package on each corresponding OS:

```sh
npm run dist:win
npm run dist:linux
npm run dist:mac
```

The original logo is downloaded by `scripts/fetch-brand.js` on first setup; the user-provided Play background is now bundled byte-for-byte in the source ZIP. `node_modules` is not bundled; install with npm. Source verification does **not** substitute for a real Electron test or Microsoft/Minecraft launch test.

## Publish

After previewing the app, run `PUSH-AND-RELEASE.bat` on Windows. It reads the version from `package.json` and checks whether the matching GitHub tag is available.

## Rollback

The untouched v1.6.44 complete source is separately available as `SpectorClient-Launcher-v1.6.44-ROLLBACK-BACKUP.zip` (SHA-256: `d7b1d174d11fd5dc159dd5547b692f3bab460ca1a7e5893bf33f52127f2e470c`). See `ROLLBACK.md` for safe restore guidance.


## v1.6.51 compact text-only header

Removed the repeated small logo from the top bar and the decorative lower-left rail corner. The existing **SpectorClient** text wordmark occupies the former top-bar logo position, with extra left inset eliminated. The active-version logo within the Versions manager and all original branding assets are retained; no game logic, accounts, or build scripts were changed. The visual change is isolated in `src/refinements-v1651.css`.


## v1.6.61 shared folders and saved worlds

The Content page now has **Change version** beside **Open mods folder**. The two
version selectors remain independent: changing Content compatibility does not
change the Play selection.

Minecraft 1.8.9 Forge now shares the same **config**, **spectorclient**,
**resourcepacks**, **shaderpacks**, and **saves** directories as 1.21.11, 26.2,
and 26.3. The shared canonical folders live in the SpectorClient data root and
are exposed in each instance via a directory junction (Windows) or symlink
(Linux/macOS). **Mods, Java runtimes and game libraries remain version-specific.**
The legacy `options.txt` is intentionally separate because Minecraft 1.8.9
would overwrite incompatible settings in modern Minecraft's `options.txt`;
`servers.dat` remains shared.

Existing worlds are moved into shared `saves` on first startup. If worlds
from different version folders have the same folder name, each world is kept
whole and the incoming folder is renamed with `(from VERSION)` rather than
merging region files and level.dat from different worlds. Existing configs
use the launcher's timestamped migration backups on filename collisions.

**Warning:** Sharing the save directory does NOT make Minecraft world formats
compatible. Never open a modern 1.21/26.x world in Minecraft 1.8.9, and keep
independent world backups before switching versions. Minecraft may permanently
convert or damage worlds when opened with another game version.
