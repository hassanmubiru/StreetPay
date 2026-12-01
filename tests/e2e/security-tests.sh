#!/usr/bin/env bash
# StreetPay Agent — Security Rejection Tests
# Runs against the local API on port 3000.
set -euo pipefail

API="http://localhost:3000"
BID="e8357535-bdf6-44a7-9026-3109fc6ab09c"
SID="fba9cea9-d62d-49e6-a35d-e09b42c2947f"
PID="c5beb295-a319-4202-9245-516f35c654f9"

pass=0; fail=0

check() {
  local name="$1"; local got="$2"; local expect="$3"
  if [[ "$got" == *"$expect"* ]]; then
    echo "  ✓ $name: $got"; ((pass++))
  else
    echo "  ✗ $name: got '$got' expected to contain '$expect'"; ((fail++))
  fi
}

echo "========================================"
echo "  StreetPay Security Tests"
echo "========================================"

# ------------------------------------------------------------------
echo ""
echo "--- Test 1: Valid authorized payment (5 tUSD8 → authorized supplier) ---"
REQID=$(curl -s -X POST "$API/api/payments/requests" \
  -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"SEC-A01\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
IKEY=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
RESULT=$(curl -s -X POST "$API/api/payments/$REQID/execute" -H "Idempotency-Key: $IKEY")
check "decision=APPROVED" "$(echo $RESULT | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision','?'))")" "APPROVED"
check "txHash present" "$(echo $RESULT | python3 -c "import sys,json; d=json.load(sys.stdin); print('yes' if d.get('txHash') else 'no')")" "yes"
TX1=$(echo $RESULT | python3 -c "import sys,json; print(json.load(sys.stdin).get('txHash',''))")

# ------------------------------------------------------------------
echo ""
echo "--- Test 2: Duplicate reference (same invoice paid twice) ---"
REQID2=$(curl -s -X POST "$API/api/payments/requests" \
  -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"SEC-A01\"}" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('error',{}).get('message','NO_ERROR') if 'error' in d else 'no_conflict')")
check "conflict_on_duplicate_ref" "$REQID2" "already exists"

# ------------------------------------------------------------------
echo ""
echo "--- Test 3: Unauthorized supplier (not added to policy on-chain) ---"
BADSID=$(curl -s -X POST "$API/api/suppliers" \
  -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"name\":\"Rogue Vendor\",\"walletAddress\":\"0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
REQID3=$(curl -s -X POST "$API/api/payments/requests" \
  -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$BADSID\",\"amount\":\"5\",\"reference\":\"SEC-ROGUE\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
IKEY3=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
RESULT3=$(curl -s -X POST "$API/api/payments/$REQID3/execute" -H "Idempotency-Key: $IKEY3")
check "decision=REJECTED" "$(echo $RESULT3 | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision','?'))")" "REJECTED"
check "reason=UNAUTHORIZED_RECIPIENT" "$(echo $RESULT3 | python3 -c "import sys,json; print(json.load(sys.stdin).get('rejectionReason','?'))")" "UNAUTHORIZED_RECIPIENT"

# ------------------------------------------------------------------
echo ""
echo "--- Test 4: Exceeds per-transaction limit (try 15, max is 10) ---"
REQID4=$(curl -s -X POST "$API/api/payments/requests" \
  -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"15\",\"reference\":\"SEC-BIG\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
IKEY4=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
RESULT4=$(curl -s -X POST "$API/api/payments/$REQID4/execute" -H "Idempotency-Key: $IKEY4")
check "decision=REJECTED" "$(echo $RESULT4 | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision','?'))")" "REJECTED"
check "reason=EXCEEDS_TRANSACTION_LIMIT" "$(echo $RESULT4 | python3 -c "import sys,json; print(json.load(sys.stdin).get('rejectionReason','?'))")" "EXCEEDS_TRANSACTION_LIMIT"

# ------------------------------------------------------------------
echo ""
echo "--- Test 5: Revoke policy, then attempt payment ---"
curl -s -X POST "$API/api/policies/$PID/revoke" | python3 -c "import sys,json; print('  Revoked. Status:', json.load(sys.stdin).get('status'))"
REVTEST=$(curl -s -X POST "$API/api/payments/requests" \
  -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"SEC-POSTREV\"}" \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('message', d.get('error','?')))")
check "blocked_after_revoke" "$REVTEST" "REVOKED"

# ------------------------------------------------------------------
echo ""
echo "--- Test 6: On-chain verification of Test 1 tx ---"
sleep 1
VERIFY=$(curl -s "$API/api/transactions/$TX1/verify")
check "tx_confirmed_onchain" "$(echo $VERIFY | python3 -c "import sys,json; print(json.load(sys.stdin).get('confirmed','?'))")" "True"
echo "  Explorer: $(echo $VERIFY | python3 -c "import sys,json; print(json.load(sys.stdin).get('explorerUrl',''))")"

# ------------------------------------------------------------------
echo ""
echo "========================================"
echo "  Results: $pass passed, $fail failed"
echo "========================================"
[ $fail -eq 0 ] && exit 0 || exit 1
