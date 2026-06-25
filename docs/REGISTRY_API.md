# B20X Registry API

B20X Launches is no longer a hand-edited table. The page reads verified records from:

```text
GET /api/registry/launches?chain_id=56
GET /api/registry/launches/:ca
```

When the persistent registry is empty and public snapshot indexing is enabled, `GET /api/registry/launches` returns a `feed_source: "public-launch-snapshot"` live feed so the collection page is not blank before GitHub storage is configured.

The public creator flow uses wallet sync:

```text
POST /api/registry/sync
```

The single-CA claim endpoint is retained as a fallback/admin intake:

```text
POST /api/registry/launches
```

The local SDK helper wraps that flow:

```bash
cd outputs/b20x-sdk
npm install
npm run registry:sync-wallet
```

That command signs `B20X Wallet Sync` with the creator wallet and asks the server to discover CAs for that signer. It does not require `TOKEN_ADDRESS`.

The fallback single-CA helper is:

```bash
npm run registry:submit
```

## Flow

```text
creator wallet connects
-> frontend switches or verifies wallet network as BSC chain_id 56
-> frontend asks /api/registry/sync for canonical wallet-sync text with dry_run
-> creator wallet signs that text locally
-> API verifies signer
-> API indexer scans configured BSC launch routes and the public launch snapshot for that wallet
-> API extracts CA / launch_tx from receipts when route evidence exists
-> API can fall back to public creator-address snapshot evidence when route addresses are not configured yet
-> API optionally enriches the record with GoPlus scanner summary
-> verified record enters registry
-> Launches page renders the record
```

## Canonical Message

The server generates the exact message. The client should not hand-build a different one.

Primary wallet sync:

```text
B20X Wallet Sync
chain_id: 56
creator_wallet: 0xCreatorWallet
nonce: browser-generated-nonce
issued_at: 2026-06-24T00:00:00.000Z
scope: discover-launches
```

Fallback single-CA claim:

```text
B20X Launch Claim
chain_id: 56
ca: 0xTokenContractAddress
creator_wallet: 0xCreatorWallet
symbol: B20P
manifest_digest: 0x...
metadata_digest: 0x...
launch_tx: 0xLaunchTransactionHash
issued_at: 2026-06-24T00:00:00.000Z
```

The recovered signer must equal `creator_wallet` in both flows.

Wallet-sync signatures expire after 10 minutes by default. Override only if needed:

```text
B20X_WALLET_SYNC_MAX_AGE_MS=600000
```

## Wallet Sync Request

```json
{
  "chain_id": 56,
  "creator_wallet": "0xCreatorWallet",
  "nonce": "browser-generated-nonce",
  "issued_at": "2026-06-24T00:00:00.000Z",
  "signature": "0xWalletSignature"
}
```

The response includes records already known for that wallet, plus newly indexed records when indexer envs are configured.

## Storage

The API supports three storage modes:

```text
github  persistent registry file through GitHub Contents API
file    local development file at data/registry.json
memory  read/dry-run fallback when persistent storage is not configured
```

For production persistence, configure a registry storage adapter. A GitHub Contents adapter can use variables like:

```text
B20X_REGISTRY_GITHUB_TOKEN
B20X_REGISTRY_GITHUB_REPO=owner/repository
B20X_REGISTRY_GITHUB_BRANCH=main
B20X_REGISTRY_GITHUB_PATH=data/registry.json
BSC_RPC_URL=https://your-bsc-rpc
BSCSCAN_API_KEY=your-bscscan-key
B20X_PUBLIC_SNAPSHOT_ENABLED=true
B20X_PINNED_SNAPSHOT_ENABLED=true
B20X_PINNED_SNAPSHOT_PATH=data/pinned-launches.json
```

Use a fine-grained GitHub token limited to the selected repository and content read/write access. Avoid broad account tokens for registry storage.

`data/pinned-launches.json` is a read-only deployed snapshot for already verified launches. It keeps known CAs visible when external public discovery is unavailable; persistent signed registry writes still require GitHub storage.

Production `POST` writes are rejected while the API is in memory mode, unless `B20X_ALLOW_MEMORY_WRITES=true` is explicitly set for a temporary demo.

Wallet sync is the exception for user experience: in memory mode, a valid wallet signature can still run the indexer and return `preview_only: true` records. The frontend displays those records and caches them locally per creator wallet in the same browser, and `npm run registry:sync-wallet` prints the same records in the terminal, but they are not saved to the public registry and will not appear for other visitors until GitHub storage is configured.

`GET /api/registry/health` reports the distinction explicitly:

```json
{
  "persistent": false,
  "ready": false,
  "can_discover": true,
  "can_preview": true,
  "can_persist": false,
  "write_mode": "signed-preview",
  "display_mode": "public-feed+signed-preview"
}
```

For production, the target state is:

```json
{
  "persistent": true,
  "ready": true,
  "can_discover": true,
  "can_preview": true,
  "can_persist": true,
  "write_mode": "persistent",
  "display_mode": "registry"
}
```

