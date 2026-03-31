from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from neo_stock_team.db.session import engine


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    # 启动：engine 已在模块级创建
    yield
    # 关闭：释放数据库连接池
    await engine.dispose()


app = FastAPI(
    title="Neo Stock Team",
    description="面向股票市场分析的 Agent 协作平台",
    version="0.1.0",
    lifespan=lifespan,
)

# CORS（开发环境允许所有源）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
