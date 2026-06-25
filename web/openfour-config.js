const form = document.querySelector("#configForm");
const tomlOutput = document.querySelector("#tomlOutput");
const manifestOutput = document.querySelector("#manifestOutput");
const commandOutput = document.querySelector("#commandOutput");
const toast = document.querySelector("#toast");

const ZERO32 = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ZERO20 = "0x0000000000000000000000000000000000000000";

const RATE_BYTES = 136;
const MASK_64 = (1n << 64n) - 1n;
const ROUND_CONSTANTS = [
  0x0000000000000001n,
  0x0000000000008082n,
  0x800000000000808an,
  0x8000000080008000n,
  0x000000000000808bn,
  0x0000000080000001n,
  0x8000000080008081n,
  0x8000000000008009n,
  0x000000000000008an,
  0x0000000000000088n,
  0x0000000080008009n,
  0x000000008000000an,
  0x000000008000808bn,
  0x800000000000008bn,
  0x8000000000008089n,
  0x8000000000008003n,
  0x8000000000008002n,
  0x8000000000000080n,
  0x000000000000800an,
  0x800000008000000an,
  0x8000000080008081n,
  0x8000000000008080n,
  0x0000000080000001n,
  0x8000000080008008n,
];

const ROTATION_OFFSETS = [
  0, 1, 62, 28, 27,
  36, 44, 6, 55, 20,
  3, 10, 43, 25, 39,
  41, 45, 15, 21, 8,
  18, 2, 61, 56, 14,
];

function value(name) {
  const node = form.elements[name];
  if (!node) return "";
  if (node.type === "checkbox") return node.checked;
  return String(node.value || "").trim();
}

