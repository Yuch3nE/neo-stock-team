"""M2.2 — 示例股票工具（Mock 数据）。

使用 response_format="content_and_artifact" 模式：
- 返回 tuple[str, dict]：第一项是给 LLM 看的文本摘要，第二项是 DataAttachment 格式 dict。
- 框架通过检查 ToolMessage.artifact 自动收集为 data_attachment。
"""

import uuid

from langchain_core.tools import tool


@tool(response_format="content_and_artifact")
def search_stock_info(symbol: str) -> tuple[str, dict]:
    """搜索股票基本信息，返回公司名称、行业、市值等基础数据。"""
    data = {
        "000001": {"name": "平安银行", "industry": "银行", "market_cap": "2800亿", "pe_ratio": 8.5},
        "600519": {"name": "贵州茅台", "industry": "白酒", "market_cap": "21000亿", "pe_ratio": 30.2},
        "000858": {"name": "五粮液", "industry": "白酒", "market_cap": "5500亿", "pe_ratio": 20.1},
    }
    info = data.get(symbol, {"name": "未知", "industry": "未知", "market_cap": "N/A", "pe_ratio": 0})

    summary = f"{info['name']}（{symbol}）：{info['industry']}行业，市值 {info['market_cap']}，PE {info['pe_ratio']}"
    artifact = {
        "id": str(uuid.uuid4()),
        "type": "json",
        "title": f"{info['name']}基本信息",
        "content": str(info),
    }
    return summary, artifact


@tool(response_format="content_and_artifact")
def get_financial_data(symbol: str, metric: str = "revenue") -> tuple[str, dict]:
    """获取股票财务指标数据，支持 revenue（营收）、profit（净利润）、roe 等指标。"""
    financial_db = {
        "000001": {
            "revenue": [("2024Q1", "450亿"), ("2024Q2", "480亿"), ("2024Q3", "460亿"), ("2024Q4", "500亿")],
            "profit": [("2024Q1", "120亿"), ("2024Q2", "135亿"), ("2024Q3", "125亿"), ("2024Q4", "140亿")],
            "roe": "12.5%",
        },
        "600519": {
            "revenue": [("2024Q1", "420亿"), ("2024Q2", "380亿"), ("2024Q3", "410亿"), ("2024Q4", "450亿")],
            "profit": [("2024Q1", "210亿"), ("2024Q2", "190亿"), ("2024Q3", "200亿"), ("2024Q4", "230亿")],
            "roe": "35.8%",
        },
    }
    stock_data = financial_db.get(symbol, {})
    metric_data = stock_data.get(metric, "暂无数据")

    if isinstance(metric_data, list):
        lines = [f"  {q}: {v}" for q, v in metric_data]
        summary = f"{symbol} 近四季度{metric}:\n" + "\n".join(lines)
        content = str(metric_data)
    else:
        summary = f"{symbol} {metric}: {metric_data}"
        content = str(metric_data)

    artifact = {
        "id": str(uuid.uuid4()),
        "type": "table" if isinstance(metric_data, list) else "text",
        "title": f"{symbol} {metric}数据",
        "content": content,
    }
    return summary, artifact
