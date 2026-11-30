"""Tests for Pydantic Settings parsing and validation."""

from src.config import Settings


def test_default_settings() -> None:
    """Settings initialized with defaults must have sensible development defaults."""
    settings = Settings()
    assert settings.environment == "development"
    assert settings.api_port == 8000
    assert "http://localhost:5173" in settings.cors_origins


def test_cors_origins_json_parsing() -> None:
    """cors_origins specified as a JSON string array must parse properly into list[str]."""
    settings = Settings(
        cors_origins='["https://whiteboard.domain.com", "https://app.domain.com"]'  # type: ignore[arg-type]
    )
    assert settings.cors_origins == [
        "https://whiteboard.domain.com",
        "https://app.domain.com",
    ]


def test_cors_origins_comma_separated_parsing() -> None:
    """cors_origins specified as comma-separated string must parse properly into list[str]."""
    settings = Settings(
        cors_origins="https://alpha.example.com, https://beta.example.com"  # type: ignore[arg-type]
    )
    assert settings.cors_origins == [
        "https://alpha.example.com",
        "https://beta.example.com",
    ]


def test_storage_settings_neon_properties() -> None:
    """Settings must properly resolve Neon S3 storage properties."""
    settings = Settings(
        _env_file=None,
        aws_endpoint_url_s3="https://br-steep-hill-bce8nuyb.storage.c-16.us-east-1.aws.neon.tech",
        aws_access_key_id="test-key",
        aws_secret_access_key="test-secret",
        aws_region="us-east-1",
    )
    assert (
        settings.storage_endpoint_url
        == "https://br-steep-hill-bce8nuyb.storage.c-16.us-east-1.aws.neon.tech"
    )
    assert settings.storage_access_key_id == "test-key"
    assert settings.storage_secret_access_key == "test-secret"
    assert settings.storage_region == "us-east-1"
    assert settings.storage_bucket_name == "jam-objects"


def test_storage_settings_r2_fallback() -> None:
    """Settings must properly resolve Cloudflare R2 properties when AWS is not set."""
    settings = Settings(
        _env_file=None,
        aws_endpoint_url_s3=None,
        aws_access_key_id=None,
        aws_secret_access_key=None,
        r2_account_id="cf-account-123",
        r2_access_key_id="r2-key",
        r2_secret_access_key="r2-secret",
        r2_bucket_name="custom-bucket",
    )
    assert settings.storage_endpoint_url == "https://cf-account-123.r2.cloudflarestorage.com"
    assert settings.storage_access_key_id == "r2-key"
    assert settings.storage_secret_access_key == "r2-secret"
    assert settings.storage_region == "auto"
    assert settings.storage_bucket_name == "custom-bucket"
