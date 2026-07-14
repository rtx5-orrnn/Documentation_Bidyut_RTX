# RTX5 Swagger / OpenAPI Index

Updated: 2026-07-09

This index maps the current Swagger/OpenAPI artifacts to the backend services that own them. It was refreshed from the current checked-out route registrations in:

- `ORRNN-RTX5-Broker-Backend/services/gateway/main.go
`
- `ORRNN-RTX5-Broker-Backend/services/RTX5-Manager-Admin-Backend/manager-backend/main.go`
- `ORRNN-RTX5-Broker-Backend/services/bridge/main.go`
- `ORRNN-RTX5-Broker-Backend/services/history-backend/main.go`
- `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/main.go`

For the complete extracted method/path inventory, use [API_Routes_Index.md](API_Routes_Index.md); the machine-readable route rows are in [data/api-routes-index.json](data/api-routes-index.json). That full route index is intentionally broader than this curated Swagger overview and also preserves Webterminal and License Server rows where present.

YAML validation was performed with Python `yaml.safe_load`; all five included OpenAPI YAML artifacts parsed successfully. The standalone `ORRNN-RTX5-SuperAdmin/services/license-server-SuperAdmin/swagger.yaml` also exists, but it is scoped out of this broker/SuperAdmin control-plane index because it documents the separate license-server service and was not part of the refreshed route inventory below. No automatic full regeneration tool was found in this workspace, so existing hand-maintained Swagger files were not mass-rewritten.

## Artifacts

| Artifact | Owner service | Served by | Current shape | Major route groups |
|---|---|---|---|---|
| `ORRNN-RTX5-Broker-Backend/swagger.yaml` | Broker Core Gateway aggregate | Gateway `/swagger.yaml`; Gateway UI `/swagger`; also includes cross-service sections | OpenAPI 3.0.3, 108 paths, 118 operations | `/health`, `/ws/v2`, `/api/v2/auth/*`, broker discovery, market data, accounts, trading, pending/OCO orders, copy trading, prop firm, watchlist, notifications, webhooks, alerts, support, contests, public demo, selected history/news routes |
| `ORRNN-RTX5-Broker-Backend/manager-swagger.yaml` | Legacy/root Manager API artifact | Gateway `/manager-swagger.yaml` | OpenAPI 3.0.3, 410 paths, 414 operations | MT5-style manager endpoints, connection/session, accounts/users/groups, positions/orders/deals, ticks/symbols/sessions, IB, PAMM/MAM, prop firm, risk, reporting, workspace, admin snippets |
| `ORRNN-RTX5-Broker-Backend/services/RTX5-Manager-Admin-Backend/manager-backend/swagger.yaml` | Manager/Admin Backend authoritative embedded spec | Manager Backend `/swagger.yaml`, filtered `/admin-swagger.yaml`, filtered `/manager-swagger.yaml` | OpenAPI 3.0.3, 555 paths, 561 operations | Same MT5-style manager surface plus admin/RBAC/config/security/payment/compliance sections, LP Gateway routing, central LP config, broker admin auth, PAMM/MAM, payments, symbol management |
| `ORRNN-RTX5-Broker-Backend/services/bridge/swagger.yaml` | Bridge / LP service embedded spec | Bridge `/swagger.yaml`; Bridge UI `/swagger` | OpenAPI 3.0.0, 28 paths, 28 operations | Bridge market symbols/quotes/candles, `/ws/feed`, `/ws/feed/status`, LP/FIX health and status, central LP orders, Gateway LP connect/disconnect, T4B order/status/config/fill operations |
| `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/swagger.yaml` | RTX5 SuperAdmin control plane | SuperAdmin `/swagger.yaml`, `/rtx5/swagger.yaml` | OpenAPI 3.0.3, 66 paths, 86 operations | SuperAdmin auth, public broker server discovery, broker lifecycle aliases, license plans, broker servers, server monitoring, Market Data Hub LP/FIX/feed/symbol/session/monitoring/audit APIs |

## Source Route Counts

| Service route table | Source file | Method/path registrations found | Notes |
|---|---|---:|---|
| Core Gateway | `ORRNN-RTX5-Broker-Backend/services/gateway/main.go` | 146 API/WebSocket routes, excluding Swagger UI/spec routes | The root `swagger.yaml` is an aggregate, so some documented routes are intentionally owned by other services. |
| Manager/Admin Backend | `ORRNN-RTX5-Broker-Backend/services/RTX5-Manager-Admin-Backend/manager-backend/main.go` | 584 API/WebSocket routes, excluding Swagger UI/spec routes and the narrower-scope backup/restore registrations `POST /api/v1/manager/admin/backup`, `GET /api/v1/manager/admin/backups`, and `POST /api/v1/manager/admin/restore`; fully inclusive source extraction finds 587. | The service-local Swagger is larger and more current than the root manager copy. |
| Bridge / LP Service | `ORRNN-RTX5-Broker-Backend/services/bridge/main.go` | 68 API/WebSocket routes, excluding Swagger UI/spec routes | The served Bridge spec covers the public LP/order/market subset, while source also registers feed-tenant and internal market-data administration routes. |
| History Backend | `ORRNN-RTX5-Broker-Backend/services/history-backend/main.go` | 31 API/WebSocket routes | Several history routes are only partially represented in the root aggregate Swagger. |
| SuperAdmin | `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/main.go` | 168 API/SSE routes, excluding Swagger UI/spec routes | The Swagger documents the legacy `/api/v1/*` aliases well, but not every `/api/v1/admin/*` canonical route. |