function numberValue(name, fallback = 0) {
  const parsed = Number(value(name));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bpsFromPercent(name) {
  return Math.max(0, Math.round(numberValue(name) * 100));
}

function taxBpsFromPercent(name) {
  return Math.max(100, Math.min(1000, Math.round(numberValue(name, 1) * 100)));
}

function rangeBps(name) {
  return Math.max(0, Math.round(numberValue(name) * 100));
}

function escapeToml(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeTuple(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function isAddress(text) {
  return /^0x[a-fA-F0-9]{40}$/.test(text) && text.toLowerCase() !== ZERO20.toLowerCase();
}

function isHash32(text) {
  return /^0x[a-fA-F0-9]{64}$/.test(text);
}

function rotl64(value64, shift) {
  if (shift === 0) return value64 & MASK_64;
  const bits = BigInt(shift);
  return ((value64 << bits) | (value64 >> (64n - bits))) & MASK_64;
}

function keccakF1600(state) {
  for (let round = 0; round < 24; round += 1) {
    const c = new Array(5).fill(0n);
    const d = new Array(5).fill(0n);
    const b = new Array(25).fill(0n);

    for (let x = 0; x < 5; x += 1) {
      c[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x += 1) {
      d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        state[x + 5 * y] = (state[x + 5 * y] ^ d[x]) & MASK_64;
      }
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        const source = x + 5 * y;
        const target = y + 5 * ((2 * x + 3 * y) % 5);
        b[target] = rotl64(state[source], ROTATION_OFFSETS[source]);
      }
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        const index = x + 5 * y;
        state[index] = (b[index] ^ ((~b[((x + 1) % 5) + 5 * y] & MASK_64) & b[((x + 2) % 5) + 5 * y])) & MASK_64;
      }
    }
    state[0] = (state[0] ^ ROUND_CONSTANTS[round]) & MASK_64;
  }
}

function keccak256(input) {
  const bytes = Array.from(new TextEncoder().encode(input));
  bytes.push(0x01);
  while (bytes.length % RATE_BYTES !== RATE_BYTES - 1) bytes.push(0);
  bytes.push(0x80);

  const state = new Array(25).fill(0n);
  for (let offset = 0; offset < bytes.length; offset += RATE_BYTES) {
    for (let i = 0; i < RATE_BYTES; i += 1) {
      const lane = Math.floor(i / 8);
      state[lane] ^= BigInt(bytes[offset + i]) << (8n * BigInt(i % 8));
      state[lane] &= MASK_64;
    }
    keccakF1600(state);
  }

  const out = [];
  while (out.length < 32) {
    for (let i = 0; i < RATE_BYTES && out.length < 32; i += 1) {
      const lane = Math.floor(i / 8);
      out.push(Number((state[lane] >> (8n * BigInt(i % 8))) & 0xffn));
    }
    if (out.length < 32) keccakF1600(state);
  }
  return `0x${out.map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function collectConfig() {
  const customTaxBps = taxBpsFromPercent("customTax");
  const config = {
    name: value("name"),
    symbol: value("symbol"),
    decimals: Number(value("decimals") || 18),
    description: value("description"),
    supplyCap: value("supplyCap"),
    initialSupply: value("initialSupply"),
    admin: value("admin"),
    initialReceiver: value("initialReceiver"),
    contractURI: value("contractURI"),
    registry: value("registry"),
    core: value("core"),
    feeRouter: value("feeRouter"),
    tools: value("tools"),
    goplusSkill: value("goplusSkill"),
    royaltyWallet: value("royaltyWallet"),
    buyTaxBps: customTaxBps,
    sellTaxBps: customTaxBps,
    royaltyBps: bpsFromPercent("royaltyFee"),
    liquidityBps: rangeBps("liquidity"),
    marketingBps: rangeBps("marketing"),
    developmentBps: rangeBps("development"),
    communityBps: rangeBps("community"),
    allowlistRoot: isHash32(value("allowlistRoot")) ? value("allowlistRoot") : ZERO32,
    requireGoplus: Boolean(value("requireGoplus")),
    pauseTransfer: Boolean(value("pauseTransfer")),
    pauseMint: Boolean(value("pauseMint")),
    pauseBurn: Boolean(value("pauseBurn")),
    blocklist: Boolean(value("blocklist")),
    memoEvents: Boolean(value("memoEvents")),
    limitPerTx: value("limitPerTx") || "0",
  };

  const seed = JSON.stringify(config);
  config.salt = keccak256(`${config.name}:${config.symbol}:${config.admin}:${config.registry}`);
  config.manifestDigest = keccak256(`manifest:${seed}`);
  config.metadataDigest = keccak256(`metadata:${config.name}:${config.symbol}:${config.description}:${config.contractURI}`);
  config.evidenceHash = keccak256(`goplus:${config.symbol}:${config.buyTaxBps}:${config.sellTaxBps}:${config.requireGoplus}`);
  return config;
}

function launchParamsTuple(config) {
  const cap = `${config.supplyCap}${"0".repeat(config.decimals)}`;
  const initial = `${config.initialSupply}${"0".repeat(config.decimals)}`;
  return `("${escapeTuple(config.name)}","${escapeTuple(config.symbol)}",${config.decimals},${cap},${initial},${config.admin},${config.initialReceiver},"${escapeTuple(config.contractURI)}",${config.salt})`;
}

function openFourTuple(config) {
  return `(${config.registry},${config.core},${config.feeRouter},${config.tools},${config.goplusSkill},${config.royaltyWallet},${config.buyTaxBps},${config.sellTaxBps},${config.royaltyBps},${config.liquidityBps},${config.marketingBps},${config.developmentBps},${config.communityBps},${config.allowlistRoot},${config.manifestDigest},${config.metadataDigest},${config.requireGoplus})`;
}

function buildToml(config) {
  return `# B20X BSC-only genesis pack
# Private keys never belong in this file. Use BSC_PRIVATE_KEY in your shell.

name = "${escapeToml(config.name)}"
symbol = "${escapeToml(config.symbol)}"
decimals = ${config.decimals}
supply_cap_units = "${escapeToml(config.supplyCap)}"
initial_supply_units = "${escapeToml(config.initialSupply)}"
admin = "${config.admin}"
initial_receiver = "${config.initialReceiver}"
contract_uri = "${escapeToml(config.contractURI)}"
salt = "${config.salt}"

[b20x]
concept = "B20"
chain_lock = "BSC_ONLY"
genesis_schema = "b20x.bsc.genesis.v1"
attestation = "SkillRoyalty"

[deploy]
chain_id = 56
rpc_url_env = "BSC_RPC_URL"
private_key_env = "BSC_PRIVATE_KEY"

[goplus]
enabled = true
base_url = "https://api.gopluslabs.io/api/v1/token_security"

[fourmeme]
mode = "fourmeme_openfour_skillroyalty"
skill = "GoPlus SkillRoyalty"
create_url = "https://four.meme/zh-TW/create-token"

[openfour]
registry = "${config.registry}"
core = "${config.core}"
fee_router = "${config.feeRouter}"
tools = "${config.tools}"
goplus_skill_royalty = "${config.goplusSkill}"
royalty_wallet = "${config.royaltyWallet}"
buy_tax_bps = ${config.buyTaxBps}
sell_tax_bps = ${config.sellTaxBps}
royalty_bps = ${config.royaltyBps}
liquidity_bps = ${config.liquidityBps}
marketing_bps = ${config.marketingBps}
development_bps = ${config.developmentBps}
community_bps = ${config.communityBps}
allowlist_root = "${config.allowlistRoot}"
manifest_digest = "${config.manifestDigest}"
metadata_digest = "${config.metadataDigest}"
require_goplus_auth = ${config.requireGoplus}
`;
}

function buildManifest(config) {
  return JSON.stringify(
    {
      schema: "b20x.bsc.genesis.v1",
      generatedAt: new Date().toISOString(),
      chainGate: {
        chain: "BSC",
        chainId: 56,
        admissibility: "BSC_ONLY",
      },
      b20: {
        concept: "B20",
        primitive: "salted genesis packet",
        attestation: "SkillRoyalty",
        taxVectorBps: [config.buyTaxBps, config.sellTaxBps],
      },
      token: {
        name: config.name,
        symbol: config.symbol,
        decimals: config.decimals,
        description: config.description,
        supplyCapUnits: config.supplyCap,
        initialSupplyUnits: config.initialSupply,
        admin: config.admin,
        initialReceiver: config.initialReceiver,
        contractURI: config.contractURI,
        salt: config.salt,
      },
      openfour: {
        registry: config.registry,
        core: config.core,
        feeRouter: config.feeRouter,
        tools: config.tools,
        goplusSkillRoyalty: config.goplusSkill,
        royaltyWallet: config.royaltyWallet,
        buyTaxBps: config.buyTaxBps,
        sellTaxBps: config.sellTaxBps,
        royaltyBps: config.royaltyBps,
        distributionBps: {
          liquidity: config.liquidityBps,
          marketing: config.marketingBps,
          development: config.developmentBps,
          community: config.communityBps,
        },
        allowlistRoot: config.allowlistRoot,
        requireGoPlusAuth: config.requireGoplus,
      },
      wrapper: {
        role: "B20X is a BSC-only B20 concept genesis surface and launch index.",
        deploysOwnTokenContract: false,
        defaultSkill: "SkillRoyalty",
      },
      digests: {
        manifestDigest: config.manifestDigest,
        metadataDigest: config.metadataDigest,
        evidenceHash: config.evidenceHash,
      },
    },
    null,
    2
  );
}

function buildCommands(config) {
  const launchParams = launchParamsTuple(config);
  const openfourConfig = openFourTuple(config);
  return `cd outputs/b20x-sdk

# 1. Save the generated config as config/token.toml.
cargo run -- validate --config config/token.toml
cargo run -- fourmeme-plan --config config/token.toml
cargo run -- launch-packet --config config/token.toml

# 2. Open Four.meme and create with Open Mode:
# https://four.meme/zh-TW/create-token
#
# Use:
# - chain: BNB / BSC
# - mode: Open Mode
# - skill: GoPlus SkillRoyalty
# - token name: ${config.name}
# - ticker: ${config.symbol}
# - custom tax: ${config.buyTaxBps / 100}%
# - metadata URI: ${config.contractURI}
#
# OpenFour tuple, for adapter/debug tooling:
# launchParams='${launchParams}'
# openfourConfig='${openfourConfig}'
#
# 3. After Four.meme returns a token address, run:
cargo run -- goplus --config config/token.toml --token 0xTOKEN
`;
}

function updateSliderOutputs() {
  for (const name of ["liquidity", "marketing", "development", "community"]) {
    const output = document.querySelector(`#${name}Out`);
    if (output) output.value = `${value(name)}%`;
  }
}

