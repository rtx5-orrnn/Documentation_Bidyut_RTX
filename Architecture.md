# RTX5 Technical Architecture

Last updated: 2026-07-09

This document describes the current RTX5 architecture from the working tree. It is source-grounded in the broker backend, SuperAdmin, broker infrastructure, documentation data, diagrams, and SDK repositories. It intentionally does not include plaintext credentials, tokens, passwords, private keys, or connection strings. Environment variable names are included where they are part of the contract.

Live production status is a separate question. Treat this document as the current technical architecture from source, then verify a deployment with health checks, feed status, service process paths, and database rows before making a go-live claim.

## Source Evidence Map

| Area | Primary source evidence |
| --- | --- |
| Broker compose/runtime | `ORRNN-RTX5-Broker-Backend/docker-compose.broker.yml`, `ORRNN-RTX5-Broker-Backend/docker-compose.yml`, `ORRNN-RTX5-Broker-Backend/DEPLOY-RUNBOOK.md` |
| Broker API gateway | `ORRNN-RTX5-Broker-Backend/services/gateway/main.go` |
| Manager/Admin backend | `ORRNN-RTX5-Broker-Backend/services/RTX5-Manager-Admin-Backend/manager-backend/main.go` |
| Bridge, feed, LP routing | `ORRNN-RTX5-Broker-Backend/services/bridge/main.go`, `ORRNN-RTX5-Broker-Backend/services/bridge/ws/tick_bridge.go` |
| History and candles | `ORRNN-RTX5-Broker-Backend/services/history-backend/main.go`, `ORRNN-RTX5-Broker-Backend/services/history-backend/live/bridge.go`, `ORRNN-RTX5-Broker-Backend/docs/HISTORY_DATA_ARCHITECTURE.md` |
| Data schema | `ORRNN-RTX5-Broker-Backend/migrations/*.sql` |
| Risk engine | `ORRNN-RTX5-Broker-Backend/services/risk-backend/main.go` |
| Reports, news, logging, license agent | `ORRNN-RTX5-Broker-Backend/services/reports-backend/main.go`, `ORRNN-RTX5-Broker-Backend/services/news-backend/main.go`, `ORRNN-RTX5-Broker-Backend/services/logging-backend/main.go`, `ORRNN-RTX5-Broker-Backend/services/license-agent-Broker/` |
| SuperAdmin control plane | `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/main.go`, `ORRNN-RTX5-SuperAdmin/services/license-server-SuperAdmin/`, `ORRNN-RTX5-SuperAdmin/services/candle-mirror/` |
| Broker infra/proxy | `ORRNN-RTX5-Broker-Infra/README.md`, `ORRNN-RTX5-Broker-Infra/scripts/deploy-broker.sh` |
| Existing generated maps | `RTX5_Documentation/data/*.json`, `RTX5_Documentation/diagrams/*.mmd`, `ORRNN-RTX5-REVIEW/maps/**` |
| SDKs | `rtx5-sdk/README.md`, `rtx5-sdk-go/README.md`, `rtx5-sdk-python/README.md` |

## Executive Topology

RTX5 is split into three practical planes:

1. Broker runtime plane: the per-broker backend stack that serves trader APIs, manager/admin APIs, market data, history, risk, reporting, logging, and broker-side license enforcement.
2. SuperAdmin control plane: the central operator surface for broker registry, broker server discovery, license lifecycle, broker provisioning, market-data diagnostics, and candle mirror visibility.
3. Deployment and integration plane: infrastructure automation, nginx routing, TLS, frontend container rollout, and SDKs used by CRM or external broker integrations.

