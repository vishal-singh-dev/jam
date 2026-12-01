# System Architecture Baseline

This document summarizes the system architecture and component boundaries established across Phase 0 and Phase 1.

---

## High-Level Topology

```
                       +-----------------------------+
                       |       Client Browser        |
                       |  React + React-Konva + Yjs  |
                       +--------------+--------------+
                                      |
                      HTTP / REST     |      WSS / WebSocket
                      (FastAPI)       |      (Hocuspocus)
                                      |
               +----------------------+----------------------+
               |                                             |
               v                                             v
+-------------------------------+             +-------------------------------+
|       apps/api (FastAPI)      |             |  apps/collaboration (Node.js) |
| - Health/Readiness            |             | - Hocuspocus Server           |
| - Authentication & Sessions   |             | - Yjs Document Sync           |
| - Board CRUD & Permissions    |             | - Awareness / Cursors         |
| - R2 Asset Authorization      |             | - Persistence Provider        |
+---------------+---------------+             +---------------+---------------+
                |                                             |
                +----------------------+----------------------+
                                       |
                                       v
                        +------------------------------+
                        |     PostgreSQL (Database)    |
                        | - Users & Auth Identities    |
                        | - Boards & Memberships       |
                        | - Asset Metadata             |
                        | - Yjs Snapshots & Updates    |
                        +------------------------------+
```

---

## Phase 0 & Phase 1 Responsibilities

1. **Phase 0 (Repository & Environment)**
   - Pinned Python 3.13 and Node.js 22 runtimes.
   - Centralized `.env.example` with placeholders for all services.
   - Docker Compose baseline with healthchecked PostgreSQL 16 and Mailpit containers.
   - Monorepo folder layout separating presentation (`apps/web`), backend (`apps/api`), and real-time synchronization (`apps/collaboration`).

2. **Phase 1 (FastAPI API Foundation & HTTP Contracts)**
   - Pydantic Settings configuration with environment variable loading.
   - System probe endpoints (`/health`, `/ready`, `/api/version`).
   - Request ID tracing middleware (`X-Request-ID`).
   - Structured JSON request logging.
   - Uniform error envelope (`{"error": {"code": ..., "message": ..., "request_id": ...}}`).
   - Explicit CORS allowlist with credential support.
   - Modular API router skeleton with OpenAPI documentation.

3. **Phase 2 (PostgreSQL Models, Migrations, Referential Integrity & Decoupled Authorization)**
   - **Dedicated Authorization Module (`src/authorization`)**: Decoupled from application routers and generic models. Defines `BoardRole`, `BoardPermission`, `ROLE_PERMISSIONS` matrix, policy evaluation (`has_board_permission`, `can_mutate_canvas_content`), and invariant enforcement (`validate_owner_count_invariant`, `LastOwnerProtectionError`).
   - **SQLAlchemy 2.0 Async Base & Models (`src/models`)**:
     - `users`: Core relational user identity with unique `normalized_email`.
     - `auth_identities`: Local and Google identities with check constraints and partial unique indexes (one local identity per user).
     - `user_sessions`: Rotating refresh token storage with expiration and revocation indexes.
     - `email_verification_tokens` & `password_reset_tokens`: Single-use expiring token hashes.
     - `boards`: Board entity with soft delete support and owner reference (`ON DELETE RESTRICT`).
     - `board_members`: Board membership and role assignments (`owner`, `editor`, `viewer`) with `(board_id, user_id)` uniqueness.
     - `board_documents` & `board_updates`: Durable binary Yjs snapshots and sequence-ordered append updates.
     - `assets` & `board_assets`: Cloudflare R2 metadata and explicit board-asset associations with delete restrictions.
     - `board_invitations`: Role-scoped pending invitations with expiration.
   - **Transactional Invariants (`src/db/invariants.py`)**: Atomic creation of board + owner membership, transactional ownership transfer, and last-owner protection.
   - **Alembic Async Migrations (`alembic/`)**: Initial migration `36f5337861bd` managing full relational schema, indexes, and constraints with asyncpg.