## Discovered Drift

The following mismatches were found by comparing exact method/path pairs, not paths alone.

### Realtime / WebSocket Caveat

OpenAPI 3.x and Swagger UI can list HTTP upgrade endpoints, but they cannot fully exercise persistent WebSocket flows, subscription payloads, streaming frames, reconnect behavior, Origin checks, or query/header-based upgrade authentication. Treat realtime entries in these Swagger artifacts as inventory, not as a complete executable contract.

- Gateway realtime is `GET /ws/v2` in `services/gateway/main.go`.
- Manager/Admin realtime routes are the timeout-exempt `/On*` WebSocket handlers in `manager-backend/main.go`, including `/OnTick`, `/OnQuote`, `/OnPositionUpdate`, `/OnOrderUpdate`, `/OnDealUpdate`, `/OnAccountUpdate`, `/OnOrderProfit`, `/OnOrderProfitInterval`, `/OnOrderProfitIntervalEx`, `/OnUserUpdate`, `/OnGroupUpdate`, `/OnSymbolUpdate`, `/OnConnectDisconnect`, `/OnMarketWatch`, `/OnRequesUpdate`, `/OnTickStat`, `/OnAccountMetrics`, and `/OnImportProgress`.
- History realtime is `GET /ws/history`; its browser clients use query-key auth plus Origin validation, which Swagger UI does not model as a live WebSocket session.
- Bridge realtime is `GET /ws/feed`; `GET /ws/feed/status` is an HTTP status snapshot kept in lockstep with Bridge feed state. Swagger UI can call the status endpoint, but it cannot validate `/ws/feed` streaming frames or broker feed upgrade auth.

### Core Gateway Aggregate

`ORRNN-RTX5-Broker-Backend/swagger.yaml` is missing current Gateway operations from `services/gateway/main.go`, including:

- Workspace CRUD/import/export/default/search routes: `GET/POST /api/v2/workspaces`, `GET /api/v2/workspaces/default`, `GET /api/v2/workspaces/search`, `GET/DELETE /api/v2/workspaces/{workspace_id}`, `PATCH /api/v2/workspaces/{workspace_id}/metadata`, `POST /api/v2/workspaces/{workspace_id}/set-default`, `POST /api/v2/workspaces/{workspace_id}/duplicate`, `GET /api/v2/workspaces/{workspace_id}/export`.
- Market-data compatibility aliases: `GET /api/v2/market-data/candles/{symbol}` and `GET /api/v2/market-data/ticks/{symbol}`.
- Admin Gateway routes under `/api/v2/admin/*`, including health, stats, positions, exposure, top accounts, deal summary, user CRUD/reset/regenerate-key, broker-server CRUD, instrument CRUD/toggle, and history generation.
- Account admin money/status actions: `POST /api/v2/accounts/{login}/deposit`, `/withdraw`, `/credit`, `/suspend`, `/activate`, `/readonly`.
- Copy-trading unfollow route: source registers `POST /api/v2/copy/unfollow/{master_login}` while the aggregate Swagger still documents `DELETE /api/v2/copy/following/{master_login}`.

The same artifact also contains cross-service or stale-looking entries that are not registered in Gateway `main.go` itself, including `/news/v1/*`, `/history/candles/*`, `/history/ticks/*`, and `/api/v1/public/demo-*`. These were left unchanged because the file is explicitly an aggregate document and may intentionally expose routed service surfaces.

### Manager API Artifacts

The root `manager-swagger.yaml` is not the most complete manager spec. The service-local embedded spec contains 555 paths versus 410 in the root copy and is the source used for Manager Backend `/swagger.yaml`, `/admin-swagger.yaml`, and `/manager-swagger.yaml`.

The service-local spec still has route drift against `manager-backend/main.go`:

