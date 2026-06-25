use std::collections::HashMap;
use std::env;
use std::fs;
use std::path::Path;
use std::process::{Command, ExitCode};

type Result<T> = std::result::Result<T, String>;

#[derive(Debug, Clone)]
struct TokenConfig {
    name: String,
    symbol: String,
    decimals: u8,
    supply_cap_units: String,
    initial_supply_units: String,
    admin: String,
    initial_receiver: String,
    contract_uri: String,
    salt: String,
    chain_id: u64,
    goplus_enabled: bool,
    goplus_base_url: String,
    fourmeme_mode: String,
    fourmeme_skill: String,
    fourmeme_create_url: String,
    openfour_registry: String,
    openfour_core: String,
    openfour_fee_router: String,
    openfour_tools: String,
    goplus_skill_royalty: String,
    royalty_wallet: String,
    buy_tax_bps: u16,
    sell_tax_bps: u16,
    royalty_bps: u16,
    liquidity_bps: u16,
    marketing_bps: u16,
    development_bps: u16,
    community_bps: u16,
    allowlist_root: String,
    manifest_digest: String,
    metadata_digest: String,
    require_goplus_auth: bool,
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("error: {err}");
            ExitCode::from(1)
        }
    }
}

fn run() -> Result<()> {
    let mut args = env::args().skip(1).collect::<Vec<_>>();
    if args.is_empty() {
        print_help();
        return Ok(());
    }

    let command = args.remove(0);
    match command.as_str() {
        "init" => cmd_init(args),
        "validate" => {
            let config = load_config_from_args(&args)?;
            validate_config(&config)
        }
        "launch-packet" => {
            let config = load_config_from_args(&args)?;
            validate_config(&config)?;
            launch_packet(&config)
        }
        "fourmeme-plan" => {
            let config = load_config_from_args(&args)?;
            validate_config(&config)?;
            fourmeme_plan(&config)
        }
        "openfour-plan" => {
            let config = load_config_from_args(&args)?;
            validate_config(&config)?;
            openfour_plan(&config)
        }
        "goplus" => {
            let config = load_config_from_args(&args)?;
            let token = arg_value(&args, "--token")?;
            validate_config(&config)?;
            goplus_check(&config, &token)
        }
        "help" | "--help" | "-h" => {
            print_help();
            Ok(())
        }
        other => Err(format!("unknown command `{other}`. Run `b20x help`.")),
    }
}

fn print_help() {
    println!(
        r#"B20X Genesis SDK

Usage:
  b20x init [path]
  b20x validate --config config/token.toml
  b20x launch-packet --config config/token.toml
  b20x fourmeme-plan --config config/token.toml
  b20x openfour-plan --config config/token.toml
  b20x goplus --config config/token.toml --token 0x...

Environment:
  BSC_RPC_URL       BSC RPC endpoint for optional scanner helpers
  BSC_PRIVATE_KEY   local signer key for Node-based send/sync helpers only

Notes:
  B20X is BSC-only at launch.
  This Rust CLI prepares launch packets and operator plans.
  It does not include self-hosted token contracts or custody private keys.
"#
    );
}

fn cmd_init(args: Vec<String>) -> Result<()> {
    let path = args.first().cloned().unwrap_or_else(|| "config/token.toml".to_string());
    let target = Path::new(&path);
    if target.exists() {
        return Err(format!("{path} already exists"));
    }
    let example = Path::new("config/token.example.toml");
    let content = fs::read_to_string(example).map_err(|err| format!("read {}: {err}", example.display()))?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("create {}: {err}", parent.display()))?;
    }
    fs::write(target, content).map_err(|err| format!("write {}: {err}", target.display()))?;
    println!("created {path}");
    Ok(())
}

fn load_config_from_args(args: &[String]) -> Result<TokenConfig> {
    let path = arg_value(args, "--config")?;
    load_config(Path::new(&path))
}

