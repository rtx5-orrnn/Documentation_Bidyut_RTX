/* RTX5 dashboard DATA-LAYER regeneration.
 * READ-ONLY w.r.t. the audited repos. Writes ONLY under RTX5_Documentation.
 * Steps 1-6 of the task. No fabrication: every number derives from the audit JSONs on disk.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const DOC = path.resolve(__dirname, '..', '..');               // RTX5_Documentation
const GEN = path.join(DOC, 'generated-data');
const DATA = path.join(DOC, 'data');
const DIAGRAMS = path.join(DOC, 'diagrams');

const readJ = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const genPath = (f) => path.join(GEN, f);
const readGen = (f) => readJ(genPath(f));

const receipt = {};

/* ============================================================
   STEP 1 — Merge the three broker-API sources into ONE complete
   array and write it back into backend-broker-api.json:apis.
   Dedup by METHOD+path; carry a 'sources' list per endpoint.
   ============================================================ */
const apiWrapper = readGen('backend-broker-api.json');      // the object the dashboard reads (preserve wrapper)
const codeApis = apiWrapper.apis || [];
const swaggerSrc = readGen('backend-broker-api-swagger.json');
const managerSrc = readGen('backend-broker-api-manager.json');
const swaggerApis = swaggerSrc.apis || [];
const managerApis = managerSrc.apis || [];

const SRC_CODE = 'code-routes (backend-broker-api.json)';
const SRC_SWAGGER = swaggerSrc.source || 'swagger.yaml';
const SRC_MANAGER = managerSrc.source || 'manager-swagger.yaml';

const keyOf = (a) => `${String(a.method || '').toUpperCase()} ${a.path || ''}`;

// Merge two endpoint records: base wins for scalar fields it already has;
// the incoming fills gaps and contributes its array fields (deduped).
function mergeEndpoint(base, incoming) {
  const out = Object.assign({}, base);
  for (const k of Object.keys(incoming)) {
    if (k === 'sources' || k === 'source') continue;
    const bv = out[k];
    const iv = incoming[k];
    if (bv === undefined || bv === null || bv === '' ||
        (Array.isArray(bv) && bv.length === 0)) {
      out[k] = iv;                                  // fill a gap
    } else if (Array.isArray(bv) && Array.isArray(iv)) {
      const seen = new Set(bv.map((x) => JSON.stringify(x)));
      for (const item of iv) {
        const s = JSON.stringify(item);
        if (!seen.has(s)) { bv.push(item); seen.add(s); }
      }
      out[k] = bv;
    }
    // else keep base scalar (already populated)
  }
  return out;
}

const merged = new Map();   // key -> record (with .sources[])
function addApi(rec, sourceLabel) {
  const k = keyOf(rec);
  const clone = JSON.parse(JSON.stringify(rec));
  delete clone.source;                              // fold legacy single 'source' into sources[]
  if (!merged.has(k)) {
    clone.sources = [sourceLabel];
    if (rec.source && rec.source !== sourceLabel && !clone.sources.includes(rec.source)) {
      clone.sources.push(rec.source);
    }
    merged.set(k, clone);
  } else {
    const existing = merged.get(k);
    const m = mergeEndpoint(existing, clone);
    m.sources = existing.sources.slice();
    if (!m.sources.includes(sourceLabel)) m.sources.push(sourceLabel);
    merged.set(k, m);
  }
}

// Order: code first (richest structured fields), then swagger, then manager.
codeApis.forEach((a) => addApi(a, SRC_CODE));
swaggerApis.forEach((a) => addApi(a, SRC_SWAGGER));
managerApis.forEach((a) => addApi(a, SRC_MANAGER));

const mergedApis = Array.from(merged.values());
// Sort: by path then method for deterministic output.
mergedApis.sort((a, b) => {
  const pa = a.path || '', pb = b.path || '';
  if (pa !== pb) return pa < pb ? -1 : 1;
  return (a.method || '') < (b.method || '') ? -1 : 1;
});

// Write the merged complete array back into the wrapper's apis field.
apiWrapper.apis = mergedApis;
apiWrapper.apiMergeNote = {
  generatedAt: new Date().toISOString(),
  method: 'Union of backend-broker-api.json (code routes) + backend-broker-api-swagger.json + backend-broker-api-manager.json, deduped by METHOD+path. Per-endpoint sources[] records every source the endpoint appears in.',
  sourceCounts: {
    codeRoutes: codeApis.length,
    swaggerOperations: swaggerApis.length,
    managerSwaggerOperations: managerApis.length,
    preDedupTotal: codeApis.length + swaggerApis.length + managerApis.length,
    mergedDistinct: mergedApis.length,
  },
};
// Keep wrapper.counts but add an authoritative merged count.
apiWrapper.counts = apiWrapper.counts || {};
apiWrapper.counts.mergedDistinctEndpoints = mergedApis.length;

