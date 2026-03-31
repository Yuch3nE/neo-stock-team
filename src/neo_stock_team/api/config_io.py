import yaml
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.db.session import get_session
from neo_stock_team.models.user import User
from neo_stock_team.repositories import agent as agent_repo
from neo_stock_team.repositories import department as dept_repo
from neo_stock_team.repositories import workflow as wf_repo
from neo_stock_team.schemas.yaml_config import YAMLConfig

router = APIRouter(prefix="/api/config", tags=["config"])


@router.post("/import")
async def import_config(
    file: UploadFile,
    dry_run: bool = False,
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    try:
        raw = yaml.safe_load(content)
    except yaml.YAMLError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"YAML 解析失败: {e}")

    try:
        config = YAMLConfig.model_validate(raw)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"配置校验失败: {e}")

    if dry_run:
        return {
            "status": "valid",
            "agents": len(config.agents or []),
            "departments": len(config.departments or []),
            "workflow": config.workflow is not None,
        }

    created = {"agents": [], "departments": [], "workflow": None}

    # 导入 Agents
    if config.agents:
        for ag in config.agents:
            existing = await agent_repo.get_agent(session, ag.id, owner_id=current_user.id)
            data = {
                "name": ag.name,
                "role_description": ag.role_description,
                "system_prompt": ag.system_prompt,
                "guidance_prompt": ag.guidance_prompt,
                "model_config_json": ag.model.model_dump() if ag.model else None,
                "tool_sources_json": [ts.model_dump() for ts in ag.tool_sources] if ag.tool_sources else None,
            }
            if existing:
                await agent_repo.update_agent(session, existing, **data)
                created["agents"].append({"id": ag.id, "action": "updated"})
            else:
                from neo_stock_team.models.agent import Agent

                agent = Agent(id=ag.id, owner_id=current_user.id, **data)
                session.add(agent)
                await session.commit()
                await session.refresh(agent)
                created["agents"].append({"id": ag.id, "action": "created"})

    # 导入 Departments
    if config.departments:
        for dp in config.departments:
            existing = await dept_repo.get_department(session, dp.id, owner_id=current_user.id)
            data = {
                "name": dp.name,
                "work_mode": dp.work_mode,
                "objective": dp.objective,
                "member_agent_ids": dp.members,
                "manager_agent_id": dp.manager,
                "judge_agent_id": dp.judge,
                "debate_rounds": dp.debate_rounds,
            }
            if existing:
                await dept_repo.update_department(session, existing, **data)
                created["departments"].append({"id": dp.id, "action": "updated"})
            else:
                from neo_stock_team.models.department import Department

                dept = Department(id=dp.id, owner_id=current_user.id, **data)
                session.add(dept)
                await session.commit()
                await session.refresh(dept)
                created["departments"].append({"id": dp.id, "action": "created"})

    # 导入 Workflow
    if config.workflow:
        wf_data = {
            "name": config.workflow.name,
            "description": config.workflow.description,
            "steps": [s.model_dump() for s in config.workflow.steps],
        }
        # YAML 中 workflow 无 id，自动创建
        wf = await wf_repo.create_workflow(session, owner_id=current_user.id, **wf_data)
        created["workflow"] = {"id": wf.id, "action": "created"}

    return created


@router.get("/export")
async def export_config(
    scope: str = "workflow",
    id: str = "",
    session: AsyncSession = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    owner_id = None if current_user.role == "admin" else current_user.id

    if scope == "workflow":
        wf = await wf_repo.get_workflow(session, id, owner_id=owner_id)
        if wf is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow 不存在")

        result: dict = {"version": "1"}

        # 收集关联 Agent 和 Department ids
        agent_ids: set[str] = set()
        dept_ids: set[str] = set()
        for step in (wf.steps or []):
            if step.get("agent"):
                agent_ids.add(step["agent"])
            if step.get("department"):
                dept_ids.add(step["department"])

        # 导出 Agents
        if agent_ids:
            agents_out = []
            for aid in agent_ids:
                ag = await agent_repo.get_agent(session, aid, owner_id=owner_id)
                if ag:
                    entry: dict = {"id": ag.id, "name": ag.name}
                    if ag.role_description:
                        entry["role_description"] = ag.role_description
                    if ag.system_prompt:
                        entry["system_prompt"] = ag.system_prompt
                    if ag.guidance_prompt:
                        entry["guidance_prompt"] = ag.guidance_prompt
                    if ag.model_config_json:
                        entry["model"] = ag.model_config_json
                    if ag.tool_sources_json:
                        entry["tool_sources"] = ag.tool_sources_json
                    agents_out.append(entry)
            result["agents"] = agents_out

        # 导出 Departments
        if dept_ids:
            depts_out = []
            for did in dept_ids:
                dp = await dept_repo.get_department(session, did, owner_id=owner_id)
                if dp:
                    entry = {
                        "id": dp.id,
                        "name": dp.name,
                        "work_mode": dp.work_mode,
                        "members": dp.member_agent_ids,
                    }
                    if dp.objective:
                        entry["objective"] = dp.objective
                    if dp.manager_agent_id:
                        entry["manager"] = dp.manager_agent_id
                    if dp.judge_agent_id:
                        entry["judge"] = dp.judge_agent_id
                    if dp.debate_rounds:
                        entry["debate_rounds"] = dp.debate_rounds
                    depts_out.append(entry)
            result["departments"] = depts_out

        # 导出 Workflow
        result["workflow"] = {
            "name": wf.name,
            "description": wf.description,
            "steps": wf.steps,
        }

        yaml_str = yaml.dump(result, allow_unicode=True, default_flow_style=False, sort_keys=False)
        from fastapi.responses import Response

        return Response(content=yaml_str, media_type="application/x-yaml")

    elif scope == "agent":
        ag = await agent_repo.get_agent(session, id, owner_id=owner_id)
        if ag is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent 不存在")
        entry: dict = {"version": "1", "agents": [{"id": ag.id, "name": ag.name}]}
        if ag.role_description:
            entry["agents"][0]["role_description"] = ag.role_description
        if ag.system_prompt:
            entry["agents"][0]["system_prompt"] = ag.system_prompt
        if ag.model_config_json:
            entry["agents"][0]["model"] = ag.model_config_json
        if ag.tool_sources_json:
            entry["agents"][0]["tool_sources"] = ag.tool_sources_json
        yaml_str = yaml.dump(entry, allow_unicode=True, default_flow_style=False, sort_keys=False)
        from fastapi.responses import Response

        return Response(content=yaml_str, media_type="application/x-yaml")

    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="scope 必须为 workflow 或 agent")
