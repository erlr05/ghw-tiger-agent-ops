# GHW Open Source Week · Tiger Cloud × Tiger CLI/MCP 挑战

挑战页：<https://www.mlh.com/challenges/01a2416b-8e2c-a4d3-9905-2989569ea7db>
要求：把 Tiger Cloud 接进 AI agent（Tiger CLI + Tiger MCP），**提交一张 dashboard 截图**。

**提交状态：已提交 ✅**（2026-12-08，挑战页显示 `CHALLENGE SUBMITTED`）
— 提交内容：`out/dashboard.png` + 1263 字描述 + 技术标签
`postgresql / mcp / timescaledb / node.js / javascript`，证据见
`out/evidence/mlh-8-submitted.png`。

这个目录是完整跑通的产物：真的 Tiger Cloud service、真的 hypertable、真的通过
MCP 取数，不是占位图。

- 截图：`out/dashboard.png`（3000×2305，2x retina）
- 可交互页面：`out/dashboard.html`（数据已内联，双击就能开）
- MCP 会话证据：`out/evidence/mcp-session.txt`
- 提交回执截图：`out/evidence/mlh-8-submitted.png`

## 已经建好的云资源

| 项 | 值 |
| --- | --- |
| Service | `ghw-agent-dash` |
| Service ID | `af32qyvz4k` |
| Project | `e3m7crpx76` · us-east-1 · DEV |
| 引擎 | TimescaleDB / PostgreSQL 18.7，shared 规格 |
| Console | <https://console.cloud.tigerdata.com/projects/e3m7crpx76/services/af32qyvz4k/overview> |
| 数据 | `agent_events` hypertable，7,549 行 / 7 天 / 2.8 MB，按天分 chunk |
| 连续聚合 | `agent_events_hourly`，656 个 bucket，带 hourly refresh policy |

登录身份：`tiger auth login --headless`（OAuth device flow），凭据存在本目录
`config/`（用 `--config-dir` 隔离，没动系统 `~/.config/tiger`）。

## 目录结构

| 路径 | 作用 |
| --- | --- |
| `bin/tiger` | Tiger CLI v0.30.0，官方安装脚本装进本目录 |
| `config/` | CLI 配置 + OAuth 凭据 + `.db_password`（DB 口令，600） |
| `sql/schema.sql` | 建表 + `create_hypertable()` + 索引 |
| `sql/seed.sql` | 灌 7 天 agent 遥测：昼夜负载曲线、加权工具/模型分布、一次错误尖峰，`hashtext()` 可复现 |
| `sql/cagg.sql` | 连续聚合视图 + `add_continuous_aggregate_policy()` |
| `refresh_cagg.mjs` | 用 node-postgres 在事务外物化聚合（见下方"坑"） |
| `queries/*.sql` | 仪表盘 6 条查询（小时序列直接读连续聚合） |
| `fetch_and_build.sh` | `tiger db query -o json` 拉数 + `tiger service metrics series` 拉平台指标 → 生成 HTML |
| `build.py` | 把 JSON 摊平、算服务健康度、注入模板 |
| `web/index.template.html` | 仪表盘模板，手写 SVG 图表，零 CDN 依赖 |
| `mcp_client.mjs` | 零依赖 MCP stdio 客户端：握手 → `tools/list` → `tools/call` |
| `crop_png.py` | 截图裁掉底部空背景（Chrome 会把 body 渐变铺满画布，按亮度找内容底边） |

## 复现步骤

```bash
cd tiger-challenge
export PATH="$PWD/bin:$PATH"
CFG="$PWD/config"

# 1) 安装 + 登录（OAuth device flow，终端给验证码，浏览器输入）
curl -fsSL https://cli.tigerdata.com | INSTALL_DIR="$PWD/bin" sh
tiger auth login --headless --config-dir "$CFG"

# 2) 建免费服务
tiger service create --name ghw-agent-dash --cpu shared --config-dir "$CFG"

# 3) 数据库口令（本机 keychain 不可用，所以走 PGPASSWORD）
PASS=$(openssl rand -hex 16); echo "$PASS" > config/.db_password; chmod 600 config/.db_password
tiger service update-password ghw-agent-dash --new-password "$PASS" \
      --password-storage none --config-dir "$CFG"
export PGPASSWORD="$PASS"

# 4) schema -> 7 天数据 -> 连续聚合（顺序不能反：聚合要建在有数据之后才 WITH DATA）
tiger db query ghw-agent-dash -f sql/schema.sql --config-dir "$CFG"
tiger db query ghw-agent-dash -f sql/seed.sql   --config-dir "$CFG"
tiger db query ghw-agent-dash -f sql/cagg.sql   --config-dir "$CFG"
node refresh_cagg.mjs

# 5) 拉数 + 生成仪表盘
./fetch_and_build.sh

# 6) 截图（Chrome 需要文件沙箱之外的权限，否则它自己的 sandbox 起不来）
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
  --hide-scrollbars --force-device-scale-factor=2 --user-data-dir="$PWD/chrome-profile" \
  --window-size=1500,1400 --screenshot="$PWD/out/dashboard-raw.png" \
  "file://$PWD/out/dashboard.html"
python3 crop_png.py out/dashboard-raw.png out/dashboard.png 100

# 7) 验证 MCP 这条路（agent 侧真正做的事）
node mcp_client.mjs --query "SELECT tool, count(*) FROM agent_events GROUP BY tool"
```

