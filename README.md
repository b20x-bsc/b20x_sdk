# B20X Genesis SDK

B20X Genesis SDK is a local operator toolkit for BSC B20-concept launches. It prepares launch packets, normalizes token metadata, supports local creator-wallet signing, and syncs public launch evidence into the B20X registry.

```text
local config -> launch packet -> local signature -> BSC launch -> registry sync -> Launches display
```

## What This SDK Does

- Builds a BSC-only B20X launch packet.
- Validates token name, ticker, tax, route, and BSC chain id.
- Generates deterministic local packet digests for registry matching.
- Prints Four.meme/OpenFour operator plans.
- Runs the OpenFour SkillRoyalty create helper when explicitly requested.
- Signs wallet-sync or single-CA registry messages locally.
- Never asks the website to receive a private key.

## What This SDK Does Not Do

- It does not include self-hosted token contracts.
- It does not custody private keys.
- It does not replace BEP-20.
- It does not claim official third-party certification by itself.
- It does not guarantee token safety, liquidity, or price performance.

## Directory Layout

```text
config/token.example.toml       BSC-only config template
src/main.rs                     Rust CLI for packet/plan/scanner commands
scripts/openfour-skillroyalty-create.mjs
                                Local OpenFour create helper
scripts/registry-sync-wallet.mjs
                                Local wallet-sync signature helper
scripts/registry-submit.mjs     Fallback signed single-CA registry helper
scripts/goplus-check.sh         Minimal GoPlus token-security query
web/openfour-config.html        Local browser config page
docs/                           Public SDK documentation
```

## Install

```bash
cd outputs/b20x-sdk
npm install
cp .env.example .env.deployer
cp config/token.example.toml config/token.toml
```

Edit `.env.deployer` locally:

```bash
BSC_PRIVATE_KEY=0x...
BSC_RPC_URL=https://bsc-dataseed.binance.org/
B20X_REGISTRY_URL=https://www.b20x.xyz
```

Do not commit `.env.deployer`, `.env.local`, seed phrases, private keys, or API tokens.

## Rust CLI

Build:

```bash
cargo build --release
```

Validate config:

```bash
./target/release/b20x validate --config config/token.toml
```

Generate the launch packet:

```bash
./target/release/b20x launch-packet --config config/token.toml
```

Print operator plans:

```bash
./target/release/b20x fourmeme-plan --config config/token.toml
./target/release/b20x openfour-plan --config config/token.toml
```

Post-launch scanner check:

```bash
./target/release/b20x goplus --config config/token.toml --token 0xTokenCA
```

## Create Flow

First run a non-broadcast config check:

```bash
npm run b20x:create -- --print-config \
  --name "B20 Prime" \
  --symbol "B20P" \
  --description "B20 Prime genesis on BSC." \
  --buy-tax-bps 100 \
  --sell-tax-bps 100
```

When the config is correct, send from the local signer:

```bash
npm run b20x:create -- --send \
  --name "B20 Prime" \
  --symbol "B20P" \
  --description "B20 Prime genesis on BSC." \
  --buy-tax-bps 100 \
  --sell-tax-bps 100
```

The `--send` path reads the private key only from local environment files or shell variables. It does not send private keys to the B20X website or registry.

## Registry Sync

After the launch transaction confirms, sync the creator wallet:

```bash
npm run registry:sync-wallet
```

This signs a `B20X Wallet Sync` message locally, then asks the registry to discover CAs associated with the creator wallet.

Fallback single-CA submission:

```bash
TOKEN_ADDRESS=0xTokenCA \
LAUNCH_TX=0xLaunchTx \
TOKEN_NAME="B20 Prime" \
TOKEN_SYMBOL="B20P" \
npm run registry:submit
```

## Local Config Page

```bash
python3 -m http.server 4174 --directory web
```

Open:

```text
http://127.0.0.1:4174/openfour-config.html
```

The page generates config, commands, manifest JSON, and local digest previews.

## Safety Rules

- Use a fresh wallet for first tests.
- Fund only the amount needed for gas and test launch costs.
- Run `--print-config` before `--send`.
- Confirm `chain_id = 56`.
- Verify the final CA on a BSC explorer.
- Keep private keys out of Git, chat, screenshots, and website forms.

## Public Position

Recommended wording:

```text
B20X is a BSC launch record layer for B20-concept assets.
B20X records creator wallet, ticker, metadata, tax settings, CA, scanner state, signature, and registry visibility.
BSC settles. B20X records.
```
