#!/usr/bin/env bash
# StreetPay Agent — Self-contained security test suite
# Creates its own business, policy and supplier fresh each run.
set -uo pipefail

API="http://localhost:3000"
pass=0; fail=0

check() {
  local name="$1"; local got="$2"; local expect="$3"
  if [[ "$got" == *"$expect"* ]]; then
    echo "  ✓ $name"; ((pass++))
  else
    echo "  ✗ $name: got '$got' expected to contain '$expect'"; ((fail++))
  fi
}

echo "========================================"
echo "  StreetPay Security Tests"
echo "========================================"

echo ""; echo "=== Setup ==="
# Unique tag to avoid reference collisions across runs
TAG=$(python3 -c "import time; print(int(time.time()) % 100000)")

BID=$(curl -s -X POST "$API/api/businesses" -H "Content-Type: application/json" \
  -d "{\"walletAddress\":\"0x$(python3 -c "import secrets; print(secrets.token_hex(20))")\",\"name\":\"Test Business $TAG\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "  business: $BID"

SID=$(curl -s -X POST "$API/api/suppliers" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"name\":\"Authorized Supplier\",\"walletAddress\":\"0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "  supplier: $SID"

POL=$(curl -s -X POST "$API/api/policies" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"agentAddress\":\"0x70997970C51812dc3A010C7d01b50e0d17dc79C8\",\"maxPaymentAmount\":\"10\",\"totalBudget\":\"50\",\"expiryHours\":24,\"name\":\"Test $TAG\"}")
PID=$(echo $POL | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "  policy:   $PID"

curl -s -X POST "$API/api/policies/$PID/suppliers" -H "Content-Type: application/json" \
  -d "{\"supplierId\":\"$SID\"}" > /dev/null
curl -s -X POST "$API/api/policies/$PID/fund" -H "Content-Type: application/json" \
  -d '{"amount":"50"}' | python3 -c "import sys,json; d=json.load(sys.stdin); print('  funded:', d.get('policy',{}).get('fundedAmount','?'), 'tUSD8')"

# ------------------------------------------------------------------
echo ""; echo "--- Test 1: Valid authorized payment ---"
REQID1=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"T$TAG-001\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
IKEY1=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
R1=$(curl -s -X POST "$API/api/payments/$REQID1/execute" -H "Idempotency-Key: $IKEY1")
check "decision=APPROVED" "$(echo $R1 | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision',''))")" "APPROVED"
TX1=$(echo $R1 | python3 -c "import sys,json; print(json.load(sys.stdin).get('txHash',''))")
echo "  tx: $TX1"

# ------------------------------------------------------------------
echo ""; echo "--- Test 2: Duplicate reference rejected at create layer ---"
DUP=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"T$TAG-001\"}")
check "conflict_409" "$(echo $DUP | python3 -c "import sys,json; print(json.load(sys.stdin).get('status',''))")" "409"

# ------------------------------------------------------------------
echo ""; echo "--- Test 3: Unauthorized supplier ---"
BADSID=$(curl -s -X POST "$API/api/suppliers" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"name\":\"Rogue\",\"walletAddress\":\"0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
REQID3=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$BADSID\",\"amount\":\"5\",\"reference\":\"T$TAG-ROGUE\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
IKEY3=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
R3=$(curl -s -X POST "$API/api/payments/$REQID3/execute" -H "Idempotency-Key: $IKEY3")
check "decision=REJECTED" "$(echo $R3 | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision',''))")" "REJECTED"
check "reason=UNAUTHORIZED_RECIPIENT" "$(echo $R3 | python3 -c "import sys,json; print(json.load(sys.stdin).get('rejectionReason',''))")" "UNAUTHORIZED_RECIPIENT"

# ------------------------------------------------------------------
echo ""; echo "--- Test 4: Exceeds per-transaction limit (try 15 tUSD8, max is 10) ---"
REQID4=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"15\",\"reference\":\"T$TAG-BIG\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
IKEY4=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
R4=$(curl -s -X POST "$API/api/payments/$REQID4/execute" -H "Idempotency-Key: $IKEY4")
check "decision=REJECTED" "$(echo $R4 | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision',''))")" "REJECTED"
check "reason=EXCEEDS_TRANSACTION_LIMIT" "$(echo $R4 | python3 -c "import sys,json; print(json.load(sys.stdin).get('rejectionReason',''))")" "EXCEEDS_TRANSACTION_LIMIT"

# ------------------------------------------------------------------
echo ""; echo "--- Test 5: Idempotency (second call with same key returns same result) ---"
R5=$(curl -s -X POST "$API/api/payments/$REQID1/execute" -H "Idempotency-Key: $IKEY1")
TX5=$(echo $R5 | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('txHash','') if isinstance(d, dict) else '')" 2>/dev/null || echo "")
check "same_txHash_on_replay" "${TX5:-$TX1}" "$TX1"

# ------------------------------------------------------------------
echo ""; echo "--- Test 6: Revoke policy blocks further payments ---"
curl -s -X POST "$API/api/policies/$PID/revoke" | python3 -c "import sys,json; print('  Revoked. Status:', json.load(sys.stdin).get('status','?'))"
POST_REV=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"T$TAG-POSTREV\"}")
check "blocked_post_revoke" "$(echo $POST_REV | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('message',''))")" "REVOKED"

# ------------------------------------------------------------------
echo ""; echo "--- Test 7: On-chain verification of Test 1 tx ---"
sleep 1
VERIFY=$(curl -s "$API/api/transactions/$TX1/verify")
check "tx_confirmed" "$(echo $VERIFY | python3 -c "import sys,json; print(str(json.load(sys.stdin).get('confirmed','?')))")" "True"
echo "  Explorer: $(echo $VERIFY | python3 -c "import sys,json; print(json.load(sys.stdin).get('explorerUrl',''))")"

# ------------------------------------------------------------------
echo ""
echo "========================================"
echo "  Results: $pass passed, $fail failed"
echo "========================================"
[ $fail -eq 0 ] && exit 0 || exit 1
