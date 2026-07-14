# RTX5 Business Logic and Workflows

This document explains the current RTX5 business behavior as verified from the
workspace source. It is not a live deployment attestation. Code paths, data
ownership, and workflow rules below are source-verified; anything about whether
a broker is currently live, configured, funded, migrated, or receiving fresh
market data must be checked against the running services and databases.

## Source Basis

Primary source-verified areas:

- Broker Gateway: `ORRNN-RTX5-Broker-Backend/services/gateway/**`
- Broker Manager/Admin Backend: `ORRNN-RTX5-Broker-Backend/services/RTX5-Manager-Admin-Backend/manager-backend/**`
- Bridge and market-data feed hub: `ORRNN-RTX5-Broker-Backend/services/bridge/**`
- Risk backend: `ORRNN-RTX5-Broker-Backend/services/risk-backend/**`
- License agent: `ORRNN-RTX5-Broker-Backend/services/license-agent-Broker/**`
- SuperAdmin control plane: `ORRNN-RTX5-SuperAdmin/services/RTX5-SuperAdmin/**`
- SuperAdmin license server: `ORRNN-RTX5-SuperAdmin/services/license-server-SuperAdmin/**`
- Existing docs and static audit data under `ORRNN-RTX5-Broker-Backend/docs/**`,
  `RTX5_Documentation/data/**`, and `ORRNN-RTX5-REVIEW/maps/**` were used only
  as secondary orientation references.

## Platform Boundaries

RTX5 is implemented as a multi-broker trading platform with three main business
surfaces:

| Surface | Business owner | Main responsibilities |
|---|---|---|
| SuperAdmin | RTX5 platform operator | Broker lifecycle, licensing, broker servers, platform audit, market-data control plane, central LP credentials, broker manager credential recovery and reset. |
| Broker Manager/Admin Backend | A broker tenant and its manager users | Broker-scoped account administration, manager sessions, account import, finance approvals, risk views, IB/PAMM/MAM/copy/prop/bonus operations, routing and broker admin functions. |
| Broker Gateway | Traders and trading operations | Trader auth, demo registration, account APIs, market data APIs, order execution, position management, balance operations, margin monitor, stop-out, swaps, and event publishing. |

Source-verified behavior:

- `broker_id` is the tenant identity that ties users, accounts, manager accounts,
  brokers, broker servers, licenses, market-data permissions, and many
  manager-side workflows together.
- SuperAdmin has platform-wide control. Broker Manager/Admin routes are
  broker-scoped through manager sessions and permissions. Gateway trader routes
  are scoped through JWT/API-key claims and linked account ownership.
- Manager and manager-admin users coexist in the same manager backend and
  `manager_accounts` table. `is_admin=true` represents a broker admin/tenant
  admin style role; non-admin managers use manager roles and permissions.
- SuperAdmin is separate from broker manager-admin: it owns broker lifecycle and
  platform-wide controls, while broker manager-admin owns the broker's day-to-day
  accounts and operations.

Deployment/runtime assumptions:

- A broker being present in source or in documentation does not prove it is live.
- A broker being configured in SuperAdmin does not prove its broker backend has
  the same config or that the service is running the latest code.
- Market-data source truth for a live broker must be verified from runtime
  status endpoints and the database, not from source alone.

## Broker Onboarding

Source-verified workflow:

1. SuperAdmin creates a broker through the broker creation handler.
2. The request requires `broker_id`, `name`, and `server_ip`.
3. License plan input can be a plan name or plan code; the source resolves it
   against active rows in `license_plans`.
4. Plan defaults apply to max accounts, max managers, max instruments, monthly
   fee, grace period, valid days, and enabled modules. The create request can
   override several of those values.
5. SuperAdmin generates a license key from the resolved plan code and broker
   name.
6. Broker creation is transactional for the broker row, first broker server row,
   first admin-manager account, and encrypted manager credential vault row.
7. The first manager login is allocated from the manager login range and stored
   as `is_admin=true` with the broker's `broker_id`.
8. SuperAdmin returns the first manager credential to the caller and also stores
   it in the credential vault so SuperAdmin can reveal or reset it later.
9. SuperAdmin attempts asynchronous provisioning to the broker Manager Backend
   when a broker API URL is configured. Provisioning failure is logged and does
   not roll back broker creation.