```mermaid
flowchart LR
  Trader[Trader/Webterminal] --> Nginx[Nginx / broker domains]
  Manager[Manager/Admin UI] --> Nginx
  CRM[CRM backend using RTX5 SDKs] --> Nginx

  Nginx --> Gateway[Gateway :8090]
  Nginx --> ManagerBackend[Manager/Admin Backend :8091]
  Nginx --> Bridge[Bridge + Feed :8094]
  Nginx --> History[History Backend :8098]
  Nginx --> Risk[Risk Backend :8092]
  Nginx --> Reports[Reports Backend :8095]
  Nginx --> News[News Backend :8097]
  Nginx --> Exchange[Exchange Gateway :8096]
  Nginx --> Logging[Logging Backend :8099]
  Nginx --> LicenseAgent[Broker License Agent :8100]

  Gateway --> Postgres[(Postgres/Timescale)]
  ManagerBackend --> Postgres
  Bridge --> Postgres
  History --> Postgres
  Risk --> Postgres
  Reports --> Postgres
  Logging --> Postgres

  Gateway --> Dragonfly[(DragonflyDB)]
  ManagerBackend --> Dragonfly
  Bridge --> Dragonfly
  History --> Dragonfly
  LicenseAgent --> Dragonfly

  Gateway --> NATS[(NATS Core Pub/Sub)]
  ManagerBackend --> NATS
  Bridge --> NATS
  History --> NATS
  Risk --> NATS
  Reports --> NATS
  News --> NATS
  Logging --> NATS

  Bridge --> ExternalFeeds[cServer / RTX5 Hub / configured feed providers]
  Bridge --> LPs[LP and execution providers]
  History --> Fetchers[Backfill fetchers / gap workers]

  SuperAdmin[RTX5 SuperAdmin] --> LicenseServer[SuperAdmin License Server]
  SuperAdmin --> CandleMirror[Candle Mirror]
  CandleMirror --> Postgres
  CandleMirror --> CandleStore[(candles_store)]
  LicenseAgent --> LicenseServer
```

## Runtime Topology

### Broker runtime

The broker runtime is a Docker Compose stack in `ORRNN-RTX5-Broker-Backend/docker-compose.broker.yml`. Production services are pulled from GHCR images and wired through a broker-specific environment file. The runtime includes:

- Postgres with TimescaleDB for durable domain data, audit data, ticks, candles, equity snapshots, and reporting state.
- DragonflyDB as the Redis-compatible cache/session/idempotency/license state layer.
- NATS with JetStream enabled at the server process level, while the current Go services use core NATS publish/subscribe semantics.
- Go/Rust/Python application services for APIs, market data, risk, history, reports, news, logging, license enforcement, and optional FIX gateway functions.

The production compose file binds application HTTP ports to loopback addresses. Public access is intended to go through nginx routes generated by `ORRNN-RTX5-Broker-Infra/scripts/deploy-broker.sh`. Postgres, DragonflyDB, and NATS are exposed only to the Docker network in the production compose file. Bridge feed/FIX ports are the main direct protocol exceptions and should be treated as explicit network-surface decisions.

### SuperAdmin runtime

The SuperAdmin repository provides the central operator control plane:

- `services/RTX5-SuperAdmin`: broker registry, broker server discovery, license-plan administration, gateway/LP management proxies, market-data administration, candle-gaps and candle-storage diagnostics.
- `services/license-server-SuperAdmin`: license validation, heartbeat, usage, and admin license lifecycle APIs.
- `services/candle-mirror`: broker candle mirroring into a dedicated candle store used by SuperAdmin diagnostics and dashboards.

The SuperAdmin runtime is separate from each broker runtime. Broker services should not assume that SuperAdmin and broker data stores are the same physical database unless deployment configuration proves that for the environment being inspected.

### Infrastructure runtime

`ORRNN-RTX5-Broker-Infra` owns broker nginx vhosts, certificate automation, frontend container rollout, and broker domain routing. Application repositories build and publish images, then infra automation renders nginx routes and deploys broker-facing frontends and service proxies.

## Broker Service Catalog

Ports below are the application/container ports from the broker compose files. Public exposure depends on nginx and host firewall configuration.

