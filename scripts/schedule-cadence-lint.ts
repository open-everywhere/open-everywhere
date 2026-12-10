import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TICK_SOURCE = "packages/core/agent/routines/schedule.ts";
const TICK_NAME = "DISPATCH_TICK_MINUTES";
const CENSUS_SOURCE = "scripts/eve-auth-paths-lint.ts";

export function minuteSet(field: string): readonly number[] | undefined {
  const out = new Set<number>();
  for (const part of field.split(",")) {
    const m = /^(\*|(\d{1,2})(?:-(\d{1,2}))?)(?:\/(\d{1,2}))?$/u.exec(part);
    if (!m) return undefined;
    const step = m[4] !== undefined ? Number(m[4]) : 1;
    if (step < 1) return undefined;
    let from = 0;
    let to = 59;
    if (m[1] !== "*") {
      from = Number(m[2]);
      to = m[3] !== undefined ? Number(m[3]) : m[4] !== undefined ? 59 : from;
    }
    if (from > 59 || to > 59 || from > to) return undefined;
    for (let v = from; v <= to; v += step) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

export function minIntervalMinutes(cron: string): number | undefined {
  const fields = cron.trim().split(/\s+/u);
  if (fields.length !== 5) return undefined;
  const minutes = minuteSet(fields[0]!);
  if (minutes === undefined || minutes.length === 0) return undefined;
  if (minutes.length === 1) return 60;
  let gap = 60 - minutes[minutes.length - 1]! + minutes[0]!;
  for (let i = 1; i < minutes.length; i++) gap = Math.min(gap, minutes[i]! - minutes[i - 1]!);
  return gap;
}

export function offGridMinutes(cron: string, tick: number): readonly number[] | undefined {
  const fields = cron.trim().split(/\s+/u);
  if (fields.length !== 5) return undefined;
  const minutes = minuteSet(fields[0]!);
  if (minutes === undefined || minutes.length === 0) return undefined;
  return minutes.filter((m) => m % tick !== 0);
}

export function censusFiles(source: string): readonly string[] {
  const start = source.indexOf("export const OE_SCHEDULES");
  if (start < 0) return [];
  const end = source.indexOf("\n};", start);
  if (end < 0) return [];
  return [...source.slice(start, end).matchAll(/^\s{2}"([^"]+\.ts)":/gmu)].map((m) => m[1]!).sort();
}

export function scheduleCron(source: string, tick: number): { readonly cron: string } | { readonly error: string } {
  const found = [...source.matchAll(/\bcron:\s*(["'`])((?:(?!\1).)*)\1/gu)];
  if (found.length !== 1) return { error: `expected one \`cron:\` literal, found ${found.length}` };
  const raw = found[0]![2]!.replaceAll(`\${${TICK_NAME}}`, String(tick));
  if (raw.includes("${")) return { error: `the cron \`${raw}\` interpolates a value this lint cannot read` };
  return { cron: raw };
}

let passed = 0;
function ok(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ lint:schedule-cadence: ${msg}`);
    process.exit(1);
  }
  passed++;
}

function selfTest(): void {
  ok(minIntervalMinutes("* * * * *") === 1, "self-test: `* * * * *` fires every minute");
  ok(minIntervalMinutes("*/5 * * * *") === 5, "self-test: `*/5` fires every 5 minutes");
  ok(minIntervalMinutes("*/10 * * * *") === 10, "self-test: `*/10` fires every 10 minutes");
  ok(minIntervalMinutes("*/7 * * * *") === 4, "self-test: `*/7` wraps from :56 to :00, a 4-minute gap");
  ok(minIntervalMinutes("0,30 * * * *") === 30, "self-test: `0,30` fires every 30 minutes");
  ok(minIntervalMinutes("0 3 * * *") === 60, "self-test: a fixed minute fires at most hourly");
  ok(minIntervalMinutes("5-8 * * * *") === 1, "self-test: a range fires every minute inside it");
  ok(minIntervalMinutes("10/20 * * * *") === 20, "self-test: `10/20` fires at :10, :30 and :50");
  ok(minIntervalMinutes("*/5 * * *") === undefined, "self-test: a four-field cron is unreadable, not a pass");
  ok(minIntervalMinutes("L * * * *") === undefined, "self-test: an unknown token is unreadable, not a pass");
  const viaTick = scheduleCron("defineSchedule({ cron: `*/${DISPATCH_TICK_MINUTES} * * * *` })", 10);
  ok("cron" in viaTick && viaTick.cron === "*/10 * * * *", "self-test: the tick constant is filled in");
  ok("error" in scheduleCron("defineSchedule({ cron: `*/${OTHER} * * * *` })", 10), "self-test: any other interpolation is a finding");
  ok(offGridMinutes("*/15 * * * *", 10)?.join(",") === "15,45", "self-test: `*/15` fires at :15 and :45, off the 10-minute grid");
  ok(offGridMinutes("*/30 * * * *", 10)?.length === 0, "self-test: `*/30` stays on the 10-minute grid");
  ok(offGridMinutes("0 3 * * *", 10)?.length === 0, "self-test: minute 0 is on the grid");
  ok(offGridMinutes("L * * * *", 10) === undefined, "self-test: an unknown token is unreadable, not on the grid");
  const census = censusFiles('x\nexport const OE_SCHEDULES: R = {\n  "a/b.ts": { sends: false },\n  "c/d.ts": {\n    sends: true,\n  },\n};\nconst OTHER = {\n  "e/f.ts": 1,\n};\n');
  ok(census.join(",") === "a/b.ts,c/d.ts", "self-test: the census keys are read from the OE_SCHEDULES table only");
}

function readTick(): number {
  const m = new RegExp(`export const ${TICK_NAME}\\s*=\\s*(\\d+)\\s*;`, "u").exec(readFileSync(join(ROOT, TICK_SOURCE), "utf8"));
  ok(m !== null, `${TICK_SOURCE} no longer declares \`export const ${TICK_NAME} = <n>;\` — point this lint at the new home`);
  return Number(m![1]);
}

const DEFINE_SCHEDULE_IMPORT = /^import\s*\{[^}]*\bdefineSchedule\b[^}]*\}\s*from\s*["']eve\/schedules["']/mu;

function scheduleFiles(): string[] {
  const listed = execFileSync("git", ["ls-files", "-z", "--", "*.ts"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter(
      (f) =>
        f.length > 0 &&
        !/(^|\/)(scripts|tests?)\//u.test(f) &&
        !/[-.]test\.ts$/u.test(f) &&
        !f.includes("/docs/generated/") &&
        !f.includes("/node_modules/"),
    );
  ok(listed.length > 0, "`git ls-files` returned no TypeScript files — run the lint from a checkout");
  return listed.filter((f) => {
    const text = readFileSync(join(ROOT, f), "utf8");
    return DEFINE_SCHEDULE_IMPORT.test(text) && text.includes("defineSchedule(");
  });
}

selfTest();
const tick = readTick();
const files = scheduleFiles();
ok(files.length > 0, "no `defineSchedule(` call found in the tree — the walk is broken, not the rule satisfied");
const census = censusFiles(readFileSync(join(ROOT, CENSUS_SOURCE), "utf8"));
ok(census.length > 0, `${CENSUS_SOURCE} no longer declares the OE_SCHEDULES table — point this lint at the new census`);

const findings: string[] = [];
for (const file of census) if (!files.includes(file)) findings.push(`${file}: in the OE_SCHEDULES census, but this lint does not find its \`defineSchedule\` import`);
for (const file of files) if (!census.includes(file)) findings.push(`${file}: a schedule that is missing from the OE_SCHEDULES census (${CENSUS_SOURCE})`);
for (const file of files) {
  const found = scheduleCron(readFileSync(join(ROOT, file), "utf8"), tick);
  if ("error" in found) {
    findings.push(`${file}: ${found.error}`);
    continue;
  }
  const interval = minIntervalMinutes(found.cron);
  if (interval === undefined) findings.push(`${file}: cannot read the cron \`${found.cron}\``);
  else if (interval < tick) findings.push(`${file}: \`${found.cron}\` fires every ${interval} minute(s), more often than ${TICK_NAME} (${tick})`);
  const offGrid = offGridMinutes(found.cron, tick);
  if (offGrid !== undefined && offGrid.length > 0) {
    findings.push(`${file}: \`${found.cron}\` fires at minute ${offGrid.join(", ")}, off the dispatcher's ${tick}-minute grid, so it wakes the database on its own`);
  }
}

if (findings.length > 0) {
  console.error(
    `✗ lint:schedule-cadence: ${findings.length} schedule finding(s):\n` +
      findings.map((f) => `  - ${f}`).join("\n") +
      `\n  Neon suspends compute after 5 idle minutes. A store read off the dispatcher's grid, or more often than it, wakes the database on its own.` +
      `\n  Run it on the dispatcher's grid (\`*/${tick} * * * *\`) or slower (docs/deploy/database-graduation.md).`,
  );
  process.exit(1);
}
passed++;
console.log(`✓ lint:schedule-cadence: ${passed} checks — ${files.length} schedules, all in the census, each on the ${tick}-minute grid of ${TICK_NAME}.`);
