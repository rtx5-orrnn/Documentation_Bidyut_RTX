/* ============================================================
   graph.js — Cytoscape graph rendering (architecture + deps)
   Classic script (no ES modules) — depends on window.RTX5 (util.js).
   ============================================================ */
(function () {
  "use strict";

  window.RTX5 = window.RTX5 || {};
  const { h, ICONS } = window.RTX5;

const TIER_COLOR = {
  frontend: "#4c8dff",
  edge: "#2dd4bf",
  "broker-service": "#7b6cff",
  service: "#7b6cff",
  datastore: "#34d399",
  db: "#34d399",
  redis: "#fb923c",
  nats: "#f472b6",
  table: "#22577a",
  external: "#fbbf24",
  superadmin: "#f43f5e",
  default: "#76839b"
};

const PROTO_COLOR = {
  FIX: "#fbbf24", NATS: "#f472b6", Redis: "#fb923c", Postgres: "#34d399",
  WS: "#2dd4bf", REST: "#4c8dff", HTTPS: "#7b6cff", HTTP: "#7b6cff",
  SMTP: "#a78bfa", TCP: "#76839b", default: "#3a4a66"
};

function tierColor(t) { return TIER_COLOR[t] || TIER_COLOR.default; }
function protoColor(p) {
  if (!p) return PROTO_COLOR.default;
  const key = Object.keys(PROTO_COLOR).find(k => String(p).includes(k));
  return PROTO_COLOR[key] || PROTO_COLOR.default;
}

/* Build a cytoscape graph into hostEl. data = {nodes:[], edges:[]} with
   nodes:{id,label,tier|type,tech}, edges:{from,to,protocol|kind,purpose|detail,dangling?} */
function renderGraph(hostEl, data, opts = {}) {
  if (!window.cytoscape) { hostEl.innerHTML = '<div class="no-data"><b>Graph library unavailable</b><div class="muted">cytoscape.min.js failed to load</div></div>'; return; }
  const nodes = (data.nodes || []).map(n => ({
    data: {
      id: n.id,
      label: n.label || n.id,
      tier: n.tier || n.type || "default",
      tech: n.tech || "",
      detail: n.detail || n.tech || ""
    }
  }));
  const nodeIds = new Set(nodes.map(n => n.data.id));
  const edges = (data.edges || []).map((e, i) => {
    const from = e.from || e.source, to = e.to || e.target;
    return {
      data: {
        id: "e" + i, source: from, target: to,
        proto: e.protocol || e.kind || "",
        purpose: e.purpose || e.detail || "",
        dangling: !!e.dangling,
        color: e.dangling ? "#f43f5e" : protoColor(e.protocol || e.kind)
      }
    };
  }).filter(e => nodeIds.has(e.data.source) && nodeIds.has(e.data.target));

  const wrap = h("div", { class: opts.tall ? "graph-wrap tall" : "graph-wrap" });
  const cyEl = h("div", { class: "cy" });
  wrap.appendChild(cyEl);

  // Legend
  const tiers = Array.from(new Set(nodes.map(n => n.data.tier)));
  const legend = h("div", { class: "graph-legend" });
  tiers.forEach(t => legend.appendChild(h("div", { class: "lg-item" }, [
    h("span", { class: "lg-swatch", style: `background:${tierColor(t)}` }),
    t
  ])));
  if (edges.some(e => e.data.dangling)) {
    legend.appendChild(h("div", { class: "lg-item" }, [
      h("span", { class: "lg-swatch", style: "background:#f43f5e;border-radius:50%" }),
      "dangling edge"
    ]));
  }
  wrap.appendChild(legend);

  // Controls
  const controls = h("div", { class: "graph-controls" });
  const mkBtn = (icon, title, fn) => h("button", { class: "btn", title, onClick: fn }, [h("span", { html: icon })]);
  wrap.appendChild(controls);

  // Detail panel
  const detail = h("div", { class: "node-detail" });
  wrap.appendChild(detail);

  hostEl.appendChild(wrap);

  const cy = window.cytoscape({
    container: cyEl,
    elements: { nodes, edges },
    wheelSensitivity: 0.22,
    minZoom: 0.15, maxZoom: 3.2,
    style: [
      { selector: "node", style: {
        "background-color": ele => tierColor(ele.data("tier")),
        "label": "data(label)",
        "color": "#e9edf5",
        "font-size": 10,
        "font-family": "Inter, sans-serif",
        "font-weight": 600,
        "text-wrap": "wrap",
        "text-max-width": 110,
        "text-valign": "bottom",
        "text-margin-y": 5,
        "width": 30, "height": 30,
        "border-width": 2,
        "border-color": ele => tierColor(ele.data("tier")),
        "border-opacity": 0.5,
        "transition-property": "background-color, border-width, width, height",
        "transition-duration": "150ms"
      }},
      { selector: "node:selected", style: {
        "border-width": 4, "border-color": "#fff", "width": 38, "height": 38, "z-index": 99
      }},
      { selector: "node.faded", style: { "opacity": 0.18 } },
      { selector: "node.highlight", style: { "border-width": 4, "border-color": "#fff" } },
      { selector: "edge", style: {
        "width": ele => ele.data("dangling") ? 2.5 : 1.6,
        "line-color": "data(color)",
        "target-arrow-color": "data(color)",
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.8,
        "curve-style": "bezier",
        "opacity": 0.55,
        "line-style": ele => ele.data("dangling") ? "dashed" : "solid",
        "transition-property": "opacity, width",
        "transition-duration": "150ms"
      }},
      { selector: "edge.faded", style: { "opacity": 0.05 } },
      { selector: "edge.highlight", style: { "opacity": 0.95, "width": 3 } }
    ],
    layout: layoutFor(opts.layout, nodes.length)
  });

  controls.appendChild(mkBtn(ICONS.zoomIn, "Zoom in", () => cy.zoom({ level: cy.zoom() * 1.3, renderedPosition: { x: cyEl.clientWidth / 2, y: cyEl.clientHeight / 2 } })));
  controls.appendChild(mkBtn(ICONS.zoomOut, "Zoom out", () => cy.zoom({ level: cy.zoom() / 1.3, renderedPosition: { x: cyEl.clientWidth / 2, y: cyEl.clientHeight / 2 } })));
  controls.appendChild(mkBtn(ICONS.fit, "Fit", () => cy.fit(undefined, 40)));

  function showNode(node) {
    const d = node.data();
    const conns = node.connectedEdges().map(e => {
      const other = e.source().id() === d.id ? e.target() : e.source();
      const dir = e.source().id() === d.id ? "→" : "←";
      return { dir, label: other.data("label"), proto: e.data("proto"), purpose: e.data("purpose"), dangling: e.data("dangling") };
    });
    detail.innerHTML = "";
    detail.appendChild(h("span", { class: "nd-close", text: "✕", onClick: () => { detail.classList.remove("open"); cy.elements().removeClass("faded highlight"); } }));
    detail.appendChild(h("div", { class: "nd-tier", text: d.tier }));
    detail.appendChild(h("h4", { text: d.label }));
    if (d.tech) detail.appendChild(h("p", { text: d.tech }));
    if (conns.length) {
      const ul = h("ul");
      conns.slice(0, 14).forEach(c => ul.appendChild(h("li", {}, [
        h("b", { text: c.dir + " " + c.label }),
        c.proto ? document.createTextNode("  [" + c.proto + "]") : null,
        c.dangling ? h("span", { style: "color:#f43f5e", text: "  ⚠ dangling" }) : null
      ])));
      detail.appendChild(ul);
    }
    detail.classList.add("open");
    cy.elements().addClass("faded");
    node.removeClass("faded").addClass("highlight");
    node.neighborhood().removeClass("faded");
    node.connectedEdges().removeClass("faded").addClass("highlight");
  }

  cy.on("tap", "node", evt => showNode(evt.target));
  cy.on("tap", evt => { if (evt.target === cy) { detail.classList.remove("open"); cy.elements().removeClass("faded highlight"); } });

  // Fit after layout settles
  cy.ready(() => setTimeout(() => cy.fit(undefined, 40), 60));
  return cy;
}

function layoutFor(name, n) {
  if (name === "cose" || (!name && n > 30)) {
    return { name: "cose", animate: false, nodeRepulsion: 9000, idealEdgeLength: 95, edgeElasticity: 120, gravity: 0.5, numIter: 1200, padding: 40, randomize: true, componentSpacing: 120 };
  }
  if (name === "concentric") {
    return { name: "concentric", concentric: n => n.degree(), levelWidth: () => 2, minNodeSpacing: 50, padding: 40, animate: false };
  }
  if (name === "breadthfirst") {
    return { name: "breadthfirst", directed: true, spacingFactor: 1.3, padding: 40, animate: false };
  }
  return { name: "cose", animate: false, nodeRepulsion: 8000, idealEdgeLength: 90, numIter: 1000, padding: 40, randomize: true };
}

/* ---------- register public symbols on the shared namespace ---------- */
Object.assign(window.RTX5, { renderGraph, tierColor });

})();
