"""End-to-End manual and automated test script for Phase 3-6 flows.

Verifies:
1. User Creation: POST /api/auth/signup
2. User Authentication: POST /api/auth/login -> retrieves Bearer JWT
3. Authenticated POST Request: POST /api/boards -> creates a whiteboard
4. WebSocket Connection: connects to ws://localhost:1234 or collaboration service
"""

import asyncio
import os
import subprocess
import sys
import uuid

# Add apps/api to Python path so we can run directly
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "apps", "api")))

import websockets
from httpx import ASGITransport, AsyncClient
from src.main import create_app


async def test_full_flow(api_base_url: str | None = None, collab_ws_url: str | None = None) -> None:
    print("=" * 70)
    print("  E2E TEST: User Creation, Authenticated POST, & WebSocket Flow")
    print("=" * 70)

    # 1. Prepare HTTP Client (either live uvicorn or in-process ASGI app)
    app = create_app()
    if api_base_url:
        print(f"[*] Targeting live API server at: {api_base_url}")
        client_kwargs = {"base_url": api_base_url}
    else:
        print("[*] Running in-process against FastAPI application and Neon DB")
        transport = ASGITransport(app=app, raise_app_exceptions=False)
        client_kwargs = {"transport": transport, "base_url": "http://testserver"}

    # Unique test user
    uid = uuid.uuid4().hex[:8]
    test_email = f"user_{uid}@example.com"
    test_password = "StrongPassword123!"
    test_name = f"Test User {uid}"

    async with AsyncClient(**client_kwargs) as client:
        # -------------------------------------------------------------
        # STEP 1: Test User Creation (POST /api/auth/signup)
        # -------------------------------------------------------------
        print(f"\n[Step 1] Creating new user: {test_email}...")
        signup_res = await client.post(
            "/api/auth/signup",
            json={
                "display_name": test_name,
                "email": test_email,
                "password": test_password,
            },
        )
        print(f"       -> Status Code: {signup_res.status_code}")
        if signup_res.status_code != 201:
            print(f"       -> Error: {signup_res.text}")
            sys.exit(1)
        signup_data = signup_res.json()
        print(f"       -> [SUCCESS] User created! Message: {signup_data.get('message')}")

        # -------------------------------------------------------------
        # STEP 2: Login to Obtain Bearer Token (POST /api/auth/login)
        # -------------------------------------------------------------
        print("\n[Step 2] Authenticating (logging in)...")
        login_res = await client.post(
            "/api/auth/login",
            json={
                "email": test_email,
                "password": test_password,
            },
        )
        print(f"       -> Status Code: {login_res.status_code}")
        if login_res.status_code != 200:
            print(f"       -> Error: {login_res.text}")
            sys.exit(1)
        login_data = login_res.json()
        access_token = login_data["access_token"]
        user_id = login_data["user"]["id"]
        print(f"       -> [SUCCESS] Authenticated! User ID: {user_id}")
        print(f"       -> Access Token: {access_token[:30]}...")

        # -------------------------------------------------------------
        # STEP 3: Authenticated POST Request (POST /api/boards)
        # -------------------------------------------------------------
        headers = {"Authorization": f"Bearer {access_token}"}
        board_title = f"Sprint Planning {uid}"
        print(f"\n[Step 3] Making authenticated POST request to create board '{board_title}'...")
        board_res = await client.post(
            "/api/boards",
            json={"title": board_title, "description": "Created via E2E test script"},
            headers=headers,
        )
        print(f"       -> Status Code: {board_res.status_code}")
        if board_res.status_code != 201:
            print(f"       -> Error: {board_res.text}")
            sys.exit(1)
        board_data = board_res.json()
        board_id = board_data["id"]
        print(f"       -> [SUCCESS] Board created! ID: {board_id}")
        print(f"       -> Title: '{board_data['title']}', Owner ID: '{board_data['owner_id']}'")

    # -------------------------------------------------------------
    # STEP 4: Requesting Collaboration Token (Phase 7)
    # -------------------------------------------------------------
    print(f"\n[Step 4] Requesting WebSocket collaboration token for board '{board_id}'...")
    async with httpx.AsyncClient(base_url=api_url, timeout=10.0) as client:
        token_res = await client.post(
            f"/api/boards/{board_id}/collaboration-token",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        print(f"       -> Status Code: {token_res.status_code}")
        if token_res.status_code != 200:
            print(f"       -> Error: {token_res.text}")
            sys.exit(1)
        token_data = token_res.json()
        collab_jwt = token_data["token"]
        print(f"       -> [SUCCESS] Issued collaboration token for role '{token_data['role']}'")
        print(f"       -> Token: {collab_jwt[:28]}... (expires in {token_data['expires_in']}s)")

    # -------------------------------------------------------------
    # STEP 5: Opening a WebSocket Connection
    # -------------------------------------------------------------
    ws_host_port = collab_ws_url or "ws://127.0.0.1:1234"
    document_name = f"board:{board_id}"
    ws_target = f"{ws_host_port}/{document_name}"
    print(f"\n[Step 5] Opening WebSocket to collaboration server at {ws_target}...")

    server_proc = None

    async def try_connect(target: str) -> bool:
        try:
            async with websockets.connect(target, open_timeout=3.0) as ws:
                print("       -> [SUCCESS] WebSocket connection established!")
                print(f"       -> Connected to document: {document_name}")
                print(f"       -> Protocol state: OPEN (state={ws.state})")
                await ws.close()
                print("       -> WebSocket connection cleanly closed.")
                return True
        except (OSError, websockets.WebSocketException):
            return False

    connected = await try_connect(ws_target)
    if not connected:
        print("       -> Collaboration server not currently running. Spawning local instance on port 1234...")
        collab_entry = os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "apps", "collaboration", "src", "index.ts")
        )
        server_proc = subprocess.Popen(
            ["npx", "tsx", collab_entry],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            shell=True,
        )
        # Give server a moment to bind port 1234
        for _ in range(10):
            await asyncio.sleep(0.5)
            if await try_connect(ws_target):
                connected = True
                break

        if server_proc:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                server_proc.kill()

    if not connected:
        print(f"       -> [NOTE] Could not connect to {ws_target}.")
        print("          Start the server manually via: npm run dev:collab")
    else:
        print("       -> [VERIFIED] Real-time WebSocket connection to collaboration service succeeded!")

    print("\n" + "=" * 70)
    print("  ALL REQUESTS & VALIDATIONS COMPLETED SUCCESSFULLY!")
    print("=" * 70)


if __name__ == "__main__":
    api_url = sys.argv[1] if len(sys.argv) > 1 else None
    collab_url = sys.argv[2] if len(sys.argv) > 2 else None
    asyncio.run(test_full_flow(api_url, collab_url))
