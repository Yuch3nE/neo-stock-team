import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from neo_stock_team.api.agents import router as agents_router
from neo_stock_team.api.api_tools import router as api_tools_router
from neo_stock_team.api.auth import router as auth_router
from neo_stock_team.api.collectors import router as collectors_router
from neo_stock_team.api.config_io import router as config_io_router
from neo_stock_team.api.departments import router as departments_router
from neo_stock_team.api.llm_configs import router as llm_configs_router
from neo_stock_team.api.mcp_servers import router as mcp_servers_router
from neo_stock_team.api.results import router as results_router
from neo_stock_team.api.runs import router as runs_router
from neo_stock_team.api.streams import router as streams_router
from neo_stock_team.api.workflows import router as workflows_router
from neo_stock_team.db.session import async_session_factory, engine
from neo_stock_team.repositories.run import list_interrupted_runs, update_run_status

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    # 启动：将遗留的 running/pending 运行标记为 interrupted（服务重启中断恢复）
    try:
        async with async_session_factory() as session:
            stale_runs = await list_interrupted_runs(session)
            for run in stale_runs:
                await update_run_status(session, run, status="interrupted", ended_at=datetime.now(UTC))
            if stale_runs:
                logger.warning("lifespan: marked %d stale run(s) as interrupted", len(stale_runs))
    except Exception:
        logger.exception("lifespan: failed to mark stale runs as interrupted")

    yield

    # 关闭：释放数据库连接池
    await engine.dispose()


app = FastAPI(
    title="Neo Stock Team",
    description="面向股票市场分析的 Agent 协作平台",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS（开发环境允许所有源，使用 Bearer token 认证无需 credentials）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


# 路由挂载（runs/streams 须在 workflows 之前，避免 /runs 被 /{workflow_id} 捕获）
app.include_router(auth_router)
app.include_router(agents_router)
app.include_router(api_tools_router)
app.include_router(collectors_router)
app.include_router(config_io_router)
app.include_router(departments_router)
app.include_router(llm_configs_router)
app.include_router(mcp_servers_router)
app.include_router(runs_router)
app.include_router(results_router)
app.include_router(streams_router)
app.include_router(workflows_router)
