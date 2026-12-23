import assert from "node:assert/strict";
import { access, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const publicDir = path.join(root, "public");
const thisFile = fileURLToPath(import.meta.url);
const textExtensions = new Set([
  ".html", ".js", ".css", ".xml", ".txt", ".md", ".json", ".jsonc",
]);

// Copy checks ignore only the new inline mention links, retaining other markup.
const withoutContentLinks = (html) => html.replace(
  /<a\b(?=[^>]*\bclass="content-link")[^>]*>([\s\S]*?)<\/a>/gi, "$1",
);

async function collect(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(filePath));
    else files.push(filePath);
  }
  return files;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

test("the Junkernauts repo contains no Pure Mitten branding", async () => {
  const files = await collect(root);
  const oldBrand = /pure(?:[\s_-]?mitten)|puremitten|pure%20mitten/i;
  const matches = [];

  for (const filePath of files) {
    if (filePath === thisFile) continue;
    const relative = path.relative(root, filePath);
    if (oldBrand.test(relative)) matches.push(relative);
    if (!textExtensions.has(path.extname(filePath).toLowerCase())) continue;
    if (oldBrand.test(await readFile(filePath, "utf8"))) matches.push(relative);
  }

  assert.deepEqual(matches, []);
});

const localCityHeroes = {
  "ann-arbor": "ann-arbor-basement-cleanout-before.webp",
  "brighton": "patio-cleanout-before.webp",
  "detroit": "detroit-construction-yard-cleanup-before.webp",
  "novi": "novi-basement-cleanout-before.webp",
  "ypsilanti": "ypsilanti-basement-cleanout-before.webp",
};

for (const page of (await readdir(publicDir)).filter((file) => /^junk-removal-.+-mi\.html$/.test(file))) {
  test(`${page} uses a local job photo or the company truck in its banner`, async () => {
    const html = await readFile(path.join(publicDir, page), "utf8");
    const city = page.replace(/^junk-removal-/, "").replace(/-mi\.html$/, "");
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
    const hero = main.match(/<header\b[^>]*class="[^"]*\bservice-detail-hero\b[^"]*"[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? "";
    const image = imageAttributes(hero.match(/<img\b[^>]*>/)?.[0] ?? "");
    assert.equal(image.src, `assets/${localCityHeroes[city] ?? "junkernauts-hauling-truck.webp"}`);
    assert.equal(image.loading, "eager");
    assert.equal(image.fetchpriority, "high");
    assert.equal(image.decoding, "async");
    assert.ok(image.alt?.length > 20);
    assert.ok(Number(image.width) > 0 && Number(image.height) > 0);
    await access(path.join(publicDir, image.src));
    assert.equal([...main.matchAll(/fetchpriority="high"/g)].length, 1);
    assert.match(hero, /href="quote"/);
    assert.match(hero, /href="tel:\+17344808190"/);
    assert.doesNotMatch(main, /service-photo-placeholder|class="[^"]*\bseo-layout\b/);
    if (!localCityHeroes[city]) {
      assert.match(hero, /Our hauling truck/i, "identify the company truck without inventing a local job");
      assert.match(image.alt, /truck/i);
    }
  });
}

function imageAttributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map((match) => [match[1].toLowerCase(), match[2] ?? match[3]]));
}

const serviceHeroAssets = {
  "furniture-removal.html": "novi-sectional-removal-before.webp",
  "appliance-removal.html": "junkernauts-hauling-truck.webp",
  "garage-cleanouts.html": "garage-cleanout-before.webp",
  "basement-cleanouts.html": "novi-basement-cleanout-before.webp",
  "estate-cleanouts.html": "novi-sectional-removal-before.webp",
  "construction-debris-removal.html": "monroe-decking-removal-before.webp",
  "commercial-junk-removal.html": "junkernauts-hauling-truck.webp",
  "light-demolition.html": "south-lyon-shed-demolition-before.webp",
};

