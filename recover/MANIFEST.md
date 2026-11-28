# memorybear-boss-ui recovery manifest

- Date: 2026-11-27 Asia/Shanghai
- Output dir: `/Users/ke/workspace/boss-ui-recovered-20261127/`
- Running source process at recovery time: PID 87354 (`node src/server.mjs`, cwd `/private/tmp/mbdsh/packages/memorybear-boss-ui`)
- Assembled tree: `assembled/packages/memorybear-boss-ui/`

## Completeness

Core runtime modules for the 64401 server are present: the 7 ESM modules recovered exactly from the inspector, plus `public/index.html`, `public/app.mjs`, `public/styles.css`, and `package.json` recovered from Codex session reads and later FileChange updates (statics cross-checked as noted below).

No npm dependencies were loaded (`node_modules` count 0). `package.json` is the original 211-byte file from Codex (not a reconstructed-from-node_modules stand-in).

A lockfile is still missing (not required). Bear PNG avatars and `start.sh` were restored on 2026-11-28; see the follow-up below.

## Files

| File | Bytes | SHA256 | Source | Cross-checked | Notes |
|---|---:|---|---|---|---|
| `src/server.mjs` | 17929 | `b62498989990ccef7181113d91a752433fcf1c069cfc543a340e801706f56c55` | inspector (PID 87354 Debugger.getScriptSource) | yes — Codex FileChange replay SHA match | Running ESM source; authoritative. |
| `src/metrics.mjs` | 2691 | `2467fa56d7fb33978a5b8f65bc537458b58692fd22a2003d256d3d1ee34612dd` | inspector (PID 87354 Debugger.getScriptSource) | yes — Codex FileChange replay SHA match | Running ESM source; authoritative. |
| `src/adapter/ds-bot.mjs` | 32211 | `04a0a98455d4b0eb914b8cff3d5d5c4c07312e448ab5ec6073b7a121c9c89d61` | inspector (PID 87354 Debugger.getScriptSource) | inspector only (Codex replay lacked add base) | Running ESM source; authoritative. Codex could not reconstruct this file. |
| `src/adapter/dsh-web.mjs` | 29629 | `b00a625142502bc31e3e934637af7b2e2ffb193ead91fea9ffd3c14d52cb0026` | inspector (PID 87354 Debugger.getScriptSource) | inspector only (Codex replay lacked add base) | Running ESM source; authoritative. Codex could not reconstruct this file. |
| `src/adapter/transport.mjs` | 11831 | `fa87b3be0234b51221d66348e953fbcf7e84c10cf0892cc25a4dc51f7ea4e239` | inspector (PID 87354 Debugger.getScriptSource) | inspector only (Codex replay lacked add base) | Running ESM source; authoritative. Codex could not reconstruct this file. |
| `src/adapter/events.mjs` | 11119 | `2b08f4ddf761bf3954472e9c4d970f1b2872456944af73a362d129f72833cde7` | inspector (PID 87354 Debugger.getScriptSource) | inspector only (Codex replay lacked add base) | Running ESM source; authoritative. Codex could not reconstruct this file. |
| `public/helpers.mjs` | 22456 | `97b6a6e90b6020d455769ec07c9fd530dbc5df48e597d699bc7715e030c491bf` | inspector (PID 87354 Debugger.getScriptSource) | yes — Codex FileChange replay SHA match | Running ESM source; also served as static /helpers.mjs. |
| `public/index.html` | 9021 | `4456df3557e7a5fbdcf5c74c1a49ea59a45562fca4c999752d78956324068e49` | Codex session read 2026-11-22T02:42:08.784Z (complete 171-line file, sed 1,180p) + FileChange update 2026-11-22T02:42:43.611Z | no later disk/inspector copy; last FileChange applied cleanly | Not loaded as JS in PID 87354; required for GET / 200. Early Codex add was stale and was not used. |
| `public/app.mjs` | 59420 | `72b4143ecde3583b0e479d5a6b1187c4b12ed04bcb073aa4d1b061f14abc8ceb` | Codex sed-slice stitch ~2026-11-22T01:52–01:54 (1253 lines) + 2 lines from 2026-11-20T10:05/10:10 reads (no later FileChange to that region) + 9 FileChange updates through 2026-11-22T02:46:17.931Z | yes — mid-state after first 7 patches matched four 2026-11-22T02:42:08 sed slices (1–415, 470–815, 815–1125, 1230–1512/EOF) exactly; last two patches applied cleanly | Not loaded in the Node process (browser-only). Critical for homepage. |
| `public/styles.css` | 24360 | `831635da61f9487557aa5a5ed374e779374bcc50004782b916c146afacd75aac` | Codex full cat 2026-11-20T07:48:04.669Z + 13 FileChange updates through 2026-11-22T02:03:57.497Z | yes — recovered file matched 2026-11-22T02:42:19 sed 130–235 and 2026-11-22T02:42:49 sed 580–625 exactly | Not loaded as JS; required for GET /styles.css 200. No FileChange after 02:03:57. |
| `package.json` | 211 | `4fc1c5ebed67f815d4a3f8615deb301041f2b3a887a79640b0f54b2c44252fa6` | Codex FileChange add (211 bytes) and confirmed by cat 2026-11-22T01:52:31.674Z (first JSON object); no later FileChange | yes — identical to the 2026-11-20T12:05:03/06 cats; SHA matches earlier Codex reconstruct | No dependencies. Inspector loaded 0 npm packages (node built-ins only). This is the actual file, not a node_modules reconstruction. |
| `README.md` | 10277 | `1d8e9a09758a616769eec676173ed0956ea469592475736c8953fd9102e67e6a` | Codex FileChange replay | not cross-checked against a late full cat in this pass | Optional documentation; not required to serve 64401. |
| `src/bears.mjs` | 1111 | `2c65bba7a83779cf5fdd3064dce48f408fcb17a07a19ec57397519c6b16f6475` | Codex FileChange replay | not loaded by PID 87354 (BEARS now live in public/helpers.mjs) | Leftover/unused by the running server; included as recovered workspace file. |
| `scripts/screenshot.sh` | 579 | `3499bc6cd5c3058de9c011dbfc5edae08446e1a737e08f9ff33132b026c76396` | Codex FileChange replay | not runtime | Optional script. |
| `test-support/http.mjs` | 1164 | `dbfa467b181940f7809c704acff19ef74314245a4c9653fc8c3bae0f8e3b6a94` | Codex FileChange replay | not runtime | Test support only; replay may be incomplete if later updates failed. |
| `test/helpers.test.mjs` | 30203 | `5a975f7d82c2f06d15ff0169337ce58facaf80277d28e03088c019b828371564` | Codex FileChange replay | not runtime; evals not run (out of scope) | Optional tests. |
| `test/server.test.mjs` | 14897 | `5f3e1238df4e7feece487468fa57bc1cd56a80ce891362221886f27a98ec0233` | Codex FileChange replay | not runtime; evals not run (out of scope) | Optional tests. |
| `test/metrics.test.mjs` | 4393 | `2691a856defcf40263903785cc5c1e88829e5b1246e1bdfdddbbf5a28563a346` | Codex FileChange replay | not runtime; evals not run (out of scope) | Optional tests. |
| `test/ds-bot-server.test.mjs` | 7867 | `229b9ece056747f39d1fb04b241d423dc6fcf05e4ac8d2b64c0657d48d405ab2` | Codex FileChange replay | not runtime; evals not run (out of scope) | Optional tests. |
| `design/variant-c/critique.md` | 2756 | `7933ee2a424de6356ec5766cffdb12a5cd2cf89933c2eae60ced94bed4902ce3` | Codex FileChange replay | not runtime | Design note only. |
| `../dsh-memorybear-admin/assets/icons/png/bear-lead.png` | 47535 | `48527236b6de8ffeefb8ea566d347869e56c7b527d0fd3151211e2c2ba8388d6` | `/Users/ke/Downloads/mbdsh-bears/icons/` (mtime 2026-11-20 13:06 Asia/Shanghai) | yes — SHA matches `variant-c-handoff.tgz` (`handoff-c/bears/`, packed 2026-11-20 15:40) | Served as `/assets/bear-lead.png`. Live path the running server reads: `/private/tmp/mbdsh/packages/dsh-memorybear-admin/assets/icons/png/`. |
| `../dsh-memorybear-admin/assets/icons/png/bear-kb.png` | 47055 | `de7e0bae368af216acbc92b9f8ba8ff456c127b1fbe237328e68f5b1292eb56b` | same Downloads icons folder | yes — SHA match with variant-c-handoff.tgz | `/assets/bear-kb.png` |
| `../dsh-memorybear-admin/assets/icons/png/bear-memory.png` | 44202 | `f7a7a86e920119e3bf45dca32ce2baefb1cec97312189acce565f38917446779` | same Downloads icons folder | yes — SHA match with variant-c-handoff.tgz | `/assets/bear-memory.png` |
| `../dsh-memorybear-admin/assets/icons/png/bear-config.png` | 44692 | `4ddf25063f0c9c1649c8fafc6558083772ff4e61a8340a8467b77b7a07279cdd` | same Downloads icons folder | yes — SHA match with variant-c-handoff.tgz | `/assets/bear-config.png` |
| `../dsh-memorybear-admin/assets/icons/png/bear-demo.png` | 43780 | `2087d04cd3693caf13c2e1ad9da57e61ef96a42f8ce15fdadf2ea787ee9a1107` | same Downloads icons folder | yes — SHA match with variant-c-handoff.tgz | `/assets/bear-demo.png` |
| `../dsh-memorybear-admin/assets/icons/png/bear-delivery.png` | 44683 | `73946e1f3a5d3412c5c2868f71a688646204e936fed308c74e4d9d8c360ad291` | same Downloads icons folder | yes — SHA match with variant-c-handoff.tgz | `/assets/bear-delivery.png` |
| `start.sh` (original path `/tmp/mbdsh-design/dsbot/start.sh`) | 735 | `68157982e908c1933607356682c383527ccc18b355bfc54e1365d352f6d782c7` | Terminal log `/Users/ke/terminals/683477.txt` (2026-11-22, heredoc written but later deleted from disk) | text extracted from the original `cat > ... <<'SH'` command; no Codex FileChange | Outside the npm package. Original script uses `BOSS_UI_HOST=127.0.0.1`; the live 64401 process binds `0.0.0.0`. This note is not in the script. |