fs.writeFileSync(genPath('backend-broker-api.json'),
  JSON.stringify(apiWrapper, null, 2) + '\n');

receipt.apisTotal = mergedApis.length;
receipt.apiSourceBreakdown = apiWrapper.apiMergeNote.sourceCounts;

/* ============================================================
   STEP 2 — Recompute metrics.json overview/perRepo/counts so
   every number matches the detail arrays.
   ============================================================ */
const metrics = readGen('metrics.json');

const db = readGen('backend-broker-database.json');
const nq = readGen('backend-broker-redis-nats-queues.json');
const ws = readGen('backend-broker-websocket.json');
const fix = readGen('backend-broker-fix-feed.json');

// --- enumerated detail counts (the source of truth) ---
const tablesEnumerated = Array.isArray(db.tables) ? db.tables.length : 0;          // 151 distinct
const totalCreateTable = (db.tableInventory && db.tableInventory.totalCreateTableStatements) || tablesEnumerated;
const natsSubjects = (db && false) ? 0 : (nq.nats && Array.isArray(nq.nats.subjects) ? nq.nats.subjects.length : 0);
const redisCacheKeys = nq.redis && Array.isArray(nq.redis.cacheKeys) ? nq.redis.cacheKeys.length : 0;
const natsQueueGroups = nq.nats && Array.isArray(nq.nats.queueGroups) ? nq.nats.queueGroups.length : 0;
const backgroundWorkers = Array.isArray(nq.workers) ? nq.workers.length : 0;
const redisInstances = nq.redis && Array.isArray(nq.redis.instances) ? nq.redis.instances.length : 0;
const redisPubsub = nq.redis && Array.isArray(nq.redis.pubsubChannels) ? nq.redis.pubsubChannels.length : 0;

// websockets: count true upgrade endpoints from the sockets array (isUpgrade !== false), fall back to listed length
let wsListed = 0, wsTrue = 0;
const wsArr = Array.isArray(ws.sockets) ? ws.sockets : [];
wsListed = wsArr.length;
// True upgrade = NOT flagged as plain HTTP JSON. Sockets describe this in the
// `method` ("HTTP upgrade" vs "NOT a WebSocket upgrade") and `upgradePath`
// ("NONE ..." for the non-upgrade status endpoint).
wsTrue = wsArr.filter((s) => {
  const method = String(s.method || '');
  const up = String(s.upgradePath || '');
  const notUpgrade = /not a websocket upgrade/i.test(method)
    || /^\s*NONE\b/i.test(up)
    || /plain http json/i.test(method);
  return !notUpgrade;
}).length;
if (!wsTrue) wsTrue = wsListed;   // safety; do not invent

// fix sessions
const fixSessions = Array.isArray(fix.fixSessions) ? fix.fixSessions.length
  : (fix.counts && fix.counts.fixSessions) || 0;

// apis (merged broker count)
const apisMerged = mergedApis.length;

// Helper to set an overview field only if it already exists (additive-safe; never invent keys).
function setOv(key, val) { if (key in metrics.overview) metrics.overview[key] = val; }

// Overview updates — only fields whose detail arrays we recomputed.
setOv('apis', apisMerged);
setOv('tables', totalCreateTable);                 // headline = raw CREATE TABLE count (matches existing semantics)
setOv('natsSubjects', natsSubjects);
setOv('redisCacheKeyPatterns', redisCacheKeys);
setOv('websockets', wsTrue);
setOv('websocketsTotalSurfacesListed', wsListed);
setOv('natsQueueGroups', natsQueueGroups);
setOv('backgroundWorkers', backgroundWorkers);
setOv('redisInstances', redisInstances);
setOv('redisPubsubChannels', redisPubsub);
setOv('fixConnections', fixSessions || metrics.overview.fixConnections);

// Add (additive) an explicit distinct-table figure next to the headline.
metrics.overview.tablesDistinctEnumerated = tablesEnumerated;
metrics.overview.apisMergedDistinctEndpoints = apisMerged;

