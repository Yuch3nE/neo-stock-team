# API 工具产品化创建页重构 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 API 工具从“工程师配置台”重构为“参数驱动的产品化创建页”，删除 `body_template` / `response_extract` 与原始 JSON 入口，并保持运行时、YAML、测试链路完整可用。

**Architecture:** 后端以 `input_params / output_params / examples / request_content_type` 替代旧的模板式字段，运行时根据参数位置自动构造 path/query/header/body。前端沿用现有 shadcn/base-nova 视觉语言，重写 API 工具表单的信息架构与交互，右侧增加 sticky 分段导航，参数表单全部由结构化行编辑器承载。

**Tech Stack:** FastAPI, Pydantic, SQLAlchemy, Alembic, LangChain BaseTool, pytest, Next.js App Router, React, TypeScript, React Query, shadcn/ui(base-nova)

---

### Task 1: 先补失败测试，锁定新模型与迁移目标

**Files:**
- Modify: `tests/test_api_tools.py`
- Modify: `tests/test_api_wrapper.py`
- Modify: `tests/test_yaml.py`
- Modify: `tests/test_migrations.py`

- [ ] **Step 1: 在 `tests/test_api_tools.py` 改写 payload 形状，先写失败测试**

```python
@pytest.fixture
def api_tool_payload() -> dict:
    return {
        "name": "景点搜索",
        "description": "按城市查询热门景点",
        "method": "POST",
        "url": "https://api.example.com/attractions/{city}",
        "request_content_type": "application/json",
        "input_params": [
            {
                "name": "city",
                "description": "要查询的城市名称",
                "type": "string",
                "location": "path",
                "required": True,
                "fill_mode": "llm",
            },
            {
                "name": "keyword",
                "description": "景点关键词",
                "type": "string",
                "location": "body",
                "required": False,
                "fill_mode": "llm",
            },
        ],
        "output_params": [
            {
                "name": "attractions",
                "description": "景点列表",
                "type": "array",
                "children": [],
            }
        ],
        "examples": [
            {
                "query": "帮我找杭州西湖周边景点",
                "input_param": "city",
                "value": "杭州",
            }
        ],
        "auth_type": "none",
        "timeout_seconds": 20,
        "is_data_source": True,
        "data_type": "json",
        "is_active": True,
    }
```

Expected: 现有接口会因为缺少新字段或仍依赖旧字段而失败。

- [ ] **Step 2: 在 `tests/test_api_wrapper.py` 写新运行时失败测试**

```python
async def test_test_api_tool_builds_request_from_input_params(monkeypatch):
    tool = make_api_tool(
        method="POST",
        url="https://api.example.com/attractions/{city}",
        request_content_type="application/json",
        input_params=[
            {"name": "city", "type": "string", "location": "path", "required": True, "fill_mode": "llm"},
            {"name": "keyword", "type": "string", "location": "body", "required": False, "fill_mode": "llm"},
            {"name": "page", "type": "integer", "location": "query", "required": False, "fill_mode": "llm"},
        ],
    )
    ...
    assert FakeAsyncClient.last_request["json"] == {"keyword": "西湖"}
    assert FakeAsyncClient.last_request["params"] == {"page": 2}
```

Expected: 现有 `api_wrapper` 仍依赖 `query_params/body_template/response_extract`，测试失败。

- [ ] **Step 3: 在 `tests/test_yaml.py` 和 `tests/test_migrations.py` 改成新结构**

```python
"api_tools": [
    {
        "id": "yaml_attraction_api",
        "name": "search_attractions",
        "description": "查询景点",
        "method": "POST",
        "url": "https://api.example.com/attractions/{city}",
        "request_content_type": "application/json",
        "input_params": [...],
        "output_params": [...],
        "examples": [...],
    }
]
```

```python
for required in [
    "request_content_type",
    "input_params",
    "output_params",
    "examples",
]:
    assert required in column_names

for removed in ["headers", "query_params", "body_template", "params_schema", "response_extract"]:
    assert removed not in column_names
```

Expected: 迁移测试和 YAML 测试失败，说明新结构已被锁定。

