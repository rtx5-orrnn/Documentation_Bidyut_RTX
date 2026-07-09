/* ============================================================
   views.js — section renderers. Every view reads from AUDIT
   (window.__RTX5_AUDIT__). No hardcoded audit values.
   Classic script (no ES modules) — depends on window.RTX5 (util.js, graph.js).
   ============================================================ */
(function () {
  "use strict";

  window.RTX5 = window.RTX5 || {};
  const {
    AUDIT, h, $, $$, clear, esc, fmtNum, get, noData, sevClass, sevRank,
    methodClass, chip, tag, tagsFrom, buildTable, exportButtons, callout, ICONS,
    exportJSON, exportCSV, downloadBlob, renderGraph
  } = window.RTX5;

let chartRegistry = [];
function destroyCharts() { chartRegistry.forEach(c => { try { c.destroy(); } catch (e) {} }); chartRegistry = []; }

/* utility for view header */
function viewHead(title, subtitle, actions) {
  const head = h("div", { class: "view-head" }, [
    h("div", { class: "vh-text" }, [h("h1", { text: title }), subtitle ? h("p", { text: subtitle }) : null])
  ]);
  if (actions) { const a = h("div", { class: "vh-actions" }); (Array.isArray(actions) ? actions : [actions]).forEach(x => a.appendChild(x)); head.appendChild(a); }
  return head;
}
function panel(title, sub, body, actions) {
  const p = h("div", { class: "panel" });
  const head = h("div", { class: "panel-head" }, [h("h2", { text: title })]);
  if (sub) head.appendChild(h("span", { class: "ph-sub", text: sub }));
  if (actions) head.appendChild(actions);
  p.appendChild(head);
  const b = h("div", { class: "panel-body" });
  if (body instanceof Node) b.appendChild(body); else b.innerHTML = body || "";
  p.appendChild(b);
  return p;
}
function flushPanel(title, sub, body, actions) {
  const p = panel(title, sub, h("div"), actions);
  const b = $(".panel-body", p); b.className = "panel-body flush";
  clear(b); if (body instanceof Node) b.appendChild(body); else b.innerHTML = body || "";
  return p;
}

/* ============================================================
   1. EXECUTIVE OVERVIEW
   ============================================================ */
function statCard(value, label, icon, note) {
  return h("div", { class: "stat-card" }, [
    h("div", { class: "sc-icon", html: icon }),
    h("div", { class: "sc-value", text: fmtNum(value) }),
    h("div", { class: "sc-label", text: label }),
    note ? h("div", { class: "sc-note", text: note }) : null
  ]);
}

function renderOverview(root) {
  const m = AUDIT.metrics;
  if (!m) { root.appendChild(noData()); return; }
  const o = m.overview || {};
  root.appendChild(viewHead("Executive Overview",
    "RTX5 multi-broker trading platform — static audit aggregate. " + (get(m, "$meta.generatedAt", "")),
    exportButtonsEl("metrics", m)));

  // Derive counts from data (no hardcoded literals).
  const countOf = key => { const c = get(m, "counts", []).find(c => c.key === key); return c ? c.value : null; };
  const reposInScope = countOf("repositoriesInScope");
  const gatewayRoutes = (o.apisGatewayCodeRoutes != null ? o.apisGatewayCodeRoutes : countOf("gatewayApiRoutes"));
  // NATS: prefer the live subjects array so this card agrees with the sidebar badge.
  const natsSubjArr = (get(AUDIT, "backendBrokerRedisNatsQueues.nats.subjects", []) || []);
  const natsTotal = natsSubjArr.length || o.natsSubjects;
  const natsUnique = new Set(natsSubjArr.map(s => (s && (s.subject || s.name)) || (typeof s === "string" ? s : JSON.stringify(s)))).size;
  const natsLabel = (natsSubjArr.length && natsUnique !== natsTotal)
    ? `${natsTotal} NATS subjects (${natsUnique} unique)`
    : `${natsTotal} NATS subjects`;

  // Scope note
  root.appendChild(callout("info",
    `<b>Scope:</b> ${esc(reposInScope != null ? String(reposInScope) : (o.repositories != null ? String(o.repositories) : "—"))} in-scope repositories (SuperAdmin counted separately, out of review scope per project memory). All counts trace to audit files; no fabrication.`));

  const ico = ICONS;
  const cards = [
    ["repositories", "Repositories", ico.layout, o.repositoriesNote],
    ["services", "Backend Services", ico.server, "Composable runtime services (in scope)"],
    ["databases", "Databases", ico.database, "Logical Postgres DBs (in scope)"],
    ["tables", "DB Tables", ico.database, "CREATE TABLE statements"],
    ["apis", "REST APIs", ico.api, gatewayRoutes != null ? "Gateway code routes (" + gatewayRoutes + ")" : "Gateway code routes"],
    ["websockets", "WebSocket Endpoints", ico.socket, "True WS upgrade surfaces"],
    ["grpcServices", "gRPC Services", ico.graph, "None found in scope"],
    ["fixConnections", "FIX Connections", ico.fix, "FIX 4.4 sessions"],
    ["redisInstances", "Redis / Dragonfly", ico.queue, "Cache/KV/ZSET (no pub/sub)"],
    ["dockerContainers", "Docker Containers", ico.infra, "Production compose services"],
    ["messageQueues", "Message Bus", ico.queue, natsLabel],
    ["backgroundWorkers", "Background Workers", ico.server, "Goroutine/ticker loops"]
  ];
  const grid = h("div", { class: "stat-grid" });
  cards.forEach(([k, label, icon, note]) => grid.appendChild(statCard(o[k], label, icon, note)));
  root.appendChild(grid);

  // Charts
  const chartPanel = h("div", { class: "chart-grid" });
  chartPanel.appendChild(chartCard("Lines of Code per Repository", "loc-chart"));
  chartPanel.appendChild(chartCard("APIs / Routes by Surface", "api-chart"));
  chartPanel.appendChild(chartCard("Security Observations by Severity", "sev-chart"));
  chartPanel.appendChild(chartCard("Backend Languages (files)", "lang-chart"));
  root.appendChild(chartPanel);

  // Complexity indicators
  if (m.complexityIndicators && m.complexityIndicators.length) {
    const list = h("div");
    m.complexityIndicators.forEach(ci => {
      list.appendChild(h("div", { class: "kv-item", style: "margin-bottom:10px" }, [
        h("div", { style: "display:flex;align-items:center;gap:10px;margin-bottom:6px" }, [
          h("span", { class: "sev " + sevClass(ci.severity), text: ci.severity }),
          h("b", { text: ci.indicator, style: "font-size:13.5px" })
        ]),
        h("div", { class: "muted", style: "font-size:12.5px", text: ci.detail }),
        ci.source ? h("div", { class: "dim", style: "font-size:11px;margin-top:5px;font-family:var(--mono)", text: ci.source }) : null
      ]));
    });
    root.appendChild(panel("Architecture Complexity Indicators", m.complexityIndicators.length + " findings", list));
  }

  // draw charts after DOM attach
  requestAnimationFrame(() => drawOverviewCharts(m));
}

function exportButtonsEl(name, obj) {
  return h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON(name + ".json", obj)) }, [
    h("span", { html: ICONS.download }), "Export JSON"
  ]);
}
function chartCard(title, canvasId) {
  return h("div", { class: "panel" }, [
    h("div", { class: "panel-head" }, [h("h2", { text: title })]),
    h("div", { class: "panel-body" }, [h("div", { class: "chart-box" }, [h("canvas", { id: canvasId })])])
  ]);
}

function drawOverviewCharts(m) {
  if (!window.Chart) return;
  destroyCharts();
  const C = window.Chart;
  C.defaults.color = "#aeb9cc";
  C.defaults.font.family = "Inter, sans-serif";
  C.defaults.borderColor = "rgba(255,255,255,.05)";
  const grid = { color: "rgba(255,255,255,.04)" };

  // LOC per repo
  const repos = (m.perRepo || []).filter(r => r.loc);
  const locEl = document.getElementById("loc-chart");
  if (locEl && repos.length) {
    chartRegistry.push(new C(locEl, {
      type: "bar",
      data: {
        labels: repos.map(r => r.repo.replace(/^ORRNN-RTX5-|^rtx5-broker-|^RTX-5-/, "")),
        datasets: [{
          label: "LOC", data: repos.map(r => r.loc),
          backgroundColor: repos.map(r => r.inScope ? "rgba(76,141,255,.75)" : "rgba(244,63,94,.6)"),
          borderRadius: 6, borderWidth: 0
        }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: ctx => repos[ctx.dataIndex].inScope ? "in scope" : "OUT OF SCOPE" } } }, scales: { x: { grid: { display: false } }, y: { grid, ticks: { callback: v => v >= 1000 ? (v / 1000) + "k" : v } } } }
    }));
  }

  // APIs by surface
  const counts = m.overview || {};
  const apiEl = document.getElementById("api-chart");
  if (apiEl) {
    const labels = ["Gateway code", "Gateway swagger", "Manager swagger", "Manager backend", "Bridge swagger"];
    const vals = [counts.apisGatewayCodeRoutes, counts.apisGatewaySwaggerOperations, counts.apisManagerSwaggerPaths, counts.apisManagerBackendSwaggerPaths, counts.apisBridgeSwaggerPaths];
    chartRegistry.push(new C(apiEl, {
      type: "bar",
      data: { labels, datasets: [{ label: "Routes / paths", data: vals, backgroundColor: ["#4c8dff", "#7b6cff", "#fbbf24", "#fb923c", "#2dd4bf"], borderRadius: 6 }] },
      options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid }, y: { grid: { display: false } } } }
    }));
  }

  // Severity donut
  const sec = AUDIT.securityObservations;
  const sevEl = document.getElementById("sev-chart");
  if (sevEl && sec && sec.bySeverity) {
    const bs = sec.bySeverity;
    chartRegistry.push(new C(sevEl, {
      type: "doughnut",
      data: { labels: ["Blocker", "Major", "Minor"], datasets: [{ data: [bs.blocker, bs.major, bs.minor], backgroundColor: ["#f43f5e", "#fb923c", "#fbbf24"], borderColor: "#0e131e", borderWidth: 3 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom" } } }
    }));
  }

  // Languages
  const be = repos.find(r => r.repo === "ORRNN-RTX5-Broker-Backend");
  const langEl = document.getElementById("lang-chart");
  if (langEl && be && be.languages) {
    const langs = Object.entries(be.languages).filter(([k]) => !/other/i.test(k));
    chartRegistry.push(new C(langEl, {
      type: "polarArea",
      data: { labels: langs.map(([k]) => k), datasets: [{ data: langs.map(([, v]) => v.files), backgroundColor: ["rgba(0,173,216,.7)", "rgba(52,211,153,.7)", "rgba(255,211,67,.7)", "rgba(118,131,155,.7)", "rgba(247,223,30,.7)", "rgba(222,165,132,.7)", "rgba(76,141,255,.7)"] }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "right", labels: { boxWidth: 12, font: { size: 11 } } } }, scales: { r: { grid, ticks: { display: false } } } }
    }));
  }
}

/* ============================================================
   2/3/4 ARCHITECTURE GRAPHS
   ============================================================ */
function renderArchBroker(root) { archGraph(root, "broker", "Broker Architecture", "Frontend → Cloudflare → nginx → broker services → datastores → LP/MT5/external. Click any node for connections."); }
function renderArchSuperadmin(root) { archGraph(root, "superadmin", "Super Admin Architecture", "SuperAdmin control plane (:8102 Go + :9000 Node license server) and its tight shared-DB coupling to broker runtime. Click a node for detail."); }
function renderArchGlobal(root) {
  const arch = AUDIT.architecture;
  if (!arch || !arch.global) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Global System Architecture",
    "The full platform map across all tiers, with protocols on edges. Use the flow tabs for auth / websocket / request / data sequences."));

  // Integration Reality — code-integrated truth ledger (rendered at the TOP, graceful if missing).
  renderIntegrationTruth(root);

  const g = arch.global;
  const host = h("div");
  root.appendChild(flushPanel("System Map", `${(g.nodes||[]).length} nodes · ${(g.edges||[]).length} edges`, host, archExport("architecture-global", g)));
  requestAnimationFrame(() => renderGraph(host, g, { layout: "cose", tall: true }));

  // Flow tabs
  if (g.flows) {
    const flowPanel = h("div", { class: "panel" });
    flowPanel.appendChild(h("div", { class: "panel-head" }, [h("h2", { text: "System Flows" })]));
    const fb = h("div", { class: "panel-body" });
    const tabs = h("div", { class: "flow-tabs" });
    const stepsHost = h("div");
    const flowKeys = Object.keys(g.flows);
    const labels = { auth: "Authentication", websocket: "WebSocket", request: "Request Routing", data: "Data Flow" };
    flowKeys.forEach((k, i) => {
      const btn = h("button", { class: i === 0 ? "active" : "", text: labels[k] || k, onClick: () => {
        $$(".flow-tabs button", flowPanel).forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        renderFlow(stepsHost, g.flows[k]);
      }});
      tabs.appendChild(btn);
    });
    fb.appendChild(tabs); fb.appendChild(stepsHost);
    flowPanel.appendChild(fb);
    root.appendChild(flowPanel);
    renderFlow(stepsHost, g.flows[flowKeys[0]]);
  }
}
function renderFlow(host, steps) {
  clear(host);
  const wrap = h("div", { class: "flow-steps" });
  (steps || []).forEach(s => wrap.appendChild(h("div", { class: "flow-step", text: String(s).replace(/^\d+[a-z]?\.\s*/, "") })));
  host.appendChild(wrap);
}

