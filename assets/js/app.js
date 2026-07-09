/* ============================================================
   app.js — entry point: nav, router, boot
   Classic script (no ES modules) — depends on window.RTX5
   (util.js, graph.js, search.js, views.js loaded before this file).
   ============================================================ */
(function () {
  "use strict";

  window.RTX5 = window.RTX5 || {};
  const { AUDIT, h, $, $$, clear, fmtNum, get, ICONS, initSearch } = window.RTX5;
  const V = window.RTX5.V;

/* Section registry. badge = function(AUDIT) -> count/string */
const SECTIONS = [
  { group: "Overview", items: [
    { id: "overview", label: "Executive Overview", icon: ICONS.overview, render: V.renderOverview },
  ]},
  { group: "Architecture", items: [
    { id: "arch-broker", label: "Broker Architecture", icon: ICONS.broker, render: V.renderArchBroker, badge: () => count(get(AUDIT, "architecture.broker.nodes")) },
    { id: "arch-superadmin", label: "Super Admin Architecture", icon: ICONS.shield, render: V.renderArchSuperadmin, badge: () => count(get(AUDIT, "architecture.superadmin.nodes")) },
    { id: "arch-global", label: "Global System", icon: ICONS.globe, render: V.renderArchGlobal, badge: () => count(get(AUDIT, "architecture.global.nodes")) },
  ]},
  { group: "Services & Interfaces", items: [
    { id: "services", label: "Backend Services", icon: ICONS.server, render: V.renderServices, badge: () => count(get(AUDIT, "backendBrokerServices.services")) },
    { id: "api", label: "API Explorer", icon: ICONS.api, render: V.renderApiExplorer, badge: () => count(get(AUDIT, "backendBrokerApi.apis")) },
    { id: "websockets", label: "WebSocket Explorer", icon: ICONS.socket, render: V.renderWebsockets, badge: () => wsBadge() },
    { id: "fix", label: "FIX / Feeds / gRPC", icon: ICONS.fix, render: V.renderFix, badge: () => count(get(AUDIT, "backendBrokerFixFeed.fixSessions")) },
  ]},
  { group: "Data & Messaging", items: [
    { id: "database", label: "Database", icon: ICONS.database, render: V.renderDatabase, badge: () => get(AUDIT, "backendBrokerDatabase.tableInventory.totalCreateTableStatements") },
    { id: "redis-nats", label: "Redis / NATS / Queues", icon: ICONS.queue, render: V.renderRedisNats, badge: () => count(get(AUDIT, "backendBrokerRedisNatsQueues.nats.subjects")) },
    { id: "dependencies", label: "Dependency Graph", icon: ICONS.graph, render: V.renderDependencies, badge: () => count(get(AUDIT, "dependencies.nodes")) },
  ]},
  { group: "Frontend & Security", items: [
    { id: "frontends", label: "Frontend Analysis", icon: ICONS.layout, render: V.renderFrontends, badge: () => "4" },
    { id: "auth", label: "Auth & RBAC", icon: ICONS.lock, render: V.renderAuth, badge: () => count(get(AUDIT, "backendBrokerAuthSecurity.roles")) },
    { id: "infra", label: "Infrastructure", icon: ICONS.infra, render: V.renderInfra, badge: () => count(get(AUDIT, "backendBrokerInfra.docker")) },
    { id: "security", label: "Security Observations", icon: ICONS.alert, render: V.renderSecurity, badge: () => count(get(AUDIT, "securityObservations.observations")) },
    { id: "coverage", label: "Coverage Report", icon: ICONS.check, render: V.renderCoverage, badge: () => get(AUDIT, "coverageReview.verdict") },
  ]},
];
const ALL = SECTIONS.flatMap(g => g.items);
function count(arr) { return Array.isArray(arr) ? arr.length : (arr || 0); }

/* WebSocket badge: total listed surfaces vs true WS upgrades, both derived from sockets[] (no hardcoded numbers). */
function wsBadge() {
  const socks = get(AUDIT, "backendBrokerWebsocket.sockets");
  if (!Array.isArray(socks) || !socks.length) return count(socks);
  const total = socks.length;
  const isTrueWs = s => /upgrade/i.test(String(s && s.method || "")) && !/not a websocket/i.test(String(s && s.method || ""));
  const trueCount = socks.filter(isTrueWs).length;
  return trueCount === total ? String(total) : `${total} (${trueCount} true)`;
}

function buildSidebar(navigate) {
  const nav = $("#sidebar-nav");
  clear(nav);
  SECTIONS.forEach(group => {
    nav.appendChild(h("div", { class: "nav-group-label", text: group.group }));
    group.items.forEach(item => {
      const badge = item.badge ? item.badge() : null;
      const el = h("div", { class: "nav-item", dataset: { id: item.id }, onClick: () => navigate(item.id) }, [
        h("span", { class: "ni-icon", html: item.icon }),
        h("span", { text: item.label }),
        badge != null && badge !== "" ? h("span", { class: "ni-badge", text: typeof badge === "number" ? fmtNum(badge) : badge }) : null
      ]);
      nav.appendChild(el);
    });
  });
}

let currentId = null;
function navigate(id, hit) {
  const section = ALL.find(s => s.id === id) || ALL[0];
  if (currentId === section.id && !hit) { /* re-render anyway for fresh state */ }
  currentId = section.id;
  V.destroyCharts();
  $$(".nav-item").forEach(n => n.classList.toggle("active", n.dataset.id === section.id));
  const main = $("#main");
  clear(main);
  const view = h("div", { class: "view", id: "view-" + section.id });
  main.appendChild(view);
  main.scrollTop = 0;
  try {
    section.render(view);
  } catch (err) {
    view.appendChild(h("div", { class: "err-box" }, [
      h("h2", { text: "Render error in section: " + section.label }),
      h("p", { text: "This section failed to render. The data may have an unexpected shape." }),
      h("code", { text: (err && err.stack) || String(err) })
    ]));
    console.error("Render error", section.id, err);
  }
  // update hash
  if (location.hash !== "#" + section.id) history.replaceState(null, "", "#" + section.id);
  // close mobile sidebar
  $("#sidebar").classList.remove("open");
}

function boot() {
  // sanity: data present?
  if (!window.__RTX5_AUDIT__ || !Object.keys(window.__RTX5_AUDIT__).length) {
    document.getElementById("main").innerHTML = '<div class="err-box"><h2>Audit data not loaded</h2><p>data/data.js did not populate <code>window.__RTX5_AUDIT__</code>. Ensure the file exists and is included before the app module.</p></div>';
    hideSplash();
    return;
  }

  buildSidebar(navigate);
  initSearch((view, hit) => {
    navigate(view, hit);
    // shallow highlight: scroll to a matching mono cell by name after render
    if (hit && hit.name) {
      setTimeout(() => {
        const needle = String(hit.name).toLowerCase();
        const cell = $$("#main .mono").find(el => el.textContent.toLowerCase().includes(needle));
        if (cell) {
          const tr = cell.closest("tr");
          (tr || cell).scrollIntoView({ behavior: "smooth", block: "center" });
          if (tr) { tr.style.transition = "background .3s"; tr.style.background = "rgba(76,141,255,.18)"; setTimeout(() => tr.style.background = "", 1600); }
        }
      }, 380);
    }
  });

  // hamburger (mobile)
  const ham = $("#hamburger");
  if (ham) ham.addEventListener("click", () => $("#sidebar").classList.toggle("open"));

  // initial route from hash
  const initial = (location.hash || "").replace("#", "");
  navigate(ALL.find(s => s.id === initial) ? initial : "overview");

  window.addEventListener("hashchange", () => {
    const id = (location.hash || "").replace("#", "");
    if (ALL.find(s => s.id === id) && id !== currentId) navigate(id);
  });

  hideSplash();
}

function hideSplash() {
  const sp = $("#splash");
  if (sp) { setTimeout(() => { sp.classList.add("hide"); setTimeout(() => sp.remove(), 450); }, 250); }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

})();