function updateValidation(config) {
  const state = document.querySelector("#authState");
  const invalid = [];
  if (!isAddress(config.admin)) invalid.push("admin");
  if (!isAddress(config.initialReceiver)) invalid.push("receiver");
  if (!isAddress(config.royaltyWallet)) invalid.push("royalty wallet");
  if (!isAddress(config.goplusSkill)) invalid.push("GoPlus skill");
  if (
    config.buyTaxBps < 100 ||
    config.sellTaxBps < 100 ||
    config.buyTaxBps > 1000 ||
    config.sellTaxBps > 1000
  ) {
    invalid.push("tax 1%-10%");
  }
  if (invalid.length) {
    state.textContent = `Check ${invalid.join(", ")}`;
    state.style.color = "#ffce4f";
  } else {
    state.textContent = "Config ready";
    state.style.color = "var(--green)";
  }
}

function updateOutputs() {
  updateSliderOutputs();
  const config = collectConfig();
  document.querySelector("#saltOutput").value = config.salt;
  document.querySelector("#manifestDigestOutput").value = config.manifestDigest;
  document.querySelector("#metadataDigestOutput").value = config.metadataDigest;
  document.querySelector("#evidenceHashOutput").value = config.evidenceHash;
  updatePreview(config);
  tomlOutput.textContent = buildToml(config);
  manifestOutput.textContent = buildManifest(config);
  commandOutput.textContent = buildCommands(config);
  updateValidation(config);
}

