from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://copilot:copilot@localhost:5432/copilot"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret: str = "change-me-in-dev-please-use-32bytes"
    jwt_expire_hours: int = 24
    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    langsmith_api_key: str = ""
    langsmith_project: str = "dian-duo-copilot"
    langsmith_tracing: bool = False
    mcp_public_url: str = "http://localhost:8000"
    web_public_url: str = "http://localhost:3000"


settings = Settings()
