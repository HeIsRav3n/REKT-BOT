import { Context, Telegraf } from "telegraf";
import { logger } from "../core/logger";
import { SniperRuntime } from "../runtime/sniper-runtime";
import { AcoService } from "../services/aco-service";
import { CopyMintService } from "../services/copy-mint-service";
import { SchedulerService } from "../services/scheduler-service";
import { ScoutService } from "../services/scout-service";
import { AiMinterService } from "../services/ai-minter-service";
import { MarketplaceService } from "../services/marketplace-service";
import { TrackerService } from "../services/tracker-service";
import { WhaleTrackerService } from "../services/whale-tracker-service";
import { WalletManagerService } from "../services/wallet-manager-service";
import { WalletShardManager } from "../execution/wallet-shard-manager";

export interface TelegramBotOptions {
  token: string;
  allowedUserIds: number[];
  scheduler: SchedulerService;
  aco: AcoService;
  copyMint: CopyMintService;
  scout: ScoutService;
  aiMinter: AiMinterService;
  marketplace: MarketplaceService;
  tracker: TrackerService;
  whaleTracker: WhaleTrackerService;
  walletManager: WalletManagerService;
  shardManager: WalletShardManager;
}

const PROOF_REGEX = /^0x[a-fA-F0-9]{64}$/;
const ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;

const FAQ_TEXT = [
  "FAQ",
  "1) What does /startsniper do?",
  "Arms the mempool listener and starts firing mint txs when matching calls are detected.",
  "2) What does /stopsniper do?",
  "Disarms listener immediately so no new mint attempts are sent.",
  "3) How do I change target?",
  "Use /settarget 0x... and then /startsniper if disarmed.",
  "4) How do I set Merkle proof?",
  "Use /setproof 0x...,0x... (comma-separated bytes32 values).",
  "5) How do I clear proof?",
  "Use /clearproof.",
  "6) How do I check live settings?",
  "Use /status at any time.",
  "7) How do I schedule actions?",
  "Use /schedulestarttime, /schedulestartblock, /schedulestoptime, /schedulestopblock.",
  "8) How do I enable ACO?",
  "Use /acoon and check with /acostatus.",
  "9) How do I copy whale free mints?",
  "Use /copyadd 0xWALLET and view with /copylist.",
  "10) How do I scout a collection?",
  "Use /scout 0xCONTRACT.",
].join("\n");

export class TelegramControlBot {
  private readonly bot: Telegraf;

  constructor(
    private readonly runtime: SniperRuntime,
    private readonly options: TelegramBotOptions,
  ) {
    this.bot = new Telegraf(options.token);
    this.registerHandlers();
  }

  async launch(): Promise<void> {
    logger.info("Setting Telegram commands...");
    await this.bot.telegram.setMyCommands([
      { command: "start", description: "Welcome message" },
      { command: "help", description: "List all commands" },
      { command: "faq", description: "Usage FAQ" },
      { command: "status", description: "Show bot status and settings" },
      { command: "startsniper", description: "Arm mint/sniper listener" },
      { command: "stopsniper", description: "Disarm mint/sniper listener" },
      { command: "settarget", description: "Set target contract (/settarget 0x...)" },
      { command: "setqty", description: "Set mint quantity (/setqty 1)" },
      { command: "setprice", description: "Set max mint ETH (/setprice 0.08)" },
      { command: "setproof", description: "Set merkle proof nodes (/setproof 0x...,0x...)" },
      { command: "clearproof", description: "Clear merkle proof" },
      { command: "setallowance", description: "Set merkle allowance (/setallowance 1)" },
      { command: "schedulestarttime", description: "Schedule start at epoch ms" },
      { command: "schedulestartblock", description: "Schedule start at block" },
      { command: "schedulestoptime", description: "Schedule stop at epoch ms" },
      { command: "schedulestopblock", description: "Schedule stop at block" },
      { command: "schedulelist", description: "List scheduled jobs" },
      { command: "schedulecancel", description: "Cancel scheduled job" },
      { command: "acoon", description: "Enable automated contract ops" },
      { command: "acooff", description: "Disable automated contract ops" },
      { command: "acostatus", description: "Show ACO status" },
      { command: "copyadd", description: "Track whale wallet for free mints" },
      { command: "copyremove", description: "Remove tracked whale wallet" },
      { command: "copylist", description: "List tracked whale wallets" },
      { command: "scout", description: "Analyze collection contract" },
      { command: "disperse", description: "Batch transfer ETH (/disperse 0x...,0x... 0.1,0.1)" },
      { command: "sweep", description: "Consolidate NFTs to master" },
      { command: "aimint", description: "Process SKILL.md for AI mint" },
      { command: "list", description: "List NFT for sale (/list token price)" },
      { command: "bid", description: "Place bid on collection (/bid collection price)" },
    ]);
    logger.info("Launching Telegraf bot...");
    await this.bot.launch();
    logger.info("Telegram control bot launched");
  }