/* ------------------------------------------------------------
   Integration Reality — code-integrated truth ledger.
   Reads AUDIT.integrationTruth (per-claim ledger reconciling the
   architecture/dependency models against the code-evidence verify files).
   Compact table: name · colored status badge · gating flag/default · evidence.
   Status → badge colour:
     active  → green   dark    → amber
     compat  → accent(blue)    removed/absent/planned → muted(grey)
   Graceful no-op if integrationTruth is missing/empty.
   ------------------------------------------------------------ */
const ITRUTH_STATUS = {
  active:  { kind: "green",  label: "active" },
  dark:    { kind: "amber",  label: "dark" },
  compat:  { kind: "accent", label: "compat" },
  removed: { kind: "muted",  label: "removed" },
  absent:  { kind: "muted",  label: "removed" },
  planned: { kind: "muted",  label: "removed" }
};
function itruthBadge(status) {
  const key = String(status || "").toLowerCase();
  const meta = ITRUTH_STATUS[key] || { kind: "muted", label: key || "—" };
  return h("span", { class: "tag " + meta.kind, text: meta.label });
}
function itruthEvidence(item) {
  const ev = Array.isArray(item.evidence) ? item.evidence : (item.evidence ? [item.evidence] : []);
  if (!ev.length) return h("span", { class: "dim", text: "—" });
  const wrap = h("div", { class: "wrap-tags" });
  ev.forEach(e => wrap.appendChild(h("code", { class: "mono", style: "font-size:10.5px;display:inline-block;margin:2px 4px 2px 0", text: String(e) })));
  return wrap;
}
function renderIntegrationTruth(root) {
  const it = AUDIT.integrationTruth;
  if (!it) return;
  const items = Array.isArray(it.items) ? it.items
    : (Array.isArray(it) ? it : null);
  if (!items || !items.length) return;

  const cols = [
    { key: "name", label: "Integration / Claim", render: r => h("b", { style: "font-size:12.5px", text: r.name || r.claim || r.id || "—" }) },
    { key: "status", label: "Status", render: r => itruthBadge(r.status), sort: r => String(r.status || "").toLowerCase() },
    { key: "gating", label: "Gating Flag / Default", render: r => {
        const flag = r.gatingFlag || r.flag || "—";
        const def = r.defaultState || r.default || "";
        const cell = h("div");
        cell.appendChild(h("div", { class: "mono", style: "font-size:11px", text: flag }));
        if (def) cell.appendChild(h("div", { class: "muted", style: "font-size:11px;margin-top:3px", text: def }));
        return cell;
      } },
    { key: "evidence", label: "Evidence (file:line)", render: r => itruthEvidence(r) }
  ];

  const counts = items.reduce((acc, r) => {
    const k = (ITRUTH_STATUS[String(r.status || "").toLowerCase()] || {}).label || "other";
    acc[k] = (acc[k] || 0) + 1; return acc;
  }, {});
  const sub = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(" · ");

  const body = h("div");
  body.appendChild(buildTable(cols, items, { sortKey: "status" }));
  body.appendChild(h("div", { class: "muted", style: "font-size:11.5px;margin-top:12px;padding:0 2px",
    text: "Reflects code-integrated reality — items only in .md/.env are excluded or labeled." }));

  root.appendChild(flushPanel("Integration Reality", sub, body,
    exportButtons("integration-truth", it, items)));
}
function archExport(name, g) {
  return h("div", { class: "ph-actions" }, [
    h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON(name + ".json", g)) }, [h("span", { html: ICONS.download }), "JSON"])
  ]);
}
function archGraph(root, key, title, sub) {
  const arch = AUDIT.architecture;
  if (!arch || !arch[key]) { root.appendChild(viewHead(title, sub)); root.appendChild(noData()); return; }
  root.appendChild(viewHead(title, sub));
  const g = arch[key];
  const host = h("div");
  root.appendChild(flushPanel(title, `${(g.nodes||[]).length} nodes · ${(g.edges||[]).length} edges`, host, archExport("architecture-" + key, g)));
  requestAnimationFrame(() => renderGraph(host, g, { layout: "cose", tall: true }));
}

/* ============================================================
   5. BACKEND SERVICES
   ============================================================ */
function renderServices(root) {
  const s = AUDIT.backendBrokerServices;
  if (!s || !s.services) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Backend Services", `${s.services.length} services in ORRNN-RTX5-Broker-Backend monorepo`,
    h("div", { class: "vh-actions" }, [
      h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("backend-services.json", s)) }, [h("span", { html: ICONS.download }), "Export JSON"])
    ])));

  const langDot = lang => {
    const l = String(lang || "").toLowerCase();
    if (l.includes("go")) return "go"; if (l.includes("rust")) return "rust";
    if (l.includes("python")) return "python"; if (l.includes("node")) return "node"; return "js";
  };
  const grid = h("div", { class: "card-grid" });
  s.services.forEach(svc => {
    const ports = (svc.listensOn || []).map(p => p.port + (p.protocol ? " (" + p.protocol + ")" : "")).join(", ") || "—";
    const card = h("div", { class: "info-card" }, [
      h("h3", {}, [h("span", { class: "dot " + langDot(svc.language) }), svc.name]),
      h("p", { class: "ic-purpose", text: svc.purpose }),
      row("Language", svc.language + (svc.goVersion ? " " + svc.goVersion : svc.rustToolchain ? " (" + svc.rustToolchain + ")" : "")),
      row("Framework", svc.framework),
      row("Ports", ports),
      row("Module", svc.module),
      h("div", { style: "margin-top:10px" }, [tagsFrom(svc.protocols, "accent")]),
      svc.notes ? h("div", { class: "dim", style: "font-size:11px;margin-top:9px", text: svc.notes }) : null
    ]);
    grid.appendChild(card);
  });
  root.appendChild(grid);

  // External deps + internal deps
  if (s.externalDeps) {
    const cols = [
      { key: "system", label: "External System" },
      { key: "type", label: "Type" },
      { key: "role", label: "Role" },
      { key: "consumedBy", label: "Consumed By", render: r => r.consumedBy || "—" },
      { key: "endpoints", label: "Endpoints", render: r => h("span", { class: "mono", style: "font-size:11px", text: (r.endpoints || []).join("; ") }) }
    ];
    root.appendChild(flushPanel("External Dependencies", s.externalDeps.length + " systems",
      buildTable(cols, s.externalDeps, { sortKey: "system" }),
      exportButtons("external-deps", s.externalDeps, s.externalDeps)));
  }

  // Ports table
  if (s.ports) {
    const cols = [
      { key: "port", label: "Port", sort: r => Number(r.port) },
      { key: "service", label: "Service" },
      { key: "protocol", label: "Protocol" },
      { key: "exposure", label: "Exposure" }
    ];
    root.appendChild(flushPanel("Port Map", s.ports.length + " ports", buildTable(cols, s.ports, { sortKey: "port" }), exportButtons("ports", s.ports, s.ports)));
  }

  // Env var groups
  if (s.env) {
    const envGroups = Object.entries(s.env).filter(([k]) => k !== "_note");
    const kvGrid = h("div", { class: "kv-grid" });
    envGroups.forEach(([grp, keys]) => {
      if (!Array.isArray(keys)) return;
      kvGrid.appendChild(h("div", { class: "kv-item" }, [
        h("div", { class: "kvi-k", text: grp }),
        h("div", { class: "kvi-v wrap-tags" }, keys.map(k => tag(k, /jwt|secret|password|key|token/i.test(k) ? "amber" : "")))
      ]));
    });
    root.appendChild(panel("Environment Variables (names only — values redacted)", envGroups.length + " groups", kvGrid));
  }
}
function row(k, v) { return h("div", { class: "ic-row" }, [h("span", { class: "k", text: k }), h("span", { class: "v", text: v || "—" })]); }

/* ============================================================
   6. API EXPLORER
   ============================================================ */
