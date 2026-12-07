-- ============================================================================
-- Continuous aggregate over the hypertable (materialized WITH DATA, then
-- kept fresh hourly by a policy).
-- ============================================================================
-- Continuous aggregate: hourly rollup per agent, kept fresh by a policy.
DROP MATERIALIZED VIEW IF EXISTS agent_events_hourly;

CREATE MATERIALIZED VIEW agent_events_hourly
WITH (timescaledb.continuous) AS
SELECT time_bucket(interval '1 hour', ts) AS bucket,
       agent,
       count(*)                            AS calls,
       count(*) FILTER (WHERE NOT ok)      AS errors,
       avg(latency_ms)::numeric(10, 1)     AS avg_latency_ms,
       sum(tokens_in)                      AS tokens_in,
       sum(tokens_out)                     AS tokens_out
FROM agent_events
GROUP BY bucket, agent
WITH DATA;

SELECT add_continuous_aggregate_policy('agent_events_hourly',
           start_offset      => interval '3 days',
           end_offset        => interval '1 hour',
           schedule_interval => interval '1 hour',
           if_not_exists     => true);
