#!/usr/bin/env python3
"""Rebuild data/ca-ip-ranges.bin from the free DB-IP Lite City CSV (no account needed).

Usage:
  curl -sLO https://download.db-ip.com/free/dbip-city-lite-YYYY-MM.csv.gz
  python3 scripts/build-ca-ip-ranges.py dbip-city-lite-YYYY-MM.csv.gz data/ca-ip-ranges.bin

DB-IP publishes a new Lite release monthly. IP geolocation by DB-IP (https://db-ip.com), CC BY 4.0.
Binary format: b"RHCA1" + uint32 n4 + uint32 n6 (big-endian)
  + n4 * (uint32 start, uint32 end)  [IPv4, inclusive]
  + n6 * (16-byte start, 16-byte end) [IPv6, inclusive]
Ranges are sorted and non-overlapping.
"""
import csv, gzip, ipaddress, struct, sys

def main(src, out):
    v4, v6 = [], []
    with gzip.open(src, "rt", encoding="utf-8", newline="") as f:
        for row in csv.reader(f):
            if len(row) < 5 or row[3] != "US" or row[4] != "California":
                continue
            a = ipaddress.ip_address(row[0]); b = ipaddress.ip_address(row[1])
            (v6 if a.version == 6 else v4).append((int(a), int(b)))
    def merge(rs):
        rs.sort(); m = []
        for a, b in rs:
            if m and a <= m[-1][1] + 1:
                m[-1][1] = max(m[-1][1], b)
            else:
                m.append([a, b])
        return m
    v4, v6 = merge(v4), merge(v6)
    buf = bytearray(b"RHCA1") + struct.pack(">II", len(v4), len(v6))
    for a, b in v4:
        buf += struct.pack(">II", a, b)
    for a, b in v6:
        buf += a.to_bytes(16, "big") + b.to_bytes(16, "big")
    with open(out, "wb") as o:
        o.write(buf)
    print(f"wrote {out}: {len(v4)} IPv4 ranges, {len(v6)} IPv6 ranges")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
