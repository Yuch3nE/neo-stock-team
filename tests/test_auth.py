import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_register_first_user_is_admin(client: AsyncClient):
    resp = await client.post("/api/auth/register", json={"username": "admin1", "password": "pass123456"})
    assert resp.status_code == 201
    data = resp.json()
    assert data["role"] == "admin"
    assert data["username"] == "admin1"
    assert data["created_at"].endswith("+08:00")
    assert data["updated_at"].endswith("+08:00")


@pytest.mark.asyncio
async def test_register_duplicate_username(client: AsyncClient):
    await client.post("/api/auth/register", json={"username": "dup_user", "password": "pass123456"})
    resp = await client.post("/api/auth/register", json={"username": "dup_user", "password": "pass123456"})
    assert resp.status_code == 409


@pytest.mark.asyncio
async def test_login_success(client: AsyncClient):
    await client.post("/api/auth/register", json={"username": "loginuser", "password": "pass123456"})
    resp = await client.post("/api/auth/login", json={"username": "loginuser", "password": "pass123456"})
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    # refresh_token 应在 cookie 中
    assert "refresh_token" in resp.cookies


@pytest.mark.asyncio
async def test_login_wrong_password(client: AsyncClient):
    await client.post("/api/auth/register", json={"username": "wrongpw", "password": "pass123456"})
    resp = await client.post("/api/auth/login", json={"username": "wrongpw", "password": "bad"})
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_me_endpoint(client: AsyncClient, auth_headers: dict[str, str]):
    resp = await client.get("/api/auth/me", headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["username"] == "testuser"


@pytest.mark.asyncio
async def test_me_unauthorized(client: AsyncClient):
    resp = await client.get("/api/auth/me")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_refresh_token(client: AsyncClient):
    await client.post("/api/auth/register", json={"username": "refreshuser", "password": "pass123456"})
    login_resp = await client.post("/api/auth/login", json={"username": "refreshuser", "password": "pass123456"})
    # 设置 cookie 后调用 refresh
    client.cookies.set("refresh_token", login_resp.cookies["refresh_token"])
    resp = await client.post("/api/auth/refresh")
    assert resp.status_code == 200
    assert "access_token" in resp.json()