  async stop(): Promise<void> {
    await this.bot.stop();
  }

  private isAllowedUser(userId?: number): boolean {
    if (!userId) {
      return false;
    }
    if (this.options.allowedUserIds.length === 0) {
      return true;
    }
    return this.options.allowedUserIds.includes(userId);
  }

  private async rejectIfUnauthorized(ctx: Context): Promise<boolean> {
    const userId = ctx.from?.id as number | undefined;
    if (this.isAllowedUser(userId)) {
      return false;
    }
    await ctx.reply("Unauthorized user.");
    return true;
  }

  private registerHandlers(): void {
    const mainKeyboard = [
      [{ text: "📊 Status", callback_data: "status" }],
      [
        { text: "🔫 Start Sniper", callback_data: "startsniper" },
        { text: "🛑 Stop Sniper", callback_data: "stopsniper" },
      ],
      [{ text: "❓ FAQ", callback_data: "faq" }, { text: "📖 Help", callback_data: "help" }],
    ];

    this.bot.start(async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      
      const welcomeText = [
        "*REKT BOT \\| PREMIERE SNIPER*",
        "",
        "*Features unlocked:*",
        "✅ Mint \\(single wallet, Standard/Fast gas\\)",
        "✅ Multi\\-wallet mint \\(up to 5 wallets\\)",
        "✅ Snipe \\+ Schedule mint \\+ Auto\\-list",
        "✅ Gas War 🔥 \\+ Watch mint \\+ Pre\\-stage",
        "✅ Sweep floor \\+ Mirror wallet \\+ Auto\\-sell",
        "✅ 💎 Full access — 20 wallets, all features",
        "",
        "*Features:*",
        "",
        "🤖 *AI Minter:* automatically process `SKILL.md` files, resolve agent challenges, and mint AI agent NFTs\\.",
        "📋 *Copy Mint:* mirror whale wallets to automatically copy their public free mints\\.",
        "⏰ *Scheduler:* queue and autonomously execute NFT mints at the right block or time\\.",
        "🎯 *ACO:* automated contract ops — fires the moment a public phase opens\\.",
        "🖼️ *Tracker:* real\\-time alerts for floor price changes, volume spikes, and sweeps\\.",
        "🐋 *Whale Tracker:* track wallets for instant sale, listing, and sweep alerts\\.",
        "🔍 *Scout:* on\\-chain analysis of any collection — floor, supply, holders, mint phase\\.",
        "🌊 *OpenSea:* list, bid, sweep, place and accept offers — all inside the bot\\.",
        "💸 *Disperse:* batch transfer ETH from one wallet to many\\.",
        "🧹 *Sweep:* consolidate NFTs from burner wallets to a master wallet\\.",
      ].join("\n");

      await ctx.replyWithMarkdownV2(welcomeText, {
        reply_markup: { inline_keyboard: mainKeyboard },
      });
    });

