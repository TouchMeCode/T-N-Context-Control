# v0.4.0 verification record

Release candidate date: 2026-12-22. This file records local verification and
does not claim the extension has been published.

## Scope delivered

- v0.3.1 milestone: Skill Doctor, local/optional model prompt classification,
  resource/script inspection, editable trigger repair and cross-project import.
- v0.3.2 milestone: Git/source review snapshots, actual selected npm check exit
  status, severity rubric, Markdown export and project Code Review Skill.
- v0.4.0: Skill ZIP sharing, bounded independent reviewer requests controlled
  by a coordinator or the main VS Code chat, and a bundled local stdio MCP bridge.

## Verification

- TypeScript compile and production builds for extension and standalone MCP.
- All 132 unit/regression tests passed, covering archives, unsafe paths/links, credentials,
  editable drafts, prompt classification, review schemas, cancellation,
  snapshot isolation, stale check evidence and deleted-file HEAD content.
- A real child-process MCP test checks initialize/initialized, tool discovery,
  prepare/submit/finish, invalid input, ping and clean stdin shutdown.
- VS Code 1.85.0: 14 isolated host checks passed, including real editable
  documents, Skill ZIP import/export, Doctor trigger repair, Review Pack file
  export, real npm compile success/test failure, coordinator/tool flows,
  model input-budget rejection/cancellation and Code Review Skill generation.
- VS Code 1.147.0: the same 14 host checks passed on the newer locally available
  editor, including actual language model tool registration. The AI transport
  remained mocked. See `.vscode-test/qa-swarm-host-modern.log` for the result.
- npm's advisory audit reported zero vulnerabilities in the dependency tree.
- VSIX verification checks packaged version, command registration, source/test
  exclusions, third-party notices, and exact bundle bytes against the local build.

## Independent QA follow-up

Three independent agents reviewed correctness, privacy/safety and test evidence.
All nine confirmed findings were patched and checked again:

- Quoted credentials in source/Doctor/archives are screened before serialization.
- Common auth configuration filenames are blocked in snapshots and archives.
- Git filenames containing pathspec characters cannot expand the approved scope.
- Hard-linked review source is rejected before reading.
- Skill ZIP export preserves edits/redactions from its actual preview document.
- Review Pack export likewise preserves the actual edited preview document.
- Response-limit failures cancel the provider's request token.
- Standalone and main-chat review reports recheck and label source freshness.
- CI no longer presents a non-executing browser helper as a completed QA check.

Regression coverage includes real editor edits before both exports, an actual
bracket-name Git fixture, an outside-workspace hardlink, provider cancellation
with mocked transport, and disk mutation during review. Dashboard browser
inspection remains a manual helper, not automated browser-test evidence.

## What was simulated or remains environment-dependent

Dialog choices are driven by test facades; document editing, filesystem writes,
Git, npm check tasks and the Extension Host are real. AI transports are mocked:
no paid provider calls, live routing-quality evaluation, or real Codex/Claude
native subagent dispatch was performed during release tests. Users select a
configured model and approve a real call when using the feature.

MCP protocol verification does not mean an MCP connection was silently added to
any installed AI client. Review MCP Setup produces configuration for explicit
installation; native subagent availability is controlled by that client.

Cursor/Antigravity and other editor-native APIs are not certified by these tests.
The v0.5.0 generator/token-saving/UI and website work are roadmap items.

No Git push or Marketplace publication is part of this verification.

## Artifact

- `tn-context-control-0.4.0.vsix`: 247,497 bytes; 11 packaged files and 18 commands.
- SHA-256: `e98ce89980817f2af80998b57488a6fcead946a5f6078e5ef4e63a69bea22871`.
- Both packaged JavaScript bundles match the final local production build.
