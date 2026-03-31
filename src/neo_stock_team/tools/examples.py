"""示例工具 — 模拟股票数据，用于开发和测试。"""

from __future__ import annotations

import json

from langchain_core.tools import tool

from neo_stock_team.tools.base import data_source_tool
from neo_stock_team.tools.registry import register_tool

_MOCK_STOCKS = {
    "000001": {"name": "平安银行", "industry": "银行", "market_cap": "2800亿", "pe": 5.2},
    "600519": {"name": "贵州茅台", "industry": "白酒", "market_cap": "22000亿", "pe": 28.5},
    "000858": {"name": "五粮液", "industry": "白酒", "market_cap": "5500亿", "pe": 18.3},
}


@tool
def search_stock_info(symbol: str) -> str:
    """搜索股票基本信息，返回名称、行业、市值、PE等。"""
    info = _MOCK_STOCKS.get(symbol)
    if info is None:
        return f"未找到股票 {symbol} 的信息"
    return json.dumps({"symbol": symbol, **info}, ensure_ascii=False)


@data_source_tool(data_type="table", title="财务数据")
def get_financial_data(symbol: str, report_type: str = "annual") -> str:
    """获取股票财务数据，包括营收、净利润、毛利率等关键指标。"""
    info = _MOCK_STOCKS.get(symbol)
    if info is None:
        return f"未找到股票 {symbol} 的财务数据"
    mock_data = {
        "symbol": symbol,
        "name": info["name"],
        "report_type": report_type,
        "data": [
            {"period": "2025", "revenue": "1200亿", "net_profit": "450亿", "gross_margin": "75%"},
            {"period": "2024", "revenue": "1100亿", "net_profit": "420亿", "gross_margin": "74%"},
            {"period": "2023", "revenue": "1050亿", "net_profit": "400亿", "gross_margin": "73%"},
        ],
    }
    return json.dumps(mock_data, ensure_ascii=False)


def register_example_tools() -> None:
    """注册所有示例工具到全局注册表。"""
    register_tool(search_stock_info)
    register_tool(get_financial_data)


# 模块加载时自动注册
register_example_tools()
