#!/usr/bin/env node
/** Weekly audit of the live site. Read only: it fetches swabian.co and writes
 *  files under audit/. Usage: node audit/audit.mjs YYYY-MM-DD
 *  The rubric is in audit/RUBRIC.md. */
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";

const SITE = "https://swabian.co";
const date = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) { console.error("usage: node audit/audit.mjs YYYY-MM-DD"); process.exit(1); }
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const obs = read(`./observations/${date}.json`);
const queries = read("./queries.json");
const questions = read("./questions.json").questions;

const get = async (url) => {
  try { const r = await fetch(url, { redirect: "manual" }); return { status: r.status, body: await r.text() }; }
  catch (e) { return { status: 0, body: "", error: String(e) }; }
};
const round = (n) => Math.round(n * 100) / 100;
const strip = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");

// ---------- technical ----------
const robots = await get(`${SITE}/robots.txt`);
const smIndex = await get(`${SITE}/sitemap-index.xml`);
const locs = (xml) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
let urls = [];
for (const sm of locs(smIndex.body)) urls.push(...locs((await get(sm)).body));
const llms = await get(`${SITE}/llms.txt`);

const pages = [];
for (const url of urls) {
  const r = await get(url);
  const html = r.body;
  const title = (html.match(/<title>(.*?)<\/title>/s) || [])[1] || "";
  const desc = (html.match(/<meta name="description" content="(.*?)"/s) || [])[1] || "";
  const canonical = (html.match(/<link rel="canonical" href="(.*?)"/) || [])[1] || "";
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let ldOk = ld.length > 0; let ldData = [];
  for (const block of ld) { try { ldData.push(JSON.parse(block)); } catch { ldOk = false; } }
  pages.push({
    url, status: r.status, h1: (html.match(/<h1[\s>]/g) || []).length,
    titleLen: title.length, descLen: desc.length, title, desc,
    canonicalOk: canonical === url, jsonLdOk: ldOk, inLlms: llms.body.includes(url),
    headings: [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map((m) => strip(m[1]).trim()),
    text: strip(html), ldData,
  });
}
const share = (fn) => (pages.length ? pages.filter(fn).length / pages.length : 0);
const tech = [
  ["Every sitemap URL returns 200", 5, share((p) => p.status === 200)],
  ["Exactly one h1", 2, share((p) => p.h1 === 1)],
  ["Title 10 to 65 characters", 2, share((p) => p.titleLen >= 10 && p.titleLen <= 65)],
  ["Description 70 to 160 characters", 2, share((p) => p.descLen >= 70 && p.descLen <= 160)],
  ["Canonical points at the page", 2, share((p) => p.canonicalOk)],
  ["JSON-LD parses", 2, share((p) => p.jsonLdOk)],
  ["robots.txt reachable and names the sitemap", 1, robots.status === 200 && /Sitemap:\s*https:\/\/swabian\.co\//.test(robots.body) ? 1 : 0],
  ["Sitemap index reachable", 1, smIndex.status === 200 && urls.length > 0 ? 1 : 0],
  ["llms.txt reachable and lists every page", 3, llms.status === 200 ? share((p) => p.inLlms) : 0],
].map(([check, max, frac]) => ({ check, max, score: round(max * frac) }));
const techIssues = pages.flatMap((p) => {
  const out = [];
  if (p.status !== 200) out.push(`${p.url} returned ${p.status}`);
  if (p.h1 !== 1) out.push(`${p.url} has ${p.h1} h1 elements`);
  if (p.titleLen < 10 || p.titleLen > 65) out.push(`${p.url} title is ${p.titleLen} characters`);
  if (p.descLen < 70 || p.descLen > 160) out.push(`${p.url} description is ${p.descLen} characters`);
  if (!p.canonicalOk) out.push(`${p.url} canonical is missing or points elsewhere`);
  if (!p.jsonLdOk) out.push(`${p.url} JSON-LD is missing or does not parse`);
  if (!p.inLlms) out.push(`${p.url} is not listed in llms.txt`);
  return out;
});

// ---------- content ----------
const articles = pages.filter((p) => /\/insights\/[^/]+\/$/.test(p.url) && p.status === 200);
const findDate = (node) => {
  if (!node || typeof node !== "object") return null;
  if (typeof node.datePublished === "string") return node.datePublished.slice(0, 10);
  for (const v of Object.values(node)) { const d = findDate(v); if (d) return d; }
  return null;
};
const articleList = articles.map((a) => ({ url: a.url, title: a.title, published: findDate(a.ldData) }));
const lastPublished = articleList.map((a) => a.published).filter(Boolean).sort().pop() || null;
const daysSince = lastPublished ? Math.round((Date.parse(date) - Date.parse(lastPublished)) / 864e5) : null;
const freshness = daysSince === null ? 0 : daysSince <= 14 ? 8 : daysSince <= 30 ? 6 : daysSince <= 60 ? 3 : daysSince <= 90 ? 1 : 0;
const coverage = questions.map((q) => {
  const re = new RegExp(q.pattern, "i");
  const art = articles.find((a) => re.test([a.title, a.desc, ...a.headings].join(" \n ")));
  const page = pages.find((p) => !articles.includes(p) && !/\/insights\/$/.test(p.url) && re.test(p.text));
  return { id: q.id, question: q.question, score: art ? 1 : page ? 0.5 : 0, article: art?.url || null, page: art ? null : page?.url || null };
});
const content = [
  { check: "Published Insights articles", max: 10, score: Math.min(10, articles.length) },
  { check: "Days since the last article", max: 8, score: freshness },
  { check: "Owner question coverage", max: 12, score: round(coverage.reduce((s, c) => s + c.score, 0)) },
];

// ---------- visibility and mentions, from the week's observations ----------
const per = 30 / queries.visibility.length;
const visibility = queries.visibility.map((query) => {
  const o = obs.visibility.find((v) => v.query === query);
  const pos = o?.position ?? null;
  const frac = pos === null ? 0 : pos <= 3 ? 1 : pos <= 10 ? 2 / 3 : 1 / 3;
  return { query, position: pos, score: round(per * frac), top: o?.top || [], observed: Boolean(o) };
});
const domains = [...new Set(obs.mentions.map((m) => m.domain))];
const mentionsScore = Math.min(10, domains.length) * 2;

const sum = (rows) => round(rows.reduce((s, r) => s + r.score, 0));
const areas = {
  technical: { max: 20, score: sum(tech) },
  content: { max: 30, score: sum(content) },
  visibility: { max: 30, score: sum(visibility) },
  mentions: { max: 20, score: mentionsScore },
};
const total = round(Object.values(areas).reduce((s, a) => s + a.score, 0));
const weakest = Object.entries(areas).sort((a, b) => a[1].score / a[1].max - b[1].score / b[1].max)[0][0];

const result = {
  date, site: SITE, total, areas, weakest,
  technical: { pagesChecked: pages.length, checks: tech, issues: techIssues },
  content: { checks: content, articles: articleList, lastPublished, daysSince, coverage },
  visibility: { tool: obs.searchTool, queries: visibility },
  mentions: { count: domains.length, sites: obs.mentions },
  notes: obs.notes || [],
};
writeFileSync(new URL(`./history/${date}.json`, import.meta.url), JSON.stringify(result, null, 2) + "\n");

// ---------- scorecard ----------
const histDir = new URL("./history/", import.meta.url);
const history = readdirSync(histDir).filter((f) => f.endsWith(".json")).sort()
  .map((f) => JSON.parse(readFileSync(new URL(f, histDir), "utf8")));
const idx = history.findIndex((h) => h.date === date);
const prev = idx > 0 ? history[idx - 1] : null;
const delta = (now, before) => (before === undefined || before === null ? "first run" : now === before ? "no change" : `${now > before ? "+" : ""}${round(now - before)}`);
const names = { technical: "Technical health", content: "Content", visibility: "Answer engine visibility", mentions: "Third party mentions" };
const L = [];
L.push(`# swabian.co scorecard`, ``, `Week of ${date}. Generated by \`node audit/audit.mjs ${date}\`. Do not edit by hand.`, ``);
L.push(`## Score: ${total} out of 100 (${prev ? `${delta(total, prev.total)} from ${prev.date}` : "first run, nothing to compare with yet"})`, ``);
L.push(`| Area | Score | Out of | Change |`, `|---|---|---|---|`);
for (const [k, a] of Object.entries(areas)) L.push(`| ${names[k]} | ${a.score} | ${a.max} | ${delta(a.score, prev?.areas?.[k]?.score)} |`);
L.push(``, `Weakest area: ${names[weakest]}.`, ``);
L.push(`## Technical health`, ``, `${pages.length} pages in the sitemap.`, ``, `| Check | Score | Out of |`, `|---|---|---|`);
for (const t of tech) L.push(`| ${t.check} | ${t.score} | ${t.max} |`);
L.push(``, techIssues.length ? techIssues.map((i) => `- ${i}`).join("\n") : `No issues found.`, ``);
L.push(`## Content`, ``, `| Check | Score | Out of |`, `|---|---|---|`);
for (const c of content) L.push(`| ${c.check} | ${c.score} | ${c.max} |`);
L.push(``, `Published articles: ${articles.length}. Last one: ${lastPublished || "unknown"}${daysSince === null ? "" : `, ${daysSince} days ago`}.`, ``);
L.push(`| Owner question | Covered |`, `|---|---|`);
for (const c of coverage) L.push(`| ${c.question} | ${c.score === 1 ? "Article" : c.score ? "Page only, no article" : "No"} |`);
L.push(``, `## Answer engine visibility`, ``, `| Search | swabian.co position | Who leads |`, `|---|---|---|`);
for (const v of visibility) L.push(`| ${v.query} | ${v.observed ? v.position ?? "not found" : "not run"} | ${v.top.join(", ")} |`);
L.push(``, `## Third party mentions`, ``, `${domains.length} outside ${domains.length === 1 ? "site" : "sites"} found.`, ``);
for (const m of obs.mentions) L.push(`- ${m.domain}: ${m.evidence}${m.ownProfile ? " (a profile Jeff controls)" : ""}`);
if (obs.notes?.length) { L.push(``, `## Notes`, ``); for (const n of obs.notes) L.push(`- ${n}`); }
L.push(``, `## History`, ``, `| Week | Total | Technical | Content | Visibility | Mentions |`, `|---|---|---|---|---|---|`);
for (const h of history) L.push(`| ${h.date} | ${h.total} | ${h.areas.technical.score} | ${h.areas.content.score} | ${h.areas.visibility.score} | ${h.areas.mentions.score} |`);
writeFileSync(new URL("./SCORECARD.md", import.meta.url), L.join("\n") + "\n");
console.log(`total ${total}`, JSON.stringify(areas), `weakest ${weakest}`);
if (techIssues.length) console.log(techIssues.join("\n"));
