# How Open Everywhere was built

[Tommy Long](https://tommylong.com) built Open Everywhere in five months, from an empty repository
to a public release, by directing a fleet of AI coding agents. He set the direction and made the
design calls. The agents wrote almost all of the code, and a chain of automatic checks decided what
could land.

This page describes that chain, which every change on `main` went through.

## The numbers

By 8 December 2026, 168 days after the first commit:

- **3,537** commits and **1,373** merged pull requests.
- **1,032** pull requests were opened by cloud agents.
- **79%** of commits were co-written with Claude.
- **33 minutes** is the median time from a pull request opening to its merge.
- **1.2 lines of tests** back every line of product code (measured on 2 December 2026).
- The first running agent came one hour after the first commit.

## The factory

**Direction.** One person decides what to build and makes the design calls. A long-running Claude
Code session turns those decisions into work. It keeps the backlog in an issue tracker, picks the
next change and decides when a change is ready to land.

**Building.** For most of the project, a Claude Code run in a cloud sandbox wrote each change. Each
run worked on its own branch and opened its own pull request. Today the orchestrating session
writes most changes itself and the cloud runs prove them.

**Proof.** Before a code change lands, a cloud sandbox runs four gates on the pull request's exact
head commit: typecheck, unit tests, build and integration tests. The result becomes a required
`oe/cloud-proof` status and the development repository's `main` branch refuses a merge without it.
[The `oe/cloud-proof` lane](../deploy/cloud-proof.md) describes the evidence and its trust model.

**Review.** A separate reviewer agent reads each code change cold, without the author's notes. It
returns one verdict: land, fix first or bounce. A change lands only on a land verdict, or after its
author fixes every finding.

**Ship.** A release candidate deploys to a live test deployment. An end-to-end board then drives
real Slack, Notion and GitHub with messages from test users and checks what the agent did. The
orchestrating session judges each red result, and a serious one stops the release. More than 260
releases went through this board.

**Release.** Development happens in a private repository. A change that passes the board is copied
to this public repository. The packages publish to npm through trusted publishing, so no npm token
exists anywhere ([Publishing to npm](../dev/publishing.md)).

## Where to look

- [AGENTS.md](../../AGENTS.md) is the guide every coding agent reads before it changes this
  repository.
- [Testing](../extending/testing.md) says which tier each test belongs to.
- [The `oe/cloud-proof` lane](../deploy/cloud-proof.md) shows how a sandbox proof becomes a status
  that a deploy gate accepts.

This section of the docs is about the project, not the product. The agent does not read it.