Business implication:

- Broker onboarding is designed to create a broker identity, a license, a first
  server, and a first broker-admin login together. It is not just a metadata row.
- The broker server is part of tenant isolation: manager login requires a server
  parameter so the same numeric login cannot be interpreted without broker/server
  context.
- The generated password is sensitive operational material. The documentation
  deliberately does not include any secret value.

Related operational controls:

- SuperAdmin can list, read, update, suspend, activate, delete, and purge brokers.
- SuperAdmin can list broker usage and stats.
- SuperAdmin can add, enable, remove, and ping broker servers.
- SuperAdmin can reset broker manager password and reveal stored manager
  credentials through protected admin routes.
- SuperAdmin can extend broker licenses and regenerate license keys.

Deployment/runtime assumptions:

- A successful source-level broker creation path does not prove the broker's
  Manager Backend accepted async provisioning. That must be checked from
  SuperAdmin audit/logs and the broker Manager Backend `manager_accounts` rows.
- Server URLs, domains, and broker API URLs are configuration; live routing must
  be verified against the running proxy and service health.

## Tenant and Broker Identity

Source-verified behavior:

- `broker_id` is propagated through trader JWT claims, API-key validation,
  accounts, users, manager sessions, manager accounts, broker servers, and many
  control-plane tables.
- Gateway trader login requires a broker identity for non-admin user lookup and
  rejects disabled users or invalid linked account statuses.
- Manager sessions carry `broker_id` and `is_admin`. Tenant admin sessions inject
  broker scope for permission checks.
- Broker-scoped managers can operate only on the broker selected through their
  validated session.
- SuperAdmin routes accept explicit broker identifiers because SuperAdmin spans
  all brokers.

Business implication:

- The platform is broker-tenant first. The same business object, such as an
  account login, must be interpreted with its broker scope where the route
  supports multi-broker data.
- Any integration that bypasses `broker_id` risks cross-tenant leakage or
  ambiguous account ownership.

## Licensing and Subscriptions

Source-verified behavior:

- SuperAdmin manages license plans in `license_plans`.
- Plans include code, name, max accounts, max managers, max instruments, monthly
  fee, setup fee, grace period days, valid days, enabled modules, and active
  status.
- A plan with zero max accounts/managers/instruments is displayed as unlimited
  on SuperAdmin responses.
- Plan deletion is hard-delete only when no active broker uses the plan. Plans
  in use are deactivated so existing brokers keep their assigned plan while new
  broker creation cannot select it.
- The SuperAdmin license server validates license key plus broker identity,
  checks status, applies expiry and grace-period logic, and records heartbeats.
- The broker license agent validates license on startup, caches a license,
  falls back to local broker DB state when allowed and needed, sends heartbeats,
  listens for signed NATS license updates when configured, and exposes local
  status/check endpoints.
- License agent enforcement covers account creation and module access from the
  currently loaded license. Remote license responses are treated as entitlement
  authority, while live account usage is refreshed from the broker-local DB.

Business implication:

- Subscription policy is expressed as plan entitlements and broker license state.
- Broker-local account usage is the source for account-cap enforcement; the
  license authority defines the cap, not the current usage.
- Expired licenses can be valid during grace period for validation, but business
  behavior differs by service. For example, manager login checks license status
  and grace-period state, while trader gateway trading paths check active
  broker/license status and valid-until before allowing operations.

Deployment/runtime assumptions:

- Whether a broker can currently create an account depends on the loaded license
  in the running license agent and the broker-local account count.
- Whether a module is usable in production depends on the license agent, current
  license cache, NATS updates, and the calling service enforcing that module.

## Auth, Sessions, and Roles

### Trader Gateway

Source-verified behavior:

- Trader auth supports direct username/email/login plus password and broker
  identity.
- Public registration creates demo trader accounts only.
- Trader JWTs contain user ID, username, role, `broker_id`, and account login.
- Gateway auth accepts Bearer JWTs and API keys.
- JWT validation re-reads user/account state to reject disabled users, invalid
  account statuses, password-change invalidation, and forced logout.
- Refresh tokens are rotated.
- API keys are generated with an RTX5 prefix, shown once, and can be listed or
  revoked.