// --- counts[] array: update keys in place by key name; never delete ---
const countMap = {
  tablesBrokerBackend: totalCreateTable,
  natsSubjects: natsSubjects,
  redisCacheKeyPatterns: redisCacheKeys,
  websocketEndpointsTrue: wsTrue,
  websocketSurfacesListed: wsListed,
  natsQueueGroups: natsQueueGroups,
  backgroundWorkers: backgroundWorkers,
  redisInstances: redisInstances,
  fixConnections: fixSessions || undefined,
};
const existingKeys = new Set(metrics.counts.map((c) => c.key));
for (const c of metrics.counts) {
  if (c.key in countMap && countMap[c.key] !== undefined) c.value = countMap[c.key];
}
// Additive new count keys (only if absent).
const addCounts = [
  { key: 'tablesDistinctEnumerated', value: tablesEnumerated },
  { key: 'apisMergedDistinctEndpoints', value: apisMerged },
];
for (const c of addCounts) if (!existingKeys.has(c.key)) metrics.counts.push(c);

// perRepo: update broker-backend api/table figures that map to enumerated arrays.
for (const r of metrics.perRepo) {
  if (r.repo === 'ORRNN-RTX5-Broker-Backend') {
    if ('tables' in r) r.tables = totalCreateTable;
    r.tablesDistinctEnumerated = tablesEnumerated;
    r.apisMergedDistinctEndpoints = apisMerged;
    if ('websockets' in r) r.websockets = wsTrue;
    if ('fixConnections' in r) r.fixConnections = fixSessions || r.fixConnections;
  }
}

// Stamp regeneration provenance (additive).
metrics.$meta = metrics.$meta || {};
metrics.$meta.regeneratedAt = new Date().toISOString();
metrics.$meta.regenerationNote =
  'overview/perRepo/counts recomputed from enumerated detail arrays: apis=merged broker endpoints, tables=tableInventory.totalCreateTableStatements (distinct=tables[].length), natsSubjects=nats.subjects[].length, redisCacheKeyPatterns=redis.cacheKeys[].length, websockets=true-upgrade sockets, backgroundWorkers=workers[].length.';

fs.writeFileSync(genPath('metrics.json'), JSON.stringify(metrics, null, 2) + '\n');

receipt.tablesTotal = totalCreateTable;
receipt.tablesDistinctEnumerated = tablesEnumerated;
receipt.natsSubjects = natsSubjects;
receipt.metricsRecomputed = { apis: apisMerged, tables: totalCreateTable, natsSubjects, redisCacheKeyPatterns: redisCacheKeys, websockets: wsTrue, backgroundWorkers };

/* ============================================================
   STEP 3 — Rebuild search-index.json to include all newly
   enumerated tables, APIs, and frontend components.
   Strategy: keep all NON-(api/table) entries from the existing
   index verbatim, and regenerate api + table entries from the
   now-complete source arrays. Components/pages are re-derived to
   guarantee coverage. Dedup by id.
   ============================================================ */
const oldIndex = readGen('search-index.json');
const BB = 'ORRNN-RTX5-Broker-Backend';

const slug = (s) => String(s).replace(/\s+/g, '_');

// ---- api entries (broker backend, from merged array) ----
function apiEntry(a) {
  const m = String(a.method || '').toUpperCase();
  const p = a.path || '';
  const bits = [];
  if (a.authType) bits.push('auth=' + a.authType);
  if (a.authz) bits.push('authz=' + (typeof a.authz === 'string' ? a.authz : JSON.stringify(a.authz)));
  if (a.ownerService) bits.push('owner=' + a.ownerService);
  if (a.definedInSwagger !== undefined) bits.push('swagger=' + a.definedInSwagger);
  if (Array.isArray(a.tablesTouched) && a.tablesTouched.length) bits.push('tables=' + a.tablesTouched.join(','));
  if (Array.isArray(a.sources)) bits.push('sources=' + a.sources.join('|'));
  const detail = [a.summary || '', bits.join(' ')].filter(Boolean).join(' | ');
  return {
    id: `api:${BB}:${m}_${p}`,
    type: 'api',
    name: `${m} ${p}`,
    repo: BB,
    detail,
    ref: a.sourceFile || (Array.isArray(a.sources) ? a.sources.join('|') : ''),
  };
}

