import os

# db/session.py 在模块级调用 get_settings()，测试用 secret_key 必须在所有导入前注入
# 使用 env_nested_delimiter="__" 格式覆盖嵌套字段
os.environ.setdefault("AUTH__SECRET_KEY", "test-only-insecure-do-not-use-in-production")
os.environ.setdefault("AUTH__COOKIE_SECURE", "false")  # 测试环境走 HTTP，不需要 Secure cookie

import asyncio
from collections.abc import AsyncGenerator, Generator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from neo_stock_team.db.session import get_session
from neo_stock_team.db.types import json_serializer
from neo_stock_team.main import app
from neo_stock_team.models import Base

TEST_DATABASE_URL = "sqlite+aiosqlite://"


@pytest.fixture(scope="session")
def event_loop() -> Generator[asyncio.AbstractEventLoop]:
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="session")
async def test_engine():
    engine = create_async_engine(TEST_DATABASE_URL, echo=False, json_serializer=json_serializer)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def db_session(test_engine) -> AsyncGenerator[AsyncSession]:
    # 使用 nested transaction 确保测试间隔离
    async with test_engine.connect() as conn:
        trans = await conn.begin()
        session_factory = async_sessionmaker(bind=conn, expire_on_commit=False)
        async with session_factory() as session:
            yield session
        await trans.rollback()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncGenerator[AsyncClient]:
    async def _override_get_session():
        yield db_session

    app.dependency_overrides[get_session] = _override_get_session
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture
async def auth_headers(client: AsyncClient) -> dict[str, str]:
    """注册并登录一个测试用户，返回 Authorization header。"""
    await client.post("/api/auth/register", json={"username": "testuser", "password": "testpass123"})
    resp = await client.post("/api/auth/login", json={"username": "testuser", "password": "testpass123"})
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
