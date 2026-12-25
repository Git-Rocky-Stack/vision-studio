Engineering audit — Vision Studio — December 25, 2026

**Recommendation: resolve the two P1 defects before merging or releasing this change set, and fix or explicitly constrain the P2 timeline regeneration defect.** Three product defects were reproduced. The existing automated suites provide substantial confidence in the surrounding changes, but their mocks and small fixtures miss these integration boundaries.

This audit covers `0657271f..6e8393b7b3d1425a7c5cf36259a74e8c27c2e3fa` on `fix/open-bugs-b`: seven commits including one merge, 113 changed files, 2,215 insertions and 249 deletions. The baseline is the v4.0.1 release commit. “Recent commits” was interpreted as all commits after that release through the checked-out HEAD. The working tree was clean at the start; application source, committed tests, dependencies and configuration were not edited during the audit. Diagnostic files were added under ignored `_artifacts/`, and this report is saved in the repository root. No fixes were applied, commits created, deployments performed or paid generation requests sent.

The review traced changed features across the renderer, shared schemas, Electron handlers, persisted state and Python backend. It also checked test coverage boundaries, error recovery, provider routing, dependency audits, CI, build output, local packaging evidence, performance and accessibility smoke results. This is a comprehensive engineering review of the recent change set and its affected dependencies, not a certification of every historical feature or platform.

| Commit | Subject / review scope |
| --- | --- |
| `66730a48` | Published v4.0.1 package-size documentation |
| `f059d02d` | Linux visual baselines for the words-only interface |
| `cec188dc` | Canvas control-layer step percentage conversion and persistence migration |
| `27b8756e` | Timeline propagation of Generate settings, LoRAs, Start Frame and hosted fallback |
| `c8782544` | Viewer identity, installed model counts, exact-size export and UI corrections |
| `d1e31d56` | Merge of timeline changes |
| `6e8393b7` | CLIP Skip, frame-limit notices and unreadable-settings startup recovery |

Severity means P1 = high-impact feature failure or unexpected replacement of active user state; P2 = a material conditional failure requiring correction. Findings below distinguish recent product defects from older test-infrastructure issues and machine-specific setup problems. No P0 issue was established.

| ID | Priority | Confirmed issue | Attribution |
| --- | --- | --- | --- |
| A1 | P1 | Normal Start Frame data URLs fail the filesystem-path length validator before reaching the video backend | Existing schema mismatch exposed by the new timeline integration in `27b8756e` |
| A2 | P1 | A transient OS keychain rejection replaces active settings with defaults and keeps using them after recovery | New recovery behavior in `6e8393b7` |
| A3 | P2 | Regenerate loses the one-run hosted provider override while retaining the hosted model ID | Incomplete provider provenance in the timeline fallback integration in `27b8756e` |

**A1 — Start Frame reaches the wrong IPC validation contract.** Confidence: high; reproduced with a real repository PNG. The source path is `src/components/generate/CompactImageDropZone.tsx:22` → `src/pages/GeneratePanel.tsx:957` → `src/features/timeline/runTimelineClipGeneration.ts:353` and `:455` → `shared/ipcContract.ts:205`. The drop zone reads an image as a data URL, and the new timeline path forwards that string as `image_path`. The video schema uses `pathArg`, whose maximum is 4,096 characters (`shared/ipcContract.ts:98` and `:105`). `electron/ipc-handlers/ipcHandle.ts:80` rejects the request before the generation handler runs.

The audit probe encoded the actual PNG `public/s2.png`: 24,674 bytes became a 32,922-character data URL. `videoGenerationRequestSchema.safeParse` returned `too_big`, maximum 4096, at `image_path`. Even images of only roughly 3 KB can exceed this bound after base64 encoding. This prevents ordinary local image-to-video Start Frame requests from starting. The Python resolver already accepts image data URLs (`backend/main.py:804`); its support cannot help because validation fails earlier.

The timeline test at `src/features/timeline/runTimelineClipGeneration.test.ts:1485` supplies a tiny artificial base64 string and a mocked bridge. It proves payload assembly but never crosses the real IPC validator. The pre-existing non-timeline path may share the same contract limitation; the recent change introduces another user-visible path into it. This is therefore an incomplete integration, not a claim that the 4,096-character constant was newly introduced.

