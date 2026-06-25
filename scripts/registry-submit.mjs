#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { Wallet, getAddress } from "ethers";

const DEFAULT_REGISTRY_URL = "https://www.b20x.xyz";
const ZERO_HASH = "0x0000000000000000000000000000000000000000000000000000000000000000";

function unquote(value) {
  const text = String(value || "").trim();
  if (
    (text.startsWith("\"") && text.endsWith("\"")) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    return text.slice(1, -1);
  }
  return text;
}

function loadEnvFiles(files = [".env.deployer", ".env.local", ".env"]) {
  for (const file of files) {
    const fullPath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(fullPath)) continue;
    const text = fs.readFileSync(fullPath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const clean = trimmed.startsWith("export ") ? trimmed.slice(7).trim() : trimmed;
      const index = clean.indexOf("=");
      if (index <= 0) continue;
      const key = clean.slice(0, index).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if (process.env[key] === undefined) {
        process.env[key] = unquote(clean.slice(index + 1));
      }
    }
  }
}

function env(name, fallback = "") {
  return process.env[name] || fallback;
}

function required(name) {
  const value = env(name).trim();
  if (!value) {
    throw new Error(`missing env ${name}`);
  }
  return value;
}

function normalizeDigest(value) {
  const text = String(value || "").trim();
  if (!text) return ZERO_HASH;
  if (/^0x[0-9a-fA-F]{64}$/.test(text)) return text.toLowerCase();
  throw new Error("digest values must be 32-byte hex strings");
}

function normalizeBps(name) {
  const value = env(name, "0");
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000) {
    throw new Error(`${name} must be an integer between 0 and 1000`);
  }
  return parsed;
}

function registryUrl(path) {
  const base = env("B20X_REGISTRY_URL", DEFAULT_REGISTRY_URL).replace(/\/+$/, "");
  return `${base}${path}`;
}

async function postJson(path, payload) {
  const response = await fetch(registryUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `registry request failed with ${response.status}`);
  }
  return data;
}

async function getJson(path) {
  const response = await fetch(registryUrl(path), { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `registry request failed with ${response.status}`);
  }
  return data;
}

async function main() {
  loadEnvFiles();

  const privateKey = required(env("B20X_REGISTRY_PRIVATE_KEY") ? "B20X_REGISTRY_PRIVATE_KEY" : "BSC_PRIVATE_KEY");
  const wallet = new Wallet(privateKey);
  const creatorWallet = getAddress(env("CREATOR_WALLET", wallet.address));

  if (creatorWallet !== wallet.address) {
    throw new Error("CREATOR_WALLET must match the signing private key");
  }

  const payload = {
    chain_id: 56,
    ca: getAddress(required("TOKEN_ADDRESS")),
    creator_wallet: creatorWallet,
    name: required("TOKEN_NAME"),
    symbol: required("TOKEN_SYMBOL").toUpperCase(),
    manifest_digest: normalizeDigest(env("MANIFEST_DIGEST")),
    metadata_digest: normalizeDigest(env("METADATA_DIGEST")),
    buy_tax_bps: normalizeBps("BUY_TAX_BPS"),
    sell_tax_bps: normalizeBps("SELL_TAX_BPS"),
    launch_tx: required("LAUNCH_TX").toLowerCase(),
    issued_at: env("ISSUED_AT", new Date().toISOString()),
  };

  const health = await getJson("/api/registry/health");
  if (!health.persistent && env("B20X_ALLOW_NONPERSISTENT_SUBMIT") !== "true") {
    throw new Error("registry is not persistent yet; set B20X_ALLOW_NONPERSISTENT_SUBMIT=true only for demos");
  }

  const dryRun = await postJson("/api/registry/launches", {
    ...payload,
    dry_run: true,
  });

  const signature = await wallet.signMessage(dryRun.message);
  const result = await postJson("/api/registry/launches", {
    ...payload,
    signature,
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        registry: registryUrl(""),
        creator_wallet: creatorWallet,
        ca: payload.ca,
        registry_status: result.launch?.verification_status || "submitted",
        launch: result.launch,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(`registry-submit failed: ${error.message}`);
  process.exit(1);
});
