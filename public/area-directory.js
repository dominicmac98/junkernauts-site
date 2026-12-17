// The whole directory is in the HTML. Filtering is optional and stays on the device.
(() => {
  const field = document.getElementById("area-search");
  const root = document.querySelector(".area-directory");
  if (!root || !field) return;
  const announcement = root.querySelector(".area-status");
  const normalize = value => value.toLowerCase()
    .replace(/\b(?:charter\s+)?(?:twp|township)\b/g, "township").replace(/[^a-z0-9]/g, "");
  const groups = Array.from(root.querySelectorAll(".area-county"), element => ({
    element,
    name: element.id === "route-requests" ? "" : normalize(element.querySelector("h3").textContent),
    details: element.querySelector("details"),
    entries: Array.from(element.querySelectorAll("li"), item => ({
      item,
      name: normalize(item.textContent.trim() === "Canton" ? "Canton Township" : item.textContent),
      township: !!item.closest("details"),
    })),
  }));

  function filter() {
    const query = normalize(field.value.trim().replace(/[,\s]+(?:mi|michigan)$/i, ""));
    // "Monroe" is a city. "Monroe County" should show the whole county.
    const exactPlace = groups.some(group => group.entries.some(entry => entry.name === query));
    let count = 0;
    for (const group of groups) {
      const showCounty = !query || (!exactPlace && group.name.includes(query));
      let matches = 0;
      let townships = 0;
      for (const { item, name, township } of group.entries) {
        item.hidden = !showCounty && !name.includes(query);
        if (!item.hidden) {
          matches++;
          if (township) townships++;
        }
      }
      group.element.hidden = !matches;
      if (group.details) {
        group.details.hidden = !townships;
        group.details.open = !!query && !!townships;
      }
      count += matches;
    }
    announcement.textContent = !query ? "" : !count ? "No matching communities found."
      : count === 1 ? "1 matching entry" : count + " matching entries";
  }

  field.closest(".area-search").hidden = false;
  field.addEventListener("input", filter);
  window.addEventListener("pageshow", event => {
    if (!event.persisted && field.value) filter();
  });
  filter();
})();
