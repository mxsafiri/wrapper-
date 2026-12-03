#!/usr/bin/env node
// llm wrapped — reads your local Claude Code logs and builds your year-in-review.
// Zero dependencies. Zero network calls. Your prompts never leave your machine.
//
// usage: node wrapped.mjs [--year 2026] [--all] [--handle @you] [--out ./claude-wrapped] [--no-open] [--demo]
//                         [--no-gifs]
// the script itself makes no network calls. the slideshow page fetches meme gifs from GIPHY
// (it just downloads gif files, never sends your stats). --no-gifs turns that off.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.join(HERE, "..", "assets", "template.html");

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d;
};
const ALL = flag("all");
const YEAR = Number(opt("year", new Date().getFullYear()));
const OUT = path.resolve(opt("out", "./claude-wrapped"));
const HANDLE = opt("handle", "");
const SITE = opt("site", "mxsafiri.github.io/claude-wrapped");
const GIFS_FILE = path.join(HERE, "..", "assets", "gifs.json");

// ---------- helpers ----------
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inc = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const countRe = (s, re) => (s.match(re) || []).length;
const lines = (s) => (typeof s === "string" && s.length ? s.split("\n").length : 0);
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function prettyModel(m) {
  const fam = (m.match(/opus|sonnet|haiku|fable|mythos/) || [])[0];
  if (!fam) return m;
  const nums = m.replace(/\d{8}/, "").match(/\d+/g) || [];
  return fam[0].toUpperCase() + fam.slice(1) + (nums.length ? " " + nums.slice(0, 2).join(".") : "");
}

const LANG = {
  ts: "TypeScript", tsx: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript",
  py: "Python", go: "Go", rs: "Rust", java: "Java", kt: "Kotlin", swift: "Swift", rb: "Ruby",
  php: "PHP", cs: "C#", cpp: "C++", c: "C", dart: "Dart", sql: "SQL", sol: "Solidity",
  html: "HTML", css: "CSS", scss: "CSS", vue: "Vue", svelte: "Svelte", sh: "Shell", md: "Markdown",
  ex: "Elixir", exs: "Elixir", scala: "Scala", lua: "Lua", zig: "Zig",
};

const STOP = new Set(("this that with have from what when where which there their they them then than " +
  "your just also make like want need should would could into about some only more will been were does " +
  "dont don't it's its can't cant i'm here file files code using used each other very still sure okay " +
  "please thanks thank work working works same these those being because after before over again now " +
  "lets let's know think tell give take look help write change add fix something").split(" "));

// ---------- find logs ----------
function projectRoots() {
  const env = process.env.CLAUDE_CONFIG_DIR;
  const bases = env ? env.split(",").map((s) => s.trim()) : [
    path.join(os.homedir(), ".config", "claude"),
    path.join(os.homedir(), ".claude"),
  ];
  return bases.map((b) => path.join(b, "projects")).filter((p) => fs.existsSync(p));
}

function walk(dir, out = []) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

