"""Neo Stock Team CLI 入口。"""

import argparse
import sys


def main() -> None:
    parser = argparse.ArgumentParser(prog="neo-stock-team", description="Neo Stock Team CLI")
    sub = parser.add_subparsers(dest="command")

    # import 子命令（M1.12 实现）
    import_parser = sub.add_parser("import", help="导入 YAML 配置到数据库")
    import_parser.add_argument("file", help="YAML 配置文件路径")

    # export 子命令（M1.12 实现）
    export_parser = sub.add_parser("export", help="从数据库导出 YAML 配置")
    export_parser.add_argument("--workflow", required=True, help="Workflow ID")
    export_parser.add_argument("--output", "-o", help="输出文件路径")

    args = parser.parse_args()

    if args.command is None:
        parser.print_help()
        sys.exit(0)

    if args.command == "import":
        _handle_import(args.file)
    elif args.command == "export":
        _handle_export(args.workflow, args.output)


def _handle_import(file_path: str) -> None:
    import asyncio
    import pathlib

    import yaml

    from neo_stock_team.schemas.yaml_config import YAMLConfig

    path = pathlib.Path(file_path)
    if not path.exists():
        print(f"文件不存在: {file_path}")
        sys.exit(1)

    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    try:
        config = YAMLConfig.model_validate(raw)
    except Exception as e:
        print(f"配置校验失败: {e}")
        sys.exit(1)

    async def _run() -> None:
        from sqlalchemy import select

        from neo_stock_team.db.session import async_session_factory
        from neo_stock_team.models.agent import Agent
        from neo_stock_team.models.api_tool import APITool
        from neo_stock_team.models.department import Department
        from neo_stock_team.models.mcp_server import MCPServer
        from neo_stock_team.models.user import User

        async with async_session_factory() as session:
            # 获取第一个 admin 用户作为 owner
            result = await session.execute(select(User).where(User.role == "admin").limit(1))
            owner = result.scalar_one_or_none()
            if owner is None:
                print("数据库中没有 admin 用户，请先通过 API 注册")
                return

            if config.mcp_servers:
                for item in config.mcp_servers:
                    server = MCPServer(
                        id=item.id,
                        name=item.name,
                        description=item.description,
                        transport_type=item.transport_type,
                        uri=item.uri,
                        command=item.command,
                        args_json=item.args,
                        is_active=item.is_active,
                        owner_id=owner.id,
                    )
                    await session.merge(server)
                print(f"导入 {len(config.mcp_servers)} 个 MCP 服务")

            if config.api_tools:
                for item in config.api_tools:
                    tool = APITool(
                        id=item.id,
                        name=item.name,
                        description=item.description,
                        method=item.method,
                        url=item.url,
                        headers=item.headers,
                        query_params=item.query_params,
                        body_template=item.body_template,
                        params_schema=item.params_schema,
                        response_extract=item.response_extract,
                        auth_type=item.auth_type,
                        auth_config=item.auth_config,
                        timeout_seconds=item.timeout_seconds,
                        is_data_source=item.is_data_source,
                        data_type=item.data_type,
                        is_active=item.is_active,
                        owner_id=owner.id,
                    )
                    await session.merge(tool)
                print(f"导入 {len(config.api_tools)} 个 API 工具")

            if config.agents:
                for ag in config.agents:
                    agent = Agent(
                        id=ag.id,
                        name=ag.name,
                        role_description=ag.role_description,
                        system_prompt=ag.system_prompt,
                        guidance_prompt=ag.guidance_prompt,
                        model_config_json=ag.model.model_dump() if ag.model else None,
                        tool_sources_json=[ts.model_dump() for ts in ag.tool_sources] if ag.tool_sources else None,
                        owner_id=owner.id,
                    )
                    await session.merge(agent)
                print(f"导入 {len(config.agents)} 个 Agent")

            if config.departments:
                for dp in config.departments:
                    dept = Department(
                        id=dp.id,
                        name=dp.name,
                        work_mode=dp.work_mode,
                        objective=dp.objective,
                        member_agent_ids=dp.members,
                        manager_agent_id=dp.manager,
                        judge_agent_id=dp.judge,
                        debate_rounds=dp.debate_rounds,
                        owner_id=owner.id,
                    )
                    await session.merge(dept)
                print(f"导入 {len(config.departments)} 个 Department")

            if config.workflow:
                from neo_stock_team.models.workflow import Workflow

                wf = Workflow(
                    name=config.workflow.name,
                    description=config.workflow.description,
                    steps=[s.model_dump() for s in config.workflow.steps],
                    owner_id=owner.id,
                )
                session.add(wf)
                print(f"导入 Workflow: {config.workflow.name}")

            await session.commit()
            print("导入完成")

    asyncio.run(_run())


