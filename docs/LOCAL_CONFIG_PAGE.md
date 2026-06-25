# Local B20X Four.meme Deploy Page

The local page lives at:

```text
web/openfour-config.html
```

Run it with:

```bash
python3 -m http.server 4174 --directory web
```

Then open:

```text
http://127.0.0.1:4174/openfour-config.html
```

## Frontend

The visible page is intentionally small: logo upload, token name, symbol, BSC route, optional description/social links, and one custom tax field constrained to 1%-10%. The generated launch config keeps the route locked to Four.meme OpenFour with GoPlus SkillRoyalty.

## Outputs

- `token.toml`: copy into `config/token.toml`.
- `manifest.json`: local launch packet for review and storage.
- `commands`: Rust launch-pack commands plus Four.meme operator steps.

## Hashes

The page includes a small Keccak-256 implementation and self-checks against the Ethereum empty-string hash:

```text
0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470
```

The page-generated hashes are local packet hashes. They are used to connect the B20X draft, the Four.meme submission, and the launch collection row.

## Safety

- The page does not ask for or store a private key.
- The generated command block does not ask for a private key.
- Keep `config/token.toml` out of commits if it contains production addresses or operational metadata.
