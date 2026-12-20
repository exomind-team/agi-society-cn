# Administrator editor: security and release boundaries

This is an independent local prototype, not a production administrator service. The ARC137 general, JavaScript, and presentation-layer standards apply. Review is an Agent review, not evidence of human takeover or native-browser acceptance.

## Four separate outcomes

| Action | Current meaning | Must not imply |
| --- | --- | --- |
| Save draft | Write private server-side working data, outside Git objects and history | Public content, completed build, remote sync |
| Confirm formal version | Compare revisions and append a local canonical content commit | Website deployment or remote publication |
| Build / deploy | Not implemented in this prototype | A successful local commit has updated the website |
| Remote sync | Disabled; no push API or credentials | Saving requires GitHub or has pushed to GitHub |

Restore appends a new canonical commit; it does not reset the branch or erase history. Drafts retained after publication require explicit UI status: retained does not mean never published. If a mutation succeeds and the following refresh fails, report the committed revision and refresh failure separately. A timeout or lost response is an uncertain outcome, not permission for a blind retry.

## Trust boundaries

- The CLI binds only to 127.0.0.1. Exact Host and Origin checks mitigate cross-site requests and DNS rebinding; they are **not authentication**. Any local process able to supply these headers can act as the prototype administrator.
- The data root, Git executable, server configuration, environment, and local OS account are trusted. Do not point the prototype at an attacker-writable repository or expose its listener through a tunnel/reverse proxy.
- Sensitive reads include drafts, previews, history, and historical content. They require the same request-origin boundary as writes and are served with `Cache-Control: no-store`.
- Only an explicit static asset allowlist is served. Data roots, `.git`, private drafts, source files, and arbitrary filesystem paths must never become static routes.
- Page IDs are server allowlisted; clients do not supply filesystem destinations, shell commands, Git ref updates, or arbitrary method names. Git is invoked with argument arrays, not through a shell.
- Read-only mode must be enforced in the server dispatcher, not merely by disabled UI controls. Returned capabilities should accurately describe that mode.
- Local private-file modes reduce accidental OS-level exposure; they do not replace user authorization, encrypted backups, or host security. Existing insecure directories must not be described as repaired unless actually checked.

## Content and privacy

The initial editor treats text as text. DOM preview and history must use text nodes, never compile submitted Vue, render raw HTML, or execute expressions. The initial content rejection policy is intentionally conservative, **not a complete sanitizer for arbitrary VitePress Markdown**. Markdown links and other syntax accepted as text must not be fed into a future compiler without a new safe-rendering design.

A real-source text-block adapter must preserve every byte outside its approved region, validate a pinned source revision and region identity, reject offsets moved by concurrent edits, and refuse attempts to turn edited text into frontmatter, Vue, executable code, or new source structure. Do not expose arbitrary offsets as write authority. Unsupported pages remain read-only; never silently strip components or metadata to make a fixture editable.

Private drafts must not enter canonical Git objects/history, generated public artifacts, search indexes, public caches, analytics, or logs. An unpublished commit produced during a failed compare-and-swap may exist as a local unreachable Git object: it must not become readable through the historical-version API or exported by a future synchronization operation. A future Git export must explicitly audit object reachability and private-data policy.

## Concurrency and recovery

- A shared filesystem lock covers draft read-modify-write across cooperating store instances. Draft revision tokens reject stale tabs.
- Canonical update uses Git `update-ref` compare-and-swap; a write racing after preparation cannot overwrite the winner.
- Unexpected process termination may leave the lock directory. Never automatically delete it based only on elapsed time; establish owner inactivity before recovery.
- Filesystem rename gives atomic visibility, not a claim of power-loss durability. Crash recovery, backups, disk-full handling, and postcommit cleanup/refresh uncertainty require dedicated production tests.
- Remote writers, multiple hosts, or network filesystems are not covered by the local-directory lock. Define the authoritative writer and an import/conflict protocol before enabling them.

## Independent tests

Run `node --test tests/security-review.test.mjs` from the project root. The suite uses disposable local data directories, real local Git operations, and direct HTTP-handler requests. It does not open a browser, use external services, or establish network/browser security acceptance.

Historical focused security execution: **17/17 passed** on 2026-10-21. Coverage included draft exclusion from canonical Git objects/history; invalid page paths/actions; unsafe source; stale/concurrent draft writes; Git ref race; restore-as-new-commit; unreachable history; Host/Origin; static traversal; malformed requests; read-only mode; and protected v7 text preservation. The historical result file was not committed and is not part of the current evidence.

Historical UI lifecycle review also ran 16 focused tests. Current automated suite and isolated browser evidence are recorded with the 2026-12-20 candidate and must be rerun for each source revision.

2026-12-20 runtime baseline `eecd632`: `npm test` **126/126 passed** (Node 22.23.4); isolated loopback Git + ego browser passed both review simulation and pinned fixture paths. External operator evidence (not in this repository): `2026-12-02 ARC-02 内网部署验收/evidence/AGI-EDITOR-V2-EGO-20261220-eecd632/`.

## Standalone demonstration (separate release target)

This repository's Pages workflow publishes the **VitePress website**. It does not include this tool. Never replace its `dist-pages/index.html` with the editor. The only Pages destination for the self-contained demo is the separate [ARCJ137442/agi-admin-editor-demo](https://github.com/ARCJ137442/agi-admin-editor-demo) repository (`main`, `/`), whose index opens `admin-editor-demo.html`. A source-branch push here does not update that site.

For an approved demo release, compare the standalone file built by `npm run build:demo` with the committed artifact and the separate repository's default file and versioned snapshot. Record the source revision and SHA-256, obtain independent review of the actual pair, then verify the public response and reset behavior. Publish only the static interface and its release metadata. It uses page memory only: no server storage, accounts, reviewer identities, or publishing API. The following production gates concern the service, not the standalone HTML.

Historical note (2026-10-21): an ordinary Playwright Chromium launch failed before opening a page with a socket permission error. A later ego-browser loopback check does not imply native IME, accessibility, production browser, or authentication acceptance.

## Before any public or production exposure

Do not release until all of these are implemented and verified against the actual deployment:

1. Administrator identity, session lifecycle, authorization on every read/write/history/preview path, CSRF protection, HTTPS, and audit attribution.
2. Least-privilege filesystem/service permissions, secret management, no arbitrary Git command capability, explicit remote synchronization authorization.
3. A safe bounded source-edit model and isolated build/preview environment with no credential or network access inherited from the administrator service.
4. Immutable build outputs, content/link validation, atomic deployment, and a failed-build policy that keeps the previous live site.
5. Backup/restore drills, stale-lock recovery, crash/disk-full testing, reconciliation of uncertain write outcomes, and concurrent-writer coverage for the actual storage topology.
6. Native-browser tests for navigation races, cancel/close, keyboard, IME, focus, read-only mode, conflict recovery, and refresh-after-commit failure; accessibility and responsive review.
7. Verified draft/history privacy through the real proxy, caching, search, logging, and export paths.

Passing focused prototype tests does not clear these production gates. No production changes, remote pushes, credentials, or browser-security workarounds are part of this review.
