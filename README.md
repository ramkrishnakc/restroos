# RestroOS — Multi-Tenant Hospitality Operations Platform

RestroOS is a full-stack **Modular Monolith** built with **Turborepo**, **React + Vite + TypeScript**, **Redux** (store, actions, reducers, selectors), **React Router**, **Axios**, **Tailwind CSS**, **NestJS**, and **MongoDB / Mongoose**.

It is engineered for restaurants, cafes, coffee shops, bakeries, barista bars, lounges, hotels, cloud kitchens, diners, bistros, and grills.

---

## Architecture Overview

```
restroos/
├── turbo.json                  # Turborepo task pipeline (build, lint, dev)
├── server.ts                   # Unified entrypoint booting NestJS + Vite/static frontend
├── packages/
│   └── shared/                 # @restro/shared — shared enums, RBAC permissions, theme presets, DTOs
├── apps/
│   └── api/                    # NestJS Modular Monolith + Mongoose ORM
│       └── src/
│           ├── common/         # AuthGuard, PermissionsGuard, scrypt, HMAC tokens, NoSQL-safe query helpers
│           ├── database/       # Mongoose schemas, embedded/external MongoDB connection, SeedService
│           └── modules/
│               ├── auth/       # Owner bootstrap, login, profile & password management
│               ├── platform/   # Tenants, Branches, Subscriptions, Themes, Integrations, App Health
│               ├── organization/# Departments, Designations, Roles (RBAC), Users, Employees, Payroll, Leave
│               ├── operations/ # POS Orders, Menu/Retail, KDS, Tables, Reservations, Catering, Production, Delivery
│               ├── supply/     # Inventory, Suppliers, Purchase Orders, Multer File Upload/Storage
│               ├── finance/    # Payments, Chart of Accounts, Reconciliation, Customers, Marketing, Role Dashboards
│               └── governance/ # Notifications, Audit Trail, System Logs, CSV Reports, Offline Sync Batch Processor
└── src/                        # React Vite Frontend
    ├── services/api.ts         # Axios client with Redux Bearer token & active x-tenant-id interceptors
    ├── store/                  # Redux store, actions & thunks, reducers, and selectors
    ├── components/             # AppShell, DataTable (pagination/search/sort), Modal, ThemeApplicator
    └── pages/                  # Domain workspaces for all 38 RestroOS capabilities
```

---

## Implemented Core Modules (38 Features)

1. **Multi-Tenant System**: Isolated tenant records (`tenantId` scoped) with Super Admin cross-tenant switching and provisioning.
2. **Multi-Branch Operations**: Branch directory, flagship flags, seating capacities, and header branch filter scoping.
3. **Departments & 4. Designations**: Organizational structure with cost centers and grade levels.
5. **User Management & 6. Role-Based Access (RBAC)**: `scrypt` password hashing, HMAC-SHA256 Bearer tokens, and interactive permission matrix enforced by NestJS `AuthGuard`.
7. **Inventory Management**: Ingredient SKU ledger, par thresholds, low-stock notifications, and offline-capable adjustments.
8. **Kitchen Management (KDS)**: Station-filtered live ticket board (`Grill`, `Hot Line`, `Barista`, `Bakery`, `Bar`) with rush indicators.
9. **Point of Sale (POS)**: Split catalog/cart terminal with dine-in tables, promo codes, tax/tips, printable receipts, and offline queue fallback.
10. **Retail Items Management**: Packaged coffee beans, bakery loaves, and bar mixers with margin tracking and direct POS checkout.
11. **Catering Management**: Banquet and event contracts, guest counts, and deposit balance tracking.
12. **Table / Floor Management**: Zone-based floor plan with live occupancy and status cycling.
13. **Reservation Management**: Guest bookings, party sizes, dietary notes, and table seating sync.
14. **Procurement Management**: Vendor directory and Purchase Orders that auto-increment inventory and post COGS on receipt.
15. **Employee Management**: Staff roster across branches, departments, shifts, and compensation.
16. **Payroll Management**: Bi-weekly payroll cycle generation and settlement ledger posting.
17. **Leave Management**: Staff leave submission and manager approval/rejection workflow.
18. **Subscription Management**: Tier plans, branch/user quotas, and plan upgrades.
19. **Production Management**: Bakery and prep kitchen batch tracking with planned/produced/waste yields.
20. **Online Ordering Management**: Direct web, Table QR, UberEats, and DoorDash order feed.
21. **Delivery Management**: Courier assignment, ETA tracking, and delivery status updates.
22. **Notifications Management**: Real-time unread alerts inbox for stock, leave, and catering events.
23. **Reconciliation Management**: Shift cash/card closeout verification with automatic variance calculation.
24. **Platform Management**: Cross-tenant orchestration and provisioning.
25. **Customer Management (CRM)**: Guest profiles, loyalty tiers/points, and dietary preferences.
26. **Marketing Management**: Promo code campaigns integrated directly into POS checkout calculations.
27. **Files Upload / Management**: Multipart upload (`multer`) to `/uploads` local filesystem or cloud adapter metadata with path-traversal protection.
28. **Third-Party Integrations**: Stripe, UberEats, DoorDash, QuickBooks, and Twilio connector management.
29. **Payment Management**: Captured transactions ledger and one-click refund reversal.
30. **Theme Management (Tenant-wise)**: Per-tenant color palettes, Light/Dark mode, and table density persisted in MongoDB.
31. **Profile Management**: User contact details and verified password updates.
32. **Application Health Management**: Live MongoDB connection state, heap/RSS memory, uptime, and collection counts.
33. **Logs Management**: Searchable application diagnostic logs (`INFO`, `WARN`, `ERROR`).
34. **Account Management**: Chart of Accounts (`Asset`, `Liability`, `Revenue`, `Expense`, `Equity`) updated by POS, POs, and Payroll.
35. **Audit Management**: Immutable audit trail recording actor, role, action, and resource summary.
36. **Reports Generation**: MongoDB aggregations for Sales Summary, Inventory Valuation, and Payments Settlement with CSV download.
37. **Role-Specific Dashboards**: Tailored views for Executive/Owner, Cashier/POS, Chef/Kitchen, HR/Payroll, and Delivery Ops.
38. **Offline & Sync Management**: Local outbox queue for POS orders, table updates, and stock adjustments with idempotent `/api/governance/sync` replay.

---

## Local Setup & Commands

1. **Configure Environment Variables** (optional — embedded MongoDB & ephemeral session key work automatically in development):
   ```bash
   cp .env.example .env
   ```
   Set `MONGODB_URI`, `SESSION_SECRET`, and `STORAGE_PROVIDER` (`local` or `cloud`) for production deployments.

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Run Development Server** (NestJS API + Vite SPA on port `3000`):
   ```bash
   npm run dev
   ```

4. **Type-Check & Build for Production**:
   ```bash
   npm run lint
   npm run build
   npm start
   ```
