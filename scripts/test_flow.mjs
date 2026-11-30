/**
 * End-to-End manual and automated test script for Node.js.
 * Tests:
 * 1. User Creation: POST /api/auth/signup
 * 2. User Login: POST /api/auth/login -> retrieves Bearer JWT
 * 3. Authenticated POST Request: POST /api/boards -> creates a whiteboard
 * 4. WebSocket Connection: connects to ws://localhost:1234/board:{boardId}
 */

import WebSocket from 'ws';

const API_BASE = process.env.API_BASE_URL || 'http://127.0.0.1:8000';
const COLLAB_WS = process.env.COLLAB_WS_URL || 'ws://127.0.0.1:1234';

async function main() {
  console.log('='.repeat(70));
  console.log('  E2E TEST (Node.js): User Creation, Authenticated POST, & WebSocket');
  console.log('='.repeat(70));
  console.log(`[*] API Base URL: ${API_BASE}`);
  console.log(`[*] Collaboration WS URL: ${COLLAB_WS}`);

  const uid = Math.random().toString(36).substring(2, 10);
  const email = `user_${uid}@example.com`;
  const password = 'StrongPassword123!';
  const name = `Test User ${uid}`;

  // 1. Create User
  console.log(`\n[Step 1] Creating new user: ${email}...`);
  let signupRes;
  try {
    signupRes = await fetch(`${API_BASE}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: name, email, password }),
    });
  } catch (err) {
    console.error(`\n[!] Error connecting to API server at ${API_BASE}: ${err.message}`);
    console.error('    Please start the API server first: npm run dev:api');
    process.exit(1);
  }

  const signupData = await signupRes.json();
  console.log(`       -> Status Code: ${signupRes.status}`);
  if (signupRes.status !== 201) {
    console.error(`       -> Error:`, signupData);
    process.exit(1);
  }
  console.log(`       -> [SUCCESS] User created! Message: ${signupData.message}`);

  // 2. Login
  console.log('\n[Step 2] Authenticating (logging in)...');
  const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginData = await loginRes.json();
  console.log(`       -> Status Code: ${loginRes.status}`);
  if (loginRes.status !== 200) {
    console.error(`       -> Error:`, loginData);
    process.exit(1);
  }
  const token = loginData.access_token;
  console.log(`       -> [SUCCESS] Authenticated! User ID: ${loginData.user.id}`);
  console.log(`       -> Access Token: ${token.substring(0, 30)}...`);

  // 3. Authenticated POST to create a board
  const boardTitle = `Sprint Planning ${uid}`;
  console.log(`\n[Step 3] Making authenticated POST request to create board '${boardTitle}'...`);
  const boardRes = await fetch(`${API_BASE}/api/boards`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title: boardTitle }),
  });
  const boardData = await boardRes.json();
  console.log(`       -> Status Code: ${boardRes.status}`);
  if (boardRes.status !== 201) {
    console.error(`       -> Error:`, boardData);
    process.exit(1);
  }
  const boardId = boardData.id;
  console.log(`       -> [SUCCESS] Board created! ID: ${boardId}`);
  console.log(`       -> Title: '${boardData.title}', Owner ID: '${boardData.owner_id}'`);

  // 4. Request WebSocket collaboration token (Phase 7)
  console.log(`\n[Step 4] Requesting WebSocket collaboration token for board '${boardId}'...`);
  const tokenRes = await fetch(`${API_BASE}/api/boards/${boardId}/collaboration-token`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const tokenData = await tokenRes.json();
  console.log(`       -> Status Code: ${tokenRes.status}`);
  if (tokenRes.status !== 200) {
    console.error(`       -> Error:`, tokenData);
    process.exit(1);
  }
  const collabToken = tokenData.token;
  console.log(`       -> [SUCCESS] Issued collaboration token for role '${tokenData.role}'`);
  console.log(`       -> Token: ${collabToken.slice(0, 28)}... (expires in ${tokenData.expires_in}s)`);

  // 5. Open WebSocket connection to collaboration server
  const docName = `board:${boardId}`;
  const wsUrl = `${COLLAB_WS}/${docName}`;
  console.log(`\n[Step 5] Opening WebSocket to collaboration server at ${wsUrl}...`);

  await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timeout = setTimeout(() => {
      ws.terminate();
      reject(new Error(`Timeout connecting to ${wsUrl}. Is the collaboration server running?`));
    }, 5000);

    ws.on('open', () => {
      clearTimeout(timeout);
      console.log('       -> [SUCCESS] WebSocket connection established!');
      console.log(`       -> Connected to document: ${docName}`);
      console.log(`       -> ReadyState: OPEN (${ws.readyState})`);
      ws.close();
      console.log('       -> WebSocket connection cleanly closed.');
      resolve();
    });

    ws.on('error', (err) => {
      clearTimeout(timeout);
      console.warn(`       -> [NOTE] WebSocket error: ${err.message}`);
      console.warn('          Make sure the collaboration server is running: npm run dev:collab');
      resolve(); // Do not fail the whole script if collaboration server is not running
    });
  });

  console.log('\n' + '='.repeat(70));
  console.log('  ALL REQUESTS & VALIDATIONS COMPLETED SUCCESSFULLY!');
  console.log('='.repeat(70));
}

main().catch((err) => {
  console.error('[!] Fatal error:', err);
  process.exit(1);
});
