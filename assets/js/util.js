/* ============================================================
   util.js — shared helpers (DOM, formatting, export, icons)
   Classic script (no ES modules) — registers symbols on window.RTX5.
   ============================================================ */
(function () {
  "use strict";

  window.RTX5 = window.RTX5 || {};

const AUDIT = window.__RTX5_AUDIT__ || {};

/* ---------- DOM helpers ---------- */
function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v);
  }
  if (!Array.isArray(children)) children = [children];
  for (const c of children) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
  return el;
}
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

/* ---------- escaping ---------- */
function esc(s) {
  if (s == null) return "";
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- number formatting ---------- */
function fmtNum(n) {
  if (n == null || isNaN(n)) return "—";
  return Number(n).toLocaleString("en-US");
}
function fmtCompact(n) {
  if (n == null || isNaN(n)) return "—";
  if (n >= 1000) return Number(n).toLocaleString("en-US");
  return String(n);
}

/* ---------- safe deep get ---------- */
function get(obj, path, fallback) {
  const parts = Array.isArray(path) ? path : path.split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return fallback;
    cur = cur[p];
  }
  return cur === undefined ? fallback : cur;
}

/* ---------- "No data" state ---------- */
function noData(msg = "No data found in audit", sub = "") {
  return h("div", { class: "no-data" }, [
    h("div", { class: "nd-icon", html: ICONS.inbox }),
    h("b", { text: msg }),
    sub ? h("div", { class: "muted", text: sub }) : null
  ]);
}

/* ---------- severity normalization ---------- */
function sevClass(s) {
  const v = String(s || "").toLowerCase();
  return "sev-" + v;
}
function sevRank(s) {
  const v = String(s || "").toLowerCase();
  return { blocker: 0, high: 0, major: 1, medium: 2, minor: 3, low: 3, info: 4, observation: 4 }[v] ?? 5;
}

/* ---------- method chip class ---------- */
function methodClass(m) {
  const v = String(m || "").toUpperCase();
  if (v.startsWith("GET")) return v.includes("UPGRADE") || v.includes("WS") ? "m-WS" : "m-GET";
  if (v.startsWith("POST")) return "m-POST";
  if (v.startsWith("PUT")) return "m-PUT";
  if (v.startsWith("PATCH")) return "m-PATCH";
  if (v.startsWith("DELETE")) return "m-DELETE";
  if (v.includes("WS") || v.includes("WEBSOCKET")) return "m-WS";
  return "m-default";
}

