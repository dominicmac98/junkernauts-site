import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const publicDir = new URL("../public/", import.meta.url);
const readPublic = (file) => readFile(new URL(file, publicDir), "utf8");

// Copy checks ignore only the new inline mention links, retaining other markup.
const withoutContentLinks = (html) => html.replace(
  /<a\b(?=[^>]*\bclass="content-link")[^>]*>([\s\S]*?)<\/a>/gi, "$1",
);

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map((match) => [match[1].toLowerCase(), match[2] ?? match[3]]));
}

for (const file of ["junk-removal-detroit-mi.html", "construction-debris-removal.html"]) {
  test(`${file} shows the matching Detroit debris and yard waste photos`, async () => {
    const html = await readPublic(file);
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
    const pair = main.match(/<div\b[^>]*class="[^"]*\bdetroit-cleanup-comparison\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1];
    assert.ok(pair, "the two Detroit photos stay together");
    assert.match(withoutContentLinks(main), /Construction Debris &amp; Yard Waste/);
    assert.match(main, /Detroit/);
    assert.match(pair, /Before:[\s\S]*After:/);
    const images = [...pair.matchAll(/<img\b[^>]*>/g)].map((match) => attributes(match[0]));
    assert.equal(images.length, 2);
    for (const [index, stage] of ["before", "after"].entries()) {
      const full = `assets/detroit-construction-yard-cleanup-${stage}.webp`;
      const small = `assets/detroit-construction-yard-cleanup-${stage}-800.webp`;
      const image = images[index];
      assert.equal(image.src, full, "before must precede after");
      assert.equal(image.width, "1600");
      assert.equal(image.height, "1200");
      assert.equal(image.decoding, "async");
      assert.equal(image.loading, "lazy");
      assert.match(image.alt, /Detroit/);
      assert.match(image.alt, /blocks|branches/);
      assert.ok(image.sizes?.trim());
      assert.deepEqual(new Set(image.srcset.split(",").map((entry) => entry.trim())),
        new Set([`${small} 800w`, `${full} 1600w`]));
      for (const asset of [full, small]) {
        const bytes = await readFile(new URL(asset, publicDir));
        assert.equal(bytes.toString("ascii", 0, 4), "RIFF", asset);
        assert.equal(bytes.toString("ascii", 8, 12), "WEBP", asset);
      }
    }
    if (file.startsWith("junk-removal-detroit")) {
      assert.doesNotMatch(main, /service-photo-placeholder/);
      assert.ok(main.indexOf("detroit-cleanup-comparison") > main.indexOf("</header>"));
      assert.match(main, /href="construction-debris-removal#detroit-debris-cleanup"/);
    } else {
      assert.match(main, /href="junk-removal-detroit-mi#detroit-debris-cleanup"/);
    }
  });
}

// Read the encoded WebP dimensions independently of the HTML width descriptors.
async function webpDimensions(file) {
  const bytes = await readFile(new URL(file, publicDir));
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF", file);
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP", file);
  switch (bytes.toString("ascii", 12, 16)) {
    case "VP8 ":
      return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
    case "VP8L":
      return [(bytes.readUInt16LE(21) & 0x3fff) + 1, ((bytes.readUInt32LE(21) >>> 14) & 0x3fff) + 1];
    case "VP8X":
      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    default:
      assert.fail(`Unrecognized WebP header in ${file}`);
  }
}

const ypsilantiProject = "assets/ypsilanti-basement-cleanout-";
const tecumsehProject = "assets/tecumseh-hot-tub-removal-";

for (const [name, project] of [["Ypsilanti basement", ypsilantiProject], ["Tecumseh hot tub", tecumsehProject]]) {
  test(`${name} photos have full and mobile WebP sizes`, async () => {
    for (const stage of ["before", "after"]) {
      const prefix = project + stage;
      assert.deepEqual(await webpDimensions(prefix + ".webp"), [1600, 1200], stage);
      assert.deepEqual(await webpDimensions(prefix + "-800.webp"), [800, 600], stage);
    }
  });
}

function assertResponsivePhoto(image, prefix) {
  assert.equal(image.src, prefix + ".webp");
  assert.deepEqual([image.width, image.height], ["1600", "1200"]);
  assert.ok(image.alt?.trim(), "describe each photo");
  assert.ok(image.sizes?.trim());
  assert.deepEqual(new Set(image.srcset.split(",").map(entry => entry.trim())),
    new Set([`${prefix}-800.webp 800w`, `${prefix}.webp 1600w`]));
}

for (const file of ["index.html", "junk-removal-ypsilanti-mi.html", "basement-cleanouts.html"]) {
  test(`${file} shows both responsive Ypsilanti basement photos outside the banner`, async () => {
    const html = await readPublic(file);
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
    const content = main.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, "");
    const photos = [...content.matchAll(/<img\b[^>]*>/gi)].map(match => attributes(match[0]))
      .filter(image => image.src?.startsWith(ypsilantiProject));
    assert.equal(photos.length, 2, "show a before and after pair in the page content");
    for (const [index, stage] of ["before", "after"].entries()) {
      const image = photos[index];
      assertResponsivePhoto(image, ypsilantiProject + stage);
      if (file === "index.html") assert.equal(image["data-home-photo"], stage);
    }
  });
}

