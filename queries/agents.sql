SELECT agent,
       count(*)::int                                               AS calls,
       round(avg(latency_ms))::int                                 AS avg_ms,
       round(100.0 * count(*) FILTER (WHERE NOT ok) / count(*), 1) AS error_pct
FROM agent_events
WHERE ts >= now() - interval '7 days'
GROUP BY agent
ORDER BY calls DESC;
