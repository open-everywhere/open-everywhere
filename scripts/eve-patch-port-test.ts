// test:eve-patch-port — proves `npm run eve:patch-port` matches the committed eve patch.
//
// The re-roll script is the mechanical re-roll path for an eve bump. It carries one op per patch hunk
// and anchors each op on pristine eve bytes. A stale op (a part the patch retired, or a file eve
// no longer ships) breaks the script on the next bump, when nobody runs it. This test runs it now.
//
// The test builds a pristine eve from the installed one: it copies node_modules/eve to a scratch
// directory and reverse-applies the committed patches/eve+<version>.patch. It then proves:
//   1. `--check` on the pristine copy locates every anchor and exits 0.
//   2. `--apply` on the pristine copy exits 0, and the result is byte-identical to the installed
//      (patched) eve, file for file. An extra op, a missing op or a wrong replacement each fails.
//   3. `--check` on the installed (patched) eve refuses with exit 1 (the double-apply guard).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = join(REPO, "scripts", "eve-patch-port.ts");
const INSTALLED = join(REPO, "node_modules", "eve");

let passed = 0;
function ok(cond: boolean, label: string): void {
  assert.ok(cond, label);
  passed++;
}

const version = (JSON.parse(readFileSync(join(INSTALLED, "package.json"), "utf8")) as { version: string }).version;
const patchFile = join(REPO, "patches", `eve+${version}.patch`);
ok(existsSync(patchFile), `the installed eve ${version} has a committed patch at ${relative(REPO, patchFile)}`);

function runPort(args: readonly string[]): { status: number | null; output: string } {
  const r = spawnSync(process.execPath, ["--import", "tsx", PORT, ...args], { cwd: REPO, encoding: "utf8" });
  return { status: r.status, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

function filesUnder(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules") continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) out.push(relative(root, path).split(sep).join("/"));
    }
  };
  walk(root);
  return out.sort();
}

const scratch = mkdtempSync(join(tmpdir(), "oe-eve-patch-port-"));
try {
  const pristine = join(scratch, "node_modules", "eve");
  cpSync(INSTALLED, pristine, {
    recursive: true,
    filter: (src) => relative(INSTALLED, src).split(sep)[0] !== "node_modules",
  });
  const reverse = spawnSync("git", ["apply", "-R", patchFile], { cwd: scratch, encoding: "utf8" });
  assert.equal(
    reverse.status,
    0,
    `git apply -R ${relative(REPO, patchFile)} failed on a copy of the installed eve — the install does not carry ` +
      `the committed patch, so this test has no pristine baseline:\n${reverse.stdout}${reverse.stderr}`,
  );
  passed++;

  const check = runPort(["--check", "--eve", pristine]);
  assert.equal(
    check.status,
    0,
    `eve:patch-port --check on pristine eve ${version} must exit 0. A stale op (a retired part, or a file eve no ` +
      `longer ships) fails here:\n${check.output}`,
  );
  passed++;
  ok(check.output.includes(`every anchor located on eve ${version}`), `--check reports every anchor located:\n${check.output}`);

  const apply = runPort(["--apply", "--eve", pristine]);
  assert.equal(apply.status, 0, `eve:patch-port --apply on pristine eve ${version} must exit 0:\n${apply.output}`);
  passed++;
  ok(apply.output.includes("every marker present"), `--apply reports every marker present:\n${apply.output}`);

  const installedFiles = filesUnder(INSTALLED);
  const portedFiles = filesUnder(pristine);
  assert.deepEqual(portedFiles, installedFiles, "the ported copy holds the same file list as the installed eve");
  passed++;
  const differ = installedFiles.filter((f) => !readFileSync(join(INSTALLED, f)).equals(readFileSync(join(pristine, f))));
  assert.deepEqual(
    differ,
    [],
    `eve:patch-port --apply must reproduce ${relative(REPO, patchFile)} byte for byte. These files differ from the ` +
      `installed (patched) eve: ${differ.join(", ")}`,
  );
  passed++;

  const refuse = runPort(["--check", "--eve", INSTALLED]);
  ok(refuse.status === 1, `eve:patch-port --check on the installed (patched) eve exits 1, got ${refuse.status}:\n${refuse.output}`);
  ok(refuse.output.includes("REFUSING"), `the installed eve trips the double-apply guard:\n${refuse.output}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

console.log(`✓ eve patch port: the re-roll script reproduces patches/eve+${version}.patch on pristine eve ${version}. ${passed} assertions.`);
