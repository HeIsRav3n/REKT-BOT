# REKT BOT Scaffold

High-performance NFT mint/sniping bot scaffold in TypeScript.

## Features

Mempool Sniping Detects mints before they confirm
Multi Relay Support Public Flashbots and bloXroute
Wallet Sharding Isolated lanes for high concurrency
Auto Contract Ops Automated execution logic
Whale Copy Mint Mirror top collector activity
On Chain Scouting Real time contract analysis

## Quick Start

```bash
npm install
cp .env.example .env
npm run build
npm run start
```

## How To Use

1 Configure target contract using /settarget
2 Adjust quantity and max price limits
3 Arm listener with /startsniper
4 Monitor status using dashboard

## Next Extensions

- Add Postgres execution logs and observability dashboards for long-term tracking.
- Implement more complex multi-call mint selectors for variable mint function shapes.
- Integrate Reservoir or OpenSea API for floor price and volume scouting.
- Add support for non-EVM chains (e.g., Base or Blast specific optimizations).
- Enhance the Telegram interface with interactive menus and real-time gas monitoring.
