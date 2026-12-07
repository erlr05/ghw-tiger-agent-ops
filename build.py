#!/usr/bin/env python3
"""Assemble the Agent Ops dashboard: `tiger db query -o json` output + HTML template.

`tiger db query -o json` returns {result_sets:[{columns:[{name,type}], rows:[[...]]}]},
so we flatten it into row dicts and keep numeric columns numeric for the charts.
"""
import json
import pathlib
import re
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).parent
DATA_DIR = ROOT / "out" / "data"

NUMERIC = {"int2", "int4", "int8", "numeric", "float4", "float8"}
TS = {"timestamptz", "timestamp", "timestampz", "date"}


def to_iso(val):
    """'2026-12-05 18:00:00+00' (libpq style) -> ISO-8601 with a real offset."""
    s = str(val).strip()
    for candidate in (s, re.sub(r"([+-]\d{2})$", r"\g<1>00", s),
                      re.sub(r"([+-]\d{2}):(\d{2})$", r"\1\2", s)):
        for fmt in ("%Y-%m-%d %H:%M:%S%z", "%Y-%m-%dT%H:%M:%S%z",
                    "%Y-%m-%d %H:%M:%S.%f%z", "%Y-%m-%dT%H:%M:%S.%f%z"):
            try:
                return datetime.strptime(candidate, fmt).isoformat()
            except ValueError:
                continue
    return s


def flatten(payload):
    """{result_sets:[...]} -> [ {col: value}, ... ] with real numbers/bools."""
    if isinstance(payload, list):
        return payload
    rs = payload["result_sets"][0]
    cols, rows = rs["columns"], rs["rows"]
    out = []
    for row in rows:
        rec = {}
        for col, val in zip(cols, row):
            name, typ = col["name"], col["type"]
            if val is None:
                rec[name] = None
            elif typ in NUMERIC:
                rec[name] = float(val) if ("numeric" in typ or "float" in typ) else int(val)
            elif typ == "bool":
                rec[name] = val is True or str(val).lower() in ("t", "true")
            elif typ in TS:
                rec[name] = to_iso(val)
            else:
                rec[name] = val
        out.append(rec)
    return out


data = {}
for q in ("summary", "hourly", "tools", "models", "agents", "recent"):
    raw = json.loads((DATA_DIR / f"{q}.json").read_text())
    data[q] = flatten(raw)

def metric(name):
    rows = json.loads((DATA_DIR / f"metric_{name}.json").read_text())
    return rows[0].get("data", []) if rows else []


cpu_u = metric("cpu_usage_millicores")
cpu_t = metric("cpu_total_millicores")
mem_u = metric("memory_usage_bytes")
mem_t = metric("memory_total_bytes")
disk = metric("disk_usage_bytes")

data["health"] = {
    "cpu_avg": round(sum(p["value"] for p in cpu_u) / len(cpu_u), 1) if cpu_u else 0,
    "cpu_total": cpu_t[-1]["value"] if cpu_t else 0,
    "cpu_peak": max((p["value"] for p in cpu_u), default=0),
    "mem_used": mem_u[-1]["value"] if mem_u else 0,
    "mem_total": mem_t[-1]["value"] if mem_t else 0,
    "disk_used": disk[-1]["value"] if disk else 0,
    "samples": len(cpu_u),
    "since": cpu_u[0]["time"] if cpu_u else None,
}

data["generated_at"] = datetime.now(timezone.utc).isoformat()

template = (ROOT / "web" / "index.template.html").read_text()
html = template.replace("__DASH_DATA__", json.dumps(data, separators=(",", ":")))

out = ROOT / "out" / "dashboard.html"
out.write_text(html)

s = data["summary"][0]
print(f"rows: hourly={len(data['hourly'])} tools={len(data['tools'])} "
      f"models={len(data['models'])} recent={len(data['recent'])}")
print(f"calls={s['calls']:,} success={s['success_pct']}% p95={s['p95_ms']}ms "
      f"tokens={s['tokens']:,}")
print(f"wrote {out} ({out.stat().st_size:,} bytes)")
