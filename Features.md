# RTX5 Features and API Inventory

Last updated from the local source tree on 2026-07-09.

This document inventories the current RTX5 API, SDK, websocket, and integration surface from Swagger files and service source. It is a source-level documentation snapshot, not live deployment proof. No secrets are included.

For the complete extracted method/path inventory, use [API_Routes_Index.md](API_Routes_Index.md); the same route rows are available as machine-readable data in [data/api-routes-index.json](data/api-routes-index.json). The tables in this feature document summarize route groups and consumer boundaries, not the full all-routes appendix.

## Source Coverage

| Area | Source files checked | Coverage notes |
| --- | --- | --- |
| Broker gateway and trader API | `ORRNN-RTX5-Broker-Backend/swagger.yaml`, `services/gateway/main.go`, `services/gateway/ws/*` | Swagger lists 108 paths and 118 operations. Route source confirms public, trader-auth, manager/admin, webhook, history, market-data, and websocket registration. |
| Manager/Admin backend | `ORRNN-RTX5-Broker-Backend/manager-swagger.yaml`, `services/RTX5-Manager-Admin-Backend/manager-backend/swagger.yaml`, manager `main.go` and handlers | Manager Swagger lists 410 paths. Full manager-admin Swagger lists 555 paths. Source confirms legacy manager endpoints, REST v1/v2 auth aliases, admin feature groups, SuperAdmin provisioning, and manager websocket endpoints. |
| Bridge/feed API | `services/bridge/main.go`, bridge feed hub/websocket code | Source confirms public market-data REST, internal/admin feed controls, central LP controls, T4B controls, `/ws/feed`, and `/ws/feed/status`. |
| History and backfill | `services/history-backend/main.go`, `dukascopy-fetcher/routes.js`, `gap_backfill_service/src/gap_backfill_service/app.py` | Source confirms candle/tick/account history APIs, websocket history updates, Dukascopy fetcher routes, and Python gap-scan service routes. |
| SuperAdmin | `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/swagger.yaml`, SuperAdmin `main.go` | Swagger lists 66 paths and 86 operations. Source confirms public discovery/auth, protected broker/license/server/admin routes, Market Data Hub, candle management, and SSE. |
| SDKs | `rtx5-sdk`, `rtx5-sdk-go`, `rtx5-sdk-python` | Rust and Go SDKs cover manager REST. Python also includes live market-data websocket helpers for bridge feed. |
| UI consumers | Webterminal, Manager UI, Admin UI service/config files | Source shows how UI layers consume gateway, manager/admin, SuperAdmin discovery, and feed websocket APIs. |

## Auth Model At A Glance

| Surface | Auth pattern | Notes |
| --- | --- | --- |
| Broker gateway public routes | None or optional auth | Health, time, broker discovery, public broker config, trader public profile, and login/register/refresh are available without trader auth. |
| Broker gateway trader routes | Trader JWT via gateway auth middleware | Account, trading, market data, watchlist, workspaces, notifications, webhooks, support, contests, prop-firm, copy trading, bonuses, and profile routes require authenticated trader context. |
| Broker gateway manager/admin routes | JWT plus role/permission checks | Admin stats, detailed health, finance adjustments, broker servers, account status, and close-all operations are manager/admin scoped. |
| Bridge feed REST | Mixed public, broker token, and internal API key | Public quote/symbol/candle reads coexist with broker-token feed routes and internal admin routes. |
| Bridge websocket `/ws/feed` | Broker feed token | Token may be supplied by `X-Broker-Token`, `Authorization: Bearer`, or query token when enabled. Broker identity comes from `X-Broker-ID` or `broker_id`. |
| Gateway websocket `/ws/v2` | Optional JWT | Public market-data channels can connect without JWT. Account channels require JWT and account/broker authorization. |
| Manager/Admin backend | Session id token, API key, license enforcement, and role checks | Legacy manager routes use `id` session tokens. REST v1/v2 routes expose login/refresh/me aliases. Most manager operations are behind license middleware. |
| SuperAdmin | SuperAdmin JWT | Public health, swagger, auth login, broker server discovery, and broker logo are open. Broker, license, routing, and Market Data Hub operations require admin auth. |
| Internal services | Internal API key and service headers | Reports, risk, logging, exchange crypto, Dukascopy fetcher, and gap-scan service use internal keys or role headers where required. |
| License services | Broker license agent local reads and license-server admin API key | Broker agent exposes status/check/refresh. SuperAdmin license server uses validation/heartbeat plus admin-key protected license management. |

## Broker Gateway and Trader REST API

The broker gateway is the main trader-facing API. It exposes public discovery/authentication, authenticated trader operations, market-data access, admin/manager compatibility routes, and `/ws/v2` realtime channels.

### Public and unauthenticated gateway routes

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Basic gateway health. | Public |
| `GET` | `/api/v2/time` | Server time. | Public |
| `POST` | `/api/v2/auth/login` | Trader login. | Public |
| `POST` | `/api/v2/auth/register` | Trader registration. | Public |
| `POST` | `/api/v2/auth/refresh` | Refresh trader token. | Public |
| `GET` | `/api/v2/broker/config` | Broker runtime config. | Optional auth |
| `GET` | `/api/v2/broker/servers` | Broker server discovery. | Public |
| `GET` | `/api/v2/brokers` | Broker list. | Public |
| `GET` | `/api/v2/brokers/{broker_id}` | Broker details. | Public |
| `GET` | `/api/v2/traders/{login}/profile` | Public trader profile. | Public |
| `POST` | `/api/v2/webhooks/tradingview` | TradingView webhook ingress. | Webhook token |
| `GET` | `/swagger`, `/swagger.yaml` | Gateway Swagger UI/spec. | Public |
| `GET` | `/trader-swagger`, `/trader-swagger.yaml` | Trader Swagger UI/spec. | Public |
| `GET` | `/manager-swagger.yaml` | Manager Swagger spec proxy/static asset. | Public route registration |
| `GET` | `/webterminal-swagger`, `/webterminal-swagger.yaml` | Webterminal Swagger UI/spec. | Loopback only |