- [ ] **Step 4: 运行定向测试确认失败**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run pytest tests/test_api_tools.py tests/test_api_wrapper.py tests/test_yaml.py tests/test_migrations.py -q
```

Expected: FAIL，错误集中在 schema、migration、runtime 仍使用旧字段。

- [ ] **Step 5: 提交测试基线**

```bash
cd /data/lyc/development/neo_stock_team
git add tests/test_api_tools.py tests/test_api_wrapper.py tests/test_yaml.py tests/test_migrations.py
git commit -m "test(api-tools): 锁定产品化工具模型测试"
```

### Task 2: 替换 APITool 后端模型、Schema 与迁移

**Files:**
- Modify: `src/neo_stock_team/models/api_tool.py`
- Modify: `src/neo_stock_team/schemas/api_tool.py`
- Modify: `src/neo_stock_team/schemas/yaml_config.py`
- Create: `alembic/versions/3bf1cbf4d2ce_refactor_api_tools_product_fields.py`
- Modify: `tests/test_api_tools.py`
- Modify: `tests/test_migrations.py`

- [ ] **Step 1: 在 `src/neo_stock_team/schemas/api_tool.py` 定义新的参数类型**

```python
APIToolParamLocation = Literal["path", "query", "body", "header"]
APIToolValueType = Literal["string", "number", "integer", "boolean", "object", "array"]