Recommended correction: persist imported image bytes through the existing asset/import mechanism and pass a contained file path, or introduce a video-specific data-URL input alternative with explicit byte/MIME limits. Do not globally widen every filesystem-path argument. Add a regression test carrying a genuine PNG larger than 4 KB through the runtime IPC validator and the backend image resolver; include malformed and oversized input rejection. Preserve the documented rule that a transient Start Frame is not saved for later regeneration.

**A2 — Temporary keychain failure is mistaken for permanent key loss.** Confidence: high; reproduced with the real Conf storage class in an isolated temporary directory and a controlled safeStorage failure. Relevant code: `electron/services/secureStore.ts:151` through `:163`, and `:233` through `:246`.

When encryption availability returns true but `decryptStringAsync` rejects, the broad catch moves the existing wrapped key aside and creates a replacement. Opening the old encrypted settings with that replacement key fails; the recovery catch then moves the settings file aside and creates defaults. The availability-false protection at `:215` does not protect this path. Electron explicitly documents temporary failures of async safeStorage operations via `isTemporarilyUnavailable`; a decryption rejection alone does not establish permanent key loss. See the [Electron safeStorage API](https://www.electronjs.org/docs/latest/api/safe-storage).

The probe saved `theme=light`, injected one rejected decryption with `isTemporarilyUnavailable=true`, and reopened the store. Availability still returned true. The second launch returned `theme=dark`, invoked the reset callback once and created two `.unreadable-*` files. A subsequent healthy launch still returned `dark`. This demonstrates persistent replacement of the active configuration after a temporary failure. The production settings also contain accounts, preferences and managed output roots, so the impact extends beyond the harmless theme value used in the probe.

The old key and configuration bytes are preserved: this is not demonstrated irreversible deletion. However, normal startup no longer reads them, and recovery requires restoring the correct pair. A reset notice does not make the initial classification safe.

Recommended correction: preserve the original pair on temporary or unclassified provider failures, and offer retry/unlock recovery. Quarantine only when corruption or unrecoverable key loss is established, or after an explicit reset choice. Record paired backup identities so recovery is reliable. Add a test in which availability is true, decryption temporarily rejects, and the next healthy launch recovers the original settings without replacement. Retain the existing coverage for genuinely malformed files and key rewrapping failures.

**A3 — Hosted fallback provenance is lost on timeline regeneration.** Confidence: high for the incorrect resubmitted request; reproduced through the real timeline runner and Zustand state with a mocked job bridge. Relevant code: `src/features/timeline/runTimelineClipGeneration.ts:224`, `:496` and `:1294`; routing enforcement is at `electron/ipc-handlers/generation.ts:389`.

With an account configured for Local generation, Generate can make a one-run OpenRouter fallback. The initial timeline request correctly sets `__providerOverride='openrouter'` and selects the hosted model. The resulting binding retains the resolved hosted model, but its settings do not retain the route override or original local model. Regenerate without new input resolves the route from the still-Local account and reuses that hosted model ID. The resulting request omits `__providerOverride` and includes local acceleration settings.

The probe completed an initial mocked OpenRouter job using `google/gemini-2.5-flash-image`, then regenerated the resulting clip. Request one carried the OpenRouter override. Request two carried the same hosted model ID, no override, and local acceleration. The Electron handler therefore selects Local. The local direct generator refuses model IDs absent from its registry (`backend/utils/direct_generator.py:101`). No real hosted call or GPU inference was necessary to demonstrate the routing defect. Variant and other binding-based actions share this provenance risk; the executable probe specifically verifies Regenerate.

Recommended correction: retain coherent provider/account/model provenance in the binding, or require an explicit route/model choice when replaying a one-run fallback. If product policy is to use the current account route, translate or reselect the model before submission. Do not silently convert a Local action into a paid cloud request. Cover fallback → completed clip → Regenerate and Variant, including account changes, missing credentials and intentional route changes. Existing first-submission fallback tests do not cover this lifecycle.

The three reproductions are retained in [_artifacts/audit-2026-12-25.repro.test.ts](_artifacts/audit-2026-12-25.repro.test.ts), with an isolated [Vitest configuration](_artifacts/audit-2026-12-25.config.ts) and [result log](_artifacts/audit-2026-12-25-reproductions.log). These probes assert the observed defects, so their green result means the defects were reproduced; they are not tests of the desired corrected behavior. They do not enter the normal committed test suite.

Run the probes from the repository root:

```powershell
npx vitest run --config _artifacts/audit-2026-12-25.config.ts --reporter=verbose
```

**Verification produced the following final results.** Local commands were allowed to finish, and nonzero outcomes are preserved. The session crossed midnight, so some evidence filenames retain December 24. The local tool environment also changed during the session: initial typechecking/linting used Node 26.13.0; later build and E2E work used Node 22.22.3. These results are not represented as one hermetic toolchain run. Backend tests used the existing Python 3.12.12 venv.

| Check | Final result | Evidence / interpretation |
| --- | --- | --- |
| `npm run typecheck` | Exit 0 | All four TypeScript projects checked |
| `npm run lint` | Exit 0 | Zero-warning configured gate passed |
| `npm run build` | Exit 0 | Renderer, Electron main and preload built |
| Full Vitest suite | Exit 0; 356 files, 4,210 tests passed | JSON and log retained; no skipped or failed tests |
| Full local pytest suite | Exit 1; 1,610 passed, 1 failed, 18 skipped; 85 subtests passed | FFmpeg notice test sees an older locally installed wheel; details below |
| Initial full Playwright run, strict flaky failure and no snapshot updates | Exit 1; 45 passed, 9 failed | Eight tests lacked the browser executable; one completion test encountered an offline backend |
| Targeted Playwright rerun of all nine initially failing tests after setup correction | Exit 0; 9 passed on first attempts | Chromium installed and backend-autostart disabled; 31.8 seconds |
| Audit defect probes | Exit 0; 3 passed | Confirms A1–A3, not remediation |
| `npm audit --omit=dev --json` | Exit 0; 0 vulnerabilities | Live npm production-tree result retained |
| `npm audit --json` | Exit 1; 1 high, 0 critical package entries | Existing build-time `tar` exception; 22 advisories on that package |
| Exact-HEAD GitHub PR Gate | Success; all seven jobs | Typecheck, lint, build, lockfile, shipped-dependency audit, frontend and backend |
| Exact-HEAD GitHub CodeQL | Success | Static analysis evidence, not proof of absence of vulnerabilities |

The exact-HEAD [PR Gate run](https://github.com/Git-Rocky-Stack/vision-studio/actions/runs/51743480865) reports successful fresh `npm ci`, lockfile consistency and scratch resolution. Its frontend run passed 4,210 tests in 356 files. Its Python run passed 1,558 tests with 71 skipped and 85 subtests passed. Those results differ from the local backend run because CI uses the lightweight locked test environment and omits much of the heavy inference stack. [CodeQL run](https://github.com/Git-Rocky-Stack/vision-studio/actions/runs/51743480024) also succeeded for this HEAD. A local clean dependency reinstall was not performed; fresh-install confidence comes from the matching CI revision.

Local backend failure: `backend/tests/test_ffmpeg_license_notice.py:40` expects every packaged FFmpeg executable name to appear in the notice. The existing local `imageio-ffmpeg` is 0.6.0 and names `ffmpeg-win-x86_64-v7.1.exe`; committed locks specify 0.8.1, whose names are covered by the notice. This is an environment mismatch, not evidence that the current locked release has a deficient notice. The same run emitted unknown `timeout` and `timeout_method` configuration warnings because the local environment lacks the configured pytest-timeout plugin. Recreate a test environment from the platform dev lock before treating local backend results as a clean release gate. Do not alter the current notice to match a stale development wheel.

Other backend warnings concern optional mediapipe availability and deprecations/registrations in installed ML dependencies. Vitest emitted a jsdom canvas `getContext` implementation warning without failed tests. Neither class of warning was promoted into a new product regression without a demonstrated failing user path.

The first Playwright run was intentionally strict: `--fail-on-flaky-tests --update-snapshots=none`. Its 45 passing cases covered the remaining functional, accessibility, visual, responsive and design-contract checks. Browser setup then installed Chromium/headless shell through the standard Playwright installer. The failed completion test also exposed a local setup hazard: the configured Vite dev server launches Electron, which can autostart the real backend, while the generation-completion fixture expects its mocked backend. The original log showed real backend startup and the UI offline; repeating with `VISION_STUDIO_SKIP_BACKEND=1` passed. Port ownership/startup interference is the supported explanation, not a separately proven product generation failure.

This is evidence of 45 passing cases in the initial run plus nine passing cases in the corrected targeted run. It is not a claim that all 54 passed in one clean full run. No visual baselines were modified. The changed Linux screenshots were not rerun on this Windows host; passing Windows visuals do not certify Linux pixel baselines.

The corrected targeted command was:

```powershell
$env:VISION_STUDIO_SKIP_BACKEND='1'
npx playwright test tests/e2e/performance tests/e2e/generate-completion.spec.ts --fail-on-flaky-tests --update-snapshots=none --reporter=list --output=_artifacts/audit-2026-12-25-playwright-focused
```

**Architecture and correctness review found several well-supported improvements around the defects.** The main trust boundary remains the shared Zod IPC declaration, with generated preload exposure, trusted-sender checks and runtime argument validation. Renderer intent is translated into provider-specific requests in Electron and then into Python generation work. That structure is sound; A1 shows why a renderer-only payload test is insufficient, and A3 shows that provider selection must remain coherent over a persisted clip lifecycle.

| Changed area | Review conclusion | Evidence boundary |
| --- | --- | --- |
| Canvas Start/End Step | UI percentages convert to fractional backend control ranges; persistence migration addresses historic fractional values | Resolver, migration and range tests passed; actual ControlNet pixels not rendered |
| CLIP Skip | Wired across Generate, Quick Generate, Studio and timeline into IPC/backend; SD1.5 maps UI 2 to one skipped encoder layer, while default 1 leaves the pipeline default | Unit/backend tests and source trace; no live inference comparison |
| Comfy workflow compatibility | Unsupported CLIP Skip combinations decline the Comfy path so the supported direct path can handle them | Workflow and guided-generator tests passed |
| LoRA routing | Timeline forwards choices and preserves binding choices; unsupported hosted combinations are rejected instead of silently discarded | Routing and handler tests passed; no paid remote adapter execution |
| Duration/frame notices | Request limits and notices make capped runs visible; submitted and persisted settings were traced | Tests cover request/notices behavior; no long GPU job |
| Viewer selection | Shared asset-to-viewer ID mapping is used across launch/gallery/workflow/timeline paths | Component and helper tests passed |
| Model inventory | Installed counts use disk state rather than catalog availability; blocking disk inspection is moved off the async request path | Backend API tests passed |
| Exact-size video export | Encoder macroblock alignment is reduced to preserve even requested dimensions | Local backend writer/readback tests passed for 1920×1080 and 1000×568 |
| Settings recovery | Preserves unreadable bytes and adds a reset notice, but misclassifies transient provider errors | A2 is the required correction |
| macOS updater | UI explains the platform's unsupported auto-update path | Source/tests; no signed macOS installer run |
| User-facing capability text | Prompt weighting, reference behavior and frame limits are described more honestly | Guide accuracy tests and source review |

The exact-size export change addresses imageio's documented macroblock scaling behavior; default alignment can enlarge dimensions that are not multiples of 16. Retaining even dimensions is consistent with the selected output pixel format. See the [imageio FFmpeg plugin reference](https://imageio.readthedocs.io/en/stable/_autosummary/imageio.plugins.ffmpeg.html). The tests establish encoded dimensions, not production performance or visual quality across every codec/device.

New request-limit, run-notice and viewer-identity helpers have callers. Changed generation settings were traced through their consumers; no additional changed orphan helper or unimplemented production stub was established. A textual TODO/stub scan is not a proof that all product features are complete. The large timeline runner, Generate panel and application store still concentrate orchestration and persistence concerns; extracting provider resolution and serializable generation provenance would directly reduce the risk exemplified by A3. A broad rewrite is not necessary to fix these findings.

**Security and dependencies were assessed separately from functional quality.** Electron main-window settings keep `contextIsolation=true`, `nodeIntegration=false` and `sandbox=true` (`electron/services/mainWindow.ts:75`). IPC sender validation, backend loopback/token checks, constrained CORS/hosts and media-path containment provide useful defense in depth. No new authentication bypass, injected command path or secret exposure was established in the reviewed changes. This review evaluated safeStorage integration behavior, not cryptographic strength.

The live production npm audit returned zero known vulnerabilities. This result covers npm's production dependency classification; it does not certify the Electron runtime, the Python runtime, packaged binaries or every transitive execution path. The full npm audit returned one high-severity package entry, `tar` 7.5.24, reachable through packaging/native-rebuild tooling. Its 22 advisories are already an accepted exception in `docs/dependency-security.md`. It was not introduced by these commits; manifests and lockfiles are unchanged in the reviewed range.

The affected tooling includes app-builder-lib and node-gyp via @electron/rebuild. Treat untrusted archives and inputs on build machines as relevant to this exposure. Follow compatible upstream updates rather than forcing a major override: the repository documents node-gyp's dependence on the older stream API. One verified advisory records a fix in tar 8.0.2: [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). The dependency-policy snapshot still reports eight high entries including plist; the live result is now one. Refresh the snapshot and reevaluate exceptions instead of repeating old counts as current findings.

The exact-HEAD CI backend job audits seven Python lockfiles with an explicit Pillow exception, `GHSA-rr9w-vmjp-9cg9`. A repository test guards against use of the implicated ImageMath surface. This is an accepted residual risk, not an unqualified clean Python audit. Local Python vulnerability auditing was not independently repeated. CUDA/CPU local-version torch wheels are not directly looked up by that CI loop; the PyPI torch lock serves as its release-version proxy. Do not infer complete binary vulnerability coverage from that proxy.

**Performance and UX checks were positive within the tested environment.** The production-preview performance suite measured 62 ms page load, 206 ms time to interactive, 232 ms first contentful paint, 3.2–11.6 ms panel switches and 131 ms scrolling response, with 24 resources. Informational measurements reported 60.1 FPS and no measured heap growth over five switch cycles. These are local synthetic browser measurements; they do not establish GPU generation speed, memory behavior during model loading, or a long-duration leak-free desktop session.

The renderer build's main entry was approximately 329.59 kB (96.54 kB gzip), and its vendor chunk 394.64 kB (120.59 kB gzip). Electron main was about 1,098.02 kB and preload 206.41 kB. The build passed its configured budgets. Vite warned that the classic `theme-init.js` script cannot be bundled as a module; the file exists in both `public/` and built `dist/` with the same 826-byte size, so the warning alone is not a demonstrated missing-asset defect. Accessibility/design smoke passes are useful evidence, but do not certify full WCAG compliance, all assistive technologies or every error/loading state.

**Release readiness remains less verified than source readiness.** No new installer was built or signed in this audit, and no installation or auto-update transaction was exercised. The local Windows executables inspected were old v3.4.1 artifacts from September, reported as NotSigned. They do not correspond to audited HEAD and cannot establish a signing regression or release success for this branch.

The Windows release configuration contains publisher/signature checks and a backend packaging guard. The macOS configuration remains ad-hoc rather than Developer ID/notarized distribution, with hardened runtime/gatekeeper assessment disabled and auto-update intentionally unavailable. These are existing platform limitations requiring a release decision, not defects introduced by this patch series. Linux/macOS native runtime behavior and the new Linux pixel baselines remain unverified locally.

The PR gate does not run desktop E2E or enforce coverage thresholds. The release workflow runs E2E with the backend-skip environment set, but Playwright allows one retry, the command lacks `--fail-on-flaky-tests`, and workflow dispatch permits skipping E2E. macOS/Linux packaging jobs are not evidence of the same Windows desktop suite executing on those platforms. Current green CI therefore should not be described as complete release qualification. No line/branch coverage percentage was measured in this audit, and test counts are not a substitute for that measurement.

**Additional follow-up work is distinct from the three product findings.** These are existing process/configuration weaknesses or local setup issues; they should not inflate the count of newly introduced defects.

| Priority | Follow-up | Concrete action / acceptance evidence |
| --- | --- | --- |
| P2 | Default local E2E command can start a real backend while a fixture expects its mock | Put backend suppression in the test web-server environment or use a web-only dev-server mode; assert backend ownership. Demonstrate the documented fresh-checkout command passes without relying on an undocumented outer environment variable |
| P2 | Local Python environment differs from committed locks and lacks active timeout handling | Build an isolated environment from the platform dev lock; rerun pytest without the FFmpeg mismatch or unknown timeout warnings |
| P2 | Release confidence depends on retries, optional E2E and platform gaps | Add a required focused desktop smoke gate for IPC/provider/persistence changes; fail on flaky retries for release qualification; require platform-specific evidence where behavior differs |
| P2 | Known build-tool vulnerability exception remains active | Track compatible packaging/rebuild dependency updates; retest clean install, native rebuild and packaging before removing the exception |
| P3 | Dependency-policy snapshot is stale | Update the dated inventory from retained live audit JSON, preserving a distinction between package-entry counts and advisory counts |
| P3 | Test suites miss cross-boundary and replay scenarios | Prefer realistic payloads through IPC plus lifecycle tests over additional mocks that only assert object assembly; measure critical branch coverage before setting a percentage target |

Suggested remediation order is A2 first to protect active settings, A1 second to restore ordinary Start Frame use, then A3 to make timeline replay deterministic and explicit. For each fix, convert the matching diagnostic probe into a desired-behavior regression test in the normal suite and add the boundary cases described above. Then run typecheck, lint, Vitest, the locked backend suite and strict desktop E2E. Before a release, produce artifacts from the corrected revision and verify install, signing/update behavior and relevant platform smoke tests. Nothing in this audit authorizes treating the stale local installers as those artifacts.

**Evidence retained locally:** paths are relative to this report. `_artifacts/` is ignored by Git, so include it explicitly if sharing the reproductions or logs; committing only this report will not include those files.

| Artifact | Contents |
| --- | --- |
| [_artifacts/audit-2026-12-24-vitest.json](_artifacts/audit-2026-12-24-vitest.json) | Detailed full-suite frontend results |
| [_artifacts/audit-2026-12-24-vitest.log](_artifacts/audit-2026-12-24-vitest.log) | Frontend command output and warning |
| [_artifacts/audit-2026-12-24-pytest.xml](_artifacts/audit-2026-12-24-pytest.xml) | Backend JUnit results |
| [_artifacts/audit-2026-12-24-pytest.log](_artifacts/audit-2026-12-24-pytest.log) | Backend failure and warnings |
| [_artifacts/audit-2026-12-25-playwright.log](_artifacts/audit-2026-12-25-playwright.log) | Original complete E2E run, including setup failures |
| [_artifacts/audit-2026-12-25-playwright/](_artifacts/audit-2026-12-25-playwright/) | Failure screenshots/traces from the original run |
| [_artifacts/audit-2026-12-25-playwright-focused.log](_artifacts/audit-2026-12-25-playwright-focused.log) | Nine corrected targeted passes and performance measurements |
| [_artifacts/audit-2026-12-25.repro.test.ts](_artifacts/audit-2026-12-25.repro.test.ts) | Reproducible A1/A2/A3 probes |
| [_artifacts/audit-2026-12-25.config.ts](_artifacts/audit-2026-12-25.config.ts) | Isolated probe runner configuration |
| [_artifacts/audit-2026-12-25-reproductions.log](_artifacts/audit-2026-12-25-reproductions.log) | All three observed-defect assertions passed |
| [_artifacts/audit-2026-12-25-npm-production.json](_artifacts/audit-2026-12-25-npm-production.json) | Live production npm audit |
| [_artifacts/audit-2026-12-25-npm-full.json](_artifacts/audit-2026-12-25-npm-full.json) | Live full npm audit and advisory details |
| [_artifacts/audit-2026-12-25-ci.json](_artifacts/audit-2026-12-25-ci.json) | Exact-HEAD PR Gate job/step conclusions |

Other checks, including typecheck, lint, build, installed versions, artifact signature inspection and CodeQL status, were observed in command output during the session; separate raw log files were not retained for every command. The CI links above provide independent matching-revision evidence for the core gates. Application source remained unchanged, and the report's conclusions are bounded by the skipped inference, packaging and platform checks stated above.