function renderApiExplorer(root) {
  const api = AUDIT.backendBrokerApi;
  if (!api || !api.apis) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("API Explorer", `${api.apis.length} documented gateway + satellite routes. ${get(api,"swaggerVsCodeDrift.summary","")}`,
    h("div", { class: "vh-actions" }, [
      h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("apis.json", api.apis)) }, [h("span", { html: ICONS.download }), "JSON"]),
      h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportCSV("apis.csv", api.apis.map(a => ({ method: a.method, path: a.path, authType: a.authType, authz: a.authz, ownerService: a.ownerService, summary: a.summary, sourceFile: a.sourceFile })))) }, [h("span", { html: ICONS.download }), "CSV"])
    ])));

  // Drift callout
  if (api.swaggerVsCodeDrift) {
    root.appendChild(callout("warn",
      `<b>Swagger ↔ code drift:</b> Gateway registers <b>${api.swaggerVsCodeDrift.gatewayCodeRoutes}</b> routes but swagger documents <b>${api.swaggerVsCodeDrift.gatewaySwaggerOperations}</b> operations. ${esc(get(api,"rateLimiting.DRIFT",""))}`));
  }

  const services = Array.from(new Set(api.apis.map(a => a.ownerService).filter(Boolean))).sort();
  const methods = Array.from(new Set(api.apis.map(a => String(a.method).split(" ")[0]))).sort();

  const toolbar = h("div", { class: "toolbar" });
  const searchInp = h("input", { type: "text", placeholder: "Search path / summary / table…" });
  const methodSel = h("select", {}, [h("option", { value: "", text: "All methods" }), ...methods.map(m => h("option", { value: m, text: m }))]);
  const svcSel = h("select", {}, [h("option", { value: "", text: "All services" }), ...services.map(s => h("option", { value: s, text: s }))]);
  const count = h("span", { class: "filter-count" });
  toolbar.append(searchInp, methodSel, svcSel, count);
  root.appendChild(toolbar);

  const tableHost = h("div");
  root.appendChild(h("div", { class: "panel" }, [h("div", { class: "panel-body flush" }, [tableHost])]));

  function detailPane(a) {
    const dl = h("dl");
    const add = (k, v) => { if (v == null || v === "") return; dl.append(h("dt", { text: k }), h("dd", v instanceof Node ? [v] : { html: typeof v === "string" ? v : esc(JSON.stringify(v)) })); };
    add("Summary", esc(a.summary));
    add("Request", `<code>${esc(a.requestSchema || "—")}</code>`);
    add("Response", `<code>${esc(a.responseSchema || "—")}</code>`);
    add("Auth type", esc(a.authType));
    add("Authorization", esc(a.authz));
    add("Rate limiting", esc(a.rateLimiting));
    add("Owner service", esc(a.ownerService));
    add("Source(s)", Array.isArray(a.sources) && a.sources.length ? tagsFrom(a.sources, "purple") : "—");
    add("Tables touched", a.tablesTouched && a.tablesTouched.length ? tagsFrom(a.tablesTouched, "cyan") : "—");
    add("In swagger", a.definedInSwagger === false ? '<span style="color:var(--orange)">✗ undocumented</span>' : "✓ yes");
    add("Source", `<code>${esc(a.sourceFile || "—")}</code>`);
    return h("div", { class: "detail-pane" }, [dl]);
  }

  function refresh() {
    const q = searchInp.value.toLowerCase();
    const mf = methodSel.value, sf = svcSel.value;
    const filtered = api.apis.filter(a => {
      if (mf && !String(a.method).startsWith(mf)) return false;
      if (sf && a.ownerService !== sf) return false;
      if (q && !(`${a.path} ${a.summary} ${(a.tablesTouched||[]).join(" ")} ${a.ownerService}`.toLowerCase().includes(q))) return false;
      return true;
    }).map(a => ({ ...a, __expand: () => detailPane(a) }));
    count.textContent = `${filtered.length} of ${api.apis.length} routes`;
    const cols = [
      { key: "method", label: "Method", render: r => h("span", { class: "chip " + methodClass(r.method), text: String(r.method).split(" ")[0] }), sort: r => r.method },
      { key: "path", label: "Path", render: r => h("span", { class: "mono", text: r.path }) },
      { key: "authz", label: "Authz", render: r => r.authz ? tag(r.authz, r.authz.includes("admin") ? "red" : r.authz === "public" ? "green" : "accent") : "—" },
      { key: "ownerService", label: "Service", render: r => h("span", { class: "badge-soft", text: r.ownerService || "—" }) },
      { key: "definedInSwagger", label: "Swagger", render: r => r.definedInSwagger === false ? tag("undocumented", "amber") : tag("documented", "green") },
      { key: "summary", label: "Summary", render: r => h("span", { class: "muted", text: r.summary }) }
    ];
    clear(tableHost);
    tableHost.appendChild(buildTable(cols, filtered, { sortKey: "path" }));
  }
  [searchInp, methodSel, svcSel].forEach(el => el.addEventListener("input", refresh));
  refresh();

  // Satellite routes summary
  if (api.satelliteServiceRoutes) {
    const items = Object.entries(api.satelliteServiceRoutes).filter(([k]) => k !== "note");
    const kv = h("div", { class: "kv-grid" });
    items.forEach(([svc, info]) => {
      const text = typeof info === "string" ? info : (info.routesSummary || info.summary || JSON.stringify(info));
      kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: svc }), h("div", { class: "kvi-v", text: text })]));
    });
    root.appendChild(panel("Satellite Service Routes", items.length + " services (summary-level)", kv));
  }
}

/* ============================================================
   7. WEBSOCKET EXPLORER
   ============================================================ */
function renderWebsockets(root) {
  const ws = AUDIT.backendBrokerWebsocket;
  if (!ws || !ws.sockets) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("WebSocket Explorer", `${ws.sockets.length} server-side WS surfaces across the broker backend`,
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("websockets.json", ws)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  ws.sockets.forEach(s => {
    const body = h("div");
    const dl = h("dl", { class: "" });
    const grid = h("div", { class: "kv-grid", style: "margin-bottom:12px" });
    const add = (k, v) => grid.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: k }), h("div", { class: "kvi-v", html: v })]));
    add("Endpoint", `<code class="mono">${esc(s.endpoint)}</code>`);
    add("Method", esc(s.method));
    add("Owner", esc(s.ownerService));
    add("Auth on connect", esc(s.authOnConnect));
    add("Origin check", esc(s.originCheck));
    if (s.authzModel) add("Authorization", esc(s.authzModel));
    add("Heartbeat", esc(s.reconnectHeartbeat));
    body.appendChild(grid);
    body.appendChild(h("div", { class: "dim", style: "font-size:11px;font-family:var(--mono)", text: s.sourceFile }));
    const head = h("div", { class: "panel-head" }, [
      h("span", { class: "chip m-WS", text: "WS" }),
      h("h2", { text: s.id }),
      h("span", { class: "ph-sub mono", text: s.endpoint })
    ]);
    const p = h("div", { class: "panel" }, [head, h("div", { class: "panel-body" }, [body])]);
    root.appendChild(p);
  });

  // Events
  if (ws.events && ws.events.length) {
    const cols = [
      { key: "socket", label: "Socket", render: r => h("span", { class: "badge-soft", text: r.socket || r.owner || "—" }) },
      { key: "event", label: "Event", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.eventName || r.event || r.name || r.channel || "—" }) },
      { key: "direction", label: "Dir", render: r => r.direction || "—" },
      { key: "payload", label: "Payload", render: r => h("span", { class: "muted", style: "font-size:11.5px", text: typeof (r.payloadShape || r.payload) === "string" ? (r.payloadShape || r.payload) : JSON.stringify(r.payloadShape || r.payload || r.fields || "—") }) },
      { key: "producer", label: "Producer / Source", render: r => h("span", { class: "muted", text: r.producerSource || r.producer || r.source || r.natsSubject || "—" }) },
      { key: "purpose", label: "Purpose", render: r => h("span", { class: "muted", text: r.purpose || r.consumer || r.consumers || "—" }) }
    ];
    root.appendChild(flushPanel("WebSocket Events", ws.events.length + " events", buildTable(cols, ws.events), exportButtons("ws-events", ws.events, ws.events)));
  }
  // NATS relation
  if (ws.natsRelation) {
    root.appendChild(panel("NATS ↔ WebSocket Relation", "", h("div", { class: "muted", text: ws.natsRelation.summary || "" })));
  }
}

/* ============================================================
   8. FIX / FEEDS / gRPC
   ============================================================ */
function renderFix(root) {
  const f = AUDIT.backendBrokerFixFeed;
  if (!f) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("FIX / Feeds / gRPC", f.summary || "FIX sessions, feed precedence, message types and order/market-data flows",
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("fix-feed.json", f)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  // gRPC callout
  root.appendChild(callout("info", `<b>gRPC:</b> ${esc(f.grpcNote || "No gRPC found in scope.")} (count: ${(f.grpc||[]).length})`));

  // Feature flag matrix
  if (f.featureFlagsDefaultState) {
    const kv = h("div", { class: "kv-grid" });
    Object.entries(f.featureFlagsDefaultState).forEach(([k, v]) => {
      const off = /false|off|disabled|central/i.test(String(v));
      kv.appendChild(h("div", { class: "kv-item" }, [
        h("div", { class: "kvi-k", text: k }),
        h("div", { class: "kvi-v" }, [tag(String(v), off ? "muted" : "green")])
      ]));
    });
    root.appendChild(panel("Feature-Flag Default State", "", kv));
  }

  // FIX sessions
  if (f.fixSessions) {
    const sessHost = (s) => {
      const host = s.socketConnectHost || s.socketAcceptHost || s.host || s.endpoint || s.target;
      const port = s.socketConnectPort || s.socketAcceptPort || s.port;
      if (host && port) return host + ":" + port;
      return host || (port ? ":" + port : "—");
    };
    function fixDetail(s) {
      const dl = h("dl");
      const add = (k, v) => { if (v == null || v === "") return; dl.append(h("dt", { text: k }), h("dd", { html: typeof v === "string" ? esc(v) : esc(JSON.stringify(v)) })); };
      add("FIX version", s.fixVersion); add("SenderCompID", s.senderCompID); add("TargetCompID", s.targetCompID);
      add("Endpoint", sessHost(s)); add("SSL", s.socketUseSSL); add("Config file", s.configFile);
      add("Settings", s.settings); add("Credentials", s.credentials); add("Store", s.store);
      add("Code", s.code); add("Notes", s.notes);
      return h("div", { class: "detail-pane" }, [dl]);
    }
    const cols = [
      { key: "id", label: "Session", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.id || r.name || r.session || "—" }) },
      { key: "role", label: "Role", render: r => tag(r.connectionType || r.role || r.type || "—", /accept/i.test(r.connectionType || r.role || "") ? "purple" : "accent") },
      { key: "host", label: "Endpoint", render: r => h("span", { class: "mono", style: "font-size:11px", text: sessHost(r) }) },
      { key: "ssl", label: "SSL", render: r => tag(/y/i.test(r.socketUseSSL || "") ? "SSL" : "plain", /y/i.test(r.socketUseSSL || "") ? "green" : "muted") },
      { key: "purpose", label: "Purpose", render: r => h("span", { class: "muted", text: r.purpose || r.description || "—" }) }
    ];
    const rows = f.fixSessions.map(s => ({ ...s, __expand: () => fixDetail(s) }));
    root.appendChild(flushPanel("FIX Sessions", f.fixSessions.length + " sessions · click a row for full session config", buildTable(cols, rows), exportButtons("fix-sessions", f.fixSessions, f.fixSessions)));
  }

  // Feeds + precedence
  if (f.feeds) {
    const grid = h("div", { class: "card-grid" });
    f.feeds.forEach(feed => {
      grid.appendChild(h("div", { class: "info-card" }, [
        h("h3", { text: feed.name || feed.provider || "feed" }),
        h("p", { class: "ic-purpose", text: feed.role || feed.purpose || feed.description || "" }),
        Object.entries(feed).filter(([k]) => !/name|provider|role|purpose|description/.test(k)).slice(0, 6).map(([k, v]) => row(k, typeof v === "string" ? v : JSON.stringify(v)))
      ].flat().filter(Boolean)));
    });
    root.appendChild(panel("Feeds", f.feeds.length + " providers", grid));
  }
  if (f.feedSourcePrecedence) {
    const fp = f.feedSourcePrecedence;
    const kv = h("div", { class: "kv-grid" });
    const label = { selector: "Selector", arbiter: "Arbiter", rules: "Promotion / Demotion Rules", degenerate: "Single-Provider (degenerate) case" };
    Object.entries(fp).forEach(([k, v]) => {
      const text = typeof v === "string" ? v : (Array.isArray(v) ? v.join(" · ") : JSON.stringify(v));
      kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: label[k] || k }), h("div", { class: "kvi-v", text }) ]));
    });
    root.appendChild(panel("Feed Source Precedence (SourceArbiter)", "", kv));
  }

  // Message types
  if (f.messageTypes) {
    const cols = [
      { key: "tag", label: "MsgType", render: r => h("span", { class: "mono", text: r.msgType || r.type || r.tag || "—" }) },
      { key: "name", label: "Name", render: r => h("b", { text: r.name || "—" }) },
      { key: "category", label: "Category", render: r => r.category ? tag(r.category, /admin/i.test(r.category) ? "muted" : "accent") : "—" },
      { key: "purpose", label: "Purpose", render: r => h("span", { class: "muted", text: r.purpose || r.usage || r.notes || r.description || "—" }) },
      { key: "src", label: "Source", render: r => h("span", { class: "dim mono", style: "font-size:10.5px", text: r.sourceFile || "—" }) }
    ];
    root.appendChild(flushPanel("FIX Message Types", f.messageTypes.length + " types", buildTable(cols, f.messageTypes, { sortKey: "tag" }), exportButtons("fix-msgtypes", f.messageTypes, f.messageTypes)));
  }

  // Flows
  ["marketDataFlow", "orderFlow"].forEach(key => {
    if (f[key] && f[key].length) {
      const host = h("div");
      renderFlow(host, f[key]);
      root.appendChild(panel(key === "marketDataFlow" ? "Market-Data Flow" : "Order Flow", "", host));
    }
  });
}