GitHub registry writes retry short content conflicts automatically. The default is 3 attempts:

```text
B20X_REGISTRY_GITHUB_UPDATE_ATTEMPTS=3
```

From the site directory, configuration can be applied with project-specific deployment tooling:

```bash
cp .env.example .env.local
npm run doctor:registry
npm run configure:registry-env -- --dry-run
```

Local Node tools and `configure-registry-env` read `.env.local` automatically. Environment variables already present in the shell take precedence. The config script rejects placeholder tokens, uses stdin for Vercel secret values, and can be rerun safely because it adds env vars with `--force`.

## Indexer Sources

Wallet sync can discover launches through two sources:

```text
bscscan+rpc              Strong route evidence. Requires BscScan key, BSC RPC, and known launch router/factory addresses.
public-launch-snapshot   Default fallback. Uses the public launch snapshot to match tokenAddress by creator wallet.
```

The fallback is enabled by default so a signed creator wallet can still discover public CA records before every OpenFour route is known:

```text
B20X_PUBLIC_SNAPSHOT_ENABLED=true
B20X_PUBLIC_SNAPSHOT_URL=https://four.meme/en
B20X_PUBLIC_SNAPSHOT_MAX_RECORDS=600
```

Set `B20X_PUBLIC_SNAPSHOT_ENABLED=false` if you only want route-backed discovery.

## Indexer Routes

Route-backed wallet sync uses BSC launch routes. The preferred durable setup is:

```bash
cd outputs/b20x-site
npm run route:indexer -- add \
  --address 0xFactoryOrRouter \
  --name "OpenFour SkillRoyalty route" \
  --source openfour
```

If you have a real launch transaction but do not know the router address yet, infer it from `tx.to`:

```bash
export BSC_RPC_URL="https://your-bsc-rpc"
npm run route:indexer -- add-from-tx \
  --tx 0xLaunchTransactionHash \
  --name "OpenFour SkillRoyalty route" \
  --source openfour
```

Useful route commands:

```bash
npm run route:indexer -- list
npm run route:indexer -- disable --address 0xFactoryOrRouter
npm run route:indexer -- enable --address 0xFactoryOrRouter
npm run route:indexer -- remove --address 0xFactoryOrRouter
```

These commands write:

```json
{
  "version": 1,
  "chain_id": 56,
  "routes": [
    {
      "name": "OpenFour SkillRoyalty route",
      "chain_id": 56,
      "address": "0xFactoryOrRouter",
      "source": "openfour",
      "enabled": true
    }
  ]
}
```

Commit that file and redeploy. For temporary overrides, set:

```text
B20X_LAUNCH_FACTORY_ADDRESSES=0xFactoryOrRouter1,0xFactoryOrRouter2
```

The route indexer combines JSON routes and env routes, deduplicates addresses, and only scans creator-wallet transactions sent to those routes.

Before deploying a route, probe a known creator wallet locally:

```bash
cd outputs/b20x-site
export BSC_RPC_URL="https://your-bsc-rpc"
export BSCSCAN_API_KEY="your-bscscan-key"
export CREATOR_WALLET="0xCreatorWallet"
npm run probe:indexer
```

For machine-readable output:

```bash
npm run probe:indexer -- --creator-wallet 0xCreatorWallet --json
```

The probe uses the same indexer logic as `/api/registry/sync`, but it does not write to the registry. Use it to confirm which CA values would appear on the launch collection before pointing production traffic at a route.

After deployment, check:

```bash
curl https://www.b20x.xyz/api/registry/health
```

Expected with GitHub storage and at least one enabled indexer source:

```json
{"ok":true,"chain_id":56,"storage_mode":"github","persistent":true,"ready":true,"indexer":{"enabled":true,"source":"public-launch-snapshot"}}
```

Run the full smoke check from the site directory:

```bash
cd outputs/b20x-site
npm run doctor:registry -- --live
npm run smoke:registry
```

The smoke check verifies health, launch list, CA lookup, wallet-sync dry-run, single-CA fallback dry-run, and memory-mode write protection when persistence is not configured.

For CI or a hard preflight gate, use strict mode:

```bash
npm run doctor:registry -- --live --strict
```

## Verification Rules

- `chain_id` must equal `56`.
- `creator_wallet` must be a valid EVM address.
- `personal_sign` recovered address must equal `creator_wallet`.
- Wallet-sync `issued_at` must be fresh; stale signatures are rejected.
- Wallet sync only scans enabled indexer sources after signer verification.
- Route-backed indexed CAs must have bytecode on BSC.
- Route-backed indexed CAs must expose readable ERC-20 metadata when possible.
- Route-backed indexed launch transactions must be sent by `creator_wallet`.
- Route-backed indexed launch receipts must reference the discovered CA.
- Public-snapshot indexed records must match `creator_wallet` in the public creator/userAddress fields.
- A CA cannot be claimed by two different creator wallets.
- GoPlus scanner enrichment is evidence for display, not a replacement for signature and BSC transaction verification.
