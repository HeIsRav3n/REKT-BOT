import { ethers } from "ethers";
import { config } from "./core/config";
import { IdempotencyStore } from "./core/idempotency";
import { logger } from "./core/logger";
import { createProvider } from "./core/providers";
import {
  BloxrouteRelay,
  FlashbotsRelay,
  PublicMempoolRelay,
  RelayBroadcaster,
  RelayClient,
} from "./execution/relay-broadcaster";
import { WalletShardManager } from "./execution/wallet-shard-manager";
import { CalldataProvider } from "./providers/calldata-provider";
import { LocalAbiCalldataProvider } from "./providers/local-abi-calldata-provider";
import { ManualStaticCalldataProvider } from "./providers/manual-static-calldata-provider";
import { SniperRuntime } from "./runtime/sniper-runtime";
import { AcoService } from "./services/aco-service";
import { CopyMintService } from "./services/copy-mint-service";
import { SchedulerService } from "./services/scheduler-service";
import { ScoutService } from "./services/scout-service";
import { SniperEngine } from "./strategy/sniper-engine";
import { AiMinterService } from "./services/ai-minter-service";
import { MarketplaceService } from "./services/marketplace-service";
import { TrackerService } from "./services/tracker-service";
import { WhaleTrackerService } from "./services/whale-tracker-service";
import { WalletManagerService } from "./services/wallet-manager-service";
import { TelegramControlBot } from "./telegram/control-bot";

async function main(): Promise<void> {
  const provider = createProvider();
  const idempotency = new IdempotencyStore();
  const shardKeys =
    config.shardPrivateKeys.length > 0 ? config.shardPrivateKeys : [config.PRIVATE_KEY];
  const minShardBalanceWei = ethers.parseEther(config.MIN_SHARD_BALANCE_ETH.toString());
  const shardManager = new WalletShardManager(provider, shardKeys, minShardBalanceWei);
  await shardManager.refreshHealth();
  shardManager.startHealthMonitor(config.SHARD_HEALTH_CHECK_INTERVAL_MS);
  if (shardManager.healthyCount === 0) {
    throw new Error("No healthy shards available after startup health check");
  }

  const relays: RelayClient[] = [];
  if (config.ENABLE_PUBLIC_MEMPOOL) {
    relays.push(new PublicMempoolRelay(provider));
  }
  if (config.FLASHBOTS_RELAY_URL || config.FLASHBOTS_AUTH_PRIVATE_KEY) {
    const authSigner = new ethers.Wallet(
      config.FLASHBOTS_AUTH_PRIVATE_KEY ?? ethers.Wallet.createRandom().privateKey,
    );
    relays.push(new FlashbotsRelay(provider, authSigner, config.FLASHBOTS_RELAY_URL));
  }
  if (config.BLOXROUTE_RELAY_URL && config.BLOXROUTE_AUTH_HEADER) {
    relays.push(
      new BloxrouteRelay(
        config.BLOXROUTE_RELAY_URL,
        config.BLOXROUTE_AUTH_HEADER,
        config.BLOXROUTE_METHOD,
      ),
    );
  }
  if (relays.length === 0) {
    throw new Error("No relays configured. Enable public mempool, Flashbots, and/or bloXroute relay");
  }

  const broadcaster = new RelayBroadcaster(relays);
  let calldataProvider: CalldataProvider;
  if (config.CALLDATA_PROVIDER === "manual-static") {
    if (!config.MANUAL_MINT_TO || !config.MANUAL_MINT_DATA) {
      throw new Error(
        "CALLDATA_PROVIDER=manual-static requires MANUAL_MINT_TO and MANUAL_MINT_DATA",
      );
    }
    calldataProvider = new ManualStaticCalldataProvider({
      to: config.MANUAL_MINT_TO,
      data: config.MANUAL_MINT_DATA,
      valueWei: config.MANUAL_MINT_VALUE_WEI,
    });
  } else {
    calldataProvider = new LocalAbiCalldataProvider();
  }

  const sniper = new SniperEngine(provider, shardManager, calldataProvider, broadcaster, idempotency);
  const runtime = new SniperRuntime(sniper);
  const scheduler = new SchedulerService(provider, runtime);
  const aco = new AcoService(provider, runtime);
  const copyMint = new CopyMintService(provider, runtime);
  const scout = new ScoutService(provider, config.OPENSEA_API_KEY);
  
  // New Services
  const aiMinter = new AiMinterService(runtime);
  const marketplace = new MarketplaceService(config.OPENSEA_API_KEY);
  const tracker = new TrackerService(config.OPENSEA_API_KEY);
  const whaleTracker = new WhaleTrackerService(config.OPENSEA_API_KEY);
  const walletManager = new WalletManagerService(provider);

  await scheduler.init();
  copyMint.start();

  const network = await provider.getNetwork();
  const firstShard = shardManager.firstShard();
  logger.info(
    {
      chainId: Number(network.chainId),
      shardCount: shardManager.size,
      healthyShardCount: shardManager.healthyCount,
      calldataProvider: calldataProvider.name,
      firstSigner: firstShard.wallet.address,
      target: config.TARGET_CONTRACT,
    },
    "Bot initialized",
  );

  sniper.setTargetContract(config.TARGET_CONTRACT);
  sniper.setMintQuantity(config.MAX_MINT_QUANTITY);
  sniper.setMaxMintPriceEth(config.MAX_MINT_PRICE_ETH);
  sniper.setMerkleProof(config.merkleProof);
  sniper.setMerkleMaxAllowance(config.MERKLE_MAX_ALLOWANCE);

  if (config.AUTO_START_SNIPER) {
    runtime.start();
  }

  let telegramBot: TelegramControlBot | null = null;
  logger.info({ enabled: config.ENABLE_TELEGRAM_CONTROL }, "Checking Telegram control status");
  if (config.ENABLE_TELEGRAM_CONTROL) {
    if (!config.TELEGRAM_BOT_TOKEN) {
      throw new Error("ENABLE_TELEGRAM_CONTROL=true requires TELEGRAM_BOT_TOKEN");
    }
    telegramBot = new TelegramControlBot(runtime, {
      token: config.TELEGRAM_BOT_TOKEN,
      allowedUserIds: config.telegramAllowedUserIds,
      scheduler,
      aco,
      copyMint,
      scout,
      aiMinter,
      marketplace,
      tracker,
      whaleTracker,
      walletManager,
      shardManager,
    });
    await telegramBot.launch();
  }

  const shutdown = async (): Promise<void> => {
    aco.stop();
    copyMint.stop();
    scheduler.shutdown();
    runtime.shutdown();
    if (telegramBot) {
      await telegramBot.stop();
    }
  };

  process.once("SIGINT", () => {
    shutdown()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
  process.once("SIGTERM", () => {
    shutdown()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
}

main().catch((error) => {
  logger.fatal({ error: String(error) }, "Fatal startup error");
  process.exit(1);
});
