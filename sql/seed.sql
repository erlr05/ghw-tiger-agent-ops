-- ============================================================================
-- Demo data: 7 days of AI-agent tool-call telemetry with a diurnal load curve,
-- weighted tool/agent/model mix, and one error burst to make the dashboard
-- interesting. Deterministic via hashtext() so reruns look the same.
-- ============================================================================

INSERT INTO agent_events (ts, run_id, agent, tool, model,
                          latency_ms, tokens_in, tokens_out, ok, error_kind)
WITH grid AS (
    SELECT g AS ts,
           abs(hashtext(g::text || 'load'))  % 100  AS h_load,
           abs(hashtext(g::text || 'tool'))  % 100  AS h_tool,
           abs(hashtext(g::text || 'agent')) % 100  AS h_agent,
           abs(hashtext(g::text || 'model')) % 100  AS h_model,
           abs(hashtext(g::text || 'lat'))   % 1000 AS h_lat,
           abs(hashtext(g::text || 'tok'))   % 1000 AS h_tok,
           abs(hashtext(g::text || 'err'))   % 1000 AS h_err
    FROM generate_series(now() - interval '7 days', now(), interval '45 seconds') AS g
),
kept AS (
    -- diurnal load curve: busy during the day, quiet overnight
    SELECT *
    FROM grid
    WHERE h_load < CASE
              WHEN extract(hour FROM ts) BETWEEN 9  AND 21 THEN 82
              WHEN extract(hour FROM ts) BETWEEN 22 AND 23 THEN 45
              ELSE 20
          END
)
SELECT ts,
       md5(ts::text || h_tool::text)::uuid                       AS run_id,
       CASE WHEN h_agent < 45 THEN 'dsh-lead'
            WHEN h_agent < 70 THEN 'claude-code'
            WHEN h_agent < 90 THEN 'cursor-agent'
            ELSE 'ghw-bot' END                                   AS agent,
       CASE WHEN h_tool < 34 THEN 'db_query'
            WHEN h_tool < 52 THEN 'service_list'
            WHEN h_tool < 66 THEN 'search_docs'
            WHEN h_tool < 78 THEN 'db_schema'
            WHEN h_tool < 87 THEN 'view_skill'
            WHEN h_tool < 94 THEN 'service_metrics_series'
            WHEN h_tool < 98 THEN 'get_context'
            ELSE 'service_create' END                            AS tool,
       CASE WHEN h_model < 40 THEN 'deepseek-v3.2'
            WHEN h_model < 70 THEN 'claude-sonnet-4.5'
            WHEN h_model < 90 THEN 'gpt-5.1-codex'
            ELSE 'qwen3-coder' END                               AS model,
       90 + h_lat
         + CASE WHEN h_tool < 34 THEN 520
                WHEN h_tool < 94 AND h_tool >= 87 THEN 380
                WHEN h_tool < 52 THEN 120
                ELSE 0 END                                       AS latency_ms,
       380 + (h_tok * 3)                                          AS tokens_in,
       60  + (h_tok / 2)                                         AS tokens_out,
       NOT (h_err < CASE WHEN ts BETWEEN now() - interval '30 hours'
                                  AND now() - interval '29 hours' THEN 260
                         ELSE 42 END)                             AS ok,
       CASE WHEN h_err < CASE WHEN ts BETWEEN now() - interval '30 hours'
                                    AND now() - interval '29 hours' THEN 260
                              ELSE 42 END
            THEN (ARRAY['timeout', 'conn_reset', 'rate_limit', 'bad_sql'])[1 + (h_err % 4)]
       END                                                        AS error_kind
FROM kept;


ANALYZE agent_events;