- Logout-all sets a force-logout timestamp.
- Password change enforces complexity, bcrypt hashing, cache purge, and refresh
  token cleanup.

### Manager/Admin Backend

Source-verified behavior:

- Manager login requires user, password, and server.
- Login checks brute-force lockout, manager account enablement, broker-specific
  license status, platform license gate, and server ownership for non-admin
  broker managers.
- Sessions are stored in Redis with access and refresh tokens.
- Refresh validates the login and rotates the refresh token.
- `is_admin=true` sessions have admin privilege in manager middleware.
- Non-admin managers use `manager_roles.permissions`; permissions are cached and
  scoped to broker sessions.

### SuperAdmin

Source-verified behavior:

- SuperAdmin has its own admin auth namespace.
- Protected SuperAdmin routes require SuperAdmin admin middleware.
- SuperAdmin audit logic masks license fields in audit payloads.

Business implication:

- There are three separate auth domains: SuperAdmin, broker manager/admin, and
  trader gateway. They should not be treated as interchangeable even if they
  share some database tables.

## Account Lifecycle

### Demo Registration

Source-verified behavior:

- Public registration creates trader role users and a linked demo trading
  account.
- Password must meet minimum strength rules.
- Registration requires an active broker and active license.
- The account is created in a demo group, with default demo balance and linked
  user/API-key response.
- The initial demo balance is recorded in `balance_ops`.

Business implication:

- Self-service onboarding is demo-only. Live/non-demo accounts are a
  broker-manager/admin operation.

### Manager-Created Accounts

Source-verified behavior:

- Account creation through the gateway requires admin or manager role.
- Login numbers are assigned by database sequence; supplied login is ignored.
- Defaults include group, leverage, currency, balance, and credit when omitted.
- Initial balance and credit are bounded.
- Non-demo account creation checks broker account limits.
- New account creation records audit rows.
- Account updates are ownership/broker-scoped and allow fields such as name,
  group, leverage, and status with validation.

### Account Import

Source-verified behavior:

- Manager Backend has account import preview and commit flows.
- Preview is read-only and broker-scoped.
- Commit creates an `account_import_jobs` row and enqueues asynchronous import
  work.
- Parse rejects and audit are recorded.

Business implication:

- Bulk account migration is intentionally staged. Operators can preview and then
  commit a queued import rather than directly pushing every parsed row into live
  accounts.

## Finance, Deposits, Withdrawals, and Ledger

Source-verified behavior:

- Balance-changing operations are recorded in `balance_ops`.
- Gateway manager/admin deposit, withdrawal, and credit operations are
  broker-scoped unless the caller is an unscoped superadmin-style caller.
- Deposit/withdraw/credit amounts are bounded and validated as finite positive
  values, with credit allowing positive or negative credit adjustment.
- Withdrawal balance deduction uses atomic SQL conditions so balance cannot go
  below zero from concurrent withdrawals.
- Financial writes use durable transactions with synchronous commit where the
  gateway explicitly sets it.
- Trader withdrawal requests do not immediately deduct balance. They create a
  request after considering pending withdrawals in available-balance checks.
- Manager Backend supports payment methods, deposit requests, withdrawal
  requests, approvals, rejections, transaction history, account transfers,
  bulk finance operations, and previews for bulk actions.
- Transfer funds checks that both accounts belong to the same broker and writes
  the transfer atomically.
- Bulk finance can target groups or explicit logins and supports preview mode
  before execution.

Business implication:

- The ledger model separates trader requests from manager approval and final
  account mutation.
- Broker operators can do direct administrative finance operations, but source
  enforces broker scope and durable account updates.
- Finance views should treat `balance_ops`, payment request tables, and audit
  rows as business evidence, not just account balance snapshots.

## Trading Lifecycle

Source-verified market-order lifecycle:

1. Trader submits an order through the gateway.
2. Gateway resolves account login from request body or JWT account claim.
3. Gateway verifies account ownership and broker scope.
4. Gateway loads broker status/license and rejects inactive or expired broker
   states.
5. Gateway validates side, symbol, instrument, account status, group trading
   permissions, volume min/max/step, and symbol permissions.
6. Gateway reads fresh quote data from Redis and applies the live quote guard.
7. Gateway resolves broker/group/symbol LP route using precedence from exact
   broker/group/symbol to wildcard fallbacks.
