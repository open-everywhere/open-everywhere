# Connectors

A **connector** gives the agent a vendor's tools — a host-side MCP connection grouped under a
provider, with scoped credentials and an allowlist. It's a [per-bundle adapter](./adapter-model.md):
each provider is selected inside config-as-code. This page is *how to add one*; the
[connectors & providers](../capabilities/connectors-and-providers.md) page is the concept, and
[credentials & the two planes](../security/credentials-and-planes.md) covers where the token lives.

## What a provider groups

A **provider** is the unit you connect ("Notion", "Linear"). It groups three things:

1. a host-side **MCP connection** — the vendor's tool server;
2. the **credentials** you've configured against it — each a fixed key or an OAuth connector,
   with an id you choose (`team-readonly`, `team-rw`, …); and
3. an **allowlist** of which credential types that connection accepts (an OAuth-only MCP server
   declares `[service-oauth, user-oauth]`; one that also takes a static token adds `api-key`).

```
connector credentials "notion" {
  connector:  notion              // the host-side MCP connection slug
  allows:     [api-key, service-oauth]
  credentials:
    team-key   : api-key       (broker db, secretRef db:notion:team-key)
    team-oauth : service-oauth (connector oauth/notion-app)
}
```

A bundle grants `connectors: [{ name: "notion", credential: "team-key" }]`; the
[resolver](../how-it-works/access-and-scoping.md) checks the allowlist and the universe gate
and binds that credential **to this surface**, narrowest-wins.

## Declare an MCP server in your app

Most hosted MCP servers need nothing but a URL and a sign-in. Declare one in your app's own
config, `agent/access/mcp-servers.ts`, in one pull request. This is the path for a deployer; the
package path below is for a connection that ships inside a package.

```ts
// agent/access/mcp-servers.ts
import { defineMcpServers } from "@open-everywhere/core/agent/connections/mcp-servers.js";

export const MCP_SERVERS = defineMcpServers([
  {
    name: "fullstory", // the connection slug: agent/tools/fullstory.ts and the grant key
    url: "https://<the vendor's hosted MCP endpoint>",
    description: "FullStory: search sessions, read session summaries and product analytics.",
  },
]);
```

Then run `npx oe build` and commit the diff. What the entry gives you:

- **A connection.** `oe build` writes `agent/tools/<name>.ts`, a stub that builds the connector
  mount from your list and passes it through `seatCut`. Each op of the server reaches the model as a
  deferred tool named `<name>__<op>`, with its result inside the untrusted-content envelope. The
  golden plan (`scripts/goldens/roster-plan.txt`) shows one line per server. A name that a package
  already mounts as a tool or a connection is refused.
- **No window gate.** The stub has no `windowGated` wrapper, so it mounts on every grain, as
  `eve__tool` does. The seat cut decides per op by name, the connector grant decides per
  connection, and the approval policy decides per op call. In this repository only,
  `lint:window-gate` reads every file under `agent/tools/` with no default posture. There it
  refuses the stub until `<name>` has a row in `WINDOW_UNGATED_TOOLS`
  (`packages/core/agent/access/window-gate-manifest.ts`). The same change adds `<name>` to
  `WORKER_INDEX_MACHINERY` (`packages/core/agent/access/worker-capabilities.ts`) and gives it a
  `WORKER_SEAT_UNREACHABLE` entry in `packages/core/scripts/eval/_worker-seat.ts`, because
  `lint:capabilities` and the offline worker seat refuse an undeclared name. An app made with
  `@open-everywhere/create` runs none of these checks.
- **A sign-in.** The default is MCP OAuth discovery, dynamic client registration and PKCE against
  the URL: no client id and no secret. A vendor WITHOUT dynamic registration takes
  `signIn: { mode: "static-confidential", authorizationEndpoint, tokenEndpoint, clientId,
  clientSecretRef, bodyEncoding }`. `clientSecretRef` names the secret in the credential store,
  never its value. `defineMcpServers` refuses a literal `clientSecret`, a non-`https` URL, and a URL
  with a user-info part or a query string, because a token in a URL is a secret in Git.
- **Each internal person's own account, in their own DM.** Core derives a `user-oauth` credential
  and a bundle that grants it at the built-in `oe:everyone` person-group. The resolver matches that
  group only in a DM with an attested caller whose DM trust is `internal`, so every internal person
  reaches the server as THEMSELVES. A person
  who has not signed in gets the "Connect my account" card on their first call. This needs
  `connectors.userPrincipal`, which ships on: with it off, a DM's `user-oauth` binding is refused,
  so a declared server works in no DM.