class APIToolInputParam(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    description: str | None = None
    type: APIToolValueType
    location: APIToolParamLocation
    required: bool = False
    fill_mode: Literal["llm"] = "llm"


class APIToolOutputParam(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    description: str | None = None
    type: APIToolValueType
    children: list["APIToolOutputParam"] = Field(default_factory=list)


class APIToolExample(BaseModel):
    query: str = Field(min_length=1)
    input_param: str = Field(min_length=1, max_length=64)
    value: str = Field(min_length=1)
```

- [ ] **Step 2: 用新字段重写 `APIToolBase / Create / Update / Response`**

```python
class APIToolBase(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    description: str = Field(min_length=1)
    method: APIToolMethod
    url: str = Field(min_length=1)
    request_content_type: Literal["application/json"] = "application/json"
    input_params: list[APIToolInputParam] = Field(default_factory=list)
    output_params: list[APIToolOutputParam] = Field(default_factory=list)
    examples: list[APIToolExample] = Field(default_factory=list)
    auth_type: APIToolAuthType = "none"
    auth_config: dict[str, Any] | None = None
    timeout_seconds: int = Field(default=30, ge=1, le=120)
    is_data_source: bool = False
    data_type: APIToolDataType | None = None
    is_active: bool = True
```

校验逻辑：

```python
@model_validator(mode="after")
def validate_param_layout(self) -> APIToolBase:
    if self.request_content_type != "application/json":
        raise ValueError("当前仅支持 application/json")
    if self.method in {"GET", "DELETE"} and any(p.location == "body" for p in self.input_params):
        raise ValueError("GET/DELETE 方法不能包含 body 参数")
    path_param_names = {p.name for p in self.input_params if p.location == "path"}
    placeholder_names = set(re.findall(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}", self.url))
    if path_param_names != placeholder_names:
        raise ValueError("path 参数必须与 URL 占位符完全一致")
    return self
```

- [ ] **Step 3: 修改 `src/neo_stock_team/models/api_tool.py` 并新增 Alembic 迁移**

```python
request_content_type: Mapped[str] = mapped_column(String(64), nullable=False, default="application/json")
input_params: Mapped[list[dict]] = mapped_column(JSONType, nullable=False, default=list)
output_params: Mapped[list[dict]] = mapped_column(JSONType, nullable=False, default=list)
examples: Mapped[list[dict]] = mapped_column(JSONType, nullable=False, default=list)
```

删除：

```python
headers
query_params
body_template
params_schema
response_extract
```

新迁移脚本骨架：

```python
def upgrade() -> None:
    op.add_column("api_tools", sa.Column("request_content_type", sa.String(length=64), nullable=False, server_default="application/json"))
    op.add_column("api_tools", sa.Column("input_params", JSONType(), nullable=False, server_default="[]"))
    op.add_column("api_tools", sa.Column("output_params", JSONType(), nullable=False, server_default="[]"))
    op.add_column("api_tools", sa.Column("examples", JSONType(), nullable=False, server_default="[]"))
    op.drop_column("api_tools", "headers")
    op.drop_column("api_tools", "query_params")
    op.drop_column("api_tools", "body_template")
    op.drop_column("api_tools", "params_schema")
    op.drop_column("api_tools", "response_extract")


def downgrade() -> None:
    ...
```

- [ ] **Step 4: 同步 YAML schema**

```python
class YAMLAPIToolConfig(BaseModel):
    id: str
    name: str
    description: str
    method: str
    url: str
    request_content_type: str = "application/json"
    input_params: list[dict[str, object]] = Field(default_factory=list)
    output_params: list[dict[str, object]] = Field(default_factory=list)
    examples: list[dict[str, str]] = Field(default_factory=list)
    ...
```

- [ ] **Step 5: 运行后端定向测试确认通过**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run pytest tests/test_api_tools.py tests/test_migrations.py -q
```

Expected: PASS，schema 与 migration 行为符合新结构。

- [ ] **Step 6: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add src/neo_stock_team/models/api_tool.py src/neo_stock_team/schemas/api_tool.py src/neo_stock_team/schemas/yaml_config.py alembic/versions/3bf1cbf4d2ce_refactor_api_tools_product_fields.py tests/test_api_tools.py tests/test_migrations.py
git commit -m "feat(api-tools): 重构工具数据模型"
```

### Task 3: 重写 API CRUD、YAML import/export 与响应序列化

**Files:**
- Modify: `src/neo_stock_team/api/api_tools.py`
- Modify: `src/neo_stock_team/api/config_io.py`
- Modify: `src/neo_stock_team/cli.py`
- Modify: `tests/test_api_tools.py`
- Modify: `tests/test_yaml.py`

- [ ] **Step 1: 更新 `src/neo_stock_team/api/api_tools.py` 的响应转换**

```python
def _to_response(tool) -> APIToolResponse:
    return APIToolResponse(
        id=tool.id,
        name=tool.name,
        description=tool.description,
        method=tool.method,
        url=tool.url,
        request_content_type=tool.request_content_type,
        input_params=tool.input_params or [],
        output_params=tool.output_params or [],
        examples=tool.examples or [],
        auth_type=tool.auth_type or "none",
        auth_config=tool.auth_config,
        timeout_seconds=tool.timeout_seconds,
        is_data_source=tool.is_data_source,
        data_type=tool.data_type,
        ...
    )
```

- [ ] **Step 2: 更新 API 的状态校验逻辑**

```python
def _validate_next_state(current_tool, data: dict) -> None:
    next_method = data.get("method", current_tool.method)
    next_url = data.get("url", current_tool.url)
    next_input_params = data.get("input_params", current_tool.input_params or [])
    next_request_content_type = data.get(
        "request_content_type",
        current_tool.request_content_type,
    )
    APIToolCreate(
        name=data.get("name", current_tool.name),
        description=data.get("description", current_tool.description),
        method=next_method,
        url=next_url,
        request_content_type=next_request_content_type,
        input_params=next_input_params,
        output_params=data.get("output_params", current_tool.output_params or []),
        examples=data.get("examples", current_tool.examples or []),
        auth_type=data.get("auth_type", current_tool.auth_type or "none"),
        auth_config=data.get("auth_config", current_tool.auth_config),
        timeout_seconds=data.get("timeout_seconds", current_tool.timeout_seconds),
        is_data_source=data.get("is_data_source", current_tool.is_data_source),
        data_type=data.get("data_type", current_tool.data_type),
        is_active=data.get("is_active", current_tool.is_active),
    )
```

- [ ] **Step 3: 重写 `src/neo_stock_team/api/config_io.py` 和 `src/neo_stock_team/cli.py` 中 API 工具导入导出**

```python
data = {
    "name": item.name,
    "description": item.description,
    "method": item.method,
    "url": item.url,
    "request_content_type": item.request_content_type,
    "input_params": item.input_params,
    "output_params": item.output_params,
    "examples": item.examples,
    "auth_type": item.auth_type,
    "auth_config": item.auth_config,
    "timeout_seconds": item.timeout_seconds,
    "is_data_source": item.is_data_source,
    "data_type": item.data_type,
    "is_active": item.is_active,
}
```

- [ ] **Step 4: 运行 YAML 与 CRUD 测试**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run pytest tests/test_api_tools.py tests/test_yaml.py -q
```

Expected: PASS，导入导出与 CRUD 接口都使用新字段。

- [ ] **Step 5: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add src/neo_stock_team/api/api_tools.py src/neo_stock_team/api/config_io.py src/neo_stock_team/cli.py tests/test_api_tools.py tests/test_yaml.py
git commit -m "feat(api-tools): 打通新结构的接口与配置导入导出"
```

### Task 4: 重写运行时请求构造与动态工具包装

**Files:**
- Modify: `src/neo_stock_team/tools/api_wrapper.py`
- Modify: `tests/test_api_wrapper.py`

- [ ] **Step 1: 删除模板与 JSONPath 相关函数，新增按位置构造请求的函数**

```python
def _split_request_parts(
    input_params: list[dict[str, Any]],
    args: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, str], dict[str, Any] | None]:
    path_args: dict[str, Any] = {}
    query_args: dict[str, Any] = {}
    header_args: dict[str, str] = {}
    body_args: dict[str, Any] = {}

    for item in input_params:
        name = item["name"]
        if name not in args:
            if item.get("required"):
                raise ValueError(f"缺少必填参数: {name}")
            continue
        value = args[name]
        location = item["location"]
        if location == "path":
            path_args[name] = value
        elif location == "query":
            query_args[name] = value
        elif location == "header":
            header_args[name] = str(value)
        elif location == "body":
            body_args[name] = value

    return path_args, query_args, header_args, body_args or None
```

- [ ] **Step 2: 用新规则重写 `test_api_tool`**

```python
path_args, query_args, header_args, body_args = _split_request_parts(tool.input_params or [], args)
request_url = _render_url_template(tool.url, path_args)
request_headers = {**header_args, **auth_headers}
request_query_params = {**query_args, **auth_query_params}
request_body = body_args if tool.method in {"POST", "PUT"} else None
```

响应处理收敛为：

```python
json_payload = _guess_json_response(response)
response_extracted = json_payload if json_payload is not None else response.text
```

- [ ] **Step 3: 用 `input_params` 动态生成 `args_schema`**

```python
def build_tool_args_schema(tool: APITool) -> type[BaseModel]:
    fields: dict[str, tuple[Any, Any]] = {}
    for item in tool.input_params or []:
        field_type = _param_type_to_python(item["type"])
        default = ... if item.get("required") else None
        fields[item["name"]] = (
            field_type,
            Field(default=default, description=item.get("description")),
        )
    return create_model(f"{tool.name.title()}Args", __base__=BaseModel, **fields)
```

- [ ] **Step 4: 运行运行时测试**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run pytest tests/test_api_wrapper.py -q
```

Expected: PASS，request path/query/header/body 拆分正确，动态工具包装仍返回预期数据。

- [ ] **Step 5: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add src/neo_stock_team/tools/api_wrapper.py tests/test_api_wrapper.py
git commit -m "feat(api-tools): 改为参数驱动的请求构造"
```

### Task 5: 更新前端类型、hooks 与测试弹窗输入模型

**Files:**
- Modify: `frontend/src/types/api.ts`
- Modify: `frontend/src/hooks/use-api-tools.ts`
- Modify: `frontend/src/components/api-tools/api-tool-test-dialog.tsx`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 在 `frontend/src/types/api.ts` 定义新的参数类型**

```ts
export interface APIToolInputParam {
  name: string;
  description?: string | null;
  type: "string" | "number" | "integer" | "boolean" | "object" | "array";
  location: "path" | "query" | "body" | "header";
  required: boolean;
  fill_mode: "llm";
}

export interface APIToolOutputParam {
  name: string;
  description?: string | null;
  type: "string" | "number" | "integer" | "boolean" | "object" | "array";
  children: APIToolOutputParam[];
}

export interface APIToolExample {
  query: string;
  input_param: string;
  value: string;
}
```

- [ ] **Step 2: 更新 `APIToolCreate / Update / Response`**

```ts
export interface APIToolCreate {
  name: string;
  description: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  request_content_type: "application/json";
  input_params: APIToolInputParam[];
  output_params: APIToolOutputParam[];
  examples: APIToolExample[];
  auth_type?: "none" | "bearer" | "api_key" | "basic";
  auth_config?: Record<string, unknown> | null;
  timeout_seconds?: number;
  is_data_source?: boolean;
  data_type?: "table" | "text" | "list" | "json" | null;
  is_active?: boolean;
}
```

- [ ] **Step 3: 让测试弹窗基于 `input_params` 生成表单**

```tsx
const schemaFields = useMemo(
  () =>
    (tool?.input_params ?? []).map((item) => ({
      name: item.name,
      label: item.name,
      description: item.description ?? null,
      type: item.type,
      required: item.required,
    })),
  [tool?.input_params]
);
```

同时删掉所有对 `params_schema` 的依赖。

- [ ] **Step 4: 在 `tests/test_frontend_routes.py` 写源码级断言**

```python
form = Path("frontend/src/components/api-tools/api-tool-form.tsx")
source = form.read_text(encoding="utf-8")

assert "工具信息" in source
assert "输入参数" in source
assert "返回结果" in source
assert "高级配置" in source
assert "body_template" not in source
assert "response_extract" not in source
assert "params_schema" not in source
```

- [ ] **Step 5: 运行前端源码级测试**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run pytest tests/test_frontend_routes.py -q
```

Expected: PASS，静态断言已锁定新 UI 方向。

- [ ] **Step 6: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend/src/types/api.ts frontend/src/hooks/use-api-tools.ts frontend/src/components/api-tools/api-tool-test-dialog.tsx tests/test_frontend_routes.py
git commit -m "feat(frontend): 同步 API 工具新类型与调试输入模型"
```

### Task 6: 用 shadcn 组件重写 API 工具表单

**Files:**
- Modify: `frontend/src/components/api-tools/api-tool-form.tsx`
- Modify: `frontend/src/app/(dashboard)/api-tools/new/page.tsx`
- Modify: `frontend/src/app/(dashboard)/api-tools/[id]/edit/page.tsx`
- Modify: `frontend/src/components/api-tools/api-tool-list.tsx`
- Modify: `tests/test_frontend_routes.py`

- [ ] **Step 1: 重写 `api-tool-form.tsx` 的页面骨架**

```tsx
<form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_240px]">
  <div className="flex flex-col gap-6">
    <Card id="section-basic">...</Card>
    <Card id="section-inputs">...</Card>
    <Card id="section-outputs">...</Card>
    <Card id="section-advanced">...</Card>
    <div className="flex gap-3">...</div>
  </div>

  <Card className="xl:sticky xl:top-8 xl:h-fit">
    <CardHeader>
      <CardTitle className="text-base">配置导航</CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-2">
      <Button type="button" variant="ghost">工具信息</Button>
      <Button type="button" variant="ghost">输入参数</Button>
      <Button type="button" variant="ghost">返回结果</Button>
      <Button type="button" variant="ghost">高级配置</Button>
    </CardContent>
  </Card>
</form>
```

- [ ] **Step 2: 将原始 JSON 输入替换为参数行编辑器**

```tsx
type InputParamDraft = {
  id: string;
  name: string;
  description: string;
  type: APIToolInputParam["type"];
  location: APIToolInputParam["location"];
  required: boolean;
  fillMode: "llm";
};

<FieldGroup>
  {inputParams.map((item) => (
    <div key={item.id} className="grid gap-3 rounded-lg border p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_140px_140px_120px_auto]">
      ...
    </div>
  ))}
</FieldGroup>
```

`output_params` 和 `examples` 同理，全部由结构化行编辑器承载。

- [ ] **Step 3: 调整文案为产品语言**

必须出现的文案：

```tsx
<CardTitle>工具信息</CardTitle>
<CardTitle>输入参数</CardTitle>
<CardTitle>返回结果</CardTitle>
<CardTitle>高级配置</CardTitle>
<FieldLabel>工具说明</FieldLabel>
<FieldLabel>服务地址</FieldLabel>
<FieldLabel>请求方式</FieldLabel>
<FieldLabel>提交格式</FieldLabel>
<Button type="button" variant="outline">添加输入参数</Button>
<Button type="button" variant="outline">添加返回字段</Button>
<Button type="button" variant="outline">新增示例</Button>
```

- [ ] **Step 4: 更新新建页、编辑页和列表页文案**

```tsx
<h1 className="text-2xl font-bold">新建 API 工具</h1>
<p className="text-sm text-muted-foreground">把一个外部接口整理成助手可直接调用的能力。</p>
```

列表页保留现有结构，只更新展示字段和文案，不新增新的视觉系统。

- [ ] **Step 5: 运行前端验证**

Run:

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run lint
npm run type-check
```

Expected: 两条命令均通过。

- [ ] **Step 6: 提交**

```bash
cd /data/lyc/development/neo_stock_team
git add frontend/src/components/api-tools/api-tool-form.tsx frontend/src/app/'(dashboard)'/api-tools/new/page.tsx frontend/src/app/'(dashboard)'/api-tools/'[id]'/edit/page.tsx frontend/src/components/api-tools/api-tool-list.tsx tests/test_frontend_routes.py
git commit -m "feat(frontend): 重构 API 工具产品化创建页"
```

### Task 7: 全量回归验证与收尾

**Files:**
- Modify: `docs/superpowers/plans/2026-04-04-api-tool-product-form-implementation.md`（仅在执行中需要记录偏差时）

- [ ] **Step 1: 运行后端全量测试**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run pytest
```

Expected: 全量通过。

- [ ] **Step 2: 运行后端静态检查**

Run:

```bash
cd /data/lyc/development/neo_stock_team
UV_CACHE_DIR=/tmp/uv-cache uv run ruff check src tests
```

Expected: `All checks passed!`

- [ ] **Step 3: 运行前端静态检查**

Run:

```bash
cd /data/lyc/development/neo_stock_team/frontend
npm run lint
npm run type-check
```

Expected: 两条命令通过。

- [ ] **Step 4: 检查变更范围**

Run:

```bash
cd /data/lyc/development/neo_stock_team
git status --short
git diff --stat
```

Expected: 只包含本功能相关的 API 工具后端、前端、迁移、测试与文档文件；不要混入 `pyproject.toml`、`uv.lock`、`docs/TradingAgents-AShare/`、`skills-lock.json` 等无关脏改动。

- [ ] **Step 5: 汇总提交**

```bash
cd /data/lyc/development/neo_stock_team
git add src/neo_stock_team/models/api_tool.py src/neo_stock_team/schemas/api_tool.py src/neo_stock_team/schemas/yaml_config.py src/neo_stock_team/tools/api_wrapper.py src/neo_stock_team/api/api_tools.py src/neo_stock_team/api/config_io.py src/neo_stock_team/cli.py alembic/versions/3bf1cbf4d2ce_refactor_api_tools_product_fields.py frontend/src/types/api.ts frontend/src/hooks/use-api-tools.ts frontend/src/components/api-tools/api-tool-form.tsx frontend/src/components/api-tools/api-tool-test-dialog.tsx frontend/src/components/api-tools/api-tool-list.tsx frontend/src/app/'(dashboard)'/api-tools/new/page.tsx frontend/src/app/'(dashboard)'/api-tools/'[id]'/edit/page.tsx tests/test_api_tools.py tests/test_api_wrapper.py tests/test_yaml.py tests/test_migrations.py tests/test_frontend_routes.py
git commit -m "feat(api-tools): 重构产品化工具创建流程"
```