/* ============================================================
   9. DATABASE
   ============================================================ */
function renderDatabase(root) {
  const db = AUDIT.backendBrokerDatabase;
  const erd = AUDIT.databaseErd;
  if (!db) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Database", `${get(db,"engine.type","PostgreSQL/TimescaleDB")} — ${get(db,"tableInventory.totalCreateTableStatements","?")} CREATE TABLE statements`,
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("database.json", db)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  // single vs multiple
  if (db.singleVsMultiple) {
    root.appendChild(callout("info", `<b>Topology:</b> ${esc(db.singleVsMultiple.summary || "")}`));
    if (db.singleVsMultiple.databases) {
      const kv = h("div", { class: "kv-grid" });
      (Array.isArray(db.singleVsMultiple.databases) ? db.singleVsMultiple.databases : Object.entries(db.singleVsMultiple.databases).map(([k, v]) => ({ name: k, ...(typeof v === "object" ? v : { note: v }) }))).forEach(d => {
        kv.appendChild(h("div", { class: "kv-item" }, [
          h("div", { class: "kvi-k", text: d.name || d.database || "db" }),
          h("div", { class: "kvi-v", text: d.purpose || d.note || d.description || JSON.stringify(d) })
        ]));
      });
      root.appendChild(panel("Databases", "", kv));
    }
  }

  // ERD via Mermaid
  const erdSrc = get(AUDIT, "diagrams.erd");
  if (erdSrc) {
    const host = h("div", { class: "mermaid-host" });
    root.appendChild(panel("Entity-Relationship Diagram", (erd ? (erd.entities||[]).length + " entities · " + (erd.relationships||[]).length + " relationships" : ""), host,
      h("div", { class: "ph-actions" }, [h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.downloadBlob("erd.mmd", erdSrc, "text/plain")) }, [h("span", { html: ICONS.download }), ".mmd"])])));
    renderMermaid(host, erdSrc, "erd");
  }

  // Table browser
  if (db.tables && db.tables.length) {
    const toolbar = h("div", { class: "toolbar" });
    const inp = h("input", { type: "text", placeholder: "Filter tables / columns…" });
    const cnt = h("span", { class: "filter-count" });
    toolbar.append(inp, cnt);
    root.appendChild(toolbar);
    const host = h("div");
    root.appendChild(h("div", { class: "panel" }, [h("div", { class: "panel-body flush" }, [host])]));

    function tableDetail(t) {
      const wrap = h("div", { class: "detail-pane" });
      const cols = t.columns || t.fields || [];
      const pk = Array.isArray(t.primaryKey) ? t.primaryKey : (t.primaryKey ? [t.primaryKey] : (t.keys && t.keys.pk ? [].concat(t.keys.pk) : []));
      const pkSet = new Set(pk.map(String));
      if (cols.length) {
        const tbl = h("table", { class: "data", style: "margin-bottom:8px" });
        tbl.appendChild(h("thead", {}, [h("tr", {}, [h("th", { text: "Column" }), h("th", { text: "Type" }), h("th", { text: "Null" }), h("th", { text: "Default / Notes" })])]));
        const tb = h("tbody");
        cols.forEach(c => {
          if (typeof c === "string") { tb.appendChild(h("tr", {}, [h("td", { class: "mono", text: c }), h("td", { text: "—" }), h("td", { text: "—" }), h("td", { text: "—" })])); return; }
          const nm = c.name || c.column || "";
          const nameCell = h("td", { class: "mono" }, [nm, pkSet.has(nm) ? h("span", { class: "tag accent", style: "margin-left:6px;padding:0 6px", text: "PK" }) : null]);
          tb.appendChild(h("tr", {}, [
            nameCell,
            h("td", { class: "mono", text: c.type || "" }),
            h("td", { text: c.nullable === false ? "NOT NULL" : (c.nullable === true ? "NULL" : "—") }),
            h("td", { text: [c.default != null ? "default " + c.default : null, c.constraints, c.notes, c.key].filter(Boolean).join("; ") || "—" })
          ]));
        });
        tbl.appendChild(tb); wrap.appendChild(tbl);
      }
      const dl = h("dl");
      const add = (k, v) => { if (v == null || v === "" || (Array.isArray(v) && !v.length)) return; dl.append(h("dt", { text: k }), h("dd", { html: typeof v === "string" ? esc(v) : esc(Array.isArray(v) ? v.map(x => typeof x === "string" ? x : JSON.stringify(x)).join("; ") : JSON.stringify(v)) })); };
      add("Source migration", t.sourceMigration || t.migration || t.source);
      add("Primary key", pk.length ? pk.join(", ") : null);
      add("Foreign keys", t.foreignKeys);
      add("Unique keys", t.uniqueKeys);
      add("Indexes", t.indexes);
      add("Constraints", t.constraints);
      add("Triggers", t.triggers);
      add("Notes", t.notes || t.note);
      if (dl.children.length) wrap.appendChild(dl);
      if (!cols.length && !dl.children.length) wrap.appendChild(h("div", { class: "muted", text: "No column-level detail captured in audit (name + source migration only)." }));
      return wrap;
    }

    function refresh() {
      const q = inp.value.toLowerCase();
      const data = db.tables.filter(t => {
        if (!q) return true;
        const cols = (t.columns || t.fields || []).map(c => typeof c === "string" ? c : (c.name || c.column || "")).join(" ");
        return `${t.name || t.table} ${cols} ${t.notes || ""}`.toLowerCase().includes(q);
      }).map(t => ({ ...t, __expand: () => tableDetail(t) }));
      cnt.textContent = `${data.length} of ${db.tables.length} detailed tables`;
      const cols = [
        { key: "name", label: "Table", render: r => h("span", { class: "mono", text: r.name || r.table }) },
        { key: "columns", label: "Columns", render: r => fmtNum((r.columns || r.fields || []).length), sort: r => (r.columns || r.fields || []).length },
        { key: "migration", label: "Source Migration", render: r => h("span", { class: "dim mono", style: "font-size:11px", text: r.sourceMigration || r.migration || r.source || "—" }) },
        { key: "purpose", label: "Notes", render: r => h("span", { class: "muted", text: r.purpose || r.description || r.notes || "click to expand" }) }
      ];
      clear(host); host.appendChild(buildTable(cols, data, { sortKey: "name" }));
    }
    inp.addEventListener("input", refresh);
    refresh();
  }

  // Joins
  const joins = db.joins || (erd && erd.joins);
  if (joins && joins.length) {
    const joinTables = r => typeof r === "string" ? r : (r.join || r.relationship || [r.tableA || r.from || r.left, r.tableB || r.to || r.right, r.tableC].filter(Boolean).join(" ↔ "));
    const cols = [
      { key: "join", label: "Tables", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: joinTables(r) }) },
      { key: "on", label: "On / Condition", render: r => typeof r === "string" ? "" : h("span", { class: "mono", style: "font-size:11px", text: r.condition || r.on || r.key || r.via || "—" }) },
      { key: "purpose", label: "Purpose", render: r => typeof r === "string" ? "" : h("span", { class: "muted", text: r.purpose || r.notes || r.description || "—" }) },
      { key: "usedBy", label: "Used By", render: r => typeof r === "string" ? "" : (r.usedBy ? tag(r.usedBy) : "—") }
    ];
    root.appendChild(flushPanel("Joins / Relationships", joins.length + " joins", buildTable(cols, joins), exportButtons("joins", joins)));
  }

  // ORM detection
  if (db.orm) {
    const kv = h("div", { class: "kv-grid" });
    const addk = (k, v) => { if (v == null || v === "") return; kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: k }), h("div", { class: "kvi-v", text: typeof v === "string" ? v : JSON.stringify(v) })])); };
    addk("ORM / data layer", db.orm.detected);
    addk("Migration runner", db.orm.migrationRunner);
    const body = h("div", {}, [kv]);
    if (Array.isArray(db.orm.evidence) && db.orm.evidence.length) {
      body.appendChild(h("div", { class: "kvi-k", style: "margin:12px 0 6px", text: "Evidence" }));
      body.appendChild(h("ul", { class: "list-clean" }, db.orm.evidence.map(e => h("li", { class: "mono", style: "font-size:11.5px", text: typeof e === "string" ? e : JSON.stringify(e) }))));
    }
    root.appendChild(panel("ORM Detection", "", body));
  }

  // Distributor / FIX-gateway table groupings (separate ops-deployed DBs)
  [
    ["marketDataDistributorDbTables", "Market-Data Distributor DB Tables"],
    ["fixGatewayDbTables", "FIX Gateway DB Tables"]
  ].forEach(([key, label]) => {
    const grp = db[key];
    if (!grp) return;
    const tbls = Array.isArray(grp) ? grp : (grp.tables || []);
    if (!tbls.length && !grp.note) return;
    const body = h("div");
    if (grp.note) body.appendChild(h("div", { class: "muted", style: "margin-bottom:10px", text: grp.note }));
    if (grp.sourceFile) body.appendChild(h("div", { class: "dim mono", style: "font-size:11px;margin-bottom:10px", text: grp.sourceFile }));
    if (tbls.length) body.appendChild(h("div", { class: "wrap-tags" }, tbls.map(t => tag(typeof t === "string" ? t : (t.name || t.table || JSON.stringify(t)), "cyan"))));
    root.appendChild(panel(label, tbls.length + " tables", body));
  });

  // Views
  if (db.views) {
    const v = db.views;
    const found = Array.isArray(v) ? v : (v.found || []);
    const body = h("div");
    if (found.length) {
      body.appendChild(h("ul", { class: "list-clean" }, found.map(x => h("li", { text: typeof x === "string" ? x : (x.name || JSON.stringify(x)) + (x.sourceMigration ? " — " + x.sourceMigration : "") }))));
    } else {
      body.appendChild(h("div", { class: "muted", text: v.note || "None defined." }));
    }
    root.appendChild(panel("Views", found.length + " views", body));
  }

  // Stored procedures / functions
  if (db.procedures) {
    const pr = db.procedures;
    const procs = Array.isArray(pr) ? pr : (pr.found || []);
    const fns = Array.isArray(pr) ? [] : (pr.functions || []);
    const body = h("div");
    if (procs.length) {
      body.appendChild(h("div", { class: "kvi-k", style: "margin-bottom:6px", text: "Procedures" }));
      body.appendChild(h("ul", { class: "list-clean" }, procs.map(x => h("li", { text: typeof x === "string" ? x : (x.name || JSON.stringify(x)) }))));
    }
    if (fns.length) {
      const cols = [
        { key: "name", label: "Function", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.name || (typeof r === "string" ? r : "—") }) },
        { key: "kind", label: "Kind", render: r => r.kind ? tag(r.kind, /trigger/i.test(r.kind) ? "accent" : "muted") : "—" },
        { key: "src", label: "Source Migration", render: r => h("span", { class: "dim mono", style: "font-size:11px", text: r.sourceMigration || r.source || "—" }) }
      ];
      body.appendChild(buildTable(cols, fns, { sortKey: "name" }));
    }
    if (!procs.length && !fns.length) body.appendChild(h("div", { class: "muted", text: pr.note || "None defined." }));
    else if (pr.note) body.appendChild(h("div", { class: "dim", style: "font-size:11.5px;margin-top:8px", text: pr.note }));
    root.appendChild(panel("Procedures & Functions", (procs.length + fns.length) + " items", body));
  }

  // Triggers
  if (db.triggers && db.triggers.length) {
    const cols = [
      { key: "name", label: "Trigger", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.name || (typeof r === "string" ? r : "—") }) },
      { key: "table", label: "Table", render: r => typeof r === "string" ? "—" : h("span", { class: "mono", text: r.table || "—" }) },
      { key: "src", label: "Source Migration", render: r => typeof r === "string" ? "—" : h("span", { class: "dim mono", style: "font-size:11px", text: r.sourceMigration || r.source || "—" }) }
    ];
    root.appendChild(flushPanel("Triggers", db.triggers.length + " triggers", buildTable(cols, db.triggers, { sortKey: "table" }), exportButtons("db-triggers", db.triggers, db.triggers)));
  }

  // RLS / triggers
  if (db.rowLevelSecurity && db.rowLevelSecurity.length) {
    root.appendChild(panel("Row-Level Security", "", h("ul", { class: "list-clean" }, db.rowLevelSecurity.map(r => h("li", { text: typeof r === "string" ? r : (r.policy || r.table + ": " + (r.note || JSON.stringify(r))) })))));
  }
}

