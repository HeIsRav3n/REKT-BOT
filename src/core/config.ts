import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PRIVATE_KEY: z.string().min(1),
  SHARD_PRIVATE_KEYS: z.string().optional(),
  ENABLE_TELEGRAM_CONTROL: z.preprocess((val) => val === "true" || val === "1", z.boolean()).default(false),
  AUTO_START_SNIPER: z.preprocess((val) => val === "true" || val === "1", z.boolean()).default(true),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_ALLOWED_USER_IDS: z.string().optional(),
  FLASHBOTS_AUTH_PRIVATE_KEY: z.string().optional(),
  FLASHBOTS_RELAY_URL: z.string().url().optional(),
  BLOXROUTE_RELAY_URL: z.string().url().optional(),
  BLOXROUTE_AUTH_HEADER: z.string().optional(),
  BLOXROUTE_METHOD: z.string().default("blxr_submit_bundle"),
  RESERVOIR_API_KEY: z.string().optional(),
  OPENSEA_API_KEY: z.string().optional(),
  TARGET_CONTRACT: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  WS_RPC_URLS: z.string().min(1),
  HTTP_RPC_URLS: z.string().optional(),
  CHAIN_ID: z.coerce.number().default(1),
  CALLDATA_PROVIDER: z.enum(["local-abi", "manual-static"]).default("local-abi"),
  MANUAL_MINT_TO: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  MANUAL_MINT_DATA: z.string().regex(/^0x[a-fA-F0-9]*$/).optional(),
  MANUAL_MINT_VALUE_WEI: z.string().regex(/^\d+$/).optional(),
  MAX_MINT_PRICE_ETH: z.coerce.number().default(0.2),
  MAX_MINT_QUANTITY: z.coerce.number().int().positive().default(1),
  MERKLE_PROOF: z.string().optional(),
  MERKLE_MAX_ALLOWANCE: z.coerce.number().int().positive().default(1),
  ENABLE_PUBLIC_MEMPOOL: z.preprocess((val) => val === "true" || val === "1", z.boolean()).default(true),
  BUNDLE_BLOCKS_AHEAD: z.coerce.number().int().positive().default(5),
  REPLACEMENT_ATTEMPTS: z.coerce.number().int().positive().default(3),
  REPLACEMENT_BUMP_PERCENT: z.coerce.number().int().min(1).default(15),
  REPLACEMENT_INTERVAL_MS: z.coerce.number().int().positive().default(350),
  RELAY_CONSECUTIVE_FAILURE_THRESHOLD: z.coerce.number().int().positive().default(3),
  RELAY_FAILURE_COOLDOWN_MS: z.coerce.number().int().positive().default(10000),
  RELAY_LATENCY_ALPHA: z.coerce.number().gt(0).lte(1).default(0.2),
  MIN_SHARD_BALANCE_ETH: z.coerce.number().nonnegative().default(0.01),
  SHARD_HEALTH_CHECK_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
  IDEMPOTENCY_TTL_SEC: z.coerce.number().int().positive().default(90),
  REDIS_URL: z.string().url().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  DEFAULT_GAS_LIMIT: z.coerce.number().int().positive().default(350000),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${parsed.error.message}`);
}

const splitList = (value?: string): string[] =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

const validateMerkleProof = (proof: string[]): string[] => {
  const invalid = proof.find((item) => !/^0x[a-fA-F0-9]{64}$/.test(item));
  if (invalid) {
    throw new Error(`Invalid MERKLE_PROOF entry: ${invalid}`);
  }
  return proof;
};

export const config = {
  ...parsed.data,
  telegramAllowedUserIds: splitList(parsed.data.TELEGRAM_ALLOWED_USER_IDS)
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item) && item > 0),
  merkleProof: validateMerkleProof(splitList(parsed.data.MERKLE_PROOF)),
  shardPrivateKeys: splitList(parsed.data.SHARD_PRIVATE_KEYS),
  wsRpcUrls: splitList(parsed.data.WS_RPC_URLS),
  httpRpcUrls: splitList(parsed.data.HTTP_RPC_URLS),
};