| Service | Port(s) | Role | Main dependencies | Evidence |
| --- | ---: | --- | --- | --- |
| `gateway` | `8090` | Trader/webterminal API gateway, auth, accounts, orders, positions, market endpoints, `/ws/v2` websocket hub | Postgres, DragonflyDB, NATS, bridge/history/risk URLs | `services/gateway/main.go` |
| `manager-backend` | `8091` | Manager/admin API surface, manager sessions, RBAC, broker provisioning endpoints, manager websocket endpoints | Postgres, DragonflyDB, NATS, SuperAdmin JWT keys | `services/RTX5-Manager-Admin-Backend/manager-backend/main.go` |
| `risk-backend` | `8092` | Exposure book, margin/risk checks, hedge queue, dealer queue, risk rules and alerts | Postgres, NATS, optional DragonflyDB | `services/risk-backend/main.go` |
| `bridge` | `8094`, `15100` | Feed bridge, tick/candle fanout, LP routing, feed tenant management, cServer/provider connections | Postgres, DragonflyDB, NATS, external feed/LP providers | `services/bridge/main.go`, `services/bridge/ws/tick_bridge.go` |
| `reports-backend` | `8095` | Statements, equity reports, daily and broker summaries, report event publication | Postgres, NATS | `services/reports-backend/main.go` |
| `exchange-gateway-crypto` | `8096` | Crypto exchange feed normalization, tick persistence/cache, exchange metrics | Postgres, DragonflyDB, NATS, exchange APIs | `services/exchange-gateway-crypto/main.go` |
| `news-backend` | `8097` | News and economic calendar APIs, scheduled polling, news event publication | Postgres, NATS | `services/news-backend/main.go` |
| `history-backend` | `8098` | Historical candles/ticks, live history websocket, gap/backfill orchestration, account history views | Postgres, DragonflyDB, NATS, optional fetchers | `services/history-backend/main.go` |
| `logging-backend` | `8099` | Audit ingestion/search/export/metrics from NATS audit subjects | Postgres, NATS | `services/logging-backend/main.go` |
| `license-agent` | `8100` | Broker-side license enforcement cache and heartbeat to SuperAdmin license server | DragonflyDB, broker DB fallback, SuperAdmin license server, NATS | `services/license-agent-Broker/` |
| `fix-gateway` | `8103`, `15101` | Optional FIX trade gateway profile; disabled/inert unless profile/config enables it | Postgres, NATS, TLS/config directories | `services/fix-gateway/`, `docker-compose.broker.yml` |
| `market-data` / `rtx5-market-data` | no HTTP API; dev/build compose only | Rust market-data engine crate reserved for future real-feed integration; production `docker-compose.broker.yml` does not include it as a service | Postgres, DragonflyDB, NATS when run from dev compose | `docker-compose.yml`, `services/engine/crates/rtx5-market-data/` |
| `market-gap-backfill` | `8110` in manual profile | Optional gap backfill service for market data; not part of the default production broker compose service set unless enabled | Postgres, external fetcher/provider configuration | `docker-compose.yml`, `services/history-backend/gap_backfill_service/` |

## API Layers

### Gateway API

The gateway is the main trader/webterminal API boundary. It owns public login/register/refresh flows, broker server discovery, trader profile, market endpoints, account endpoints, trading, positions, pending/OCO orders, copy trading, prop-firm features, bonuses, IB/referral flows, depth, watchlists, workspaces, notifications, webhooks, 2FA, alerts, device/session management, support, contests, statements, and selected admin instrumentation.

Primary evidence: `ORRNN-RTX5-Broker-Backend/services/gateway/main.go`.

Important surfaces:

- `/health`
- `/api/v2/time`
- `/api/v2/auth/*`
- `/api/v2/broker/servers`
- `/api/v2/market/*`
- `/api/v2/accounts/*`
- `/api/v2/trading/*`
- `/api/v2/positions/*`
- `/api/v2/admin/*`
- `/ws/v2`

### Manager/Admin API

The manager backend is the broker-side operations API. It uses manager sessions and permission checks rather than trader JWTs. It exposes manager/admin workflows for account administration, trading operations, positions, deals, groups, symbols, reports, server configuration, platform configuration, compliance, workspaces/chart objects, copy trading, communication tools, and analytics.

The source also keeps some legacy-compatible manager endpoint names such as `/Connect` and `On*` websocket-style routes. In RTX5 documentation, treat these as manager compatibility surfaces, not as the core business vocabulary.

Internal broker provisioning endpoints under `/internal/provision/*` are signed by SuperAdmin RS256 JWTs and are a trust boundary between SuperAdmin and the broker runtime.

Primary evidence: `ORRNN-RTX5-Broker-Backend/services/RTX5-Manager-Admin-Backend/manager-backend/main.go`.

### Bridge, feed, and LP API

The bridge service is both market-data bridge and LP/execution-routing boundary. It exposes:

- `/health`
- `/ws/feed/status`
- `/api/v1/market/symbols`
- `/api/v1/market/symbol-list`
- `/api/v1/market/quote`
- `/api/v1/market/ws-info`
- `/api/v1/candles`
- `/api/v1/gateway/lp/*`
- `/api/v1/feed-tenants/*`
- `/api/v1/internal/market-data/*`

Primary evidence: `ORRNN-RTX5-Broker-Backend/services/bridge/main.go`.

### History API

The history backend exposes durable historical market and account history:

- `/health`
- `/history/candles/{symbol}`
- `/history/candles/{symbol}/latest`
- `/history/candles/batch`
- `/history/ticks/{symbol}`
- `/history/stats`
- `/history/generate/*`
- `/history/backfill/*`
- `/history/trades/*`
- `/history/deals/*`
- `/history/orders/*`
- `/history/balance/*`
- `/history/equity/*`
- `/ws/history`

The history routes are protected by API-key middleware, with additional account-binding checks for trader JWT flows where applicable. Browser websocket clients can pass the websocket API key by query string; non-browser callers should use headers.

Primary evidence: `ORRNN-RTX5-Broker-Backend/services/history-backend/main.go`.

### Risk, reports, news, exchange, logging, and license APIs

- Risk exposes exposure, rules, alerts, book state, and dealer queue APIs. Mutating dealer operations require internal API key plus operator identity/role headers.
- Reports exposes statement, equity, daily, export, and broker summary routes.
- News exposes news and calendar routes and publishes news events.
- Exchange gateway exposes exchange status, symbols, metrics, and subscription controls.
- Logging exposes audit search, export, and metrics while ingesting audit events from NATS.
- License agent exposes broker-local health/status/check behavior backed by a signed cache and SuperAdmin license validation.

Primary evidence:

- `ORRNN-RTX5-Broker-Backend/services/risk-backend/main.go`
- `ORRNN-RTX5-Broker-Backend/services/reports-backend/main.go`
- `ORRNN-RTX5-Broker-Backend/services/news-backend/main.go`
- `ORRNN-RTX5-Broker-Backend/services/exchange-gateway-crypto/main.go`
- `ORRNN-RTX5-Broker-Backend/services/logging-backend/main.go`
- `ORRNN-RTX5-Broker-Backend/services/license-agent-Broker/`

### SuperAdmin API

The SuperAdmin backend is the central control-plane API. It exposes public health/swagger surfaces, admin auth, broker registry CRUD, broker server discovery, broker logo access, manager credential reset, central LP credential management, license plans, stats, audit log, routing group/LP management, gateway LP connection/status proxies, market-data admin surfaces, candle-storage status, candle-management views, and candle-gap streams.

Key compatibility boundary: `/api/v2/broker/servers` exists as a compatibility alias for broker server discovery. The SuperAdmin source also exposes `/api/v1/broker/servers`.

Primary evidence: `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/main.go`.

## WebSocket and Streaming Surfaces

| Surface | Owner | Purpose | Auth boundary |
| --- | --- | --- | --- |
| `/ws/v2` | Gateway | Trader/webterminal realtime hub for market/account channels such as ticks, candles, depth, orders, positions, metrics, and account-scoped updates | Gateway JWT/session checks and per-channel authorization |
| `/ws/feed` and feed routes | Bridge/nginx route | Market data stream for webterminal/SDK/feed consumers | Broker feed token and feed tenant controls where configured |
| `/ws/feed/status` | Bridge | Feed status diagnostics, active source/source health, and status proof | Depends on route/proxy exposure; should be treated as diagnostic data, not storage truth |
| Manager `On*` routes | Manager backend | Manager-compatible realtime updates such as quote/tick/order/position/deal style streams | Manager session token and session middleware |
| `/ws/history` | History backend | Realtime candle update/close stream tied to historical data flow | Websocket API key plus Origin checks; account-bound trader context where applicable |
| SuperAdmin candle gap stream | SuperAdmin | Server-sent events for candle-gap diagnostics | SuperAdmin admin auth; this is SSE, not a websocket |

Websocket and stream handlers should be understood as projections of the broker data plane. For storage/history questions, verify Postgres/Timescale rows in `ticks`, `candles`, account history tables, or SuperAdmin mirror tables rather than relying only on websocket status.

## Data Stores

### Broker Postgres and TimescaleDB

The broker database is the durable source for trading, account, market, and audit state. Migrations under `ORRNN-RTX5-Broker-Backend/migrations/` define core tables and later hardening. Important table families include:

- Trading and account core: `accounts`, `instruments`, `orders`, `positions`, `deals`, `balance_ops`.
- Auth/session domain: `api_users`, `sessions`, manager account/session tables.
- Market data: Timescale hypertables for `ticks`, `candles`, and related history/backfill metadata.
- Risk and dealing: risk rules, alerts, exposure snapshots, dealer queue, dealer actions, restrictions.
- LP/routing: LP configuration, fills, routing, requotes, hidden markup/commission-related tables.
- Broker business features: IB/referrals, prop, bonuses, finance, PAMM/MAM, copy trading, contests, payments, KYC/AML.
- Operations: audit log, communication, notifications, webhooks, server/platform/symbol configuration.

