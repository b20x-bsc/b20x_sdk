#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  AbiCoder,
  Contract,
  JsonRpcProvider,
  Wallet,
  formatEther,
  getAddress,
  parseUnits,
  zeroPadValue,
} from "ethers";

const FOUR_MEME_API = "https://four.meme/meme-api";
const BSC_RPC_URL = "https://bsc-dataseed.binance.org/";
const PRESET_ID = 1778027615723n;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const ZERO_HASH = "0x0000000000000000000000000000000000000000000000000000000000000000";
const OPENFOUR_CORE = "0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3";
const OPENFOUR_TOOLS = "0x97DA82f56FEF1A0B974587a48135fa9dA2A4E905";

const CREATE_ARG_OLD =
  "tuple(uint256,uint256,uint256,uint256,uint256,bool,tuple(string,string,string,uint256,uint256,uint256,address,bytes32,bytes,bytes,bytes,bytes,bytes))";
const CREATE_ARG_NEW =
  "tuple(uint256,uint256,uint256,uint256,uint256,bool,tuple(string,string,string,uint256,uint256,uint256,address,bytes32,bytes,bytes,bytes,bytes,bytes,bytes))";

const TOOLS_ABI = [
  "function getPresetEncodeSchemas(uint256 presetId) view returns ((string kind,uint8 version,(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)[] params) tokenSchema,(string kind,uint8 version,(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)[] params) vaultSchema,(string kind,uint8 version,(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)[] params) curveSchema,(string kind,uint8 version,(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)[] params) tradeSchema,(string kind,uint8 version,(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)[] params) migrateSchema,(string kind,uint8 version,(string name,string abiType,uint8 decimals,bool optional,string title,string defaultValue,string hint,string minValue,string maxValue)[] params) customDataSchema)",
];

const CORE_ABI = [
  "function createToken(bytes createArgs, bytes signature) payable returns (address token)",
];

const coder = AbiCoder.defaultAbiCoder();

function usage() {
  console.log(`Usage:
  npm run openfour:create -- [options]

Options:
  --print-config            Print normalized local config without private key, network, or broadcast.
  --send                    Send the BSC transaction after simulation succeeds.
  --name <name>             Token name. Default: B20X SkillRoyalty Test
  --symbol <symbol>         Token ticker. Default: B20X + timestamp suffix
  --description <text>      Token description.
  --website <url>           Optional website URL.
  --twitter <url>           Optional X/Twitter URL.
  --telegram <url>          Optional Telegram URL.
  --logo <path>             PNG/JPEG/WEBP/GIF logo file. Default: generated B20X PNG.
  --buy-tax-bps <bps>       Buy tax in basis points, 100-1000. Default: 100
  --sell-tax-bps <bps>      Sell tax in basis points, 100-1000. Default: 100
  --rate-founder <pct>      Tax split to founder. Default: 70
  --rate-holder <pct>       Tax split to holders. Default: 15
  --rate-burn <pct>         Tax split to burn. Default: 0
  --rate-liquidity <pct>    Tax split to liquidity. Default: 15
  --presale-quote <bnb>     Optional BNB presale quote. Default: 0

Env:
  BSC_PRIVATE_KEY / DEPLOYER_PRIVATE_KEY / CREATOR_PRIVATE_KEY / PRIVATE_KEY
  BSC_RPC_URL
`);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === "--help" || item === "-h") {
      args.help = true;
      continue;
    }
    if (item === "--send" || item === "--print-config") {
      args[item.slice(2)] = true;
      continue;
    }
    if (!item.startsWith("--")) {
      throw new Error(`unexpected argument ${item}`);
    }
    const key = item.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`missing value for ${item}`);
    }
    args[key] = value;
    i += 1;
  }
  return args;
}

function unquote(value) {
  const text = String(value || "").trim();
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    return text.slice(1, -1);
  }
  return text;
}

function loadEnvFiles(files = [".env.deployer", ".env.local", ".env"]) {
  const env = {};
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
      env[key] = unquote(clean.slice(index + 1));
      if (process.env[key] === undefined) process.env[key] = env[key];
    }
  }
  return env;
}

