"""Collaboration token issuance router (Phase 7).

Provides short-lived, board-scoped JWT credentials for authorized board members
to establish WebSocket connections with the standalone Hocuspocus collaboration service.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status

from src.auth.crypto import create_collaboration_token
from src.authorization.dependencies import get_board_membership
from src.authorization.roles import BoardRole
from src.config import Settings, get_settings
from src.models.board import BoardMember
from src.schemas.collaboration import CollaborationTokenResponse

router = APIRouter(
    prefix="/boards/{board_id}/collaboration-token",
    tags=["Collaboration"],
)


@router.post(
    "",
    response_model=CollaborationTokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Issue a board-scoped WebSocket collaboration token",
    response_description="Short-lived JWT collaboration credential",
)
async def issue_collaboration_token(
    board_id: uuid.UUID,
    membership: Annotated[BoardMember, Depends(get_board_membership)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> CollaborationTokenResponse:
    """Issue a short-lived signed JWT for authenticating with the Hocuspocus WebSocket service.

    Requires an active authenticated user with membership in the specified board.
    Returns a signed token bound strictly to the caller's identity, the target board ID,
    and their authoritative role (owner, editor, or viewer).
    """
    token, expires_in = create_collaboration_token(
        user_id=membership.user_id,
        board_id=board_id,
        role=membership.role,
        name=membership.user.display_name if membership.user else None,
        email=membership.user.email if membership.user else None,
        settings=settings,
    )
    return CollaborationTokenResponse(
        token=token,
        token_type="Bearer",
        expires_in=expires_in,
        board_id=board_id,
        role=BoardRole(membership.role),
    )