def _handle_export(workflow_id: str, output: str | None) -> None:
    import asyncio

    import yaml

    async def _run() -> None:
        from neo_stock_team.db.session import async_session_factory
        from neo_stock_team.models.workflow import Workflow
        from neo_stock_team.repositories import agent as agent_repo
        from neo_stock_team.repositories import api_tool as api_tool_repo
        from neo_stock_team.repositories import department as dept_repo
        from neo_stock_team.repositories import mcp_server as mcp_repo

        async with async_session_factory() as session:
            wf = await session.get(Workflow, workflow_id)
            if wf is None:
                print(f"Workflow 不存在: {workflow_id}")
                return

            result: dict = {"version": "1"}

            agent_ids: set[str] = set()
            dept_ids: set[str] = set()
            for step in wf.steps or []:
                if step.get("agent"):
                    agent_ids.add(step["agent"])
                if step.get("department"):
                    dept_ids.add(step["department"])

            mcp_server_ids: set[str] = set()
            api_tool_ids: set[str] = set()
            if agent_ids:
                agents_out = []
                for aid in agent_ids:
                    ag = await agent_repo.get_agent(session, aid)
                    if ag:
                        entry: dict = {"id": ag.id, "name": ag.name}
                        if ag.role_description:
                            entry["role_description"] = ag.role_description
                        if ag.system_prompt:
                            entry["system_prompt"] = ag.system_prompt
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

            if dept_ids:
                depts_out = []
                for did in dept_ids:
                    dp = await dept_repo.get_department(session, did)
                    if dp:
                        depts_out.append({
                            "id": dp.id,
                            "name": dp.name,
                            "work_mode": dp.work_mode,
                            "members": dp.member_agent_ids,
                            **({"objective": dp.objective} if dp.objective else {}),
                            **({"manager": dp.manager_agent_id} if dp.manager_agent_id else {}),
                        })
                result["departments"] = depts_out

            if mcp_server_ids:
                servers_out = []
                for server_id in mcp_server_ids:
                    server = await mcp_repo.get_mcp_server(session, server_id)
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
                    tool = await api_tool_repo.get_api_tool(session, tool_id)
                    if tool is None:
                        continue
                    entry = {
                        "id": tool.id,
                        "name": tool.name,
                        "description": tool.description,
                        "method": tool.method,
                        "url": tool.url,
                        "params_schema": tool.params_schema,
                        "auth_type": tool.auth_type or "none",
                        "timeout_seconds": tool.timeout_seconds,
                        "is_data_source": tool.is_data_source,
                        "is_active": tool.is_active,
                    }
                    if tool.headers:
                        entry["headers"] = tool.headers
                    if tool.query_params:
                        entry["query_params"] = tool.query_params
                    if tool.body_template:
                        entry["body_template"] = tool.body_template
                    if tool.response_extract:
                        entry["response_extract"] = tool.response_extract
                    if tool.auth_config:
                        entry["auth_config"] = tool.auth_config
                    if tool.data_type:
                        entry["data_type"] = tool.data_type
                    tools_out.append(entry)
                if tools_out:
                    result["api_tools"] = tools_out

            result["workflow"] = {
                "name": wf.name,
                "description": wf.description,
                "steps": wf.steps,
            }

            yaml_str = yaml.dump(result, allow_unicode=True, default_flow_style=False, sort_keys=False)
            if output:
                import pathlib

                pathlib.Path(output).write_text(yaml_str, encoding="utf-8")
                print(f"已导出到 {output}")
            else:
                print(yaml_str)

    asyncio.run(_run())


if __name__ == "__main__":
    main()