for (const [page, heroAsset] of Object.entries(serviceHeroAssets)) {
  test(`${page} leads with an accessible real-photo banner and a single main heading`, async () => {
    const html = await readFile(path.join(publicDir, page), "utf8");
    const mains = [...html.matchAll(/<main\b[^>]*>([\s\S]*?)<\/main>/gi)];
    assert.equal(mains.length, 1, page);
    const main = mains[0][1];
    assert.equal([...html.matchAll(/<h1\b/g)].length, 1, page);
    const hero = main.match(/<header\b[^>]*class="[^"]*\bservice-detail-hero\b[^"]*"[^>]*>([\s\S]*?)<\/header>/)?.[1];
    assert.ok(hero, `${page}: show a static photo banner`);
    assert.match(hero, /<h1\b[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/);
    const images = [...main.matchAll(/<img\b[^>]*>/g)].map((match) => imageAttributes(match[0]));
    const banner = imageAttributes(hero.match(/<img\b[^>]*>/)?.[0] ?? "");
    assert.equal(banner.src, `assets/${heroAsset}`);
    assert.equal(images[0].src, banner.src, "the real photo is the first image in main content");
    assert.equal(banner.loading, "eager");
    assert.equal(banner.fetchpriority, "high");
    assert.equal(banner.decoding, "async");
    assert.ok(Number(banner.width) > 0 && Number(banner.height) > 0);
    assert.ok(banner.alt?.length > 20, "describe the real photo");
    assert.equal(images.filter((image) => image.fetchpriority === "high").length, 1);
    await access(path.join(publicDir, banner.src));
    assert.match(hero, /href="quote"/);
    assert.match(hero, /href="tel:\+17344808190"/);
    assert.doesNotMatch(main, /class="[^"]*\b(?:seo-layout|seo-side|page-hero)\b/);
    assert.doesNotMatch(main, /service-photo-placeholder/);
  });
}

for (const [page, pairClass, prefix, width, height] of [
  ["garage-cleanouts.html", "job-comparison-intro", "garage-cleanout", "2048", "1536"],
  ["basement-cleanouts.html", "novi-basement-comparison", "novi-basement-cleanout", "1600", "1200"],
]) {
  test(`${page} preserves its matched before-and-after gallery below the photo banner`, async () => {
    const html = await readFile(path.join(publicDir, page), "utf8");
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
    const pair = main.match(new RegExp(`<div\\b[^>]*class="[^"]*\\b${pairClass}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/div>`))?.[1];
    assert.ok(pair, "keep the two job photos together");
    assert.ok(main.indexOf(pair) > main.indexOf("</header>"));
    assert.match(pair, page === "index.html" ? />Before<[\s\S]*>After</ : /Before:[\s\S]*After:/);
    const images = [...pair.matchAll(/<img\b[^>]*>/g)].map((match) => imageAttributes(match[0]));
    assert.equal(images.length, 2);
    for (const [index, stage] of ["before", "after"].entries()) {
      const image = images[index];
      assert.equal(image.src, `assets/${prefix}-${stage}.webp`);
      assert.equal(image.width, width);
      assert.equal(image.height, height);
      assert.equal(image.loading, "lazy");
      assert.equal(image.decoding, "async");
      assert.ok(image.alt?.length > 20);
      assert.ok(image.sizes?.trim());
      assert.ok(image.srcset?.includes(`assets/${prefix}-${stage}-800.webp 800w`));
    }
  });
}