4. **Phase 3 (Authentication and Session Lifecycle)**
   - **Cryptographic Services (`src/auth/crypto.py`)**:
     - Password hashing via Argon2id with memory/time cost parameters.
     - Persistent token hashing via SHA-256 (only token hashes stored in database).
     - Short-lived JWT access tokens (15-minute expiration, HS256, strictly validated claims).
     - Case-insensitive, stripped email normalization (`normalized_email`).
   - **Google OIDC Flow (`src/auth/oidc.py`)**:
     - Authorization code flow with PKCE (`S256`), secure random `state` and `nonce`.
     - ID token verification (issuer, audience, expiry, nonce, verified email).
     - Strict no-auto-linking policy: Google identities link to accounts by `sub`; attempting to sign in with an email that already exists as a local password account is rejected.
   - **Mailpit SMTP Delivery (`src/auth/email.py`)**:
     - Transactional verification and password reset emails sent via Mailpit SMTP (`localhost:1025`).
   - **Session & Token Management (`src/auth/service.py`)**:
     - Rotating refresh token sessions (`user_sessions`) with lineage tracking.
     - Automatic token reuse detection (revoking downstream sessions if a revoked token is re-submitted).
     - Single-use, expiring email verification and password reset tokens.
     - Comprehensive session revocation upon password reset.
     - Anti-enumeration behavior on login, resend verification, and forgot password endpoints.
   - **Authentication Dependencies (`src/auth/dependencies.py`)**:
     - `get_current_user`: Validates JWT bearer token and active user status.
     - `get_current_verified_user`: Enforces `email_verified=True`.
     - `get_optional_current_user`: Permissive authentication for optional context.
   - **API Endpoints (`src/routers/auth.py`)**:
     - `/api/auth/signup`, `/api/auth/login`, `/api/auth/google/login`, `/api/auth/google/callback`, `/api/auth/verify-email`, `/api/auth/resend-verification`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/me`.
     - Secure, HTTP-only, SameSite session cookies (`whiteboard_refresh`, `whiteboard_csrf`).

5. **Phase 4 (Board CRUD, Membership, and Permissions)**
   - **Decoupled Authorization Dependencies (`src/authorization/dependencies.py`)**:
     - `get_board_membership`: Resolves and validates board existence, soft-delete state (`deleted_at is None`), and active membership for the authenticated user.
     - `require_board_permission_dep(permission)`: Enforces server-side permissions (`READ_BOARD`, `UPDATE_METADATA`, `DELETE_BOARD`, `MANAGE_MEMBERS`, `TRANSFER_OWNERSHIP`) based on the caller's board role.
   - **Domain Invariants & Protections**:
     - Atomic board creation with initial owner membership (`create_board_with_owner_tx`).
     - Atomic board ownership transfer (`transfer_board_ownership_tx`), promoting the new owner and demoting the previous owner to editor.
     - Last-owner protection (`validate_owner_count_invariant` / `LastOwnerProtectionError` -> 409 Conflict): Prevents demoting or removing the sole owner of a board.
     - Member self-removal (leaving the board) without requiring owner permission.
     - Soft deletion: Boards are marked with `deleted_at = UTC` and automatically filtered out from user listings and detail views.
   - **API Endpoints**:
     - `POST /api/boards`: Create whiteboard canvas with atomic owner membership.
     - `GET /api/boards`: Paginated listing of boards for the current user, returning total count and user role.
     - `GET /api/boards/{board_id}`: Fetch board metadata (owner, editor, viewer).
     - `PATCH /api/boards/{board_id}`: Update title (owner only).
     - `DELETE /api/boards/{board_id}`: Soft-delete board (owner only).
     - `POST /api/boards/{board_id}/transfer-ownership`: Transfer ownership atomically (owner only).
     - `GET /api/boards/{board_id}/members`: List all board members with roles and user details.
     - `POST /api/boards/{board_id}/members`: Add new editor/viewer by user ID or email (owner only; rejects duplicate memberships).
     - `PATCH /api/boards/{board_id}/members/{user_id}`: Update member role (owner only).
     - `DELETE /api/boards/{board_id}/members/{user_id}`: Remove member (owner or member self-removal).

6. **Phase 5 (Cloudflare R2 Asset APIs & Media Lifecycle)**
   - **Storage Abstraction Layer (`src/storage`)**:
     - `StorageProvider`: Pluggable abstract interface with operations: `generate_presigned_put_url`, `generate_presigned_get_url`, `verify_object_exists`, `delete_object`.
     - `CloudflareR2Storage`: Production AWS S3 / Cloudflare R2 client using `boto3` with SigV4 presigned URL generation and endpoint routing.
     - `MockStorageProvider`: Deterministic in-memory storage provider used for offline testing and local development without cloud credentials.
     - `get_storage`: Dependency factory providing either live R2 storage or mock storage based on runtime configuration.
   - **Content Policy & Upload Security**:
     - Supported media types: JPEG, PNG, WebP, animated GIF.
     - SVG upload is strictly rejected (422) pending dedicated SVG sanitization.
     - Size limits: 10 MiB for standard images, 15 MiB for animated GIFs.
     - Server-controlled object keys: `assets/{owner_id}/{asset_id}/{safe_filename}` preventing client path traversal and naming collisions.
   - **Two-Step Upload & Verification Lifecycle**:
     - Step 1: `POST /api/assets/upload-url` validates file policy, registers an asset in `pending` state, and returns a time-limited presigned PUT URL for direct browser-to-R2 upload.
     - Step 2: `POST /api/assets/{asset_id}/complete` queries storage provider to verify presence and byte size, captures optional dimensions / SHA-256 checksum, and transitions asset status to `ready`.
   - **Access Control & Board Associations (`src/assets/service.py`)**:
     - Owner isolation: Users can only list and delete their own assets.
     - Safe deletion with referential protection: Deleting an asset verifies `ref_count == 0`; returns 409 Conflict if attached to any board.
     - Board attachment: Attaching an asset (`POST /api/boards/{board_id}/assets`) enforces `ATTACH_ASSETS` board permission.
     - Inherited access: Active board members (owners, editors, viewers) inherit read access to all assets attached to their boards.
   - **API Endpoints**:
     - `POST /api/assets/upload-url`: Request presigned PUT URL and server-controlled key.
     - `POST /api/assets/{asset_id}/complete`: Verify upload against storage and mark ready.
     - `GET /api/assets`: Paginated listing of caller's assets with optional `media_type` filter.
     - `GET /api/assets/{asset_id}`: Retrieve asset metadata and fresh presigned/public download URL.
     - `DELETE /api/assets/{asset_id}`: Safely delete asset from storage and database.
     - `POST /api/boards/{board_id}/assets`: Associate asset with a board (requires `ATTACH_ASSETS` permission).
     - `GET /api/boards/{board_id}/assets`: List all assets attached to a board.

7. **Phase 6 (Hocuspocus Service Foundation)**
   - **Service Architecture (`apps/collaboration`)**:
     - Dedicated, standalone Node.js and TypeScript microservice using `@hocuspocus/server` and `yjs`.
     - Environment configuration via [apps/collaboration/src/config.ts](file:///C:/Users/Vishal/JAM/apps/collaboration/src/config.ts) (`COLLABORATION_HOST`, `COLLABORATION_PORT`, `COLLABORATION_SECRET`, `LOG_LEVEL`).
     - Structured JSON logging via [apps/collaboration/src/logger.ts](file:///C:/Users/Vishal/JAM/apps/collaboration/src/logger.ts) for connection lifecycles, document access, and error diagnostics.
   - **Document Namespace & Invariant Enforcement**:
     - Strict server-controlled document naming pattern: `board:{boardId}` (`^board:[a-zA-Z0-9_-]+$`).
     - Malformed or path-traversing document names are rejected at both connection and authentication hooks.
   - **Service Probes & Lifecycle**:
     - Native HTTP endpoints `/health` and `/ready` handled via `onRequest` hook returning server status, uptime, and active document/connection counts.
     - Graceful termination on `SIGINT` and `SIGTERM` signals via `CollaborationServer.stop()`.
   - **Real-Time Synchronization & Awareness Relay**:
     - CRDT document synchronization with Yjs document multiplexing.
     - State-based Awareness protocol relaying collaborator presence, user identities, and live cursor coordinates across connected peers.
     - Strict room boundary isolation ensuring mutations in one board never leak to another.
   - **Authentication Boundary**:
     - Initial test-only authentication hook with token rejection for testing boundaries, preparing for Phase 7 production JWT collaboration token verification.

8. **Phase 7 (Collaboration Token and WebSocket Authorization)**
   - **FastAPI Token Issuance Endpoint**:
     - `POST /api/boards/{board_id}/collaboration-token`: Checks caller authentication and active board membership via `get_board_membership`.
     - Issues short-lived board-scoped JWT credentials signed with `COLLABORATION_SECRET` (`HS256`).
     - Required claims: `sub` (user UUID), `board_id` (board UUID), `role` (`owner`, `editor`, or `viewer`), `iss` (`whiteboard-api`), `aud` (`whiteboard-collaboration`), `iat`, `exp`.
     - Non-members, removed members, unauthenticated callers, and soft-deleted boards are strictly rejected (401/403/404).
   - **WebSocket Origin Validation (`onUpgrade` & `onConnect`)**:
     - Enforces allowed origins (`allowedOrigins` / `CORS_ORIGINS`) during the HTTP Upgrade handshake before the WebSocket connection is established.
     - Rejecting unauthorized browser origins protects against Cross-Site WebSocket Hijacking (CSWSH).
   - **Hocuspocus Production Authentication Boundary (`onAuthenticate`)**:
     - Cryptographic signature, issuer, audience, and expiration verification via `jsonwebtoken`.
     - Strict document scope matching: verifies `token.board_id` matches document room `board:{boardId}`. Tokens issued for one board cannot open another.
     - Never trusts roles from query parameters or client payloads—strictly bound to verified JWT claims.
   - **Server-Side Viewer Read-Only Access Enforcement**:
     - When `token.role === 'viewer'`, sets `data.connection.readOnly = true`.
     - Hocuspocus automatically allows viewer connection, synchronization of canvas state, and Awareness presence (cursors/avatars), while server-side rejecting any CRDT document mutations attempted by the viewer.

9. **Phase 8 (Yjs Schema and Durable Postgres Persistence)**
   - **Canonical Whiteboard Schema (`apps/collaboration/src/schema.ts`)**:
     - Shared CRDT collections: `objects` (Y.Map keyed by stable ID), `settings` (Y.Map for canvas settings), `layers` (Y.Array for z-order rendering), `meta` (Y.Map for schema version).
     - Discriminated union canvas models: `TextCanvasObject`, `ShapeCanvasObject`, `StickerCanvasObject`, `ImageCanvasObject`.
     - Granular mutation helpers (`addCanvasObject`, `updateCanvasObject`, `removeCanvasObject`, `reorderLayers`) enabling property-level conflict-free merging.
   - **Durable PostgreSQL Persistence Engine (`apps/collaboration/src/persistence.ts`)**:
     - `board_documents`: Stores compressed binary document snapshots, state vectors, and coverage versions (`snapshot_version`).
     - `board_updates`: Append-only incremental update log with strict monotonic sequence numbering (`UNIQUE(board_id, sequence)`).
     - Load strategy: Reconstructs state by replaying snapshot, then ordered updates with `sequence > snapshot_version`.
     - Atomic compaction: Merges updates into a new snapshot and prunes covered update rows in a single ACID transaction (`BEGIN` ... `COMMIT`).
     - Per-board promise serialization queue preventing write-compaction race conditions.

10. **Phase 9 (Frontend Foundation and Auth UX)**
   - **Application Shell & Monorepo Presentation Layer (`apps/web`)**:
     - Built with React 18, TypeScript, Vite, and Tailwind CSS.
     - Custom history-based router supporting parameterized routes (`/boards/:boardId`), search params, and programmatic navigation without external routing bloat.
   - **Authentication State & Secure Session Management (`src/context/AuthContext.tsx`)**:
     - Keeps short-lived access token strictly in memory; never exposes tokens to `localStorage`.
     - Automatically bootstraps user session on page load using HTTP-only rotating refresh cookie via `POST /api/auth/refresh`.
     - Automatic 401 silent token refresh interceptor in `apiClient`.
   - **Auth Pages & User Flows (`src/pages`)**:
     - `LoginPage`: Email/password authentication, Google OIDC redirect button, links to registration and password recovery.
     - `SignupPage`: Form validation (display name, email, 8+ character password, confirmation).
     - `GoogleCallbackPage`: Extracts `code` and `state` parameters from OAuth redirect and completes backend exchange.
     - `VerifyEmailPage`: Token submission and verification feedback.
     - `ForgotPasswordPage` & `ResetPasswordPage`: Password recovery workflow.
   - **Protected Board Dashboard (`src/pages/DashboardPage.tsx`)**:
     - Searchable grid of user whiteboards with real-time create and delete operations.
     - Protected routes redirecting unauthenticated visitors to `/login`.
     - `BoardViewPlaceholderPage`: Verifies board access, lists active members, and obtains short-lived collaboration tokens from FastAPI before Phase 10 canvas rendering.

11. **Phase 10 (Frontend Canvas Foundation)**
   - **Canvas Coordinate Space & Transformations (`apps/web/src/canvas/coordinates.ts`)**:
     - `screenToCanvas` and `canvasToScreen` world coordinate conversions.
     - Viewport pan offset (`x, y`) and zoom scale (`scale` clamped between 0.1x and 5.0x).
     - Focal-point cursor zoom (`calculateZoomAtPoint`) keeping the canvas point directly under the pointer stable during zoom.
     - Marquee drag normalization and axis-aligned bounding box intersection testing (`rectsIntersect`).
   - **Discriminated Union Models & State Management (`apps/web/src/canvas/useCanvasState.ts`)**:
     - Strongly typed canvas models (`TextCanvasObject`, `ShapeCanvasObject`, `StickerCanvasObject`, `ImageCanvasObject`).
     - Mirror canonical Yjs document schema (Phase 8) so local in-memory adapter is 1:1 replaceable by Yjs synchronization in Phase 12.
     - Pure state operations for create, update, batch update, remove, duplicate, and z-index reordering (`bringToFront`, `sendToBack`, `bringForward`, `sendBackward`).
   - **React-Konva Stage & Node Rendering (`apps/web/src/canvas/components/`)**:
     - `CanvasRenderer`: Konva `Stage` and `Layer` handling viewport pan/zoom, infinite grid rendering, and background color.
     - `Transformer`: Multi-node selection transformer enabling drag, resize, and rotation handles.
     - `Marquee Selection`: Dragging across empty canvas selects all intersecting objects.
     - Node primitives: `TextNode` (text with inline editing), `ShapeNode` (rectangles, circles, stars, lines, arrows), and `MediaNode` (stickers, images).
     - `CanvasToolbar`: Tool switcher (Select, Pan, Shapes, Text, Media), color/stroke/font controls, layer ordering, and zoom reset.

12. **Phase 11 (Frontend R2 Upload and GIF/Sticker Rendering)**
   - **Client-Side File Validation & Direct Upload Pipeline (`apps/web/src/api/assets.ts`)**:
     - Validates client-side MIME types (JPEG, PNG, WebP, GIF) and payload size limits (10MB for standard images, 15MB for GIFs). Rejects SVG files client-side for security while backend remains authoritative.
     - Direct presigned PUT upload to Cloudflare R2 / S3 storage (`uploadFileToPresignedUrl`).
     - Complete upload verification (`POST /api/assets/{id}/complete`) recording dimensions and transitioning status to ready.
     - Board asset association (`POST /api/boards/{id}/assets`) enforcing permissions.
     - High-level `uploadAndAttachAsset` pipeline orchestrating validation, dimensions measurement, intent, storage PUT, completion, and board association.
   - **Asset URL Resolution & In-Memory Cache (`apps/web/src/canvas/assetResolver.ts`)**:
     - Decouples transient signed download URLs from persistent document state (canvas objects store only stable asset UUIDs).
     - Resolves download URLs via `resolveAssetUrl`, caching results with a 10-minute TTL to minimize API overhead and deduping in-flight fetches.
     - Resolves synthetic placeholder IDs (`sticker-placeholder`, `image-placeholder`) with inline vector data URIs.
   - **Animated GIF Frame Decoding & Playback Engine (`apps/web/src/canvas/gifDecoder.ts`)**:
     - Supports WebCodecs `ImageDecoder` for hardware-accelerated frame decoding in modern browsers.
     - Fallback binary parser decoding GIF87a/GIF89a logical screen descriptors, graphic control extensions (frame delays in centiseconds converted to ms), and frame bitmaps.
     - `GifPlayer` playback controller driving frame transition timers according to native frame delays, looping seamlessly, and notifying frame listeners.
   - **Konva Media Node Rendering & Drag-and-Drop UX (`apps/web/src/canvas/components/`)**:
     - `MediaNode`: Displays loaded static images, stickers, and animated GIFs (updating Konva image on frame change). Renders loading skeletons and error placeholders with retry indicators.
     - `CanvasRenderer`: Custom background image rendering via `settings.backgroundImageAssetId`. Drag & drop event handling with coordinate conversion from viewport screen space to world canvas space (`onDropFiles`), including visual drop target overlay.
     - `CanvasToolbar`: File upload pickers for images, stickers, and custom background images with upload progress spinners.
     - Non-destructive failure guarantee: If an asset upload fails at any stage, no broken object is added to the canvas document state.

13. **Phase 12 (Frontend Yjs Document Adapter)**
   - **Canonical Yjs Document Contract (`apps/web/src/canvas/yjsDoc.ts`)**:
     - Mirrors `apps/collaboration/src/schema.ts` with `meta` (`Y.Map`), `objects` (`Y.Map<string, Y.Map>` for property-level CRDT merging), `settings` (`Y.Map`), and `layers` (`Y.Array<string>`).
     - Canvas-to-Yjs commands (`addCanvasObject`, `updateCanvasObject`, `updateCanvasObjects`, `removeCanvasObjects`, `reorderLayerInDoc`, `setBoardSettings`, `resetBoardDoc`) execute inside `doc.transact(..., LOCAL_ORIGIN)`.
     - Snapshot selectors (`extractObjectsSnapshot`, `extractSettingsSnapshot`, `extractLayersSnapshot`, `getBoardSnapshot`) project Y.Doc state to plain React objects.
   - **Reactive Yjs Hook & Transient UI Separation (`apps/web/src/canvas/useCanvasState.ts`)**:
     - Replaces the Phase 10 in-memory store with `Y.Doc` observers (`observeDeep` on `objects`, `observe` on `layers` and `settings`).
     - Accepts an optional external `Y.Doc` so Phase 13 can bind a live Hocuspocus provider directly.
     - Keeps `selectedIds`, `activeTool`, and `viewport` strictly in local React state outside `Y.Doc` while automatically pruning deleted object IDs from selection.
   - **Local-Origin Undo/Redo (`Y.UndoManager`)**:
     - Scoped strictly to `LOCAL_ORIGIN` (`createBoardUndoManager`), ensuring `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` and toolbar undo/redo buttons only undo/redo local edits and never revert remote collaborator transactions.

14. **Phase 13 (Frontend Hocuspocus Connection and Live Sync)**
   - **Authenticated WebSocket Collaboration Provider (`apps/web/src/canvas/collaborationProvider.ts`)**:
     - Binds each board's `Y.Doc` to Hocuspocus room `board:{boardId}` (`getBoardDocumentName`) over `ws://` / `wss://` (`VITE_COLLABORATION_WS_URL` or host port `1234`).
     - Manages short-lived JWT collaboration tokens issued by FastAPI `POST /api/boards/{boardId}/collaboration-token` with automatic caching, 60-second pre-expiry renewal buffer, and token invalidation on auth failures.
     - Exposes clean `reconnect()` recovery that invalidates stale tokens and re-establishes the Hocuspocus WebSocket session to catch up on missed CRDT updates.
   - **React Lifecycle & Canvas Integration (`apps/web/src/canvas/useCollaboration.ts`, `WhiteboardCanvas.tsx`)**:
     - Tracks connection lifecycle (`connecting`, `connected`, `synced`, `disconnected`, `error`), `isSynced`, `role`, and `isReadOnly` (`role === 'viewer'`).
     - Renders live sync status badges, a `View Only` indicator for viewers, and `Reconnect` / `Retry Connection` controls in the board header.

