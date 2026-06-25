# Launch Indexing

The launch collection should list tokens created through the B20X wrapper for Four.meme/OpenFour.

## Default Source

The first production version can be a small registry database:

```json
{
  "token": "0x...",
  "creator": "0x...",
  "name": "B20 Prime",
  "symbol": "B20P",
  "createdAt": "2026-06-23T10:00:00Z",
  "chain": "bsc",
  "route": "four.meme/openfour",
  "skill": "GoPlus SkillRoyalty",
  "taxBps": 100,
  "manifestDigest": "0x...",
  "status": "queued"
}
```

Rows are added after Four.meme returns a token address.

## Market Data Joins

Use one of:

- PancakeSwap pair events
- Dexscreener token API
- GMGN token API
- registry indexer

Suggested state machine:

1. `Queued`: token address known, pair not found.
2. `Live`: liquidity and swaps detected.
3. `Watch`: GoPlus/scanner status incomplete or risky.
4. `Archived`: launch removed from public promotion.

## GoPlus And SkillRoyalty

Store both:

- route setting: `GoPlus SkillRoyalty`
- scanner result: raw GoPlus response after the token exists

Only expose public badges after the scanner mapping is reviewed. Use precise labels such as `SkillRoyalty route` and `GoPlus checked`.

## Registry Rule

A launch should appear only when the creator wallet can be associated with the CA through wallet sync, route evidence, pinned snapshot verification, or an equivalent public registry source.
