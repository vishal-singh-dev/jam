"""Configuration settings management via Pydantic BaseSettings."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_repo_root_env = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=(_repo_root_env, ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application settings
    environment: str = Field(default="development", description="Deployment environment")
    api_host: str = Field(default="0.0.0.0", description="API server host")
    api_port: int = Field(default=8000, description="API server port")
    api_version: str = Field(default="0.1.0", description="Application semantic version")
    debug: bool = Field(default=False, description="Debug mode flag")
    log_level: str = Field(default="INFO", description="Log level")

    # Security & CORS
    secret_key: str = Field(
        default="dev-secret-key-must-be-replaced-in-production-min-32-chars!",
        description="Application secret key for cryptographic operations",
    )
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
        ],
        description="Allowed origins for Cross-Origin Resource Sharing",
    )

    # Database Settings (Phase 2+)
    database_url: str | None = Field(default=None, description="PostgreSQL connection string")

    # Collaboration Service Settings (Phase 6 / Phase 7)
    collaboration_secret: str | None = Field(
        default=None, description="Secret key for collaboration token issuance"
    )
    collaboration_token_expire_minutes: int = Field(
        default=60, description="Expiration time for collaboration JWT tokens in minutes"
    )

    # Authentication & Session Settings (Phase 3)
    jwt_algorithm: str = Field(default="HS256", description="JWT signing algorithm")
    access_token_expire_minutes: int = Field(
        default=15, description="Access token expiration in minutes"
    )
    refresh_token_expire_days: int = Field(
        default=7, description="Refresh token session expiration in days"
    )
    verification_token_expire_hours: int = Field(
        default=24, description="Email verification token expiration in hours"
    )
    password_reset_token_expire_hours: int = Field(
        default=1, description="Password reset token expiration in hours"
    )

    # Cookie & CSRF Settings
    cookie_domain: str | None = Field(default=None, description="Domain for session cookies")
    cookie_secure: bool = Field(default=False, description="Whether session cookies require HTTPS")
    cookie_samesite: str = Field(default="lax", description="SameSite policy for session cookies")
    refresh_cookie_name: str = Field(
        default="whiteboard_refresh", description="HTTP-only refresh token cookie name"
    )
    csrf_cookie_name: str = Field(default="whiteboard_csrf", description="CSRF token cookie name")

    # Mail & SMTP (Mailpit) Settings
    mailpit_smtp_host: str = Field(default="localhost", description="Mailpit SMTP host")
    mailpit_smtp_port: int = Field(default=1025, description="Mailpit SMTP port")
    mailpit_web_port: int = Field(default=8025, description="Mailpit Web UI port")
    mail_from_email: str = Field(
        default="noreply@whiteboard.local",
        description="Sender email address for transactional mail",
    )
    mail_from_name: str = Field(
        default="Collaborative Whiteboard", description="Sender display name"
    )

    # Google OIDC Settings
    google_client_id: str | None = Field(default=None, description="Google OIDC client ID")
    google_client_secret: str | None = Field(default=None, description="Google OIDC client secret")
    google_redirect_uri: str | None = Field(
        default="http://localhost:5173/auth/google/callback",
        description="Google OIDC redirect URI",
    )

    # Cloudflare R2 Settings (Phase 5)
    r2_account_id: str | None = Field(default=None, description="Cloudflare account ID for R2")
    r2_access_key_id: str | None = Field(default=None, description="Cloudflare R2 Access Key ID")
    r2_secret_access_key: str | None = Field(
        default=None, description="Cloudflare R2 Secret Access Key"
    )
    r2_bucket_name: str = Field(
        default="collaborative-whiteboard-assets",
        description="Cloudflare R2 bucket name",
    )
    r2_public_url: str | None = Field(
        default=None,
        description="Optional public CDN/R2 URL for asset delivery",
    )
    r2_endpoint_url: str | None = Field(
        default=None,
        description="Custom S3 endpoint URL (e.g. for local test mocks)",
    )
    r2_presigned_url_expire_seconds: int = Field(
        default=900,
        description="Expiration time for presigned upload/download URLs in seconds",
    )
    asset_max_file_size_bytes: int = Field(
        default=10 * 1024 * 1024,
        description="Max size for standard image uploads (10 MB)",
    )
    asset_max_gif_size_bytes: int = Field(
        default=15 * 1024 * 1024,
        description="Max size for GIF uploads (15 MB)",
    )

    # AWS / Neon S3 Object Storage Settings
    aws_endpoint_url_s3: str | None = Field(
        default=None, description="AWS / Neon S3 storage endpoint URL"
    )
    aws_access_key_id: str | None = Field(default=None, description="AWS / Neon S3 Access Key ID")
    aws_secret_access_key: str | None = Field(
        default=None, description="AWS / Neon S3 Secret Access Key"
    )
    aws_region: str | None = Field(default=None, description="AWS / Neon S3 Region")
    aws_bucket_name: str | None = Field(
        default=None, description="AWS / Neon S3 bucket name override"
    )

    @property
    def storage_endpoint_url(self) -> str | None:
        """Resolve S3-compatible endpoint (Neon or Cloudflare R2)."""
        if self.aws_endpoint_url_s3:
            return self.aws_endpoint_url_s3
        if self.r2_endpoint_url:
            return self.r2_endpoint_url
        if self.r2_account_id:
            return f"https://{self.r2_account_id}.r2.cloudflarestorage.com"
        return None

    @property
    def storage_access_key_id(self) -> str | None:
        """Resolve storage access key ID (Neon/AWS or R2)."""
        return self.aws_access_key_id or self.r2_access_key_id

    @property
    def storage_secret_access_key(self) -> str | None:
        """Resolve storage secret access key (Neon/AWS or R2)."""
        return self.aws_secret_access_key or self.r2_secret_access_key

    @property
    def storage_region(self) -> str:
        """Resolve S3 region."""
        return self.aws_region or "auto"

    @property
    def storage_bucket_name(self) -> str:
        """Resolve storage bucket name (Neon/AWS or R2)."""
        if self.aws_bucket_name:
            return self.aws_bucket_name
        if self.aws_endpoint_url_s3:
            return "jam-objects"
        return self.r2_bucket_name

    @property
    def collaboration_jwt_secret(self) -> str:
        """Resolve collaboration JWT secret, falling back to secret_key."""
        return self.collaboration_secret or self.secret_key

    @field_validator("cors_origins", mode="before")
    @classmethod
    def assemble_cors_origins(cls, value: Any) -> list[str]:
        """Parse CORS origins from JSON list, comma-separated string, or list."""
        if isinstance(value, str):
            value = value.strip()
            if not value:
                return []
            if value.startswith("[") and value.endswith("]"):
                try:
                    parsed = json.loads(value)
                    if isinstance(parsed, list):
                        return [str(item).strip() for item in parsed if str(item).strip()]
                except json.JSONDecodeError:
                    pass
            return [item.strip() for item in value.split(",") if item.strip()]
        if isinstance(value, (list, tuple, set)):
            return [str(item).strip() for item in value if str(item).strip()]
        return []


@lru_cache
def get_settings() -> Settings:
    """Return a cached singleton instance of application settings."""
    return Settings()
