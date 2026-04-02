import json

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


class JSONType(sa.types.TypeDecorator):
    """PG 用 JSONB，SQLite 用 JSON（TEXT 底层）。"""

    impl = sa.types.JSON
    cache_ok = True

    def load_dialect_impl(self, dialect: sa.engine.Dialect) -> sa.types.TypeEngine:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(JSONB)
        return dialect.type_descriptor(sa.types.JSON())


def json_serializer(value: object) -> str:
    """统一 JSON 序列化策略，保留中文原文。"""

    return json.dumps(value, ensure_ascii=False)
