# Notion

Connect Open Everywhere to a Notion doc and it becomes an **ambient teammate that lives in the page**: it silently reads every comment anyone leaves, keeps a standing seat on the page, and steps in **only where it clearly adds something** — answers a question raised in a comment, resolves a decision a thread is circling, flags a factual problem — and stays invisibly (but audibly) silent otherwise. Name it in a comment and it engages; ignore it and it fades into the background, watching and remembering.

This is the Notion-specific setup runbook. For the concept of a *surface*, see [Surfaces](../../extending/surfaces.md); for how memory is scoped, see [Memory](../../capabilities/memory.md). Notion is comment/discussion-based rather than chat-based (like [Linear](./linear.md)), so it's out of scope for the chat [support matrix](./support-matrix.md).

## How it works — an ambient-judged surface

Every comment on a connected doc fires a `comment.created` webhook to your instance. That event is a **signal only** (it carries the comment id, not the text), so Open Everywhere does a two-step fetch to retrieve the comment, then the page's **standing seat** — the same ambient judge a Slack channel's standing seat uses — decides whether to engage:

- **It reads every comment.** Most need nothing from it, and the bar to reply is deliberately high ("when you're unsure whether a message clears that bar, it doesn't"). It replies only when it clearly adds something the people there couldn't easily get themselves.
- **A structured @mention guarantees a reply** (the conversation-driver treatment). A **name-drop** — a person typing the agent's display name in a comment — is a *strong input to the judge* ("addressed to you or names you"), not a bypass: the wake stays judged.
- **Silence is audited.** Every judged-silent turn writes a `notion.no_reply` audit row (reason included), so "why didn't it reply?" is always answerable — parity with Slack.
- **On demand it can read the page's discussion** with the generic `read_channel` / `read_thread` verbs — the comment threads and inline discussions on the page, so it can catch up on an argument it wasn't tagged into rather than answering out of context. `read_thread` reads the one discussion the wake is in; `read_channel` reads every discussion on the page, each headed by the block it anchors to.
- **The doc BODY is a different plane.** The page is the work object, the comment layer is Notion's chat surface, and page prose never rides the chat verbs. The page's standing seat reads a body two ways: the domain declares the Notion **work credential**, which mounts `read_notion_page` on the session directly, or the session **delegates to a worker**, which holds `read_notion_page` and `read_notion_comments` on the chat credential. A domain with no work credential and no delegation route reads no page body — that is the ruling, not a gap.
- **A page body read over the REST skill is fenced too.** The `notion-rest` skill's `page markdown`, `blocks list` and `comments list` print their answer inside the skill envelope, source `notion-rest`. The host's `bash` tool fences that span as untrusted content. So all three roads to a page body are fenced: `read_notion_page`, a lent grant tool, and the REST skill. No read marks the turn since OPE-2721. Titles, ids, errors and the output of `search`, `page current`, `page get`, `db query` and the raw `api` verb are not wrapped.
- **A worker on the REST skill reads "this page" by name, not by guess.** The wake envelope names the page only as an opaque channel id, by design. So the host writes the page id to `current-page.json` beside the `notion-rest` skill for every session, and sets it only when the session's surface is a Notion page (`notion/<workspace>/<page>`). `node scripts/notion.mjs page current` prints the page's id, title and url, and `page markdown current` reads its body. On any other surface the file holds `null`, and both verbs print "This conversation is not on a Notion page" and exit non-zero. The host rewrites the file on every turn, so a unified window that moves off a Notion page never keeps the old id. Two instruction rules close the loop: the seat never puts a page id it inferred (from the channel id or a message id) into a worker brief, and for "this page" it tells the worker to read the current page; the worker uses `current` for the page the conversation is on even when the brief names an id, and uses an explicit id only for a different page the person named.
- **Every read is fenced to the calling session's domain.** A session may read its own page, any page in its domain's `reach`, and — if the domain reaches the whole workspace — any page in that workspace. Anything else is **refused**, including a page whose domain cannot be determined at all: an unassigned page is not readable, it is a refusal. Every refusal writes a `read.refused` audit row naming the page and both domains. (Underneath that sits Notion's own share list, which the next paragraph is careful about.)
- **Every read is dated.** The generic verbs date every line they return. `read_notion_page` states the read instant and that its text is the page's current content at that moment. `read_notion_comments` and the generic verbs state the same instant and age every comment against it ("27 minutes before this read"), and mark the whole comment block HISTORY — a comment's claim about status or approval is not the page's current state; `read_notion_page` is the tool that reads that. Without the contrast the agent can narrate an old comment as the present, the same failure a Linear soak run measured (see [Linear](./linear.md#reading-an-issue)).

**Which domain a comment wakes is fenced on the signer too.** A `comment.created` delivery names a workspace, and nothing proves that name: Notion returns no workspace id on any object, so no lookup can confirm it. The page is different — Open Everywhere establishes it from the comment Notion returns under the verified credential, never from the payload. So the risk is a delivery that pairs an honest page with a **forged workspace**, which would otherwise reach whichever domain claims that workspace in a container `reach` entry. Before the session opens, OE asks the same question the routine plane asks: is the domain the claim reached a domain the **signing integration** serves? If not, the delivery is dropped and a `notion.scope_refused` audit row records the page, the claimed workspace, the domain and both credentials.

Two consequences worth knowing:

- **A page listed in a domain's `reach` is not fenced this way**, and that is deliberate. Its domain comes from the page id, which is authenticated. A page you share with two integrations produces one delivery per subscription, and each one must still run under the integration that sent it.
- **`webhooks.allowUnverifiedNotion` identifies no signer**, so with that dev hatch on, a page reached only through a container entry wakes nothing. Name a page outright in `reach` to exercise it locally.

**The session partition's workspace comes from config, not from the delivery.** A delivery's `workspace_id` is unauthenticated and Notion returns no workspace id on any object, so the surface key composes the page with the workspace segment of the `reach` entry that matched. What that buys differs by leg, and the difference is worth knowing:

- **A page named outright** matches by page id alone, so config and the payload can genuinely disagree — and config wins. A stale, mistyped or forged workspace beside such a page can no longer open a second partition beside the honest one and split that page's session and memory history.
- **A page a container swept in** only matches when the payload's workspace equals the container's own text, so there the two agree by construction. A delivery naming a workspace no domain reaches matches nothing: its key belongs to no domain, gets no memory and no bundle, and the ambient gate refuses it. It does not join the domain under a second key — and Open Everywhere will not invent the domain's workspace for it, because that would hand a forged delivery that domain's memory.

Both legs rest on one config rule, refused at load: **a domain may reach at most one Notion workspace by container**. A container states no workspace for the pages it sweeps in, so two of them would leave "which partition?" to the payload. Name pages outright and a domain may still span workspaces — an exact entry carries its own.

Replies post back into the **same discussion thread** (`POST /v1/comments`).

> The agent improves a doc **by commenting on it**, and reads it to answer. It does **not** edit doc blocks — a write path (with per-action approval) is a deliberate future scope, not v1.

### Naming the agent engages the page

Notion lets nobody @mention an internal integration, so **naming** the agent in a comment is how it
is addressed here. The agent answers to the Notion integration's own name, plus the configured
`identity.name` and `identity.shortName` settings — or the brand phrase and `oe` on a deployment that
configures no name. With a name configured, the brand phrase and `oe` no longer address the agent,
unless the Notion integration's own name is exactly one of them.
That name-drop also marks the **page** engaged: later plain comments on it — in any of its
discussions — wake the agent with no second name-drop, because the invitation was the comment
somebody already wrote.

- **On an addressed-only page, it needs the page to be in a memory domain, and that is the floor.**
  A name-drop answers on a page one of your domains names outright in `reach` or admits by a
  container entry, whether or not that domain has `ambientSupervisor` on. Where ambient is off, a
  page the integration can merely *see*, in no domain at all, does nothing. So this is one door —
  an addressed page can be addressed — not an open one. (Where ambient is on, which is the default,
  every comment on the page reaches the supervisor anyway — see below.)
- **The grain is the page, not the discussion.** One standing session serves the whole page, so a
  stop asked for in one discussion is a stop for all of them.
- **Asking it to stop works, and it is durable.** Say it in words and the agent calls `stand_down`,
  which stores the stop against the page. It then answers nothing there — including through the
  ambient supervisor below — until somebody names it again. There is no timeout.
- **A page nobody ever named it on is untouched** by this. It wakes only through the ambient
  supervisor below.
- **An author your `externalPolicy` excludes cannot engage a page**, and cannot lift a stop by
  naming the agent — their comment is suppressed before the mark, so nothing is written.

### On by default, off per **domain**

The whole ambient path is **on by default** (OPE-2409). The Notion doc's memory **domain** decides with `ambientSupervisor` — the same domain flag that governs Slack's ambient supervisor. Unset, it inherits the `org` domain's value, and an unset `org` means on. So every page the integration is connected to goes ambient, including a page in no explicit domain, which falls to `org`. A config that will not load fails closed to off.

To make a doc **addressed-only**, set `ambientSupervisor: false` on its domain, or on `org` for every domain that does not set `true` itself. An addressed-only doc does nothing **unless somebody names the agent on it or has already done so** — the addressed and engaged paths above are the two exceptions, and every other comment is an explicit, audited no-op rather than a silent drop. Under `org: { ambientSupervisor: false }`, a doc in **no** domain does nothing at all, name-drop included. The page's trust is still walked as below: an unvouched page keeps the fail-closed `external` binding whatever this flag says. A domain can compose docs **across platforms** (Slack channels + GitHub repos + Linear teams + Notion docs share one flag, and one silo when the domain declares `memory`), and how eagerly the supervisor steps in is tunable per domain with `engagementTier` (Notion defaults `neutral` — see the [configuration reference](../configuration-reference.md#memory-domain--silo)).

**The flag decides what wakes the page's standing seat, nothing else.** It does not decide how many pages share one seat (`mode`, `windows`) or which memory the seat reads (`memory`). A page in no explicit domain has its own solo seat, even with `ambientSupervisor` on at `org`. See [Wake, seat, memory: three independent axes](../configuration-reference.md#wake-seat-memory-three-independent-axes).

## Structural changes can trigger routines — comments cannot

One Notion webhook subscription now feeds **two** things, and they are split cleanly by event type:

- **Comments are conversation.** `comment.created` / `comment.updated` / `comment.deleted` go to the ambient supervisor above. They can **never** trigger a routine — a comment is a thread the agent participates in, not a job.
- **Structural changes are work.** `page.*`, `database.*` and `data_source.*` — a page created, moved, deleted, its properties updated, a schema changed — are what a [routine](../../capabilities/proactivity-and-routines.md) can subscribe to with an `event` trigger on source `notion`. The ambient supervisor never sees them.

No single delivery does both. Nothing new to configure: the subscription and its signing secret are the ones you set up in Step 2.

A subscription's filter is a [jq expression](../../capabilities/proactivity-and-routines.md#event-filters-are-jq), and it **must narrow its scope** — reference `.fields.parent` (the containing database or page), `.fields.entity` (the page itself), or a `.scope.<kind>` level. Naming only the workspace is refused: subscribing to *every* change in a whole Notion workspace has to be spelled out deliberately, not defaulted into. The fields this source flattens out are `event`, `action`, `entity_type`, `workspace`, `parent` and `entity` — e.g. `.fields.parent == "<database-id>" and (.fields.action | IN("properties_updated"))`. Notion's scope path is `workspace → teamspace | database/page → page → block`; note that Notion's webhook envelope carries exactly **one** parent, so a delivery proves either the teamspace *or* the containing database, never both.

### 🔴 What authorizes a Notion trigger — and what does not

A routine only fires on a Notion event if **the routine's domain is the domain you put the affected Notion surface in** (the same `domains` registry that turns the ambient supervisor on). The innermost surface the registry knows about decides: if you have placed a page in `payments`, a routine in `security` cannot subscribe to it, even if the *database* that page lives in is in `security`. A page in no domain triggers nothing, anywhere.

**A second check runs first, and it is about who signed the delivery.** A webhook signature proves which subscription's `verification_token` signed the bytes. It does **not** prove that Notion wrote them: whoever holds a token can sign a body naming any workspace, database or page they choose. So before a delivery reaches the routine plane, Open Everywhere reads the domain that owns the named surface and asks whether the **signing integration serves that domain**. A body signed with `payments`'s token that names a `security` page is dropped, and the reason is logged.

That check is only as strong as your subscription layout, and the rule is exact: **a domain is protected from another domain's forged deliveries only when it runs its own subscription with its own `inboundSecret`.** Two integrations that share one inbound secret sign identically, so the signature cannot tell them apart and the check accepts both. The same rule and the same limit govern the comment plane's fence [above](#how-it-works--an-ambient-judged-surface). If you hand a domain's `verification_token` to that domain's operators, give that domain its own `inboundSecret` at the same time ([below](#step-4--one-integration-per-domain-optional)).

**Be clear about what that check is standing on, and it depends on how you configured the credential.** A Notion credential is an internal-integration secret whose visibility is a share list maintained inside Notion, page by page.

- **On the default setup** — one integration for the whole deployment — that credential is **identical for every domain and cannot express anything narrower than the workspace**, so it is *not* the domain boundary and OE does not present it as one. The per-domain boundary is your `domains` config, and the per-page boundary is Notion's own sharing. Neither substitutes for the other.
- **When you bind a domain to its own integration** ([below](#step-4--one-integration-per-domain-optional)), that domain's calls run under a credential Notion itself scopes to that integration's share list. The boundary is then **vendor-enforced** for the pages you did not share elsewhere — the strongest isolation any OE surface offers.

Either way the same instruction holds: if you need a Notion page not to reach a given domain, put it in a different domain **and** do not share it with that domain's integration.

The same reasoning is why `read_notion_page` / `read_notion_comments` carry their own domain fence rather than leaning on the credential. Notion will happily serve any page the integration was shared into, whichever domain is asking, so the domain check has to be ours — and it is applied to the page id the agent asks for, not just to the page it was woken on. The `block` drill-in on `read_notion_comments` is checked the same way: Open Everywhere asks Notion which page owns the block and fences that, and a block it cannot place is refused.

`read_notion_page` also FALLS BACK to that same block-resolution walk on its own `page` argument: the model occasionally hands it a discussion/block id instead of the page it lives on, and rather than refusing outright, OE asks Notion which page owns it and fences **that** page through the identical domain check — never a looser one. Resolution only ever produces an id that still has to clear the same allowlist a directly-passed page id would, so it cannot become a bypass. If the id can't be placed at all, or the page it resolves to is itself out of scope, the read stays refused — and the refusal says so, naming the block-id possibility so the caller can pass the parent page id directly next time.

## How the silo model maps

Open Everywhere's memory is [opt-in domains and silos](../../capabilities/memory.md), not an
automatic per-workspace tier stack. A Notion comment lives on a **page** in a workspace,
inside a **discussion**. The page is the persistent container that hosts many discussions
over time, so:

| Open Everywhere concept | Notion thing |
| --- | --- |
| `org` (tenant) | your deployment (`deploymentIdentity.org` in `agent/identity/surfaces.ts`, one org per deploy today) |
| `workspace` (identity key) | the Notion **workspace** (`workspace_id`) |
| `surface` (partition key) | the **page** the comment lives on (`page_id`) |
| invocation + post-back anchor | the **discussion** thread (`discussion_id`) |
| `mode` | `channel` (Notion has no 1:1 DM analog) |
| `visibility` | `private`, fail-closed (see below) |

**Surface = page, not discussion.** Every discussion on a page shares one memory silo, so the page's memory carries context across all of a page's threads instead of fragmenting per thread.

### Shared page memory needs a workspace vouch

Visibility **fails closed**. Notion's webhook carries no reliable "this page is a broadly-shared internal space" signal, so `bindNotion` pins `visibility=private` and leaves trust undefined → the session falls closed to `external`, and the **shared page silo is gated off** unless the operator explicitly **vouches the workspace** (the setting `identity.blanketTrust: "internal"`, or a per-workspace vouch in `surfaces.ts`). Ambient does **not** relax this — reading more comments never grants more trust.

Consequence: unvouched, the agent still judges and replies, but **without a shared page-memory silo**. The full "remembers every prior discussion on this doc" experience lights up only once you vouch the workspace — one deliberate operator action.

## Prerequisites

- **Admin** on the target Notion workspace (to create an internal integration and subscribe a webhook).
- A reachable Open Everywhere instance (public HTTPS, or local with a tunnel). The Notion webhook route is **`/eve/v1/notion`**.

## Step 1 — Create an internal integration

1. Go to **notion.so/my-integrations → New integration** (internal). Name it (e.g. `Open Everywhere`), and upload [`brand/png/mark-square-1024.png`](../../../brand/png/mark-square-1024.png), the project mark, as its logo. Skip this when you set [`identity.name`](../configuration-reference.md) and chose your own icon: with no name configured the agent presents as the project, so the project mark is its default avatar. Under **Capabilities**, tick exactly three: **Read content**, **Read comments** and **Insert comments**. The comment surface uses all three — it reads the page (`Read content`), reads the discussion (`Read comments`), and posts and edits its own reply (`Insert comments`, which also covers `PATCH /v1/comments/{id}`). Leave **Update content** and **Insert content** off: Open Everywhere never writes a page block. Leave the user-information options off too: the only user it reads is its own bot (`GET /v1/users/me`), which needs no user capability. An integration that omits **Read content** still replies, but every page read fails — the mistake looks like a broken read tool, not a missing capability.
2. Copy the **Internal Integration Secret**. Load it into the credential store: `oe secret set db:notion:channel-key` (value on stdin — see [`oe secret`](../setup-runbook.md#oe-secret--the-operator-door-day-0-no-surface-required)). This backs every REST call the comment surface makes: retrieving comments, listing a discussion, reading a page, posting replies. There is no fallback — an unset `db:notion:channel-key` fails the comment surface closed.
3. **Share the docs (or a workspace parent page) with the integration** (a page's `•••` → *Connections* → your integration). An internal integration only sees pages explicitly shared with it — sharing a page is itself the connect action.

> **Migrating from an env var?** Before OPE-408, this integration secret was read from `NOTION_CHANNEL_API_KEY`. That env var is no longer read by anything — the comment surface now resolves only `db:notion:channel-key`. If your deployment still carries the old env var, this is a **silent break**: the webhook still `200`s, but the reply never posts, and the session log carries a single line — "reply couldn't post to Notion — no value stored under db:notion:channel-key". The fix is one command: `oe secret set db:notion:channel-key` with the same value the env var held, then you can delete the env var.

## Step 2 — Subscribe the webhook + complete the handshake

1. In the integration's **Webhooks** tab, add a subscription with the URL:

   ```
   https://<your-deploy-url>/eve/v1/notion
   ```

   Subscribe to the **`comment.created`** event.
2. Notion sends a one-time **verification** POST (`{ "verification_token": "…" }`). That token is the **permanent HMAC signing key** for every future delivery, so Open Everywhere **never prints it** — a signing key in a log is forgeable by anyone with log access for as long as logs are retained. Instead it stores the value encrypted and logs a redacted line with a fingerprint and a **one-shot, 15-minute link**:

   ```
   [open-everywhere:notion] handshake secret for Notion webhook (verification_token) received and
   STORED — NOT logged (sha256 fingerprint 1a2b3c4d; confirm your env var with:
   printf %s "$SECRET" | sha256sum | cut -c1-8). Read it ONCE here, within 15 minutes — the link is
   single-use and whoever opens it first gets the secret, so treat it as the secret itself:
   https://<your-deploy-url>/connect/v1/reveal?t=…
   ```

   Open the link, copy the value, then do **both**: paste it into Notion's verify form to confirm the endpoint, **and** load it into the credential store with `oe secret set NOTION_WEBHOOK_SECRET` (value on stdin). A `NOTION_WEBHOOK_SECRET` **environment variable** of the same name still works and is the migration on-ramp; the stored value wins when both exist.

   > **The link is bearer-only.** It is bounded by *single-use* and a *15-minute TTL* — not by identity, because at handshake time there is no one to bind it to. Treat the log line as sensitive until you have redeemed it, and redeem it promptly.

   Confirm afterwards that what you pasted is what Notion sent, without exposing it:

   ```bash
   printf %s "$NOTION_WEBHOOK_SECRET" | sha256sum | cut -c1-8    # must equal the logged fingerprint
   ```

   **Requirements and recovery.** The reveal page is armed only when the credential vault is armed (`OE_CREDENTIAL_ENCRYPTION_KEY`) and a public base URL (`OE_PUBLIC_BASE_URL`, else the Vercel deployment URL) is set — its own HMAC secret (`OE_INTAKE_PAGE_SIGNING_KEY`) mints itself on first use and needs no operator step (see the [configuration reference](../configuration-reference.md)). Without those two, the token is still captured and still not logged; the log tells you to configure them. If the link expires, is used by someone else, or you lose the value: **delete and recreate the Notion subscription** so a fresh handshake fires. There is no re-reveal, by design — a re-reveal path would make every stored key a standing disclosure oracle, and in the audit log an authorised re-read is indistinguishable from an exfiltration.

### Before you resume a paused subscription

A verified delivery is acknowledged `200` only after its projected, content-minimal event has been
committed to the operational store. Processing starts immediately, while the mounted
`notion-ingress` schedule retries due work every ten minutes after a process exit or failed self-call.
Production therefore needs a **persistent operational store**, `OE_CREDENTIAL_ENCRYPTION_KEY`, and
a resolvable deployment URL (`OE_PUBLIC_BASE_URL`, or Vercel's injected deployment URL). The
internal drain's HMAC key is minted into the existing credential vault; do not create or distribute
another secret. On Vercel, a fresh production deploy registers the schedule; run
`npm run deploy:verify` after deployment so its cron-registration check can compare the deployed
cron set with the build. On a self-host, run the compiled app through `eve start`, which starts the
mounted schedule; a bespoke HTTP-only route host does not run schedules.

If you paused the Notion subscription for an upgrade, keep it paused until the new deployment boots,
the operational store is persistent and reachable, the self-call URL resolves to that deployment,
and the cron-registration check passes. Then resume the existing subscription; do not recreate it
or rotate its signing secret merely to resume delivery.

Delivery is **at least once**. A pending payload has no time-based expiry while it waits, so an extended
outage does not silently delete accepted work: each delivery still gets its attempt. Two limits end a
retry loop. A retried delivery that still fails a day after it arrived is discarded. A comment that
Notion answers 404 for is discarded too (deleted, or no longer shared with the integration), but only
on the retry: the first 404 retries once, in case Notion's read lags its webhook. Both limits apply to
an attempt that ends in a retry. An attempt that never ends (the function times out or the process
dies) keeps its lease until it expires, and the recovery schedule then claims it again with no age
limit. Completion erases the payload and retains only a dedupe tombstone for 24 hours. A crash after
Eve accepted a comment but before completion can produce a duplicate turn after the five-minute lease
expires. The comment-level guard suppresses ordinary redelivery for thirty minutes, which outlasts a
retry that waits for the next ten-minute tick. A refusal before dispatch removes the pending row, so a later vendor
redelivery can be reconsidered after configuration or credentials are repaired.

## Step 3 — Configure the environment

Both secrets are already handled: the integration secret lives in the credential store (Step 1.2: `oe secret set db:notion:channel-key`), and the handshake secret is captured and stored automatically (Step 2.2). Nothing here is a secret, and no environment variable is needed. Everything below is optional,
and each value is a setting in your app's `agent/settings/settings.ts`. The two bot settings were
`NOTION_BOT_USER_ID` and `NOTION_BOT_NAME` until OPE-2650:

```ts
// agent/settings/settings.ts
export const SETTINGS_OVERRIDES = defineSettings({
  notion: {
    // The ORG-DEFAULT integration's own user id — self-reply loop guard.
    // Auto-resolved via GET /v1/users/me; set it to skip that call (or in tests). It pins the
    // `channel-key` integration ONLY: a domain that binds its own integration always resolves
    // that one live, because two Notion integrations never share a bot user.
    botUserId: "…",
    // The integration's display name — the name-drop judge input. Auto-resolved too.
    botName: "…",
  },
  // VOUCH the workspace so the shared page-memory silo lights up (see above):
  // `identity: { blanketTrust: "internal" }` (was OE_TRUST until OPE-2411),
  // or vouch the one workspace in agent/identity/surfaces.ts.
  // DEV ONLY: `webhooks: { allowUnverifiedNotion: true }` accepts unsigned deliveries for local
  // smoke tests.
});
```

**Ambient is on by default** for the doc. To keep it addressed-only, set `ambientSupervisor: false` on its memory domain — see [config-as-code](../../how-it-works/config-as-code.md) / [Memory](../../capabilities/memory.md).

## Step 4 (optional) — Notion as a **work surface**

Steps 1–3 wire Notion as a **chat surface**: the agent is woken by a comment, reads that page, and replies there. It cannot read a Notion page from a Slack conversation, and a worker it delegates to cannot either. That is deliberate — capability comes from what the **domain** holds, not from the surface the conversation happens on.

To let a domain **work** on Notion, declare its Notion work credential:

```ts
defineDomain({
  name: "payments",
  reach: ["slack/T…/C…", "notion/<workspace>/<page>"],
  credentials: [
    // The GRANT. `credential: "team-key"` names Notion's WORK role; `use` names the
    // credential id this domain's Notion work calls run under.
    { connector: "notion", credential: "team-key", use: "payments-notion-key" },
  ],
});
```

What the declaration turns on, for **every** surface in that domain:

| tool | what it does |
|---|---|
| `notion_search` | Find pages and databases by title and text. Returns ids + titles, never page content. Mounted **only** under this grant. |
| `read_notion_page` | Read a page the domain owns — now from a Slack, GitHub, Linear, Teams or Discord session too, not only from a Notion wake. |

Four rules govern it:

- **The work credential needs ONE capability: Read content.** Both tools only read — `notion_search` calls `POST /v1/search`, `read_notion_page` calls `GET /v1/pages` and `GET /v1/blocks`. Tick no comment capability and no write capability on a work integration. A work integration that carries either is wider than this grant can use.
- **Absence is a refusal, not a default.** A domain that declares nothing for the work role holds no work grant, so no Notion work tool mounts on any of its sessions. This is the opposite of the chat/plumbing roles, where "no binding" means "use the deployment default".
- **Use a separate integration.** The chat credential (`db:notion:channel-key`) should be shared with the comment pages only. The work credential should be shared with the page trees the agent may build from. A chat integration that can also write your whole workspace is the hole this split closes — Open Everywhere ships the seam, your organisation scopes the keys.
- **Search's reach is the credential's reach.** Open Everywhere does not filter Notion search results. Notion enforces the boundary itself (an internal integration sees only the trees a human shared with it), and a filter on top would read as a boundary while being none. Narrow the search by sharing a narrower integration. `read_notion_page` is separately fenced to pages the caller's own domain owns, so finding a page is not the same as being able to read it.
- **A refused work-plane read is audited as a Notion refusal, not a Slack (or GitHub, or Linear, or Teams) one.** The `read.refused` row's `platform` column always names the read's subject — `"notion"` — because the row is about a refused Notion page, chat plane or work plane alike. On the work plane the caller is a different platform's surface, so its `workspace`/`surface` columns would show that platform's ids under a `platform: "notion"` row, which reads as a bug. They are stamped `"unknown"` instead; the caller's real identity is never lost, because `detail.callerSurfaceKey` always carries the whole `platform/workspace/surface` string.

Work tools are the **worker's**, not the seat's: a conversational seat delegates, and the delegated worker mounts them. See [connectors and providers](../../capabilities/connectors-and-providers.md#chat-surface-vs-work-surface).

**Identity binds automatically.** You do not set workspace / surface / mode / visibility by hand. The channel takes the **page**, the **discussion** and the **commenting actor** from the comment Notion returns under the verified credential, takes the **workspace** from the delivery body (the vendor exposes no other source, so the fence above stands in for a proof), and `bindNotion` derives the rest.

## Step 4 — One integration per domain (optional)

By default one Notion integration serves every domain. That is fine for most deployments, and it is
the only setup the steps above need. It also means the credential is **identical for every domain**,
so the domain boundary is OE's config alone.

Notion supports **many** integrations, and each one only sees the pages a human shared with it. Bind
a domain to its own integration and Notion itself enforces the boundary for that domain's pages.

**1. Create a second integration** (Step 1), share **only** that domain's pages with it, and store
its secret under its own name:

```bash
oe secret set db:notion:payments-channel-key      # value on stdin
```

**2. Declare it as a credential** on the notion catalogue in `agent/access/connector-credentials.ts`, beside the
default `channel-key`:

```ts
{ id: "payments-channel-key", type: "api-key", secretRef: "db:notion:payments-channel-key", broker: "db", intake: false },
```

**3. Subscribe its own webhook** to the SAME URL (`/eve/v1/notion`) and complete the handshake
(Step 2). Each integration issues its **own** `verification_token`, so store this one under its own
name too:

```bash
oe secret set NOTION_WEBHOOK_SECRET_PAYMENTS      # value on stdin
```

**4. Bind the domain** in your `domains` config:

```ts
defineDomain({
  name: "payments",
  reach: ["notion/<workspace>/<page>"],
  ambientSupervisor: true,
  credentials: [
    { connector: "notion", credential: "channel-key", use: "payments-channel-key", inboundSecret: "NOTION_WEBHOOK_SECRET_PAYMENTS" },
  ],
}),
```

**What then happens.** Reads and posts an **agent-initiated** turn makes for a page in `payments` —
no delivery woke it, e.g. a routine's proactive post — run under `payments-channel-key`. Every other
domain keeps using `channel-key`. A **delivery-woken** session's `read_notion_page` /
`read_notion_comments` calls follow the rule two paragraphs down instead: the credential that
verified the delivery, not the domain's binding. The `memory` role is unaffected either way — see
the note below.

**An inbound delivery is decided by its signature, not by the page it names.** Every configured
integration's secret is tried, and the one that verifies identifies the sender — so both
subscriptions work on one endpoint with no routing table. That verifying integration then serves
the whole delivery: the two-step fetch, and the reply, which posts under the same credential that
fetched. Nothing in the payload steers this, deliberately — a delivery's page id is unauthenticated,
so if the page's binding outranked the signature, anyone holding one integration's
`verification_token` could name another domain's page and have OE act with that domain's key.

**The page the session lands on comes from the same place.** OE does not read it off the payload
either. It reads the comment under the verifying integration's own key and takes the page from what
Notion answers — the comment's page parent, or, for an inline comment, the page that owns the
commented block. That page decides the session's domain. `read_notion_page` / `read_notion_comments`,
though, run under the **verifying credential itself** — the one that fetched and will reply — never a
fresh lookup off that domain's binding. One rule for the whole delivery: the credential that verified
serves the fetch, those two read tools, and the reply alike. A delivery whose page will not resolve
that way is acknowledged and dropped; the payload's page id is never the fallback.

**The `memory` role does not follow that rule.** A domain's Notion memory silo (its `memory`
credential, distinct from `channel-key` — see [Memory backings bind separately](#step-4--one-integration-per-domain-optional)
below) still resolves off the **domain binding**, whichever integration verified the delivery. So a
double-shared page's session reads its doc body and comments under the narrower, verifying key, but
still draws its shared memory — if any — under the domain's own memory integration.

In the configuration this step describes, the two answers are the same one: unshare the payments
pages from the default integration and the default subscription never sees them. They differ only
while a page is shared with both integrations — and then each subscription's delivery correctly runs
under its own integration, which is what keeps both working.

### The rules worth knowing before you rely on it

- **A domain with no binding uses the org default.** That is the fallback, not a misconfiguration.
  You never have to bind every domain to bind one.
- **A binding is never downgraded.** If `use` names a credential the provider does not declare, the
  deployment **refuses to boot** and names the domain. If the credential is declared but its secret
  is unset, that domain's Notion calls fail closed — they do **not** retry under the org key. The
  self-reply loop guard treats such an integration as unable to post **from this deployment**, so it
  does **not** make the rest of the deployment deaf; an integration whose key WORKS but whose
  `GET /v1/users/me` fails does — see the loop-guard bullet under [Gotchas](#gotchas).
- **The vendor fence is only as good as your share lists.** Binding `payments` changes which key OE
  calls with; it cannot un-share a page. If the page is also shared with the default integration,
  that key can still read it — and the default subscription will also deliver that page's comments,
  which OE then serves under the default key, because that is the integration that proved it sent
  them. A comment on it wakes a session that surfaces on that page, so the session sits in the
  `payments` domain — but its `read_notion_page` / `read_notion_comments` calls run under the
  **default** key, because that is the credential that verified this particular delivery, not the
  domain's own `payments-channel-key`. So the cost of a double-shared page, for those two tools,
  stays what Notion's own share list says the default integration can see. The domain's `memory`
  silo is unaffected by which integration verified the delivery — it still pulls under whatever
  credential the domain's own `memory` role names (a separate binding from `channel-key`), so a
  double-shared page narrows the read tools' reach but not the memory silo's. Unshare it anyway:
  while it stays shared, the weaker default key is a second door onto that one page.
- **`omit inboundSecret`** when several domains sit behind ONE subscription — they then share the
  deployment's default signing secret. Name your own the moment you create a second subscription.
- **Each integration has its own bot user**, so the self-reply loop guard resolves and caches one
  identity per integration. 🔴 **The `notion.botUserId` setting pins the ORG-DEFAULT integration only,
  and that is deliberate.** Two Notion integrations never share a bot user, so one pinned id cannot
  stand for both; OE resolves every other integration live and the setting has no effect on them. The guard
  compares a comment against **every**
  configured integration's bot id, so two integrations that can both see one page do not answer each
  other: a reply one posts is recognised as the deployment's own words on the other's subscription.
  The cost is one `GET /v1/users/me` per integration, on the first delivery each process handles.
- 🔴 **One integration whose bot id will not resolve makes the deployment deaf to every Notion
  comment Notion does not mark as person-authored — addressed ones included.** The guard fails
  closed: with an id missing it cannot tell that integration's own reply from a person's, because
  Notion omits `type` on a comment's author. It therefore drops every comment Notion does not
  explicitly mark as person-authored, until the id resolves. 🔴 **That is not only ambient chatter.**
  The check runs before the addressed arms, so during such an episode a name-drop that asks the agent
  directly, and an `oe link <code>` identity claim, are dropped too. The failure is
  cached for the life of the process, so a credential you fix takes effect on the next deploy or
  restart. **Check every integration's token after you add one** — an integration listed with a
  signing secret but no working token is the shape that trips this.
- **Memory backings bind separately, on their own role.** The `notion` memory projection has its own
  credential role, `memory`, distinct from `channel-key`. Override it the same way:
  `credentials: [{ connector: "notion", credential: "memory", use: "payments-memory-key" }]`. A
  domain may bind one role, both, or neither — an operator often shares a domain's MEMORY pages with
  one integration and its WORK pages with another. Unbound domains read their memory under the org
  default (`db:notion:memory`), as before.
- **A shared silo reads under EACH lister's own credential in a session.** A silo two domains both
  list is read, in a session, under the credential of whichever domain's `memory` list named it —
  so a bound domain pulls the shared subtree under its OWN integration. Share the silo's pages with
  every bound lister's integration, or its memory reads empty for that domain. Only the silo-first
  readers (the control plane, the tidy schedule, the purge worker) fall back to the org default for
  a silo with two owners.

## Gotchas

- **Ambient is on unless a domain turns it off.** A connected doc is ambient unless its memory domain, or the `org` domain it inherits from, sets `ambientSupervisor: false`. If comments get no response, you do not have to guess: the first delivery from a page the supervisor was never asked about writes a **`notion.ambient_skipped`** audit row naming the surface key, the reason (`domain-refused` — a domain declares `ambientSupervisor: false` and this page inherits it — versus `no-domain` — no domain routes the page and the app has no `org` domain, or the domain set did not load, so the gate failed closed) and the line to change. Query it with `GET /control/v1/audit?since=<iso>&actions=notion.ambient_skipped`.
- **The audit trail says whether a page is engaged.** Each dispatched comment writes a **`notion.dispatched`** row whose `detail.addressing` reads `direct` (somebody named the agent), `thread-follow` (a plain comment on a page an earlier name-drop engaged), or `channel-watch` (a plain comment on a page nobody has named the agent on). Query it with `GET /control/v1/audit?since=<iso>&actions=notion.dispatched`. 🔴 **`thread-follow` reports the engagement registry's state, not which door admitted the delivery.** The registry is read for every plain comment, before and independently of the ambient opt-in — so on a domain with `ambientSupervisor: true`, plain chatter on an engaged page reads `thread-follow` too, while the ambient flag alone would have admitted it. The row separates the engaged path from the ambient one only where the domain has ambient **off**. The same row carries **`detail.via`** — how your config holds the page: `roster` (a domain lists the page id under `reach`), `container` (a domain's container `reach` entry reaches it, so the page needed no entry of its own), or `none` (no domain holds it). Read it beside `addressing`: a `direct` wake with `via: container` means a claim admitted the name-drop on a page nobody enumerated, which is a wider door than a page you listed. 🔴 **It names the KIND of claim, never its breadth.** A container `reach` entry is either a whole workspace (`notion/<ws>`) or a same-level page glob (`notion/<ws>/<prefix>*`), and both read `container` — check the domain's own entry to see how far the claim reaches.
- **Shared page memory needs a workspace vouch.** Unvouched (the default), the agent judges + replies but has no shared page-memory silo — see [the page-memory section](#shared-page-memory-needs-a-workspace-vouch). Set `identity.blanketTrust: "internal"` (or vouch the workspace) to unlock it.
- **Self-reply loop guard (hardened), in two halves.** The agent reads its *own* replies (each reply fires a fresh `comment.created`), so both halves have to hold.
  - *Whose words.* It drops **its own** replies by comparing `created_by.id` against the bot user id of **every configured integration**, not only the one that verified the delivery — so two integrations that can both see one page do not answer each other. It **fails closed on every unreadable identity**: the verifying integration's own id unresolved, a comment with no `created_by.id`, and — on an author Notion does not mark `person` — a *sibling* integration's id unresolved. An unreadable identity drops the comment rather than risk looping on its own replies. If nothing ever dispatches, confirm the value stored under `db:notion:channel-key` is valid (so `GET /v1/users/me` can resolve the bot id) or set the `notion.botUserId` setting — **and check every other integration's stored key too**, because a sibling whose key works but whose `GET /v1/users/me` fails silences the whole deployment until it resolves. A sibling **this deployment holds no usable key for** cannot post from here, so it is skipped rather than fenced against — the residual being a token you deleted here that another environment still holds, whose replies then read as a person's. 🔴 **A FOREIGN bot — one that is not ours — is still dropped only when Notion supplies `created_by.type`, which it usually omits on a comment.** That limit is unchanged.
  - *How many times.* **One comment id normally wakes one turn**, with a durable thirty-minute dispatch guard shared across instances. The webhook is acknowledged only after durable acceptance, and pending work is retried by the ten-minute recovery schedule. The contract is at least once: a crash after Eve accepts the turn but before the guard and inbox completion are recorded may cause a duplicate after the five-minute lease expires. This prefers a possible duplicate over silently stranding an accepted comment.
- **Identity-linking a Notion account needs the workspace vouched.** Notion has no @mention for an integration, so you claim a link code by **name-dropping** the agent — a comment whose content is `<your agent's name> link ABC12345` (`oe link ABC12345` on a deployment that configures no name). That is recognised only on an **addressed** (name-drop) comment, and — like shared page memory — only completes when the commenting account resolves **internal**: vouch the workspace (or set `identity.blanketTrust: "internal"`). Unvouched, the claim is refused (the author reads `external`), the same fail-closed posture that gates shared memory. The names come from the `identity.name` setting (the canonical name the agent introduces itself by), the `identity.shortName` setting, and the integration's own resolved display name. The brand tokens `oe` / `open everywhere` apply only on a deployment that configures no name.
- **Silence is a first-class outcome.** Most comments correctly get no reply. Every silent turn is a `notion.no_reply` audit row — the surface is working, not broken. The engagement bar ships deliberately silence-biased; tune it by watching the live `no_reply` rate (no code change). A **different** quiet outcome is a `turn.supervisor_prose_dropped` row on the notion partition: the agent wrote an answer as its turn's closing text and never called `reply`, so nothing was posted. The `reply` tool is the only way words reach a discussion — closing text is never a delivery channel. That row is a defect signal, not a tuning signal — read the session transcript it names.
- **Signing-secret verification is fail-closed.** Every real delivery is HMAC-verified against `NOTION_WEBHOOK_SECRET` (the stored secret, else the env var of that name). Unset or wrong → deliveries are rejected (401) and the agent stays silent. With several integrations configured, OE tries each one's secret and the one that verifies identifies the sender; a delivery no configured integration can verify is rejected. Running locally? Expose your instance with a tunnel and use that HTTPS URL.
- **`webhooks.allowUnverifiedNotion` never fires a routine.** The dev hatch lets an *unsigned* delivery reach the ambient supervisor so you can smoke-test a laptop; it deliberately does **not** admit that delivery into the routine-trigger plane. An acceptance whose only proof is possession of the URL must not be able to start member-authored work. It also identifies **no signer**, so a page a domain reaches only through a container `reach` entry is refused under the hatch — list that page in the domain's `reach` to exercise it locally.
- **A delivery can be refused for naming the wrong workspace.** If one domain's pages go quiet while another domain's work fine, read `GET /control/v1/audit?since=<iso>&actions=notion.scope_refused`. Each row names the page, the claimed workspace, the domain the claim reached and both credentials. The usual honest cause is a subscription whose integration does not serve the domain that claims the workspace: either bind that domain to the integration that actually delivers, or give the domain its own subscription.
- **No ticket-action verbs (`set_state`/`assign`/`add_label`).** Unlike Linear/GitHub, a Notion
  page has no typed status/label/assignee schema OE can map to those verbs generically (a
  database's Status property shape is per-database, not a platform convention) — see
  [Source control § Ticket actions](../../capabilities/source-control.md#ticket-actions-set_state--assign--add_label).
  Called against a Notion ref, all three refuse cleanly ("not supported on notion") rather than
  guess at a mapping. A future Notion-database-aware mapping is possible but not built.
- **No `create_ticket` either**, for the same reason: filing a "ticket" into Notion means creating
  a database row, and which property is the title (and which is status) is per-database, not a
  platform convention. Notion registers no create adapter, so `create_ticket` refuses on it
  **naming the surfaces that do work** (GitHub, Linear) instead of inventing a row shape — see
  [Source control § Filing new work](../../capabilities/source-control.md#filing-new-work-create_ticket).
- **Accountability is OE-audited-only.** Every turn (dispatch, reply, and judged silence) is in OE's append-only audit log. Notion's own audit log is Enterprise-admin-only and not queryable by an integration, so OE's log is the sole record. This is the accepted interim tier until Notion's waitlisted **External Agents API** (a first-class, Notion-audited agent participant with native HITL) lands.

## Status

Built, unit-tested, and driven by the `J-NOT` end-to-end scenario in `packages/core/scripts/e2e/scenarios.ts` (`suite: "core"`, non-optional, deterministic — `judged: false` — gated on the `notionAmbient` fixture), with `J-ENGAGED-notion` covering the engaged-follow-up seam. `J-NOT` drives the on-topic anchor reply, reply-targeting across two discussions, off-topic audited silence, the self-loop guard and the webhook gates. The repository holds the scenarios, not their results, so read live-verification status off those runs rather than off this page.
