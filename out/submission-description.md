**Agent Ops dashboard on Tiger Cloud** — built for the GHW Tiger CLI + MCP challenge.

I created a Tiger Cloud service (`ghw-agent-dash`, TimescaleDB / PostgreSQL 18) with the Tiger CLI and stored 7 days of AI-agent tool-call telemetry in an `agent_events` **hypertable** (7,549 rows, 8 day-sized chunks), plus a **continuous aggregate** `agent_events_hourly` (656 buckets, hourly refresh policy).

Everything was provisioned and loaded through the CLI: `tiger service create`, `tiger db query`. The agent side talks to the database through **Tiger MCP** (`tiger mcp start`, stdio) — I verified the server end to end with a raw MCP client: 21 tools + 11 prompts exposed, and `service_list` / `db_query` calls returning live rows (2,554 `db_query` calls, same number as the chart).

The dashboard itself is generated from `tiger db query -o json` (hourly call volume, error rate and p95 latency straight from the continuous aggregate, top MCP tools, tokens per model, newest tool calls) and from `tiger service metrics series` (real platform CPU / memory / storage). Charts are hand-rolled SVG, no external CDN.

Service `af32qyvz4k` · project `e3m7crpx76` · us-east-1 · console: https://console.cloud.tigerdata.com/projects/e3m7crpx76/services/af32qyvz4k/overview
