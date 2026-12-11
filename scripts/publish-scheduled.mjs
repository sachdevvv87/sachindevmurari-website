// Publishes posts from the scheduler queue whose time has come.
// Usage: node scripts/publish-scheduled.mjs <queue folder> <file to list published slugs>
//
// The queue lives on the `scheduled` branch, in queue/<slug>/:
//   publish.json  {"publishAt": "2026-12-14T10:00:00+05:30", "title": "Post title"}
//   site/         files to copy into the site, at the same paths as in this repo
// A time with no offset is read as India time (+05:30). Nothing in the queue is
// served by the site until this script copies it in.
import { readdir, readFile, writeFile, cp, stat } from "node:fs/promises";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const [queueDir, listFile] = process.argv.slice(2);
if (!queueDir || !listFile) {
  console.error("usage: node scripts/publish-scheduled.mjs <queue folder> <published list file>");
  process.exit(2);
}
const BLOCKED = [".git", ".github", "CNAME", "scripts"];

function publishTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return NaN;
  return Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + "+05:30");
}

async function listFiles(dir, acc = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await listFiles(p, acc);
    else if (e.isFile()) acc.push(p);
  }
  return acc;
}

async function exists(p) {
  return stat(p).then(() => true, () => false);
}

async function run(afterCopy) {
  const published = [];
  const now = Date.now();
  const items = (await readdir(queueDir, { withFileTypes: true }).catch(() => []))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  for (const slug of items) {
    const dir = join(queueDir, slug);
    let meta;
    try {
      meta = JSON.parse(await readFile(join(dir, "publish.json"), "utf8"));
    } catch (err) {
      console.log(`skip ${slug}: publish.json missing or not valid JSON`);
      continue;
    }
    const at = publishTime(meta.publishAt);
    if (Number.isNaN(at)) {
      console.log(`skip ${slug}: publishAt "${meta.publishAt}" is not a date and time`);
      continue;
    }
    if (at > now) {
      console.log(`wait ${slug}: due ${new Date(at).toISOString()}`);
      continue;
    }
    const siteDir = join(dir, "site");
    const files = (await exists(siteDir)) ? await listFiles(siteDir) : [];
    const targets = files.map((f) => relative(siteDir, f));
    const bad = targets.find((t) => t.startsWith("..") || BLOCKED.includes(t.split(sep)[0]));
    if (bad) {
      console.log(`skip ${slug}: ${bad} is outside what the queue may change`);
      continue;
    }
    if (!meta.replace) {
      const clash = [];
      for (const t of targets) if (await exists(join(ROOT, t))) clash.push(t);
      if (clash.length) {
        console.log(`skip ${slug}: already on the site (${clash.join(", ")}); set "replace": true to overwrite`);
        continue;
      }
    }
    if (files.length) await cp(siteDir, ROOT, { recursive: true });
    if (afterCopy) await afterCopy(slug, dir, meta, at);
    published.push(slug);
    console.log(`publish ${slug}: ${meta.title || ""}`);
  }
  await writeFile(listFile, published.join("\n") + (published.length ? "\n" : ""), "utf8");
}

// This site is plain HTML, so a published post also needs its card on the blog
// page and the home page, a sitemap entry and a new "Updated" date.
const SITE = "https://sachindevmurari.com";
const MARKER = "<!-- scheduler:cards (new posts go in below this line) -->";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

function indiaDate(at) {
  const d = new Date(at + 5.5 * 3600 * 1000);
  return { iso: d.toISOString().slice(0, 10), label: MONTHS[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear() };
}

async function addCard(page, cardFile) {
  const card = (await readFile(cardFile, "utf8").catch(() => "")).trim();
  if (!card) return;
  const file = join(ROOT, page);
  const html = await readFile(file, "utf8");
  if (!html.includes(MARKER)) throw new Error(page + " has no scheduler marker");
  await writeFile(file, html.replace(MARKER, MARKER + "\n\n        " + card + "\n"), "utf8");
}

await run(async (slug, dir, meta, at) => {
  const day = indiaDate(at);
  await addCard("blog.html", join(dir, "card.html"));
  await addCard("index.html", join(dir, "home-card.html"));
  const blog = join(ROOT, "blog.html");
  await writeFile(blog, (await readFile(blog, "utf8")).replace(/<span>Updated [A-Z][a-z]+ \d{1,2}, \d{4}<\/span>/, "<span>Updated " + day.label + "</span>"), "utf8");
  if (meta.path) {
    const map = join(ROOT, "sitemap.xml");
    const xml = await readFile(map, "utf8");
    const loc = SITE + "/" + meta.path.replace(/^\//, "");
    if (!xml.includes("<loc>" + loc + "</loc>")) {
      const entry = "    <url>\n          <loc>" + loc + "</loc>\n          <lastmod>" + day.iso +
        "</lastmod>\n          <changefreq>monthly</changefreq>\n          <priority>0.8</priority>\n    </url>\n";
      await writeFile(map, xml.replace("</urlset>", entry + "</urlset>"), "utf8");
    }
  }
});
