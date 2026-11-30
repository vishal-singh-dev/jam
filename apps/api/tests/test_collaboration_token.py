"""Unit and integration tests for Phase 7 collaboration token issuance."""

import uuid

import pytest
from httpx import AsyncClient

from src.auth.crypto import create_collaboration_token, decode_collaboration_token
from src.config import Settings


async def create_user_with_token(
    client: AsyncClient, name: str = "Test User"
) -> tuple[dict, dict[str, str]]:
    """Helper to register and authenticate a user, returning user payload and auth headers."""
    email = f"collab_user_{uuid.uuid4().hex[:8]}@example.com"
    pwd = "StrongPassword123!"
    await client.post(
        "/api/auth/signup",
        json={"display_name": name, "email": email, "password": pwd},
    )
    res = await client.post(
        "/api/auth/login",
        json={"email": email, "password": pwd},
    )
    data = res.json()
    return data["user"], {"Authorization": f"Bearer {data['access_token']}"}


@pytest.mark.asyncio
async def test_owner_can_obtain_collaboration_token(async_client: AsyncClient) -> None:
    """Board owner can successfully obtain a signed collaboration token with role='owner'."""
    owner, headers = await create_user_with_token(async_client, "Board Owner")

    # Create board
    board_res = await async_client.post(
        "/api/boards",
        json={"title": "Real-time Collaboration Board"},
        headers=headers,
    )
    assert board_res.status_code == 201
    board_id = board_res.json()["id"]

    # Request collaboration token
    collab_res = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=headers,
    )
    assert collab_res.status_code == 200
    data = collab_res.json()

    assert "token" in data
    assert data["token_type"] == "Bearer"
    assert data["board_id"] == board_id
    assert data["role"] == "owner"
    assert data["expires_in"] > 0

    # Validate token claims structure
    claims = decode_collaboration_token(data["token"])
    assert claims["sub"] == owner["id"]
    assert claims["board_id"] == board_id
    assert claims["role"] == "owner"
    assert claims["iss"] == "whiteboard-api"
    assert claims["aud"] == "whiteboard-collaboration"
    assert "exp" in claims
    assert "iat" in claims


@pytest.mark.asyncio
async def test_editor_and_viewer_can_obtain_tokens(async_client: AsyncClient) -> None:
    """Invited editors and viewers obtain valid tokens reflecting their respective roles."""
    owner, h_owner = await create_user_with_token(async_client, "Owner")
    editor, h_editor = await create_user_with_token(async_client, "Editor")
    viewer, h_viewer = await create_user_with_token(async_client, "Viewer")

    # Create board
    board_res = await async_client.post(
        "/api/boards",
        json={"title": "Team Collaboration Board"},
        headers=h_owner,
    )
    board_id = board_res.json()["id"]

    # Add editor
    await async_client.post(
        f"/api/boards/{board_id}/members",
        json={"user_id": editor["id"], "role": "editor"},
        headers=h_owner,
    )

    # Add viewer
    await async_client.post(
        f"/api/boards/{board_id}/members",
        json={"user_id": viewer["id"], "role": "viewer"},
        headers=h_owner,
    )

    # Editor obtains token
    res_editor = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=h_editor,
    )
    assert res_editor.status_code == 200
    editor_data = res_editor.json()
    assert editor_data["role"] == "editor"
    claims_editor = decode_collaboration_token(editor_data["token"])
    assert claims_editor["sub"] == editor["id"]
    assert claims_editor["role"] == "editor"

    # Viewer obtains token
    res_viewer = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=h_viewer,
    )
    assert res_viewer.status_code == 200
    viewer_data = res_viewer.json()
    assert viewer_data["role"] == "viewer"
    claims_viewer = decode_collaboration_token(viewer_data["token"])
    assert claims_viewer["sub"] == viewer["id"]
    assert claims_viewer["role"] == "viewer"