## 踩到的两个坑（顺手记一下）

1. **`WITH DATA` / `refresh_continuous_aggregate` 不能在事务里跑。**
   `tiger db query` 把整份 SQL 包在一个隐式事务里，所以
   `CREATE MATERIALIZED VIEW ... WITH DATA` 和 `CALL refresh_continuous_aggregate(...)`
   都会被 TimescaleDB 拒绝（SQLSTATE 25001）。解法：cagg 用 `WITH NO DATA` 建，
   再用 `refresh_cagg.mjs`（node-postgres，自动提交，不在事务里）物化。
2. **`create_hypertable()` 会自己建时间索引** `agent_events_ts_idx`，
   再手写同名 `CREATE INDEX` 会撞车，所以 schema 里改成 `IF NOT EXISTS` 并只建
   `(tool, ts)`、`(agent, ts)` 两个。

## 和"接入 AI agent"的关系

Tiger MCP 编译在 Tiger CLI 二进制里，`tiger mcp start` 走 stdio，暴露 **21 个 tool +
11 个 prompt**：`db_query`、`db_schema`、`service_create/list/fork`、
`service_metrics_series`、`search_docs`、`view_skill`，以及
`design-postgres-tables`、`find-hypertable-candidates`、`setup-timescaledb-hypertables`
这类 prompt（内置 skill + 官方文档检索）。

- 接到你自己的 agent 只要一条命令：
  ```bash
  tiger mcp install claude-code     # 或 cursor / vscode；不带参数是交互式
  ```
  手写配置就是 `command: "tiger"`、`args: ["mcp", "start"]`。
- `mcp_client.mjs` 是脱离客户端的独立验证：直接 JSON-RPC over stdio 握手，调
  `service_list` 和 `db_query`，返回的 `db_query` 数字（2,554 次调用）和仪表盘上的
  条形图完全一致 —— 说明截图背后的取数链路真的是 MCP。

## 提交时怎么写

挑战页 → `Submit your project`，传 `out/dashboard.png`，描述可以贴这段：

> **Agent Ops dashboard on Tiger Cloud.** I created a TimescaleDB service
> (`ghw-agent-dash`) with the Tiger CLI and stored 7 days of AI-agent tool-call
> telemetry in an `agent_events` hypertable (7,549 rows, day-sized chunks) plus a
> continuous aggregate `agent_events_hourly` with an hourly refresh policy.
> Everything was provisioned and loaded through the CLI (`tiger service create`,
> `tiger db query`), and the agent talks to the database through **Tiger MCP** —
> I verified the stdio server end to end (21 tools exposed; `service_list` and
> `db_query` calls in the transcript). The dashboard queries the service with
> `tiger db query -o json`, pulls platform metrics with
> `tiger service metrics series`, and renders hourly call volume, error rate,
> p95 latency from the continuous aggregate, top MCP tools, token usage per
> model, and the newest tool calls.
>
> Repo: https://github.com/erlr05/ghw-tiger-agent-ops

截图里的证据点：服务名/ID、项目 ID、真实行数 7,549、聚合来源
`agent_events_hourly`、平台指标（CPU/Memory/Storage 来自
`service.metrics`）、底部 5 个 MCP tool 名。

## 仓库

已推送到 <https://github.com/erlr05/ghw-tiger-agent-ops>（public）。

`.gitignore` 排掉了 `config/`（Tiger OAuth 凭据 + DB 口令）、`bin/`、
`node_modules/`、`out/data/`，仓库里没有密钥。

推送用的是一个一次性 classic token（只勾 `repo` scope），用完立刻在
Settings → Developer settings → Tokens 里删掉了，`origin` 也改回不含 token 的
干净 URL，`.git/config` 里没有残留。

## 注意

- `config/` 已被 `.gitignore` 排除：真实 DB 口令和 Tiger OAuth 凭据都不会进仓库。
- 免费 service 别忘了一直开着也没成本，但 `tiger service stop ghw-agent-dash` 可以停掉。
