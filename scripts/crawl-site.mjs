// Read-only crawl of the deployed static site. Run alongside npm run audit:seo,
// which checks metadata, crawl controls and the redirect matrix.
// node scripts/crawl-site.mjs [http://localhost:8788] [--duplicates]
const production = "https://getjunkernauts.com";
const origin = new URL(process.argv.slice(2).find(arg => !arg.startsWith("--")) ?? production).origin;
const hosts = new Set([origin, production, "https://www.getjunkernauts.com", "http://www.getjunkernauts.com", "http://getjunkernauts.com"]);
const pages = new Map();
const assets = new Map();
const failures = new Set();
const paragraphs = new Map();
const headings = new Map();
const links = [];
const missingRoute = "/crawl-check/missing-page";
let requestCount = 0;

function internal(raw, base) {
  if (!raw || /^(?:data:|mailto:|tel:|sms:)/i.test(raw)) return;
  const url = new URL(raw.replaceAll("&amp;", "&"), origin + base);
  if (!hosts.has(url.origin)) return;
  if (url.origin !== origin && url.origin !== production) failures.add(base + " — link uses a redirecting host " + raw);
  if (/^\/(?:api|cdn-cgi)\//i.test(url.pathname)) return;
  return url;
}

async function read(path, expected = 200) {
  requestCount++;
  const response = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });
  if (response.status !== expected) {
    await response.body?.cancel();
    throw new Error("HTTP " + response.status + (response.headers.has("location") ? " → " + response.headers.get("location") : ""));
  }
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength) throw new Error("empty response");
  return { type: response.headers.get("content-type") ?? "", bytes };
}

async function batch(paths, visit) {
  const pending = paths.values();
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (const path of pending) {
      try {
        await visit(path);
      } catch (error) {
        failures.add(path + " — " + error.message + (assets.has(path) ? " (from " + assets.get(path) + ")" : ""));
      }
    }
  }));
}

function asset(raw, base) {
  if (!raw || raw.startsWith("#")) return;
  const url = internal(raw, base);
  if (url) {
    const key = url.pathname + url.search;
    if (!assets.has(key)) assets.set(key, base);
  }
}

function cssAssets(css, base) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of clean.matchAll(/(?:url\(\s*["']?|@import\s+["'])([^\s"')]+)/gi)) asset(match[1], base);
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map(([, name, double, single]) => [name.toLowerCase(), double ?? single]));
}

function collect(index, markup, path) {
  const value = markup.replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160);/g, " ")
    .replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().toLowerCase();
  if (!value || (index === paragraphs && value.length < 75)) return;
  if (!index.has(value)) index.set(value, []);
  index.get(value).push(path);
}

