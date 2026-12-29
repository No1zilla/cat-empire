# Косынка: дуэль

Klondike, Spider and TriPeaks with asynchronous duels for VK Mini Apps.

## Run locally

```bash
node solitaire/server/index.js   # API on :5181, guest mode
npx vite solitaire               # game on :5180, proxies /api
```

## Checks

```bash
node --test solitaire/test/*.test.js
npx vite build solitaire
node solitaire/scripts/store-art.mjs   # art/icon.svg, art/cover.svg
```

## Production settings

| Where | Variable | Meaning |
|-------|----------|---------|
| server | `VK_APP_SECRET` | secret key of the VK app; set it in the hosting panel, never in code |
| server | `NODE_ENV=production` | refuses to start without the secret |
| server | `DB_PATH` | SQLite file on a persistent volume |
| client build | `VITE_API_URL` | public URL of the server |

Payment callback address in the VK app settings: `<server>/api/vk/payments`.

The server needs Node 22.13 or newer (`node:sqlite`).

## Known limits

- The wallet (coins, boosters, skins) lives on the device; the server keeps a backup that restores an unused install. It does not merge two devices in use, and a player can still edit their own balance.
- The referee replays every move, but cannot tell a person from a program that solves the deal at human speed.
- Freezes are capped at 3 per game; the server does not track how many a player owns.

## Artwork credits

`public/courts/` (J, Q, K figures): Byron Knoll's Vector Playing Cards, public domain, via github.com/notpeter/Vector-Playing-Cards. Cropped and converted to WebP.
