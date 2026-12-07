SELECT model,
       sum(tokens_in)::bigint  AS tokens_in,
       sum(tokens_out)::bigint AS tokens_out,
       count(*)::int           AS calls
FROM agent_events
WHERE ts >= now() - interval '7 days'
GROUP BY model
ORDER BY tokens_in DESC;