8. Gateway applies group spread and hidden markup where configured.
9. Gateway calculates margin, fees, and account impact.
10. Gateway writes order, position, deal, and account changes in a durable
    transaction.
11. Gateway publishes trading and account events.

Business behavior:

- Market orders are not accepted from stale, missing, unauthorized, or
  non-tradable quotes.
- Gateway supports both hedging and netting account modes in execution logic.
- Idempotency keys are supported for market orders to prevent duplicate
  execution on retries.
- Broker/group/symbol routing controls whether execution is internal, external,
  A-book, B-book, or hybrid according to route configuration.
- A-book and hybrid routes require valid external LP configuration; B-book is
  internal/RTX5-side execution.

### Pending Orders and OCO

Source-verified behavior:

- Pending order types include buy limit, sell limit, buy stop, and sell stop.
- Pending order placement validates active account, trade permissions, broker
  symbol scope, executable LP route, fresh quote, trigger price relationship to
  current bid/ask, and SL/TP relationship to trigger price.
- Pending orders can be listed, modified, and cancelled with ownership checks.
- OCO routes are present for pair lifecycle operations.

### Position Management

Source-verified behavior:

- Close position locks the account and position row, validates a fresh quote,
  calculates close price from bid/ask by side, computes realized profit, handles
  partial or full close, inserts a deal, updates balance, and publishes events.
- SL/TP and trailing stop modification validates current market side rules:
  buy SL below current price and buy TP above, with inverse sell rules.
- Background SL/TP monitor reacts to tick events and polls Redis tick keys. It
  validates fresh quotes before triggering stop loss, take profit, or trailing
  stop close paths.

Business implication:

- Trading is price-authority sensitive: execution and automated closes use the
  same fresh-quote guard rather than trusting any cached price blindly.

## Margin, Risk, and Stop-Out

Source-verified behavior:

- Margin calculation uses account leverage, group lot divisor, instrument
  calculation mode, contract size, margin rate, margin currency, and conversion
  rates.
- Profit calculation uses symbol side, open/close price, volume, lot divisor,
  digits, calculation mode, contract size, tick size/value, profit currency, and
  account-currency conversion.
- Gateway exposes margin and profit calculators.
- The margin monitor runs periodically, calculates floating PnL and margin from
  fresh quote data, caches metrics, and emits margin-call events.
- Stop-out requires complete live PnL valuation for all open positions. If any
  required fresh quote is missing, source skips stop-out for that account rather
  than closing from partial valuation.
- Stop-out closes positions starting with the most unprofitable live-valued
  positions and rechecks margin level after each close.
- Risk manager routes support risk limit CRUD, risk events, event acknowledgement,
  exposure by book/group/account, and margin-level style views.
- Risk backend maintains an exposure book, evaluates rules, persists alerts, and
  can publish hedge requests when net exposure breaches thresholds.
- Dealing queue handlers exist for manual review/resolution workflows.

Business implication:

- Stop-out is intended to be conservative. It should not liquidate when quote
  coverage is incomplete.
- Risk exists in both broker manager views and a dedicated risk backend. Manager
  views are useful for operator workflow; risk-backend state is relevant for
  exposure/rules/alert automation.

## Swaps, Rollover, Commissions, and Profit

### Swaps and Rollover

Source-verified behavior:

- Rollover runs daily at UTC time from `server_settings`, defaulting to 21:00 UTC.
- Open positions are scanned with instrument swap rates, contract size, tick size,
  account swap-free flag, and group lot divisor.
- Swap-free accounts are skipped.
- Triple-swap day is read from instrument `swap_rollover_3days`, defaulting to
  Wednesday-style behavior.
- Rollover is idempotent per position per day through `rollover_log`.
- Applied swap updates the position swap field and publishes per-account and
  completion events.

### Profit and Fees

Source-verified behavior:

- Profit is computed by shared calculation helpers with instrument calculation
  modes and currency conversion.
- Close paths write realized deals and update account balance.
- Gateway close paths call best-effort IB commission accrual and PAMM PnL
  allocation hooks after realized deal creation.
- PAMM performance and management fees are manager-side workflows that create fee
  charges, fee history, investor ledger entries, and manager account credits.