function env(name, fallback = "") {
  return process.env[name] || fallback;
}

function privateKeyFromEnv() {
  const value =
    env("BSC_PRIVATE_KEY") ||
    env("DEPLOYER_PRIVATE_KEY") ||
    env("CREATOR_PRIVATE_KEY") ||
    env("PRIVATE_KEY");
  if (!value) {
    throw new Error("missing private key env in .env.deployer");
  }
  return value;
}

function integerArg(name, value, fallback, min, max) {
  const raw = value === undefined || value === null || String(value).trim() === "" ? fallback : value;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return parsed;
}

function normalizeSymbol(value) {
  const text = String(value || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,20}$/.test(text)) {
    throw new Error("symbol must be 2-20 alphanumeric characters");
  }
  return text;
}

async function api(pathname, options = {}) {
  const response = await fetch(`${FOUR_MEME_API}${pathname}`, {
    method: options.method || "GET",
    headers: {
      ...(options.json ? { "content-type": "application/json" } : {}),
      ...(options.token ? { "meme-web-access": options.token } : {}),
      ...(options.headers || {}),
    },
    body: options.json ? JSON.stringify(options.json) : options.body,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  if (!response.ok) {
    throw new Error(`Four.meme HTTP ${response.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

async function login(wallet) {
  const nonce = await api("/v1/private/user/nonce/generate", {
    method: "POST",
    json: {
      accountAddress: wallet.address,
      verifyType: "LOGIN",
      networkCode: "BSC",
    },
  });
  if (nonce.code !== 0 || !nonce.data) throw new Error(`nonce failed: ${nonce.msg}`);

  const signature = await wallet.signMessage(`You are sign in Meme ${nonce.data}`);
  const loginResult = await api("/v1/private/user/login/dex", {
    method: "POST",
    json: {
      region: "WEB",
      langType: "EN",
      loginIp: "",
      inviteCode: "",
      verifyInfo: {
        address: wallet.address,
        networkCode: "BSC",
        signature,
        verifyType: "LOGIN",
      },
      walletName: "B20X SDK",
    },
  });
  if (loginResult.code !== 0 || !loginResult.data) {
    throw new Error(`login failed: ${loginResult.msg}`);
  }
  return loginResult.data;
}

function crc32(buffer) {
  if (!crc32.table) {
    crc32.table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crc32.table[n] = c >>> 0;
    }
  }

  let c = 0xffffffff;
  for (const byte of buffer) c = crc32.table[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function generatedLogo(size = 256) {
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x += 1) {
      const i = 1 + x * 4;
      const ring = Math.hypot(x - size / 2, y - size / 2);
      const on = ring < size * 0.33 && ring > size * 0.21;
      row[i] = on ? 246 : 12;
      row[i + 1] = on ? 190 : 13;
      row[i + 2] = on ? 56 : 16;
      row[i + 3] = 255;
    }
    rows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function logoFile(pathname) {
  if (!pathname) {
    return { bytes: generatedLogo(), type: "image/png", name: "b20x-openfour.png" };
  }
  const fullPath = path.resolve(process.cwd(), pathname);
  const ext = path.extname(fullPath).toLowerCase();
  const type =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : ext === ".gif"
          ? "image/gif"
          : "image/png";
  return { bytes: fs.readFileSync(fullPath), type, name: path.basename(fullPath) };
}

async function uploadLogo(token, logoPath) {
  const file = logoFile(logoPath);
  const form = new FormData();
  form.append("file", new Blob([file.bytes], { type: file.type }), file.name);
  const result = await api("/v1/private/token/upload", {
    method: "POST",
    token,
    body: form,
  });
  if (result.code !== 0 || !result.data) throw new Error(`logo upload failed: ${result.msg}`);
  return result.data;
}

function schemaToPlain(schema) {
  return {
    kind: schema.kind,
    version: Number(schema.version),
    params: Array.from(schema.params).map((param) => ({
      name: param.name,
      abiType: param.abiType,
      decimals: Number(param.decimals),
      optional: Boolean(param.optional),
      defaultValue: param.defaultValue,
    })),
  };
}

function defaultFormData(schema) {
  const output = {};
  for (const param of schema.params) {
    if (param.defaultValue !== "") output[param.name] = param.defaultValue;
  }
  return output;
}

function encodeParam(param, formData) {
  const raw = formData[param.name];
  const text = String(raw ?? "").trim();
  if (raw === undefined || raw === null || text === "") {
    if (param.optional) {
      if (param.abiType === "address") return ZERO_ADDRESS;
      if (param.abiType === "bytes32") return ZERO_HASH;
      if (param.abiType === "bytes") return "0x";
      if (param.abiType === "bool") return false;
      return 0n;
    }
    throw new Error(`required schema param missing: ${param.name}`);
  }

  if (param.abiType === "bool") return raw === true || text === "true" || text === "1";
  if (param.abiType === "address") return getAddress(text);
  if (param.abiType === "string") return text;
  if (param.abiType === "bytes32") return zeroPadValue(text || ZERO_HASH, 32);
  if (param.abiType === "bytes") return text || "0x";
  if (param.decimals > 0) return parseUnits(text, param.decimals);
  return BigInt(text);
}

function encodeModuleParams(schema, formData) {
  if (!schema.params.length) return "0x";
  const types = schema.params.map((param) => param.abiType);
  const values = schema.params.map((param) => encodeParam(param, formData));
  return coder.encode([`tuple(${types.join(",")})`], [values]);
}

async function openFourSchemas(provider) {
  const tools = new Contract(env("OPENFOUR_TOOLS", OPENFOUR_TOOLS), TOOLS_ABI, provider);
  const schemas = await tools.getPresetEncodeSchemas(PRESET_ID);
  return {
    token: schemaToPlain(schemas[0]),
    vault: schemaToPlain(schemas[1]),
    curve: schemaToPlain(schemas[2]),
    trade: schemaToPlain(schemas[3]),
    migrate: schemaToPlain(schemas[4]),
    customData: schemaToPlain(schemas[5]),
  };
}

async function bnbConfig() {
  const [publicConfig, templateConfig] = await Promise.all([
    api("/v1/public/config"),
    api(`/v1/public/token_template/config?templateId=${PRESET_ID}`),
  ]);
  if (publicConfig.code !== 0) throw new Error(`public config failed: ${publicConfig.msg}`);
  if (templateConfig.code !== 0) throw new Error(`template config failed: ${templateConfig.msg}`);
  const bnb = publicConfig.data.find((item) => item.symbol === "BNB");
  const template = templateConfig.data.find((item) => item.symbol === "BNB");
  if (!bnb || !template) throw new Error("BNB OpenFour config not found");
  return { ...bnb, ...template, nativeSymbol: "BNB" };
}

function normalizeCreateArg(createArg) {
  try {
    const [decoded] = coder.decode([CREATE_ARG_NEW], createArg);
    return { createArgs: createArg, decoded };
  } catch {
    const [oldDecoded] = coder.decode([CREATE_ARG_OLD], createArg);
    const normalized = Array.from(oldDecoded);
    normalized[6] = [...Array.from(oldDecoded[6]), "0x"];
    return {
      createArgs: coder.encode([CREATE_ARG_NEW], [normalized]),
      decoded: normalized,
    };
  }
}

async function tokenCreatePayload({ token, logoUrl, launch, moduleParams, config }) {
  const payload = {
    name: launch.name,
    shortName: launch.symbol,
    desc: launch.description,
    templateId: Number(PRESET_ID),
    imgUrl: logoUrl,
    symbol: config.nativeSymbol,
    raisedAmount: config.raisedAmount,
    saleAmount: Number(config.saleAmount),
    totalSupply: Number(config.totalSupply),
    presaleQuote: launch.presaleQuote,
    feePlan: false,
    initParams: {
      curveParams: moduleParams.curveParams,
      migrateParams: moduleParams.migrateParams,
      tokenParams: moduleParams.tokenParams,
      tradeParams: moduleParams.tradeParams,
      vaultParams: "0x",
      customDataParams: "0x",
    },
  };
  if (launch.website) payload.webUrl = launch.website;
  if (launch.twitter) payload.twitterUrl = launch.twitter;
  if (launch.telegram) payload.telegramUrl = launch.telegram;
  const result = await api("/v1/private/token_template/token/create", {
    method: "POST",
    token,
    json: payload,
  });
  if (result.code !== 0 || !result.data?.createArg || !result.data?.signature) {
    throw new Error(`token create API failed: ${result.msg}`);
  }
  return result.data;
}

function launchConfig(args, wallet = null) {
  const suffix = String(Date.now()).slice(-6);
  const name = String(args.name || env("TOKEN_NAME") || "B20X SkillRoyalty Test").trim();
  const symbol = normalizeSymbol(args.symbol || env("TOKEN_SYMBOL") || `B20X${suffix}`);
  const description = String(
    args.description ||
      env("TOKEN_DESCRIPTION") ||
      "B20X SkillRoyalty route test launch on BSC.",
  ).trim();
  const buyTaxBps = integerArg("buy tax", args["buy-tax-bps"] || env("BUY_TAX_BPS"), "100", 100, 1000);
  const sellTaxBps = integerArg(
    "sell tax",
    args["sell-tax-bps"] || env("SELL_TAX_BPS"),
    "100",
    100,
    1000,
  );
  const presaleQuote = Number(args["presale-quote"] || env("PRESALE_QUOTE") || 0);
  if (!Number.isFinite(presaleQuote) || presaleQuote < 0) {
    throw new Error("presale quote must be a non-negative number");
  }
  const rateFounder = integerArg(
    "rate founder",
    args["rate-founder"] || env("TAX_RATE_FOUNDER"),
    "70",
    0,
    100,
  );
  const rateHolder = integerArg(
    "rate holder",
    args["rate-holder"] || env("TAX_RATE_HOLDER"),
    "15",
    0,
    100,
  );
  const rateBurn = integerArg("rate burn", args["rate-burn"] || env("TAX_RATE_BURN"), "0", 0, 100);
  const rateLiquidity = integerArg(
    "rate liquidity",
    args["rate-liquidity"] || env("TAX_RATE_LIQUIDITY"),
    "15",
    0,
    100,
  );
  if (rateFounder + rateHolder + rateBurn + rateLiquidity !== 100) {
    throw new Error("tax split rates must add up to 100");
  }
  return {
    name,
    symbol,
    description,
    buyTaxBps,
    sellTaxBps,
    presaleQuote,
    website: String(args.website || env("TOKEN_WEBSITE") || "").trim(),
    twitter: String(args.twitter || env("TOKEN_TWITTER") || "").trim(),
    telegram: String(args.telegram || env("TOKEN_TELEGRAM") || "").trim(),
    founder: getAddress(env("ROYALTY_WALLET") || wallet?.address || ZERO_ADDRESS),
    rateFounder,
    rateHolder,
    rateBurn,
    rateLiquidity,
  };
}

function printableLaunchConfig(args) {
  const launch = launchConfig(args);
  return {
    ok: true,
    mode: "print-config",
    chain_id: 56,
    templateId: String(PRESET_ID),
    name: launch.name,
    symbol: launch.symbol,
    description: launch.description,
    website: launch.website,
    twitter: launch.twitter,
    telegram: launch.telegram,
    buyTaxBps: launch.buyTaxBps,
    sellTaxBps: launch.sellTaxBps,
    taxSplit: {
      founder: launch.rateFounder,
      holder: launch.rateHolder,
      burn: launch.rateBurn,
      liquidity: launch.rateLiquidity,
    },
    logo: args.logo || env("TOKEN_LOGO") || "sdk_generated",
    presaleQuoteBnb: launch.presaleQuote,
    founder: launch.founder,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  loadEnvFiles();

  if (args["print-config"]) {
    console.log(JSON.stringify(printableLaunchConfig(args), null, 2));
    return;
  }

  const provider = new JsonRpcProvider(env("BSC_RPC_URL", BSC_RPC_URL));
  const wallet = new Wallet(privateKeyFromEnv(), provider);
  const configuredCreator = env("CREATOR_WALLET");
  if (configuredCreator && getAddress(configuredCreator) !== wallet.address) {
    throw new Error("CREATOR_WALLET does not match the private key");
  }

  const launch = launchConfig(args, wallet);
  const token = await login(wallet);
  const logoUrl = await uploadLogo(token, args.logo || env("TOKEN_LOGO"));
  const [schemas, config] = await Promise.all([openFourSchemas(provider), bnbConfig()]);

  const formData = {
    ...defaultFormData(schemas.token),
    quoteAsset: config.symbolAddress,
    founder: launch.founder,
    buyFeeRate: launch.buyTaxBps,
    sellFeeRate: launch.sellTaxBps,
    rateFounder: launch.rateFounder,
    rateHolder: launch.rateHolder,
    rateBurn: launch.rateBurn,
    rateLiquidity: launch.rateLiquidity,
    taxVaultTypeId: ZERO_HASH,
    taxVaultInitParams: "0x",
  };
  const moduleParams = {
    tokenParams: encodeModuleParams(schemas.token, formData),
    curveParams: encodeModuleParams(schemas.curve, formData),
    tradeParams: encodeModuleParams(schemas.trade, formData),
    migrateParams: encodeModuleParams(schemas.migrate, formData),
  };

  const createData = await tokenCreatePayload({
    token,
    logoUrl,
    launch,
    moduleParams,
    config,
  });
  const { createArgs, decoded } = normalizeCreateArg(createData.createArg);
  const payableValue = decoded[3] + decoded[4];

  const core = new Contract(env("OPENFOUR_CORE", OPENFOUR_CORE), CORE_ABI, wallet);
  const predictedToken = await core.createToken.staticCall(createArgs, createData.signature, {
    value: payableValue,
  });
  const gasEstimate = await core.createToken.estimateGas(createArgs, createData.signature, {
    value: payableValue,
  });
  const feeData = await provider.getFeeData();
  const gasPrice = feeData.gasPrice || parseUnits("3", "gwei");
  const gasLimit = (gasEstimate * 12n) / 10n;
  const balance = await provider.getBalance(wallet.address);
  const maxCost = payableValue + gasLimit * gasPrice;

  const summary = {
    mode: args.send ? "send" : "dry-run",
    creator: wallet.address,
    tokenId: String(createData.tokenId || ""),
    predictedToken,
    name: launch.name,
    symbol: launch.symbol,
    templateId: String(PRESET_ID),
    logoUrl,
    buyTaxBps: launch.buyTaxBps,
    sellTaxBps: launch.sellTaxBps,
    createFeeBnb: formatEther(decoded[3]),
    presaleQuoteBnb: formatEther(decoded[4]),
    payableBnb: formatEther(payableValue),
    gasEstimate: gasEstimate.toString(),
    gasLimit: gasLimit.toString(),
    gasPriceGwei: Number(gasPrice) / 1e9,
    balanceBnb: formatEther(balance),
    maxCostBnb: formatEther(maxCost),
  };
  console.log(JSON.stringify(summary, null, 2));

  if (!args.send) {
    console.log("dry-run ok; rerun with --send to broadcast");
    return;
  }
  if (balance < maxCost) {
    throw new Error(`insufficient BNB: need about ${formatEther(maxCost)}, have ${formatEther(balance)}`);
  }

  const tx = await core.createToken(createArgs, createData.signature, {
    value: payableValue,
    gasLimit,
    gasPrice,
  });
  console.log(`tx sent: ${tx.hash}`);
  const receipt = await tx.wait();
  console.log(`tx status: ${receipt.status === 1 ? "success" : "failed"}`);

  let indexed = null;
  if (createData.tokenId) {
    for (let i = 0; i < 20; i += 1) {
      const tokenInfo = await api(`/v1/private/token/getById?id=${createData.tokenId}`, { token });
      if (tokenInfo.code === 0 && tokenInfo.data?.address) {
        indexed = tokenInfo.data;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  console.log(
    JSON.stringify(
      {
        txHash: receipt.hash,
        tokenAddress: indexed?.address || predictedToken,
        tokenId: String(createData.tokenId || ""),
        fourMemeIndexed: Boolean(indexed?.address),
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error?.shortMessage || error?.message || error);
  process.exitCode = 1;
});
