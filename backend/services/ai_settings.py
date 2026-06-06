from __future__ import annotations

import os
from pathlib import Path

from schemas import AIEngineSettingsResponse, AIEngineSettingsUpdate

BACKEND_DIR = Path(__file__).resolve().parents[1]
ENV_LOCAL_PATH = BACKEND_DIR / ".env.local"
DEFAULT_VIBE_TRADING_PATH = "~/Desktop/github/Vibe-trading"
DEFAULT_MODEL = "deepseek-v4-pro"
DEFAULT_BASE_URL = "https://api.deepseek.com/v1"

SECRET_PLACEHOLDERS = {"", "sk-xxx", "sk-your-key", "your-key", "your-deepseek-key"}


def read_env_values(path: Path = ENV_LOCAL_PATH) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = _clean_value(value.strip())
    return values


def save_ai_settings(payload: AIEngineSettingsUpdate) -> AIEngineSettingsResponse:
    current = read_env_values()
    api_key = current.get("DEEPSEEK_API_KEY", "")
    if payload.clearApiKey:
        api_key = ""
    elif payload.apiKey is not None and payload.apiKey.strip():
        api_key = payload.apiKey.strip()

    values = {
        **current,
        "VIBESTOCK_AI_PROVIDER": "deepseek",
        "LANGCHAIN_PROVIDER": "deepseek",
        "LANGCHAIN_MODEL_NAME": payload.modelName.strip() or DEFAULT_MODEL,
        "DEEPSEEK_BASE_URL": payload.baseUrl.strip() or DEFAULT_BASE_URL,
        "DEEPSEEK_API_KEY": api_key,
        "VIBE_TRADING_PATH": payload.vibeTradingPath.strip() if payload.vibeTradingPath else current.get("VIBE_TRADING_PATH", DEFAULT_VIBE_TRADING_PATH),
        "VIBE_TRADING_TIMEOUT_SECONDS": str(payload.timeoutSeconds),
    }
    _write_env_values(values)
    _sync_process_env(values)
    return build_ai_settings_response(values)


def load_ai_settings() -> dict[str, str]:
    values = {
        "VIBESTOCK_AI_PROVIDER": os.getenv("VIBESTOCK_AI_PROVIDER", "deepseek"),
        "LANGCHAIN_PROVIDER": os.getenv("LANGCHAIN_PROVIDER", "deepseek"),
        "LANGCHAIN_MODEL_NAME": os.getenv("LANGCHAIN_MODEL_NAME", DEFAULT_MODEL),
        "DEEPSEEK_BASE_URL": os.getenv("DEEPSEEK_BASE_URL", DEFAULT_BASE_URL),
        "DEEPSEEK_API_KEY": os.getenv("DEEPSEEK_API_KEY", ""),
        "VIBE_TRADING_PATH": os.getenv("VIBE_TRADING_PATH", DEFAULT_VIBE_TRADING_PATH),
        "VIBE_TRADING_TIMEOUT_SECONDS": os.getenv("VIBE_TRADING_TIMEOUT_SECONDS", "8"),
    }
    values.update({key: value for key, value in read_env_values().items() if value is not None})
    return values


def build_ai_settings_response(values: dict[str, str] | None = None) -> AIEngineSettingsResponse:
    active = values or load_ai_settings()
    api_key = active.get("DEEPSEEK_API_KEY", "")
    return AIEngineSettingsResponse(
        provider="deepseek",
        modelName=active.get("LANGCHAIN_MODEL_NAME", DEFAULT_MODEL),
        baseUrl=active.get("DEEPSEEK_BASE_URL", DEFAULT_BASE_URL),
        apiKeyConfigured=is_configured_secret(api_key),
        apiKeyHint=mask_secret(api_key) if is_configured_secret(api_key) else None,
        vibeTradingPath=active.get("VIBE_TRADING_PATH", DEFAULT_VIBE_TRADING_PATH),
        envPath=str(ENV_LOCAL_PATH),
        timeoutSeconds=_safe_int(active.get("VIBE_TRADING_TIMEOUT_SECONDS"), 8),
    )


def build_vibe_trading_env() -> dict[str, str]:
    settings = load_ai_settings()
    env = os.environ.copy()
    env.update(
        {
            "VIBESTOCK_AI_PROVIDER": "deepseek",
            "LANGCHAIN_PROVIDER": "deepseek",
            "LANGCHAIN_MODEL_NAME": settings.get("LANGCHAIN_MODEL_NAME", DEFAULT_MODEL),
            "DEEPSEEK_BASE_URL": settings.get("DEEPSEEK_BASE_URL", DEFAULT_BASE_URL),
            "VIBE_TRADING_PATH": settings.get("VIBE_TRADING_PATH", DEFAULT_VIBE_TRADING_PATH),
            "VIBE_TRADING_TIMEOUT_SECONDS": settings.get("VIBE_TRADING_TIMEOUT_SECONDS", "8"),
            "LANGCHAIN_TEMPERATURE": settings.get("LANGCHAIN_TEMPERATURE", "0.0"),
            "TIMEOUT_SECONDS": settings.get("TIMEOUT_SECONDS", "120"),
            "MAX_RETRIES": settings.get("MAX_RETRIES", "2"),
        }
    )
    api_key = settings.get("DEEPSEEK_API_KEY", "")
    if is_configured_secret(api_key):
        env["DEEPSEEK_API_KEY"] = api_key
    return env


def is_configured_secret(value: str | None) -> bool:
    if not value:
        return False
    stripped = value.strip()
    return stripped not in SECRET_PLACEHOLDERS and not stripped.lower().startswith("your-")


def mask_secret(value: str) -> str:
    stripped = value.strip()
    if len(stripped) <= 8:
        return "****"
    return f"{stripped[:4]}...{stripped[-4:]}"


def resolved_vibe_trading_path(values: dict[str, str] | None = None) -> Path:
    active = values or load_ai_settings()
    return Path(os.path.expanduser(active.get("VIBE_TRADING_PATH", DEFAULT_VIBE_TRADING_PATH))).resolve()


def _write_env_values(values: dict[str, str]) -> None:
    lines = [
        "# VibeStock local AI settings. This file stays on this computer.",
        "# Do not commit this file.",
    ]
    for key, value in values.items():
        lines.append(f"{key}={_format_value(value)}")
    ENV_LOCAL_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")
    try:
        ENV_LOCAL_PATH.chmod(0o600)
    except OSError:
        pass


def _sync_process_env(values: dict[str, str]) -> None:
    for key, value in values.items():
        if key == "DEEPSEEK_API_KEY" and not is_configured_secret(value):
            os.environ.pop(key, None)
        else:
            os.environ[key] = value


def _clean_value(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        return value[1:-1]
    return value


def _format_value(value: str) -> str:
    safe = str(value).replace("\n", " ").replace("\r", " ").strip()
    if any(ch.isspace() for ch in safe) or "#" in safe:
        return '"' + safe.replace('"', '\\"') + '"'
    return safe


def _safe_int(value: str | None, fallback: int) -> int:
    try:
        return int(value or fallback)
    except ValueError:
        return fallback