- Bonus awards and cancellations can affect account credit or balance and write
  balance operation rows.

Business implication:

- Account balance is only one projection. Complete financial truth needs deals,
  swaps, balance operations, commissions, PAMM ledger rows, fee history, and
  bonus rows.

## Market-Data Business Contract

Source-verified behavior:

- Gateway quote reads from Redis `tick:{symbol}`.
- Live quote validation rejects empty, malformed, zero bid/ask, symbol mismatch,
  stale, non-tradable, source-mismatch, missing timestamp, or over-age quote
  payloads.
- Default max quote age is 2 seconds unless configured by
  `MARKET_DATA_MAX_QUOTE_AGE_SEC`.
- cServer-only guard defaults to enabled. In that mode, quotes must carry source
  `cserver` and RTX5 hub authority metadata.
- Stale quotes return a stale-quote style business error; source mismatch returns
  a source-mismatch style business error.
- Instruments are filtered by enabled status, broker/account symbol scope, group
  trade allowed state, group allow/block lists, and group-symbol settings.
- Candles are served from stored candles and/or tick aggregation depending on
  timeframe and available data. Higher timeframes can derive from stored lower
  timeframe candles.
- The bridge feed hub exposes provider status with configured feed provider,
  active source, provider connection, last tick age, and streaming symbol counts.
- SuperAdmin market-data hub routes manage LPs, broker FIX accounts, feed
  assignments, category permissions, symbol permissions, symbol registry,
  failover events, FIX sessions, candle storage, candle gaps, backfill, and
  guarded candle management.

Business implication:

- Market data is not simply "a price exists." RTX5 treats quote source,
  authority, freshness, tradability, and broker symbol permissions as business
  preconditions for trading.
- SuperAdmin controls the market-data control plane. Broker Gateway enforces the
  runtime trading contract.

Deployment/runtime assumptions:

- Source shows the cServer-only guard defaults and endpoint behavior. It does not
  prove that a live broker is currently receiving cServer ticks.
- Live broker readiness must be verified from `/ws/feed/status`, quote payload
  metadata, and relevant DB rows for ticks/candles/permissions.
- Candle repair/backfill routes in SuperAdmin depend on dedicated candle store
  configuration and should not be assumed active without runtime config checks.

## IB Workflow

Source-verified behavior:

- Broker Manager/Admin owns broker-scoped IB account lifecycle.
- IB creation requires the trading account to belong to the broker. Optional
  parent IB must be active/approved and sets the child level.
- IB statuses include pending, approved, rejected, suspended, and active-style
  operational states depending on route.
- Commission plans are broker-scoped and support enabled/disabled state,
  commission type, rate, override rate, symbol filters, group filters, and min/max
  lot constraints.
- Closed-deal IB accrual runs best-effort from gateway close paths for realized
  close deals.
- Accrual loads the active IB tree up to a bounded level count, matches enabled
  plans, supports per-lot and fixed/flat commission types, skips unsupported
  plan types, and inserts idempotent `ib_commissions` rows.
- Payout request locks approved unpaid commissions, snapshots payout items, and
  marks commissions as attached to the payout request.
- Payout approval credits the IB account through `balance_ops`, updates account
  balance, marks commissions/items paid, and updates payout status.
- Payout rejection releases commissions back to unpaid state.

Business implication:

- RTX5 owns the trading-side IB ledger and payout state. External CRM systems can
  own onboarding and dashboards, but source shows commission accrual and payout
  accounting inside RTX5 broker services.

## PAMM and MAM Workflow

Source-verified PAMM behavior:

- Broker Manager/Admin has PAMM fund list/create/update/delete/get/close routes.
- PAMM fund creation verifies that the manager/master account belongs to the
  broker.
- Funds include manager login, currency, minimum investment, performance fee,
  management fee, high-water-mark settings, lock period, risk profile, and risk
  limits such as drawdown/exposure/open positions/leverage/stop-out-equity fields.
- Investor add/deposit and remove/withdraw workflows are broker-scoped,
  idempotency-key aware, and transactional.
- Deposits mint investor shares from NAV/share and update fund totals, investor
  value, investor shares, share percentage, high-water mark, NAV snapshots,
  request rows, and investor ledger.