- Missing newer callback/session routes: `GET /OnImportProgress`, `GET /OnlineUsers`, `GET /SessionInfo`, `GET /SymbolBaseList`.
- Missing manager auth aliases: `POST /api/v1/manager/auth/login`, `POST /api/v1/manager/auth/refresh`, `POST /api/v1/manager/manager-admin/auth/login`, and `POST /api/v2/auth/refresh`.
- Missing internal provisioning routes: `POST /internal/provision/manager`, `GET/POST /internal/provision/central-lp-credentials`, `POST /internal/provision/feed-config`, `POST /internal/provision/market-data-feed-config`.
- Missing central LP config operations: `GET/POST /api/v1/gateway/lp/central/config`, `POST /api/v1/gateway/lp/central/connect`.

The service-local spec also contains many broad administrative operations that are not direct Chi registrations in `main.go`; some are compatibility or placeholder API docs. They were not removed.

### Bridge / LP Service

`ORRNN-RTX5-Broker-Backend/services/bridge/swagger.yaml` is the served Bridge spec and parses as 28 paths / 28 operations, while `services/bridge/main.go` registers 68 API/WebSocket routes excluding Swagger UI/spec routes. Missing source route groups include:

- LP and market metadata endpoints: `GET /lp/health` and `GET /api/v1/market/ws-info`.
- Feed administration routes under `/api/v1/feed/*`, including tenant lifecycle, credentials, symbols, sessions, usage, audit, reload, and connection-info endpoints.
- Gateway feed-provider control: `POST /api/v1/gateway/feed/provider`.
- Internal debug and Market Data Hub administration routes under `/internal/debug/feed/*` and `/internal/admin/market-data/*`, including LP registry, feed assignments, category/symbol permissions, symbol registry, failover events, and audit log.

These were left as documented drift because regenerating the Bridge spec requires deciding whether the public Bridge/LP Swagger should include internal feed/admin surfaces or remain limited to broker-facing market/order operations.

### History Backend

The History Backend route table includes 31 routes, while the aggregate Swagger documents only a small subset. Missing source routes include:

- Batch and generation routes: `POST /history/candles/batch`, `POST /history/generate/{symbol}`.
- Backfill routes: `POST /history/backfill/mt5`, `GET /history/backfill/jobs/{id}`, `GET /history/backfill/coverage/{symbol}`.
- Account history routes: `GET /history/trades`, `/deals`, `/orders`, `/balance`, `/equity/{account}`.
- Download/fetcher routes: `POST /history/download`, `GET /history/download/jobs`, `/symbols`, `/check/{symbol}`, `GET/DELETE /history/download/{jobId}`, and proxied `/history/api/v1/*` fetcher routes.
- WebSocket: `GET /ws/history`.

These were recorded here instead of merged into `swagger.yaml` because the root file is a Gateway aggregate and not a dedicated History OpenAPI file.

### SuperAdmin

`ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/swagger.yaml` has no stale paths from the current comparison, but it does not cover all registered canonical admin routes. The most important missing groups are:

- Canonical `/api/v1/admin/brokers*`, `/api/v1/admin/licenses*`, `/api/v1/admin/servers*`, `/api/v1/admin/stats`, and `/api/v1/admin/audit-log` routes. The existing Swagger mostly documents the older `/api/v1/*` aliases.
- SuperAdmin routing control: `/api/v1/admin/routing/group-routings`, `/group-routing`, `/group-routing/enable`, `/group-lp-routes`, `/group-lp-route`, plus `/api/admin/routing/hidden-markup` and `/api/admin/routing/lp-dispatch-delay`.
- SuperAdmin Gateway LP proxy routes under `/api/v1/admin/gateway/lp/*`.
- Market Data Hub additions: `GET /api/v1/admin/market-data/live-symbols`, candle storage, candle gap scan/candles/backfill/status, candle-management delete/retention routes, and `GET /api/v1/admin/market-data/candle-gaps/stream`.

These canonical admin routes were left as documented drift because adding all of them safely requires choosing whether Swagger should prefer the canonical `/api/v1/admin/*` namespace, the compatibility aliases, or both.

### Scoped Out Artifacts

`ORRNN-RTX5-SuperAdmin/services/license-server-SuperAdmin/swagger.yaml` exists but is not included in the artifact count or route-count table above. It belongs to the standalone license-server service, not the broker runtime, Manager/Admin, Bridge/LP, History, or SuperAdmin control-plane surfaces refreshed in this index.

## Recommended Next Refresh Steps

1. Split generated route inventories per service before regenerating Swagger. The root Gateway spec is an aggregate, so a blind method/path diff will remove intentional cross-service docs.
2. Treat the Manager Backend service-local Swagger as authoritative and either retire or regenerate the root `manager-swagger.yaml` from it.
3. Decide whether the Bridge Swagger should remain public broker/LP-facing or also document feed tenant and internal Market Data Hub administration routes.
4. Create a dedicated History Backend OpenAPI artifact instead of extending the Gateway aggregate with every `/history/*` route.
5. For SuperAdmin, decide whether the public docs should list only canonical `/api/v1/admin/*` routes or both canonical routes and `/api/v1/*` compatibility aliases.
