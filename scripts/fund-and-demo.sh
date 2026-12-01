#!/usr/bin/env bash
# fund-and-demo.sh
# Runs the full live Aevum testnet demo the moment tUSD8 is available.
# Prerequisites:
#   - API running on port 3000 (connected to Aevum RPC)
#   - apps/api/.env has OWNER_PRIVATE_KEY and VAULT_CONTRACT_ADDRESS set
#   - Owner wallet has tUSD8 tokens

set -uo pipefail
API="http://localhost:3000"
OWNER="0xD4afc939b1c156B1502aB49DD1759036cb9a4256"
SUPPLIER="0x05C125EB0ba6e62F53169682ff717f89e4050F4C"
VAULT="0x5517788A106Eb1a6d573E56e8c5081bF16854cbd"

pass=0; fail=0
check() { local n="$1" g="$2" e="$3"; [[ "$g" == *"$e"* ]] && { echo "  ✓ $n"; ((pass++)); } || { echo "  ✗ $n: got '$g'"; ((fail++)); }; }

echo "========================================================"
echo "  StreetPay Agent — Live Aevum Testnet Demo"
echo "  Contract: $VAULT"
echo "========================================================"
echo ""

# ── Verify tUSD8 balance ──────────────────────────────────────────────────────
echo "--- Checking tUSD8 balance ---"
export PATH="$HOME/.foundry/bin:$PATH"
RAW=$(cast call 0x456569838f1d43009A91ebA4263147Afd7233483 "balanceOf(address)(uint256)" $OWNER --rpc-url https://rpc-test.qday.info 2>&1)
BAL=$(python3 -c "print(int('$RAW',16)/1e6)" 2>/dev/null || echo "$RAW")
echo "  Owner tUSD8: $BAL"
if python3 -c "exit(0 if float('$BAL')>=50 else 1)" 2>/dev/null; then
  echo "  ✓ Sufficient tUSD8 for demo"
else
  echo "  ✗ Need at least 50 tUSD8. Current: $BAL"
  echo "  Claim tUSD8 at https://faucet.qday.info then re-run this script."
  exit 1
fi
echo ""

# ── Get business ID ───────────────────────────────────────────────────────────
echo "--- Getting business ---"
BID=$(curl -s "$API/api/businesses?walletAddress=$OWNER" 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id',''))" 2>/dev/null)
if [ -z "$BID" ]; then
  echo "  Creating business..."
  BID=$(curl -s -X POST "$API/api/businesses" -H "Content-Type: application/json" \
    -d "{\"walletAddress\":\"$OWNER\",\"name\":\"Acme Trading Co\"}" | \
    python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
fi
echo "  Business: $BID"

# ── Get supplier ID ───────────────────────────────────────────────────────────
echo "--- Getting supplier ---"
SID=$(curl -s "$API/api/suppliers?businessId=$BID" | python3 -c "import sys,json; ss=json.load(sys.stdin).get('suppliers',[]); s=[x for x in ss if x['walletAddress'].lower()=='$SUPPLIER'.lower()]; print(s[0]['id'] if s else '')" 2>/dev/null)
if [ -z "$SID" ]; then
  echo "  Creating supplier..."
  SID=$(curl -s -X POST "$API/api/suppliers" -H "Content-Type: application/json" \
    -d "{\"businessId\":\"$BID\",\"name\":\"Kampala Web Services\",\"walletAddress\":\"$SUPPLIER\"}" | \
    python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
fi
echo "  Supplier: $SID"

# ── Get active policy ─────────────────────────────────────────────────────────
echo "--- Getting policy ---"
PID=$(curl -s "$API/api/policies?businessId=$BID" | python3 -c "import sys,json; ps=json.load(sys.stdin).get('policies',[]); a=[p for p in ps if p['status'] in ('ACTIVE','PENDING_FUNDING')]; print(a[0]['id'] if a else '')" 2>/dev/null)
if [ -z "$PID" ]; then
  echo "  Creating policy (on-chain)..."
  RESP=$(curl -s -m 60 -X POST "$API/api/policies" -H "Content-Type: application/json" \
    -d "{\"businessId\":\"$BID\",\"agentAddress\":\"0xd9E70f1Bd30a483eF4214422c5502B9deEa967e5\",\"maxPaymentAmount\":\"10\",\"totalBudget\":\"50\",\"expiryHours\":24,\"name\":\"Live Demo Policy\"}")
  PID=$(echo $RESP | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
  echo "  Policy: $PID"
  
  echo "  Adding supplier on-chain..."
  curl -s -m 60 -X POST "$API/api/policies/$PID/suppliers" -H "Content-Type: application/json" \
    -d "{\"supplierId\":\"$SID\"}" | python3 -c "import sys,json; d=json.load(sys.stdin); print('  Supplier tx:', d.get('txHash','ERROR')[:42])"
fi
echo "  Policy: $PID"

PSTATUS=$(curl -s "$API/api/policies/$PID" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status','?'))")
echo "  Status: $PSTATUS"

# ── Fund policy ───────────────────────────────────────────────────────────────
if [ "$PSTATUS" = "PENDING_FUNDING" ]; then
  echo ""
  echo "--- Step: Fund policy with 50 tUSD8 (live ERC-20 transfer) ---"
  FUND=$(curl -s -m 90 -X POST "$API/api/policies/$PID/fund" -H "Content-Type: application/json" -d '{"amount":"50"}')
  FTXHASH=$(echo $FUND | python3 -c "import sys,json; print(json.load(sys.stdin).get('txHash','ERROR'))" 2>/dev/null)
  FSTATUS=$(echo $FUND | python3 -c "import sys,json; print(json.load(sys.stdin).get('policy',{}).get('status','?'))" 2>/dev/null)
  echo "  Fund tx:    $FTXHASH"
  echo "  Explorer:   https://explorer-test.qday.info/tx/$FTXHASH"
  echo "  New status: $FSTATUS"
  check "Policy funded and ACTIVE" "$FSTATUS" "ACTIVE"
fi

echo ""
echo "--- Step: Create payment request (5 tUSD8, INV-DEMO-001) ---"
REQ=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$SID\",\"amount\":\"5\",\"reference\":\"INV-DEMO-$(date +%s)\",\"description\":\"Live demo payment\"}")
REQID=$(echo $REQ | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])" 2>/dev/null)
echo "  Request: $REQID"

echo ""
echo "--- Step: Execute payment (agent) ---"
IKEY=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
EXEC=$(curl -s -m 90 -X POST "$API/api/payments/$REQID/execute" -H "Idempotency-Key: $IKEY")
TXHASH=$(echo $EXEC | python3 -c "import sys,json; print(json.load(sys.stdin).get('txHash','ERROR'))" 2>/dev/null)
DECISION=$(echo $EXEC | python3 -c "import sys,json; print(json.load(sys.stdin).get('agentDecision','?'))" 2>/dev/null)
EXPURL=$(echo $EXEC | python3 -c "import sys,json; print(json.load(sys.stdin).get('explorerUrl',''))" 2>/dev/null)
echo "  Decision:  $DECISION"
echo "  Tx hash:   $TXHASH"
echo "  Explorer:  $EXPURL"
check "Payment APPROVED" "$DECISION" "APPROVED"

echo ""
echo "--- Step: Verify on-chain confirmation ---"
sleep 5
VERIFY=$(curl -s "$API/api/transactions/$TXHASH/verify")
CONFIRMED=$(echo $VERIFY | python3 -c "import sys,json; print(json.load(sys.stdin).get('confirmed','?'))" 2>/dev/null)
BLOCK=$(echo $VERIFY | python3 -c "import sys,json; print(json.load(sys.stdin).get('blockNumber','?'))" 2>/dev/null)
STATUS=$(echo $VERIFY | python3 -c "import sys,json; print(json.load(sys.stdin).get('status','?'))" 2>/dev/null)
echo "  confirmed: $CONFIRMED"
echo "  block:     $BLOCK"
echo "  status:    $STATUS"
check "Transaction CONFIRMED on Aevum" "$CONFIRMED" "True"

echo ""
echo "--- Step: Unauthorized supplier rejection ---"
BADSID=$(curl -s -X POST "$API/api/suppliers" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"name\":\"Rogue Vendor\",\"walletAddress\":\"0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc\"}" | \
  python3 -c "import sys,json; print(json.load(sys.stdin)['id'])" 2>/dev/null)
BADIKEY=$(python3 -c "import uuid; print(str(uuid.uuid4()))")
BADREF="INV-REJECT-$(date +%s)"
BADREQID=$(curl -s -X POST "$API/api/payments/requests" -H "Content-Type: application/json" \
  -d "{\"businessId\":\"$BID\",\"policyId\":\"$PID\",\"supplierId\":\"$BADSID\",\"amount\":\"5\",\"reference\":\"$BADREF\"}" | \
  python3 -c "import sys,json; print(json.load(sys.stdin)['id'])" 2>/dev/null)
BADRESULT=$(curl -s -X POST "$API/api/payments/$BADREQID/execute" -H "Idempotency-Key: $BADIKEY")
BADREASON=$(echo $BADRESULT | python3 -c "import sys,json; print(json.load(sys.stdin).get('rejectionReason','?'))" 2>/dev/null)
echo "  Result: $BADREASON"
check "Unauthorized supplier REJECTED" "$BADREASON" "UNAUTHORIZED_RECIPIENT"

echo ""
echo "========================================================"
echo "  Results: $pass passed, $fail failed"
echo ""
echo "  LIVE TX HASH:  $TXHASH"
echo "  EXPLORER:      $EXPURL"
echo "  BLOCK:         $BLOCK"
echo "========================================================"

if [ $fail -eq 0 ]; then
  echo ""
  echo "  ✓ Full live Aevum testnet demo complete."
  echo ""
  echo "  Add to README:"
  echo "  Live demo tx: https://explorer-test.qday.info/tx/$TXHASH"
fi