### Authenticated trader route groups

| Group | Representative paths | Purpose |
| --- | --- | --- |
| Auth and sessions | `/api/v2/auth/me`, `/api/v2/auth/change-password`, `/api/v2/auth/keys`, `/api/v2/auth/sessions` | Profile, password, API key, and session management. |
| Accounts | `/api/v2/accounts`, `/api/v2/accounts/{login}`, `/api/v2/accounts/{login}/summary`, `/api/v2/accounts/{login}/metrics` | Account list, details, metrics, equity, balance, and account state. |
| Account finance requests | `/api/v2/accounts/{login}/withdrawal-requests`, `/api/v2/accounts/{login}/leverage-requests` | Trader-facing withdrawal and leverage request workflows. |
| Positions and deals | `/api/v2/accounts/{login}/positions`, `/api/v2/accounts/{login}/deals` | Open positions, deal history, and trading activity. |
| Orders and pending orders | `/api/v2/accounts/{login}/orders`, pending-order routes, OCO routes | Current orders, pending orders, modification/cancel flows, and OCO management. |
| Trading | Order send, close, modify, and related trading routes from Swagger/source | Authenticated order execution and lifecycle operations. |
| Market data | `/api/v2/instruments`, `/api/v2/quotes`, `/api/v2/candles/{symbol}`, `/api/v2/market-data/candles/{symbol}`, `/api/v2/ticks/{symbol}`, `/api/v2/market-data/ticks/{symbol}`, depth routes | Instruments, quotes, candles, ticks, depth, and market status. |
| Watchlist and workspace | Watchlist routes, workspace routes | Trader watchlist and webterminal workspace persistence. |
| Copy trading | Copy-trading routes in Swagger/source | Provider/follower and copy relationship workflows. |
| Prop firm | Prop-firm challenge routes | Challenge, account, and progress workflows. |
| Bonuses | Bonus routes | Trader bonus programs and state. |
| IB referral | `/api/v2/ib/referral` and related IB routes | Trader referral/IB links where exposed. |
| Notifications | Notification routes | User notification retrieval and state changes. |
| Webhooks | Webhook setup and management routes | Trader-managed webhook registration/configuration. |
| Two-factor auth | 2FA routes | Two-factor setup/verify/disable flows. |
| Alerts | Alert routes | Trader alert creation and management. |
| Devices | Device routes | Device registration and user device state. |
| Support | Support ticket routes | Trader support ticket creation and tracking. |
| Contests | Contest routes | Contest listing and participation features. |
| Statements | Statement routes | Account statement/report views for traders. |

### Manager/admin compatibility routes exposed by gateway

| Group | Representative paths | Purpose | Auth |
| --- | --- | --- | --- |
| Finance operations | Deposit, withdraw, credit, and balance adjustment paths in gateway/admin route source | Manager finance actions against accounts. | Manager/admin role |
| Detailed health and stats | Detailed health, admin stats, exposure, top accounts, positions, deals summary | Operational visibility for broker staff. | Manager/admin role |
| Admin history utilities | Generate history and related admin utilities | Back-office history generation and diagnostics. | Manager/admin role |
| Admin users and instruments | Admin user, account status, broker server, and instrument routes | Broker management operations. | Manager/admin role |
| Emergency trading action | `/api/v2/admin/close-all` | Close-all operation behind explicit role/permission checks. | Manager/admin role and permission |

### Gateway Swagger tag coverage

The gateway Swagger groups the API into these high-value tags: Auth, Accounts, Trading, Market Data, System, Webhooks, Copy Trading, Prop Firm, News, Pending Orders, Watchlist, Notifications, Support, OCO, Alerts, Devices, Contests, Orrnn Demo, Calculators, Bonuses, History Candles, Social, WebSocket, IB, and History Ticks.

## Gateway WebSocket API: `/ws/v2`

`/ws/v2` is the trader and webterminal realtime channel.

### Connection and auth

| Property | Behavior |
| --- | --- |
| Token input | Optional JWT in `?token=` or `Authorization: Bearer`. |
| Public connection | Allowed for public market-data channels. |
| Account connection | Required for account scoped channels. Account ownership and broker authorization are checked. |
| Channel validation | Wildcards and spaces are rejected. Numeric login suffix is required for account channels. |

### Client message shape

Client messages include:

| Field | Purpose |
| --- | --- |
| `type` or `action` | Command, such as `subscribe`, `unsubscribe`, `ping`, `calculate_margin`, or `calculate_profit`. |
| `channel` | Realtime channel to subscribe/unsubscribe. |
| `request_id` | Echo identifier for calculation responses. |
| `symbol`, `lot`, `side`, `price`, `open_price`, `close_price` | Inputs for calculation actions. |

### Channel families

