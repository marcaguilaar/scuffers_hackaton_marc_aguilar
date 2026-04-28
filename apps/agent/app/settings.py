"""Validación pydantic de envs. Falla al arranque si una crítica falta."""
from __future__ import annotations

from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


# Carga .env desde la raíz del monorepo (dos niveles arriba de apps/agent/app/)
ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ---- Anthropic ----
    anthropic_api_key: str = Field(default="", validation_alias="ANTHROPIC_API_KEY")
    anthropic_model_primary: str = Field(default="claude-sonnet-4-6", validation_alias="ANTHROPIC_MODEL_PRIMARY")
    anthropic_model_fast: str = Field(default="claude-haiku-4-5-20251001", validation_alias="ANTHROPIC_MODEL_FAST")

    # ---- OpenAI / OpenRouter ----
    app_openai_api_key: str = Field(default="", validation_alias="APP_OPENAI_API_KEY")
    app_openai_api_key_alt: str = Field(default="", validation_alias="APP_OPENAI_API_KEY_ALT")
    app_openai_base_url: str = Field(default="https://openrouter.ai/api/v1", validation_alias="APP_OPENAI_BASE_URL")
    app_openai_model: str = Field(default="google/gemini-2.5-flash", validation_alias="APP_OPENAI_MODEL")
    app_openai_temperature: float = Field(default=0.2, validation_alias="APP_OPENAI_TEMPERATURE")
    app_openai_fallback_enabled: bool = Field(default=False, validation_alias="APP_OPENAI_FALLBACK_ENABLED")

    # ---- Deepgram ----
    app_deepgram_api_key: str = Field(default="", validation_alias="APP_DEEPGRAM_API_KEY")
    app_deepgram_model: str = Field(default="nova-2", validation_alias="APP_DEEPGRAM_MODEL")
    app_deepgram_language: str = Field(default="es", validation_alias="APP_DEEPGRAM_LANGUAGE")

    # ---- ElevenLabs ----
    app_elevenlabs_api_key: str = Field(default="", validation_alias="APP_ELEVENLABS_API_KEY")
    app_elevenlabs_voice_id: str = Field(default="", validation_alias="APP_ELEVENLABS_VOICE_ID")
    app_elevenlabs_model_id: str = Field(default="eleven_turbo_v2_5", validation_alias="APP_ELEVENLABS_MODEL_ID")

    # ---- DB (crítico) ----
    database_url: str = Field(validation_alias="DATABASE_URL")

    # ---- Server ----
    agent_port: int = Field(default=8000, validation_alias="AGENT_PORT")

    # ---- Vertex AI (motor del Ops Tower) ----
    vertex_api_key: str = Field(default="", validation_alias="VERTEX_API_KEY")
    vertex_model_reasoner: str = Field(default="gemini-2.5-flash", validation_alias="VERTEX_MODEL_REASONER")
    vertex_model_drafter: str = Field(default="gemini-2.5-flash", validation_alias="VERTEX_MODEL_DRAFTER")

    # ---- Shipping API (cambio del reto) ----
    shipping_api_url: str = Field(default="", validation_alias="SHIPPING_API_URL")
    shipping_candidate_id: str = Field(default="", validation_alias="SHIPPING_CANDIDATE_ID")
    shipping_concurrency: int = Field(default=5, validation_alias="SHIPPING_CONCURRENCY")
    shipping_timeout_s: float = Field(default=4.0, validation_alias="SHIPPING_TIMEOUT_S")


settings = Settings()


def has_anthropic() -> bool:
    return bool(settings.anthropic_api_key)


def has_openai() -> bool:
    return bool(settings.app_openai_api_key or settings.app_openai_api_key_alt)


def has_deepgram() -> bool:
    return bool(settings.app_deepgram_api_key)


def has_elevenlabs() -> bool:
    return bool(settings.app_elevenlabs_api_key and settings.app_elevenlabs_voice_id)