/* ============================================================
   10. REDIS / NATS / QUEUES / WORKERS
   ============================================================ */
function renderRedisNats(root) {
  const r = AUDIT.backendBrokerRedisNatsQueues;
  if (!r) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Redis / NATS / Queues / Workers", "Cache key patterns, NATS subjects, queue groups and background workers",
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("redis-nats-queues.json", r)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  // Redis
  if (r.redis) {
    root.appendChild(callout("info", `<b>Redis:</b> ${esc(r.redis.summary || "")} ${r.redis.noRedisPubSub ? "(no pub/sub)" : ""}`));
    const keys = r.redis.cacheKeys || [];
    if (keys.length) {
      const cols = [
        { key: "pattern", label: "Key Pattern", render: x => h("span", { class: "mono", text: x.pattern || x.key || x.name || (typeof x === "string" ? x : "") }) },
        { key: "purpose", label: "Purpose", render: x => typeof x === "string" ? "" : h("span", { class: "muted", text: x.purpose || x.usage || x.description || "—" }) },
        { key: "ttl", label: "TTL", render: x => typeof x === "string" ? "" : (x.ttl || x.expiry || "—") }
      ];
      root.appendChild(flushPanel("Redis / Dragonfly Cache Keys", keys.length + " patterns", buildTable(cols, keys), exportButtons("redis-keys", keys)));
    }
  }

  // NATS
  if (r.nats) {
    root.appendChild(callout("info", `<b>NATS:</b> ${esc(r.nats.summary || "")} — delivery: ${esc(r.nats.deliveryGuarantee || "")}`));
    const subjects = r.nats.subjects || [];
    if (subjects.length) {
      const cols = [
        { key: "subject", label: "Subject", render: x => h("span", { class: "mono", text: x.subject || x.name || (typeof x === "string" ? x : "") }) },
        { key: "publishers", label: "Publishers", render: x => typeof x === "string" ? "" : ([].concat(x.publishers || x.producer || []).join(", ") || "—") },
        { key: "subscribers", label: "Subscribers", render: x => typeof x === "string" ? "" : ([].concat(x.subscribers || x.consumer || x.consumers || []).join(", ") || "—") },
        { key: "purpose", label: "Purpose", render: x => typeof x === "string" ? "" : h("span", { class: "muted", text: x.purpose || x.description || "—" }) }
      ];
      root.appendChild(flushPanel("NATS Subjects", subjects.length + " subjects", buildTable(cols, subjects), exportButtons("nats-subjects", subjects)));
    }
  }

  // Queues
  if (r.queues && r.queues.length) {
    const cols = [
      { key: "name", label: "Queue / Pool", render: x => h("span", { class: "mono", style: "font-size:11.5px", text: x.name || x.queue || "—" }) },
      { key: "tech", label: "Tech", render: x => x.tech || x.type || x.kind || "—" },
      { key: "producers", label: "Producers", render: x => x.producers || x.producer || "—" },
      { key: "consumers", label: "Consumers", render: x => x.consumers || x.consumer || "—" },
      { key: "routing", label: "Routing / Behavior", render: x => h("span", { class: "muted", text: x.routing || x.behavior || x.notes || x.purpose || x.description || "—" }) }
    ];
    root.appendChild(flushPanel("Queues / Worker Pools", r.queues.length + " pools", buildTable(cols, r.queues), exportButtons("queues", r.queues)));
  }

  // Workers
  if (r.workers && r.workers.length) {
    const cols = [
      { key: "name", label: "Worker", render: x => h("b", { text: x.name || x.worker || (typeof x === "string" ? x : "—") }) },
      { key: "trigger", label: "Schedule / Trigger", render: x => typeof x === "string" ? "" : h("span", { class: "mono", style: "font-size:11px", text: x.schedule || x.interval || x.trigger || "—" }) },
      { key: "purpose", label: "Purpose", render: x => typeof x === "string" ? "" : h("span", { class: "muted", text: x.purpose || x.description || x.notes || "—" }) },
      { key: "src", label: "Source", render: x => typeof x === "string" ? "" : h("span", { class: "dim mono", style: "font-size:10.5px", text: x.sourceFile || x.service || "—" }) }
    ];
    root.appendChild(flushPanel("Background Workers", r.workers.length + " workers · " + esc(r.schedulingTech || ""), buildTable(cols, r.workers), exportButtons("workers", r.workers)));
  }
}

/* ============================================================
   11. DEPENDENCY GRAPH
   ============================================================ */
function renderDependencies(root) {
  const d = AUDIT.dependencies;
  if (!d || !d.nodes) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Dependency Graph", `${d.nodes.length} nodes · ${(d.edges||[]).length} edges · ${(d.danglingEdges||[]).length} dangling frontend→endpoint flows`,
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("dependencies.json", d)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  if (d.danglingEdges && d.danglingEdges.length) {
    root.appendChild(callout("danger", `<b>${d.danglingEdges.length} dangling edge groups</b> — frontend paths with no resolved backend route (legacy/stale/misrouted). Shown as dashed red edges in the graph.`));
  }

  // Build graph: include dangling flag on edges that match danglingEdges sources
  const danglingSources = new Set((d.danglingEdges || []).map(e => e.from));
  const edges = (d.edges || []).map(e => ({
    ...e,
    dangling: e.detail && /DANGLING/i.test(e.detail)
  }));
  const host = h("div");
  root.appendChild(flushPanel("Interactive Dependency Map", "Click a node to highlight its neighborhood", host));
  requestAnimationFrame(() => renderGraph(host, { nodes: d.nodes, edges }, { layout: "cose", tall: true }));

  // Dangling edges table
  if (d.danglingEdges && d.danglingEdges.length) {
    const cols = [
      { key: "from", label: "From", render: r => h("span", { class: "mono", text: r.from }) },
      { key: "consumedPath", label: "Consumed Path", render: r => h("span", { class: "mono", style: "font-size:11px", text: r.consumedPath }) },
      { key: "reason", label: "Reason", render: r => h("span", { class: "muted", text: r.reason }) }
    ];
    root.appendChild(flushPanel("Dangling Edges", d.danglingEdges.length + " unresolved flows", buildTable(cols, d.danglingEdges), exportButtons("dangling-edges", d.danglingEdges, d.danglingEdges)));
  }

  // Counts
  if (d.counts) {
    const kv = h("div", { class: "kv-grid" });
    Object.entries(d.counts).forEach(([k, v]) => kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: k }), h("div", { class: "kvi-v mono", text: fmtNum(v) })])));
    root.appendChild(panel("Graph Statistics", "", kv));
  }
}

/* ============================================================
   12. FRONTEND ANALYSIS
   ============================================================ */
function renderFrontends(root) {
  const fes = [
    { key: "frontendWebterminalCore", key2: "frontendWebterminalConsumption", label: "Web Terminal UI", repo: "rtx5-broker-webterminal-ui" },
    { key: "frontendAdmin", label: "Broker Admin UI", repo: "rtx5-broker-admin-ui" },
    { key: "frontendManager", label: "Broker Manager UI", repo: "rtx5-broker-manager-ui" },
    { key: "frontendSuperadmin", label: "SuperAdmin UI", repo: "RTX-5-Super-Admin", scope: "out of scope" }
  ];
  root.appendChild(viewHead("Frontend Analysis", "Per-frontend stack, routing, pages, components, API/socket consumption and browser-storage security flags"));

  const tabs = h("div", { class: "flow-tabs" });
  const host = h("div");
  fes.forEach((fe, i) => {
    const data = AUDIT[fe.key];
    if (!data) return;
    const btn = h("button", { class: i === 0 ? "active" : "", onClick: () => {
      $$(".flow-tabs button", tabs).forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderFrontend(host, fe);
    }}, [fe.label, fe.scope ? h("span", { class: "tag red", style: "margin-left:6px", text: fe.scope }) : null].filter(Boolean));
    tabs.appendChild(btn);
  });
  root.appendChild(tabs);
  root.appendChild(host);
  renderFrontend(host, fes[0]);
}

