"""Pydantic schemas for collaboration token issuance (Phase 7)."""

import uuid

from pydantic import BaseModel, Field

from src.authorization.roles import BoardRole


class CollaborationTokenResponse(BaseModel):
    """Response payload containing a board-scoped WebSocket collaboration token."""

    token: str = Field(..., description="Short-lived signed JWT collaboration token")
    token_type: str = Field(default="Bearer", description="Token scheme")
    expires_in: int = Field(..., description="Token lifetime in seconds")
    board_id: uuid.UUID = Field(..., description="Whiteboard board UUID")
    role: BoardRole = Field(
        ...,
        description="Resolved user role for the board (owner, editor, or viewer)",
    )