| Channel family | Examples | Auth requirement | Data source/purpose |
| --- | --- | --- | --- |
| Market ticks | `ticks.{symbol}` | Public | Live tick updates. |
| Candles | `candles.{symbol}.{timeframe}` or service-specific candle channel names | Public | Live candle updates plus initial historical snapshot on subscribe. |
| Depth | `depth.{symbol}` | Public | Market depth updates. |
| Positions | `positions.{login}` | Account auth | Position updates for an account. |
| Account | `account.{login}` | Account auth | Account state updates. |
| Orders | `orders.{login}` | Account auth | Pending/current order updates, mapped to broker NATS order subjects. |
| Deals | `deals.{login}` | Account auth | Deal updates. |
| Metrics | `metrics.{login}` | Account auth | Account metrics, with immediate metrics snapshot on subscribe. |

### Server responses

| Type | Purpose |
| --- | --- |
| `subscribed` / `unsubscribed` | Subscription acknowledgement. |
| `error` | Channel or authorization failure. |
| Calculation result | Response for `calculate_margin` or `calculate_profit`, with `request_id`, `success`, `data`, or `error`. |
| Channel update | Realtime update containing `channel` and source data payload. |

## Bridge, Feed, and Market Data APIs

The bridge service owns feed ingestion, quote/candle serving, central LP routing helpers, internal feed tenant controls, T4B controls, and `/ws/feed`.

### Public bridge routes

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Bridge health. | Public |
| `GET` | `/lp/health` | LP connectivity health. | Public |
| `GET` | `/ws/feed/status` | Feed runtime status, including cServer/source state when enabled. | Public status |
| `GET` | `/api/v1/market/symbols` | Market symbols for broker/feed. | Public |
| `GET` | `/api/v1/market/symbol-list` | Symbol list variant. | Public |
| `GET` | `/api/v1/market/quote` | Current quote lookup. | Public |
| `GET` | `/api/v1/market/ws-info` | Websocket connection information. | Public |
| `GET` | `/api/v1/candles` | Candle lookup. | Public |
| `GET` | `/api/v1/candles/symbols` | Candle-supported symbols. | Public |
| `GET` | `/swagger`, `/swagger.yaml` | Bridge Swagger UI/spec. | Public |

### Broker-token bridge routes

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/v1/central-lp/status` | Central LP status for broker feed/trading integration. | Broker service token |
| `POST` | `/api/v1/central-lp/order` | Submit one central LP order. | Broker service token |
| `POST` | `/api/v1/central-lp/orders` | Submit central LP order batch. | Broker service token |

### Internal bridge and gateway-control routes

| Group | Representative paths | Purpose | Auth |
| --- | --- | --- | --- |
| LP operations | `/api/v1/lps`, `/api/v1/fills`, `/api/v1/fills/quality`, `/api/v1/order` | LP listing, order routing, fills, and fill quality. | Internal API key |
| Gateway LP connection | `/api/v1/gateway/lp/required-fields`, `/status`, `/connect`, `/disconnect` | LP gateway setup and connection lifecycle. | Internal API key |
| Feed provider config | `/api/v1/gateway/feed/provider` | Apply or change feed provider config. | Internal API key |
| Feed tenant controls | `/api/v1/feed/status`, `/tenants`, `/tenant/connection-info`, `/sessions`, `/usage`, `/audit`, `/reload` | Tenant feed state, sessions, usage, audit, and reload operations. | Internal API key |
| Debug proof | `/internal/debug/feed/tick-proof` | Internal feed tick proof diagnostics. | Internal API key |
| Market-data admin | `/internal/admin/market-data/...` | Admin market-data configuration and diagnostics. | Internal API key |
| T4B controls | `/api/v1/t4b/status`, `/config`, `/fills`, `/order`, `/pending`, `/order/modify`, `/order/cancel`, `/test-order`, `/test-all` | T4B route, order, fill, and test helpers. | Internal API key |

## Bridge WebSocket API: `/ws/feed`

`/ws/feed` is the broker feed websocket used by SDKs, UIs, and backend consumers that need raw feed updates.

### Connection and auth

| Property | Behavior |
| --- | --- |
| Broker identity | `X-Broker-ID` header or `broker_id` query parameter. |
| Token input | `X-Broker-Token`, `Authorization: Bearer`, or query `token` when query-token auth is enabled. |
| Timeout | Registered outside the default request timeout so long-running websocket connections remain open. |
| Batching | Batch behavior can be requested by query/header flags such as `batch=true` or `X-RTX5-Feed-Batch`. |

### Client messages

| Command | Fields | Purpose |
| --- | --- | --- |
| `subscribe` | `symbols` or `symbol` | Subscribe to quote ticks. |
| `unsubscribe` | `symbols` or `symbol` | Unsubscribe from quote ticks. |
| `subscribe_candles` | `symbol`, `timeframe` or `tf` | Subscribe to candle updates. |
| `unsubscribe_candles` | `symbol`, `timeframe` or `tf` | Unsubscribe from candle updates. |

### Server messages

| Message | Important fields | Purpose |
| --- | --- | --- |
| Quote tick | `type`, `symbol`, `broker_id`, `bid`, `ask`, `daily_open`, `previous_close`, `session`, `time`, `timestamp`, `time_ms`, `timestamp_ms`, `provider`, `age_ms`, `tick_id`, `sequence`, `authority`, `expected_source`, `source_mismatch`, `stale`, `tradable`, `source` | Live quote/tick payload with source and freshness metadata. |
| Candle | `type`, `symbol`, `tf` or `timeframe`, `time`, `open`, `high`, `low`, `close`, `volume`, `tick_count`, `isClosed`, `close_time` | Live candle update payload. |
| Ack | `subscribed`, `unsubscribed`, `subscribed_candles`, `unsubscribed_candles` | Subscription acknowledgement. |

## Manager and Admin Backend APIs

The manager/admin backend exposes the broker staff API. It includes legacy RTX manager-compatible endpoints, REST v1/v2 aliases, admin feature groups, manager websocket feeds, SuperAdmin provisioning, and compatibility routes used by existing UIs and integrations.

### Swagger and public routes

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/Ping` | Manager ping. | Public |
| `GET` | `/ReadMe` | Manager readme/metadata. | Public |
| `GET` | `/swagger`, `/swagger-full`, `/swagger.yaml` | Swagger UI/spec when `ENABLE_SWAGGER` is enabled. | Config gated |
| `GET` | `/admin-swagger`, `/admin-swagger.yaml` | Admin Swagger UI/spec. | Config gated |
| `GET` | `/manager-swagger`, `/manager-swagger.yaml` | Manager Swagger UI/spec. | Config gated |