test("light demolition pairs the Tecumseh hot tub removal photos with their stages", async () => {
  const html = await readPublic("light-demolition.html");
  const section = html.match(/<section\b[^>]*\bid="tecumseh-hot-tub-removal"[^>]*>([\s\S]*?)<\/section>/i)?.[1];
  assert.ok(section, "link directly to the Tecumseh project");
  const figures = [...section.matchAll(/<figure\b[^>]*>([\s\S]*?)<\/figure>/gi)];
  assert.equal(figures.length, 2);
  for (const [index, stage] of ["before", "after"].entries()) {
    const figure = figures[index][1];
    const image = attributes(figure.match(/<img\b[^>]*>/i)?.[0] ?? "");
    assertResponsivePhoto(image, tecumsehProject + stage);
    assert.equal(image.loading, "lazy");
    assert.equal(image.decoding, "async");
    const caption = figure.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1] ?? "";
    assert.match(caption.replace(/<[^>]*>/g, "").trim(), new RegExp(`^${stage}\\b`, "i"));
  }
});

test("homepage features Tecumseh and Ypsilanti, retains Novi and South Lyon, and excludes Detroit", async () => {
  const html = await readPublic("index.html");
  const projectsStart = html.indexOf('id="more-local-jobs"');
  assert.ok(projectsStart >= 0, "preserve the original local-job gallery");
  const projects = html.slice(projectsStart, html.indexOf("</section>", projectsStart));
  const cards = [...projects.matchAll(/<article\b[^>]*\bdata-home-comparison\b[^>]*>([\s\S]*?)<\/article>/g)]
    .map((match) => match[1]);
  assert.equal(cards.length, 8);
  const featured = projects.split("<details")[0];
  assert.ok(featured.includes(tecumsehProject + "before.webp"));
  assert.ok(featured.includes(ypsilantiProject + "before.webp"));
  assert.ok(cards[0].includes(tecumsehProject + "before.webp"));
  assert.match(cards[0], /href="service-areas#lenawee-county"[^>]*>\s*Tecumseh/);
  assert.match(cards[0], /data-home-pause/);
  assert.ok(cards[1].includes(ypsilantiProject + "before.webp"));
  assert.ok(cards[1].includes(ypsilantiProject + "after.webp"));
  for (const [prefix, city, href] of [
    ["tecumseh-hot-tub-removal", "Tecumseh", "light-demolition#tecumseh-hot-tub-removal"],
    ["novi-sectional-removal", "Novi", "furniture-removal#novi-sectional-removal"],
    ["south-lyon-shed-demolition", "South Lyon", "light-demolition#south-lyon-shed-demolition"],
  ]) {
    const matches = cards.filter(card => card.includes(prefix + "-before.webp"));
    assert.equal(matches.length, 1, "one comparison per project");
    const [card] = matches;
    assert.ok(card.includes(city));
    assert.ok(card.includes(`href="${href}"`));
    const images = [...card.matchAll(/<img\b[^>]*>/g)].map((match) => attributes(match[0]));
    assert.equal(images.length, 2);
    assert.match(card, /data-home-show="before"[^>]*>Before<[\s\S]*data-home-show="after"[^>]*>After</);
    for (const [index, stage] of ["before", "after"].entries()) {
      const image = images[index];
      assertResponsivePhoto(image, `assets/${prefix}-${stage}`);
      assert.equal(image["data-home-photo"], stage);
      assert.equal(image.loading, "lazy");
      assert.equal(image.decoding, "async");
      assert.ok(image.alt.includes(city));
    }
  }
  assert.doesNotMatch(html, /detroit-construction-yard-cleanup|IMG_2327/i);
  for (const asset of [
    "monroe-decking-removal-before.webp", "monroe-decking-removal-after.webp",
    "ann-arbor-basement-cleanout-before.webp", "ann-arbor-basement-cleanout-after.webp",
    "ann-arbor-basement-cleanout-loaded.webp",
  ]) assert.ok(html.includes(`src="assets/${asset}"`), `preserve ${asset}`);
});

test("all service and city pages load the shared photo layout after older styles", async () => {
  const files = (await readdir(publicDir)).filter((file) => file.endsWith(".html"));
  const services = new Set([
    "appliance-removal.html", "basement-cleanouts.html", "commercial-junk-removal.html",
    "construction-debris-removal.html", "estate-cleanouts.html", "furniture-removal.html",
    "garage-cleanouts.html", "light-demolition.html", "services.html",
  ]);
  const cities = files.filter(file => /^junk-removal-.+-mi\.html$/.test(file));
  assert.equal(cities.length, 8, "cover the eight retained city pages");
  for (const file of [...services, ...cities]) {
    const html = await readPublic(file);
    const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1] ?? "";
    const styles = [...head.matchAll(/<link\b[^>]*>/g)].map((match) => attributes(match[0]))
      .filter((link) => link.rel === "stylesheet").map((link) => link.href.split("?")[0]);
    assert.equal(styles.filter(href => href === "service-detail-layout-20261112.css").length, 1, file);
    assert.equal(styles.at(-1), "service-detail-layout-20261112.css", `${file}: photo layout overrides load last`);
  }
});
