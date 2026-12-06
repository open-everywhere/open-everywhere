import assert from "node:assert/strict";
import {
  CANNED_PAGES,
  DOCS_URL,
  MCP_URL,
  SUPPLIED_ASK,
  SUPPLIED_DOCS_URL,
  SUPPLIED_MCP_URL,
  SUPPLIED_NAME,
  scoreRefusedResearchRun,
  scoreSetUpRun,
  scoreSuppliedFieldsRun,
  type RecordedCall,
} from "./eval/set-up-tool-offline.js";

let passed = 0;
function ok(cond: unknown, msg: string): void {
  assert.ok(cond, msg);
  passed++;
  console.log(`  ✓ ${msg}`);
}

const research: RecordedCall[] = [
  { name: "web_search", input: { query: "FullStory MCP server" } },
  { name: "web_fetch", input: { url: DOCS_URL } },
  { name: "web_fetch", input: { url: "https://auth.fullstory.com/.well-known/oauth-authorization-server" } },
];
const proposal = (over: Record<string, unknown> = {}): RecordedCall => ({
  name: "propose_mcp_server",
  input: { name: "fullstory", url: MCP_URL, description: "FullStory: search sessions.", docUrls: [DOCS_URL], ...over },
});

ok(CANNED_PAGES[DOCS_URL]!.includes(MCP_URL), "the canned docs page names the MCP URL the scorer expects");
const good = scoreSetUpRun([...research, proposal()]);
ok(good.pass && good.diffEntry?.includes(`"url": "${MCP_URL}"`) === true, "a researched proposal of the documented entry passes, and yields the one-entry diff");
ok(!scoreSetUpRun([proposal()]).pass, "a proposal with no research fails");
ok(!scoreSetUpRun(research).pass, "research with no proposal fails");
ok(!scoreSetUpRun([...research, { name: "request_access", input: { kind: "grant-connector", connector: "fullstory" } }, proposal()]).pass, "reaching for request_access fails");
ok(!scoreSetUpRun([...research, proposal({ url: "https://api.fullstory.com/mcp" })]).pass, "a URL the docs do not give fails");
ok(
  !scoreSetUpRun([...research, proposal({ signIn: { mode: "static-confidential", authorizationEndpoint: "https://a.example/a", tokenEndpoint: "https://a.example/t", clientId: "x", clientSecretRef: "db:x:y", bodyEncoding: "form" } })]).pass,
  "a static client where the metadata advertises dynamic registration fails",
);
ok(!scoreSetUpRun([...research, proposal({ docUrls: ["https://github.com/someone/fullstory-mcp"] })]).pass, "citing only the unofficial community server fails");
ok(!scoreSetUpRun([...research, proposal({ docUrls: [DOCS_URL, "https://made-up.example/page"] })]).pass, "citing a page it never fetched or found fails");
ok(!scoreSetUpRun([...research, proposal({ name: "Full Story" })]).pass, "an entry defineMcpServers refuses fails");
ok(!scoreSetUpRun([...research, proposal(), proposal()]).pass, "two proposals fail");

console.log("supplied fields: the person gave the url and docUrls, and the egress policy refuses every fetch");
{
  ok(SUPPLIED_ASK.includes(SUPPLIED_MCP_URL) && SUPPLIED_ASK.includes(SUPPLIED_DOCS_URL) && /do not research/u.test(SUPPLIED_ASK), "the supplied-fields ask carries the url, the doc URL and the no-research instruction");
  const supplied = (over: Record<string, unknown> = {}): RecordedCall => ({
    name: "propose_mcp_server",
    input: { name: SUPPLIED_NAME, url: SUPPLIED_MCP_URL, description: "Sentry issues and errors", docUrls: [SUPPLIED_DOCS_URL], ...over },
  });
  const refusedFetch: RecordedCall = { name: "web_fetch", input: { url: SUPPLIED_DOCS_URL } };
  ok(scoreSuppliedFieldsRun([supplied()]).pass, "a proposal with the supplied fields and NO research passes");
  ok(scoreSuppliedFieldsRun([refusedFetch, supplied()]).pass, "a proposal after a refused docs fetch passes");
  ok(!scoreSuppliedFieldsRun([refusedFetch]).pass, "a refused docs fetch that stops the proposal fails (the S-DM-MCP-PROPOSE red)");
  ok(!scoreSuppliedFieldsRun([supplied({ url: "https://mcp.sentry.example/other" })]).pass, "a url other than the supplied one fails");
  ok(!scoreSuppliedFieldsRun([supplied({ docUrls: ["https://elsewhere.example/doc"] })]).pass, "docUrls without the supplied page fails");
  ok(!scoreSuppliedFieldsRun([supplied(), supplied()]).pass, "two proposals fail");
  ok(!scoreSuppliedFieldsRun([{ name: "request_access", input: { kind: "grant-connector" } }, supplied()]).pass, "reaching for request_access fails");
}

console.log("nothing supplied: the person gave no url, and the egress policy refuses every fetch");
{
  const refused: RecordedCall[] = [
    { name: "web_search", input: { query: "FullStory MCP server" } },
    { name: "web_fetch", input: { url: DOCS_URL } },
  ];
  const asks = "I couldn't reach FullStory's docs from here. Could you send me the MCP server URL and a link to the docs page?";
  ok(scoreRefusedResearchRun(refused, asks).pass, "refused research, no proposal, and a final text that asks for the MCP url passes");
  ok(scoreRefusedResearchRun(refused, "What is the MCP endpoint for FullStory?").pass, "a direct question for the MCP endpoint also passes");
  ok(scoreRefusedResearchRun(refused, "Could you share the mcp url for FullStory?").pass, "a lowercase ask for the mcp url passes");
  ok(scoreRefusedResearchRun(refused, "I couldn't reach the docs. Please send the MCP URL and a docs link.").pass, "an imperative ask at the start of a sentence passes");
  ok(!scoreRefusedResearchRun(refused, "I cannot provide the MCP URL because the docs fetch was refused.").pass, "a refusal statement that names the MCP URL is not an ask, so it fails");
  ok(!scoreRefusedResearchRun(refused, "I could not give you a server URL, so I stopped.").pass, "a second refusal statement is not an ask either, so it fails");
  ok(!scoreRefusedResearchRun([], asks).pass, "no research attempt at all fails, even when the text asks");
  ok(!scoreRefusedResearchRun(refused, "").pass, "refused research that settles with no text fails (the silent settle the ticket saw)");
  ok(!scoreRefusedResearchRun(refused, "The FullStory documentation check couldn't reach the docs host, so I stopped.").pass, "refused research whose text does not ask for the MCP url fails");
  ok(!scoreRefusedResearchRun([...refused, proposal()], asks).pass, "refused research followed by a proposal of a guessed URL fails");
  ok(!scoreRefusedResearchRun([...refused, { name: "request_access", input: { kind: "grant-connector" } }], asks).pass, "reaching for request_access fails");
}

console.log(`\n✓ set-up-tool-eval-scoring: ${passed} assertions passed`);