## Missing / not recovered

- **package-lock.json / pnpm-lock.yaml**: Never recovered. package.json has no dependencies; a lockfile is not required to start the server.
- **Remainder of `dsh-memorybear-admin` (source, not icons)**: Only the six `assets/icons/png/bear-*.png` files were restored into that package path. The rest of the package tree on disk is still hollow (empty directories). Not required for 64401.
- **Time Machine copy of /private/tmp/mbdsh**: Snapshot com.apple.TimeMachine.2026-11-26-191351.local exists, but mount_apfs was not retried (needs sudo). Paths appear Time Machine excluded. No snapshot files recovered.
- **lsof deleted source files for PID 87354**: No open deleted source FDs; only unlinked boss.log.
- **HTTP static assets from :64401 (as of 2026-11-27 recovery)**: At that time GET / and /app.mjs /styles.css returned 502 because files were missing on disk. Those files have since been restored; see the 2026-11-28 follow-up.

## Inspector final state

- SIGUSR1 was sent to 87354 during the 2026-11-27 recovery; inspector bound `127.0.0.1:9229` only (not `*`).
- After Debugger.disable and websocket disconnect, the inspector remained listening on `127.0.0.1:9229` until PID 87354 was stopped (Runtime.evaluate was never used).
- After the 2026-11-27 switch to PID 76863, port 9229 is free.

