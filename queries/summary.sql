SELECT count(*)::int                                                        AS calls,
       count(DISTINCT tool)::int                                            AS tools,
       round(100.0 * count(*) FILTER (WHERE ok) / count(*), 1)              AS success_pct,
       round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int AS p95_ms,
       round(avg(latency_ms))::int                                          AS avg_ms,
       (sum(tokens_in) + sum(tokens_out))::bigint                           AS tokens,
       sum(tokens_in)::bigint                                               AS tokens_in,
       sum(tokens_out)::bigint                                              AS tokens_out,
       count(*) FILTER (WHERE NOT ok)::int                                  AS failures
FROM agent_events
WHERE ts >= now() - interval '7 days';
