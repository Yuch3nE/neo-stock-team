# API 工具产品化创建页重构设计

## 1. 背景

当前 `API 工具` 创建页已经具备完整的工程能力，但交互模型仍然偏向“工程师配置台”：

- 用户需要直接编辑 `params_schema` JSON
- 用户需要理解 `body_template`
- 用户需要理解 `response_extract`
- 请求头、查询参数以整块 JSON 文本形式录入

这种设计虽然灵活，但认知负担过高，不符合当前产品目标。用户已经明确要求将工具创建界面收敛到图片中的信息架构，强调：

- 按“工具信息 / 输入参数 / 输出参数 / 高级配置”组织
- 文案更产品化，降低工程术语暴露
- 不改现有 UI 风格
- 组件优先使用 `shadcn/ui`，不到万不得已不自创

因此，本次改造的核心不是新增能力，而是将现有底层能力改写成面向产品的参数驱动式配置体验。

## 2. 目标

### 2.1 产品目标

- 让普通用户无需理解 JSON Schema、JSONPath、请求体模板，也能完成 API 工具配置
- 创建页的信息架构与图片一致，降低学习成本
- 保留认证、数据源等高级能力，但把它们放到更合理的位置

### 2.2 工程目标

- 删除已确认不再需要的字段与逻辑：`body_template`、`response_extract`
- 用结构化参数定义替代原始 JSON 文本录入
- 保持运行时 API 调用能力、Agent 工具接入能力、YAML import/export 能力完整
- 前后端使用同一套产品语义，避免 UI 只是“包皮换壳”

## 3. 非目标

- 不引入 OpenAPI 自动导入
- 不支持除 `application/json` 外的复杂请求体格式
- 不在本轮做通用“接口调试工作台”
- 不更改现有整体视觉风格、主题、品牌色
- 不为了实现该页面去引入新的前端状态管理框架

## 4. 用户确认后的边界

用户已明确确认以下收敛策略：

### 4.1 直接删除

- `body_template`
- `response_extract`

### 4.2 从 UI 中移除原始入口

- `params_schema` 文本框
- `headers` JSON 文本框
- `query_params` JSON 文本框

### 4.3 保留高级能力，但不占主流程

- `auth_type`
- `auth_config`
- `timeout_seconds`
- `is_data_source`
- `data_type`
- `is_active`

这意味着系统能力边界仍在，但主流程必须围绕“参数定义”展开。

## 5. 产品信息架构

创建页统一拆成四个 section：

1. `工具信息`
2. `输入参数`
3. `返回结果`
4. `高级配置`

页面布局采用：

- 左侧主表单区
- 右侧 `sticky` 分段导航区

右侧导航职责：

- 显示四个 section 名称
- 点击后滚动定位
- 显示当前所在 section 的高亮状态

## 6. 数据模型调整

### 6.1 数据库存储字段

保留：

- `id`
- `name`
- `description`
- `method`
- `url`
- `auth_type`
- `auth_config`
- `timeout_seconds`
- `is_data_source`
- `data_type`
- `last_tested_at`
- `last_test_success`
- `is_active`
- `owner_id`
- `created_at`
- `updated_at`

新增：

- `request_content_type`
- `input_params`
- `output_params`
- `examples`

删除：

- `headers`
- `query_params`
- `body_template`
- `params_schema`
- `response_extract`

### 6.2 新字段语义

#### `request_content_type`

- 当前仅支持 `application/json`
- 在 UI 中显示为“提交格式”
- 用于明确请求体构造规则，避免未来继续出现模板字符串式 body 拼接

#### `input_params`

存储结构化的输入参数数组。每个参数包含：

- `name`
- `description`
- `type`
- `location`
- `required`
- `fill_mode`

其中：

- `location` ∈ `path | query | body | header`
- `fill_mode` 当前固定为 `llm`，但仍保留字段，便于未来扩展

#### `output_params`

存储结构化的返回字段数组。每个字段包含：

- `name`
- `description`
- `type`
- `children`（仅 `object` 类型使用）

#### `examples`

存储 few-shot 示例数组。每条示例包含：

- `query`
- `input_param`
- `value`

## 7. 运行时规则

### 7.1 请求构造

请求构造完全由 `input_params` 决定：

- `path` 参数：替换 URL 中同名 `{param}`
- `query` 参数：拼到查询字符串
- `header` 参数：写入请求头
- `body` 参数：自动聚合为 JSON object 作为请求体

### 7.2 方法约束

- `GET` / `DELETE` 不允许存在 `body` 参数
- `POST` / `PUT` 允许 `body` 参数

### 7.3 URL 约束

- `path` 类型参数必须能在 URL 中找到同名占位符
- URL 中存在的占位符必须在 `input_params` 中有对应 `path` 参数

### 7.4 响应处理

不再对响应做表达式裁剪：

- 如果响应是 JSON，直接返回解析后的 JSON
- 如果响应不是 JSON，直接返回原始文本

`output_params` 只用于：

- 创建页的人类可读配置
- 测试页更友好的结构说明
- 帮助模型理解工具返回内容

它不参与底层响应提取。

## 8. 创建页交互设计

### 8.1 工具信息

字段：

- `工具名称`
- `工具说明`
- `服务地址`
- `接口路径`
- `请求方式`
- `提交格式`

交互规则：

- `服务地址` 和 `接口路径` 前端合成为最终 `url`
- `提交格式` 当前固定 `application/json`
- `请求方式` 为 `GET` / `DELETE` 时，不出现任何“请求体模板”相关概念

