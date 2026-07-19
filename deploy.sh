#!/bin/bash
set -e

# Start Anvil separately before running this script
# anvil --port 8545

echo "Deploying OpenVault contract..."

OUTPUT=$(forge create src/OpenVault.sol:OpenVault \
  --rpc-url http://127.0.0.1:8545 \
  --private-key 0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356 \
  --broadcast)

# Extract deployed address from forge output
ADDRESS=$(echo "$OUTPUT" | grep "Deployed to:" | awk '{print $3}')

echo "Contract deployed at: $ADDRESS"

# Update .env file
echo "VITE_CONTRACT_ADDRESS=$ADDRESS" > frontend/.env
echo "VITE_BACKEND_URL=http://localhost:5000" >> frontend/.env

# Copy ABI
cp out/OpenVault.sol/OpenVault.json frontend/src/OpenVaultABI.json

echo "Frontend .env and ABI updated!"