test("Ann Arbor preserves its matched basement cleanout photos below the banner", async () => {
  const html = await readFile(path.join(publicDir, "junk-removal-ann-arbor-mi.html"), "utf8");
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
  const pair = main.match(/<div\b[^>]*class="[^"]*\bjob-comparison-intro\b[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
  const images = [...pair.matchAll(/<img\b[^>]*>/g)].map(match => imageAttributes(match[0]));
  assert.deepEqual(images.map(image => image.src), ["assets/ann-arbor-basement-cleanout-before.webp", "assets/ann-arbor-basement-cleanout-after.webp"]);
  assert.match(pair, /Before:[\s\S]*After:/);
  for (const image of images) {
    assert.equal(image.loading, "lazy");
    assert.equal(image.width, "1280");
    assert.equal(image.height, "960");
    assert.match(image.alt, /Ann Arbor/);
  }
});

test("furniture removal includes a distinct curbside pickup before and after", async () => {
  const html = await readFile(path.join(publicDir, "furniture-removal.html"), "utf8");

  assert.match(html, /<h2>Recent Curbside Pickup<\/h2>/);
  assert.match(html, /assets\/curbside-pickup-before\.jpg/);
  assert.match(html, /assets\/curbside-pickup-after-private\.jpg/);
  assert.doesNotMatch(html, /<h2>Recent Pool Table Removal<\/h2>/);
});

for (const page of ["junk-removal-novi-mi.html", "furniture-removal.html"]) {
  test(`${page} shows the supplied Novi sectional before and after with local job context`, async () => {
    const html = await readFile(path.join(publicDir, page), "utf8");
    const pair = html.match(/<div class="photo-grid novi-sectional-comparison">([\s\S]*?)<\/div>/)?.[1];
    assert.ok(pair, "keep the matching living-room photos together");
    const images = [...pair.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
    assert.equal(images.length, 2);
    assert.match(images[0], /src="assets\/novi-sectional-removal-before\.webp"/);
    assert.match(images[1], /src="assets\/novi-sectional-removal-after\.webp"/);
    for (const image of images) {
      assert.match(image, /alt="[^"]*Novi[^"]*"/);
      assert.match(image, /width="1600" height="1200" loading="lazy" decoding="async"/);
    }
    assert.match(pair, page === "index.html" ? />Before<[\s\S]*>After</ : /Before:[\s\S]*After:/);
    assert.match(html, /id="novi-sectional-removal"/);
    assert.match(withoutContentLinks(html), /part of (?:a|the) (?:larger |house )?cleanout/);
    if (page === "junk-removal-novi-mi.html") {
      assert.doesNotMatch(html, /service-photo-placeholder|placeholder-layout-20260828/);
      assert.match(html, /href="furniture-removal">couch and furniture removal service/);
      assert.match(html, /href="estate-cleanouts">estate and property cleanouts/);
    } else {
      assert.match(html, /href="junk-removal-novi-mi">junk removal in Novi/);
      assert.match(html, /assets\/pool-table-removal\.webp/);
      assert.match(html, /assets\/curbside-pickup-before\.jpg/);
      assert.match(html, /assets\/curbside-pickup-after-private\.jpg/);
    }
  });
}

for (const page of ["index.html", "service-areas.html", "construction-debris-removal.html"]) {
  test(`${page} shows the matched Monroe decking removal before and after`, async () => {
    const html = await readFile(path.join(publicDir, page), "utf8");
    const pair = page === "index.html"
      ? html.match(/<article [^>]*id="monroe-project"[^>]*>([\s\S]*?)<\/article>/)?.[1]
      : html.match(/<div class="photo-grid monroe-decking-comparison(?: reveal)?">([\s\S]*?)<\/div>/)?.[1];
    assert.ok(pair, "keep the Monroe job photos together");
    const images = [...pair.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
    assert.equal(images.length, 2);
    assert.match(images[0], /src="assets\/monroe-decking-removal-before\.webp"/);
    assert.match(images[1], /src="assets\/monroe-decking-removal-after\.webp"/);
    for (const image of images) {
      assert.match(image, /alt="[^"]*Monroe[^"]*"/);
      assert.match(image, /width="1600" height="1200"/);
      assert.equal(imageAttributes(image).loading, "lazy");
      assert.match(image, /decoding="async"/);
      assert.equal(imageAttributes(image).sizes, page === "index.html"
        ? "(max-width: 720px) 90vw, (max-width: 1460px) 44vw, 640px" : "(max-width: 480px) 90vw, (max-width: 1565px) 44vw, 708px",
      "responsive photo sizes match the service or location gallery layout");
      const label = image.includes("removal-before.webp") ? "before" : "after";
      assert.ok(image.includes(`srcset="assets/monroe-decking-removal-${label}-800.webp 800w, assets/monroe-decking-removal-${label}.webp 1600w"`));
      await access(path.join(publicDir, `assets/monroe-decking-removal-${label}-800.webp`));
    }
    assert.match(pair, page === "index.html" ? />Before<[\s\S]*>After</ : /Before:[\s\S]*After:/);
    assert.doesNotMatch(pair, /demolition/i, "these photos document hauling, not deck demolition");
    if (page === "service-areas.html") {
      assert.match(html, /id="monroe-decking-removal"/);
      assert.match(html, /href="construction-debris-removal"/);
    } else if (page === "construction-debris-removal.html") {
      assert.match(html, /href="service-areas#monroe-decking-removal"/);
      for (const existing of ["deck-demolition-before.jpg", "deck-demolition-after.webp", "construction-debris-load.webp", "carpet-drywall-removal-before.webp", "carpet-drywall-removal-after.webp", "outdoor-debris-before.webp", "outdoor-debris-after.webp"]) {
        assert.ok(html.includes(`assets/${existing}`), `preserve the separate project photo: ${existing}`);
      }
    }
  });
}

test("Recent Jobs leads with Tecumseh and Ypsilanti and preserves Novi, Monroe and Ann Arbor", async () => {
  const html = await readFile(path.join(publicDir, "index.html"), "utf8");
  const section = html.match(/<section class="job-gallery-section"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section, /id="recent-jobs"/);
  assert.match(section, />Recent Jobs</);
  const photos = [...section.matchAll(/<img\b[^>]*>/g)].map(match => imageAttributes(match[0]))
    .filter(photo => photo["data-home-photo"]);
  assert.deepEqual(photos.slice(0, 4).map(photo => photo.src), [
    "assets/tecumseh-hot-tub-removal-before.webp",
    "assets/tecumseh-hot-tub-removal-after.webp",
    "assets/ypsilanti-basement-cleanout-before.webp",
    "assets/ypsilanti-basement-cleanout-after.webp",
  ]);
  for (const project of ["novi-basement-cleanout", "novi-closet-cleanout"]) {
    for (const stage of ["before", "after"]) {
      const photo = `assets/${project}-${stage}.webp`;
      assert.ok(photos.some(image => image.src === photo), `preserve the ${project} ${stage} photo`);
      assert.ok(section.indexOf(photo) < section.indexOf("monroe-decking-removal-before.webp"),
        "Novi jobs should precede older projects");
    }
  }
  assert.match(section, /href="service-areas#monroe-decking-removal"/);
  assert.ok(section.indexOf("monroe-decking-removal-before.webp") < section.indexOf("ann-arbor-basement-cleanout-before.webp"));
  for (const image of ["before", "after", "loaded"]) {
    assert.ok(section.includes(`assets/ann-arbor-basement-cleanout-${image}.webp`));
  }
  assert.match(html, /styles-20260707-real-photos\.css\?v=1b5cb367c8/);
  const css = await readFile(path.join(publicDir, "styles-20260707-real-photos.css"), "utf8");
  assert.match(css, /\.photo-card img \{[^}]*height: auto;/);
});

test("night mode leaves the alternating homepage panels and booking background intact", async () => {
  const [html, shared, home] = await Promise.all(
    ["index.html", "styles-20260707-real-photos.css", "home.css"].map(file => readFile(path.join(publicDir, file), "utf8")),
  );
  assert.match(html, /<body class="home-page">/);
  assert.doesNotMatch(shared, /body\.night-mode\s+(?:section:not\(|\.job-gallery-section\b)/,
    "shared night-mode backgrounds must not override the homepage");
  const palette = home.match(/\.night-mode \.home\s*\{([^}]+)\}/)?.[1] ?? "";
  const paper = palette.match(/--paper:\s*([^;]+)/)?.[1];
  const wash = palette.match(/--wash:\s*([^;]+)/)?.[1];
  assert.ok(paper && wash && paper !== wash);
  assert.match(home, /\.pickup, \.home \.job-gallery-section\s*\{[^}]*background:\s*var\(--wash\)/);
  assert.match(home, /\.home-contact\s*\{[^}]*background:\s*#[0-9a-f]+/i);
});

test("before-and-after photo grids reset markup dimensions for consistent crops", async () => {
  const styles = await readFile(path.join(publicDir, "styles-20260611-passive-glow.css"), "utf8");

  assert.match(
    styles,
    /\.photo-card img \{[\s\S]*width: 100%;[\s\S]*height: auto;[\s\S]*aspect-ratio: 4 \/ 3;[\s\S]*object-fit: cover;[\s\S]*\}/,
  );
});

test("construction debris includes the supplied carpet and drywall before-and-after pair", async () => {
  const html = await readFile(path.join(publicDir, "construction-debris-removal.html"), "utf8");
  const pair = html.match(/<div class="photo-grid carpet-drywall-comparison">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(pair, "the matching renovation photos must stay in one comparison");
  const sources = [...pair.matchAll(/src="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(sources, [
    "assets/carpet-drywall-removal-before.webp",
    "assets/carpet-drywall-removal-after.webp",
  ]);
  assert.match(pair, /Before:[\s\S]*After:/);
  assert.match(html, /assets\/deck-demolition-before\.jpg/);
  assert.match(html, /assets\/outdoor-debris-before\.webp/);
});

test("about introduces the real hauling truck without replacing the existing logo", async () => {
  const html = await readFile(path.join(publicDir, "about.html"), "utf8");
  const section = html.match(/<section class="about-truck-section"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section, /src="assets\/junkernauts-hauling-truck\.webp"/);
  assert.match(section, /width="960" height="1280" loading="lazy"/);
  assert.match(section, /href="services"/);
  assert.match(html, /class="about-logo"/);
});

test("pages loading the shared service stylesheet use the current crawlability and photo-crop revision", async () => {
  const htmlFiles = (await collect(publicDir)).filter(
    (filePath) => path.extname(filePath).toLowerCase() === ".html",
  );
  const servicePages = [];

  for (const htmlPath of htmlFiles) {
    const html = await readFile(htmlPath, "utf8");
    if (!html.includes("styles-20260611-passive-glow.css")) continue;

    servicePages.push(path.basename(htmlPath));
    assert.match(html, /href="styles-20260611-passive-glow\.css\?v=20260912-seo"/);
  }

  assert.ok(servicePages.length > 0);
});

test("commercial junk removal is linked from the service hub and sitemap", async () => {
  const commercial = await readFile(path.join(publicDir, "commercial-junk-removal.html"), "utf8");
  const services = await readFile(path.join(publicDir, "services.html"), "utf8");
  const sitemap = await readFile(path.join(publicDir, "sitemap.xml"), "utf8");
  const htmlFiles = (await collect(publicDir)).filter(
    (filePath) => path.extname(filePath).toLowerCase() === ".html",
  );

  assert.match(commercial, /<title>Commercial Junk Removal \| Junkernauts Junk Removal<\/title>/);
  assert.match(commercial, /https:\/\/getjunkernauts\.com\/commercial-junk-removal/);
  assert.match(commercial, /src="assets\/junkernauts-hauling-truck\.webp"/);
  assert.doesNotMatch(commercial, /service-photo-placeholder/);
  const hubMain = services.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
  const serviceLinks = [...hubMain.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
  assert.ok(serviceLinks.some((match) => imageAttributes(match[1]).href === "commercial-junk-removal"
    && /^Commercial Junk Removal\b/.test(match[2].replace(/<[^>]*>/g, "").trim())),
  "link from the service catalog with a descriptive label");
  assert.match(sitemap, /https:\/\/getjunkernauts\.com\/commercial-junk-removal/);

  for (const htmlPath of htmlFiles) {
    if (path.basename(htmlPath) === "404.html") continue; // Error page has its own recovery navigation.
    const html = await readFile(htmlPath, "utf8");
    assert.match(html, /href="commercial-junk-removal">Commercial Junk Removal<\/a>/, path.basename(htmlPath));
  }
});

test("service navigation exposes each service consistently", async () => {
  const htmlFiles = (await collect(publicDir)).filter(
    (filePath) => path.extname(filePath).toLowerCase() === ".html",
  );
  const expectedLinks = [
    ["furniture-removal", "Furniture Removal"],
    ["appliance-removal", "Appliance Removal"],
    ["garage-cleanouts", "Garage Cleanouts"],
    ["basement-cleanouts", "Basement Cleanouts"],
    ["estate-cleanouts", "Estate &amp; Property Cleanouts"],
    ["construction-debris-removal", "Construction Debris"],
    ["commercial-junk-removal", "Commercial Junk Removal"],
    ["light-demolition", "Light Demolition"],
  ];

  for (const htmlPath of htmlFiles) {
    const html = await readFile(htmlPath, "utf8");
    const page = path.basename(htmlPath);

    if (page === "404.html") continue; // Standalone error page is tested in seo.test.js.
    for (const [href, label] of expectedLinks) {
      assert.match(html, new RegExp(`href="${href}">${label}<\\/a>`), page);
    }
  }

  const services = await readFile(path.join(publicDir, "services.html"), "utf8");
  for (const [, label] of expectedLinks) {
    assert.match(withoutContentLinks(services), new RegExp(`<h3>${label}<\\/h3>`));
  }
});

test("every public page shows the daily business hours and structured hours", async () => {
  const htmlFiles = (await collect(publicDir)).filter(
    (filePath) => path.extname(filePath).toLowerCase() === ".html",
  );

  for (const htmlPath of htmlFiles) {
    const html = await readFile(htmlPath, "utf8");
    const page = path.basename(htmlPath);

    if (page === "404.html") continue; // Error pages do not describe the business entity.
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const footer = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1] ?? "";
    const hours = footer.match(/<dl aria-labelledby="hours-label">([\s\S]*?)<\/dl>/)?.[1] ?? "";
    assert.match(footer, /id="hours-label">Hours</, page);
    const entries = [...hours.matchAll(/<dt>([^<]+)<\/dt><dd>(.*?)<\/dd>/g)];
    assert.deepEqual(entries.map(entry => entry[1]), days, page);
    const business = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(match => JSON.parse(match[1])).find(node => node["@type"] === "LocalBusiness");
    const schedule = business.openingHoursSpecification;
    assert.deepEqual(schedule.dayOfWeek, days, page);
    assert.equal(schedule.opens, "08:00", page);
    assert.equal(schedule.closes, "18:00", page);
    for (const [, day, times] of entries) {
      assert.equal(times, '<time datetime="08:00">8 a.m.</time> to <time datetime="18:00">6 p.m.</time>', page + " " + day);
    }
  }
});

test("every local HTML asset and page reference resolves", async () => {
  const htmlFiles = (await collect(publicDir)).filter(
    (filePath) => path.extname(filePath).toLowerCase() === ".html",
  );
  const missing = [];

  for (const htmlPath of htmlFiles) {
    const html = await readFile(htmlPath, "utf8");
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const reference = match[1];
      if (/^(?:https?:|mailto:|tel:|sms:|#|javascript:|data:)/i.test(reference)) continue;

      const cleanReference = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
      if (!cleanReference) continue;

      let candidate = cleanReference.startsWith("/")
        ? path.join(publicDir, cleanReference.slice(1))
        : path.resolve(path.dirname(htmlPath), cleanReference);

      if (candidate === publicDir) candidate = path.join(publicDir, "index.html");
      if (await exists(candidate)) {
        const candidateStat = await stat(candidate);
        if (!candidateStat.isDirectory() || await exists(path.join(candidate, "index.html"))) continue;
      }
      if (await exists(`${candidate}.html`)) continue;

      missing.push(`${path.relative(root, htmlPath)} -> ${reference}`);
    }
  }

  assert.deepEqual(missing, []);
});
