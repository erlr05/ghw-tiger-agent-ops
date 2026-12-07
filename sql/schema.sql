-- ============================================================================
-- GHW Open Source Week · Tiger CLI + MCP challenge
-- Schema: agent telemetry stored in Tiger Cloud (TimescaleDB)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS timescaledb;

DROP MATERIALIZED VIEW IF EXISTS agent_events_hourly;
DROP TABLE IF EXISTS agent_events;

-- One row per AI-agent tool call.
CREATE TABLE agent_events (
    ts          timestamptz  NOT NULL,
    run_id      uuid         NOT NULL,
    agent       text         NOT NULL,
    tool        text         NOT NULL,
    model       text         NOT NULL,
    latency_ms  integer      NOT NULL,
    tokens_in   integer      NOT NULL,
    tokens_out  integer      NOT NULL,
    ok          boolean      NOT NULL,
    error_kind  text
);

-- Turn the plain table into a hypertable partitioned by time.
SELECT create_hypertable('agent_events', 'ts',
                         chunk_time_interval => interval '1 day',
                         if_not_exists => true);

-- create_hypertable() already builds the time index (agent_events_ts_idx)
CREATE INDEX IF NOT EXISTS agent_events_tool_ts_idx  ON agent_events (tool, ts DESC);
CREATE INDEX IF NOT EXISTS agent_events_agent_ts_idx ON agent_events (agent, ts DESC);
