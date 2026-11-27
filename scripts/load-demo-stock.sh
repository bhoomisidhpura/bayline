#!/usr/bin/env bash
set -euo pipefail
API=http://localhost:4000/api
PASS=${SEED_ADMIN_PASSWORD:-Bayline-Dev-123}

TOKEN=$(curl -s -X POST $API/auth/login -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@demo.test\",\"password\":\"$PASS\"}" \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).accessToken")

load() { # sku location quantity [lot]
  local lot_json=""
  [ -n "${4:-}" ] && lot_json=",\"lot\":\"$4\""
  curl -s -o /dev/null -w "$1 @ $2: HTTP %{http_code}\n" -X POST "$API/inventory/adjust" \
    -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
    -d "{\"sku\":\"$1\",\"locationCode\":\"$2\",\"direction\":\"increase\",\"quantity\":$3,\"reasonCode\":\"INITIAL_LOAD\"$lot_json}"
}

load WIDGET-002 A-02-1 80
load BOLT-M8-50 A-02-2 400
load CABLE-USBC-1M A-02-3 120
load TSHIRT-BLK-M A-03-1 200
load MUG-WHT A-03-2 96
load COFFEE-1KG A-03-3 60 LOT-2026-A
load COFFEE-1KG B-01-1 40 LOT-2026-B
load PROTEIN-2LB B-01-2 48 LOT-2026-A
load VITAMIN-C-100 B-01-3 72 LOT-2026-C
load LABEL-4X6 B-02-1 150
load WIDGET-001 B-02-2 100
load WIDGET-001 P-01-1 24
load MUG-WHT P-02-1 12
echo "Done."