fn load_config(path: &Path) -> Result<TokenConfig> {
    let raw = fs::read_to_string(path).map_err(|err| format!("read {}: {err}", path.display()))?;
    let map = parse_simple_toml(&raw);

    Ok(TokenConfig {
        name: required(&map, "name")?,
        symbol: required(&map, "symbol")?,
        decimals: required(&map, "decimals")?
            .parse::<u8>()
            .map_err(|_| "decimals must be a number".to_string())?,
        supply_cap_units: required(&map, "supply_cap_units")?,
        initial_supply_units: required(&map, "initial_supply_units")?,
        admin: required(&map, "admin")?,
        initial_receiver: required(&map, "initial_receiver")?,
        contract_uri: map.get("contract_uri").cloned().unwrap_or_default(),
        salt: map.get("salt").cloned().unwrap_or_default(),
        chain_id: map
            .get("deploy.chain_id")
            .cloned()
            .unwrap_or_else(|| "56".to_string())
            .parse::<u64>()
            .map_err(|_| "deploy.chain_id must be a number".to_string())?,
        goplus_enabled: map
            .get("goplus.enabled")
            .map(|value| value == "true")
            .unwrap_or(true),
        goplus_base_url: map
            .get("goplus.base_url")
            .cloned()
            .unwrap_or_else(|| "https://api.gopluslabs.io/api/v1/token_security".to_string()),
        fourmeme_mode: map
            .get("fourmeme.mode")
            .cloned()
            .unwrap_or_else(|| "fourmeme_openfour_skillroyalty".to_string()),
        fourmeme_skill: map
            .get("fourmeme.skill")
            .cloned()
            .unwrap_or_else(|| "GoPlus SkillRoyalty".to_string()),
        fourmeme_create_url: map
            .get("fourmeme.create_url")
            .cloned()
            .unwrap_or_else(|| "https://four.meme/zh-TW/create-token".to_string()),
        openfour_registry: map
            .get("openfour.registry")
            .cloned()
            .unwrap_or_else(|| "0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94".to_string()),
        openfour_core: map
            .get("openfour.core")
            .cloned()
            .unwrap_or_else(|| "0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3".to_string()),
        openfour_fee_router: map
            .get("openfour.fee_router")
            .cloned()
            .unwrap_or_else(|| "0x7383B244B416Db16Aa9dd0AB7C296Aa60255B9A2".to_string()),
        openfour_tools: map
            .get("openfour.tools")
            .cloned()
            .unwrap_or_else(|| "0x97DA82f56FEF1A0B974587a48135fa9dA2A4E905".to_string()),
        goplus_skill_royalty: map
            .get("openfour.goplus_skill_royalty")
            .cloned()
            .unwrap_or_else(|| "0x0000000000000000000000000000000000000001".to_string()),
        royalty_wallet: map
            .get("openfour.royalty_wallet")
            .cloned()
            .unwrap_or_else(|| "0x0000000000000000000000000000000000000000".to_string()),
        buy_tax_bps: parse_u16(&map, "openfour.buy_tax_bps", 100)?,
        sell_tax_bps: parse_u16(&map, "openfour.sell_tax_bps", 100)?,
        royalty_bps: parse_u16(&map, "openfour.royalty_bps", 100)?,
        liquidity_bps: parse_u16(&map, "openfour.liquidity_bps", 1_000)?,
        marketing_bps: parse_u16(&map, "openfour.marketing_bps", 0)?,
        development_bps: parse_u16(&map, "openfour.development_bps", 0)?,
        community_bps: parse_u16(&map, "openfour.community_bps", 0)?,
        allowlist_root: map
            .get("openfour.allowlist_root")
            .cloned()
            .unwrap_or_else(|| zero32().to_string()),
        manifest_digest: map
            .get("openfour.manifest_digest")
            .cloned()
            .unwrap_or_else(|| zero32().to_string()),
        metadata_digest: map
            .get("openfour.metadata_digest")
            .cloned()
            .unwrap_or_else(|| zero32().to_string()),
        require_goplus_auth: map
            .get("openfour.require_goplus_auth")
            .map(|value| value == "true")
            .unwrap_or(true),
    })
}