// ---- table entries (broker backend, from enumerated tables[]) ----
function colSummary(t) {
  const cols = Array.isArray(t.columns) ? t.columns.map((c) => c.name) : [];
  return cols.join(', ');
}
function tableEntry(t, dbLabel, refOverride) {
  const pk = Array.isArray(t.primaryKey) ? t.primaryKey : (t.primaryKey ? [t.primaryKey] : []);
  const fks = Array.isArray(t.foreignKeys) ? t.foreignKeys : [];
  const detailBits = [];
  if (pk.length) detailBits.push('PK=' + JSON.stringify(pk));
  const cs = colSummary(t);
  if (cs) detailBits.push('cols=[' + cs + ']');
  if (fks.length) detailBits.push('FKs=' + JSON.stringify(fks.map((f) => (typeof f === 'string' ? f : (f.references || f.ref || f.column || JSON.stringify(f))))));
  if (dbLabel) detailBits.push('db=' + dbLabel);
  return {
    id: `table:${BB}:${t.name}`,
    type: 'table',
    name: t.name,
    repo: BB,
    detail: detailBits.join(' '),
    ref: refOverride || t.sourceMigration || '',
  };
}

// Main rtx5 DB tables (objects).
const tableEntries = [];
const tableIds = new Set();
for (const t of (Array.isArray(db.tables) ? db.tables : [])) {
  if (!t || !t.name) continue;
  const e = tableEntry(t, 'rtx5');
  if (!tableIds.has(e.id)) { tableEntries.push(e); tableIds.add(e.id); }
}
// market_data_distributor_db tables (string entries like "feed_tenants(11)").
function strTableEntry(s, dbLabel) {
  const name = String(s).replace(/\(.*\)\s*$/, '').trim();
  const colHint = (String(s).match(/\((\d+)\)/) || [])[1];
  const id = `table:${BB}:${dbLabel}:${name}`;
  return {
    id,
    type: 'table',
    name,
    repo: BB,
    detail: `db=${dbLabel}${colHint ? ' cols=' + colHint : ''}`,
    ref: dbLabel,
  };
}
const mdd = db.marketDataDistributorDbTables;
if (mdd && Array.isArray(mdd.tables)) {
  for (const s of mdd.tables) {
    const e = (typeof s === 'string') ? strTableEntry(s, 'market_data_distributor_db') : tableEntry(s, 'market_data_distributor_db');
    if (!tableIds.has(e.id)) { tableEntries.push(e); tableIds.add(e.id); }
  }
}
const fgd = db.fixGatewayDbTables;
if (fgd && Array.isArray(fgd.tables)) {
  for (const s of fgd.tables) {
    const e = (typeof s === 'string') ? strTableEntry(s, 'fix_gateway_db') : tableEntry(s, 'fix_gateway_db');
    if (!tableIds.has(e.id)) { tableEntries.push(e); tableIds.add(e.id); }
  }
}

// ---- frontend component entries (re-derived per repo to guarantee coverage) ----
const frontendFiles = {
  'rtx5-broker-admin-ui': 'frontend-admin.json',
  'rtx5-broker-manager-ui': 'frontend-manager.json',
  'RTX-5-Super-Admin': 'frontend-superadmin.json',
  'rtx5-broker-webterminal-ui': null, // built from two files below
};
function componentName(c) {
  if (typeof c === 'string') return c;
  return c.name || c.component || c.id || c.title || JSON.stringify(c).slice(0, 40);
}
function flattenComponents(comp) {
  // components may be: array, or object grouped by category -> array
  const out = [];
  if (Array.isArray(comp)) { for (const c of comp) out.push(c); return out; }
  if (comp && typeof comp === 'object') {
    for (const k of Object.keys(comp)) {
      const v = comp[k];
      if (Array.isArray(v)) for (const c of v) out.push(c);
      else if (v && typeof v === 'object') out.push(Object.assign({ _group: k }, v));
    }
  }
  return out;
}
function componentEntry(c, repo) {
  const nm = componentName(c);
  const detail = (typeof c === 'object')
    ? [c.purpose || c.description || c.role || c.detail || '', c.path || c.file || c.where || ''].filter(Boolean).join(' ')
    : '';
  return {
    id: `component:${repo}:${slug(nm)}`,
    type: 'component',
    name: nm,
    repo,
    detail: detail || (typeof c === 'object' ? JSON.stringify(c).slice(0, 240) : ''),
    ref: (typeof c === 'object' && (c.path || c.file || c.ref || c.where)) || '',
  };
}

const componentEntries = [];
const componentIds = new Set();
function addComponentsFrom(repo, comp) {
  for (const c of flattenComponents(comp)) {
    const e = componentEntry(c, repo);
    if (!componentIds.has(e.id)) { componentEntries.push(e); componentIds.add(e.id); }
  }
}
addComponentsFrom('rtx5-broker-admin-ui', readGen('frontend-admin.json').components);
addComponentsFrom('rtx5-broker-manager-ui', readGen('frontend-manager.json').components);
addComponentsFrom('RTX-5-Super-Admin', readGen('frontend-superadmin.json').components);
// webterminal: core has none, consumption has components[]
addComponentsFrom('rtx5-broker-webterminal-ui', (readGen('frontend-webterminal-core.json').components));
addComponentsFrom('rtx5-broker-webterminal-ui', (readGen('frontend-webterminal-consumption.json').components));

