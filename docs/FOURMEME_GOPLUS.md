# Four.meme And GoPlus SkillRoyalty

## Positioning

B20X uses Four.meme + GoPlus SkillRoyalty capabilities. It is a wrapper, launch-pack generator, and collection index for that route.

Use this public wording:

```text
B20X uses Four.meme OpenFour with GoPlus SkillRoyalty selected by default.
```

Do not say:

```text
B20X is official GoPlus certified.
B20X replaces Four.meme.
B20X deploys its own token contract by default.
```

## Current Integration Status

The SDK provides a local OpenFour SkillRoyalty helper and a non-broadcast preflight mode.

- `npm run b20x:create -- --print-config` normalizes launch input locally.
- `npm run b20x:create -- --send` executes only when the operator explicitly asks to send.
- `b20x fourmeme-plan` prints the route plan.
- `b20x launch-packet` prints manifest JSON and OpenFour/debug payloads.
- `b20x goplus` runs a post-launch GoPlus token-security query.

## OpenFour Addresses

The Four.meme create-token page source exposed these BSC contract names and addresses when this repo was generated:

```text
OpenFourRegistry   0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94
OpenFourCore       0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3
OpenFourFeeRouter  0x7383B244B416Db16Aa9dd0AB7C296Aa60255B9A2
OpenFourTools      0x97DA82f56FEF1A0B974587a48135fa9dA2A4E905
```

Treat them as configurable defaults. Verify them before production use.

## Manual Four.meme Flow

1. Open `https://four.meme/zh-TW/create-token`.
2. Select Open Mode.
3. Select `GoPlus SkillRoyalty`.
4. Enter token name, ticker, description, image, socials, tax, and BNB funding details.
5. Confirm through the connected wallet.
6. Copy the token address.
7. Open the B20X launch collection and sync the creator wallet so the registry/indexer can discover the token address.
8. Run:

```bash
b20x goplus --config config/token.toml --token 0xTokenAddress
```

## GoPlus Check

The default SDK endpoint is:

```text
https://api.gopluslabs.io/api/v1/token_security/{chain_id}?contract_addresses={token}
```

For BSC, `chain_id = 56`.

Treat GoPlus as scanner evidence, not a guarantee. Public badges should say `GoPlus checked` or `SkillRoyalty route`, not `officially certified`, unless Four.meme/GoPlus provides explicit certification semantics.

## Security Boundary

The create helper reads private keys only from the local operator environment. The B20X website and registry should receive only public launch evidence, wallet signatures, CA data, and scanner summaries.