fn parse_simple_toml(raw: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut section = String::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            section = trimmed.trim_start_matches('[').trim_end_matches(']').to_string();
            continue;
        }
        if let Some((key, value)) = trimmed.split_once('=') {
            let key = key.trim();
            let full_key = if section.is_empty() {
                key.to_string()
            } else {
                format!("{section}.{key}")
            };
            let clean_value = value.trim().trim_matches('"').trim_matches('\'').to_string();
            out.insert(full_key, clean_value);
        }
    }

    out
}

fn required(map: &HashMap<String, String>, key: &str) -> Result<String> {
    map.get(key)
        .cloned()
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("missing required config key `{key}`"))
}

fn parse_u16(map: &HashMap<String, String>, key: &str, default: u16) -> Result<u16> {
    map.get(key)
        .cloned()
        .unwrap_or_else(|| default.to_string())
        .parse::<u16>()
        .map_err(|_| format!("{key} must be an integer between 0 and 65535"))
}

fn zero32() -> &'static str {
    "0x0000000000000000000000000000000000000000000000000000000000000000"
}

fn validate_config(config: &TokenConfig) -> Result<()> {
    if config.name.trim().is_empty() {
        return Err("name cannot be empty".to_string());
    }
    if config.symbol.trim().is_empty() {
        return Err("symbol cannot be empty".to_string());
    }
    if config.decimals > 18 {
        return Err("decimals must be <= 18".to_string());
    }
    if config.chain_id != 56 {
        return Err(format!(
            "B20X is BSC-only: deploy.chain_id must be 56, got {}",
            config.chain_id
        ));
    }

    validate_address(&config.admin, "admin")?;
    validate_address(&config.initial_receiver, "initial_receiver")?;
    validate_address(&config.openfour_registry, "openfour.registry")?;
    validate_address(&config.openfour_core, "openfour.core")?;
    validate_address(&config.openfour_fee_router, "openfour.fee_router")?;
    validate_address(&config.openfour_tools, "openfour.tools")?;
    validate_address(&config.goplus_skill_royalty, "openfour.goplus_skill_royalty")?;
    validate_address(&config.royalty_wallet, "openfour.royalty_wallet")?;
    validate_hash32(&config.allowlist_root, "openfour.allowlist_root")?;
    validate_hash32(&config.manifest_digest, "openfour.manifest_digest")?;
    validate_hash32(&config.metadata_digest, "openfour.metadata_digest")?;

    if config.buy_tax_bps < 100
        || config.sell_tax_bps < 100
        || config.buy_tax_bps > 1_000
        || config.sell_tax_bps > 1_000
    {
        return Err("openfour buy/sell tax must be between 100 and 1000 bps (1%-10%)".to_string());
    }
    if config.royalty_bps > 10_000 {
        return Err("openfour royalty_bps must be <= 10000".to_string());
    }
    let distribution = u32::from(config.liquidity_bps)
        + u32::from(config.marketing_bps)
        + u32::from(config.development_bps)
        + u32::from(config.community_bps);
    if distribution > 10_000 {
        return Err("openfour distribution bps cannot exceed 10000".to_string());
    }
    let cap = units_to_base_units(&config.supply_cap_units, config.decimals)?;
    let initial = units_to_base_units(&config.initial_supply_units, config.decimals)?;
    if initial > cap {
        return Err("initial_supply_units cannot exceed supply_cap_units".to_string());
    }

    println!("config ok: {} ({})", config.name, config.symbol);
    println!("chain id: {}", config.chain_id);
    println!("cap base units: {cap}");
    println!("initial base units: {initial}");
    Ok(())
}

fn validate_address(address: &str, label: &str) -> Result<()> {
    if address.len() != 42 || !address.starts_with("0x") || !address[2..].chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("{label} must be a 20-byte 0x address"));
    }
    if address == "0x0000000000000000000000000000000000000000" {
        return Err(format!("{label} cannot be zero address"));
    }
    Ok(())
}

