# Local Registry Submit

`scripts/registry-submit.mjs` is the fallback local SDK bridge between a finished BSC launch and the B20X Launches page.

It does not deploy a token and does not broadcast any transaction. It only signs the canonical `B20X Launch Claim` locally and submits the signed claim to the registry API.

The public page uses the newer wallet-sync flow by default:

```text
Connect wallet -> sign B20X Wallet Sync -> server indexes that wallet's BSC launches
```

Use this script only when the indexer is not configured yet or when a launch needs admin-style single-CA backfill.

## Install

```bash
cd outputs/b20x-sdk
npm install
```

## Required Environment

```bash
export B20X_REGISTRY_URL="https://www.b20x.xyz"
export BSC_PRIVATE_KEY="0x..."              # local signing key, never commit it
export TOKEN_NAME="B20 Prime"
export TOKEN_SYMBOL="B20P"
export TOKEN_ADDRESS="0xTokenContractAddress"
export LAUNCH_TX="0xLaunchTransactionHash"
```

Optional:

```bash
export B20X_REGISTRY_PRIVATE_KEY="0x..."    # use this instead of BSC_PRIVATE_KEY
export BUY_TAX_BPS=100
export SELL_TAX_BPS=100
export MANIFEST_DIGEST="0x..."
export METADATA_DIGEST="0x..."
export ISSUED_AT="2026-06-24T00:00:00.000Z"
```

## Submit

```bash
npm run registry:submit
```

The script performs this sequence:

```text
GET  /api/registry/health
POST /api/registry/launches dry_run=true
local wallet.signMessage(canonical claim)
POST /api/registry/launches with signature
```

If production registry storage is still in memory mode, the script stops before signing unless this is explicitly set:

```bash
export B20X_ALLOW_NONPERSISTENT_SUBMIT=true
```

Use that override only for local or temporary demos. Real CA submissions should wait until `/api/registry/health` reports:

```json
{"storage_mode":"github","persistent":true}
```