## Method notes

- Inspector recovery used Debugger.enable, scriptParsed, Debugger.getScriptSource for every `file:///private/tmp/mbdsh/` URL, then Debugger.disable and disconnect. No Runtime.evaluate, no breakpoints.
- 196 scriptParsed events: 7 mbdsh package files, 188 `node:` builtins, 1 wasm; 0 npm packages.
- Codex extraction used only apply_patch/FileChange content and full-file reads of memorybear-boss-ui targets around 2026-11-20/22; other session content was not saved. No `.jsonl.zstd` journals were opened.
- `public/style.css` (old filename) exists in an earlier Codex add and was intentionally not included; the running server serves `public/styles.css`.
- An earlier incomplete Codex reconstruct of `public/index.html` (SHA `5a623d008a0244f33780d7104a5f5bf2b63ddfce6288d9df9718838438febbab`) was discarded in favor of the late complete read + last FileChange.

## Follow-up 2026-11-28 12:57 Asia/Shanghai

- Running process unchanged: PID **76863**, cwd `/private/tmp/mbdsh/packages/memorybear-boss-ui`, command `/Users/ke/.hermes/node/bin/node src/server.mjs` (via nohup), listen `*:64401`. Files were placed on disk; no restart was needed (server `readFile`s static assets per request).
- **Avatars**: `src/server.mjs` maps `/assets/bear-${key}.png` to `../../dsh-memorybear-admin/assets/icons/png/bear-${key}.png` (keys: lead, kb, memory, config, demo, delivery). Authentic 256×256 RGBA PNGs were found at `/Users/ke/Downloads/mbdsh-bears/icons/` (dated 2026-11-20 13:06) and SHA-256-identical to `variant-c-handoff.tgz` (`handoff-c/bears/`, 2026-11-20). Copied to the live path the 64401 server reads, and to the recovery tree (`assembled/packages/...`, `from-icons/`, and repo `packages/dsh-memorybear-admin/assets/icons/png/`). No placeholder images were invented. Only these six PNGs were written into the otherwise hollow `dsh-memorybear-admin` tree.
- **start.sh**: exact original text (735 bytes, 16 lines) recovered from `/Users/ke/terminals/683477.txt` (the 2026-11-22 `cat > /tmp/mbdsh-design/dsbot/start.sh <<'SH'` heredoc). Written to `/Users/ke/workspace/boss-ui-recovered-20261127/start.sh`, `repo/recover/start.sh`, and restored to `/tmp/mbdsh-design/dsbot/start.sh`. The script contains no secrets. It was **not executed** (it would start 64358 if that port were down). The original script sets `BOSS_UI_HOST=127.0.0.1`; the live process binds `0.0.0.0:64401`. That difference is documented here only, not edited into the script.
- **HTTP check** (both `127.0.0.1:64401` and `192.168.109.4:64401`): `/`, `/api/health`, `/api/bots` all 200. `/api/bots` still lists 总管熊 / `memorybear-lead` (8 bots, unchanged). All six `/assets/bear-*.png` are 200, `Content-Type: image/png`, PNG signature, size > 0 (same byte sizes as the source files). `web.log` still 166 bytes, unmodified.
- **Screenshot** (headless Chrome, isolated user-data-dir, did not take over the interactive desktop): `/Users/ke/workspace/boss-ui-recovered-20261127/screenshots/boss-ui-home-20261128-1257-Asia-Shanghai.png` (1440×1100). Avatars render normally (not broken-image icons). Also copied to the box at `/workspace/boss-ui-recovered-20261127/screenshots/boss-ui-home-20261128-1257-Asia-Shanghai.png`. Screenshot is not committed (binary).
- Protected processes left untouched: 64358 (45838), 64357 (40258), 64400 (41150), Magpie 3425 (51959).