fn validate_hash32(hash: &str, label: &str) -> Result<()> {
    if hash.len() != 66 || !hash.starts_with("0x") || !hash[2..].chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("{label} must be a 32-byte 0x hash"));
    }
    Ok(())
}

fn units_to_base_units(units: &str, decimals: u8) -> Result<u128> {
    let whole = units.trim();
    if whole.contains('.') {
        return Err("fractional units are not supported in this no-dependency CLI yet".to_string());
    }
    let mut value = whole
        .parse::<u128>()
        .map_err(|_| format!("invalid integer units `{units}`"))?;
    for _ in 0..decimals {
        value = value
            .checked_mul(10)
            .ok_or_else(|| "base-unit conversion overflowed u128".to_string())?;
    }
    Ok(value)
}

fn salt32(config: &TokenConfig) -> String {
    let explicit = config.salt.trim();
    if explicit.starts_with("0x") && explicit.len() == 66 {
        return explicit.to_string();
    }

    let seed = format!("{}:{}:{}", config.name, config.symbol, config.admin);
    let mut bytes = [0u8; 32];
    for (index, byte) in seed.as_bytes().iter().enumerate() {
        let slot = index % 32;
        bytes[slot] = bytes[slot].wrapping_mul(31).wrapping_add(*byte);
    }
    format!("0x{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

fn launch_packet(config: &TokenConfig) -> Result<()> {
    let manifest_digest = manifest_digest(config);
    let metadata_digest = metadata_digest(config);
    let launch_params = launch_params_tuple(config)?;
    let openfour_config = openfour_config_tuple(config);
    println!("{}", manifest_json(config, &manifest_digest, &metadata_digest, &launch_params, &openfour_config));
    Ok(())
}

fn fourmeme_plan(config: &TokenConfig) -> Result<()> {
    println!("Four.meme launch plan");
    println!("create URL: {}", config.fourmeme_create_url);
    println!("mode: {}", config.fourmeme_mode);
    println!("skill: {}", config.fourmeme_skill);
    println!("chain: BNB Smart Chain / chain_id 56");
    println!("token name: {}", config.name);
    println!("ticker: {}", config.symbol);
    println!("metadata URI: {}", config.contract_uri);
    println!("custom tax: {} bps buy / {} bps sell", config.buy_tax_bps, config.sell_tax_bps);
    println!("B20X role: local packet generation, signed registry sync, and launch-record display.");
    Ok(())
}

fn openfour_plan(config: &TokenConfig) -> Result<()> {
    let manifest_digest = manifest_digest(config);
    let metadata_digest = metadata_digest(config);

    println!("B20X OpenFour plan");
    println!("provider: Four.meme");
    println!("mode: Open Mode");
    println!("skill: {}", config.fourmeme_skill);
    println!("registry: {}", config.openfour_registry);
    println!("core: {}", config.openfour_core);
    println!("fee router: {}", config.openfour_fee_router);
    println!("tools: {}", config.openfour_tools);
    println!("goplus skill royalty: {}", config.goplus_skill_royalty);
    println!("manifest digest: {manifest_digest}");
    println!("metadata digest: {metadata_digest}");
    Ok(())
}

fn goplus_check(config: &TokenConfig, token: &str) -> Result<()> {
    validate_address(token, "token")?;
    if !config.goplus_enabled {
        println!("GoPlus disabled in config");
        return Ok(());
    }
    let url = format!(
        "{}/{}?contract_addresses={}",
        config.goplus_base_url.trim_end_matches('/'),
        config.chain_id,
        token
    );
    let mut command = Command::new("curl");
    command.arg("-s").arg(url);
    run_status(&mut command)
}

fn launch_params_tuple(config: &TokenConfig) -> Result<String> {
    let cap = units_to_base_units(&config.supply_cap_units, config.decimals)?.to_string();
    let initial = units_to_base_units(&config.initial_supply_units, config.decimals)?.to_string();
    let salt = salt32(config);
    Ok(format!(
        "(\"{}\",\"{}\",{},{},{},{},{},\"{}\",{})",
        escape_tuple_string(&config.name),
        escape_tuple_string(&config.symbol),
        config.decimals,
        cap,
        initial,
        config.admin,
        config.initial_receiver,
        escape_tuple_string(&config.contract_uri),
        salt
    ))
}

fn openfour_config_tuple(config: &TokenConfig) -> String {
    format!(
        "({},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{})",
        config.openfour_registry,
        config.openfour_core,
        config.openfour_fee_router,
        config.openfour_tools,
        config.goplus_skill_royalty,
        config.royalty_wallet,
        config.buy_tax_bps,
        config.sell_tax_bps,
        config.royalty_bps,
        config.liquidity_bps,
        config.marketing_bps,
        config.development_bps,
        config.community_bps,
        config.allowlist_root,
        config.manifest_digest,
        config.metadata_digest,
        config.require_goplus_auth
    )
}

fn manifest_json(
    config: &TokenConfig,
    manifest_digest: &str,
    metadata_digest: &str,
    launch_params: &str,
    openfour_config: &str,
) -> String {
    format!(
        r#"{{
  "schema": "b20x.bsc.genesis.v1",
  "chain_id": 56,
  "name": "{}",
  "symbol": "{}",
  "decimals": {},
  "contract_uri": "{}",
  "route": {{
    "provider": "four.meme",
    "mode": "{}",
    "skill": "{}",
    "chain": "BSC"
  }},
  "tax": {{
    "buy_bps": {},
    "sell_bps": {},
    "royalty_bps": {}
  }},
  "digests": {{
    "salt": "{}",
    "manifest": "{}",
    "metadata": "{}"
  }},
  "openfour": {{
    "registry": "{}",
    "core": "{}",
    "fee_router": "{}",
    "tools": "{}",
    "skillroyalty": "{}",
    "launch_params_tuple": "{}",
    "openfour_config_tuple": "{}"
  }}
}}"#,
        json_escape(&config.name),
        json_escape(&config.symbol),
        config.decimals,
        json_escape(&config.contract_uri),
        json_escape(&config.fourmeme_mode),
        json_escape(&config.fourmeme_skill),
        config.buy_tax_bps,
        config.sell_tax_bps,
        config.royalty_bps,
        salt32(config),
        manifest_digest,
        metadata_digest,
        config.openfour_registry,
        config.openfour_core,
        config.openfour_fee_router,
        config.openfour_tools,
        config.goplus_skill_royalty,
        json_escape(launch_params),
        json_escape(openfour_config)
    )
}

