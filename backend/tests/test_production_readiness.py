"""Tests for production readiness: PII_ENCRYPTION_SALT, config validation, and DB URL normalization."""

import pytest

from app.core import config as config_module
from app.core import encryption as encryption_module
from app.core.config import Settings, _normalize_database_url
from app.core.encryption import CIPHER_PREFIX, FieldEncryption


def _set_valid_production_env(monkeypatch, *, salt: str | None = None) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("SECRET_KEY", "prod-test-jwt-secret-key-at-least-32-chars")
    monkeypatch.setenv("PII_ENCRYPTION_KEY", "prod-test-pii-secret-key-at-least-32-chars")
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@db.example.com:5432/govconnect")
    if salt is None:
        monkeypatch.delenv("PII_ENCRYPTION_SALT", raising=False)
    else:
        monkeypatch.setenv("PII_ENCRYPTION_SALT", salt)


def test_pii_encryption_salt_env_consistent_across_instances(monkeypatch):
    """Two FieldEncryption instances with the same PII_ENCRYPTION_SALT decrypt consistently."""
    monkeypatch.setattr(encryption_module.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(
        encryption_module.settings,
        "PII_ENCRYPTION_KEY",
        "consistent-test-pii-key-with-sufficient-length",
    )
    monkeypatch.setattr(
        encryption_module.settings,
        "PII_ENCRYPTION_SALT",
        "0123456789abcdef0123456789abcdef",
    )

    enc_a = FieldEncryption()
    enc_b = FieldEncryption()

    plaintext = "3273010101990001"
    ciphertext = enc_a.encrypt(plaintext)
    assert ciphertext is not None
    assert ciphertext.startswith(CIPHER_PREFIX)
    assert enc_b.decrypt(ciphertext) == plaintext


def test_pii_encryption_salt_change_cannot_decrypt(monkeypatch):
    """Changing PII_ENCRYPTION_SALT changes the derived key."""
    monkeypatch.setattr(encryption_module.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(
        encryption_module.settings,
        "PII_ENCRYPTION_KEY",
        "consistent-test-pii-key-with-sufficient-length",
    )

    monkeypatch.setattr(
        encryption_module.settings,
        "PII_ENCRYPTION_SALT",
        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    )
    enc_a = FieldEncryption()
    ciphertext = enc_a.encrypt("3273010101990001")

    monkeypatch.setattr(
        encryption_module.settings,
        "PII_ENCRYPTION_SALT",
        "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    )
    enc_b = FieldEncryption()
    with pytest.raises(Exception):
        enc_b.decrypt(ciphertext)


def test_production_validate_security_requires_pii_encryption_salt(monkeypatch):
    """Production startup must fail fast when PII_ENCRYPTION_SALT is unset or too short."""
    _set_valid_production_env(monkeypatch, salt=None)
    cfg_missing = Settings()
    with pytest.raises((ValueError, RuntimeError), match="PII_ENCRYPTION_SALT"):
        cfg_missing.validate_security()

    _set_valid_production_env(monkeypatch, salt="short-salt")
    cfg_short = Settings()
    with pytest.raises((ValueError, RuntimeError), match="PII_ENCRYPTION_SALT"):
        cfg_short.validate_security()

    _set_valid_production_env(monkeypatch, salt="a" * 16)
    cfg_valid = Settings()
    cfg_valid.validate_security()


def test_production_encryption_fails_without_env_salt(monkeypatch, tmp_path):
    """FieldEncryption must fail fast in production instead of falling back to .pii_salt."""
    monkeypatch.setattr(encryption_module, "_SALT_FILE", tmp_path / ".pii_salt")
    monkeypatch.setattr(encryption_module.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(
        encryption_module.settings,
        "PII_ENCRYPTION_KEY",
        "consistent-test-pii-key-with-sufficient-length",
    )
    monkeypatch.setattr(encryption_module.settings, "PII_ENCRYPTION_SALT", None)

    enc = FieldEncryption()
    with pytest.raises((ValueError, RuntimeError), match="PII_ENCRYPTION_SALT"):
        enc._initialize()
    assert not (tmp_path / ".pii_salt").exists()


def test_normalize_database_url():
    assert (
        _normalize_database_url("postgres://user:pass@host:5432/db?sslmode=require")
        == "postgresql://user:pass@host:5432/db?sslmode=require"
    )
    assert (
        _normalize_database_url("postgresql://user:pass@host:5432/db")
        == "postgresql://user:pass@host:5432/db"
    )
    assert _normalize_database_url("sqlite:///./govconnect.db") == "sqlite:///./govconnect.db"