The market data migrations include candle/tick uniqueness, OHLC validity checks, open-state indexes, source/provenance columns, and compression/hardening additions. Treat `public.candles` and `public.ticks` as the authoritative broker market-history tables when inspecting source storage.

### DragonflyDB

DragonflyDB is used as a Redis-compatible cache and coordination store, not as the broker event bus. Current code and generated maps show keys for:

- Latest market data: `tick:{SYMBOL}`, candle caches by symbol/timeframe.
- Auth/session and online status: manager/trader sessions, `trader_online:{BROKER}:{LOGIN}`.
- Risk/margin/perms: used margin, account status, trade permission, manager permission cache.
- LP/routing/idempotency: LP route/dispatch, hidden markup, idempotency keys.
- License state: `license:current`.
- Internal service coordination: `gateway:internal_api_key`.

Do not model Redis Pub/Sub as an RTX5 event path unless source changes add it. Current async/event flow is NATS.

### NATS

NATS is the broker event backbone. The compose file starts NATS with JetStream enabled, but the current Go services use core NATS publish/subscribe APIs. Operationally, that means most subjects are at-most-once realtime notifications unless a service explicitly persists state elsewhere.

Common subject families include:

- Market data: `rtx5.ticks.{SYMBOL}`, `rtx5.candles.{SYMBOL}.{TF}`, `rtx5.candle.update.{SYMBOL}`, `rtx5.candle.close.{SYMBOL}`.
- Trading/account updates: `rtx5.positions.{LOGIN}`, `rtx5.orders.update`, `rtx5.deals.update`.
- Risk and LP: `rtx5.risk.hedge_required`, `rtx5.risk.hedge`, `rtx5.routing.updated`, `rtx5.lp.fill`.
- Logging/audit: `rtx5.audit.{BROKER_ID}` and broader audit subject subscriptions.
- License: `rtx5.license.{BROKER_ID}`.
- News/reports/system: `rtx5.news.new`, `rtx5.reports.eod_complete`, `rtx5.system.connection`.

The logging backend is the clearest queue-group consumer: it subscribes to audit subjects with a queue group and writes batches to Postgres.

### SuperAdmin data stores

SuperAdmin has several data responsibilities:

- Control-plane registry and admin state used by `services/RTX5-SuperAdmin`.
- License validation/admin data used by `services/license-server-SuperAdmin`.
- Candle mirror storage used by `services/candle-mirror`, including a dedicated mirror database/schema for `candles_store.public.candles`.

The candle mirror source is broker market history. The architecture is:

```text
External feed / bridge -> broker history pipeline -> broker public.candles -> candle mirror -> candles_store.public.candles -> SuperAdmin diagnostics/UI
```

Backfill tools in the SuperAdmin candle mirror are designed around mirror repair/verification and should not be assumed to mutate the broker's production `public.candles` table unless the specific tool and configuration prove that behavior.

## Market Data and Bridge/Feed Flow

RTX5 market data is centered on the bridge service and history backend.

### Feed source and normalization

The bridge can connect to configured market-data sources, including cServer/RTX5 Hub style sources and other provider paths present in source. Relevant configuration names include `CSERVER_ONLY_MODE`, `CSERVER_ENABLED`, `FEED_PROVIDER`, and persisted broker feed configuration in `broker_feed_config` migrations.

The bridge startup path validates provider configuration. When cServer-only mode is configured, the source rejects incompatible provider settings at startup rather than silently falling back.

Source evidence:

- `ORRNN-RTX5-Broker-Backend/services/bridge/main.go`
- `ORRNN-RTX5-Broker-Backend/migrations/120_broker_feed_config.sql`
- `ORRNN-RTX5-Broker-Backend/migrations/124_broker_feed_config_rtx_market_data.sql`
- `ORRNN-RTX5-Broker-Backend/migrations/135_allow_cserver_rtx5_hub_market_data_sources.sql`

### Tick fanout

The bridge normalizes ticks, updates in-memory feed state, writes latest ticks into DragonflyDB, and publishes NATS subjects. `services/bridge/ws/tick_bridge.go` is the key implementation evidence for:

- latest tick cache updates under `tick:{SYMBOL}`;
- newer-only cache writes to avoid stale overwrite;
- NATS tick publication to `rtx5.ticks.{SYMBOL}`;
- candle update and close publication to canonical subjects;
- timeframe alias mapping for common chart periods.