fn manifest_digest(config: &TokenConfig) -> String {
    pseudo_digest(&format!(
        "manifest:{}:{}:{}:{}:{}:{}:{}",
        config.chain_id,
        config.name,
        config.symbol,
        config.contract_uri,
        config.buy_tax_bps,
        config.sell_tax_bps,
        salt32(config)
    ))
}

fn metadata_digest(config: &TokenConfig) -> String {
    pseudo_digest(&format!(
        "metadata:{}:{}:{}",
        config.name, config.symbol, config.contract_uri
    ))
}

fn pseudo_digest(seed: &str) -> String {
    let mut bytes = [0u8; 32];
    for (index, byte) in seed.as_bytes().iter().enumerate() {
        let slot = index % 32;
        bytes[slot] = bytes[slot].wrapping_mul(33).wrapping_add(*byte);
        bytes[(slot + 11) % 32] ^= byte.rotate_left((index % 8) as u32);
    }
    format!("0x{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

fn escape_tuple_string(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

fn json_escape(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "\\r")
        .replace('\t', "\\t")
}

fn arg_value(args: &[String], flag: &str) -> Result<String> {
    args.windows(2)
        .find_map(|window| (window[0] == flag).then(|| window[1].clone()))
        .ok_or_else(|| format!("missing {flag}"))
}

fn run_status(command: &mut Command) -> Result<()> {
    let status = command.status().map_err(|err| format!("spawn command: {err}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("command exited with {status}"))
    }
}
