# Context Control

> by **T&N Control**

A VSCode / Cursor / Windsurf extension that **monitors AI coding context usage**
of your local AI assistant conversations (Claude Code, Codex, Cline) and warns
you before the context window fills up — then generates a portable **handoff**
markdown you can paste into another AI session.

Monitoring, handoffs, Skill inspection/sharing and Review Packs run locally.
Optional AI review and Skill activation tests use a model you select in the
editor. They can send selected source or metadata to its provider and consume
provider quota/billing; you review the scope and approve before dispatch.

Future provider/editor work—including Gemini, Cursor-native conversations,
Antigravity, and other AI coding tools—is tracked in the
[product roadmap](https://github.com/TouchMeCode/T-N-Context-Control/blob/main/ROADMAP.md).

## What it does

- Reads conversation history from local storage (no API keys, no network).
- Tracks token usage against the model's real context window.
- Shows an explicit live context reading (`CC Ctx: 45%`) and, when reported,
  a separate provider-quota reading (`CC Quota: LIMIT · Ctx: 76.1%`).
- Warns at a configurable threshold, alerts when critical.
- Predicts how many messages remain until critical, and estimates cost.
- A **Cockpit** side panel with live gauges: context usage **and** your provider
  quota (Codex 5-hour & weekly limits, with a live reset countdown) — no login
  or API key, read straight from local files.
- A **Dashboard** charting every session across tools: ranked context meters
  with the warning/critical thresholds drawn on the track, provider-quota
  meters with a live reset countdown, and estimated cost by project — with the
  full sortable table underneath.
- Generates a structured handoff (`.md`) with the initial/latest request,
  model-switch history, decisions, TODOs, referenced files, and a full-fidelity
  timeline of every meaningful user/assistant turn—without `trimmed` gaps.
- Keeps Generate Handoff scoped to the active project. In a multi-root window,
  it asks which project to use when the active editor does not identify one.
- Turns the active project's conversation into an editable, reusable Agent
  Skill for Codex, Claude Code, Gemini CLI, or the portable `.agents/skills`
  location. Drafting and validation stay local, and nothing is saved until the
  user reviews the preview.
- **Skill Doctor** checks activation descriptions, sample prompts, referenced
  files and scripts, and helps edit an existing Skill.
- Imports/exports Skill ZIPs with supporting files, including Skills from
  another project. Imported scripts are never executed automatically.
- Builds **Code Review Packs** from a stable Git/source snapshot, collects
  selected compile/test/lint results, and exports evidence for another AI.
- Keeps the main AI chat in control of independent code reviewers through a
  VS Code chat tool or a local MCP bridge for compatible Codex/Claude hosts.

## Token counting

- **Claude Code** exposes real token counts in each message's `usage` field, and
  **Codex** reports its real `model_context_window` — Context Control uses those
  directly (most accurate).
- For sources without usage data, it falls back to a characters-per-token
  estimate. (Up to 0.2.2 this used `tiktoken`, which was itself only an
  approximation for Claude models while accounting for ~11MB of the download.)

Session files are read **incrementally** — each refresh reads only the bytes
appended since the last one, so tracking a 50MB conversation costs about two
milliseconds per turn rather than a full re-parse.

## Install

**VS Code** — open the Extensions panel (`Ctrl+Shift+X`), search **“T&N Context
Control”**, and click **Install**. Or run:

```bash
code --install-extension tn-control.tn-context-control
```

**Windsurf / Cursor** — install the packaged file: Extensions panel → `…` →
**Install from VSIX…** → pick `tn-context-control-<version>.vsix`.
(An Open VSX listing for in-app search is planned.)

## Getting started

1. Install the extension and **reload** the window.
2. Open a folder where you use an AI coding assistant (Claude Code / Codex / Cline).
3. A status bar item appears bottom-right, e.g. `CC Ctx: 45% 116k/258k`
   — `Ctx` is your current context-window usage, not your account quota. Hover it for tokens/message, an estimate
   of how many messages remain until critical, and cost.
4. It turns **yellow** at the warning threshold and **red** when critical.
5. Run a command (`Ctrl+Shift+P` → type “Context Control”):
   - **Open Dashboard** — every session across tools, sorted by usage.
   - **Generate Handoff** — writes a portable summary `.md` to `.ai-memory/` so
     you can continue the work in a fresh AI session before you run out of context.
   - **Create Skill from Conversation** — creates a local `SKILL.md` draft,
     lets you edit it, checks it for risky content, and saves it only after confirmation.

### Develop from source

```bash
npm install
npm run bundle   # production bundle (or: npm run compile)
npm test         # run the unit tests
npm run test:host # isolated tests in the real VS Code Extension Host
```

Press **F5** to launch an Extension Development Host.

### Create a project Skill

Run **Context Control: Create Skill from Conversation**. The command uses the
newest matching Codex or Claude Code conversation in the selected project.
Choose a kebab-case name, describe when the Skill should activate, then choose
the destination:

| Target | Project directory |
|--------|-------------------|
| Universal / Codex | `.agents/skills/<name>/SKILL.md` |
| Claude Code | `.claude/skills/<name>/SKILL.md` |
| Gemini CLI | `.gemini/skills/<name>/SKILL.md` |

Edit the Markdown draft, then click the **Save Skill** icon in the editor
toolbar, use **Context Control: Save Skill Draft**, or click **Save Skill** in
the notification. The
local generator provides a general workflow and recent conversation excerpts;
review them for reusable instructions and remove one-off or private details.
It does not call an AI model or verify assistant claims. Invalid YAML and
recognized credential patterns block saving. Command and user-path warnings
can be reviewed before proceeding. Existing Skills require confirmation to
replace; linked destinations and unsaved editor changes are protected.

Start a new agent session in the project after saving. Gemini is an export
target in this release; reading Gemini conversation history is still planned.

## Commands

| Command | Description |
|---------|-------------|
| `Context Control: Scan Conversations` | Scan local storage and analyze the newest session |
| `Context Control: Show Context Status` | Show current token usage, ETA, and cost |
| `Context Control: Open Dashboard` | List all sessions sorted by usage |
| `Context Control: Generate Handoff` | Build a handoff and write it to `.md` |
| `Context Control: Create Skill from Conversation` | Preview, validate, and save a reusable project Skill |
| `Context Control: Skill Doctor` | Check triggers, prompt examples, references and scripts; edit an existing Skill |
| `Context Control: Import Skill` | Preview and install a ZIP, Markdown file or another project's SKILL.md |
| `Context Control: Export Skill ZIP` | Package a Skill and its supporting resources for sharing |
| `Context Control: Export Code Review Pack` | Capture source, Git diff and available check evidence |
| `Context Control: Run Review Checks` | Run selected npm compile/test/lint scripts and record exit status |
| `Context Control: Start AI Review Team` | Select coordinator/reviewer models and consolidate independent reviews |
| `Context Control: Create Code Review Skill` | Create a reusable, editable review Skill for this project |
| `Context Control: Review MCP Setup` | Show connection settings for the bundled local review MCP server |
| `Context Control: Save Skill Draft` | Save the active Skill preview after validation |
| `Context Control: Export Handoff to .md` | Alias of Generate Handoff |
| `Context Control: Open Cockpit` | Reveal the sidebar gauges |
| `Context Control: Show Logs` | Open the diagnostics output channel |

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `contextControl.warningThreshold` | `75` | % usage that triggers a warning |
| `contextControl.criticalThreshold` | `90` | % usage that triggers a critical alert |
| `contextControl.quotaWarningThreshold` | `80` | % provider quota that triggers a warning |
| `contextControl.quotaCriticalThreshold` | `95` | % provider quota that triggers a critical alert |
| `contextControl.outputDir` | `.ai-memory` | Where handoff files are written (relative to workspace) |
| `contextControl.adapters` | `["claude-code", "codex"]` | Which adapters to enable; Cline is available as an opt-in preview |

## Skill Doctor and sharing

Open a saved `SKILL.md` and run **Skill Doctor**. Enter one prompt that should
activate it and one that should not. Local wording checks are heuristics. If
your editor exposes models, you may opt into one selected-model classification
request after reviewing its quota and data-transmission implications. This
tests routing wording, not guaranteed activation in every AI host.

The report checks referenced files and scans script text without running it.
Choose **Edit Skill** or **Improve Trigger** to edit the original in the editor;
changes stay unsaved for review. **Import Skill** accepts a ZIP, standalone
Markdown, or another project's `SKILL.md` together with its supporting files.
**Export Skill ZIP** opens an editable manifest and lists captured resources.
Manifest edits are included in the ZIP; restart export to refresh resources.

Imports reject unsafe paths, linked resources, likely credentials and oversized
archives (5 MB compressed, 2 MB expanded, up to 100 files). Resource-bearing
Skills are installed into a new folder rather than merged into an existing
tree. Review resources before sharing or loading them into an AI host: the
extension never executes imported scripts, but a host can execute Skill hooks
or dynamic instructions after you install the Skill.

## Code review workflow

1. Save your source files and select the Git repository root. Use **Run Review
   Checks** to choose source scope and the npm compile/test/lint scripts to run.
   Scripts and lifecycle hooks execute project code only after confirmation;
   progress can be cancelled and terminal output remains visible in editor tasks.
2. Use **Export Code Review Pack** with the same source scope to collect HEAD,
   Git diff, numbered source and matching check exit statuses. Deleted files
   use their HEAD content and findings are marked as HEAD line references. Save the Markdown
   report, including your preview edits, or create a reusable **Code Review Skill**. A missing script or stale
   check is shown as not-run, never passed. Non-npm results can be added manually
   by the user to a saved report; this release does not execute Python or other
   build systems automatically.
3. **Start AI Review Team** selects a coordinator and reviewer model from the
   editor's configured providers. The coordinator plans two or three roles;
   isolated reviewer requests run at most two at once; the coordinator synthesizes
   their findings. At most five requests, no automated retries/fallback providers.
4. In compatible VS Code Chat, attach **#tnReviewTeam** and ask the main chat to
   dispatch distinct correctness/security/tests assignments. Results return to
   that chat for consolidation; this path uses up to three reviewer requests.
5. For Codex/Claude, run **Review MCP Setup** and add the shown stdio server in
   your host's MCP settings. Requires Node.js 18+ and Git. Ask the main chat to
   call `prepare_review`, dispatch native subagents if supported, submit actual
   role results with `submit_review`, then call `finish_review`. The server
   never spawns AI agents or calls a model itself. Sequential fallback must be
   disclosed when the calling host cannot spawn subagents.

Review scope is limited to 30 files, 256 KB per file and 180,000 characters total.
Oversized or private inputs stop with an explanation; they are not trimmed.
No files are changed by review models, and no tools are supplied to them.
Finding severity and file/line locations are validated; the explanation itself
still requires human or main-chat verification. Failed/cancelled roles remain
visible. Source freshness is checked again after AI review; changed or unreadable
source is flagged in the report. Evidence is bound to the selected source snapshot, not a guarantee about
unselected files. Editor APIs differ: local workflows remain usable without
model/tool APIs; Cursor and Antigravity AI integration is not yet verified.

## Supported conversation adapters

| Adapter | Status |
|---------|--------|
| **Claude Code** | ✅ Verified against real storage (`~/.claude/projects/*.jsonl`) |
| **Codex CLI** | ✅ Verified against real storage (`~/.codex/sessions/**/rollout-*.jsonl`). Uses the provider-reported `model_context_window`. Cost is not estimated (no GPT pricing table). |
| **Cline** | ⚠️ Opt-in preview implemented from public docs, **not yet verified**. See `// TODO:` markers in `src/adapters/cline.ts`. |

## Known limitations

- Where a provider does not report real usage, token counts are a
  characters-per-token estimate.
- The Cline adapter is unverified — field names/paths may differ per version.
- The handoff generator is rule-based (regex/keyword), not LLM-powered, so its
  summaries are best-effort.
- Skill drafts are deterministic and local rather than LLM-generated. Review
  and edit the preview before saving it as project instructions.
- Context window is inferred per model (Opus/Sonnet 4.5+ → 1M, Haiku/older → 200k)
  unless the provider reports it (Codex). If usage exceeds the inferred window,
  the limit is escalated so usage never reports a nonsensical >100%.
- Cost is estimated from published Claude prices (Opus $5/$25, Sonnet $3/$15,
  Haiku $1/$5 per 1M; cache read ×0.1, write ×1.25–2.0). GPT/other providers are
  not priced.
- **Live session-quota percentages** are available from Codex. Claude Code does
  not expose the percentage leading up to its limit, but its local transcript
  records a rejection when the 5-hour or weekly limit is actually hit; Context
  Control shows that as `Quota: LIMIT` and clears it after reset or a successful
  response. Context and quota are always labelled separately.

## Reporting a problem

Run **Context Control: Show Logs** and include the output — it records adapter
failures, scan timings, and watcher errors. Bugs can be filed through
[GitHub Issues](https://github.com/TouchMeCode/T-N-Context-Control/issues) or the
extension's Marketplace Q&A tab.

## Privacy

Monitoring, handoffs and local Skill/Review Pack operations do not send data to
a model. Optional AI activation tests send the Skill description and sample
prompts; optional AI reviews send the chosen snapshot, assignments and review
results to the selected model provider after confirmation. Its existing
authentication, permissions, quota and billing apply. There is no telemetry or
automatic model fallback. The local MCP bridge reads only its pinned workspace,
keeps review sessions in memory, and has no HTTP listener or model credentials;
your calling AI host controls how it uses returned source data.
`docs/research/findings.md` and the `.ai-memory/` output folder are gitignored.

## License

Source-available proprietary — © 2026 T&N Control. The code may be viewed and
forked through GitHub, and official releases may be used as described in
`LICENSE`; modification, redistribution, and commercial exploitation require
prior written permission. This is not an open-source license.
