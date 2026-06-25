# Architecture

## Product Shape

B20X Genesis SDK is a local operator toolkit for BSC B20-concept launches. It prepares launch packets, local signing flows, registry sync evidence, and scanner checks.

```text
Local config page
  -> token.toml
  -> B20X launch packet
  -> local signer execution
  -> BSC token address
  -> wallet sync signature
  -> B20X launch collection index
```

## Layers

1. Local deploy page
   - Captures token name, ticker, image, socials, and custom tax.
   - Keeps the route fixed to Four.meme + GoPlus SkillRoyalty.
   - Emits `token.toml`, manifest JSON, and operator commands.

2. Rust CLI
   - Reads launch config.
   - Emits `fourmeme-plan`.
   - Emits `launch-packet`.
   - Emits OpenFour tuple/debug payloads.
   - Runs post-launch GoPlus token-security checks.

3. Node helpers
   - Run local `--print-config` preflight.
   - Run explicit `--send` execution when the operator provides a local signer.
   - Sign wallet-sync and registry-submit messages locally.

4. Launch index
   - Stores token addresses launched through the B20X wrapper.
   - Joins token rows with scanner, DEX, or registry-indexer data.
   - Displays signer, CA, source, scanner state, and publication status.

## Manifest

The SDK emits:

```json
{
  "schema": "b20x.fourmeme.openfour.launch.v1",
  "route": {
    "provider": "four.meme",
    "mode": "Open Mode",
    "skill": "GoPlus SkillRoyalty",
    "chain": "BSC"
  }
}
```

Use the manifest to connect the local launch draft, the Four.meme submission, and the final token row.

## Why Rust Here

Rust is only the local operator/SDK layer:

- config parsing
- launch packet generation
- tuple/debug payload generation
- post-launch scanner commands

The user-facing SDK surface remains local-first: inspect config, sign locally, then sync public launch evidence.

## Production Roadmap

- Stabilize packet schema versions.
- Add public registry adapters.
- Add more scanner panels for liquidity, ownership, and tax settings.
- Add documented launch-route integrations as they become available.
