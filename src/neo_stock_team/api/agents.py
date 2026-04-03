import json
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.config import get_settings
from neo_stock_team.db.session import get_session
from neo_stock_team.engine.llm import (
    generate_guidance_copilot_response,
    stream_guidance_copilot_response_events,
)
from neo_stock_team.models.user import User
from neo_stock_team.repositories import agent as agent_repo
from neo_stock_team.repositories import llm_config as llm_repo
from neo_stock_team.schemas.agent import (
    AgentCreate,
    AgentResponse,
    AgentUpdate,
    GuidanceCopilotRequest,
    GuidanceCopilotResponse,
)
from neo_stock_team.utils.crypto import decrypt_api_key

router = APIRouter(prefix="/api/agents", tags=["agents"])
logger = logging.getLogger(__name__)


def _format_sse(event_type: str, data: dict) -> str:
    payload = json.dumps(data, ensure_ascii=False, default=str)
    return f"event: {event_type}\ndata: {payload}\n\n"


@router.post("", response_model=AgentResponse, status_code=status.HTTP_201_CREATED)
async def create(
    body: AgentCreate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    data = body.model_dump()
    # 序列化嵌套 Pydantic 模型为 dict/list 以存入 JSONType 列
    if data.get("model_config_json") is not None:
        data["model_config_json"] = body.model_config_json.model_dump()
    if data.get("tool_sources_json") is not None:
        data["tool_sources_json"] = [ts.model_dump() for ts in body.tool_sources_json]
    return await agent_repo.create_agent(session, owner_id=current_user.id, **data)


@router.get("", response_model=list[AgentResponse])
async def list_all(
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    return await agent_repo.list_agents(session, owner_id=owner_id)


@router.get("/{agent_id}", response_model=AgentResponse)
async def get_one(
    agent_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    agent = await agent_repo.get_agent(session, agent_id, owner_id=owner_id)
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent 不存在")
    return agent


@router.put("/{agent_id}", response_model=AgentResponse)
async def update(
    agent_id: str,
    body: AgentUpdate,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    agent = await agent_repo.get_agent(session, agent_id, owner_id=owner_id)
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent 不存在")
    data = body.model_dump(exclude_unset=True)
    if "model_config_json" in data and data["model_config_json"] is not None:
        data["model_config_json"] = body.model_config_json.model_dump()
    if "tool_sources_json" in data and data["tool_sources_json"] is not None:
        data["tool_sources_json"] = [ts.model_dump() for ts in body.tool_sources_json]
    return await agent_repo.update_agent(session, agent, **data)


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(
    agent_id: str,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    agent = await agent_repo.get_agent(session, agent_id, owner_id=owner_id)
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent 不存在")
    await agent_repo.delete_agent(session, agent)


@router.post("/guidance-copilot/respond", response_model=GuidanceCopilotResponse)
async def guidance_copilot_respond(
    body: GuidanceCopilotRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    config = await llm_repo.get_llm_config(session, body.copilot_llm_config_id, owner_id=owner_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Copilot 模型配置不存在")

    api_key = None
    if config.api_key_encrypted:
        settings = get_settings()
        try:
            api_key = decrypt_api_key(config.api_key_encrypted, settings.auth.secret_key)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Copilot 模型 API Key 解密失败",
            ) from exc

    result = await generate_guidance_copilot_response(
        provider=config.provider,
        model=config.model,
        base_url=config.base_url,
        api_key=api_key,
        api_key_env=config.api_key_env,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        extra_params=config.extra_params,
        reasoning=config.reasoning,
        agent_context=body.agent_context.model_dump(),
        messages=[message.model_dump() for message in body.messages],
        mode=body.mode,
    )
    return GuidanceCopilotResponse(**result)


@router.post("/guidance-copilot/stream")
async def guidance_copilot_stream(
    body: GuidanceCopilotRequest,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id
    config = await llm_repo.get_llm_config(session, body.copilot_llm_config_id, owner_id=owner_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Copilot 模型配置不存在")

    api_key = None
    if config.api_key_encrypted:
        settings = get_settings()
        try:
            api_key = decrypt_api_key(config.api_key_encrypted, settings.auth.secret_key)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Copilot 模型 API Key 解密失败",
            ) from exc

    async def _event_generator():
        try:
            async for event in stream_guidance_copilot_response_events(
                provider=config.provider,
                model=config.model,
                base_url=config.base_url,
                api_key=api_key,
                api_key_env=config.api_key_env,
                temperature=config.temperature,
                max_tokens=config.max_tokens,
                extra_params=config.extra_params,
                reasoning=config.reasoning,
                agent_context=body.agent_context.model_dump(),
                messages=[message.model_dump() for message in body.messages],
                mode=body.mode,
            ):
                yield _format_sse(event["event"], event["data"])
        except Exception as exc:
            logger.exception("guidance copilot stream failed")
            yield _format_sse("error", {"detail": str(exc)})

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