### 8.2 输入参数

以参数行编辑器形式展示，每行字段为：

- `参数名称`
- `参数说明`
- `类型`
- `传入位置`
- `是否必填`
- `填写方式`

产品规则：

- 支持新增/删除
- 当 `传入位置=path` 时，必须匹配接口路径占位符
- 当 `请求方式=GET|DELETE` 时，不能选择 `body`
- `header` 参数替代原来的请求头 JSON 文本配置
- 不再让用户感知 `params_schema`

### 8.3 返回结果

以返回字段行编辑器展示，每行字段为：

- `字段名称`
- `字段说明`
- `类型`

规则：

- `object` 类型可递归添加子字段
- `array` 当前只允许描述元素类型，不做复杂 schema 编辑器
- 这部分是“给人看的结构说明”，不是机器提取表达式

### 8.4 高级配置

内容保留，但改为产品化组织：

- `示例`
- `认证设置`
- `结果用途`
- `其他设置`

其中：

#### 示例

字段：

- `用户提问`
- `对应参数`
- `示例值`

#### 认证设置

字段：

- `认证方式`
- 认证相关环境变量名和元数据

#### 结果用途

字段：

- `是否作为数据源`
- `结果类型`

#### 其他设置

字段：

- `超时时间`
- `创建后立即启用`

## 9. 文案规范

创建页必须去工程师化，不再直接出现下列文案：

- `params_schema`
- `body_template`
- `response_extract`
- `auth_type`
- `data_type`

替换后的文案要求：

- `工具描述` → `工具说明`
- `目标 URL` → `服务地址`
- `HTTP 方法` → `请求方式`
- `auth_type` → `认证方式`
- `data_type` → `结果类型`
- `启用此 API 工具` → `创建后立即启用`

辅助说明采用产品语言，例如：

- `工具说明`：告诉助手这个工具能做什么，什么时候该调用
- `输入参数`：告诉系统调用这个接口时需要哪些信息
- `返回结果`：告诉助手这个接口会返回哪些关键结果
- `高级配置`：这些设置不是必填，只有特殊接口才需要

## 10. shadcn 组件约束

本次页面改造只允许优先使用现有 `shadcn/ui` 组件组合实现：

- `Card`
- `CardHeader`
- `CardTitle`
- `CardDescription`
- `CardContent`
- `FieldGroup`
- `Field`
- `FieldLabel`
- `FieldDescription`
- `Input`
- `Textarea`
- `Select`
- `Checkbox`
- `Button`
- `Badge`
- `Separator`
- `ScrollArea`
- `AlertDialog`
- `Empty`

限制：

- 不新增自定义基础输入组件
- 不手写新的 table-like primitive
- 参数区使用 `Field` 组合实现“行编辑器”
- 样式仅用于布局，不允许重新定义组件语义颜色

## 11. 迁移策略

本次改造需要正式迁移历史数据。

### 11.1 数据迁移原则

- 删除旧字段：`headers`、`query_params`、`body_template`、`params_schema`、`response_extract`
- 新增新字段：`request_content_type`、`input_params`、`output_params`、`examples`

### 11.2 历史数据转换

对已存在的 API 工具进行有限可靠迁移：

- `params_schema.properties` + `required` → 转换为 `input_params`
- `headers` → 转换为固定 `header` 参数，标记为非必填说明型参数，或迁移失败时保留为空数组并要求人工补全
- `query_params` → 转换为固定 `query` 参数，或迁移失败时保留为空数组并要求人工补全
- `body_template`、`response_extract` 直接丢弃
- `output_params`、`examples` 默认为空数组
- `request_content_type` 默认 `application/json`

迁移目标是“安全、可解释、可编辑”，而不是无条件自动推导所有复杂历史配置。

## 12. 测试要求

### 12.1 后端

- Schema 校验
  - `GET/DELETE` 禁止 `body` 参数
  - `path` 参数必须匹配 URL 占位符
  - `request_content_type` 仅允许 `application/json`
- API CRUD 测试
  - 新字段创建、读取、更新、删除
- 运行时测试
  - path/query/header/body 四类参数构造正确
  - JSON 响应和文本响应都能正确返回
- YAML 测试
  - `api_tools` import/export 新结构往返一致
- 迁移测试
  - 新字段创建成功、旧字段删除成功、历史数据基本可迁移

### 12.2 前端

- 创建页 section 渲染正确
- 输入参数行编辑器可新增/删除/校验
- 返回字段可新增/删除/嵌套子字段
- 高级配置可编辑
- 编辑页回填正确
- 测试弹窗使用新结构渲染参数输入表单

## 13. 风险与决策

### 13.1 主要风险

- 历史 API 工具可能依赖 `body_template` 的复杂嵌套请求体
- 删除 `response_extract` 后，部分工具返回值会比之前更大
- 历史 `headers/query_params` 自动迁移无法 100% 准确表达意图

### 13.2 本轮决策

- 优先产品语义统一，不保留双轨配置
- 不做旧字段兼容 UI
- 不以隐藏字段方式偷留旧能力
- 如果历史工具无法可靠迁移，允许迁移后要求用户补全，而不是引入兜底模板机制

## 14. 结论

本次改造的本质，是把 API 工具从“可运行但难配置”的工程能力，收敛成“普通用户可理解、可维护、可扩展”的产品能力。

落地标准只有一条：

- 用户不需要知道 JSON Schema、JSONPath、请求体模板，也能完成一条可运行的 API 工具配置。
