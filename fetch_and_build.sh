#!/usr/bin/env bash
# Pull every dashboard query out of Tiger Cloud as JSON, then build the page.
set -euo pipefail

cd "$(dirname "$0")"
export PATH="$PWD/bin:$PATH"
export PGPASSWORD="$(cat "$PWD/config/.db_password" 2>/dev/null || true)"

SERVICE="${SERVICE:-ghw-agent-dash}"
CONFIG_DIR="${CONFIG_DIR:-$PWD/config}"
mkdir -p out/data

for q in summary hourly tools models agents recent; do
  printf '  -> %-9s ' "$q"
  tiger db query "$SERVICE" -f "queries/$q.sql" -o json \
        --config-dir "$CONFIG_DIR" --analytics=false > "out/data/$q.json"
  printf '%s bytes\n' "$(wc -c < "out/data/$q.json" | tr -d ' ')"
done

# platform metrics from Tiger Cloud (the same data the MCP
# `service_metrics_series` tool exposes) -> service-health strip
for m in cpu_usage_millicores cpu_total_millicores memory_usage_bytes memory_total_bytes disk_usage_bytes; do
  tiger service metrics series "$SERVICE" --metric "timescale_cloud_system_$m" \
        --bucket-seconds 60 -o json --config-dir "$CONFIG_DIR" --analytics=false \
        > "out/data/metric_$m.json"
done

python3 build.py
echo "built: out/dashboard.html"
