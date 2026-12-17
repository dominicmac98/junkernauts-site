import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const publicDir = new URL("../public/", import.meta.url);
const html = await readFile(new URL("service-areas.html", publicDir), "utf8");
const script = await readFile(new URL("area-directory.js", publicDir), "utf8");
const list = html.match(/<div id="area-list">([\s\S]*?)<p class="area-check">/)[1];
const cities = ["ann-arbor", "brighton", "canton", "dearborn", "detroit", "livonia", "novi", "ypsilanti"];
const routes = cities.map(city => "junk-removal-" + city + "-mi");

// Build the search fixture from the directory visitors and crawlers actually get.
function directory() {
  return Array.from(list.matchAll(/<div class="area-county[^"]*" id="([^"]+)">([\s\S]*?)(?=<div class="area-county|$)/g),
    ([, id, block]) => {
      const heading = { textContent: block.match(/<h3>(.*?)<\/h3>/)[1] };
      const start = block.indexOf("<details>");
      const details = start < 0 ? null : {};
      const entries = Array.from(block.matchAll(/<li>(.*?)<\/li>/g), match => ({
        textContent: match[1].replace(/<[^>]+>/g, ""),
        closest: selector => selector === "details" && match.index > start ? details : null,
      }));
      return {
        id, heading, entries, details,
        querySelector: selector => ({ h3: heading, details })[selector],
        querySelectorAll: selector => selector === "li" ? entries : [],
      };
    });
}

test("the static directory preserves previous cities and smaller communities in their counties", () => {
  const groups = directory();
  const coverage = {
    Washtenaw: ["Ann Arbor", "Bridgewater Township", "Chelsea", "Dexter", "Manchester", "Milan", "Pittsfield Township", "Saline", "Whitmore Lake", "Ypsilanti"],
    Wayne: ["Belleville", "Canton", "Dearborn", "Detroit", "Livonia", "Plymouth", "Taylor", "Van Buren Township", "Westland"],
    Oakland: ["Farmington Hills", "Novi", "Pontiac", "Rochester Hills", "Royal Oak", "South Lyon", "Southfield", "Troy"],
    Monroe: ["Milan", "Monroe", "Temperance"],
    Livingston: ["Brighton", "Howell", "Whitmore Lake"],
    Lenawee: ["Adrian", "Clinton", "Tecumseh"],
    Jackson: ["Brooklyn", "Jackson", "Michigan Center"],
  };
  for (const [county, names] of Object.entries(coverage)) {
    const group = groups.find(g => g.heading.textContent === county + " County");
    const entries = group.entries.map(item => item.textContent);
    assert.equal(new Set(entries).size, entries.length, county);
    for (const name of names) assert.ok(entries.includes(name), county + " / " + name);
  }
  const exceptions = groups.find(g => g.id === "route-requests");
  assert.equal(exceptions.heading.textContent, "By request");
  assert.deepEqual(exceptions.entries.map(item => item.textContent), ["Port Huron", "Sterling Heights", "Warren"]);
  assert.match(list, /href="quote">check availability/);
  const targets = Array.from(list.matchAll(/<li><a href="([^"]+)"/g), match => match[1]);
  assert.deepEqual(targets.sort(), routes);
  assert.match(html, /class="area-search" hidden/);
  assert.match(html, /<script defer src="area-directory\.js/);
});

test("compact menus link to eight city pages and nearby towns point to the correct county", async () => {
  const groups = directory();
  for (const file of (await readdir(publicDir)).filter(name => name.endsWith(".html") && name !== "404.html")) {
    const page = await readFile(new URL(file, publicDir), "utf8");
    const menu = page.match(/class="[^"]*\bareas-menu\b[^"]*"([\s\S]*?)<\/li>/)?.[1];
    assert.ok(menu, file);
    const targets = Array.from(menu.matchAll(/href="\/?([^"]+)"/g), match => match[1]);
    assert.deepEqual(targets.sort(), [...routes, "service-areas"], file);
    if (!routes.includes(file.replace(/\.html$/, ""))) continue;
    const nearby = page.match(/class="nearby-links"[^>]*>(.*?)<\/div>/s)?.[1];
    assert.ok(nearby, file);
    for (const [, id, label] of nearby.matchAll(/href="\/?service-areas#([a-z-]+)">([^<]+)<\/a>/g)) {
      const group = groups.find(group => group.id === id);
      assert.ok(group, id);
      const place = label.replace(" (by request)", "");
      assert.ok(group.entries.some(entry => entry.textContent === place), file + " / " + label);
    }
  }
});

function setup() {
  const groups = directory();
  const status = {};
  const wrapper = { hidden: true };
  const events = {};
  const addEventListener = (name, handler) => { events[name] = handler; };
  const field = { value: "", addEventListener, closest: selector => selector === ".area-search" && wrapper };
  const root = {
    querySelector: selector => selector === ".area-status" && status,
    querySelectorAll: selector => selector === ".area-county" ? groups : [],
  };
  const document = {
    querySelector: selector => selector === ".area-directory" && root,
    getElementById: id => id === "area-search" && field,
  };
  vm.runInNewContext(script, { document, window: { addEventListener } });
  assert.equal(wrapper.hidden, false);
  const search = term => {
    field.value = term;
    events.input();
    return groups.filter(group => !group.hidden)
      .flatMap(group => group.entries.filter(entry => !entry.hidden).map(entry => entry.textContent));
  };
  return { groups, status, search };
}

test("lookup accepts Michigan and township abbreviations and reveals collapsed matches", () => {
  const { groups, search, status } = setup();
  assert.deepEqual(search("Ann Arbor, MI"), ["Ann Arbor", "Ann Arbor Township"]);
  assert.deepEqual(search("canton township"), ["Canton"]);
  assert.deepEqual(search("Scio Twp."), ["Scio Township"]);
  const county = groups.find(group => group.id === "washtenaw-county");
  assert.ok(county.details.open && !county.details.hidden);
  assert.equal(status.textContent, "1 matching entry");
  assert.deepEqual(search("SOUTH LYON, Michigan"), ["South Lyon"]);
  assert.deepEqual(search("Warren"), ["Warren"]);
  assert.ok(!groups.find(group => group.id === "route-requests").hidden);
});

test("city, whole county, no results and cleared searches keep the directory usable", () => {
  const { groups, status, search } = setup();
  assert.deepEqual(search("Monroe"), ["Monroe", "Monroe Township"]);
  assert.deepEqual(search("Monroe Charter Township"), ["Monroe Township"]);
  const monroe = groups.find(group => group.id === "monroe-county");
  assert.deepEqual(search("Monroe County"), monroe.entries.map(item => item.textContent));
  assert.deepEqual(search("not a city"), []);
  assert.match(status.textContent, /No matching communities/);
  assert.match(html, /class="area-check">[^<]*<a href="quote"/);
  assert.equal(search("").length, groups.flatMap(group => group.entries).length);
  assert.equal(status.textContent, "");
  assert.ok(groups.every(group => !group.hidden && !group.details?.open));
});