### Candle aggregation

Bridge-side aggregation currently emits common trading timeframes such as `M1`, `M5`, `M15`, `M30`, `H1`, `H4`, and `D1`. History-backend storage and backfill services are responsible for durable history, gap accounting, and replayable candle data.

Do not treat a live quote or websocket payload as durable chart truth. Durable chart proof comes from broker `public.candles` or `public.ticks`, and SuperAdmin mirror proof comes from `candles_store.public.candles`.

### LP and execution bridge

The bridge also owns LP/routing surfaces. It exposes gateway LP status/connect/feed-provider endpoints and internal LP routes/fill/order endpoints. It publishes LP fill/routing events over NATS and persists routing/fill data in broker Postgres tables.

The gateway and manager backend call into this bridge/risk layer for execution and status; they do not own the external feed/LP connection directly.

## History and Candle Flow

The broker history pipeline is the durable chart and market-history path.

```text
Feed provider -> bridge -> NATS tick/candle subjects
                -> history-backend live bridge
                -> broker Postgres/Timescale public.ticks and public.candles
                -> Dragonfly candle/latest caches
                -> history REST and /ws/history
                -> SuperAdmin candle mirror
                -> candles_store.public.candles
```

Primary source evidence:

- `ORRNN-RTX5-Broker-Backend/services/history-backend/main.go`
- `ORRNN-RTX5-Broker-Backend/services/history-backend/live/bridge.go`
- `ORRNN-RTX5-Broker-Backend/services/history-backend/gap_backfill_service/`
- `ORRNN-RTX5-Broker-Backend/services/history-backend/dukascopy-fetcher/`
- `ORRNN-RTX5-SuperAdmin/services/candle-mirror/`

### Live history

The history backend connects to Postgres, DragonflyDB, and NATS on startup. It starts a websocket hub and live ingestion bridge, then serves `/history/*` APIs and `/ws/history`.

Live history is expected to grow only when the bridge/feed path is active and accepted. If `/ws/feed/status` is healthy but `public.candles` is not growing, the issue is in storage/ingestion/backfill rather than in the display layer alone.

### Backfill and gaps

Backfill is explicit infrastructure, not a hidden side effect of the frontend. Current source includes:

- history-backend backfill jobs and coverage APIs;
- a Python gap backfill service under `services/history-backend/gap_backfill_service/`;
- a Node fetcher/proxy path under `services/history-backend/dukascopy-fetcher/`;
- SuperAdmin candle mirror verification and backfill helpers.

The production broker compose file does not make every backfill helper a default always-on service. Check compose profiles and deployment state before assuming a worker is live.

### SuperAdmin mirror

SuperAdmin candle diagnostics use a mirrored candle store. The mirror does not replace broker history. It gives the central SuperAdmin UI a separated diagnostic/read model for broker candle coverage.

## Authentication and Trust Boundaries

RTX5 has multiple auth domains. They should not be collapsed into one token model.

| Boundary | Owner | Mechanism from source | Notes |
| --- | --- | --- | --- |
| Trader/webterminal | Gateway | JWT/refresh/session state and route middleware | Used for `/api/v2/*` trader and account-owned routes |
| Manager/admin | Manager backend | Manager session middleware, RBAC/permission checker, DragonflyDB session/perms cache | Used by manager/admin operations and manager SDK calls |
| SuperAdmin | SuperAdmin backend | Admin auth/JWT and protected route groups | Used for central operator workflows |
| SuperAdmin to broker provisioning | Manager backend internal routes | RS256 SuperAdmin JWT verification using configured public/private key contract | Used for broker manager provisioning and broker-side config updates |
| Internal broker service calls | Broker services | Internal API key headers/configuration | Used for bridge/risk/history/internal admin paths |
| Feed clients | Bridge | Broker feed token/feed tenant configuration where enabled | Used by `/ws/feed` style market-data clients and SDK feed consumers |
| License enforcement | Broker license agent and SuperAdmin license server | License validation/heartbeat, signed/HMAC cache, NATS override verification | Broker may use cached/fallback license state when SuperAdmin is unavailable, subject to cache validation logic |
| Risk dealer operations | Risk backend | Internal API key plus operator role/header checks for mutations | Read and write boundaries are intentionally different |

Security notes:

- Do not publish Postgres, DragonflyDB, or NATS publicly from production broker compose.
- Keep SuperAdmin provisioning keys and internal API keys out of source and logs.
- Feed tokens are not manager credentials; SDK consumers should keep manager credentials and feed tokens on server-side systems.
- `/ws/feed/status` is diagnostic. It should not be used as an authorization proof or storage proof.

