/* ============================================================
   search.js — global Fuse.js search over search-index.json
   Classic script (no ES modules) — depends on window.RTX5 (util.js).
   ============================================================ */
(function () {
  "use strict";

  window.RTX5 = window.RTX5 || {};
  const { AUDIT, h, $, esc } = window.RTX5;

const TYPE_TO_VIEW = {
  api: "api", endpoint: "api",
  socket: "websockets", event: "websockets",
  table: "database",
  service: "services",
  securityObservation: "security",
  page: "frontends", component: "frontends",
  file: "services"
};

function initSearch(onNavigate) {
  const index = AUDIT.searchIndex || [];
  const input = $("#global-search");
  const resultsEl = $("#search-results");
  if (!input || !resultsEl) return;

  let fuse = null;
  if (window.Fuse && index.length) {
    fuse = new window.Fuse(index, {
      keys: [
        { name: "name", weight: 0.5 },
        { name: "type", weight: 0.15 },
        { name: "repo", weight: 0.1 },
        { name: "detail", weight: 0.25 }
      ],
      threshold: 0.38, ignoreLocation: true, minMatchCharLength: 2, includeScore: true
    });
  }

  let activeIdx = -1;
  let current = [];

  function close() { resultsEl.classList.remove("open"); activeIdx = -1; }
  function open() { if (current.length || input.value) resultsEl.classList.add("open"); }

  function run() {
    const q = input.value.trim();
    if (!q) { close(); resultsEl.innerHTML = ""; return; }
    let hits;
    if (fuse) hits = fuse.search(q, { limit: 40 }).map(r => r.item);
    else hits = index.filter(i => `${i.name} ${i.detail} ${i.type} ${i.repo}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40);
    current = hits;
    render(hits, q);
    open();
  }

  function render(hits, q) {
    resultsEl.innerHTML = "";
    if (!hits.length) { resultsEl.appendChild(h("div", { class: "sr-empty", text: `No results for "${q}"` })); return; }
    hits.forEach((hit, i) => {
      const item = h("div", { class: "sr-item", dataset: { idx: i } }, [
        h("span", { class: "sr-type", text: hit.type || "?" }),
        h("div", { class: "sr-body" }, [
          h("div", { class: "sr-name", text: hit.name || hit.id }),
          h("div", { class: "sr-detail", text: [hit.repo, hit.ref || hit.detail].filter(Boolean).join("  ·  ").slice(0, 90) })
        ])
      ]);
      item.addEventListener("click", () => { selectHit(hit); });
      resultsEl.appendChild(item);
    });
  }

  function selectHit(hit) {
    close();
    const view = TYPE_TO_VIEW[hit.type] || "overview";
    onNavigate(view, hit);
  }

  input.addEventListener("input", run);
  input.addEventListener("focus", () => { if (input.value) open(); });
  input.addEventListener("keydown", e => {
    const items = Array.from(resultsEl.querySelectorAll(".sr-item"));
    if (e.key === "ArrowDown") { e.preventDefault(); activeIdx = Math.min(activeIdx + 1, items.length - 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); activeIdx = Math.max(activeIdx - 1, 0); }
    else if (e.key === "Enter") { if (activeIdx >= 0 && current[activeIdx]) selectHit(current[activeIdx]); else if (current[0]) selectHit(current[0]); return; }
    else if (e.key === "Escape") { close(); input.blur(); return; }
    items.forEach((it, i) => it.classList.toggle("active", i === activeIdx));
    if (items[activeIdx]) items[activeIdx].scrollIntoView({ block: "nearest" });
  });

  // close on outside click
  document.addEventListener("click", e => { if (!e.target.closest(".search-wrap")) close(); });

  // global hotkey: "/" focuses search
  document.addEventListener("keydown", e => {
    if (e.key === "/" && document.activeElement !== input && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault(); input.focus();
    }
  });
}

/* ---------- register public symbols on the shared namespace ---------- */
Object.assign(window.RTX5, { initSearch });

})();
