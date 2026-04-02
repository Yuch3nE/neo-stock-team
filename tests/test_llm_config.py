"""LLM 配置管理 (M17) 单元测试。"""

from __future__ import annotations

import pytest

from neo_stock_team.utils.crypto import decrypt_api_key, encrypt_api_key, mask_api_key

SECRET = "test-only-insecure-do-not-use-in-production"


# ── Crypto 工具 ──────────────────────────────────────────────────────────────


class TestCrypto:
    def test_encrypt_decrypt_roundtrip(self):
        plain = "sk-abc-1234567890"
        encrypted = encrypt_api_key(plain, SECRET)
        assert encrypted != plain
        assert decrypt_api_key(encrypted, SECRET) == plain

    def test_different_secrets_fail(self):
        encrypted = encrypt_api_key("key123", SECRET)
        with pytest.raises(Exception):
            decrypt_api_key(encrypted, "wrong-secret")

    def test_mask_normal(self):
        assert mask_api_key("sk-test-1234567890") == "sk-t****7890"

    def test_mask_short(self):
        assert "****" in mask_api_key("abc")

    def test_mask_exactly_eight(self):
        # len <= 8 全部遮蔽
        assert mask_api_key("12345678") == "****"


# ── CRUD API ─────────────────────────────────────────────────────────────────


@pytest.fixture
async def llm_config_payload():
    return {
        "name": "Test OpenAI",
        "provider": "openai",
        "model": "gpt-4o",
        "api_key": "sk-test-key-0000",
        "temperature": 0.5,
        "max_tokens": 2048,
    }


@pytest.mark.asyncio
async def test_create_llm_config(client, auth_headers, llm_config_payload):
    resp = await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Test OpenAI"
    assert data["provider"] == "openai"
    assert data["model"] == "gpt-4o"
    # API key 应脱敏
    assert data["api_key_masked"] is not None
    assert "****" in data["api_key_masked"]
    assert "sk-test-key-0000" not in data["api_key_masked"]
    assert data["temperature"] == 0.5


@pytest.mark.asyncio
async def test_list_llm_configs(client, auth_headers, llm_config_payload):
    await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    resp = await client.get("/api/llm-configs", headers=auth_headers)
    assert resp.status_code == 200
    configs = resp.json()
    assert len(configs) >= 1
    assert any(c["name"] == "Test OpenAI" for c in configs)


@pytest.mark.asyncio
async def test_list_filter_by_provider(client, auth_headers, llm_config_payload):
    await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    resp = await client.get("/api/llm-configs?provider=openai", headers=auth_headers)
    assert resp.status_code == 200
    assert all(c["provider"] == "openai" for c in resp.json())

    resp2 = await client.get("/api/llm-configs?provider=anthropic", headers=auth_headers)
    assert resp2.status_code == 200
    assert not any(c["provider"] == "openai" for c in resp2.json())


@pytest.mark.asyncio
async def test_get_one_llm_config(client, auth_headers, llm_config_payload):
    create_resp = await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    config_id = create_resp.json()["id"]

    resp = await client.get(f"/api/llm-configs/{config_id}", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["id"] == config_id


@pytest.mark.asyncio
async def test_get_one_not_found(client, auth_headers):
    resp = await client.get("/api/llm-configs/nonexistent-id", headers=auth_headers)
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_update_llm_config(client, auth_headers, llm_config_payload):
    create_resp = await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    config_id = create_resp.json()["id"]

    resp = await client.put(
        f"/api/llm-configs/{config_id}",
        json={"name": "Updated Name", "temperature": 0.9},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["name"] == "Updated Name"
    assert data["temperature"] == 0.9
    # model 不变
    assert data["model"] == "gpt-4o"


@pytest.mark.asyncio
async def test_update_api_key(client, auth_headers, llm_config_payload):
    create_resp = await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    config_id = create_resp.json()["id"]

    resp = await client.put(
        f"/api/llm-configs/{config_id}",
        json={"api_key": "sk-new-key-9999"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    masked = resp.json()["api_key_masked"]
    assert "9999" in masked  # 新 key 的后4位


@pytest.mark.asyncio
async def test_delete_llm_config(client, auth_headers, llm_config_payload):
    create_resp = await client.post("/api/llm-configs", json=llm_config_payload, headers=auth_headers)
    config_id = create_resp.json()["id"]

    resp = await client.delete(f"/api/llm-configs/{config_id}", headers=auth_headers)
    assert resp.status_code == 204

    resp2 = await client.get(f"/api/llm-configs/{config_id}", headers=auth_headers)
    assert resp2.status_code == 404


@pytest.mark.asyncio
async def test_delete_not_found(client, auth_headers):
    resp = await client.delete("/api/llm-configs/nonexistent-id", headers=auth_headers)
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_create_without_api_key(client, auth_headers):
    """不提供 API Key（使用环境变量模式）。"""
    payload = {
        "name": "Env-based Config",
        "provider": "openai",
        "model": "gpt-4o",
        "api_key_env": "OPENAI_API_KEY",
    }
    resp = await client.post("/api/llm-configs", json=payload, headers=auth_headers)
    assert resp.status_code == 201
    data = resp.json()
    assert data["api_key_masked"] is None
    assert data["api_key_env"] == "OPENAI_API_KEY"


@pytest.mark.asyncio
async def test_unauthorized_access(client):
    resp = await client.get("/api/llm-configs")
    assert resp.status_code in (401, 403)