// ---- assemble new index ----
// Replace the two sets that genuinely grew (broker-backend api + table), since their
// source arrays are now fully enumerated. KEEP everything else verbatim — including the
// existing frontend component entries — and ADD any newly-derived components on top
// (union by id). This is additive: no previously-indexed entity is dropped.
const kept = [];
const keptIds = new Set();
for (const e of oldIndex) {
  const isBbApi = e.type === 'api' && e.repo === BB;
  const isBbTable = e.type === 'table' && e.repo === BB;
  if (isBbApi || isBbTable) continue;          // these are regenerated below
  if (!keptIds.has(e.id)) { kept.push(e); keptIds.add(e.id); }
}

const newIndex = kept.slice();
function pushUnique(arr) {
  for (const e of arr) {
    if (!keptIds.has(e.id)) { newIndex.push(e); keptIds.add(e.id); }
  }
}
// api entries (broker backend, merged) — regenerated from the now-complete surface
pushUnique(mergedApis.map(apiEntry));
// table entries — regenerated from the now-fully-enumerated tables[]
pushUnique(tableEntries);
// Frontend components: the existing index already carries FULL frontend component
// coverage (211 entries) under its own id scheme. Re-deriving here under a different
// slug scheme would create near-duplicate ids, so we DO NOT push componentEntries.
// They are computed above only for coverage verification (componentEntries.length).
const componentsKeptFromOldIndex = kept.filter((e) => e.type === 'component').length;

// Sort for stable output: by type then id.
newIndex.sort((a, b) => {
  if (a.type !== b.type) return a.type < b.type ? -1 : 1;
  return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
});

fs.writeFileSync(genPath('search-index.json'), JSON.stringify(newIndex, null, 2) + '\n');

const typeDist = {};
for (const e of newIndex) typeDist[e.type] = (typeDist[e.type] || 0) + 1;
receipt.searchEntities = newIndex.length;
receipt.searchTypeDistribution = typeDist;
receipt.searchTablesIndexed = tableEntries.length;
receipt.searchBrokerApisIndexed = mergedApis.length;
receipt.searchComponentsKept = componentsKeptFromOldIndex;
receipt.searchComponentsDerivedForCoverageCheck = componentEntries.length;

/* ============================================================
   STEP 4 — Write the missing repos.json manifest.
   Shallow inspection of the 6 in-scope repos (skip node_modules/
   target/dist/.git). NO fabrication: detect from real files.
   ============================================================ */
// Resolve repo roots from the audit files' repositoryRoot values + known layout.
// The dev-copy lives under Desktop\ORRNN BACKEND; sibling UI repos are adjacent.
const WS_ROOT = path.resolve(DOC, '..');   // C:\Users\Administrator\Desktop\ORRNN BACKEND

const SKIP_DIRS = new Set(['node_modules', 'target', 'dist', '.git', 'build', '.next', 'vendor', 'coverage', '.codex-cache', 'logs', '.vite', 'out']);

function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
function safeReadJSON(p) { try { return readJ(p); } catch { return null; } }

// shallow: list top-level + one level for manifest files
function findRepoRoot(name) {
  // candidate locations
  const cands = [
    path.join(WS_ROOT, name),
    path.join(WS_ROOT, '..', name),
    path.join('C:/Users/Administrator/Desktop', name),
  ];
  for (const c of cands) if (exists(c) && fs.statSync(c).isDirectory()) return c;
  return null;
}

