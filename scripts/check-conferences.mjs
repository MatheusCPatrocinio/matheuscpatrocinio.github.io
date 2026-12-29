#!/usr/bin/env node
// Checks the conference calendar data and the organisers' pages it links to.
// Writes a Markdown report to stdout (and to $REPORT_FILE if set).
// No dependencies. Needs Node 18+ for global fetch; 20+ recommended.

import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT       = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_FILE  = process.env.DATA_FILE  || path.join(ROOT, "_data", "conferences.json");
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, "scripts", "conferences-link-state.json");
const REPORT_FILE = process.env.REPORT_FILE || "";

const SOON_DAYS = 45;          // how far ahead to call something "coming up"
const FETCH_TIMEOUT_MS = 20000;
const POLITE_DELAY_MS = 400;
const CONCURRENCY = 6;

const today = new Date();
today.setHours(0, 0, 0, 0);

const parseDate = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, m - 1, d);
};
const daysFrom = (d) => Math.round((d - today) / 86400000);
const fmt = (d) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- data checks

function checkData(data) {
  const problems = [];
  const stale = [];
  const dueSoon = [];
  const overdueEstimates = [];

  const entries = data.entries || [];
  if (!entries.length) problems.push("`entries` is empty — nothing to check.");

  for (const [i, e] of entries.entries()) {
    const label = e.name ? `**${e.name}**` : `entry #${i}`;

    for (const field of ["name", "region", "fit", "place", "dates", "status", "note", "url"]) {
      if (!e[field]) problems.push(`${label}: missing \`${field}\`.`);
    }
    if (!["open", "est", "missed"].includes(e.status)) {
      problems.push(`${label}: \`status\` is "${e.status}", expected open / est / missed.`);
      continue;
    }
    if (e.status === "est" && !e.expected) {
      problems.push(`${label}: status "est" needs an \`expected\` date.`);
      continue;
    }
    if (e.status !== "est" && !e.deadline) {
      problems.push(`${label}: status "${e.status}" needs a \`deadline\`.`);
      continue;
    }

    if (e.status === "open") {
      const d = parseDate(e.deadline);
      const n = daysFrom(d);
      if (n < 0) {
        stale.push(`${label} — deadline was ${fmt(d)} (${-n} days ago). Move it to \`"status": "missed"\`.`);
      } else if (n <= SOON_DAYS) {
        dueSoon.push(`${label} — ${n === 0 ? "closes today" : `${n} days left`}, ${fmt(d)}.`);
      }
    }

    if (e.status === "est") {
      const d = parseDate(e.expected);
      const n = daysFrom(d);
      if (n < 0) {
        overdueEstimates.push(
          `${label} — the estimated window (${fmt(d)}) has passed, so the real call should be out. Check ${e.url}`
        );
      } else if (n <= SOON_DAYS) {
        dueSoon.push(`${label} — call expected around ${fmt(d)} (${n} days). Watch ${e.url}`);
      }
    }
  }

  return { problems, stale, dueSoon, overdueEstimates };
}

// ------------------------------------------------------------- page watching

function normalise(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function deadlineSnippets(text, max = 3) {
  const re = /(deadline|submission[s]? (?:close|deadline|due)|submit (?:your )?(?:paper|papers) by|closes on)/gi;
  const out = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(text)) !== null && out.length < max) {
    const start = Math.max(0, m.index - 90);
    const snippet = text.slice(start, m.index + 150).trim();
    const key = snippet.slice(0, 60).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(snippet);
  }
  return out;
}

async function checkPages(entries, prevState) {
  const nextState = {};
  const changed = [];
  const broken = [];

  const seen = new Set();
  const targets = entries.filter((e) => {
    if (!e.url || seen.has(e.url)) return false;
    seen.add(e.url);
    return true;
  });

  // Fetch a few pages at a time. Reading the body is inside the try as well,
  // because a slow server can time out after the headers arrive.
  const results = new Array(targets.length);
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const i = next++;
      const { url } = targets[i];
      try {
        const res = await fetch(url, {
          redirect: "follow",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            "user-agent": "Mozilla/5.0 (compatible; conference-calendar-bot/1.0; +github-actions)",
            accept: "text/html,application/xhtml+xml",
          },
        });
        results[i] = res.ok
          ? { text: normalise(await res.text()) }
          : { error: `HTTP ${res.status}` };
      } catch (err) {
        results[i] = { error: `fetch failed (${err.name || "error"}: ${err.message})` };
      }
      await sleep(POLITE_DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  targets.forEach((e, i) => {
    const { text, error } = results[i];
    if (error) {
      broken.push(`**${e.name}** — ${error}. ${e.url}`);
      nextState[e.url] = prevState[e.url] || null;
      return;
    }
    const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
    nextState[e.url] = hash;
    const before = prevState[e.url];
    if (before && before !== hash) {
      changed.push({ name: e.name, url: e.url, snippets: deadlineSnippets(text) });
    }
  });

  const firstRun = Object.keys(prevState).length === 0;
  return { nextState, changed, broken, firstRun, checked: targets.length };
}

