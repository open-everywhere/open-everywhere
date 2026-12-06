<div align="center">

<img src="./brand/svg/mark-animated.svg" width="128" alt="Open Everywhere logo">

# Open Everywhere

### Your team's AI chief of staff. On infrastructure you own.

An open-source AI teammate for the whole organisation. It works in the chat and the tools your
team already uses. It keeps one conversation going with each person and each team, it gets the
work done, and it asks a person before anything risky. You run it on your own infrastructure,
and every rule it follows is code in your own repository.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![npm](https://img.shields.io/npm/v/@open-everywhere/core?label=npm&color=e8802c)](https://www.npmjs.com/package/@open-everywhere/core)
[![DCO](https://img.shields.io/badge/contributions-DCO-green.svg)](./CONTRIBUTING.md)

**[What it does](#do-your-work-where-you-already-are)** · **[Your ground](#your-ground-end-to-end)** · **[Start](#start)** · **[Docs](./docs/README.md)**

<br>

<img src="./docs/assets/readme/hero.webp" width="880" alt="In Slack, Open Everywhere sends Lena a short morning brief, flags a meeting that clashes with her launch review, and answers 'what needs me?' with what, why and where across Linear, Notion and HubSpot">

</div>

---

## Do your work where you already are

Nobody wants to build an agent. People want their day to be easier. Tag Open Everywhere in Slack
or Microsoft Teams and ask in plain words. It reads what your team has written, does the work
across your tools and comes back to the same conversation.

It comes ready for Slack, Microsoft Teams, Discord, Notion, GitHub and Linear. Those six are a
starting set. It connects to any other system with an MCP server, and adding one is a single pull
request.

<table>
<tr>
<td width="50%"><img src="./docs/assets/readme/tile-brief.jpg" alt="A morning brief in Slack lists a budget waiting for sign-off, a launch review at 15:00 and an unanswered question"><br><b>A brief each morning.</b> Say yes once and it sends a short list of what needs you today. Check-ins later in the day post only when something needs you.</td>
<td width="50%"><img src="./docs/assets/readme/tile-ask.jpg" alt="Lena asks 'what needs me?' and gets three items, each with where it lives: Linear, Notion and HubSpot"><br><b>Ask what needs you.</b> It answers with what, why and where, across the apps you connect.</td>
</tr>
<tr>
<td width="50%"><img src="./docs/assets/readme/tile-conversation.jpg" alt="A refund policy question from Slack is settled in a Notion page comment and the agent keeps what it learned"><br><b>One conversation across your apps.</b> A question raised in Slack gets settled in Notion and the answer follows the work.</td>
<td width="50%"><img src="./docs/assets/readme/tile-habits.jpg" alt="The agent offers to list Lena's Linear issues every Monday, because she asked for them in three of the last five weeks"><br><b>It notices habits.</b> Work you repeat can become a routine. Nothing runs until you say yes.</td>
</tr>
</table>

## It improves itself, and you can read every rule

Ask for something it cannot do yet and it proposes the change: a new connection, wider access or
a new agent for a channel. Each change is a pull request against the config in your own
repository, and a person merges it. The merge is the approval.

Before anything risky, it asks in the thread. Spend caps stop a job that runs away. Every action
goes into an append-only, hash-chained audit log in your own Postgres.

<table>
<tr>
<td width="50%"><img src="./docs/assets/readme/tile-connect.jpg" alt="A merged pull request adds HubSpot's MCP server to the agent's config, approved and deployed. HubSpot is not one of the six built-in platforms"><br><b>Connect a new system by asking.</b> It opens the pull request. An admin merges it and the new tools are live.</td>
<td width="50%"><img src="./docs/assets/readme/tile-access.jpg" alt="A pull request gives the finance domain read access to Notion, with a note on exactly what it would expose"><br><b>Access by pull request.</b> It says what it cannot reach, writes the exact change and what it would expose, then waits.</td>
</tr>
<tr>
<td width="50%"><img src="./docs/assets/readme/tile-caps.jpg" alt="Monthly spend caps for a room, the workspace and a person, with the room's cap reached"><br><b>A runaway job stops itself.</b> Monthly caps per room, workspace and person. Every dollar has a name on it.</td>
<td width="50%"><img src="./docs/assets/readme/tile-audit.jpg" alt="Six audit log rows from one overnight payment alert, each linked to the one before by a hash"><br><b>A record you can check.</b> Each row is chained to the one before, and a verifier reports any broken link.</td>
</tr>
</table>

## Your ground, end to end

For the CTO who wants this for the whole organisation, on infrastructure they control.

<img src="./docs/assets/readme/ground.jpg" width="880" alt="The sovereignty report's map of one deployment: what runs on your own servers, which companies hold the rest, and a database in London that a US company still operates. The report says so.">

| | What you control |
|---|---|
| **Data** | Memory, the audit log and the encrypted credentials live in the Postgres you choose. Config lives in your Git repository. No Open Everywhere vendor runs your deployment. On Vercel, Vercel also holds the key that decrypts the credentials. |
| **The inference path** | Which model runs each role, which providers may serve it, the region and retention terms its calls must meet, and the gateway they go through. Using an open-weights model is one decision. Who serves it, and where, is the rest. |
| **Models** | One setting, `models.stack`, moves every model role at once. Three stacks ship: American closed, Chinese open-weights and European open-weights. A live test checks which models really ran. |
| **Control** | Approvals, spend caps and declared network access. On Vercel, the firewall adds keys to the sandbox's outbound calls, so the sandbox does not hold them. The [honesty ledger](./docs/security/honesty-ledger.md#known-limitations) records two exceptions. |

`npx oe sovereignty` prints, for your own deployment, where each piece of data lives and which
company could be compelled to hand it over. The model provider sees each prompt it serves, and the
chat platform keeps its messages. No outside witness anchors the audit chain yet. The [data map](./docs/security/sovereignty.md#the-data-map) sets
out every limit, and [Your agent, your ground](./docs/introduction/your-agent-your-ground.md)
makes the case.

## Start

```bash
npm create @open-everywhere my-agent
```

Then open the new app in your coding agent and ask it to finish the setup. The app carries the
instructions, the ops MCP server and the setup skill that the agent needs. The skill tells it to run each
command only with your consent, and you type secrets into your own terminal. See the
[quick start](./docs/introduction/quick-start.md).

<p align="center"><img src="./docs/assets/readme/tile-setup.jpg" width="440" alt="A coding agent scaffolds the app and runs a setup check against the live deployment"></p>

## Built by one engineer and a fleet of agents

<img src="./docs/assets/readme/tile-built.jpg" width="300" align="right" alt="Four numbers: 33 minutes median from a pull request opening to merging, 1,032 pull requests written by cloud agents, 79% of commits co-written with Claude, 1.2 lines of tests for every line of product">

[Tommy Long](https://tommylong.com) built Open Everywhere in five months, from an empty repository
to a public release, by directing a fleet of AI coding agents. By 1 December 2026 that came to 3,527
commits and 1,363 pull requests. Every pull request is reviewed and proved before it lands, and
end-to-end tests drive real Slack, Notion and GitHub before every release.

<br clear="right">

## How it works

- **One identity across six platforms.** Every message resolves to one identity model, and a lint
  checks each platform against one shared contract. [Platforms](#platforms) ·
  [contract](./docs/extending/chat-surface-contract.md)
- **One deployment for the whole organisation.** Access binds at four scopes: org, tenant, domain
  and surface. Each domain names the memory it uses and can bind its own credentials. Private surfaces
  and DMs stay walled off. [Access and scoping](./docs/how-it-works/access-and-scoping.md)
- **Approvals on your terms.** A judge lets an act skip the approval card only when it cites a
  pre-approval rule in your repository. [Security model](./docs/security/security-model.md) ·
  [pre-approval rules](./docs/how-it-works/pre-approval-rules.md)
- **Routines that spend nothing on a "no".** A routine can carry a condition. The host checks it
  before any model runs, so a "no" costs one audit row. [Routines](./docs/capabilities/proactivity-and-routines.md)
- **Engineering work when a team needs it.** It can check out a repository, make a change and open
  a pull request behind an approval, under its own GitHub App identity.
  [Source control](./docs/capabilities/source-control.md)
- **Built on eve.** eve is the agent engine. Open Everywhere is the governance layer on top of it.
  [Built on eve](./docs/introduction/built-on-eve.md)

## Where it runs

**Vercel with Neon Postgres is the one host that this project runs end to end.** A Docker route
is partly proven: on 0.3.0 the Docker Compose stack answered one real turn, with two open caveats,
and no test drives a turn on every change. The
[deployment contract](./docs/deploy/contract.md) states what each route has proven, and the
[hosting comparison](./docs/deploy/platforms/comparison.md) covers other hosts.

## Platforms

| Platform | Tenant | Surface (one container) | Invoke with | Guide |
|---|---|---|---|---|
| **Slack** | workspace | channel / DM | `@mention` | [slack.md](./docs/deploy/surfaces/slack.md) |
| **Microsoft Teams** | tenant | channel / chat | `@mention` | [teams.md](./docs/deploy/surfaces/teams.md) |
| **Discord** | guild (server) | channel | `@mention` (relay) or slash command | [discord.md](./docs/deploy/surfaces/discord.md) |
| **GitHub** | repository owner | repository | `@mention` on an issue or pull request | [github.md](./docs/deploy/surfaces/github.md) |
| **Linear** | organization | team | assign or mention on an issue | [linear.md](./docs/deploy/surfaces/linear.md) |
| **Notion** | workspace | page | name it in a page comment | [notion.md](./docs/deploy/surfaces/notion.md) |

The scaffold mounts Slack, Notion and GitHub. The
[support matrix](./docs/deploy/surfaces/support-matrix.md) shows which features are live-verified
on each chat platform.

## Other ways to start

- **Deploy button.** [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/open-everywhere/open-everywhere)
  Then add Neon from the Vercel Marketplace and follow the
  [setup runbook](./docs/deploy/setup-runbook.md).
- **From a clone.** Node 24 is required.

  ```bash
  git clone https://github.com/open-everywhere/open-everywhere
  cd open-everywhere
  npm install
  cp .env.example .env.local      # fill in AI_GATEWAY_API_KEY (or run `eve link`)
  npm run dev                     # boots the agent on http://localhost:3000
  ```

## Documentation

The full manual lives in **[docs/](./docs/README.md)**. Starting points:

| | |
|---|---|
| **Start here** | [What is Open Everywhere](./docs/introduction/what-is-open-everywhere.md) · [Quick start](./docs/introduction/quick-start.md) · [Core concepts](./docs/introduction/core-concepts.md) |
| **Understand it** | [How it works](./docs/how-it-works/access-and-scoping.md) · [Memory](./docs/capabilities/memory.md) · [Security model](./docs/security/security-model.md) |
| **Set it up** | [Setup runbook](./docs/deploy/setup-runbook.md) · [platform guides](./docs/deploy/surfaces/) · [Vercel deploy](./docs/deploy/platforms/vercel.md) |
| **Extend it** | [The adapter model](./docs/extending/adapter-model.md) · [Hosting overview](./docs/deploy/hosting-overview.md) · [Config reference](./docs/deploy/configuration-reference.md) |
| **Contribute** | [CONTRIBUTING](./CONTRIBUTING.md) · [security policy](./SECURITY.md) · [code of conduct](./CODE_OF_CONDUCT.md) · [support](./SUPPORT.md) |

## Telemetry

A running app sends anonymous usage telemetry by default. Turn it off with the setting
`telemetry: { enabled: false }` in `agent/settings/settings.ts`, or with `DO_NOT_TRACK=1` on the
deployment. The events never carry message content, memory, DM data, or a workspace, channel or user id.
[docs/deploy/telemetry.md](./docs/deploy/telemetry.md) discloses every event, and
the setting `telemetry.debug: true` prints each payload instead of sending it.
eve's own CLI telemetry is off: every npm script that runs `eve`, and the Dockerfile, set
`EVE_TELEMETRY_DISABLED=1`. The same page lists every outbound call the app makes by default.

## Status

Open Everywhere is **pre-1.0**, and a minor release can break you. The packages are on npm under
`@open-everywhere/*`. Slack and Teams answer an `@mention` on a live Vercel deployment. Discord
answers through its always-on Gateway relay.
Cloudflare, AWS, Azure and GCP hosting, and source control other than GitHub, are not built.

One person maintains Open Everywhere. Issues and pull requests are read, but there is no promised
response time, roadmap or support.

Built by [Tommy Long](https://tommylong.com) and a fleet of coding agents.

## Contributing

Issues and pull requests are welcome. Contributions are accepted under the
**[Developer Certificate of Origin](https://developercertificate.org/)**: sign your commits with
`git commit -s`. The pre-merge fence (`npm run deploy:merge-fence -- --pr <n>`) refuses a pull
request if any of its non-merge commits carries no `Signed-off-by: Name <email>` trailer. Start with
[CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[Apache 2.0](./LICENSE). Open Everywhere is an **independent project**. It is **not affiliated with,
endorsed by, or sponsored by Anthropic, Vercel, or any platform vendor.** "Slack", "Microsoft
Teams", "Discord", "GitHub", "Linear" and "Notion" are trademarks of their respective owners. See
[NOTICE](./NOTICE).