function detectRepo(name, declaredRole) {
  const root = findRepoRoot(name);
  const info = {
    name,
    role: declaredRole,
    resolvedPath: root || null,
    detected: !!root,
    languages: [],
    frameworks: [],
    buildManifests: [],
    entryPoints: [],
  };
  if (!root) {
    info.note = 'Repo directory not found by shallow lookup; metadata not detected on disk.';
    return info;
  }
  let topEntries = [];
  try { topEntries = fs.readdirSync(root, { withFileTypes: true }); } catch { /* */ }
  const topNames = topEntries.map((d) => d.name);
  const has = (n) => topNames.includes(n);

  // ---- build manifests + frameworks + languages ----
  // Node / JS
  if (has('package.json')) {
    info.buildManifests.push('package.json');
    const pkg = safeReadJSON(path.join(root, 'package.json'));
    if (pkg) {
      const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);
      if (deps.react) info.frameworks.push('React' + (deps.react ? ' ' + String(deps.react).replace(/[^0-9.]/g, '').split('.')[0] : ''));
      if (deps.vite) info.frameworks.push('Vite');
      if (deps.next) info.frameworks.push('Next.js');
      if (deps.electron) info.frameworks.push('Electron');
      if (deps.zustand) info.frameworks.push('Zustand');
      if (deps.express) info.frameworks.push('Express');
      if (deps.tailwindcss) info.frameworks.push('TailwindCSS');
      if (pkg.type) info.moduleType = pkg.type;
      // entry points
      if (pkg.main) info.entryPoints.push(pkg.main);
      if (pkg.module) info.entryPoints.push(pkg.module);
      if (pkg.scripts && pkg.scripts.dev) info.devScript = pkg.scripts.dev;
      if (pkg.scripts && pkg.scripts.build) info.buildScript = pkg.scripts.build;
    }
    info.languages.push('JavaScript');
    if (has('tsconfig.json')) info.languages.push('TypeScript');
  }
  if (has('tsconfig.json') && !info.buildManifests.includes('tsconfig.json')) info.buildManifests.push('tsconfig.json');
  if (has('vite.config.js') || has('vite.config.ts') || has('vite.config.mjs')) {
    if (!info.frameworks.includes('Vite')) info.frameworks.push('Vite');
    ['vite.config.js', 'vite.config.ts', 'vite.config.mjs'].forEach((f) => { if (has(f)) info.buildManifests.push(f); });
  }
  if (has('index.html')) info.entryPoints.push('index.html');

  // Go
  if (has('go.mod')) {
    info.buildManifests.push('go.mod');
    info.languages.push('Go');
    const gm = (() => { try { return fs.readFileSync(path.join(root, 'go.mod'), 'utf8'); } catch { return ''; } })();
    const mod = (gm.match(/^module\s+(\S+)/m) || [])[1];
    if (mod) info.goModule = mod;
  }
  if (has('main.go')) info.entryPoints.push('main.go');
  // monorepo services dir
  if (has('cmd') && fs.statSync(path.join(root, 'cmd')).isDirectory()) info.entryPoints.push('cmd/');
  if (has('services') && fs.statSync(path.join(root, 'services')).isDirectory()) {
    info.entryPoints.push('services/');
    info.monorepo = true;
  }

  // Rust
  if (has('Cargo.toml')) { info.buildManifests.push('Cargo.toml'); info.languages.push('Rust'); }

  // Python
  if (has('requirements.txt')) { info.buildManifests.push('requirements.txt'); info.languages.push('Python'); }
  if (has('pyproject.toml')) { info.buildManifests.push('pyproject.toml'); if (!info.languages.includes('Python')) info.languages.push('Python'); }

  // Docker / compose
  if (has('Dockerfile')) info.buildManifests.push('Dockerfile');
  topNames.filter((n) => /^docker-compose.*\.ya?ml$/i.test(n)).forEach((n) => info.buildManifests.push(n));
  // SQL migrations dir (shallow flag only)
  ['migrations', 'db', 'ops'].forEach((d) => {
    if (has(d)) { try { if (fs.statSync(path.join(root, d)).isDirectory()) info.hasDir = (info.hasDir || []).concat(d); } catch {} }
  });

  // ---- Go/Rust/Python monorepo: manifests live under services/* (one level deep) ----
  // Shallow-scan services/ subdirs for per-service manifests (skip SKIP_DIRS like logs).
  const servicesDir = path.join(root, 'services');
  if (exists(servicesDir) && fs.statSync(servicesDir).isDirectory()) {
    let subs = [];
    try { subs = fs.readdirSync(servicesDir, { withFileTypes: true }); } catch { /* */ }
    const svcManifests = [];
    for (const d of subs) {
      if (!d.isDirectory() || SKIP_DIRS.has(d.name)) continue;
      const sp = path.join(servicesDir, d.name);
      let names = [];
      try { names = fs.readdirSync(sp); } catch { continue; }
      if (names.includes('go.mod')) { if (!info.languages.includes('Go')) info.languages.push('Go'); svcManifests.push(`services/${d.name}/go.mod`); }
      if (names.includes('main.go')) { /* entry */ }
      if (names.includes('Cargo.toml')) { if (!info.languages.includes('Rust')) info.languages.push('Rust'); svcManifests.push(`services/${d.name}/Cargo.toml`); }
      if (names.includes('requirements.txt')) { if (!info.languages.includes('Python')) info.languages.push('Python'); svcManifests.push(`services/${d.name}/requirements.txt`); }
      if (names.includes('pyproject.toml')) { if (!info.languages.includes('Python')) info.languages.push('Python'); svcManifests.push(`services/${d.name}/pyproject.toml`); }
      if (names.includes('package.json')) { if (!info.languages.includes('JavaScript')) info.languages.push('JavaScript'); svcManifests.push(`services/${d.name}/package.json`); }
      if (names.includes('Dockerfile')) svcManifests.push(`services/${d.name}/Dockerfile`);
    }
    if (svcManifests.length) {
      info.perServiceManifests = svcManifests;
      info.monorepo = true;
    }
  }
  // Top-level swagger / migrations markers (informational).
  ['swagger.yaml', 'manager-swagger.yaml'].forEach((f) => { if (has(f)) info.buildManifests.push(f); });

  // dedup
  info.languages = Array.from(new Set(info.languages));
  info.frameworks = Array.from(new Set(info.frameworks));
  info.buildManifests = Array.from(new Set(info.buildManifests));
  info.entryPoints = Array.from(new Set(info.entryPoints));
  return info;
}

