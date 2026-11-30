# Real-Time Collaborative Whiteboard

A production-grade, browser-based real-time collaborative whiteboard built with FastAPI, React (React-Konva), Yjs CRDT, Hocuspocus WebSocket collaboration service, Neon PostgreSQL, and Neon Object Storage (S3-compatible).

---

## Monorepo Structure

```
.
├── apps/
│   ├── api/             # FastAPI backend (REST API, auth, business logic, storage)
│   ├── web/             # React + Vite + TypeScript frontend canvas application
│   └── collaboration/   # Node.js + TypeScript Hocuspocus / Yjs collaboration service
├── scripts/             # End-to-end verification and testing scripts
├── infra/               # Docker Compose and deployment infrastructure
├── docs/                # Architecture, API conventions, and design specifications
└── tests/               # Monorepo and end-to-end integration test suites
```

---

## Prerequisites

- **Python**: 3.13 (`.python-version`)
- **Node.js**: LTS 20+ or 22+ (`.node-version`)
- **Neon Account**:
  - Remote **Neon PostgreSQL** database
  - Remote **Neon Object Storage** (S3-compatible bucket `jam-objects`)
- **Docker & Docker Compose** (Optional): For running Mailpit (SMTP server for transactional emails)

---

## Configuration (`.env`)

Ensure the root `.env` file is populated with your service credentials:

```dotenv
# Deployment & Core Settings
ENVIRONMENT=development
DEBUG=True
LOG_LEVEL=INFO
SECRET_KEY=dev-secret-key-must-be-replaced-in-production-min-32-chars!
CORS_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173","http://localhost:3000"]

# Remote Neon PostgreSQL Database
DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<database>?sslmode=require&channel_binding=require

# Remote Neon Object Storage (S3-Compatible)
AWS_ENDPOINT_URL_S3="https://<storage-id>.storage.<region>.aws.neon.tech"
AWS_ACCESS_KEY_ID="nak_live_..."
AWS_SECRET_ACCESS_KEY="nsk_live_..."
AWS_REGION="us-east-1"
AWS_BUCKET_NAME="jam-objects"

# Collaboration Server
COLLABORATION_HOST=0.0.0.0
COLLABORATION_PORT=1234
COLLABORATION_SECRET=dev-collaboration-jwt-secret-min-32-chars-length!

# Mailpit SMTP (Transactional Mail Testing)
MAILPIT_SMTP_HOST=localhost
MAILPIT_SMTP_PORT=1025
MAILPIT_WEB_PORT=8025
```

---

## Database Migrations (Neon PostgreSQL)

All database schema definitions are version-controlled with Alembic.

### Apply Migrations to Neon

Run from the monorepo root:

```bash
# Using Python Alembic CLI directly
apps/api/.venv/Scripts/alembic.exe -c apps/api/alembic.ini upgrade head

# Or on Linux / macOS:
alembic -c apps/api/alembic.ini upgrade head

# Or using the npm shorthand:
npm run migrate
```

### Check Current Migration Status

```bash
apps/api/.venv/Scripts/alembic.exe -c apps/api/alembic.ini current
# Or:
npm run migrate:status
```

---

## Running the Application

### 1. (Optional) Start Mailpit for Email Delivery

If you want to inspect signup verification emails:

```bash
docker compose up -d
```
- Mailpit Web UI: [http://localhost:8025](http://localhost:8025)
- SMTP Port: `1025`

### 2. Start the FastAPI Backend

From the repository root:

```bash
# Using npm
npm run dev:api

# Or directly with uvicorn:
uvicorn src.main:app --app-dir apps/api --reload --host 0.0.0.0 --port 8000
```

The API will be available at:
- **Root redirect / Swagger UI**: [http://localhost:8000](http://localhost:8000) &rarr; redirects to `/docs`
- **Interactive Swagger Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **ReDoc Documentation**: [http://localhost:8000/redoc](http://localhost:8000/redoc)
- **Health Check**: [http://localhost:8000/health](http://localhost:8000/health)
- **Version Endpoint**: [http://localhost:8000/api/version](http://localhost:8000/api/version)

### 3. Start the Collaboration WebSocket Service

From the repository root:

```bash
# Using npm
npm run dev:collab

# Or inside apps/collaboration:
cd apps/collaboration
npm run dev
```

The collaboration server will listen at:
- **WebSocket URL**: `ws://localhost:1234/board:{boardId}`
- **Health check**: [http://localhost:1234/health](http://localhost:1234/health)

### 4. Start the Frontend Web Application

From the repository root:

```bash
# Using npm
npm run dev:web

# Or inside apps/web:
cd apps/web
npm run dev
```

The React + Vite application will be available at:
- **Web App URL**: [http://localhost:5173](http://localhost:5173)
- **Features**: User registration, login, Google OIDC authentication, password reset, session refresh, and the protected whiteboard dashboard.

---

## Interactive Swagger UI (`/docs`)

FastAPI includes built-in Swagger UI with **Bearer Token Authorization**.

1. Navigate to [http://localhost:8000/docs](http://localhost:8000/docs) in your browser.
2. **Create a user**:
   - Expand `POST /api/auth/signup`.
   - Click **Try it out** and execute with:
     ```json
     {
       "display_name": "Demo User",
       "email": "demo@example.com",
       "password": "StrongPassword123!"
     }
     ```
3. **Log in & Get Token**:
   - Expand `POST /api/auth/login`.
   - Click **Try it out** and execute with:
     ```json
     {
       "email": "demo@example.com",
       "password": "StrongPassword123!"
     }
     ```
   - Copy the `access_token` string from the JSON response.
4. **Authorize in Swagger**:
   - Click the green **Authorize** button (lock icon at the top right of the page).
   - Paste the token into the **Value** field and click **Authorize**.
5. **Make Authenticated POST Requests**:
   - Expand `POST /api/boards`.
   - Click **Try it out** and execute with:
     ```json
     {
       "title": "Interactive Whiteboard Demo"
     }
     ```
   - You will receive a `201 Created` response containing the new board's `id`.

---

## Testing User Creation, POST Requests, & WebSocket Connection

You can verify all 3 flows (User Creation &rarr; Authenticated POST &rarr; WebSocket Connection) using either the automated test scripts or manual cURL commands.

### Option A: All-in-One Automated Python Test

The script [scripts/test_flow.py](file:///C:/Users/Vishal/JAM/scripts/test_flow.py) runs an end-to-end verification against Neon DB and the collaboration WebSocket:

```bash
# Run against the backend and Neon DB (auto-detects/spawns WebSocket service)
apps/api/.venv/Scripts/python.exe scripts/test_flow.py

# Or on Linux / macOS:
python scripts/test_flow.py

# Or targeting live running servers:
python scripts/test_flow.py http://localhost:8000 ws://localhost:1234
```

### Option B: All-in-One Node.js Test (Against Live Servers)

With `npm run dev:api` and `npm run dev:collab` running:

```bash
npm run test:flow
```

### Option C: Manual cURL Walkthrough

#### 1. Create a User (POST Request)

```bash
curl -X POST http://localhost:8000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{
    "display_name": "Alice Developer",
    "email": "alice@example.com",
    "password": "Password123!"
  }'
```

#### 2. Log In to Obtain JWT Access Token

```bash
curl -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "alice@example.com",
    "password": "Password123!"
  }'
```
*Save the `access_token` returned in the response.*

#### 3. Make Authenticated POST Request (Create a Board)

```bash
curl -X POST http://localhost:8000/api/boards \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>" \
  -d '{
    "title": "Architecture Sprint Whiteboard"
  }'
```
*Note the returned `"id"` (e.g. `25f2095c-3d5f-441b-8ff9-4acd11f7673c`).*

#### 4. Obtain Board-Scoped WebSocket Collaboration Token (Phase 7)

```bash
curl -X POST http://localhost:8000/api/boards/<BOARD_ID>/collaboration-token \
  -H "Authorization: Bearer <YOUR_ACCESS_TOKEN>"
```
*Save the returned `"token"` (short-lived JWT scoped to user identity, board, and role).*

#### 5. Open an Authenticated WebSocket Connection to the Collaboration Server

Using any WebSocket CLI (such as `wscat`):

```bash
# Connect passing the collaboration token
wscat -c "ws://localhost:1234/board:<BOARD_ID>?token=<COLLABORATION_TOKEN>"
```

Or connect via Hocuspocus client / Node.js passing the token in authentication handshake.

---

## Running Test Suites

### API Test Suite (FastAPI + Neon PostgreSQL)

```bash
# Run all API unit and integration tests
npm run test:api

# Or directly with pytest (disabling cache for Windows sandbox compatibility):
pytest apps/api/tests -p no:cacheprovider
```

### Collaboration Test Suite (Vitest)

```bash
# Run all collaboration service integration tests (Yjs CRDT, Awareness, Room Isolation)
npm run test:collab
```

---

## Documentation

- [Architecture Specification](docs/architecture.md)
- [API Conventions & Error Handling](docs/api_conventions.md)