- Withdrawals burn shares from current NAV/share, enforce lock periods and
  available value checks, update fund totals and investor state, write snapshots,
  requests, and ledger rows.
- Gateway close paths run a best-effort PAMM PnL allocation hook for PAMM master
  account deals. It locks the fund and active investors, checks idempotency by
  deal ticket, allocates realized PnL by share ownership, writes allocation and
  ledger rows, and updates fund/investor valuation. A savepoint prevents PAMM
  allocation failure from aborting the trade close.
- Manager-side PAMM performance fee and management fee routes can calculate and
  charge fees. Charging writes fee charges, fee history, investor ledger entries,
  updates investor/fund valuation, credits manager account balance, and publishes
  events.
- PAMM reports expose fund, investor, ledger, PnL allocation, fee charge, and fee
  history details.

Source-verified MAM behavior:

- MAM allocation routes list, create, set, and delete allocation rows.
- Allocation records include master/slave login, allocation type, allocation
  value, enabled status, and timestamps.

Business implication:

- PAMM is implemented as NAV/share accounting with investor ledgers, not just a
  label on a manager account.
- MAM currently appears as allocation configuration. The source reviewed here did
  not prove a full automatic trade replication engine for MAM allocation, so
  runtime/business claims should be limited to the configured routes and tables
  unless another service is verified.

## Copy Trading, Prop, and Bonuses

### Copy Trading

Source-verified behavior:

- Manager/Admin can create, update, disable, and list copy master accounts.
- Manager/Admin can manage followers with copy ratio, max lot, reverse mode,
  symbol filter, status pause/resume/stop, and trade logs.
- Gateway exposes trader-facing copy leaderboard, master detail, follow, unfollow,
  following list, and copy stats.

Runtime assumption:

- The reviewed source verifies copy-trading configuration and user workflows.
  Full trade replication behavior should be separately verified from execution
  services/logs before claiming it is live.

### Prop

Source-verified behavior:

- Manager/Admin can manage prop challenges with fee, target profit, max daily
  loss, max total loss, minimum trading days, duration, payout split, and enabled
  state.
- Manager/Admin can enroll trading accounts into prop challenges, mark prop
  accounts failed, reset them, compute stats, request payouts, approve payouts,
  reject payouts, and list stats.
- Gateway exposes trader-facing prop challenge list and user prop accounts.

### Bonuses

Source-verified behavior:

- Manager/Admin can manage bonus plans.
- Bonus plans support deposit/deposit-bonus/referral style types, fixed or
  percentage amounts, max amount, credit-or-balance behavior, required lots,
  condition days, expiry days, enabled state, and included groups.
- Bonus awards update account credit or balance, write `balance_ops`, and create
  account bonus rows.
- Bonus cancellation and expiry deduct the amount and update bonus status.
- Bulk bonus award can target accounts by group.

Business implication:

- Copy, prop, and bonus modules are present business modules. They should still
  be evaluated per broker license module and runtime route availability before
  promising them to a tenant.

## SuperAdmin vs Broker Manager Boundaries

| Business area | SuperAdmin boundary | Broker Manager/Admin boundary |
|---|---|---|
| Broker lifecycle | Create, update, suspend, activate, purge broker; assign servers and domains. | Cannot create platform brokers; operates inside assigned broker. |
| Licensing | License plans, broker license keys, validity, caps, modules, expiry, grace period. | Consumes license state during login and operations; does not define plan catalog. |
| Manager credentials | First admin-manager credential vault, reveal, reset, async provision. | Manager login/session/permissions and broker-local manager accounts. |
| Market data | LPs, broker FIX accounts, feed assignments, symbol/category permissions, failover, candle operations. | Uses configured instruments, groups, routes, risk views, account-level visibility. |
| Trading | Does not execute trader orders directly. | Gateway executes orders; manager views/accounts/risk operate broker-side. |
| Finance | Platform may observe broker usage, but finance approval is not a SuperAdmin broker lifecycle concern. | Deposit/withdraw approvals, transfers, bulk finance, balance operations. |
| IB/PAMM/MAM/copy/prop/bonus | Platform module entitlement can control availability. | Business workflows and ledgers are broker-manager owned. |

Business implication:

- SuperAdmin is the platform control plane; Broker Manager/Admin is the broker
  operating plane; Gateway is the trader and execution plane.