### Authentication and session routes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` / `POST` | `/Connect` | Legacy manager login/session creation. `POST` is preferred. |
| `POST` | `/api/v1/manager/auth/login` | Manager REST login. |
| `POST` | `/api/v2/auth/login` | v2 login alias used by UIs. |
| `POST` | `/api/v1/manager/auth/refresh` | Refresh manager token/session. |
| `POST` | `/api/v1/auth/refresh` | Refresh alias. |
| `POST` | `/api/v2/auth/refresh` | v2 refresh alias. |
| `GET` | `/api/v1/manager/auth/me` | Current manager user. |
| `GET` | `/api/v2/auth/me` | v2 current-user alias. |
| `POST` | `/api/v1/manager/manager-admin/auth/login` | Admin login variant. |
| `POST` | `/api/v2/admin/login` | v2 admin login alias. |

### SuperAdmin provisioning routes

These routes are enabled when the SuperAdmin public key is configured and are protected by SuperAdmin JWT verification.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/internal/provision/manager` | Provision manager/admin state from SuperAdmin. |
| `GET` | `/internal/provision/central-lp-credentials` | Fetch central LP credentials/configuration. |
| `POST` | `/internal/provision/central-lp-credentials` | Push central LP credentials/configuration. |
| `POST` | `/internal/provision/feed-config` | Push feed configuration. |
| `POST` | `/internal/provision/market-data-feed-config` | Push market-data feed configuration. |

### Secure REST feature groups

Most secure manager/admin routes are protected by session auth, license enforcement, API-key checks for some gateway routes, and role/permission middleware for sensitive operations.

| Feature group | Representative paths or route families | Purpose |
| --- | --- | --- |
| Accounts and users | `/AccountCreate`, `/AccountCreateAndDeposit`, `/Accounts`, `/AccountDetails`, account/user import and update routes | Account creation, details, imports, user state, password checks, and account lifecycle. |
| Groups | `/GroupList`, `/GroupGet`, `/GroupCreate`, `/GroupUpdate`, `/GroupDelete` and group-management routes | Group configuration and assignment. |
| Symbols and market watch | `/SymbolList`, `/SymbolsList`, `/SymbolGet`, market-watch routes | Symbol configuration, market-watch, and market-data visibility. |
| Trading and dealer operations | `/OrderSend`, `/OrderClose`, `/OrderModify`, `/Positions`, `/Orders`, dealer queue and approval routes | Manager trading, dealer workflows, and order lifecycle operations. |
| Deals and reports | `/DealHistory`, `/DailyRequest`, `/DailyRequestByGroup`, report routes | Deal history, daily reports, statements, and broker reports. |
| Finance transactions | `/api/v1/manager/transactions/deposit`, `/withdraw`, `/credit`, `/transfer` | Modern manager finance actions. |
| Deprecated finance compatibility | Legacy deposit, withdraw, credit, and balance routes | Compatibility with older manager clients. |
| IB management | IB tree, link/unlink, commission, approve/reject/suspend/update/delete routes | Introducing Broker administration and commissions. |
| Prop firm and challenges | Prop-firm route families | Challenge templates, accounts, progress, and administrative actions. |
| Bonus system | Bonus route families | Bonus configuration and account bonus state. |
| Risk management | Risk rules, exposure, alerts, and dealing queue route families | Risk controls and operational review. |
| RBAC and security | Role, permission, access, admin security, and session route families | Staff security and authorization model. |
| Platform and server config | Platform config, server config, backup/restore, broker license push | Broker runtime settings, backup/restore, and license synchronization. |
| Analytics | Analytics route families | Broker, user, trading, and operational analytics. |
| Communications | Mail, notification, and communications route families | Broker communications tooling. |
| Currency and conversion | Currency and conversion route families | Conversion/rate management. |
| PAMM/MAM | Admin PAMM/MAM route families | Money manager and allocation workflows. |
| KYC/AML/PEP | KYC, AML, PEP route families | Customer verification and compliance workflows. |
| Payments | Admin payments route families | Payment provider and transaction administration. |
| LP/Gateway routing | `/api/v1/manager/gateway/lp/*`, `/api/v1/gateway/lp/*` | LP configuration and connection control. |
| Feed tenant controls | `/api/v1/manager/feed/status`, `/feed/tenants`, `/feed/tenant/connection-info`, `/feed/sessions`, `/feed/usage`, `/feed/audit`, `/feed/reload` | Broker-facing feed tenant diagnostics and controls proxied to bridge/feed services. |
| Demo account compatibility | `/api/v1/public/demo-status`, `/api/v1/public/demo-groups`, `/api/v1/public/demo-account` | Public demo account creation and status. |

### Manager websocket endpoints

Manager websocket endpoints use session auth, commonly through an `id` token query parameter.

| Path | Purpose |
| --- | --- |
| `/OnTick` | Tick stream. |
| `/OnQuote` | Quote stream. |
| `/OnPositionUpdate` | Position updates. |
| `/OnOrderUpdate` | Order updates. |
| `/OnDealUpdate` | Deal updates. |
| `/OnAccountUpdate` | Account updates. |
| `/OnOrderProfit` | Order profit stream. |
| `/OnOrderProfitInterval` | Interval order-profit stream. |
| `/OnOrderProfitIntervalEx` | Extended interval order-profit stream. |
| `/OnUserUpdate` | User updates. |
| `/OnGroupUpdate` | Group updates. |
| `/OnSymbolUpdate` | Symbol updates. |
| `/OnConnectDisconnect` | Connect/disconnect events. |
| `/OnMarketWatch` | Market-watch updates. |
| `/OnRequesUpdate` | Request update stream. The path name is registered as spelled in source. |
| `/OnTickStat` | Tick statistics. |
| `/OnAccountMetrics` | Account metrics. |
| `/OnImportProgress` | Import progress. |

### Manager/Admin Swagger tag coverage

The full manager-admin Swagger includes these major groups: IB Management, Admin Payments, Admin PAMM/MAM, Market Data, Admin LP Gateway, KYC, Dealer, Accounts, WebSocket Events, Prop Firm, Admin Security and Access, Communications, Routing/LP, Risk, Analytics, Symbol Management, Workspace, Copy Trading, Deals, Reports, RBAC, Platform Config, Trading, Bonus, Server Configuration, Group Management, and related compatibility categories.

## SuperAdmin APIs

SuperAdmin owns cross-broker administration, broker discovery, broker provisioning support, licensing, routing governance, and the Market Data Hub control plane.

### Public SuperAdmin routes

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | SuperAdmin health. | Public |
| `GET` | `/swagger`, `/swagger.yaml` | SuperAdmin Swagger UI/spec. | Public |
| `GET` | `/rtx5/swagger`, `/rtx5/swagger.yaml` | RTX5 alias for Swagger UI/spec. | Public |
| `POST` | `/api/v1/admin/auth/login` | SuperAdmin login. | Public |
| `POST` | `/api/v1/auth/login` | Auth login alias. | Public |
| `GET` | `/api/v2/broker/servers` | Public broker server discovery used by UIs. | Public |
| `GET` | `/api/v1/admin/broker/servers` | Broker server discovery alias. | Public |
| `GET` | `/api/v1/broker/servers` | Broker server discovery alias. | Public |
| `GET` | `/api/v1/brokers/{broker_id}/logo` | Broker logo asset. | Public |

### Protected SuperAdmin route groups

| Group | Representative paths | Purpose |
| --- | --- | --- |
| Auth profile | `/api/v1/admin/auth/me` and aliases | Current SuperAdmin/admin user state. |
| Broker management | `/api/v1/admin/brokers...` | Broker CRUD, metadata, status, and broker assets. |
| License management | License plan, license key, validation, assignment, and status routes | Cross-broker license administration. |
| Broker servers | Broker server CRUD and all-server views | Public discovery backing data and backend service configuration. |
| Stats and audit | Stats and audit route families | SuperAdmin operational visibility. |
| Routing groups and LP routing | Routing group, LP routing, hidden markup, and LP dispatch delay routes | Global routing governance and policy. |
| Gateway LP proxy | Gateway LP route families | SuperAdmin-driven LP setup and diagnostics. |
| Market Data Hub LPs | Market Data Hub LP routes | LP registry and market-data hub configuration. |
| Live symbols | Live-symbol routes | Tradable/feed-visible symbol management. |
| Broker FIX accounts | Broker FIX account routes | FIX account configuration per broker. |
| Feed assignments | Feed assignment routes | Assign feed sources and broker symbol coverage. |
| Symbol categories | Symbol category routes | Symbol grouping and category governance. |
| Category permissions | Category permission routes | Permission controls by symbol category. |
| Symbol permissions | Symbol permission routes | Per-symbol access controls. |
| Symbol registry | Symbol registry routes | Cross-broker symbol registry. |
| Failover events | Failover event routes | Feed/LP failover visibility. |
| FIX sessions | FIX session routes | FIX session state and controls. |
| Candle storage | Candle storage routes | Candle storage configuration and status. |
| Candle gaps | Candle gap routes plus stream | Gap visibility and realtime gap updates. |
| Candle management | Candle management routes | Candle maintenance and remediation workflows. |
| LP monitoring | LP monitoring routes | LP health and monitoring. |
| Audit log | Market Data Hub audit-log routes | Market Data Hub activity audit. |

### SuperAdmin realtime route

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/market-data/candle-gaps/stream` | Server-sent events stream for candle gap updates. | SuperAdmin JWT |

The SuperAdmin source also registers aliases without `/admin` for several Market Data Hub routes under `/api/v1/...` to support existing clients.

## History, Candles, Gaps, and Backfill APIs

History is split across the Go history backend, the Node Dukascopy fetcher, and the Python gap backfill service.

### Go history backend

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Service health. | Public |
| `GET` | `/history/candles/{symbol}` | Candle history lookup. | API key |
| `GET` | `/history/candles/{symbol}/latest` | Latest candle lookup. | API key |
| `POST` | `/history/candles/batch` | Batch candle lookup. | API key |
| `GET` | `/history/ticks/{symbol}` | Tick history lookup. | API key |
| `GET` | `/history/stats/{symbol}` | History statistics for a symbol. | API key |
| `POST` | `/history/generate/{symbol}` | Generate or repair symbol history. | API key |
| `POST` | `/history/backfill/mt5` | MT5 backfill trigger. | API key |
| `GET` | `/history/backfill/jobs/{id}` | Backfill job status. | API key |
| `GET` | `/history/backfill/coverage/{symbol}` | Backfill coverage by symbol. | API key |
| `GET` | `/history/trades` | Account trade history. | API key plus optional trader principal |
| `GET` | `/history/deals` | Account deal history. | API key plus optional trader principal |
| `GET` | `/history/orders` | Account order history. | API key plus optional trader principal |
| `GET` | `/history/balance` | Account balance history. | API key plus optional trader principal |
| `GET` | `/history/equity/{account}` | Equity history. | API key plus optional trader principal |
| `POST` | `/history/download` | Start external/history download job. | API key |
| `GET` | `/history/download/jobs` | List download jobs. | API key |
| `GET` | `/history/download/symbols` | List downloadable symbols. | API key |
| `GET` | `/history/download/check/{symbol}` | Check symbol download coverage. | API key |
| `GET` | `/history/download/{jobId}` | Download job detail. | API key |
| `DELETE` | `/history/download/{jobId}` | Delete/cancel download job. | API key |
| Any | `/history/api/v1/*` | Proxy to the Node fetcher API. | API key |

### History websocket: `/ws/history`

| Property | Behavior |
| --- | --- |
| Auth | Websocket API key middleware. Browser clients may use `api_key` query parameter because custom headers are not always available during websocket upgrade. |
| Origin | Checked against configured CORS/origin allowlist. |
| Subscribe messages | `action` or `type` plus `symbol(s)` and `timeframe(s)`. |
| Broadcast messages | `candle.close` and `candle.update`. |

### Dukascopy fetcher API

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Fetcher health. | Public |
| `GET` | `/api/v1/symbols` | Supported symbols. | Auxiliary API key |
| `GET` | `/api/v1/timeframes` | Supported timeframes. | Auxiliary API key |
| `POST` | `/api/v1/candles/fetch` | Fetch candle data. | Auxiliary API key |
| `POST` | `/api/v1/download` | Start one download job. | Auxiliary API key |
| `POST` | `/api/v1/download/all` | Start broad download job. | Auxiliary API key |
| `POST` | `/api/v1/catchup` | Start catch-up run. | Auxiliary API key |
| `GET` | `/api/v1/jobs` | List fetch/download jobs. | Auxiliary API key |
| `GET` | `/api/v1/jobs/:jobId` | Fetch job detail. | Auxiliary API key |
| `GET` | `/api/v1/status` | Overall fetcher status. | Auxiliary API key |
| `GET` | `/api/v1/status/:symbol` | Symbol status. | Auxiliary API key |
| `GET` | `/api/v1/gaps` | Gap listing. | Auxiliary API key |

### Gap backfill service

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/healthz` | Liveness health. | Public |
| `GET` | `/readyz` | Readiness health. | Public |
| `GET` | `/metrics` | Prometheus-style metrics. | Public/source-configured |
| `POST` | `/scan` | Scan for candle gaps. | Auxiliary key |
| `GET` | `/config` | Read effective gap-scan configuration. | Auxiliary key |

## Auxiliary Backend Services

### Reports backend

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health`, `/reports/health` | Health aliases. | Public |
| `GET` | `/api/v1/statement/{login}` and `/reports/api/v1/statement/{login}` | Account statement. | Internal API key |
| `GET` | `/api/v1/equity/{login}` and `/reports/api/v1/equity/{login}` | Equity report. | Internal API key |
| `GET` | `/api/v1/daily/all` and `/reports/api/v1/daily/all` | Daily report for all accounts. | Internal API key |
| `GET` | `/api/v1/daily/{login}` and `/reports/api/v1/daily/{login}` | Daily report for one account. | Internal API key |
| `GET` | `/api/v1/export/{login}` and `/reports/api/v1/export/{login}` | Export account report. | Internal API key |
| `GET` | `/api/v1/summary/broker` and `/reports/api/v1/summary/broker` | Broker summary report. | Internal API key |

### Risk backend

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Health. | Public |
| `GET` | `/api/v1/exposure` | Broker exposure. | Internal API key |
| `GET` | `/api/v1/exposure/{symbol}` | Symbol exposure. | Internal API key |
| `GET` | `/api/v1/book` | Risk book view. | Internal API key |
| `GET` | `/api/v1/rules` | Risk rules. | Internal API key |
| `POST` | `/api/v1/rules` | Create risk rule. | Internal API key plus operator role headers |
| `PUT` | `/api/v1/rules/{id}` | Update risk rule. | Internal API key plus operator role headers |
| `DELETE` | `/api/v1/rules/{id}` | Delete risk rule. | Internal API key plus operator role headers |
| `GET` | `/api/v1/alerts` | Risk alerts. | Internal API key |
| `POST` | `/api/v1/alerts/{id}/acknowledge` | Acknowledge alert. | Internal API key plus operator role headers |
| `GET` | `/api/v1/dealing/queue` | Dealer/risk queue. | Internal API key |
| `POST` | `/api/v1/dealing/approve/{ticket}` | Approve queued item. | Internal API key plus operator role headers |
| `POST` | `/api/v1/dealing/reject/{ticket}` | Reject queued item. | Internal API key plus operator role headers |

### Logging backend

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Health. | Public |
| `GET` | `/api/v1/audit` | Audit log. | Internal API key and optional broker/JWT principal |
| `GET` | `/api/v1/audit/export` | Audit export. | Internal API key and optional broker/JWT principal |
| `GET` | `/api/v1/audit/search` | Audit search. | Internal API key and optional broker/JWT principal |
| `GET` | `/api/v1/metrics/latency` | Latency metrics. | Internal API key |
| `GET` | `/api/v1/metrics/volume` | Volume metrics. | Internal API key |

### News backend

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Health. | Public |
| `GET` | `/api/v1/news` | News list. | Service route source does not show trader auth. |
| `GET` | `/api/v1/news/breaking` | Breaking news. | Service route source does not show trader auth. |
| `GET` | `/api/v1/calendar` | Economic calendar. | Service route source does not show trader auth. |
| `GET` | `/api/v1/calendar/today` | Today's economic calendar. | Service route source does not show trader auth. |
| `GET` | `/api/v1/calendar/week` | Weekly economic calendar. | Service route source does not show trader auth. |

### Exchange crypto service

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Health. | Public |
| `GET` | `/api/v1/status` | Exchange/crypto feed status. | Internal API key |
| `GET` | `/api/v1/symbols` | Symbols. | Internal API key |
| `GET` | `/api/v1/metrics` | Metrics. | Internal API key |
| `POST` | `/api/v1/subscribe/{symbol}` | Subscribe to symbol. | Internal API key |
| `POST` | `/api/v1/unsubscribe/{symbol}` | Unsubscribe from symbol. | Internal API key |

### Broker license agent

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | Agent health. | Local/service deployment route |
| `GET` | `/license/status` | Current broker license status. | Local/service deployment route |
| `GET` | `/license/check/account` | Account-limit check. | Local/service deployment route |
| `GET` | `/license/check/module/{module}` | Module entitlement check. | Local/service deployment route |
| `POST` | `/license/refresh` | Refresh license from authority. | Local/service deployment route |

### SuperAdmin license server

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/health` | License server health. | Public |
| `POST` | `/api/v1/validate` | Validate broker license. | Service/license validation flow |
| `POST` | `/api/v1/heartbeat` | Broker license heartbeat. | Service/license validation flow |
| `POST` | `/api/v1/licenses` | Create license. | Admin API key |
| `GET` | `/api/v1/licenses` | List licenses. | Admin API key |
| `GET` | `/api/v1/licenses/{key}` | License detail. | Admin API key |
| `PUT` | `/api/v1/licenses/{key}` | Update license. | Admin API key |
| `POST` | `/api/v1/licenses/{key}/suspend` | Suspend license. | Admin API key |
| `POST` | `/api/v1/licenses/{key}/revoke` | Revoke license. | Admin API key |
| `POST` | `/api/v1/licenses/{key}/extend` | Extend license. | Admin API key |
| `GET` | `/api/v1/usage/monthly` | Monthly usage view. | Admin API key |
| `GET` | `/api/v1/usage/{key}` | Usage for one license. | Admin API key |
| `GET` | `/api/v1/dashboard` | License dashboard. | Admin API key |

## SDK Coverage

### Rust SDK: `rtx5-sdk`

The Rust SDK is a stable broker-facing client for the manager REST surface.

| Module | Coverage | Representative endpoints |
| --- | --- | --- |
| `auth` | Manager authentication. | `POST /api/v2/auth/login`; legacy `GET /Connect` is documented as deprecated. |
| `accounts` | Account creation, details, list, and create-and-deposit. | `/AccountCreate`, `/AccountCreateAndDeposit`, `/Accounts`, `/AccountDetails` |
| `groups` | Group CRUD. | `/GroupList`, `/GroupGet`, `/GroupCreate`, `/GroupUpdate`, `/GroupDelete` |
| `symbols` | Symbol list/details. | `/SymbolList`, `/SymbolsList`, `/SymbolGet` |
| `market_data` | Ticks and chart/history reads. | `/TickLast`, `/ChartRequest`, `/TickHistory` |
| `trading` | Order and position operations. | `/OrderSend`, `/OrderClose`, `/OrderModify`, `/Positions`, `/Orders` |
| `finance` | Deposit and balance adjustment. | `/Deposit`, `/BalanceAdjustment` |
| `reports` | Deal and daily reports. | `/DealHistory`, `/DailyRequest`, `/DailyRequestByGroup` |
| `raw` | Escape hatch for unsupported manager endpoints. | Caller-specified paths |

### Go SDK: `rtx5-sdk-go`

The Go SDK mirrors the manager REST modules and emphasizes production integration behavior.

| Module | Coverage | Notes |
| --- | --- | --- |
| Auth/accounts/groups/symbols/market data/trading/finance/reports/raw | Same manager REST families as Rust SDK. | State-changing account, finance, and trading calls send `Idempotency-Key`. HTTPS is enforced by default except loopback or explicit insecure configuration. |
| Known gaps | Trader/webterminal professional SDK surface, realtime websocket helpers, IB, SuperAdmin, and modern POST finance are not complete in the README coverage. | Use raw client or service-specific clients until expanded. |

### Python SDK: `rtx5-sdk-python`

The Python SDK covers manager REST and adds bridge live market-data helpers.

| Module | Coverage | Representative endpoints or behavior |
| --- | --- | --- |
| Manager REST modules | Auth, accounts, groups, symbols, market data, trading, finance, reports, raw. | Same manager-compatible endpoint families as Rust/Go. |
| `market_data` bridge helpers | Feed status, broker symbols, quote, candles, and ticks. | `GET /ws/feed/status`, `/api/v1/market/symbols`, `/api/v1/market/symbol-list`, `/api/v1/market/quote`, bridge candle/tick routes. |
| `live_market_data` / websocket | Connects to bridge `/ws/feed`. | Uses broker token headers and optional broker id; supports quote and candle subscribe/unsubscribe helpers. |

## UI Consumption Boundaries

| UI | Consumed surfaces | Boundary notes |
| --- | --- | --- |
| Webterminal UI | Gateway `/api/v2/*`, gateway `/ws/v2`, bridge `/ws/feed`, broker discovery/config, account/trading/market data/workspace APIs | Webterminal resolves backend targets from runtime config and broker discovery. It consumes trader auth, account state, orders, pending/OCO, positions, quotes, candles, ticks, depth, workspaces, and realtime account/market channels. |
| Broker Manager UI | SuperAdmin broker discovery, manager `/api/v2/auth/login`, `/api/v2/admin/login`, `/api/v1/auth/refresh`, manager/admin APIs | Manager UI discovers broker server targets from SuperAdmin, then uses selected broker manager/admin endpoints for staff workflows. |
| Broker Admin UI | Manager/admin service APIs, gateway admin compatibility routes, feed tenant/gateway LP controls, communications, account/risk/report services | Admin UI is the broadest back-office consumer. It spans manager compatibility endpoints, admin feature groups, gateway admin routes, feed/LP configuration, reporting, risk, and communications. |
| SuperAdmin UI or external admin client | SuperAdmin `/api/v1/admin/*`, `/api/v2/broker/servers`, Market Data Hub routes, candle gap SSE | Owns cross-broker setup, market-data hub operations, broker discovery, license management, and candle gap monitoring. |
| SDK consumers | Manager REST SDKs and Python bridge feed SDK helpers | Rust/Go focus on manager REST. Python also offers live bridge market-data websocket coverage. |

## Integration Feature Map

| Feature | Primary service | REST surface | Realtime surface | SDK/UI coverage |
| --- | --- | --- | --- | --- |
| Trader auth and account access | Gateway | `/api/v2/auth/*`, `/api/v2/accounts/*` | `/ws/v2` account channels | Webterminal |
| Trader trading | Gateway | Trading, orders, pending orders, OCO, positions | `/ws/v2` orders/positions/deals | Webterminal |
| Public and authenticated market data | Gateway and bridge | `/api/v2/market-data/*`, `/api/v1/market/*`, candle/tick routes | `/ws/v2`, `/ws/feed`, `/ws/history` | Webterminal, Python SDK |
| Manager account administration | Manager/Admin backend | Legacy account routes and `/api/v1/manager/*` | Manager websocket update routes | Rust/Go/Python SDKs, Manager/Admin UI |
| Finance operations | Gateway and Manager/Admin backend | Gateway admin finance routes, `/api/v1/manager/transactions/*`, legacy finance compatibility | Account/order update streams | SDKs and Admin UI |
| IB, prop firm, bonus, copy trading | Gateway and Manager/Admin backend | Gateway trader routes plus manager/admin route families | Account/order/deal update streams where applicable | Webterminal, Admin UI |
| LP and routing | Bridge, Manager/Admin backend, SuperAdmin | Bridge LP routes, manager gateway LP routes, SuperAdmin routing routes | Status/event streams where exposed | Admin UI, SuperAdmin |
| Feed tenant and source controls | Bridge, Manager/Admin backend, SuperAdmin | Bridge feed tenant routes, manager feed proxy routes, SuperAdmin Market Data Hub | `/ws/feed`, candle gap SSE | Admin UI, SuperAdmin, Python SDK |
| History and backfill | History backend, Dukascopy fetcher, gap service | `/history/*`, `/api/v1/*` fetcher, `/scan` | `/ws/history` | Gateway routes expose selected trader-facing history/candle/tick APIs |
| Reports | Reports backend and Manager/Admin backend | Reports backend `/api/v1/*`, manager report families | None confirmed beyond manager update websockets | Admin UI, SDK report modules |
| Risk and dealer queue | Risk backend and Manager/Admin backend | Risk backend `/api/v1/*`, manager risk/dealer route families | Manager websocket events | Admin UI |
| Licensing | License agent, SuperAdmin license server, Manager/Admin backend | Agent `/license/*`, license server `/api/v1/*`, manager broker license push, SuperAdmin license routes | None confirmed | SuperAdmin and backend services |
| News and calendar | News backend and gateway Swagger tag | `/api/v1/news`, `/api/v1/calendar*`, gateway news-tagged routes | None confirmed | Trader UI/API consumers |

## Documentation Caveats

- Manager/Admin has more than 550 operations in the full Swagger file. This feature document summarizes the service groups and high-value externally consumed surfaces; full method/path coverage is in [API_Routes_Index.md](API_Routes_Index.md), including Manager/Admin Swagger rows and source-registration rows.
- Swagger and source registration are not always identical in naming, aliasing, or deployment gating. Where source revealed auth or gating, the source behavior is documented.
- This is not a runtime verification report. Public reachability, currently deployed versions, database state, broker-specific feed state, and secrets/config correctness must be verified against the live environment separately.
- Some service-level auth behavior depends on deployment configuration. The doc names the auth type visible in source, but does not include secret names or values.
