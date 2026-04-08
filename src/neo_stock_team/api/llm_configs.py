from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.config import get_settings
from neo_stock_team.db.session import get_session
from neo_stock_team.engine.llm import test_llm_connectivity
from neo_stock_team.models.user import User
from neo_stock_team.repositories import llm_config as llm_repo
from neo_stock_team.schemas.llm_config import (
    LLMConfigCreate,
    LLMConfigResponse,
    LLMConfigUpdate,
    LLMTestRequest,
    LLMTestResult,
)
from neo_stock_team.utils.crypto import decrypt_api_key, encrypt_api_key, mask_api_key

router = APIRouter(prefix="/api/llm-configs", tags=["llm-configs"])


def _to_response(config) -> LLMConfigResponse:
    """将 ORM 对象转为响应模型，API Key 脱敏。"""
    settings = get_settings()
    masked = None
    if config.api_key_encrypted:
        try:
            plain = decrypt_api_key(config.api_key_encrypted, settings.auth.secret_key)
            masked = mask_api_key(plain)
        except Exception:
            masked = "****"
    return LLMConfigResponse(
        id=config.id,
        name=config.name,
        provider=config.provider,
        model=config.model,
        base_url=config.base_url,
        api_key_masked=masked,
        api_key_env=config.api_key_env,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        extra_params=config.extra_params,
        reasoning=config.reasoning,
        is_active=config.is_active,
        is_default=config.is_default,
        owner_id=config.owner_id,
        created_at=config.created_at,
        updated_at=config.updated_at,
    )


@router.post("", response_model=LLMConfigResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: LLMConfigCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    settings = get_settings()
    data = body.model_dump(exclude={"api_key"})
    if body.api_key:
        data["api_key_encrypted"] = encrypt_api_key(body.api_key, settings.auth.secret_key)
    config = await llm_repo.create_llm_config(session, owner_id=current_user.id, **data)
    return _to_response(config)


@router.get("", response_model=list[LLMConfigResponse])
async def list_all(
    provider: str | None = Query(default=None),
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    configs = await llm_repo.list_llm_configs(session, owner_id=owner_id, provider=provider)
    return [_to_response(c) for c in configs]


@router.get("/{config_id}", response_model=LLMConfigResponse)
async def get_one(
    config_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    config = await llm_repo.get_llm_config(session, config_id, owner_id=owner_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="LLM 配置不存在")
    return _to_response(config)


@router.put("/{config_id}", response_model=LLMConfigResponse)
async def update(
    config_id: str,
    body: LLMConfigUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    config = await llm_repo.get_llm_config(session, config_id, owner_id=owner_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="LLM 配置不存在")
    data = body.model_dump(exclude_unset=True, exclude={"api_key"})
    if body.api_key is not None:
        settings = get_settings()
        data["api_key_encrypted"] = encrypt_api_key(body.api_key, settings.auth.secret_key)
    config = await llm_repo.update_llm_config(session, config, **data)
    return _to_response(config)


@router.delete("/{config_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    config_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    config = await llm_repo.get_llm_config(session, config_id, owner_id=owner_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="LLM 配置不存在")
    # 引用检查
    referencing = await llm_repo.find_agents_referencing_llm_config(session, config_id)
    if referencing:
        names = [a.name for a in referencing[:5]]
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"该 LLM 配置被 {len(referencing)} 个 Agent 引用（{', '.join(names)}），无法删除",
        )
    await llm_repo.delete_llm_config(session, config)


@router.post("/{config_id}/set-default", response_model=LLMConfigResponse)
async def set_default(
    config_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    config = await llm_repo.set_as_default_llm_config(session, config_id, current_user.id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="LLM 配置不存在")
    return _to_response(config)


@router.post("/{config_id}/test", response_model=LLMTestResult)
async def test_config(
    config_id: str,
    body: LLMTestRequest | None = None,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    config = await llm_repo.get_llm_config(session, config_id, owner_id=owner_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="LLM 配置不存在")

    # 解密 API Key
    settings = get_settings()
    api_key = None
    if config.api_key_encrypted:
        try:
            api_key = decrypt_api_key(config.api_key_encrypted, settings.auth.secret_key)
        except Exception:
            return LLMTestResult(success=False, error_type="DecryptionError", error_message="API Key 解密失败")

    prompt = body.prompt if body else "hi"
    result = await test_llm_connectivity(
        provider=config.provider,
        model=config.model,
        base_url=config.base_url,
        api_key=api_key,
        api_key_env=config.api_key_env,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        extra_params=config.extra_params,
        prompt=prompt,
    )
    return LLMTestResult(**result)
