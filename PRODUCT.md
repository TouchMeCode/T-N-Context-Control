# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The interface runs in VS Code webviews and native editor controls. This is an
editor extension, not an independently hosted website.

## Users

People using multiple AI coding tools for real work across several projects.
The owner explicitly prioritizes multi-project workflows over a beginner-only
single-session dashboard.

## Product Purpose

Keep users aware of context and quota, preserve usable handoffs, make reusable
Skills maintainable and shareable, and support evidence-based AI code reviews.

## Operating Context

VS Code is the reference host. Codex and Claude conversation adapters already
exist. Main-chat review coordination should work through a local MCP bridge
for Codex/Claude and a language model tool for VS Code Chat where supported.
Cursor and Antigravity are future compatibility targets, not verified claims.

## Capabilities and Constraints

- Monitoring, handoffs, Skill inspection/sharing and review snapshots run locally.
- Model-assisted review is explicit; remote providers can receive selected code
  and consume provider quota. Never claim these calls are free or local.
- Context capacity and account quota must remain visibly distinct.
- Never represent missing data or checks not run as successful results.
- The main chat coordinates reviewers. MCP alone cannot spawn native subagents.

## Brand Commitments

T&N Context Control, by T&N Control. Clear, direct copy; an understandable,
complete interface with low clutter, as requested by the owner.

## Product Principles

- Preserve project identity and evidence throughout every operation.
- Start with the multi-project work queue; expand detail when needed.
- Show a useful next action, rather than an unexplained gauge.
- Make AI usage and cost/quota implications explicit at dispatch.

## Confirmed next release direction

The owner targets v0.5.0 in January 2027 with MCP Server Generator (TypeScript
and Python scaffolds, tool schema, tests, static safety checks and optional AI
authoring), an opt-in token-saving mode, and a revised multi-project interface.
Exact visual concepts and measured token-saving claims remain undecided. A
product website and SKILL.md editor are planned after v0.4.0, not implemented
as part of this extension release.
