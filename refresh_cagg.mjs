// Refresh the continuous aggregate outside of a transaction block.
// (tiger db query wraps statements in a transaction, and TimescaleDB refuses
//  CALL refresh_continuous_aggregate() / CREATE ... WITH DATA inside one.)
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const password = readFileSync(path.join(ROOT, "config", ".db_password"), "utf8").trim();

const client = new pg.Client({
  host: "af32qyvz4k.e3m7crpx76.tsdb.cloud.timescale.com",
  port: 36081,
  user: "tsdbadmin",
  password,
  database: "tsdb",
  ssl: { rejectUnauthorized: false },
});

await client.connect();
const t0 = Date.now();
await client.query("CALL refresh_continuous_aggregate('agent_events_hourly', NULL, NULL)");
console.log(`refreshed agent_events_hourly in ${Date.now() - t0} ms`);

const { rows } = await client.query(`
  SELECT count(*)::int              AS buckets,
         sum(calls)::int            AS calls,
         sum(errors)::int           AS errors,
         pg_size_pretty(hypertable_size('agent_events')) AS hypertable_size
  FROM agent_events_hourly`);
console.log(rows[0]);
await client.end();