- 🔴 **An external account does not get the server by default** (OPE-2415). The resolver reads the
  DM's trust verdict, which fails closed to `external`, so a Slack Connect user, a Slack guest and an
  unvouched Discord user (one who only shares a server with the bot) are not in `oe:everyone`. They
  do not sign in through your OAuth client unless you grant them on purpose. A workspace or Grid
  `trust: "internal"` declaration, or `identity.blanketTrust: "internal"`, raises a DM partner whose
  lookup failed, so that partner is in `oe:everyone`. See
  [the built-in group](../how-it-works/access-and-scoping.md#person-groups-grouping-people-not-rooms) for what counts as internal on each
  platform.
- **To grant an external person, or to narrow the server,** name person-groups:
  `people: { groups: ["<group>"] }`. A declared group matches whatever the caller's trust, so a group
  that lists an external account gives that person the server, as a reviewed line in Git. A
  group that is broad (a link-set member, or 8+ members) also needs
  `people: { groups: [...], allowBroad: "<reason>" }`. `allowBroad` applies to every group in
  the entry, and the lint refuses it on a narrow group. To give the server to a broad group and a
  narrow one, name only the broad group(s) in `people`. Then bind the narrow group to the bundle
  `mcp-server:<name>` by hand in `agent/access/bundles.ts`.
- **Nothing in a channel.** Core also derives a `workspace-oauth` credential: the org's own account
  on the server. It is inert until an admin grants it on a bundle in `agent/access/bundles.ts`,
  as with any connector. A personal login never resolves in a channel.

### A chat platform's own server, on the person's sign-in

`personalSurface: { platform, label }` marks an entry as the chat platform's OWN MCP server on each
person's own sign-in, such as Slack's. It is narrower than any other declared server:

- It resolves only in a **1:1 DM on that platform**. The derived binding carries `scope.platform`, a
  narrowing a `group`-level binding takes, and the resolver applies it in the DM branch only.
- It carries **no org credential**: the catalogue holds the person's `user-oauth` alone, so no
  bundle can grant it to a channel.
- Its connection **refuses every call outside such a DM**, before the approval card and before the
  mint (`connections/personal-surface-fence.ts`). This holds whatever a bundle or a member-plane grant
  says, and each refusal writes `connector.refused` with reason `personal_surface`.
- **A write as the person always takes a card.** On an unattended turn (a routine's fire) every op
  that is not a read is refused, so a routine permission cannot lift a write in the person's name.
- Its bundle copy is **bot first**: the seat answers from the bot's own access and offers the
  person's connection only when the bot cannot see what was asked.

The Slack bundle ships the preset `slackAsYou` — see
[Search Slack as you](../deploy/surfaces/slack.md#search-slack-as-you). Teams through Microsoft
Graph on the person's sign-in takes the same field with `platform: "teams"`, from the Teams bundle.

A person in chat cannot add a server. A server that is not in the list has no connection, no
credential and no grant, and the list changes only by pull request.

### Ask the agent to set one up

"Set up FullStory" in a DM or a channel routes to `propose_mcp_server`, a worker tool. The worker
proposes ONE entry for this file. When the person gives the MCP URL and the documentation URLs, the
worker needs no research and uses them. Otherwise it researches the vendor with `web_search` and
`web_fetch` first. A refused documentation fetch (for example, a host the egress policy does not
allow) does not stop a proposal whose MCP URL and documentation URLs are already in hand: the tool
reads no URL, and the admin checks the entry against the documentation URLs in the PR before the
merge. When the worker lacks the MCP URL or a documentation URL (the person did not give it, and the
worker could not read it), it asks the person for the missing one and does not guess. A
member taps the card, and the agent opens a pull request on the deployment's config repo
(`accessRequests.configRepo` in `agent/access/access-requests.ts`) for an admin to merge. The agent
never applies the change itself, and nothing is set up until the merge.

- The PR body names the vendor documentation URLs on the request, so the reviewer can check the
  server URL against them. These URLs come from the agent's research or from the person's own
  links, and the PR body says that the agent may not have read them. It also lists each step a person does by hand in the vendor's console.
  For a static client, that is the redirect URI to register
  (`https://<host>/oauth/v1/callback`) and the `npx oe secret set <clientSecretRef>` command to run
  after the merge.
- 🔴 The PR and the card both say that a merged entry reaches every internal person who can DM the
  agent, unless the entry names `people.groups`, and that an external account gets it only through
  a group that lists them.
- The tool refuses an external conversation (a shared channel, a guest, an outside account), a turn
  that a non-member's message woke, and a routine fire. A message the worker reads during the turn
  is fenced, and under the shipped `withhold` grain a refuted author's text is replaced. The card
  then takes the ordinary approval chain, and an unattended run is denied.
- The tool needs the access-request config (an admin channel and a config repo) and the
  `baseMcpServers` baseline in `agent/access/access-requests.ts`. Without them it refuses and names
  the hand edit. With `dryRun: true` it validates and reports, and opens nothing.
- The proposed name must be free. A name the app already declares, or a connection core already
  mounts (`notion`), is refused before the card, because `oe build` would refuse it after the merge.

The shipped Notion connection builds through the same builder (`connections/mcp-server-connection.ts`), but stays a core module:
it also carries the org's REST key credentials and an env fallback secret, which a declared server
does not take.

A connector gives the agent a vendor's TOOLS AND DATA. To hand a whole task to another organisation's
AGENT instead, declare it in `agent/access/a2a-agents.ts`: see [A2A agents](./a2a-agents.md).

## Defining a new MCP connection in a package

A connection mounts as a **connector mount** (`packages/core/agent/connections/connector-mount.ts`):
a `defineDynamic` tool file, under the app's `agent/tools/<slug>.ts`. Before each model call it lists
the server's ops with OE's own MCP client, memoised per session and principal, and returns one
deferred tool per op, named `<slug>__<op>`. The slug is exactly the name a catalogue's `connector`
field and a grant's `name` reference. Each tool's `toModelOutput` applies the connector-result
fence, and the roster shim passes the map through `seatCut`, so every seat cut applies to each op by
name.

🔴 **Do not mount an MCP server as an eve `defineMcpClientConnection`.** eve's MCP connection runtime
has no per-result transform, so its results reach the model outside the untrusted-content envelope.
eve also refuses a dynamic tool named `<slug>__*` while a connection named `<slug>` is mounted
(`connections/ownership.js`), so a connection is a connector mount or an eve connection, never both.

**No connection event starts a turn on a shipped tree.** eve 1.x can start a turn from an event of a
mounted eve connection that declares `experimental_events` (`runtime/connections/events/dispatch-step.js`).
That turn attaches with the channel name set to the connection name. Open Everywhere mounts no eve
connection, so no such turn starts. An app that mounts its own eve connection with
`experimental_events` gets turns whose platform no test pins. The platform that the connector hard
gate reads for such a turn (`readChannelKind` in `access/connector-scope.ts`) is not proven. eve
passes the connection name as the channel name, so the gate can read the connection name as the
platform.

🔴 **The app's slot directories are build output, not a place to author.** `npm run oe:build`
rewrites them wholesale, so a file you write there is deleted by the next build. Author the mount in
a package and declare it, the same way [a tool or a channel](./tools.md) is declared:

1. Write the module in the package — `packages/core/agent/connections/<slug>.ts`, or
   `packages/providers/<name>/agent/connections/<slug>.ts` for a [bundle](./provider-bundles.md).
2. Declare it in that package's `agent/contributions.ts` as a TOOL:
   `{ kind: "tool", name: "<slug>", module: "agent/connections/<slug>.js" }`.
3. Run `npx oe build --accept` and commit `roster.lock.json`. The build writes the app's
   `agent/tools/<slug>.ts` shim, which wraps the module in `seatCut`.
4. Add `"<slug>"` to `WINDOW_UNGATED_TOOLS` in `packages/core/agent/access/window-gate-manifest.ts`.
   The manifest has no default posture, so in this repository `lint:window-gate` refuses the new
   shim until the slug has a row. A connector mount is window-ungated, as `eve__tool` and
   `eve__search` are: the window grain does not decide which ops a seat holds. The seat cut decides
   per op by name, the connector grant decides per connection, and the mount's approval policy
   decides per op call.
5. Add `"<slug>"` to `WORKER_INDEX_MACHINERY` in `packages/core/agent/access/worker-capabilities.ts`.
   A mount slug is not a verb, so it stays out of the worker-capability index, and
   `checkWorkerCapabilityGroups` refuses an ungated name that no group and no exclusion set holds.
   Also add a `WORKER_SEAT_UNREACHABLE` entry in `packages/core/scripts/eval/_worker-seat.ts`, with
   its reason, because the offline worker seat cannot list a live server's ops.

The module itself default-exports a connector mount:

```ts
// packages/core/agent/connections/<slug>.ts
import { defineConnectorMount } from "./connector-mount.js";
import { mcpConnectionMountSpec } from "./mcp-server-connection.js";

export default defineConnectorMount(
  mcpConnectionMountSpec({
    name: "<slug>",
    url: "https://mcp.example.com/mcp", // the vendor's hosted MCP server
    description: "…",
  }),
);
```

`packages/core/agent/connections/notion.ts` is the shipped worked example. It builds its spec
through `mcpConnectionMountSpec(...)` (`connections/mcp-server-connection.ts`), the one builder
every MCP connection uses. The builder declares the sign-in, takes the `url` and `auth` from
`selectConnectorTransport(...)` so the mount picks up the
[transport seam](./adapter-model.md#the-connector-transport-seam-is-swappable-too), and attaches
the approval policy. `auth` resolves the credential HOST-SIDE per call: the per-surface hard gate
(`assertConnectorGranted`, `access/connector-scope.ts`) runs first, then the app-principal or
user-principal token path (`connections/connector-auth.ts`). A listing that the server refuses for
sign-in offers one tool, `<slug>__sign_in`, whose call runs that sign-in. The listed MCP
`annotations` feed the connector-op hints lookup (`connections/connector-tool-hints.ts`). The other
files under `packages/core/agent/connections/` are helper modules, not connections.

The credential never lives on the connection — a provider's `ConnectorCredential` names a
`secretRef` + `broker` (or a `home` bag for an OAuth-homed credential, or a future registered
vendor home), and resolves through the [credential broker](./credential-brokers.md) or the
connector-plane OAuth transport. There is no separate "federation" registration layer or per-org
enable list: a
connection is either declared in a package's `contributions.ts` and mounted by the roster (once,
reviewable) or it isn't; **whether any surface may actually use it** is entirely the provider/bundle grant
(`allows` + a domain/channel binding) — an ungranted surface's calls are refused fail-closed by
`assertConnectorGranted`, never by a connection-level toggle.

## The credential catalogue and allowlists

A credential's **principal** — *who the agent acts as* — is derived from its `type`
(`principalOf`, `access/connector-credentials.ts`), not a separate field you set: `api-key` and
`service-oauth` are **app**-principal (an org-shared identity, e.g. a team Notion), reachable
from **channel/domain** surfaces; `user-oauth` is **user**-principal (the calling human's own
grant), reachable **only from that person's DM**. This is structural, not advisory: the
resolver refuses to attach a user-principal credential to any channel/domain binding — a
personal login can never leak into a shared channel, and is never even offered when an admin
scopes a domain. The provider's `allows` allowlist then constrains *which credential types*
its connection accepts at all, so a bundle can't bind a credential type the vendor's server
won't honour. See [Connectors & providers](../capabilities/connectors-and-providers.md#the-credential-axis-who-the-agent-acts-as)
for the full principal/universe table.

## MCP vs REST

The two transports differ in **whose credential they carry**, and that is what picks one.

**REST is the domain's road.** It is the **egress plane**: the agent calls the REST API and the
firewall injects the ORGANISATION's own key by host, guided by a
[skill](../capabilities/skills-and-plugins.md) that carries "which endpoint, when". That is a
bundle egress grant (host + credential) plus a skill, not a provider transport — see
[credentials & the two planes](../security/credentials-and-planes.md). The whole API is on this
road, not a long tail of it.

**A connector (host-side MCP) acts as the subject on its grant.** A `user-oauth` grant carries one
person's own account and reaches what that person can see, as that person. A `workspace-oauth`
grant carries the organisation's account through the org consent. It is the vendor's curated,
agent-shaped tool set — cheap, lazily discovered.

A provider can have both, and holding one is no reason to avoid the other. Pick the road by whose
account the work belongs to. The REST skill stays the domain's primary road, and a bound
`workspace-oauth` connector is a second organisation road. Work the domain owns never goes over a
`user-oauth` connector, because that connector acts as the person. See
[MCP vs REST](../capabilities/connectors-and-providers.md#mcp-vs-rest--when-to-use-which).

## On Vercel / Off Vercel

- **Everywhere:** OAuth connectors resolve through the built-in own-rolled OAuth flow, which mints
  and refreshes tokens host-side (DCR+PKCE against the hosted MCP server, tokens in an AES vault);
  the MCP call runs entirely host-side and never enters the sandbox. Its callback seam is
  `packages/core/agent/connections/oe-oauth-callback.ts` (`registerOeOauthCallbackCompleter` and
  `OE_OAUTH_CALLBACK_PATH`, both on the adapter-api barrel), mounted as the channel
  `oe-oauth-callback`. (The original Vercel Connect adapter that filled this seam was deleted.)
- **Static-key MCP** connections work with the `env` broker (the `secretRef` is an env var) — no
  OAuth flow needed. Long-lived bearer tokens can also be supplied as static credentials.