function renderFrontend(host, fe) {
  clear(host);
  const data = AUDIT[fe.key];
  const data2 = fe.key2 ? AUDIT[fe.key2] : null;
  if (!data) { host.appendChild(noData()); return; }

  const gen = data.general || data;
  // stack summary
  const kv = h("div", { class: "kv-grid" });
  const addKv = (k, v) => { if (v == null || v === "") return; kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: k }), h("div", { class: "kvi-v", text: typeof v === "string" ? v : JSON.stringify(v) })])); };
  addKv("Framework", gen.framework);
  addKv("Language", gen.language);
  addKv("Build tool", gen.buildTool || gen.build);
  addKv("Router", typeof gen.router === "string" ? gen.router : (gen.routing || JSON.stringify(gen.router)));
  addKv("State", typeof gen.stateManagement === "string" ? gen.stateManagement : JSON.stringify(gen.stateManagement));
  addKv("Electron", gen.electron != null ? String(gen.electron) : (gen.electron === undefined ? null : ""));
  host.appendChild(panel("Stack — " + fe.label + " (" + fe.repo + ")", fe.scope || "", kv));

  // Pages
  const pages = data.pages;
  if (pages && pages.length) {
    const cols = [
      { key: "name", label: "Page / View", render: r => typeof r === "string" ? r : (r.name || r.page || r.route || r.path || "—") },
      { key: "route", label: "Route", render: r => typeof r === "string" ? "" : h("span", { class: "mono", text: r.route || r.path || "—" }) },
      { key: "purpose", label: "Purpose", render: r => typeof r === "string" ? "" : h("span", { class: "muted", text: r.purpose || r.description || r.notes || "—" }) }
    ];
    host.appendChild(flushPanel("Pages", pages.length + " pages", buildTable(cols, pages), exportButtons(fe.repo + "-pages", pages)));
  }

  // Components / hooks / contexts / providers / stores / utilities
  const components = (data2 && data2.components) || data.components;
  if (components) renderComponentsPanel(host, fe, components);

  // Polling
  const polling = (data2 && data2.polling) || data.polling;
  if (polling) renderPollingPanel(host, fe, polling);

  // API consumed
  const apiConsumed = (data2 && data2.apiConsumed) || data.apiConsumed;
  if (apiConsumed && apiConsumed.length) {
    // Could be flat or grouped
    let flat = [];
    apiConsumed.forEach(a => {
      if (a.endpoints && Array.isArray(a.endpoints)) {
        a.endpoints.forEach(e => flat.push({ group: a.group || a.baseUrl, method: e.method || e.verb, path: e.path || e.url, purpose: e.purpose || e.description }));
      } else {
        flat.push({ group: a.group, method: a.method || a.verb, path: a.path || a.url || a.endpoint, purpose: a.purpose || a.description });
      }
    });
    const cols = [
      { key: "method", label: "Method", render: r => r.method ? h("span", { class: "chip " + methodClass(r.method), text: String(r.method).split(" ")[0] }) : "—", sort: r => r.method || "" },
      { key: "path", label: "Path", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.path || "—" }) },
      { key: "group", label: "Group", render: r => r.group ? tag(r.group) : "—" },
      { key: "purpose", label: "Purpose", render: r => h("span", { class: "muted", text: r.purpose || "—" }) }
    ];
    host.appendChild(flushPanel("API Consumption", flat.length + " endpoint calls", buildTable(cols, flat, { sortKey: "path" }), exportButtons(fe.repo + "-api", flat, flat)));
  }

  // Sockets consumed
  const socks = (data2 && data2.socketsConsumed) || data.socketsConsumed;
  if (socks && socks.length) {
    const cols = [
      { key: "name", label: "Socket / Manager", render: r => typeof r === "string" ? r : (r.name || r.manager || r.endpoint || "—") },
      { key: "endpoint", label: "Endpoint", render: r => typeof r === "string" ? "" : h("span", { class: "mono", text: r.endpoint || r.url || r.path || "—" }) },
      { key: "purpose", label: "Purpose", render: r => typeof r === "string" ? "" : h("span", { class: "muted", text: r.purpose || r.description || r.channels || "—" }) }
    ];
    host.appendChild(flushPanel("WebSocket Consumption", socks.length + " sockets", buildTable(cols, socks)));
  }

  // Storage table (with security risk flag)
  const storage = data.storage;
  if (storage) {
    let rows = [];
    if (Array.isArray(storage)) rows = storage;
    else Object.entries(storage).forEach(([area, items]) => { if (Array.isArray(items)) items.forEach(it => rows.push(typeof it === "string" ? { area, key: it } : { area, ...it })); });
    if (rows.length) {
      const cols = [
        { key: "key", label: "Key", render: r => h("span", { class: "mono", text: r.key || r.name || "—" }) },
        { key: "area", label: "Store", render: r => tag(r.area || r.store || r.type || "localStorage") },
        { key: "value", label: "Holds", render: r => h("span", { class: "muted", text: r.value || r.purpose || r.description || r.holds || "—" }) },
        { key: "securityRisk", label: "Security Risk", render: r => { const risk = r.securityRisk || r.risk; if (!risk || /none|no risk/i.test(String(risk))) return tag("none", "green"); return h("span", { class: "sev sev-major", style: "font-size:10.5px", text: typeof risk === "string" ? (risk.length > 60 ? "flagged" : risk) : "flagged" }); } }
      ];
      host.appendChild(flushPanel("Browser Storage", rows.length + " keys", buildTable(cols, rows), exportButtons(fe.repo + "-storage", rows, rows)));
    }
  }

  // Security observations / notable findings
  const secObs = data.securityObservations || data.notableFindings || (data.auth && data.auth.securityObservations);
  if (secObs && secObs.length) {
    const list = h("div");
    secObs.forEach(o => {
      const sev = o.severity || "minor";
      list.appendChild(h("div", { class: "kv-item", style: "margin-bottom:9px" }, [
        h("div", { style: "display:flex;align-items:center;gap:9px;margin-bottom:5px" }, [
          h("span", { class: "sev " + sevClass(sev), text: sev }),
          o.category ? tag(o.category) : null,
          o.location ? h("span", { class: "dim mono", style: "font-size:11px", text: o.location }) : null
        ].filter(Boolean)),
        h("div", { class: "muted", style: "font-size:12.5px", text: o.description || o.problem || o.note || (typeof o === "string" ? o : JSON.stringify(o)) })
      ]));
    });
    host.appendChild(panel("Security Observations", secObs.length + " findings", list));
  }
}

/* ---- frontend COMPONENTS panel ----
   Handles three shapes:
   - flat array of { name, kind, path, purpose }  (webterminal)
   - object grouped by kind, each value = array of { name, purpose } | strings (admin/superadmin)
   - object grouped by kind, value may also be a single string or a sub-object of key->string (manager.featureAreas) */
function componentEntry(item) {
  // Returns a <div class="ic-row"-ish> describing one component name + purpose + path.
  if (item == null) return null;
  if (typeof item === "string") {
    return h("li", { class: "comp-item" }, [h("span", { class: "ci-name", text: item })]);
  }
  const name = item.name || item.component || item.file || "—";
  const path = item.path || (item.file && item.file !== name ? item.file : "") || "";
  const purpose = item.purpose || item.description || item.notes || "";
  return h("li", { class: "comp-item" }, [
    h("span", { class: "ci-name", style: "font-weight:600", text: name }),
    purpose ? h("span", { class: "muted", style: "font-size:12px;display:block;margin-top:2px", text: purpose }) : null,
    path ? h("span", { class: "dim mono", style: "font-size:11px;display:block;margin-top:2px", text: path }) : null
  ].filter(Boolean));
}
const COMP_GROUP_LABELS = {
  stores_zustand: "Stores (Zustand)", stores: "Stores", hooks: "Hooks",
  providers_contexts: "Providers / Contexts", contexts: "Contexts", providers: "Providers",
  utilities_lib: "Utilities / Lib", lib: "Lib", utilities: "Utilities",
  ui_design_system: "UI / Design System", ui: "UI", layout: "Layout", docking: "Docking",
  guards: "Guards", errorBoundary: "Error Boundary", "popups/modals": "Popups / Modals",
  popupAdapters: "Popup Adapters", menus: "Menus", featureAreas: "Feature Areas",
  globalUx: "Global UX", feature: "Feature Components", components: "Components",
  notesInternalProviders: "Internal Providers (notes)"
};
function renderComponentsPanel(host, fe, components) {
  const body = h("div");
  let total = 0;

  if (Array.isArray(components)) {
    // Flat array — group by kind if present, else single list.
    const byKind = {};
    components.forEach(c => {
      const kind = (c && c.kind) ? c.kind : "components";
      (byKind[kind] = byKind[kind] || []).push(c);
      total++;
    });
    Object.keys(byKind).sort().forEach(kind => {
      body.appendChild(h("div", { class: "kvi-k", style: "margin:12px 0 6px", text: (COMP_GROUP_LABELS[kind] || kind) + " (" + byKind[kind].length + ")" }));
      body.appendChild(h("ul", { class: "list-clean" }, byKind[kind].map(componentEntry).filter(Boolean)));
    });
  } else if (typeof components === "object") {
    // Grouped object.
    Object.entries(components).forEach(([kind, val]) => {
      const items = [];
      if (Array.isArray(val)) val.forEach(v => items.push(v));
      else if (val && typeof val === "object") {
        // sub-object of key -> string (e.g. featureAreas)
        Object.entries(val).forEach(([k, v]) => items.push({ name: k, purpose: typeof v === "string" ? v : JSON.stringify(v) }));
      } else if (typeof val === "string") items.push(val);
      if (!items.length) return;
      total += items.length;
      body.appendChild(h("div", { class: "kvi-k", style: "margin:12px 0 6px", text: (COMP_GROUP_LABELS[kind] || kind) + " (" + items.length + ")" }));
      body.appendChild(h("ul", { class: "list-clean" }, items.map(componentEntry).filter(Boolean)));
    });
  }

  if (!total) return;
  host.appendChild(panel("Components & Utilities", total + " items", body, exportButtonsInline(fe.repo + "-components", components)));
}
function exportButtonsInline(name, obj) {
  return h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON(name + ".json", obj)) }, [h("span", { html: ICONS.download }), "JSON"]);
}

/* ---- frontend POLLING panel ----
   Handles array-of-rows (admin/manager/webterminal, with trailing {note}) and the
   superadmin object shape ({summary,debounces,manualRefresh,noSetInterval}). */
