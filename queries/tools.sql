SELECT tool,
       count(*)::int                                                AS calls,
       round(100.0 * count(*) FILTER (WHERE NOT ok) / count(*), 1)  AS error_pct,
       round(avg(latency_ms))::int                                  AS avg_ms,
       round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int AS p95_ms
FROM agent_events
WHERE ts >= now() - interval '7 days'
GROUP BY tool
ORDER BY calls DESC;