function updatePreview(config) {
  const name = document.querySelector("#previewName");
  const symbol = document.querySelector("#previewSymbol");
  const fees = document.querySelector("#previewFees");
  if (name) name.textContent = config.name || "Token Name";
  if (symbol) symbol.textContent = `$${(config.symbol || "SYMBOL").toUpperCase()}`;
  if (fees) {
    const tax = (config.buyTaxBps / 100).toFixed(config.buyTaxBps % 100 === 0 ? 0 : 1);
    fees.textContent = `${tax}% custom tax`;
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 1400);
}

document.addEventListener("input", (event) => {
  if (event.target.closest("#configForm")) updateOutputs();
});

document.addEventListener("click", async (event) => {
  const tab = event.target.closest("[data-tab]");
  if (tab) {
    document.querySelectorAll("[data-tab]").forEach((button) => button.classList.toggle("active", button === tab));
    const target = tab.dataset.tab;
    tomlOutput.hidden = target !== "toml";
    manifestOutput.hidden = target !== "manifest";
    commandOutput.hidden = target !== "commands";
  }

  const copyButton = event.target.closest("[data-copy]");
  if (copyButton) {
    const target = document.querySelector(copyButton.dataset.copy);
    if (target) {
      await navigator.clipboard.writeText(target.textContent);
      showToast("Copied");
    }
  }

  const contract = event.target.closest(".contract-card");
  if (contract && contract.dataset.contract !== "goplus") {
    contract.classList.toggle("selected");
  }

  if (event.target.id === "recheckButton") {
    updateOutputs();
    showToast("Checked");
  }
});

if (keccak256("") !== "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470") {
  console.warn("Keccak self-check failed");
}

updateOutputs();
