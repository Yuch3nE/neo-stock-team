from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.models.agent import Agent
from neo_stock_team.models.llm_config import LLMConfig


async def list_llm_configs(
    session: AsyncSession, owner_id: str | None = None, *, provider: str | None = None
) -> list[LLMConfig]:
    stmt = select(LLMConfig).order_by(LLMConfig.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(LLMConfig.owner_id == owner_id)
    if provider is not None:
        stmt = stmt.where(LLMConfig.provider == provider)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_llm_config(session: AsyncSession, config_id: str, owner_id: str | None = None) -> LLMConfig | None:
    stmt = select(LLMConfig).where(LLMConfig.id == config_id)
    if owner_id is not None:
        stmt = stmt.where(LLMConfig.owner_id == owner_id)
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def create_llm_config(session: AsyncSession, *, owner_id: str, **kwargs) -> LLMConfig:
    config = LLMConfig(owner_id=owner_id, **kwargs)
    session.add(config)
    await session.commit()
    await session.refresh(config)
    return config


async def update_llm_config(session: AsyncSession, config: LLMConfig, **kwargs) -> LLMConfig:
    for key, value in kwargs.items():
        setattr(config, key, value)
    await session.commit()
    await session.refresh(config)
    return config


async def delete_llm_config(session: AsyncSession, config: LLMConfig) -> None:
    await session.delete(config)
    await session.commit()


async def get_default_llm_config(session: AsyncSession, owner_id: str) -> LLMConfig | None:
    """返回用户设置的全局默认 LLM 配置，若无则返回 None。"""
    stmt = (
        select(LLMConfig)
        .where(LLMConfig.owner_id == owner_id, LLMConfig.is_default.is_(True), LLMConfig.is_active.is_(True))
        .limit(1)
    )
    result = await session.execute(stmt)
    return result.scalar_one_or_none()


async def set_as_default_llm_config(session: AsyncSession, config_id: str, owner_id: str) -> LLMConfig | None:
    """将指定配置设为默认，同时将同用户其他配置的 is_default 置为 False。"""
    # 先取消当前默认
    all_configs = await list_llm_configs(session, owner_id=owner_id)
    for cfg in all_configs:
        if cfg.is_default:
            cfg.is_default = False
    # 设置新的默认
    target = await get_llm_config(session, config_id, owner_id=owner_id)
    if target is None:
        await session.commit()
        return None
    target.is_default = True
    await session.commit()
    await session.refresh(target)
    return target


async def find_agents_referencing_llm_config(session: AsyncSession, config_id: str) -> list[Agent]:
    """查找引用了指定 LLM 配置的 Agent 列表（用于删除前校验）。"""
    stmt = select(Agent)
    result = await session.execute(stmt)
    agents = result.scalars().all()
    referencing = []
    for agent in agents:
        mc = agent.model_config_json
        if isinstance(mc, dict) and mc.get("llm_config_id") == config_id:
            referencing.append(agent)
    return referencing
