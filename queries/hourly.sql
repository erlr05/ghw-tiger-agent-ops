-- read straight from the continuous aggregate, not the raw hypertable
SELECT bucket,
       sum(calls)::int                                      AS calls,
       sum(errors)::int                                     AS errors,
       round(sum(avg_latency_ms * calls) / sum(calls))::int AS avg_ms
FROM agent_events_hourly
WHERE bucket >= now() - interval '48 hours'
  AND bucket <  date_trunc('hour', now())
GROUP BY bucket
ORDER BY bucket;
