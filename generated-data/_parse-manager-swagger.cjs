// Read-only parser for manager-swagger.yaml -> backend-broker-api-manager.json
const fs = require('fs');
const path = require('path');
const GLOBAL_MODULES = 'C:/Users/Administrator/AppData/Roaming/npm/node_modules';
const yaml = require(path.join(GLOBAL_MODULES, 'js-yaml'));

const SRC = 'C:/Users/Administrator/Desktop/ORRNN BACKEND/ORRNN-RTX5-Broker-Backend/manager-swagger.yaml';
const OUT = 'C:/Users/Administrator/Desktop/ORRNN BACKEND/RTX5_Documentation/generated-data/backend-broker-api-manager.json';

const raw = fs.readFileSync(SRC, 'utf8');
const doc = yaml.load(raw);

// Build a quick line-index for $ref resolution brevity (we summarize, not fully inline)
function refName(ref) {
  if (!ref) return null;
  const parts = String(ref).split('/');
  return parts[parts.length - 1];
}

// Brief summary of a schema object (one level deep, names + types)
function briefSchema(schema, depth = 0) {
  if (!schema || typeof schema !== 'object') return null;
  if (schema.$ref) return { ref: refName(schema.$ref) };
  const out = {};
  if (schema.type) out.type = schema.type;
  if (schema.format) out.format = schema.format;
  if (schema.enum) out.enum = schema.enum;
  if (schema.items) {
    out.items = schema.items.$ref ? { ref: refName(schema.items.$ref) }
      : (schema.items.type ? { type: schema.items.type } : briefSchema(schema.items, depth + 1));
  }
  if (schema.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      if (v && v.$ref) out.properties[k] = { ref: refName(v.$ref) };
      else {
        const p = {};
        if (v.type) p.type = v.type;
        if (v.format) p.format = v.format;
        if (v.enum) p.enum = v.enum;
        if (v.items) p.items = v.items.$ref ? { ref: refName(v.items.$ref) } : (v.items.type ? { type: v.items.type } : 'object');
        out.properties[k] = p;
      }
    }
  }
  if (schema.required) out.required = schema.required;
  return out;
}

// Summarize request body / parameters
function briefRequest(op) {
  const req = {};
  // query/path/header params
  if (Array.isArray(op.parameters) && op.parameters.length) {
    req.parameters = op.parameters.map(p => {
      const o = { name: p.name, in: p.in };
      if (p.required) o.required = true;
      if (p.schema) {
        if (p.schema.type) o.type = p.schema.type;
        if (p.schema.enum) o.enum = p.schema.enum;
        if (p.schema.format) o.format = p.schema.format;
      }
      return o;
    });
  }
  if (op.requestBody) {
    const rb = op.requestBody;
    req.requestBody = {};
    if (rb.required) req.requestBody.required = true;
    const content = rb.content || {};
    const ct = Object.keys(content)[0];
    if (ct) {
      req.requestBody.contentType = ct;
      const sch = content[ct] && content[ct].schema;
      if (sch) req.requestBody.schema = sch.$ref ? { ref: refName(sch.$ref) } : briefSchema(sch);
    }
  }
  return Object.keys(req).length ? req : null;
}

// Summarize responses
function briefResponses(op) {
  if (!op.responses) return null;
  const out = {};
  for (const [code, r] of Object.entries(op.responses)) {
    const entry = {};
    if (r.description) entry.description = r.description;
    const content = r.content || {};
    const ct = Object.keys(content)[0];
    if (ct) {
      entry.contentType = ct;
      const sch = content[ct] && content[ct].schema;
      if (sch) entry.schema = sch.$ref ? { ref: refName(sch.$ref) } : briefSchema(sch);
    }
    out[code] = entry;
  }
  return out;
}

// Determine auth: a security: [] (empty array) means no auth required (public override).
// Otherwise inherit global security (SessionToken) if present.
const globalSecurity = doc.security || [];
function authInfo(op) {
  let security;
  if (op.security !== undefined) security = op.security;
  else security = globalSecurity;
  // security is array of objects. Empty array => no auth.
  if (Array.isArray(security) && security.length === 0) {
    return { authType: 'none', schemes: [] };
  }
  const schemes = [];
  for (const reqObj of (security || [])) {
    for (const k of Object.keys(reqObj)) schemes.push(k);
  }
  if (schemes.length === 0) return { authType: 'none', schemes: [] };
  return { authType: schemes.join('+'), schemes };
}

const apis = [];
const methods = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];
const paths = doc.paths || {};
for (const [p, pathItem] of Object.entries(paths)) {
  if (!pathItem || typeof pathItem !== 'object') continue;
  // path-level parameters (rare) merged later if present
  const pathLevelParams = pathItem.parameters || null;
  for (const method of methods) {
    const op = pathItem[method];
    if (!op) continue;
    const auth = authInfo(op);
    // authz: derive from description / tags heuristics; we only record what's stated.
    // Look for explicit authz hints in description (broker scope, dealer, etc.)
    let authz = null;
    const descSrc = (op.description || '') + ' ' + (op.summary || '');
    const authzHints = [];
    if (/broker[_ ]?id|scoped to .*broker|own broker/i.test(descSrc)) authzHints.push('broker-scoped');
    if (/dealer/i.test(op.tags ? op.tags.join(' ') : '')) authzHints.push('dealer');
    if (/permission|role|RBAC|requires .*role/i.test(descSrc)) authzHints.push('role/permission');
    if (authzHints.length) authz = authzHints.join('; ');

    const mergedOp = Object.assign({}, op);
    if (pathLevelParams && !op.parameters) mergedOp.parameters = pathLevelParams;
    else if (pathLevelParams && op.parameters) mergedOp.parameters = pathLevelParams.concat(op.parameters);

    apis.push({
      method: method.toUpperCase(),
      path: p,
      summary: op.summary || null,
      requestSchema: briefRequest(mergedOp),
      responseSchema: briefResponses(op),
      authType: auth.authType,
      authz: authz,
      tags: op.tags || [],
      source: 'manager-swagger.yaml',
      definedInSwagger: true,
    });
  }
}

const result = { source: 'manager-swagger.yaml', apis };
fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8');

// Diagnostics
const byMethod = {};
const byTag = {};
const byAuth = {};
for (const a of apis) {
  byMethod[a.method] = (byMethod[a.method] || 0) + 1;
  byAuth[a.authType] = (byAuth[a.authType] || 0) + 1;
  for (const t of a.tags) byTag[t] = (byTag[t] || 0) + 1;
}
console.log(JSON.stringify({
  apisFromManagerSwagger: apis.length,
  distinctPaths: new Set(apis.map(a => a.path)).size,
  byMethod, byAuth,
  tagCount: Object.keys(byTag).length,
  globalSecurity,
  outBytes: fs.statSync(OUT).size
}, null, 2));