// ------------------------------------------------------------------- report

function buildReport(data, dataChecks, pageChecks) {
  const { problems, stale, dueSoon, overdueEstimates } = dataChecks;
  const { changed, broken, firstRun, checked } = pageChecks;

  const L = [];
  L.push(`_Run on ${fmt(today)}. ${data.entries.length} entries, ${checked} source pages checked._`);
  L.push("");

  const actionable =
    problems.length + stale.length + overdueEstimates.length + changed.length;

  if (actionable === 0) {
    L.push("Nothing needs editing. The data is consistent and no source page has changed since the last run.");
    L.push("");
  }

  if (problems.length) {
    L.push("## Data problems");
    L.push("These break the page, so fix them first.");
    L.push("");
    problems.forEach((p) => L.push(`- ${p}`));
    L.push("");
  }

  if (stale.length) {
    L.push("## Marked open, but the deadline has passed");
    stale.forEach((s) => L.push(`- ${s}`));
    L.push("");
  }

  if (overdueEstimates.length) {
    L.push("## Estimated window has passed — the real call should exist");
    L.push("Find the published deadline, then switch the entry from `est` to `open` with a real `deadline`.");
    L.push("");
    overdueEstimates.forEach((s) => L.push(`- ${s}`));
    L.push("");
  }

  if (changed.length) {
    L.push("## Source pages that changed since the last run");
    L.push("A change often means a new call or an extended deadline, but it can also be unrelated edits. The text around the word \"deadline\" is quoted so you can judge without opening every link.");
    L.push("");
    for (const c of changed) {
      L.push(`### ${c.name}`);
      L.push(c.url);
      if (c.snippets.length) {
        c.snippets.forEach((s) => L.push(`> ${s}`));
      } else {
        L.push("> No sentence mentioning a deadline was found on the page.");
      }
      L.push("");
    }
  }

  if (dueSoon.length) {
    L.push("## Coming up in the next " + SOON_DAYS + " days");
    dueSoon.forEach((s) => L.push(`- ${s}`));
    L.push("");
  }

  if (broken.length) {
    L.push("## Links that did not load");
    L.push("Some organisers block automated requests, so a failure here is not proof the page is gone.");
    L.push("");
    broken.forEach((s) => L.push(`- ${s}`));
    L.push("");
  }

  if (firstRun) {
    L.push("---");
    L.push("_First run: page fingerprints were recorded, so nothing could be reported as changed. The next run will compare against them._");
  }

  return L.join("\n");
}

// --------------------------------------------------------------------- main

const data = JSON.parse(await readFile(DATA_FILE, "utf8"));

let prevState = {};
try {
  prevState = JSON.parse(await readFile(STATE_FILE, "utf8"));
} catch {
  prevState = {};
}

const dataChecks = checkData(data);
const pageChecks = process.env.SKIP_FETCH
  ? { nextState: prevState, changed: [], broken: [], firstRun: false, checked: 0 }
  : await checkPages(data.entries || [], prevState);

if (!process.env.SKIP_FETCH) {
  const merged = { ...prevState };
  for (const [k, v] of Object.entries(pageChecks.nextState)) if (v) merged[k] = v;
  await writeFile(STATE_FILE, JSON.stringify(merged, null, 2) + "\n");
}

const report = buildReport(data, dataChecks, pageChecks);
if (REPORT_FILE) await writeFile(REPORT_FILE, report + "\n");
process.stdout.write(report + "\n");

// Tell the workflow whether anything needs a human.
const actionable =
  dataChecks.problems.length +
  dataChecks.stale.length +
  dataChecks.overdueEstimates.length +
  pageChecks.changed.length;

if (process.env.GITHUB_OUTPUT) {
  const { appendFile } = await import("node:fs/promises");
  await appendFile(
    process.env.GITHUB_OUTPUT,
    `actionable=${actionable > 0 ? "true" : "false"}\ncount=${actionable}\n`
  );
}

if (dataChecks.problems.length) process.exitCode = 1;