    this.bot.command("help", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const helpText = [
        "*COMMANDS*",
        "",
        "\\/status Display live dashboard",
        "\\/startsniper Arm mempool listener",
        "\\/stopsniper Disarm mempool listener",
        "\\/settarget Set target address",
        "\\/setqty Set mint quantity",
        "\\/setprice Set max ETH price",
        "\\/setproof Set Merkle nodes",
        "\\/clearproof Remove Merkle proof",
        "\\/setallowance Set max allowance",
        "",
        "\\/acoon Enable contract ops",
        "\\/acooff Disable contract ops",
        "\\/copyadd Track whale wallet",
        "\\/scout Analyze contract on chain",
        "\\/list List NFT for sale",
        "\\/bid Place collection bid",
      ].join("\n");
      await ctx.replyWithMarkdownV2(helpText);
    });

    this.bot.command("faq", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      await ctx.replyWithMarkdownV2(`*REKT BOT FAQ*\n\n${this.escape(FAQ_TEXT)}`);
    });

    this.bot.command("status", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      await this.sendFormattedStatus(ctx);
    });

    this.bot.command("startsniper", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const started = this.runtime.start();
      await ctx.replyWithMarkdownV2(
        started ? "✅ *Sniper Armed*" : "⚠️ *Sniper already armed*",
      );
    });

    this.bot.command("stopsniper", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const stopped = this.runtime.stop();
      await ctx.replyWithMarkdownV2(
        stopped ? "🛑 *Sniper Disarmed*" : "⚠️ *Sniper already disarmed*",
      );
    });

    this.bot.command("settarget", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const target = this.extractArg(message?.text);
      if (!target || !ADDRESS_REGEX.test(target)) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/settarget `0x...` \\(valid address\\)");
        return;
      }
      this.runtime.setTarget(target);
      await ctx.replyWithMarkdownV2(`🎯 *Target Updated:* \`${target}\``);
    });

    this.bot.command("setqty", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const value = this.extractArg(message?.text);
      const qty = Number(value);
      if (!Number.isInteger(qty) || qty <= 0) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/setqty `<positive_integer>`");
        return;
      }
      this.runtime.setQuantity(qty);
      await ctx.replyWithMarkdownV2(`📦 *Mint Quantity:* \`${qty}\``);
    });

    this.bot.command("setprice", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const value = this.extractArg(message?.text);
      const price = Number(value);
      if (!Number.isFinite(price) || price < 0) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/setprice `<eth_value>`");
        return;
      }
      this.runtime.setMaxPrice(price);
      await ctx.replyWithMarkdownV2(`💰 *Max Price:* \`${price} ETH\``);
    });

    this.bot.command("setproof", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const value = this.extractArg(message?.text);
      if (!value) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/setproof `0x...,0x...` ");
        return;
      }
      const proof = value
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x.length > 0);
      const invalid = proof.find((node) => !PROOF_REGEX.test(node));
      if (invalid) {
        await ctx.replyWithMarkdownV2(`❌ *Invalid node:* \`${this.escape(invalid)}\``);
        return;
      }
      this.runtime.setMerkleProof(proof);
      await ctx.replyWithMarkdownV2(`🛡️ *Proof Updated:* \`${proof.length}\` nodes`);
    });

    this.bot.command("clearproof", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      this.runtime.clearMerkleProof();
      await ctx.replyWithMarkdownV2("🗑️ *Merkle proof cleared*");
    });

    this.bot.command("setallowance", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const value = this.extractArg(message?.text);
      const allowance = Number(value);
      if (!Number.isInteger(allowance) || allowance <= 0) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/setallowance `<integer>`");
        return;
      }
      this.runtime.setMerkleAllowance(allowance);
      await ctx.replyWithMarkdownV2(`🔑 *Merkle Allowance:* \`${allowance}\``);
    });

    this.bot.command("schedulestarttime", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      await this.handleScheduleTime(ctx, "start");
    });

    this.bot.command("schedulestartblock", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      await this.handleScheduleBlock(ctx, "start");
    });

    this.bot.command("schedulestoptime", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      await this.handleScheduleTime(ctx, "stop");
    });

    this.bot.command("schedulestopblock", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      await this.handleScheduleBlock(ctx, "stop");
    });

    this.bot.command("schedulelist", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const jobs = this.options.scheduler.list();
      if (jobs.length === 0) {
        await ctx.replyWithMarkdownV2("📅 *No scheduled jobs*");
        return;
      }
      const text = [
        "*Scheduled Jobs*",
        ...jobs.map(
          (j) =>
            `• \`${j.id}\` \\| *${j.action}* \\| ${j.trigger} \\| \`${
              j.runAtMs ?? j.runAtBlock ?? "n/a"
            }\``,
        ),
      ].join("\n");
      await ctx.replyWithMarkdownV2(text);
    });

    this.bot.command("schedulecancel", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const jobId = this.extractArg(message?.text);
      if (!jobId) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/schedulecancel `<id>`");
        return;
      }
      const removed = this.options.scheduler.cancel(jobId);
      await ctx.replyWithMarkdownV2(
        removed ? `✅ *Canceled:* \`${jobId}\`` : `⚠️ *Not found:* \`${jobId}\``,
      );
    });

    this.bot.command("acoon", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const started = this.options.aco.start();
      await ctx.replyWithMarkdownV2(started ? "⚡ *ACO Enabled*" : "⚠️ *ACO already active*");
    });

    this.bot.command("acooff", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const stopped = this.options.aco.stop();
      await ctx.replyWithMarkdownV2(stopped ? "💤 *ACO Disabled*" : "⚠️ *ACO already inactive*");
    });

    this.bot.command("acostatus", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const status = this.options.aco.isEnabled() ? "⚡ ACTIVE" : "💤 INACTIVE";
      await ctx.replyWithMarkdownV2(`*ACO Status:* ${status}`);
    });

    this.bot.command("copyadd", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const wallet = this.extractArg(message?.text);
      if (!wallet || !ADDRESS_REGEX.test(wallet)) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/copyadd `0x...` ");
        return;
      }
      this.options.copyMint.addWallet(wallet);
      await ctx.replyWithMarkdownV2(`🐋 *Tracking Wallet:* \`${wallet}\``);
    });

    this.bot.command("copyremove", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const wallet = this.extractArg(message?.text);
      if (!wallet || !ADDRESS_REGEX.test(wallet)) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/copyremove `0x...` ");
        return;
      }
      const removed = this.options.copyMint.removeWallet(wallet);
      await ctx.replyWithMarkdownV2(
        removed ? `✅ *Removed:* \`${wallet}\`` : `⚠️ *Not tracked:* \`${wallet}\``,
      );
    });

    this.bot.command("copylist", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const wallets = this.options.copyMint.listWallets();
      if (wallets.length === 0) {
        await ctx.replyWithMarkdownV2("🐋 *No wallets tracked*");
        return;
      }
      await ctx.replyWithMarkdownV2(`*Tracked Whales:*\n${wallets.map((w) => `• \`${w}\``).join("\n")}`);
    });

    this.bot.command("scout", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const contract = this.extractArg(message?.text);
      if (!contract || !ADDRESS_REGEX.test(contract)) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/scout `0x...` ");
        return;
      }
      const report = await this.options.scout.analyze(contract);
      const text = [
        "*Scout Report*",
        `📍 Contract: \`${report.contract}\``,
        `🏷️ Name: *${this.escape(report.name ?? "n/a")}*`,
        `💎 Symbol: *${this.escape(report.symbol ?? "n/a")}*`,
        `📊 Supply: \`${report.totalSupply ?? "n/a"}\` / \`${report.maxSupply ?? "n/a"}\``,
        `👑 Owner: \`${report.owner ?? "n/a"}\``,
        `🛒 Sale Active: ${report.saleActive ? "✅" : "❌"}`,
        `⏸️ Paused: ${report.paused ? "✅" : "❌"}`,
        `💰 Floor: *${report.floorPrice ? report.floorPrice + " ETH" : "n/a"}*`,
        `📦 Supply: \`${report.onChainSupply ?? "n/a"}\``,
        "",
        "*Notes:*",
        ...report.notes.map((n) => `• ${this.escape(n)}`),
      ].join("\n");
      await ctx.replyWithMarkdownV2(text);
    });

    this.bot.command("disperse", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const args = this.extractArg(message?.text);
      if (!args) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/disperse `addr1,addr2` `amt1,amt2` ");
        return;
      }
      const [addrsStr, amtsStr] = args.split(" ");
      const addrs = addrsStr.split(",");
      const amts = amtsStr.split(",");
      
      const shard = this.options.shardManager.firstShard();
      await this.options.walletManager.disperseEth(shard.wallet, addrs, amts);
      await ctx.replyWithMarkdownV2("💸 *Batch dispersal complete*");
    });

    this.bot.command("sweep", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const args = this.extractArg(message?.text);
      if (!args) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/sweep `contractAddr` `tokenId1,tokenId2` ");
        return;
      }
      const [contract, idsStr] = args.split(" ");
      const ids = idsStr.split(",");
      const master = this.options.shardManager.firstShard().wallet.address;
      // Note: This is a simplified sweep for demo. Real logic would involve multiple burner signers.
      const shard = this.options.shardManager.firstShard();
      await this.options.walletManager.consolidateNfts([shard.wallet], master, contract, ids);
      await ctx.replyWithMarkdownV2("🧹 *NFT Consolidation complete*");
    });

    this.bot.command("aimint", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const file = this.extractArg(message?.text) || "SKILL.md";
      await this.options.aiMinter.processSkillFile(file);
      await ctx.replyWithMarkdownV2(`🤖 *AI Minter processed:* \`${this.escape(file)}\``);
    });

    this.bot.command("track", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const collection = this.extractArg(message?.text);
      if (!collection) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/track `collectionAddr` ");
        return;
      }
      this.options.tracker.startFloorTracker(collection, (floor) => {
        ctx.reply(`📊 Floor Alert for ${collection}: ${floor} ETH`).catch(() => {});
      });
      await ctx.replyWithMarkdownV2(`🖼️ *Tracking floor for:* \`${collection}\``);
    });

    this.bot.command("list", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const args = this.extractArg(message?.text);
      if (!args) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/list `contract:tokenId` `priceEth` ");
        return;
      }
      const [token, price] = args.split(" ");
      const shard = this.options.shardManager.firstShard();
      await this.options.marketplace.list(token, price, shard.wallet);
      await ctx.replyWithMarkdownV2(`🌊 *Listed on OpenSea:* \`${token}\` for \`${price} ETH\``);
    });

    this.bot.command("bid", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const args = this.extractArg(message?.text);
      if (!args) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/bid `collectionAddr` `priceEth` ");
        return;
      }
      const [collection, price] = args.split(" ");
      const shard = this.options.shardManager.firstShard();
      await this.options.marketplace.placeBid(collection, price, shard.wallet);
      await ctx.replyWithMarkdownV2(`🌊 *Collection Bid Placed:* \`${collection}\` at \`${price} ETH\``);
    });

    this.bot.command("trackwhale", async (ctx: Context) => {
      if (await this.rejectIfUnauthorized(ctx)) return;
      const message = ctx.message as any;
      const wallet = this.extractArg(message?.text);
      if (!wallet || !ADDRESS_REGEX.test(wallet)) {
        await ctx.replyWithMarkdownV2("❌ *Usage:* \\/trackwhale `0x...` ");
        return;
      }
      this.options.whaleTracker.startTracking(wallet, (act) => {
        const text = `🐋 *Whale Activity Detected*\nWallet: \`${wallet}\`\nAction: *${act.type}*\nCollection: *${act.collection}*\nToken ID: \`${act.tokenId}\`\nPrice: \`${act.price ?? "n/a"} ETH\``;
        ctx.replyWithMarkdownV2(this.escape(text)).catch(() => {});
      });
      await ctx.replyWithMarkdownV2(`🐋 *Now tracking whale:* \`${wallet}\``);
    });

    // Callback Handlers
    this.bot.action("status", async (ctx: Context) => {
      await this.sendFormattedStatus(ctx);
      await ctx.answerCbQuery();
    });

    this.bot.action("startsniper", async (ctx: Context) => {
      const started = this.runtime.start();
      await ctx.replyWithMarkdownV2(
        started ? "✅ *Sniper Armed*" : "⚠️ *Sniper already armed*",
      );
      await ctx.answerCbQuery();
    });

    this.bot.action("stopsniper", async (ctx: Context) => {
      const stopped = this.runtime.stop();
      await ctx.replyWithMarkdownV2(
        stopped ? "🛑 *Sniper Disarmed*" : "⚠️ *Sniper already disarmed*",
      );
      await ctx.answerCbQuery();
    });

    this.bot.action("faq", async (ctx: Context) => {
      await ctx.replyWithMarkdownV2(`*REKT BOT FAQ*\n\n${this.escape(FAQ_TEXT)}`);
      await ctx.answerCbQuery();
    });

    this.bot.action("help", async (ctx: Context) => {
      // Re-use help logic or just reply
      await ctx.replyWithMarkdownV2("*Use /help to see all available commands*");
      await ctx.answerCbQuery();
    });
  }

  private async sendFormattedStatus(ctx: Context): Promise<void> {
    const status = this.runtime.getSettings();
    const isArmed = this.runtime.isArmed();
    const text = [
      "*REKT BOT Runtime Status*",
      `🔫 Sniper: ${isArmed ? "🟢 ARMED" : "🔴 DISARMED"}`,
      "",
      "*Settings*",
      `🎯 Target: \`${status.targetContract}\``,
      `📦 Quantity: \`${status.maxMintQuantity}\``,
      `💰 Max Price: \`${status.maxMintPriceEth} ETH\``,
      `🛡️ Proof Nodes: \`${status.merkleProofCount}\``,
      `🔑 Allowance: \`${status.merkleMaxAllowance}\``,
      "",
      "_Last updated at_ " + this.escape(new Date().toLocaleTimeString()),
    ].join("\n");

    await ctx.replyWithMarkdownV2(text, {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: isArmed ? "🛑 Stop Sniper" : "🔫 Start Sniper",
              callback_data: isArmed ? "stopsniper" : "startsniper",
            },
          ],
        ],
      },
    });
  }

  private escape(text: string): string {
    return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
  }

  private async handleScheduleTime(ctx: Context, action: "start" | "stop"): Promise<void> {
    const message = ctx.message as any;
      const value = this.extractArg(message?.text);
    const epochMs = Number(value);
    if (!Number.isInteger(epochMs) || epochMs <= Date.now()) {
      await ctx.reply(`Usage: /schedule${action}time <future_epoch_ms>`);
      return;
    }
    const job = this.options.scheduler.scheduleAtTime(action, epochMs);
    await ctx.reply(`Scheduled ${action} job ${job.id} at ${epochMs}`);
  }

  private async handleScheduleBlock(ctx: Context, action: "start" | "stop"): Promise<void> {
    const message = ctx.message as any;
    const value = this.extractArg(message?.text);
    const blockNumber = Number(value);
    if (!Number.isInteger(blockNumber) || blockNumber <= 0) {
      await ctx.reply(`Usage: /schedule${action}block <block_number>`);
      return;
    }
    const job = this.options.scheduler.scheduleAtBlock(action, blockNumber);
    await ctx.reply(`Scheduled ${action} job ${job.id} at block ${blockNumber}`);
  }

  private extractArg(text?: string): string | null {
    if (!text) {
      return null;
    }
    const firstSpace = text.indexOf(" ");
    if (firstSpace < 0) {
      return null;
    }
    return text.slice(firstSpace + 1).trim();
  }
}