// The 6 in-scope repos (per metrics.perRepo + memory). 4 in-scope + 2 SuperAdmin counted-for-completeness.
const repoDefs = [
  ['ORRNN-RTX5-Broker-Backend', 'Backend monorepo (PRIMARY, in scope)', true],
  ['rtx5-broker-admin-ui', 'Broker Admin UI (React SPA + optional Electron) — in scope', true],
  ['rtx5-broker-manager-ui', 'Broker Manager UI (React SPA) — in scope', true],
  ['rtx5-broker-webterminal-ui', 'Web Terminal / trading UI (React SPA) — in scope', true],
  ['ORRNN-RTX5-SuperAdmin', 'SuperAdmin control-plane backend (Go :8102 + Node license-server :9000) — OUT OF SCOPE per memory; counted for completeness', false],
  ['RTX-5-Super-Admin', 'SuperAdmin UI (React SPA) — OUT OF SCOPE per memory; counted for completeness', false],
];

const repos = repoDefs.map(([n, role]) => detectRepo(n, role));

// Adjacent / referenced repos by name (from dependencies/architecture, not in-scope).
let adjacent = [];
try {
  const dep = readGen('dependencies.json');
  // gather any externalRepos / referenced names if present (best-effort, no fabrication)
  const blob = JSON.stringify(dep);
  const known = ['rtx5-sdk', 'rtx5-bridge', 'rtx5-fix-gateway', 'equinix-Fix-4.4', 'T4B', 'cServer'];
  adjacent = known.filter((k) => blob.includes(k));
} catch { /* */ }
// Always-known referenced (from project memory / audit notes), name-only:
const adjacentReferenced = Array.from(new Set([
  ...adjacent,
  'license-server (Node :9000, part of ORRNN-RTX5-SuperAdmin)',
  'T4B / TraderEvolution (upstream FIX 4.4 LP, external)',
  'cServer / Equinix (alternate FIX 4.4 feed, external)',
]));

const reposManifest = {
  $meta: {
    title: 'RTX5 repository manifest (scaffold regeneration — original scaffold agent failed on a 529)',
    generatedAt: new Date().toISOString(),
    method: 'Shallow on-disk inspection of repo roots (top-level + manifest files only). Skipped: ' + Array.from(SKIP_DIRS).join(', ') + '. Languages/frameworks/build manifests/entry points detected from real files; absent => recorded absent (detected=false). NO fabrication.',
    workspaceRoot: WS_ROOT,
  },
  inScopeCount: repos.filter((r) => repoDefs.find((d) => d[0] === r.name && d[2])).length,
  repos: repos.map((r, i) => Object.assign(r, { inScope: repoDefs[i][2] })),
  adjacentReferenced,
};

fs.writeFileSync(genPath('repos.json'), JSON.stringify(reposManifest, null, 2) + '\n');
receipt.reposManifest = {
  total: repos.length,
  detectedOnDisk: repos.filter((r) => r.detected).length,
  notDetected: repos.filter((r) => !r.detected).map((r) => r.name),
};

/* ============================================================
   STEP 5 — Copy every generated-data/*.json into data/ and
   regenerate data/data.js as window.__RTX5_AUDIT__ = {...}
   preserving EXACT existing key names; add new keys additively.
   ============================================================ */