## Deployment and Proxy Topology

### Broker deployment

Broker deployment is image-based:

1. Build/test service images.
2. Push GHCR images.
3. Render broker environment/configuration on the target host.
4. Run Docker Compose from the broker deployment directory.
5. Execute migrations and health checks.
6. Roll back image tag and restore database backup when health fails.

Source evidence:

- `ORRNN-RTX5-Broker-Backend/.github/workflows/build.yml`
- `ORRNN-RTX5-Broker-Backend/.github/workflows/deploy.yml`
- `ORRNN-RTX5-Broker-Backend/.github/workflows/rollback.yml`
- `ORRNN-RTX5-Broker-Backend/DEPLOY-RUNBOOK.md`
- `ORRNN-RTX5-Broker-Backend/docker-compose.broker.yml`

### Nginx and domain routing

`ORRNN-RTX5-Broker-Infra/scripts/deploy-broker.sh` renders managed nginx routes. The script maps broker service domains and frontend domains to the correct loopback service ports and containers.

Important route classes:

- `/api/v2/*` -> gateway
- `/manager/` plus manager auth/account/admin compatibility paths -> manager backend
- `/ws/v2` -> gateway websocket
- `/ws/feed` and feed websocket paths -> bridge/feed
- `/risk/` -> risk backend
- `/lp/` -> bridge/LP
- `/reports/` -> reports backend
- `/exchange/` -> exchange gateway
- `/news/` -> news backend
- `/history/` -> history backend
- `/logging/` -> logging backend
- `/license/` -> license agent
- admin/manager/webterminal frontend domains -> frontend containers

The infra script also manages nginx validation and certificate behavior. FIX/feed raw TCP ports should be treated separately from HTTP nginx routing.

### SuperAdmin deployment

SuperAdmin has its own workflow and service tree under `ORRNN-RTX5-SuperAdmin`. The source includes the SuperAdmin API, license server, and candle mirror services. When verifying live SuperAdmin behavior, inspect the deployed process/service path and health endpoints rather than assuming the local checkout is what is currently running.

## SDK Relationship

RTX5 SDKs are client libraries, not runtime services. They sit outside the broker Docker Compose stack.

| SDK | Repository | Primary purpose | Architecture note |
| --- | --- | --- | --- |
| Rust SDK | `rtx5-sdk` | CRM/backend integration with manager-style broker APIs | CRM backend stores broker manager credentials, establishes sessions, and calls broker APIs with bearer auth |
| Go SDK | `rtx5-sdk-go` | Go backend integrations for manager-side account/group/finance/trading/market/report flows | Does not replace broker auth/RBAC; wraps broker APIs |
| Python SDK | `rtx5-sdk-python` | Python integrations for manager APIs and optional live feed consumer | Feed token is separate from manager credentials |

The intended integration shape is:

```text
CRM frontend -> CRM backend -> RTX5 SDK -> broker nginx/API -> broker services
```

SDKs should not expose manager credentials to browser clients. They should be used from trusted backend services that can store credentials, refresh sessions, and enforce tenant/broker boundaries.

## Observability and Operations

### Health and diagnostics

Broker services expose health or ping endpoints suitable for deployment gates:

- Gateway: `/health`
- Manager backend: `/Ping` and protected operational checks
- Bridge: `/health`, `/lp/health`, `/ws/feed/status`
- History backend: `/health`
- Risk backend: `/health`
- Reports/news/exchange/logging/license services: service-specific health/status endpoints

Deployment workflows and scripts include diagnostic and canary support:

- `ORRNN-RTX5-Broker-Backend/.github/workflows/diagnose.yml`
- `ORRNN-RTX5-Broker-Backend/.github/workflows/market-feed-canary.yml`
- `ORRNN-RTX5-Broker-Backend/scripts/market-feed/verify_all_symbol_feed.py`
- `ORRNN-RTX5-Broker-Backend/scripts/verify_all_services.sh`
- `ORRNN-RTX5-Broker-Backend/scripts/verify_build.sh`
- `ORRNN-RTX5-Broker-Backend/scripts/verify_cors.sh`
- `ORRNN-RTX5-Broker-Backend/scripts/vps/*.sh`

SuperAdmin exposes broker/candle diagnostics through its protected admin routes and candle mirror tools.

### Logging and audit

