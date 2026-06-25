# B20X Signed Registry

This document defines the simplest production path for identifying which BSC tokens were launched by a B20X creator wallet.

## Position

B20X does not need to be fully on-chain on day one. The practical model is:

```text
local wallet sync signature
-> BSC wallet-network check
-> server-side launch-route indexing
-> registry record
-> launch collection display
```

The server never receives private keys. It only stores public launch records and verification results.

## Why This Exists

The launch collection must avoid showing arbitrary tokens. A token appears only when a creator wallet signs a B20X sync authorization and the B20X registry can index a matching BSC launch from that wallet. Single-CA claims remain available as an admin fallback.

## Wallet Sync Message

The creator signs this message locally:

```text
B20X Wallet Sync
chain_id: 56
creator_wallet: 0xCreatorWallet
nonce: browser-generated-nonce
issued_at: 2026-06-24T00:00:00.000Z
scope: discover-launches
```

Fallback single-CA claims use this message:

```text
B20X Launch Claim
chain_id: 56
ca: 0xTokenContractAddress
creator_wallet: 0xCreatorWallet
symbol: B20P
manifest_digest: 0xManifestDigest
metadata_digest: 0xMetadataDigest
launch_tx: 0xLaunchTransactionHash
issued_at: 2026-06-24T00:00:00.000Z
```

## Registry Record

```json
{
  "chain_id": 56,
  "ca": "0xTokenContractAddress",
  "creator_wallet": "0xCreatorWallet",
  "name": "B20 Prime",
  "symbol": "B20P",
  "manifest_digest": "0x...",
  "metadata_digest": "0x...",
  "buy_tax_bps": 100,
  "sell_tax_bps": 100,
  "signature": "0x...",
  "verification_status": "verified",
  "scanner_status": "checked",
  "collection_status": "live",
  "created_at": "2026-06-24T00:00:00+08:00"
}
```

## Verification Rules

1. `chain_id` must equal `56`.
2. `signature` must recover to `creator_wallet`.
3. Wallet sync only scans configured BSC launch factory/router addresses.
4. Indexed `ca` values must be contracts on BSC.
5. Indexed `launch_tx` sender must equal `creator_wallet`.
6. Indexed `launch_tx` receipt must reference the discovered CA.
7. `manifest_digest` should match the SDK launch packet when supplied by the SDK.
8. The same `ca` cannot be claimed by two creator wallets.
9. Optional scanner checks can enrich status but should not replace signature verification.

`scanner_summary` may include a compact GoPlus result:

```json
{
  "provider": "goplus",
  "status": "checked",
  "severity": "clear",
  "flags": []
}
```

## API

```text
POST /api/registry/sync
POST /api/registry/launches
GET  /api/registry/launches?chain_id=56
GET  /api/registry/launches?creator_wallet=0x...
GET  /api/registry/launches/:ca
```

`POST /api/registry/sync` supports a dry run that returns the canonical wallet-sync message:

```json
{
  "dry_run": true,
  "message": "B20X Wallet Sync\nchain_id: 56\n..."
}
```

The final signed sync returns:

```json
{
  "ok": true,
  "indexed": true,
  "saved_count": 1,
  "launches": []
}
```

## Frontend Rule

The collection page should display only records where:

```text
chain_id == 56
verification_status == verified
collection_status in live, queued, watch
```

The collection page fetches records from the registry API and renders rows in the browser. Production HTML should not contain placeholder launch rows.

Persistent production storage is configured through the GitHub Contents storage adapter or a later database adapter.

## Operating Summary

The user launches a token, connects the creator wallet, signs a local sync authorization, and the registry indexes that wallet's configured BSC launch routes. This keeps the user-facing flow simple while preserving a lightweight center for display, caching, and abuse control.
