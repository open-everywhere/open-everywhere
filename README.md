<div align="center">

<img src="./brand/svg/mark-animated.svg" width="128" alt="Open Everywhere logo">

# Open Everywhere

### Your team's AI chief of staff. On infrastructure you own.

An open-source AI teammate for the whole organisation. It works in the chat and the tools your
team already uses, gets the work done and asks a person before anything risky. You run it on your
own infrastructure, and every rule it follows is code in your repository.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![npm](https://img.shields.io/npm/v/@open-everywhere/core?label=npm&color=e8802c)](https://www.npmjs.com/package/@open-everywhere/core)
[![Built on eve](https://img.shields.io/badge/Built_on-eve-black)](./docs/introduction/built-on-eve.md)

**[What it does](#do-your-work-where-you-already-are)** · **[Your ground](#your-ground-end-to-end)** · **[Start](#start)** · **[Docs](./docs/README.md)**

<br>

<picture>
<source media="(max-width: 600px)" srcset="./docs/assets/readme/chief-week-phone.webp">
<img src="./docs/assets/readme/chief-week.webp" width="880" alt="An animated Slack conversation where Open Everywhere works through one person's week: it offers a morning brief, sends the brief, flags a calendar clash, says what needs her across Linear, Notion and HubSpot, and suggests a routine">
</picture>

</div>

## Do your work where you already are

Nobody wants to build an agent. People want their day to be easier. Tag Open Everywhere in Slack
or Microsoft Teams and ask in plain words. It reads what your team has written, does the work
across your tools and comes back to the same conversation.

It comes ready for Slack, Microsoft Teams, Discord, Notion, GitHub and Linear. Those six are a
starting set. It connects to any other system with an MCP server, and adding one is a single pull
request.

Each team can have one shared conversation across all of its rooms: its channels, its specs in
Notion and its pull requests in GitHub. What is said in one room is known in all of them, so nobody
has to repeat a decision or pass it on. The team chooses which rooms share it. Here Halyard's
payments team settles a refund rule in #payments, on the spec and in a pull request. That afternoon
someone from support asks in #ask-payments, and the agent answers with the rule the team agreed
that morning.

<picture>
<source media="(max-width: 600px)" srcset="./docs/assets/readme/fig-conversation-phone.webp">
<img src="./docs/assets/readme/fig-conversation.webp" width="880" alt="Four rooms of Halyard's payments team share one conversation. In #payments, Maya asks for finance sign-off on refunds over £500. On the Notion spec, Tomás decides the limit counts per order. On pull request #219, the agent tells Kofi why. In #ask-payments, the agent tells support that two £300 refunds still need sign-off">
</picture>

## It improves itself, and you can read every rule

Ask for something it cannot do yet and it proposes the change: a new connection, wider access or
a new agent for a channel. Each change is a pull request against the config in your own
repository, and a person merges it. The merge is the approval. A request for access says what it
cannot reach and exactly what the change would expose.

<picture>
<source media="(max-width: 600px)" srcset="./docs/assets/readme/fig-pr-phone.webp">
<img src="./docs/assets/readme/fig-pr.webp" width="880" alt="Two merged pull requests the agent opened on its own config: one connects HubSpot, one gives the finance team read access to Notion. Each shows its diff, what it exposes and the person who approved it">
</picture>

Before anything risky, it asks in the thread. Monthly spend caps per room, workspace and person
stop a job that runs away. Every action goes into an append-only, hash-chained audit log in your
own Postgres, and a verifier reports any broken link.

<picture>
<source media="(max-width: 600px)" srcset="./docs/assets/readme/fig-guardrails-phone.webp">
<img src="./docs/assets/readme/fig-guardrails.webp" width="880" alt="Before a nightly job spends more, the agent asks in Slack whether to keep going. Monthly caps per room, workspace and person sit below their limits, and the job's own rows in a hash-chained audit log verify intact">
</picture>

## Your ground, end to end

Run it for the whole organisation on infrastructure you control. `npx oe sovereignty` prints where
each piece of your deployment's data lives and which company could be compelled to hand it over.
This is its report for an example self-hosted deployment with a European model and telemetry
turned off.

<picture>
<source media="(max-width: 600px)" srcset="./docs/assets/readme/fig-ground-phone.webp">
<img src="./docs/assets/readme/fig-ground.webp" width="880" alt="The sovereignty report for an example self-hosted deployment: most pieces on your own servers, a few with companies you chose, including a London database that a US company operates, a European model with zero retention, and telemetry off">
</picture>

| | What you control |
|:---|:---|
| **Data** | Memory, the audit log and the encrypted credentials live in the Postgres you choose. Config lives in your Git repository. There is no hosted Open Everywhere service: you run the deployment. On Vercel, Vercel also holds the key that decrypts the credentials. |
| **The inference path** | Which model runs each role, which providers may serve it, the region and retention terms its calls must meet, and the gateway they go through. Using an open-weights model is one decision. Who serves it, and where, is the rest. |
| **Models** | One setting, `models.stack`, moves every model role at once. Three stacks ship: American closed, Chinese open-weights and European open-weights. A live test checks which models ran. |
| **Control** | Approvals, spend caps and declared network access. On Vercel, the firewall adds keys to the sandbox's outbound calls, so the sandbox does not hold them. The [honesty ledger](./docs/security/honesty-ledger.md#known-limitations) records two exceptions. |

The model provider sees each prompt it serves, and the chat platform keeps its messages. No outside
witness anchors the audit chain yet. Vercel with Neon Postgres is the route this project runs end
to end today, and the Docker route is partly proven ([where it runs](#where-it-runs)). The
[data map](./docs/security/sovereignty.md#the-data-map) sets out every limit, and
[Your agent, your ground](./docs/introduction/your-agent-your-ground.md) makes the case.

## Start

```bash
npm create @open-everywhere my-agent
```

Then open the new app in your coding agent and ask it to finish the setup. The app carries the
instructions, the ops MCP server and the setup skill that the agent needs. The skill tells it to run each
command only with your consent, and you type secrets into your own terminal. For the Vercel route
you need Node 24, a Vercel account with a Postgres database (Neon from the Vercel Marketplace works) and a Slack
workspace where you can add an app. See the [quick start](./docs/introduction/quick-start.md).

<picture>
<source media="(max-width: 600px)" srcset="./docs/assets/readme/fig-setup-phone.webp">
<img src="./docs/assets/readme/fig-setup.webp" width="880" alt="A coding agent sets up Open Everywhere in a terminal, and the setup check passes all nine steps against the live deployment">
</picture>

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
- **Built on eve.** eve is Vercel's open-source agent framework, and Open Everywhere builds on it.
  [Built on eve](./docs/introduction/built-on-eve.md)

## Where it runs

**Vercel with Neon Postgres is the one host that this project runs end to end.** The Docker route
is partly proven: a scaffolded app's own image passes a smoke test with a real model call through
the enforcing egress proxy. The Docker sandbox backend does not run in the image yet, and no test
drives a turn on every change. The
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

- **Start here**: [What is Open Everywhere](./docs/introduction/what-is-open-everywhere.md) · [Quick start](./docs/introduction/quick-start.md) · [Core concepts](./docs/introduction/core-concepts.md)
- **Understand it**: [How it works](./docs/how-it-works/access-and-scoping.md) · [Memory](./docs/capabilities/memory.md) · [Security model](./docs/security/security-model.md)
- **Set it up**: [Setup runbook](./docs/deploy/setup-runbook.md) · [platform guides](./docs/deploy/surfaces/) · [Vercel deploy](./docs/deploy/platforms/vercel.md)
- **Extend it**: [The adapter model](./docs/extending/adapter-model.md) · [Hosting overview](./docs/deploy/hosting-overview.md) · [Config reference](./docs/deploy/configuration-reference.md)
- **Contribute**: [CONTRIBUTING](./CONTRIBUTING.md) · [security policy](./SECURITY.md) · [code of conduct](./CODE_OF_CONDUCT.md) · [support](./SUPPORT.md)

## Telemetry

A running app sends anonymous usage telemetry by default. Turn it off with the setting
`telemetry: { enabled: false }` in `agent/settings/settings.ts`, or with `DO_NOT_TRACK=1` on the
deployment. The events never carry message content, memory, DM data or a workspace, channel or user id.
[docs/deploy/telemetry.md](./docs/deploy/telemetry.md) discloses every event, and
the setting `telemetry.debug: true` prints each payload instead of sending it.
eve's own CLI telemetry is off: every npm script that runs `eve`, and the Dockerfile, set
`EVE_TELEMETRY_DISABLED=1`. The same page lists every outbound call the app makes by default.

## Status

Open Everywhere is **pre-1.0**, and a minor release can break you. The packages are on npm under
`@open-everywhere/*`. Slack and Teams answer an `@mention` on a live Vercel deployment. Discord
answers through its always-on Gateway relay.
Cloudflare, AWS, Azure and GCP hosting, and source control other than GitHub, are not built.

Every code change is reviewed and proved before it lands: typecheck, unit tests, build and
integration tests run on its exact head. Before every release, end-to-end tests drive real Slack,
Notion and GitHub on a live deployment.

One person maintains Open Everywhere, directing a fleet of AI coding agents
([how it was built](./docs/project/how-it-was-built.md)). Issues and pull requests are read, but
there is no promised response time, roadmap or support.

## Contributing

Issues and pull requests are welcome. Contributions are accepted under the
**[Developer Certificate of Origin](https://developercertificate.org/)**: sign your commits with
`git commit -s`. The pre-merge fence (`npm run deploy:merge-fence -- --pr <n>`) refuses a pull
request if any of its non-merge commits carries no `Signed-off-by: Name <email>` trailer. Start with
[CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[Apache 2.0](./LICENSE). Open Everywhere is an independent project. It is not affiliated with,
endorsed by or sponsored by Anthropic, Vercel or any platform vendor. "Slack", "Microsoft
Teams", "Discord", "GitHub", "Linear" and "Notion" are trademarks of their respective owners. See
[NOTICE](./NOTICE).