Broker services use structured logging and Docker log rotation in compose. Audit events flow through NATS to the logging backend, which buffers and batch-writes to Postgres. This means:

- durable audit truth is in the logging/audit database tables;
- NATS audit delivery is realtime and should be monitored for subscriber health;
- Docker logs are operational logs, not the audit system of record.

### Canaries and feed status

The market-feed canary workflow is the source-backed automation for broker feed checks. `/ws/feed/status` is the quickest service-level feed diagnostic, but candle correctness still requires checking `public.candles`, `public.ticks`, or SuperAdmin mirror rows.

## Failure Modes and Expected Behavior

| Failure mode | Expected impact | Primary places to verify |
| --- | --- | --- |
| Postgres unavailable | Most broker services fail startup or API requests fail because durable domain state is unavailable | service health, compose logs, database connectivity, migrations |
| DragonflyDB unavailable | Sessions, manager perms cache, latest tick cache, idempotency, license cache, and online state degrade or fail depending on service | gateway/manager auth, bridge tick cache, license-agent status |
| NATS unavailable | Realtime fanout, audit ingestion, risk/LP events, news/report events, and candle update streams degrade; durable DB state may still exist where services write directly | NATS health, service reconnect logs, missing event subjects, logging backend lag |
| Feed source disabled or mismatched | Bridge may reject startup in cServer-only mode or expose stale/empty feed status; candles/ticks may stop growing | bridge startup logs, `/ws/feed/status`, `broker_feed_config`, `public.ticks`, `public.candles` |
| Stale/invalid quotes | Bridge/tick cache should avoid stale overwrite paths, but clients can still observe stale status until source recovers | `tick:{SYMBOL}`, NATS tick flow, bridge logs, feed canary |
| History ingestion stopped | Live quote path may still show status while durable candles stop growing | history service health/logs, `public.candles`, `public.ticks`, `/history/stats` |
| Backfill worker not deployed | Gap APIs may show unresolved holes; frontend charts should not invent history | compose profile/deployed services, backfill jobs, coverage tables |
| SuperAdmin candle mirror lag | Broker history may be correct while SuperAdmin diagnostics are stale | mirror worker logs, source `public.candles`, mirror `candles_store.public.candles` |
| License server unavailable | Broker license agent may rely on validated cache/fallback logic for a limited path; invalid cache should fail closed | license-agent `/health` or status endpoint, Dragonfly `license:current`, SuperAdmin license server |
| Nginx/cert/domain failure | Services may be healthy on loopback but public routes fail | infra deploy logs, nginx config test, certificate status, curl via public domain and loopback |
| Optional FIX gateway disabled | FIX trade ingress is unavailable by design when profile/config is not enabled | compose profiles, `fix-gateway` container state, FIX port exposure |
| Secret/config drift | Services can start with wrong broker/feed/license behavior or fail strict config checks | environment file names and variable presence, not values; broker DB config rows; service startup logs |

## Operational Verification Checklist

Use this sequence when proving a broker runtime is actually healthy:

1. Confirm the deployed compose project and image tags match the intended broker.
2. Check container health for Postgres, DragonflyDB, NATS, gateway, manager, bridge, history, risk, reports, logging, and license-agent.
3. Check loopback health endpoints from the host before testing public nginx routes.
4. Check public routes through nginx for `/api/v2/*`, `/manager/*`, `/ws/v2`, `/ws/feed`, `/history/*`, and license/reporting routes as needed.
5. Check `/ws/feed/status` for feed-level health, then verify `public.ticks` and `public.candles` for storage truth.
6. Check DragonflyDB only for cache/session/latest-state questions; do not use it as durable truth.
7. Check NATS subjects/subscribers when realtime fanout, audit ingestion, or risk/LP events are missing.
8. For SuperAdmin candle questions, compare broker `public.candles` with `candles_store.public.candles`.
9. For SDK issues, reproduce through a backend SDK caller and verify the corresponding broker API directly.

## Maintenance Notes

- Keep this document aligned with source paths, not memory of an older deployment.
- When adding services, update `docker-compose.broker.yml`, nginx route documentation, API layer notes, auth boundaries, health checks, and failure modes together.
- When adding a new NATS subject, document whether it is core pub/sub only or backed by durable database state.
- When changing feed providers, update bridge/feed flow, SuperAdmin market-data diagnostics, canary expectations, and history/candle proof paths.
- When changing SDK contracts, update the SDK relationship section and avoid exposing broker manager credentials to browser clients.