- Runtime support teams should avoid using SuperAdmin source truth to answer
  broker-manager ledger or trade-execution questions without checking broker DB
  rows and service state.

## Operational Workflows

### New Broker Go-Live

Source-aligned checklist:

1. Create or confirm active license plan.
2. Create broker in SuperAdmin with broker ID, name, server IP, plan, modules,
   limits, domains, and broker API URL where available.
3. Confirm broker row, server row, first admin-manager row, and credential vault
   row exist.
4. Confirm async manager provisioning reached the broker Manager Backend or
   manually provision/reset if needed.
5. Configure broker servers and public routing/proxy.
6. Configure market-data LPs, broker FIX account, feed assignment, symbol
   registry, category/symbol permissions, and bridge connection.
7. Configure groups, group-symbol settings, account defaults, leverage/margin
   rules, routing, hidden markup, LP dispatch delay, and risk rules.
8. Verify live `/ws/feed/status`, quote payload source/authority, symbol
   streaming count, and sample quotes.
9. Verify candle storage and history for required symbols/timeframes.
10. Create/import accounts, create managers/roles, test manager login with
    server parameter, and test demo/trader login.
11. Execute controlled test order lifecycle: market open, modify SL/TP, close,
    balance update, deal rows, NATS/WebSocket events, and risk exposure update.

Runtime checks required:

- Running service version and executable/image.
- Active runtime environment variables and secrets presence, without exposing
  secret values.
- DB rows for broker/account/market data/permissions.
- Public and loopback health endpoints.
- Live feed status and actual quote/candle data.

### Daily Broker Operations

Source-aligned workflow:

- Monitor broker health, manager sessions, trader sessions, market data status,
  quote freshness, and candle storage.
- Review deposit and withdrawal requests, approve/reject as needed, and audit
  resulting `balance_ops`.
- Review risk events, exposure, margin call alerts, dealer queue entries, and
  stop-out events.
- Review IB commission accruals and payout requests.
- Review PAMM fund NAV, investor ledgers, PnL allocations, and fee charge runs.
- Monitor prop challenge status, violations, payouts, and stats.
- Process bonus awards, cancellations, expiries, and progress.
- Confirm rollover completed and inspect swap totals.

### Account Import/Migration

Source-aligned workflow:

1. Use preview to parse and validate import data without writing live accounts.
2. Review rejects and mapping.
3. Commit import to create an import job.
4. Monitor async job state and audit logs.
5. Verify account rows, credentials handling, balances, groups, and broker scope.

### Broker Suspension or License Expiry

Source-verified behavior:

- SuperAdmin can suspend/activate brokers and change license status/validity.
- Manager and trader operations check broker/license state at login and trading
  decision points.
- License agent rejects inactive/expired-past-grace entitlements for local
  checks.

Runtime checks required:

- Existing sessions may need invalidation, and SuperAdmin has source support to
  invalidate broker sessions.
- Confirm that running broker services have consumed the updated license state
  through validation, heartbeat, refresh, NATS update, or DB fallback.

### Market-Data Repair

Source-aligned workflow:

- Use SuperAdmin market-data status and feed assignment views to inspect LP/FIX
  account/feed state.
- Validate broker-level symbol permissions and category permissions.
- Use feed status to confirm active provider and streaming symbols.
- Use candle storage and candle gap routes to identify missing OHLC history.
- Trigger guarded backfill where configured and confirm generated candles.
- Recheck Gateway quote/candle APIs for broker-visible symbols.

## Source-Verified Gaps and Cautions

- This document does not prove production deployment state.
- It does not include secret values and intentionally avoids credential material.
- Some modules expose configuration and CRUD workflows where full runtime
  automation should be separately verified. Copy trading replication and MAM
  allocation execution are examples where the reviewed source verifies
  management workflows but should not be overstated as live replication without
  runtime evidence.
- SuperAdmin candle management is guarded and depends on candle-store runtime
  configuration.
- cServer-only quote enforcement is source-verified as the default guard, but
  broker-specific migration still requires live feed proof.
- Broker readiness should always be answered from source plus runtime: current
  binaries/images, environment configuration, DB rows, service health, feed
  status, and representative trading/finance tests.