// ---------- crunch ----------
async function crunch() {
  const roots = projectRoots();
  if (!roots.length) {
    console.error("no claude code logs found (looked in ~/.claude/projects and ~/.config/claude/projects).");
    console.error("use claude code for a bit, or set CLAUDE_CONFIG_DIR. or run with --demo to see the vibe.");
    process.exit(1);
  }
  const files = [...new Set(roots.flatMap((r) => walk(r)))];

  const S = {
    tok: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
    responses: 0, prompts: 0, promptChars: 0, longestPrompt: 0,
    models: new Map(), tools: new Map(), bash: new Map(), langs: new Map(), words: new Map(),
    projects: new Map(), days: new Map(), hours: Array(24).fill(0),
    sessions: new Map(), filesTouched: new Set(),
    commits: 0, pushes: 0, linesWritten: 0, subagents: 0, webLookups: 0,
    v: { please: 0, thanks: 0, bro: 0, rage: 0, caps: 0, fix: 0, stillBroken: 0, praise: 0, interrupts: 0 },
    night: 0, latest: null, latestScore: -1,
  };
  const seenMsg = new Set(), seenTool = new Set();
  const inRange = (d) => ALL || d.getFullYear() === YEAR;

  const touch = (sid, ts) => {
    if (!sid) return;
    if (!S.sessions.has(sid)) S.sessions.set(sid, []);
    S.sessions.get(sid).push(ts.getTime());
  };

  const onTool = (name, input = {}) => {
    inc(S.tools, name);
    const fp = input.file_path || input.notebook_path;
    if (fp) {
      S.filesTouched.add(fp);
      const ext = path.extname(fp).slice(1).toLowerCase();
      if (LANG[ext]) inc(S.langs, LANG[ext]);
    }
    if (name === "Bash" && typeof input.command === "string") {
      const cmd = input.command;
      S.commits += countRe(cmd, /\bgit\s+commit\b/g);
      S.pushes += countRe(cmd, /\bgit\s+push\b/g);
      for (const seg of cmd.split(/&&|\|\||;|\|/)) {
        const w = seg.trim().split(/\s+/).find((t) => t && !t.includes("=") && t !== "sudo");
        if (w && w !== "cd" && /^[\w.\-/]+$/.test(w)) inc(S.bash, path.basename(w));
      }
    } else if (name === "Edit") S.linesWritten += lines(input.new_string);
    else if (name === "Write") S.linesWritten += lines(input.content);
    else if (name === "MultiEdit" && Array.isArray(input.edits))
      for (const e of input.edits) S.linesWritten += lines(e.new_string);
    else if (name === "Task" || name === "Agent") S.subagents++;
    else if (name === "WebSearch" || name === "WebFetch") S.webLookups++;
  };

  const onPrompt = (text, ts, project) => {
    S.prompts++;
    S.promptChars += text.length;
    S.longestPrompt = Math.max(S.longestPrompt, text.length);
    if (project) inc(S.projects, project);
    inc(S.days, dayKey(ts));
    const h = ts.getHours();
    S.hours[h]++;
    if (h < 5) S.night++;
    const score = (h < 5 ? h + 24 : h) * 60 + ts.getMinutes();
    if (score > S.latestScore) { S.latestScore = score; S.latest = ts; }

    const lo = text.toLowerCase();
    S.v.please += countRe(lo, /\b(please|pls|plz)\b/g);
    S.v.thanks += countRe(lo, /\b(thanks|thank you|thx|ty)\b/g);
    S.v.bro += countRe(lo, /\b(bro|bruh|dude|fam)\b/g);
    S.v.rage += countRe(lo, /\b(wtf|wth|ffs|omfg|damn|shit\w*|fuck\w*|stupid)\b/g);
    S.v.fix += countRe(lo, /\bfix\b/g);
    S.v.stillBroken += countRe(lo, /(still (not|broken|failing|doesn'?t|the same)|doesn'?t work|not working|didn'?t work)/g);
    S.v.praise += countRe(lo, /\b(perfect|amazing|love it|lgtm|goat|beautiful|you'?re the best|nice one)\b/g);
    const letters = text.replace(/[^a-zA-Z]/g, "");
    if (letters.length >= 12 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) S.v.caps++;
    if (text.length < 1500) for (const w of lo.match(/[a-z']{4,}/g) || []) if (!STOP.has(w)) inc(S.words, w);
  };

  for (const file of files) {
    const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line || line[0] !== "{") continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      const ts = e.timestamp ? new Date(e.timestamp) : null;
      if (!ts || isNaN(ts) || !inRange(ts)) continue;
      const project = e.cwd ? path.basename(e.cwd) : null;
      const msg = e.message;

      if (e.type === "assistant" && msg) {
        const key = msg.id ? `${msg.id}:${e.requestId || ""}` : null;
        if (!key || !seenMsg.has(key)) {
          if (key) seenMsg.add(key);
          const u = msg.usage || {};
          S.tok.input += u.input_tokens || 0;
          S.tok.output += u.output_tokens || 0;
          S.tok.cacheWrite += u.cache_creation_input_tokens || 0;
          S.tok.cacheRead += u.cache_read_input_tokens || 0;
          S.responses++;
          if (msg.model && msg.model !== "<synthetic>") inc(S.models, msg.model);
        }
        if (Array.isArray(msg.content))
          for (const b of msg.content)
            if (b && b.type === "tool_use" && !seenTool.has(b.id)) { seenTool.add(b.id); onTool(b.name, b.input); }
        touch(e.sessionId, ts);
      } else if (e.type === "user" && msg && !e.isMeta) {
        const c = msg.content;
        let text = null;
        if (typeof c === "string") text = c;
        else if (Array.isArray(c) && !c.some((b) => b && b.type === "tool_result"))
          text = c.filter((b) => b && b.type === "text").map((b) => b.text).join("\n") || null;
        touch(e.sessionId, ts);
        if (!text) continue;
        if (text.startsWith("[Request interrupted")) { S.v.interrupts++; continue; }
        if (/^\s*<(command-|local-command|bash-|user-memory)/.test(text) || text.startsWith("Caveat:")) continue;
        if (!e.isSidechain) onPrompt(text, ts, project);
      }
    }
  }
  return S;
}

// ---------- shape the story ----------
function shape(S) {
  // active time: sum gaps under 20 min inside each session
  let ms = 0;
  for (const arr of S.sessions.values()) {
    arr.sort((a, b) => a - b);
    for (let i = 1; i < arr.length; i++) { const g = arr[i] - arr[i - 1]; if (g < 20 * 60e3) ms += g; }
  }
  const dayList = [...S.days.keys()].sort();
  let best = 0, run = 0, prev = null, bestEnd = null;
  for (const k of dayList) {
    const d = new Date(k + "T12:00:00");
    run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1;
    if (run > best) { best = run; bestEnd = k; }
    prev = d;
  }
  const busiest = top(S.days, 1)[0];
  const peakHour = S.hours.indexOf(Math.max(...S.hours));
  const total = S.tok.input + S.tok.output + S.tok.cacheWrite + S.tok.cacheRead;
  const prompts = S.prompts || 1;
  const v = S.v;

  const D = {
    year: ALL ? "all time" : String(YEAR),
    handle: HANDLE,
    site: SITE,
    tokens: { ...S.tok, total },
    prompts: S.prompts,
    responses: S.responses,
    sessions: S.sessions.size,
    hours: Math.round(ms / 36e5),
    projects: { count: S.projects.size, top: top(S.projects, 3).map(([name, n]) => ({ name, n })) },
    activeDays: dayList.length,
    streak: best, streakEnd: bestEnd,
    busiest: busiest ? { date: busiest[0], n: busiest[1] } : null,
    hourly: S.hours, peakHour,
    nightShare: S.night / prompts,
    latest: S.latest ? {
      day: WEEKDAYS[S.latest.getDay()],
      time: `${((S.latest.getHours() + 11) % 12) + 1}:${pad(S.latest.getMinutes())}${S.latest.getHours() < 12 ? "am" : "pm"}`,
    } : null,
    models: top(S.models, 3).map(([m, n]) => ({ name: prettyModel(m), n })),
    tools: top(S.tools, 5).map(([name, n]) => ({ name, n })),
    bashTop: top(S.bash, 1)[0]?.[0] || null,
    commits: S.commits, pushes: S.pushes, linesWritten: S.linesWritten,
    filesTouched: S.filesTouched.size, subagents: S.subagents, webLookups: S.webLookups,
    language: top(S.langs, 1)[0]?.[0] || null,
    vibes: v,
    avgPrompt: Math.round(S.promptChars / prompts),
    longestPrompt: S.longestPrompt,
    topWords: top(S.words, 5).map(([w]) => w),
  };
  D.archetype = archetype(D);
  return D;
}

function archetype(D) {
  const p = Math.max(D.prompts, 1), v = D.vibes;
  const cands = [
    ["night", D.nightShare / 0.15, "the 3am menace", "🌙", "your best ideas arrive after midnight. so do your worst bugs."],
    ["shipper", D.commits / Math.max(D.activeDays, 1) / 2, "certified shipper", "🚀", "you don't ask if it's ready. you ask if it's deployed."],
    ["yapper", D.avgPrompt / 450, "the essayist", "📜", "your prompts have chapters. claude has never been more informed."],
    ["oneword", 45 / Math.max(D.avgPrompt, 1), "the one-word prompter", "🗿", "'fix'. 'again'. 'no'. a master of minimalism."],
    ["polite", ((v.please + v.thanks) / p) / 0.25, "please & thank you royalty", "🫡", "when the robots take over, you're on the safe list."],
    ["rage", ((v.rage + v.caps + v.stillBroken) / p) / 0.08, "the rage prompter", "🔥", "you and claude have been through things. mostly yelling."],
    ["interrupt", (v.interrupts / p) / 0.06, "the esc key menace", "⛔", "you let claude cook. for about four seconds."],
    ["whale", D.tokens.total / 2e8, "token whale", "🐋", "somewhere a data center knows you by name."],
    ["quests", D.projects.count / 15, "side quest collector", "🗺️", "new repo, who dis. finishing is a social construct."],
  ];
  const [id, score, title, emoji, line] = cands.sort((a, b) => b[1] - a[1])[0];
  return score >= 1
    ? { id, title, emoji, line }
    : { id: "main", title: "main character energy", emoji: "✨", line: "balanced, consistent, dangerous. claude's favorite (don't tell the others)." };
}

// ---------- demo data ----------
function demo() {
  const hourly = [14, 22, 31, 18, 6, 1, 0, 2, 9, 40, 66, 71, 52, 60, 74, 81, 77, 63, 48, 55, 70, 86, 64, 38];
  const D = {
    year: String(YEAR), handle: HANDLE || "@victor", site: SITE,
    tokens: { input: 2.1e6, output: 3.8e6, cacheWrite: 9.4e6, cacheRead: 131.2e6, total: 146.5e6 },
    prompts: 3412, responses: 18840, sessions: 412, hours: 611,
    projects: { count: 14, top: [{ name: "nedapay-core", n: 1420 }, { name: "disbursement-engine", n: 688 }, { name: "llm-wrapped", n: 301 }] },
    activeDays: 241, streak: 37, streakEnd: `${YEAR}-09-19`, busiest: { date: `${YEAR}-07-14`, n: 96 },
    hourly, peakHour: 21, nightShare: 0.09, latest: { day: "tuesday", time: "4:12am" },
    models: [{ name: "Opus 5.5", n: 9100 }, { name: "Sonnet 5.5", n: 7200 }],
    tools: [{ name: "Edit", n: 6120 }, { name: "Bash", n: 4890 }, { name: "Read", n: 4410 }, { name: "Write", n: 912 }, { name: "Grep", n: 640 }],
    bashTop: "git", commits: 486, pushes: 211, linesWritten: 84210, filesTouched: 1312, subagents: 58, webLookups: 140,
    language: "TypeScript",
    vibes: { please: 402, thanks: 318, bro: 141, rage: 77, caps: 23, fix: 960, stillBroken: 88, praise: 64, interrupts: 133 },
    avgPrompt: 142, longestPrompt: 12481, topWords: ["payout", "wallet", "webhook", "mpesa", "retry"],
  };
  D.archetype = archetype(D);
  return D;
}

// ---------- output ----------
function compact(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return n.toLocaleString("en-US");
}

const D = flag("demo") ? demo() : shape(await crunch());

if (!D.prompts && !flag("demo")) {
  console.error(`no prompts found for ${D.year}. try --all, or a different --year.`);
  process.exit(2);
}

let slots = {};
try { slots = JSON.parse(fs.readFileSync(GIFS_FILE, "utf8")); delete slots._readme; } catch {}
D.gifs = { off: flag("no-gifs"), slots };

fs.mkdirSync(OUT, { recursive: true });
const { gifs, ...publicStats } = D;
fs.writeFileSync(path.join(OUT, "stats.json"), JSON.stringify(publicStats, null, 2));
const html = fs.readFileSync(TEMPLATE, "utf8")
  .replace('"__WRAPPED_DATA__"', JSON.stringify(D).replace(/</g, "\\u003c"));
const page = path.join(OUT, "index.html");
fs.writeFileSync(page, html);

console.log(`
WRAPPED ${D.year}
tokens burned      ${compact(D.tokens.total)}
prompts            ${D.prompts.toLocaleString("en-US")}  (${D.sessions} sessions, avg ${D.avgPrompt} chars)
hours locked in    ${D.hours}
projects           ${D.projects.count}  top: ${D.projects.top.map((p) => p.name).join(", ") || "-"}
lines written      ${compact(D.linesWritten)}  commits ${D.commits}  pushes ${D.pushes}  files ${D.filesTouched}
streak             ${D.streak} days  (active ${D.activeDays} days)
peak hour          ${D.peakHour}:00  night share ${(D.nightShare * 100).toFixed(0)}%  latest ${D.latest ? D.latest.time + " on a " + D.latest.day : "-"}
models             ${D.models.map((m) => m.name).join(", ") || "-"}
language           ${D.language || "-"}   top bash: ${D.bashTop || "-"}
vibes              please/thanks ${D.vibes.please + D.vibes.thanks}  rage ${D.vibes.rage}  caps ${D.vibes.caps}  esc ${D.vibes.interrupts}  "still broken" ${D.vibes.stillBroken}
archetype          ${D.archetype.emoji} ${D.archetype.title} — ${D.archetype.line}

slides: ${page}
`);

if (!flag("no-open")) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [page]]
    : process.platform === "win32" ? ["cmd", ["/c", "start", "", page]] : ["xdg-open", [page]];
  try { spawn(cmd, args, { stdio: "ignore", detached: true }).unref(); } catch {}
}