function renderPollingPanel(host, fe, polling) {
  if (Array.isArray(polling)) {
    const rows = polling.filter(p => p && (p.what || p.interval || p.interval_ms));
    const notes = polling.filter(p => p && p.note && !(p.what || p.interval || p.interval_ms)).map(p => p.note);
    if (rows.length) {
      const cols = [
        { key: "what", label: "What", render: r => h("span", { text: r.what || "—" }) },
        { key: "interval", label: "Interval", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.interval != null ? String(r.interval) : (r.interval_ms != null ? r.interval_ms + "ms" + (r.const ? " (" + r.const + ")" : "") : "—") }) },
        { key: "file", label: "Source", render: r => h("span", { class: "dim mono", style: "font-size:11px", text: r.file || r.usageFile || r.source || "—" }) },
        { key: "plus", label: "Notes", render: r => h("span", { class: "muted", style: "font-size:11.5px", text: r.plus || "" }) }
      ];
      host.appendChild(flushPanel("Polling / Refresh", rows.length + " polling sites", buildTable(cols, rows), exportButtons(fe.repo + "-polling", rows, rows)));
    }
    if (notes.length) host.appendChild(callout("info", notes.map(esc).join("<br>")));
    return;
  }
  if (typeof polling === "object") {
    const body = h("div");
    if (polling.summary) body.appendChild(h("div", { class: "muted", style: "margin-bottom:10px", text: polling.summary }));
    const listGroup = (label, arr, fmt) => {
      if (!arr || !arr.length) return;
      body.appendChild(h("div", { class: "kvi-k", style: "margin:10px 0 6px", text: label }));
      body.appendChild(h("ul", { class: "list-clean" }, arr.map(x => h("li", { text: fmt(x) }))));
    };
    listGroup("Debounces", polling.debounces, d => typeof d === "string" ? d : ((d.where ? d.where + " — " : "") + (d.detail || JSON.stringify(d))));
    listGroup("Manual Refresh", polling.manualRefresh, x => typeof x === "string" ? x : JSON.stringify(x));
    if (polling.noSetInterval) body.appendChild(h("div", { class: "dim", style: "font-size:11.5px;margin-top:8px", text: polling.noSetInterval }));
    if (polling.source) body.appendChild(h("div", { class: "dim mono", style: "font-size:11px;margin-top:6px", text: polling.source }));
    host.appendChild(panel("Polling / Refresh", "no timer polling", body));
  }
}

/* ============================================================
   13. AUTH & RBAC
   ============================================================ */
function renderAuth(root) {
  const a = AUDIT.backendBrokerAuthSecurity;
  if (!a) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Authentication & RBAC", "Login / session / JWT / refresh flows and the role-permission model across backend services",
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("auth-security.json", a)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  // Auth services
  if (a.auth && a.auth.services) {
    const grid = h("div", { class: "card-grid" });
    a.auth.services.forEach(s => grid.appendChild(h("div", { class: "info-card" }, [
      h("h3", { text: s.name }),
      h("p", { class: "ic-purpose", text: s.purpose }),
      row("Port", s.port), row("Token model", s.tokenModel),
      row("Entrypoint", s.entrypoint)
    ])));
    root.appendChild(panel("Authentication Services", a.auth.services.length + " services", grid));
  }

  // Flows: login/session/jwt
  ["loginFlow", "sessionFlow", "jwt"].forEach(fk => {
    const f = a.auth && a.auth[fk];
    if (!f) return;
    const kv = h("div", { class: "kv-grid" });
    Object.entries(f).forEach(([svc, info]) => {
      const inner = h("div");
      if (typeof info === "string") inner.appendChild(h("div", { class: "muted", text: info }));
      else Object.entries(info).forEach(([k, v]) => inner.appendChild(h("div", { class: "ic-row" }, [h("span", { class: "k", style: "min-width:120px", text: k }), h("span", { class: "v", text: Array.isArray(v) ? v.join(" · ") : (typeof v === "string" ? v : JSON.stringify(v)) })])));
      kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: svc }), inner]));
    });
    const label = { loginFlow: "Login Flow", sessionFlow: "Session Flow", jwt: "JWT Configuration" }[fk];
    root.appendChild(panel(label, "", kv));
  });

  // Roles + permissions
  if (a.roles && a.roles.length) {
    const cols = [
      { key: "name", label: "Role", render: r => tag(r.name || r.role || (typeof r === "string" ? r : ""), "accent") },
      { key: "description", label: "Description", render: r => typeof r === "string" ? "" : h("span", { class: "muted", text: r.description || r.purpose || "—" }) },
      { key: "permissions", label: "Permissions / Scope", render: r => typeof r === "string" ? "" : h("span", { class: "muted", text: Array.isArray(r.permissions) ? r.permissions.join(", ") : (r.scope || r.permissions || "—") }) }
    ];
    root.appendChild(flushPanel("Roles", a.roles.length + " roles", buildTable(cols, a.roles), exportButtons("roles", a.roles)));
  }
  if (a.permissions && a.permissions.length) {
    const cols = [
      { key: "name", label: "Permission", render: r => h("span", { class: "mono", text: r.name || r.permission || (typeof r === "string" ? r : "") }) },
      { key: "description", label: "Description", render: r => typeof r === "string" ? "" : h("span", { class: "muted", text: r.description || r.purpose || "—" }) },
      { key: "enforcedBy", label: "Enforced By", render: r => typeof r === "string" ? "" : (r.enforcedBy || r.enforcement || "—") }
    ];
    root.appendChild(flushPanel("Permissions", a.permissions.length + " permissions", buildTable(cols, a.permissions), exportButtons("permissions", a.permissions)));
  }

  // Positive controls
  if (a.positiveControls && a.positiveControls.length) {
    root.appendChild(panel("Positive Security Controls", a.positiveControls.length + " controls",
      h("ul", { class: "list-clean" }, a.positiveControls.map(c => h("li", { text: typeof c === "string" ? c : (c.control || c.description || JSON.stringify(c)) })))));
  }
}

/* ============================================================
   14. INFRASTRUCTURE
   ============================================================ */
function renderInfra(root) {
  const inf = AUDIT.backendBrokerInfra;
  if (!inf) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Infrastructure", "Docker, compose, nginx, Cloudflare tunnel and CI/CD summaries (env values redacted)",
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("infra.json", inf)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  // Counts
  if (inf.counts) {
    const grid = h("div", { class: "stat-grid" });
    Object.entries(inf.counts).forEach(([k, v]) => grid.appendChild(statCardSmall(v, k)));
    root.appendChild(grid);
  }

  // Cloudflared
  if (inf.cloudflared) {
    const c = inf.cloudflared;
    const kv = h("div", { class: "kv-grid" });
    const addk = (k, v) => kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: k }), h("div", { class: "kvi-v", text: typeof v === "string" ? v : JSON.stringify(v) })]));
    addk("Config file", c.file); addk("Tunnel ID", c.tunnelId);
    addk("Origin request", JSON.stringify(c.originRequest));
    if (c.ingress) addk("Ingress", (Array.isArray(c.ingress) ? c.ingress.map(i => i.hostname ? i.hostname + " → " + i.service : JSON.stringify(i)).join(" · ") : JSON.stringify(c.ingress)));
    root.appendChild(panel("Cloudflare Tunnel", "", kv));
  }

  // Docker
  if (inf.docker && inf.docker.length) {
    const baseOf = r => {
      if (r.baseImage || r.from || r.image) return r.baseImage || r.from || r.image;
      if (Array.isArray(r.stages) && r.stages.length) return r.stages.map(s => s.base).filter(Boolean).join(" → ");
      return "—";
    };
    const cols = [
      { key: "service", label: "Service / Image", render: r => h("b", { text: r.service || r.name || r.dockerfile || "—" }) },
      { key: "dockerfile", label: "Dockerfile", render: r => h("span", { class: "dim mono", style: "font-size:11px", text: r.dockerfile || "—" }) },
      { key: "base", label: "Base Image(s)", render: r => h("span", { class: "mono", style: "font-size:11px", text: baseOf(r) }) },
      { key: "notes", label: "Notes", render: r => h("span", { class: "muted", text: r.notes || r.buildContext || r.purpose || "—" }) }
    ];
    root.appendChild(flushPanel("Dockerfiles", inf.docker.length + " files", buildTable(cols, inf.docker), exportButtons("docker", inf.docker)));
  }

  // nginx
  if (inf.nginx && inf.nginx.length) {
    const cols = [
      { key: "file", label: "Config", render: r => h("span", { class: "mono", style: "font-size:11.5px", text: r.file || r.name || "—" }) },
      { key: "upstreams", label: "Upstreams", render: r => { const u = r.upstreams; if (!u) return "—"; const n = Array.isArray(u) ? u.length : Object.keys(u).length; return tag(n + " upstreams", "accent"); } },
      { key: "headers", label: "Security Headers", render: r => h("span", { class: "muted", style: "font-size:11.5px", text: r.securityHeadersNotes || r.purpose || r.scope || "—" }) }
    ];
    root.appendChild(flushPanel("nginx Configs", inf.nginx.length + " files", buildTable(cols, inf.nginx), exportButtons("nginx", inf.nginx)));
  }

  // CI/CD
  if (inf.cicd && inf.cicd.length) {
    const cols = [
      { key: "workflow", label: "Workflow", render: r => h("b", { text: r.name || r.workflow || r.file || "—" }) },
      { key: "file", label: "File", render: r => h("span", { class: "dim mono", style: "font-size:11px", text: r.file || "—" }) },
      { key: "trigger", label: "Triggers", render: r => h("span", { class: "muted", style: "font-size:11.5px", text: Array.isArray(r.triggers) ? r.triggers.join(", ") : (r.trigger || r.on || "—") }) },
      { key: "purpose", label: "Purpose", render: r => h("span", { class: "muted", text: r.purpose || r.description || r.summary || "—" }) }
    ];
    root.appendChild(flushPanel("CI / CD Workflows", inf.cicd.length + " workflows", buildTable(cols, inf.cicd), exportButtons("cicd", inf.cicd)));
  }

  // Ports exposure
  if (inf.portsExposure && inf.portsExposure.length) {
    const cols = [
      { key: "port", label: "Port", sort: r => Number(r.port), render: r => h("span", { class: "mono", text: r.port }) },
      { key: "service", label: "Service", render: r => r.service || "—" },
      { key: "protocol", label: "Protocol", render: r => r.protocol || "—" },
      { key: "exposure", label: "Exposure", render: r => h("span", { class: "muted", text: r.exposure || r.binding || "—" }) }
    ];
    root.appendChild(flushPanel("Port Exposure", inf.portsExposure.length + " ports", buildTable(cols, inf.portsExposure, { sortKey: "port" }), exportButtons("ports-exposure", inf.portsExposure, inf.portsExposure)));
  }

  // Logging/monitoring
  if (inf.loggingMonitoring) {
    const kv = h("div", { class: "kv-grid" });
    Object.entries(inf.loggingMonitoring).forEach(([k, v]) => kv.appendChild(h("div", { class: "kv-item" }, [h("div", { class: "kvi-k", text: k }), h("div", { class: "kvi-v", text: typeof v === "string" ? v : JSON.stringify(v) })])));
    root.appendChild(panel("Logging & Monitoring", "", kv));
  }
}
function statCardSmall(value, label) {
  return h("div", { class: "stat-card" }, [
    h("div", { class: "sc-value", style: "font-size:22px", text: fmtNum(value) }),
    h("div", { class: "sc-label", text: label })
  ]);
}

/* ============================================================
   15. SECURITY OBSERVATIONS
   ============================================================ */