@pytest.mark.asyncio
async def test_non_member_cannot_obtain_token(async_client: AsyncClient) -> None:
    """Users who are not members of the target board are rejected with 403 Forbidden."""
    owner, h_owner = await create_user_with_token(async_client, "Owner")
    stranger, h_stranger = await create_user_with_token(async_client, "Stranger")

    board_res = await async_client.post(
        "/api/boards",
        json={"title": "Private Board"},
        headers=h_owner,
    )
    board_id = board_res.json()["id"]

    # Stranger attempts to obtain token
    res = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=h_stranger,
    )
    assert res.status_code == 403
    assert "not a member" in res.json()["error"]["message"]


@pytest.mark.asyncio
async def test_removed_member_cannot_obtain_new_token(async_client: AsyncClient) -> None:
    """Once a member is removed from a board, subsequent token requests are denied."""
    owner, h_owner = await create_user_with_token(async_client, "Owner")
    member, h_member = await create_user_with_token(async_client, "Member")

    board_res = await async_client.post(
        "/api/boards",
        json={"title": "Revocation Test Board"},
        headers=h_owner,
    )
    board_id = board_res.json()["id"]

    # Add member
    await async_client.post(
        f"/api/boards/{board_id}/members",
        json={"user_id": member["id"], "role": "editor"},
        headers=h_owner,
    )

    # Member can obtain token
    res1 = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=h_member,
    )
    assert res1.status_code == 200

    # Owner removes member
    del_res = await async_client.delete(
        f"/api/boards/{board_id}/members/{member['id']}",
        headers=h_owner,
    )
    assert del_res.status_code == 200

    # Removed member attempts to request new token -> 403
    res2 = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=h_member,
    )
    assert res2.status_code == 403


@pytest.mark.asyncio
async def test_soft_deleted_board_cannot_issue_token(async_client: AsyncClient) -> None:
    """Soft-deleted boards return 404 Not Found for token requests."""
    owner, h_owner = await create_user_with_token(async_client, "Owner")

    board_res = await async_client.post(
        "/api/boards",
        json={"title": "Board to Delete"},
        headers=h_owner,
    )
    board_id = board_res.json()["id"]

    # Soft delete board
    del_res = await async_client.delete(f"/api/boards/{board_id}", headers=h_owner)
    assert del_res.status_code == 200

    # Attempt to obtain token -> 404
    collab_res = await async_client.post(
        f"/api/boards/{board_id}/collaboration-token",
        headers=h_owner,
    )
    assert collab_res.status_code == 404


@pytest.mark.asyncio
async def test_unauthenticated_request_rejected(async_client: AsyncClient) -> None:
    """Unauthenticated requests without Authorization header are rejected with 401."""
    random_board_id = uuid.uuid4()
    res = await async_client.post(f"/api/boards/{random_board_id}/collaboration-token")
    assert res.status_code == 401


def test_crypto_token_claims_and_validation() -> None:
    """Crypto helpers create valid tokens and reject tampered tokens."""
    u_id = uuid.uuid4()
    b_id = uuid.uuid4()
    settings = Settings(
        secret_key="test-secret-key-min-32-characters-required!",
        collaboration_secret="test-collab-secret-key-32-chars-ok!",
    )

    token, exp = create_collaboration_token(
        user_id=u_id,
        board_id=b_id,
        role="editor",
        name="Alice",
        email="alice@example.com",
        settings=settings,
    )
    assert isinstance(token, str)
    assert exp == 3600

    claims = decode_collaboration_token(token, settings=settings)
    assert claims["sub"] == str(u_id)
    assert claims["board_id"] == str(b_id)
    assert claims["role"] == "editor"
    assert claims["name"] == "Alice"
    assert claims["email"] == "alice@example.com"
    assert claims["iss"] == "whiteboard-api"
    assert claims["aud"] == "whiteboard-collaboration"

    # Tampered secret raises ValueError
    wrong_settings = Settings(
        secret_key="test-secret-key-min-32-characters-required!",
        collaboration_secret="wrong-secret-key-32-characters-len!",
    )
    with pytest.raises(ValueError, match="Invalid or expired collaboration token"):
        decode_collaboration_token(token, settings=wrong_settings)