/* ---------- CSV / JSON export ---------- */
function downloadBlob(filename, content, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
}
function exportJSON(filename, obj) {
  downloadBlob(filename, JSON.stringify(obj, null, 2), "application/json");
}
function exportCSV(filename, rows) {
  if (!rows || !rows.length) { downloadBlob(filename, "", "text/csv"); return; }
  const cols = Array.from(rows.reduce((s, r) => { Object.keys(r).forEach(k => s.add(k)); return s; }, new Set()));
  const escCell = v => {
    if (v == null) return "";
    if (typeof v === "object") v = JSON.stringify(v);
    v = String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  const csv = [cols.join(","), ...rows.map(r => cols.map(c => escCell(r[c])).join(","))].join("\n");
  downloadBlob(filename, csv, "text/csv");
}

/* ---------- copy helper buttons ---------- */
function exportButtons(name, jsonObj, csvRows) {
  const wrap = h("div", { class: "ph-actions" });
  if (jsonObj !== undefined) {
    wrap.appendChild(h("button", { class: "btn", onClick: () => exportJSON(name + ".json", jsonObj) }, [
      h("span", { html: ICONS.download }), "JSON"
    ]));
  }
  if (csvRows && csvRows.length) {
    wrap.appendChild(h("button", { class: "btn", onClick: () => exportCSV(name + ".csv", csvRows) }, [
      h("span", { html: ICONS.download }), "CSV"
    ]));
  }
  return wrap;
}

/* ---------- sortable table builder ---------- */
/* columns: [{key,label,render?,sort?,noSort?,cls?}], rows: array of objects */
function buildTable(columns, rows, opts = {}) {
  const state = { sortKey: opts.sortKey || null, dir: opts.dir || 1 };
  const wrap = h("div", { class: "table-wrap" });
  const table = h("table", { class: "data" });
  const thead = h("thead");
  const headRow = h("tr");
  const tbody = h("tbody");

  function render() {
    let data = rows.slice();
    if (state.sortKey) {
      const col = columns.find(c => c.key === state.sortKey);
      data.sort((a, b) => {
        let va = col.sort ? col.sort(a) : a[state.sortKey];
        let vb = col.sort ? col.sort(b) : b[state.sortKey];
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * state.dir;
        return String(va ?? "").localeCompare(String(vb ?? "")) * state.dir;
      });
    }
    clear(tbody);
    data.forEach(row => {
      const tr = h("tr", row.__expand ? { class: "expandable" } : {});
      columns.forEach(col => {
        const td = h("td", { class: col.cls || "" });
        const v = col.render ? col.render(row) : row[col.key];
        if (v instanceof Node) td.appendChild(v);
        else td.innerHTML = v == null ? "" : String(v);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
      if (row.__expand) {
        const detailTr = h("tr", { class: "detail-row" });
        detailTr.style.display = "none";
        const detailTd = h("td", { colspan: columns.length });
        detailTd.appendChild(row.__expand());
        detailTr.appendChild(detailTd);
        tbody.appendChild(detailTr);
        tr.addEventListener("click", () => {
          detailTr.style.display = detailTr.style.display === "none" ? "" : "none";
        });
      }
    });
  }

  columns.forEach(col => {
    const th = h("th", { class: col.noSort ? "no-sort" : "" }, [col.label]);
    if (!col.noSort) {
      th.appendChild(h("span", { class: "sort-ind", text: "▲▼" }));
      th.addEventListener("click", () => {
        if (state.sortKey === col.key) state.dir *= -1;
        else { state.sortKey = col.key; state.dir = 1; }
        $$(".sort-ind", thead).forEach(s => s.textContent = "▲▼");
        const ind = th.querySelector(".sort-ind");
        if (ind) ind.textContent = state.dir === 1 ? "▲" : "▼";
        render();
      });
    }
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);
  table.appendChild(tbody);
  wrap.appendChild(table);
  render();
  return wrap;
}

/* ---------- inline icon set (Lucide-ish, MIT-style stroke icons) ---------- */
const ICONS = {
  overview: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>',
  broker: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>',
  shield: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  globe: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/></svg>',
  server: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/></svg>',
  api: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  socket: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h4l3 8 4-16 3 8h4"/></svg>',
  fix: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2-8 4 16 2-8h4"/><circle cx="12" cy="12" r="9" opacity="0.3"/></svg>',
  database: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>',
  queue: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1.5"/><circle cx="3.5" cy="12" r="1.5"/><circle cx="3.5" cy="18" r="1.5"/></svg>',
  graph: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="6" r="3"/><circle cx="19" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M7.5 7.5 10.5 16M16.5 7.5 13.5 16M8 6h8"/></svg>',
  layout: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
  lock: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  infra: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  alert: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  check: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  download: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  search: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  inbox: '<svg xmlns="http://www.w3.org/2000/svg" width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
  info: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  warn: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  zoomIn: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>',
  zoomOut: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/></svg>',
  fit: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>'
};

/* ---------- callout ---------- */
function callout(kind, html) {
  return h("div", { class: "callout " + kind }, [
    h("span", { html: ICONS[kind === "danger" ? "alert" : kind] || ICONS.info }),
    h("div", { html })
  ]);
}

/* ---------- chips / tags ---------- */
function chip(method) {
  return `<span class="chip ${methodClass(method)}">${esc(method)}</span>`;
}
function tag(text, kind = "") {
  return h("span", { class: "tag " + kind, text });
}
function tagsFrom(arr, kind = "") {
  const wrap = h("div", { class: "wrap-tags" });
  (arr || []).forEach(t => wrap.appendChild(tag(typeof t === "string" ? t : JSON.stringify(t), kind)));
  if (!arr || !arr.length) wrap.appendChild(h("span", { class: "dim", text: "—" }));
  return wrap;
}

/* ---------- register public symbols on the shared namespace ---------- */
Object.assign(window.RTX5, {
  AUDIT, h, $, $$, clear, esc, fmtNum, fmtCompact, get, noData,
  sevClass, sevRank, methodClass, downloadBlob, exportJSON, exportCSV,
  exportButtons, buildTable, ICONS, callout, chip, tag, tagsFrom
});

})();
