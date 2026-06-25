#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { Wallet, getAddress } from "ethers";

const DEFAULT_REGISTRY_URL = "https://www.b20x.xyz";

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

function registryUrl(pathname = "") {
  const base = env("B20X_REGISTRY_URL", DEFAULT_REGISTRY_URL).replace(/\/+$/, "");
  return `${base}${pathname}`;
}

async function getJson(pathname) {
  const response = await fetch(registryUrl(pathname), {
    headers: { Accept: "application/json" },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `registry request failed with ${response.status}`);
  }
  return data;
}

async function postJson(pathname, payload) {
  const response = await fetch(registryUrl(pathname), {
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

function nonce() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

async function main() {
  loadEnvFiles();

  const privateKey = required(env("B20X_REGISTRY_PRIVATE_KEY") ? "B20X_REGISTRY_PRIVATE_KEY" : "BSC_PRIVATE_KEY");
  const wallet = new Wallet(privateKey);
  const creatorWallet = getAddress(env("CREATOR_WALLET", wallet.address));

  if (creatorWallet !== wallet.address) {
    throw new Error("CREATOR_WALLET must match the signing private key");
  }

  const health = await getJson("/api/registry/health");
  if (!health.indexer?.enabled && !health.can_discover) {
    throw new Error(health.indexer?.reason || "registry indexer is not enabled");
  }

  const payload = {
    chain_id: 56,
    creator_wallet: creatorWallet,
    nonce: env("B20X_SYNC_NONCE", nonce()),
    issued_at: env("ISSUED_AT", new Date().toISOString()),
  };

  const dryRun = await postJson("/api/registry/sync", {
    ...payload,
    dry_run: true,
  });
  const signature = await wallet.signMessage(dryRun.message);
  const result = await postJson("/api/registry/sync", {
    ...payload,
    signature,
  });

  const launches = Array.isArray(result.launches) ? result.launches : [];
  console.log(
    JSON.stringify(
      {
        ok: true,
        registry: registryUrl(""),
        creator_wallet: creatorWallet,
        storage_mode: result.storage_mode || health.storage_mode,
        persistent: Boolean(result.persistent),
        preview_only: Boolean(result.preview_only),
        discovered_count: Number(result.discovered_count || launches.length || 0),
        saved_count: Number(result.saved_count || 0),
        launches: launches.map((launch) => ({
          name: launch.name,
          symbol: launch.symbol,
          ca: launch.ca,
          launch_tx: launch.launch_tx || "",
          proof: launch.proof,
          index_source: launch.index_source,
        })),
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(`registry-sync-wallet failed: ${error.message}`);
  process.exit(1);
});
