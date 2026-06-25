# B20X SDK Security Boundary

This document answers the key audit question: what does the local SDK control, what does the registry control, and what does the public user need to verify before using a real wallet?

## Summary

The B20X SDK is an operator tool. Its job is to:

- build a launch packet
- enforce BSC-only configuration
- keep signing local
- prepare registry evidence
- sync public launch records after the creator wallet signs

The registry's job is to index public facts, not custody funds.

## Permission Boundary

| Surface | Can access private key | Can broadcast transaction | Can write registry | Notes |
| --- | --- | --- | --- | --- |
| `web/openfour-config.html` | No | No | No | Local config helper only. |
| Rust CLI | No | No | No | Builds and validates launch packets. |
| `openfour-skillroyalty-create.mjs` | Yes, only local env | Yes, only with `--send` | No | `--print-config` is non-broadcast preflight. |
| `registry-sync-wallet.mjs` | Yes, only local env | No | Yes, by signed wallet-sync request | Sends signature and public wallet evidence. |
| `registry-submit.mjs` | Yes, only local env | No | Yes, by signed CA claim | Fallback for single CA after launch. |
| Website registry API | No | No | Yes | Stores public launch data and signatures. |

## Private Key Rule

The private key may exist in local environment variables such as:

```text
BSC_PRIVATE_KEY=0x...
```

It should never be committed, pasted into the website, or sent to the registry. If a future script needs a key, it must clearly say whether it is only signing or also broadcasting.

## BSC-Only Rule

B20X should reject non-BSC launch configs:

```text
chain_id = 56
```

This matters because the public narrative is BSC-specific. Multi-chain support would dilute the claim and make registry verification harder.

## What The Registry Stores

Expected public fields:

- creator wallet
- CA
- launch transaction hash
- token name/symbol
- launch packet digest
- metadata digest
- buy/sell tax basis points
- wallet signature
- scanner/index status

The registry should not store:

- private key
- seed phrase
- keystore password
- personal exchange account data
- broad API tokens

## SkillRoyalty Wording

Use precise wording:

```text
SkillRoyalty route selected
scanner checked
creator-wallet verified
```

Avoid:

```text
officially certified
guaranteed safe
rug-proof
```

Unless an official public certification source exists, scanner and route data should be treated as evidence, not endorsement.

## Recommended Real-Wallet Preflight

1. Use a fresh wallet first.
2. Fund only minimal BNB.
3. Run `--print-config` before any send command.
4. Confirm the command uses BSC chain id `56`.
5. Confirm tax bps and royalty wallet.
6. Confirm the final CA on a BSC explorer.
7. Sync the creator wallet only after the launch is complete.
8. Publish CA only from official channels.

## Public Operating Principle

The SDK is credible when it is boring:

```text
local config -> local signature -> BSC transaction -> public CA -> registry display
```

This boundary should be used as the primary reference for SDK security reviews and operator onboarding.