function renderSecurity(root) {
  const s = AUDIT.securityObservations;
  if (!s || !s.observations) { root.appendChild(noData()); return; }
  const obs = s.observations;
  root.appendChild(viewHead("Security Observations", `${obs.length} merged read-only observations (values redacted) — document only, no fixes proposed`,
    h("div", { class: "vh-actions" }, [
      h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("security-observations.json", s)) }, [h("span", { html: ICONS.download }), "JSON"]),
      h("button", { class: "btn", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportCSV("security-observations.csv", obs.map(o => ({ severity: o.severity, category: o.category, repo: o.repo, location: o.location, description: o.description })))) }, [h("span", { html: ICONS.download }), "CSV"])
    ])));

  // severity summary stat cards
  if (s.bySeverity) {
    const grid = h("div", { class: "stat-grid" });
    [["blocker", "Blocker", "var(--sev-blocker)"], ["major", "Major", "var(--sev-major)"], ["minor", "Minor", "var(--sev-minor)"]].forEach(([k, label, color]) => {
      grid.appendChild(h("div", { class: "stat-card" }, [
        h("div", { class: "sc-value", style: "color:" + color, text: fmtNum(s.bySeverity[k]) }),
        h("div", { class: "sc-label", text: label + " findings" })
      ]));
    });
    root.appendChild(grid);
  }

  // toolbar
  const sevs = Array.from(new Set(obs.map(o => o.severity)));
  const cats = Array.from(new Set(obs.map(o => o.category))).sort();
  const toolbar = h("div", { class: "toolbar" });
  const sevSel = h("select", {}, [h("option", { value: "", text: "All severities" }), ...sevs.map(x => h("option", { value: x, text: x }))]);
  const catSel = h("select", {}, [h("option", { value: "", text: "All categories" }), ...cats.map(x => h("option", { value: x, text: x }))]);
  const inp = h("input", { type: "text", placeholder: "Search description / repo / location…" });
  const cnt = h("span", { class: "filter-count" });
  toolbar.append(sevSel, catSel, inp, cnt);
  root.appendChild(toolbar);

  const host = h("div");
  root.appendChild(h("div", { class: "panel" }, [h("div", { class: "panel-body flush" }, [host])]));

  function refresh() {
    const q = inp.value.toLowerCase();
    const data = obs.filter(o => {
      if (sevSel.value && o.severity !== sevSel.value) return false;
      if (catSel.value && o.category !== catSel.value) return false;
      if (q && !(`${o.description} ${o.repo} ${o.location} ${o.category}`.toLowerCase().includes(q))) return false;
      return true;
    }).map(o => ({ ...o, __expand: () => {
      const dl = h("dl");
      dl.append(h("dt", { text: "Repo" }), h("dd", { text: o.repo }));
      dl.append(h("dt", { text: "Location" }), h("dd", {}, [h("code", { class: "mono", text: o.location })]));
      dl.append(h("dt", { text: "Description" }), h("dd", { text: o.description }));
      return h("div", { class: "detail-pane" }, [dl]);
    }}));
    cnt.textContent = `${data.length} of ${obs.length}`;
    const cols = [
      { key: "severity", label: "Severity", render: r => h("span", { class: "sev " + sevClass(r.severity), text: r.severity }), sort: r => sevRank(r.severity) },
      { key: "category", label: "Category", render: r => tag(r.category) },
      { key: "repo", label: "Repo", render: r => h("span", { class: "muted", style: "font-size:11.5px", text: r.repo }) },
      { key: "location", label: "Location", render: r => h("span", { class: "mono", style: "font-size:11px", text: (r.location || "").split(/[;,]/)[0] }) },
      { key: "description", label: "Description", render: r => h("span", { class: "muted", text: (r.description || "").slice(0, 130) + ((r.description || "").length > 130 ? "…" : "") }) }
    ];
    clear(host); host.appendChild(buildTable(cols, data, { sortKey: "severity" }));
  }
  [sevSel, catSel, inp].forEach(el => el.addEventListener("input", refresh));
  refresh();

  // categories chart
  if (s.byCategory) {
    const p = chartCard("Observations by Category", "cat-chart");
    root.appendChild(p);
    requestAnimationFrame(() => {
      if (!window.Chart) return;
      const el = document.getElementById("cat-chart"); if (!el) return;
      const entries = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]);
      chartRegistry.push(new window.Chart(el, {
        type: "bar",
        data: { labels: entries.map(e => e[0]), datasets: [{ data: entries.map(e => e[1]), backgroundColor: "rgba(248,113,113,.7)", borderRadius: 6 }] },
        options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { color: "rgba(255,255,255,.04)" } }, y: { grid: { display: false } } } }
      }));
    });
  }
}

/* ============================================================
   16. COVERAGE REPORT
   ============================================================ */
function renderCoverage(root) {
  const c = AUDIT.coverageReview;
  if (!c) { root.appendChild(noData()); return; }
  root.appendChild(viewHead("Coverage Report", "The audit's adversarial self-review — transparency on what was covered, missing, contradictory or a false alarm",
    h("div", { class: "vh-actions" }, [h("button", { class: "btn primary", onClick: () => Promise.resolve(window.RTX5).then(u => u.exportJSON("coverage-review.json", c)) }, [h("span", { html: ICONS.download }), "Export JSON"])])));

  // verdict banner
  if (c.verdict) {
    root.appendChild(callout(c.verdict === "PASS" ? "info" : "warn", `<b>Audit verdict:</b> ${esc(c.verdict)} — ${(c.reposVerified||[]).length} repos verified, ${(c.coverageByArea||[]).length} areas reviewed.`));
  }

  // coverage by area
  if (c.coverageByArea && c.coverageByArea.length) {
    const cols = [
      { key: "area", label: "Area", render: r => h("b", { text: r.area }) },
      { key: "status", label: "Status", render: r => { const s = (r.status || "").toLowerCase(); return tag(r.status, s === "complete" ? "green" : s === "partial" ? "amber" : "red"); }, sort: r => ({ complete: 0, partial: 1 }[(r.status || "").toLowerCase()] ?? 2) },
      { key: "note", label: "Note (click row for full)", render: r => h("span", { class: "muted", text: (r.note || "").slice(0, 160) + ((r.note || "").length > 160 ? "…" : "") }) }
    ];
    const rows = c.coverageByArea.map(r => ({ ...r, __expand: () => h("div", { class: "detail-pane" }, [h("div", { class: "muted", text: r.note })]) }));
    root.appendChild(flushPanel("Coverage by Area", c.coverageByArea.length + " areas", buildTable(cols, rows, { sortKey: "status" }), exportButtons("coverage-areas", c.coverageByArea)));
  }

  // missing / contradictions / false alarms
  const sections = [
    ["missing", "Known Gaps / Missing", "warn"],
    ["contradictions", "Contradictions", "warn"],
    ["falseAlarmsChecked", "False Alarms Checked", "info"]
  ];
  sections.forEach(([k, label, kind]) => {
    if (c[k] && c[k].length) {
      root.appendChild(panel(label, c[k].length + " items",
        h("ul", { class: "list-clean" }, c[k].map(x => h("li", { text: typeof x === "string" ? x : JSON.stringify(x) })))));
    }
  });

  // repos not audited
  if (c.reposPresentButNotAudited && c.reposPresentButNotAudited.length) {
    const cols = [
      { key: "repo", label: "Repo", render: r => h("span", { class: "mono", text: r.repo }) },
      { key: "assessment", label: "Assessment", render: r => h("span", { class: "muted", text: r.assessment }) }
    ];
    root.appendChild(flushPanel("Repos Present But Not Audited", c.reposPresentButNotAudited.length + " repos", buildTable(cols, c.reposPresentButNotAudited)));
  }
}

/* ---------- mermaid render helper ---------- */
let mermaidInit = false;
function renderMermaid(host, src, id) {
  if (!window.mermaid) { host.innerHTML = '<div class="no-data"><b>Diagram library unavailable</b><div class="muted">mermaid.min.js failed to load</div></div>'; return; }
  if (!mermaidInit) {
    window.mermaid.initialize({ startOnLoad: false, theme: "dark", themeVariables: { darkMode: true, background: "#0a0e16", primaryColor: "#182030", primaryBorderColor: "#4c8dff", lineColor: "#4f5d75", primaryTextColor: "#e9edf5", fontSize: "13px" }, securityLevel: "loose", er: { useMaxWidth: false } });
    mermaidInit = true;
  }
  host.innerHTML = "";
  const elId = "mmd-" + id + "-" + Math.random().toString(36).slice(2, 7);
  let cleaned = String(src).split("\n").filter(line => !/^\s*%%(?!\{)/.test(line)).join("\n").replace(/^\s*\n+/, "").trimStart();
  if (!cleaned) { cleaned = src; }
  window.mermaid.render(elId, cleaned).then(({ svg }) => {
    host.innerHTML = svg;
    attachMermaidZoom(host);
  }).catch(err => {
    host.innerHTML = '<div class="no-data"><b>Diagram failed to render</b><div class="muted">' + esc(err.message || err) + '</div></div>';
  });
}

/* Interactive zoom + pan for the rendered Mermaid SVG (matches Cytoscape controls). */
function attachMermaidZoom(host) {
  const svg = host.querySelector("svg");
  if (!svg) { return; }

  const state = { scale: 1, tx: 0, ty: 0 };
  const MIN = 0.3, MAX = 6;
  const clamp = v => Math.min(MAX, Math.max(MIN, v));
  svg.style.transformOrigin = "0 0";
  const apply = () => { svg.style.transform = "translate(" + state.tx + "px," + state.ty + "px) scale(" + state.scale + ")"; };
  apply();

  // Zoom toward a point (relative to host) while keeping that point fixed.
  const zoomAt = (factor, px, py) => {
    const next = clamp(state.scale * factor);
    if (next === state.scale) { return; }
    state.tx = px - (px - state.tx) * (next / state.scale);
    state.ty = py - (py - state.ty) * (next / state.scale);
    state.scale = next;
    apply();
  };
  const center = () => { const r = host.getBoundingClientRect(); return { x: r.width / 2, y: r.height / 2 }; };

  host.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = host.getBoundingClientRect();
    zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  // Drag to pan.
  let dragging = false, sx = 0, sy = 0, otx = 0, oty = 0;
  host.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.target.closest(".mmd-controls")) { return; }
    dragging = true; sx = e.clientX; sy = e.clientY; otx = state.tx; oty = state.ty;
    host.classList.add("dragging"); e.preventDefault();
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) { return; }
    state.tx = otx + (e.clientX - sx); state.ty = oty + (e.clientY - sy); apply();
  });
  window.addEventListener("mouseup", () => { if (dragging) { dragging = false; host.classList.remove("dragging"); } });

  // Control overlay (top-right) mirroring .graph-controls.
  const controls = h("div", { class: "mmd-controls" });
  const mkBtn = (icon, title, fn) => h("button", { class: "btn", title, onClick: fn }, [h("span", { html: icon })]);
  controls.appendChild(mkBtn(ICONS.zoomIn, "Zoom in", () => { const c = center(); zoomAt(1.3, c.x, c.y); }));
  controls.appendChild(mkBtn(ICONS.zoomOut, "Zoom out", () => { const c = center(); zoomAt(1 / 1.3, c.x, c.y); }));
  controls.appendChild(mkBtn(ICONS.fit, "Reset", () => { state.scale = 1; state.tx = 0; state.ty = 0; apply(); }));
  host.appendChild(controls);
}

/* ---------- register the views namespace on the shared global ----------
   app.js consumes these via `const V = window.RTX5.V;` (was `import * as V`). */
window.RTX5.V = {
  renderOverview, renderArchBroker, renderArchSuperadmin, renderArchGlobal,
  renderServices, renderApiExplorer, renderWebsockets, renderFix,
  renderDatabase, renderRedisNats, renderDependencies, renderFrontends,
  renderAuth, renderInfra, renderSecurity, renderCoverage,
  renderMermaid, destroyCharts
};

})();
