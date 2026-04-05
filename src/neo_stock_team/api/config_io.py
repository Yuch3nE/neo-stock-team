import yaml
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from neo_stock_team.api.deps import get_current_user
from neo_stock_team.config import get_settings
from neo_stock_team.db.session import get_session
from neo_stock_team.models.api_tool import APITool
from neo_stock_team.models.collector import Collector
from neo_stock_team.models.mcp_server import MCPServer
from neo_stock_team.models.user import User
from neo_stock_team.repositories import agent as agent_repo
from neo_stock_team.repositories import api_tool as api_tool_repo
from neo_stock_team.repositories import collector as collector_repo
from neo_stock_team.repositories import department as dept_repo
from neo_stock_team.repositories import mcp_server as mcp_repo
from neo_stock_team.repositories import workflow as wf_repo
from neo_stock_team.schemas.yaml_config import YAMLConfig
from neo_stock_team.tools.mcp_manager import encrypt_mcp_payload

router = APIRouter(prefix="/api/config", tags=["config"])


def _validate_exclusive_subset(tool_sources: list[dict] | None, exclusive_tool_sources: list[dict] | None) -> None:
    allowed_set = {repr(item) for item in (tool_sources or [])}
    for item in exclusive_tool_sources or []:
        if repr(item) not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="collectors[*].exclusive_tool_sources 必须是 tool_sources 的子集",
            )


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
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"配置校验失败: {e}")

    if dry_run:
        return {
            "status": "valid",
            "mcp_servers": len(config.mcp_servers or []),
            "api_tools": len(config.api_tools or []),
            "agents": len(config.agents or []),
            "departments": len(config.departments or []),
            "collectors": len(config.collectors or []),
            "workflow": config.workflow is not None,
        }

    created = {
        "mcp_servers": [],
        "api_tools": [],
        "agents": [],
        "departments": [],
        "collectors": [],
        "workflow": None,
    }

    if config.mcp_servers:
        settings = get_settings()
        for item in config.mcp_servers:
            existing = await mcp_repo.get_mcp_server(session, item.id, owner_id=current_user.id)
            data = {
                "name": item.name,
                "description": item.description,
                "transport_type": item.transport_type,
                "uri": item.uri,
                "command": item.command,
                "args_json": item.args,
                "headers_encrypted": encrypt_mcp_payload(item.headers, settings.auth.secret_key),
                "env_encrypted": encrypt_mcp_payload(item.env, settings.auth.secret_key),
                "is_active": item.is_active,
            }
            if existing:
                await mcp_repo.update_mcp_server(session, existing, **data)
                created["mcp_servers"].append({"id": item.id, "action": "updated"})
            else:
                server = MCPServer(id=item.id, owner_id=current_user.id, **data)
                session.add(server)
                await session.commit()
                await session.refresh(server)
                created["mcp_servers"].append({"id": item.id, "action": "created"})

    if config.api_tools:
        for item in config.api_tools:
            existing = await api_tool_repo.get_api_tool(session, item.id, owner_id=current_user.id)
            data = {
                "name": item.name,
                "description": item.description,
                "method": item.method,
                "url": item.url,
                "request_content_type": item.request_content_type,
                "input_params": [param.model_dump() for param in item.input_params],
                "output_params": [param.model_dump() for param in item.output_params],
                "examples": [example.model_dump() for example in item.examples],
                "auth_type": item.auth_type,
                "auth_config": item.auth_config,
                "timeout_seconds": item.timeout_seconds,
                "is_data_source": item.is_data_source,
                "data_type": item.data_type,
                "is_active": item.is_active,
            }
            if existing:
                await api_tool_repo.update_api_tool(session, existing, **data)
                created["api_tools"].append({"id": item.id, "action": "updated"})
            else:
                tool = APITool(id=item.id, owner_id=current_user.id, **data)
                session.add(tool)
                await session.commit()
                await session.refresh(tool)
                created["api_tools"].append({"id": item.id, "action": "created"})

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

    # 导入 Collectors
    if config.collectors:
        for item in config.collectors:
            existing = await collector_repo.get_collector(session, item.id, owner_id=current_user.id)
            data = {
                "name": item.name,
                "description": item.description,
                "guidance_prompt": item.guidance_prompt,
                "model_config_json": item.model.model_dump() if item.model else None,
                "tool_sources_json": [tool.model_dump() for tool in item.tool_sources] if item.tool_sources else None,
                "exclusive_tool_sources_json": (
                    [tool.model_dump() for tool in item.exclusive_tool_sources] if item.exclusive_tool_sources else None
                ),
            }
            _validate_exclusive_subset(data["tool_sources_json"], data["exclusive_tool_sources_json"])
            if existing:
                await collector_repo.update_collector(session, existing, **data)
                created["collectors"].append({"id": item.id, "action": "updated"})
            else:
                collector = Collector(id=item.id, owner_id=current_user.id, **data)
                session.add(collector)
                await session.commit()
                await session.refresh(collector)
                created["collectors"].append({"id": item.id, "action": "created"})

    # 导入 Workflow
    if config.workflow:
        wf_data = {
            "name": config.workflow.name,
            "description": config.workflow.description,
            "collector_id": config.workflow.collector_id,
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
        collector_ids: set[str] = set()
        for step in (wf.steps or []):
            if step.get("agent"):
                agent_ids.add(step["agent"])
            if step.get("department"):
                dept_ids.add(step["department"])
        if wf.collector_id:
            collector_ids.add(wf.collector_id)

        # 导出 Agents
        dept_map = {}
        if dept_ids:
            for did in dept_ids:
                dp = await dept_repo.get_department(session, did, owner_id=owner_id)
                if dp:
                    dept_map[did] = dp
                    agent_ids.update(dp.member_agent_ids or [])
                    if dp.manager_agent_id:
                        agent_ids.add(dp.manager_agent_id)
                    if dp.judge_agent_id:
                        agent_ids.add(dp.judge_agent_id)

        mcp_server_ids: set[str] = set()
        api_tool_ids: set[str] = set()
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
                        for source in ag.tool_sources_json:
                            if source.get("type") == "mcp" and source.get("mcp_server_id"):
                                mcp_server_ids.add(source["mcp_server_id"])
                            if source.get("type") == "api" and source.get("api_tool_id"):
                                api_tool_ids.add(source["api_tool_id"])
                    agents_out.append(entry)
            result["agents"] = agents_out

        if collector_ids:
            collectors_out = []
            for collector_id in collector_ids:
                collector = await collector_repo.get_collector(session, collector_id, owner_id=owner_id)
                if collector is None:
                    continue
                entry: dict = {"id": collector.id, "name": collector.name}
                if collector.description:
                    entry["description"] = collector.description
                if collector.guidance_prompt:
                    entry["guidance_prompt"] = collector.guidance_prompt
                if collector.model_config_json:
                    entry["model"] = collector.model_config_json
                if collector.tool_sources_json:
                    entry["tool_sources"] = collector.tool_sources_json
                    for source in collector.tool_sources_json:
                        if source.get("type") == "mcp" and source.get("mcp_server_id"):
                            mcp_server_ids.add(source["mcp_server_id"])
                        if source.get("type") == "api" and source.get("api_tool_id"):
                            api_tool_ids.add(source["api_tool_id"])
                if collector.exclusive_tool_sources_json:
                    entry["exclusive_tool_sources"] = collector.exclusive_tool_sources_json
                collectors_out.append(entry)
            if collectors_out:
                result["collectors"] = collectors_out

        # 导出 Departments
        if dept_ids:
            depts_out = []
            for did in dept_ids:
                dp = dept_map.get(did) or await dept_repo.get_department(session, did, owner_id=owner_id)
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

        if mcp_server_ids:
            servers_out = []
            for server_id in mcp_server_ids:
                server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
                if server is None:
                    continue
                entry = {
                    "id": server.id,
                    "name": server.name,
                    "transport_type": server.transport_type,
                    "is_active": server.is_active,
                }
                if server.description:
                    entry["description"] = server.description
                if server.uri:
                    entry["uri"] = server.uri
                if server.command:
                    entry["command"] = server.command
                if server.args_json:
                    entry["args"] = server.args_json
                servers_out.append(entry)
            if servers_out:
                result["mcp_servers"] = servers_out

        if api_tool_ids:
            tools_out = []
            for tool_id in api_tool_ids:
                tool = await api_tool_repo.get_api_tool(session, tool_id, owner_id=owner_id)
                if tool is None:
                    continue
                entry = {
                    "id": tool.id,
                    "name": tool.name,
                    "description": tool.description,
                    "method": tool.method,
                    "url": tool.url,
                    "request_content_type": tool.request_content_type,
                    "input_params": tool.input_params or [],
                    "output_params": tool.output_params or [],
                    "examples": tool.examples or [],
                    "auth_type": tool.auth_type or "none",
                    "timeout_seconds": tool.timeout_seconds,
                    "is_data_source": tool.is_data_source,
                    "is_active": tool.is_active,
                }
                if tool.auth_config:
                    entry["auth_config"] = tool.auth_config
                if tool.data_type:
                    entry["data_type"] = tool.data_type
                tools_out.append(entry)
            if tools_out:
                result["api_tools"] = tools_out

        # 导出 Workflow
        result["workflow"] = {
            "name": wf.name,
            "description": wf.description,
            "collector_id": wf.collector_id,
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
            mcp_server_ids = [
                source["mcp_server_id"]
                for source in ag.tool_sources_json
                if source.get("type") == "mcp" and source.get("mcp_server_id")
            ]
            api_tool_ids = [
                source["api_tool_id"]
                for source in ag.tool_sources_json
                if source.get("type") == "api" and source.get("api_tool_id")
            ]
            if mcp_server_ids:
                servers_out = []
                for server_id in mcp_server_ids:
                    server = await mcp_repo.get_mcp_server(session, server_id, owner_id=owner_id)
                    if server is None:
                        continue
                    server_entry = {
                        "id": server.id,
                        "name": server.name,
                        "transport_type": server.transport_type,
                        "is_active": server.is_active,
                    }
                    if server.description:
                        server_entry["description"] = server.description
                    if server.uri:
                        server_entry["uri"] = server.uri
                    if server.command:
                        server_entry["command"] = server.command
                    if server.args_json:
                        server_entry["args"] = server.args_json
                    servers_out.append(server_entry)
                if servers_out:
                    entry["mcp_servers"] = servers_out
            if api_tool_ids:
                tools_out = []
                for tool_id in api_tool_ids:
                    tool = await api_tool_repo.get_api_tool(session, tool_id, owner_id=owner_id)
                    if tool is None:
                        continue
                    tool_entry = {
                        "id": tool.id,
                        "name": tool.name,
                        "description": tool.description,
                        "method": tool.method,
                        "url": tool.url,
                        "request_content_type": tool.request_content_type,
                        "input_params": tool.input_params or [],
                        "output_params": tool.output_params or [],
                        "examples": tool.examples or [],
                        "auth_type": tool.auth_type or "none",
                        "timeout_seconds": tool.timeout_seconds,
                        "is_data_source": tool.is_data_source,
                        "is_active": tool.is_active,
                    }
                    if tool.auth_config:
                        tool_entry["auth_config"] = tool.auth_config
                    if tool.data_type:
                        tool_entry["data_type"] = tool.data_type
                    tools_out.append(tool_entry)
                if tools_out:
                    entry["api_tools"] = tools_out
        yaml_str = yaml.dump(entry, allow_unicode=True, default_flow_style=False, sort_keys=False)
        from fastapi.responses import Response

        return Response(content=yaml_str, media_type="application/x-yaml")

    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="scope 必须为 workflow 或 agent")