async function crawlPage(path) {
  const { type, bytes } = await read(path, path === missingRoute ? 404 : 200);
  if (!type.startsWith("text/html")) throw new Error("expected HTML, got " + type);
  const html = new TextDecoder().decode(bytes).replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1");
  const ids = pages.get(path);
  for (const [, block] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) cssAssets(block, path);
  let noindex = false;
  for (const [markup, rawName] of html.matchAll(/<([a-z][\w-]*)\b[^>]*>/gi)) {
    const name = rawName.toLowerCase();
    const tag = attributes(markup);
    if (name === "meta" && tag.name === "robots" && /\bnoindex\b/i.test(tag.content)) noindex = true;
    if (tag.id) {
      if (ids.has(tag.id)) failures.add(path + " — duplicate ID #" + tag.id);
      ids.add(tag.id);
    }
    if (tag.style) cssAssets(tag.style, path);
    if (name === "a" && tag.href) {
      const url = internal(tag.href, path);
      if (!url) continue;
      const target = url.pathname;
      if (/\.[\w]+$/.test(target) && !target.endsWith(".html")) {
        asset(tag.href, path);
        continue;
      }
      links.push({ path, target, id: decodeURIComponent(url.hash.slice(1)) });
    }
    if (name === "img") {
      if (!Object.hasOwn(tag, "alt")) failures.add(path + " — missing alt on " + tag.src);
      if (!(Number(tag.width) > 0 && Number(tag.height) > 0)) failures.add(path + " — missing size on " + tag.src);
    }
    if (["img", "script", "source", "video", "audio"].includes(name)) asset(tag.src, path);
    if (name === "video") asset(tag.poster, path);
    if (name === "link" && /\b(?:stylesheet|icon|preload|modulepreload|manifest)\b/i.test(tag.rel)) asset(tag.href, path);
    if (name === "meta" && ["og:image", "twitter:image"].includes(tag.property ?? tag.name)) asset(tag.content, path);
    const candidates = tag.srcset ?? tag.imagesrcset;
    if (candidates && !candidates.startsWith("data:")) {
      for (const choice of candidates.split(",")) asset(choice.trim().split(/\s+/)[0], path);
    }
  }
  const content = html.replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  if (routes.includes(path) === noindex) failures.add(path + " — sitemap inclusion and indexing directive disagree");
  const primary = [...content.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  if (primary.length !== 1) failures.add(path + " — expected one primary heading");
  for (const [, h1] of primary) collect(headings, h1, path);
  for (const [, p] of content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) collect(paragraphs, p, path);
}

async function crawl(start) {
  let pending = new Set(start.filter(path => !pages.has(path)));
  while (pending.size) {
    if (pages.size + pending.size > 500) throw new Error("Unexpected number of pages. Check recursive links.");
    for (const path of pending) pages.set(path, new Set());
    const firstLink = links.length;
    await batch(pending, crawlPage);
    pending = new Set(links.slice(firstLink).map(link => link.target).filter(path => !pages.has(path)));
  }
}

const sitemap = new TextDecoder().decode((await read("/sitemap.xml")).bytes);
const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
if (!routes.length) throw new Error("No sitemap entries");
await crawl(["/"]);
for (const path of routes) if (!pages.has(path)) failures.add(path + " — unreachable from homepage");
await crawl([...routes, "/confirmation", missingRoute]);
for (const { path, target, id } of links) {
  if (id && !pages.get(target)?.has(id)) failures.add(path + " — missing fragment " + target + "#" + id);
}
for (const [title, paths] of headings) {
  if (paths.length > 1) failures.add("Repeated primary heading " + title + " on " + paths.join(", "));
}

const expectedTypes = [
  [/\.css$/i, /^text\/css/i],
  [/\.m?js$/i, /^(?:text|application)\/(?:javascript|ecmascript)/i],
  [/\.(?:webp|avif|png|jpe?g|svg|ico|gif)$/i, /^image\//i],
  [/\.(?:woff2?|otf|ttf)$/i, /^(?:font\/|application\/(?:font|octet-stream))/i],
];
const fetched = new Set();
while (assets.size > fetched.size) {
  const pending = [...assets.keys()].filter(path => !fetched.has(path));
  await batch(pending, async path => {
    fetched.add(path);
    const { type, bytes } = await read(path);
    const expected = expectedTypes.find(([pattern]) => pattern.test(path.split("?")[0]))?.[1];
    if (!type || type.startsWith("text/html") || (expected && !expected.test(type))) {
      throw new Error("unexpected asset type " + type);
    }
    if (type.startsWith("text/css")) cssAssets(new TextDecoder().decode(bytes), path);
  });
}

const repeated = [...paragraphs].filter(([, paths]) => paths.length > 1).sort((a, b) => b[1].length - a[1].length);
console.log("Crawled " + origin + " — " + routes.length + " sitemap entries, " + pages.size + " HTML routes including the 404 check, "
  + links.length + " internal links, " + links.filter(link => link.id).length + " fragment links, " + fetched.size + " local assets, "
  + requestCount + " GETs.");
console.log(repeated.length + " repeated paragraphs of 75+ characters outside nav/footer (informational, use --duplicates for details).");
if (process.argv.includes("--duplicates")) {
  for (const [copy, paths] of repeated) console.log(paths.length + "× " + copy + "\n  " + paths.join(", "));
}
if (failures.size) {
  for (const message of [...failures].sort()) console.error(message);
  process.exitCode = 1;
} else {
  console.log("All internal crawl checks passed.");
}