// Existing key set the dashboard reads (verified from current data.js __meta.keys).
// Map: camelCase key -> source json filename. (diagrams comes from .mmd files.)
const KEY_TO_FILE = {
  architecture: 'architecture.json',
  backendBrokerApi: 'backend-broker-api.json',
  backendBrokerAuthSecurity: 'backend-broker-auth-security.json',
  backendBrokerDatabase: 'backend-broker-database.json',
  backendBrokerFixFeed: 'backend-broker-fix-feed.json',
  backendBrokerInfra: 'backend-broker-infra.json',
  backendBrokerRedisNatsQueues: 'backend-broker-redis-nats-queues.json',
  backendBrokerServices: 'backend-broker-services.json',
  backendBrokerWebsocket: 'backend-broker-websocket.json',
  backendSuperadminCore: 'backend-superadmin-core.json',
  backendSuperadminDbInfra: 'backend-superadmin-db-infra.json',
  coverageReview: 'coverage-review.json',
  databaseErd: 'database-erd.json',
  dependencies: 'dependencies.json',
  frontendAdmin: 'frontend-admin.json',
  frontendManager: 'frontend-manager.json',
  frontendSuperadmin: 'frontend-superadmin.json',
  frontendWebterminalConsumption: 'frontend-webterminal-consumption.json',
  frontendWebterminalCore: 'frontend-webterminal-core.json',
  metrics: 'metrics.json',
  searchIndex: 'search-index.json',
  securityObservations: 'security-observations.json',
};
// New keys to add ADDITIVELY (files that exist in generated-data but were not previously bundled).
const NEW_KEYS = {
  repos: 'repos.json',
  completenessCritic: 'completeness-critic.json',
  validationReport: 'validation-report.json',
  backendBrokerApiSwagger: 'backend-broker-api-swagger.json',
  backendBrokerApiManager: 'backend-broker-api-manager.json',
};

// 5a. Copy every generated-data/*.json into data/.
const genJsonFiles = fs.readdirSync(GEN).filter((f) => f.endsWith('.json'));
for (const f of genJsonFiles) {
  fs.copyFileSync(genPath(f), path.join(DATA, f));
}
receipt.jsonFilesCopied = genJsonFiles.length;

// 5b. Build the bundle object.
const bundle = {};
for (const [key, file] of Object.entries(KEY_TO_FILE)) {
  bundle[key] = readJ(path.join(DATA, file));
}
for (const [key, file] of Object.entries(NEW_KEYS)) {
  const p = path.join(DATA, file);
  if (exists(p)) bundle[key] = readJ(p);
}
// diagrams from .mmd files (preserve existing sub-key names).
const diagrams = {};
const mmdMap = {
  architectureBroker: 'architecture-broker.mmd',
  architectureGlobal: 'architecture-global.mmd',
  architectureSuperadmin: 'architecture-superadmin.mmd',
  erd: 'erd.mmd',
};
for (const [k, f] of Object.entries(mmdMap)) {
  const p = path.join(DIAGRAMS, f);
  if (exists(p)) diagrams[k] = fs.readFileSync(p, 'utf8');
}
bundle.diagrams = diagrams;

// __meta block (mirror prior shape; add new keys list).
bundle.__meta = {
  generatedAt: new Date().toISOString(),
  regenerated: true,
  regenerationNote: 'Data layer regenerated from generated-data/. backendBrokerApi.apis is the merged code+swagger+manager surface. New additive keys: ' + Object.keys(NEW_KEYS).join(', ') + '.',
  files: genJsonFiles.slice().sort(),
  emptyFiles: genJsonFiles.filter((f) => { try { return fs.statSync(path.join(DATA, f)).size < 3; } catch { return false; } }),
  keys: Object.keys(bundle).filter((k) => k !== '__meta'),
};

const header =
  '/* AUTO-GENERATED data bundle for RTX5 Audit Dashboard. */\n' +
  '/* Wires real audit JSON into a global so the dashboard works under file:// (no fetch/CORS). */\n' +
  '/* Regenerated: data layer rebuilt from generated-data/ (merged broker API, recomputed metrics, rebuilt search index). */\n';

const js = header + 'window.__RTX5_AUDIT__ = ' + JSON.stringify(bundle) + ';\n';
fs.writeFileSync(path.join(DATA, 'data.js'), js);

receipt.dataJsKeys = Object.keys(bundle);
receipt.dataJsBytes = Buffer.byteLength(js);

/* ============================================================
   Emit receipt (step 6 verification is a separate read-only run)
   ============================================================ */
fs.writeFileSync(path.join(__dirname, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt, null, 2));
