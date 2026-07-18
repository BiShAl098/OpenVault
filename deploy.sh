#!/usr/bin/env bash
set -euo pipefail

RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
PRIVATE_KEY="${PRIVATE_KEY:-0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80}"
FRONTEND_APP_JSX="${FRONTEND_APP_JSX:-frontend/src/App.jsx}"
FRONTEND_ABI="${FRONTEND_ABI:-frontend/src/OpenVaultABI.json}"

echo "==> Checking Anvil is reachable at $RPC_URL"
if ! cast chain-id --rpc-url "$RPC_URL" >/dev/null 2>&1; then
  echo "✗ Couldn't reach $RPC_URL — is 'anvil' running?"
  exit 1
fi

echo "==> Deploying OpenVault"
forge script script/DeployOpenVault.s.sol:DeployOpenVault \
  --rpc-url "$RPC_URL" \
  --private-key "$PRIVATE_KEY" \
  --broadcast \
  -vvvv

CHAIN_ID="$(cast chain-id --rpc-url "$RPC_URL")"
BROADCAST_FILE="broadcast/DeployOpenVault.s.sol/${CHAIN_ID}/run-latest.json"

if [ ! -f "$BROADCAST_FILE" ]; then
  echo "✗ Couldn't find $BROADCAST_FILE — deployment may have failed."
  exit 1
fi

DEPLOYED_ADDRESS="$(grep -m1 '"contractAddress"' "$BROADCAST_FILE" | grep -oE '0x[a-fA-F0-9]{40}')"

echo "==> Deployed to: $DEPLOYED_ADDRESS"

if [ -f "$FRONTEND_APP_JSX" ]; then
  echo "==> Updating CONTRACT_ADDRESS in $FRONTEND_APP_JSX"
  sed -i.bak -E "s/const CONTRACT_ADDRESS = \"0x[a-fA-F0-9]{40}\";/const CONTRACT_ADDRESS = \"${DEPLOYED_ADDRESS}\";/" "$FRONTEND_APP_JSX"
  rm -f "${FRONTEND_APP_JSX}.bak"
fi

if [ -f "out/OpenVault.sol/OpenVault.json" ]; then
  echo "==> Copying fresh ABI to $FRONTEND_ABI"
  cp out/OpenVault.sol/OpenVault.json "$FRONTEND_ABI"
fi

echo "==> Done. Restart/refresh the frontend."
