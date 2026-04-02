from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, field_serializer

APP_TIMEZONE = ZoneInfo("Asia/Shanghai")


def to_app_timezone(value: datetime) -> datetime:
    """将时间统一转换为项目对外返回使用的时区时间。"""

    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(APP_TIMEZONE)


def _convert_datetimes(value: Any) -> Any:
    if isinstance(value, datetime):
        return to_app_timezone(value).isoformat()
    if isinstance(value, dict):
        return {k: _convert_datetimes(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_convert_datetimes(v) for v in value]
    return value


class TimezoneResponseModel(BaseModel):
    """统一将响应中的 datetime 序列化为带时区的本地时间字符串。"""

    model_config = ConfigDict(from_attributes=True)

    @field_serializer("*", when_used="json", check_fields=False)
    def serialize_with_timezone(self, value: Any):
        return _convert_datetimes(value)
