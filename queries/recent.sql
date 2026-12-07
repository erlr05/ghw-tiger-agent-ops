SELECT to_char(ts, 'YYYY-MM-DD HH24:MI:SS') AS ts, agent, tool, model, latency_ms, ok, error_kind
FROM agent_events
ORDER BY ts DESC
LIMIT 9;
