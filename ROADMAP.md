# T&N Context Control — Product Roadmap

Last updated: 2026-12-22

## Release sequence

- **0.3.0 — Skill Builder:** released. Conversation-to-Skill drafting and preview.
- **0.3.1 — Skill Doctor milestone:** trigger breadth/specificity, positive and
  negative prompt checks, references/scripts inspection, edit existing Skills,
  import from other projects. Included in the 0.4.0 package, not omitted.
- **0.3.2 — Code Review Pack milestone:** Git diff/source snapshots, selected
  compile/test/lint evidence, severity rubric, exported reports and reusable
  project review Skills. Included in the 0.4.0 package, not omitted.
- **0.4.0 — AI review coordination and sharing:** main-chat-controlled review
  tasks through VS Code tools and a local Codex/Claude MCP bridge; coordinator
  and independent reviewer requests; Skill ZIP import/export. Implementation
  is complete in the local release candidate; packaging and release checks are
  recorded in the release QA notes. Marketplace publication remains separate.
- **0.5.0 — January 2027 target:** MCP Server Generator, token-saving controls,
  multi-project Cockpit/Dashboard redesign, and editor compatibility work.

The 0.3.1/0.3.2 labels describe the agreed feature milestones. They are bundled
in 0.4.0 rather than represented as separately published releases.

## v0.5.0 requirements captured from the owner

- Generate TypeScript/Python MCP scaffolds, tool schemas, tests and static
  safety checks; optional AI-assisted authoring is explicitly opt-in.
- A token-saving mode switch in the interface, scoped to each project: select
  necessary context, avoid repeated data, and set reviewer/context budgets.
  Measure on comparable workloads and label estimates; do not promise a fixed
  savings percentage or control over other applications' private chat internals.
- Prioritize experienced users managing several projects: a work queue of
  project status, context, quota and pending actions; keep the sidebar scoped
  to the active project. Put deeper details behind deliberate expansion.
- Make project identity, source freshness, missing data, scan failure and quota
  resets unambiguous. A stale reading must not pretend to be a provider update.
- Verify Cursor/Antigravity and other editors individually before announcing
  their native conversation or AI API support.

The detailed brief is in [docs/v0.5-product-brief.md](docs/v0.5-product-brief.md).
January is a planning target, not a claim these features already exist.

## Website after v0.4.0

Build a developer-product website introducing Context Control and allowing
users to read/customize `SKILL.md`. Vercel/Supabase are reference examples from
the owner; visual direction, hosting and account/storage choices are still open.

## Product direction

Context Control should become the local control center for AI-assisted work,
not a monitor tied to one provider or one editor. A user should be able to move
between AI models, coding agents, and compatible IDEs without losing context,
quota visibility, project state, or a usable handoff.

Everything remains local-first: conversation content and source code stay on
the user's machine unless the user explicitly chooses to export or share them.

## Provider expansion

Planned research order:

1. **Gemini** — inspect real Gemini CLI / coding-agent session storage, model
   metadata, context usage, and any locally recorded quota information.
2. **Cursor** — support Cursor-native conversations in addition to running the
   existing Claude Code or Codex adapters inside Cursor.
3. **Antigravity and other AI-first IDEs** — verify their actual product name,
   storage location, schema, and extension compatibility before implementation.
4. **Additional tools** — evaluate GitHub Copilot Chat, Continue, Windsurf-native
   conversations, and other widely used local AI coding agents.

An adapter must not be enabled by default until it has been verified against
real data. Missing provider fields must be shown as unavailable, never replaced
with plausible-looking invented values.

## Editor and distribution expansion

- Keep VS Code as the reference host.
- Test the packaged extension in Cursor and Windsurf on every release.
- Research Antigravity and other VS Code-compatible editors individually.
- Publish through the appropriate extension registries where possible, while
  retaining a small standalone VSIX for manual installation.
- Keep commands, settings, webviews, accessibility, and local privacy behavior
  consistent across supported hosts.

## Cross-provider architecture

Each adapter should report capabilities explicitly:

- conversation messages and roles;
- active model and ordered model-switch history;
- current context tokens and context-window size;
- provider quota/rate-limit windows and reset times, when genuinely reported;
- project/workspace association;
- edited or referenced files;
- token/cost breakdown when reliable.

The UI must continue to separate **context usage** from **provider quota**.
Sessions remain the primary unit even when the user switches models. Context
uses the latest provider-reported state, while cost is accumulated per message
using the model active for that message.

## Handoff direction

- Preserve every meaningful conversation turn without silent trimming.
- Carry initial and latest user intent, decisions, pending work, referenced
  files, active model, and model history.
- Produce a provider-neutral continuation prompt that another AI can use
  without requiring the user to explain the project again.
- Improve local summarization without sending private conversations to a remote
  service by default.

## Reusable Skills

Version 0.3.0 introduces the local Conversation-to-Skill workflow:

- create an editable `SKILL.md` draft from the active project's conversation;
- target Universal Agent Skills, Codex, Claude Code, or Gemini CLI;
- preview before writing and confirm before replacing an existing Skill;
- block likely credentials and warn about dangerous commands or private paths.

The Doctor/import/prompt-test follow-ups are implemented for the 0.4.0 release
candidate. Further work includes deeper activation evaluation and optional
AI-assisted authoring with explicit provider and budget selection.

## Quality gates for a new provider or editor

Before calling support stable:

1. Capture representative real sessions, including long sessions, model
   switches, tool calls, malformed/torn writes, and provider limit events.
2. Document the observed schema and which fields are authoritative.
3. Add fixtures and regression tests for incremental parsing and metadata.
4. Measure activation, refresh, dashboard cold/warm performance, and memory.
5. Verify context and quota labels cannot be confused.
6. Verify generated handoffs allow a fresh AI session to continue the work.
7. Test light/dark themes, keyboard access, and color-independent status text.
8. Package and smoke-test the production VSIX in each claimed editor.

