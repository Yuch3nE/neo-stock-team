from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


# 导入所有模型确保 metadata 注册（Alembic autogenerate 需要）
from neo_stock_team.models.agent import Agent  # noqa: E402, F401
from neo_stock_team.models.api_tool import APITool  # noqa: E402, F401
from neo_stock_team.models.collector import Collector  # noqa: E402, F401
from neo_stock_team.models.department import Department  # noqa: E402, F401
from neo_stock_team.models.llm_config import LLMConfig  # noqa: E402, F401
from neo_stock_team.models.mcp_server import MCPServer  # noqa: E402, F401
from neo_stock_team.models.observability import ObservabilityEvent  # noqa: E402, F401
from neo_stock_team.models.result import ResultDoc  # noqa: E402, F401
from neo_stock_team.models.run import StepRun, WorkflowRun  # noqa: E402, F401
from neo_stock_team.models.user import User  # noqa: E402, F401
from neo_stock_team.models.workflow import Workflow  # noqa: E402, F401
