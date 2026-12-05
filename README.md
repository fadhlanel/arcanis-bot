<div align="center">

<img src="assets/readme/hero-simple.svg" alt="ARCANIS BOT" width="600">

# ARCANIS BOT

**WhatsApp multi‑device bot** — group moderation, media downloads, stickers, AI utilities, fun commands.  
Built on [Baileys v7](https://github.com/WhiskeySockets/Baileys) with a fixed‑pairing terminal flow.

[English](#) · [Bahasa Indonesia](README.id.md)

</div>

---

## ✨ Why ARCANIS BOT

- **Fixed pairing code `ARCANISS`** — no QR juggling. 8‑character code printed in terminal, typed on bot's phone.
- **Terminal‑first UX** — clean block‑glyph logo, boot panel, pairing panel with ANSI colors (disable with `NO_ANSI=1`).
- **Multi‑device (MD)** — runs on a dedicated WhatsApp account; you keep using your personal one.
- **Moderation toolkit** — anti‑link, anti‑spam, warnings, group management, media commands, and utility surfaces.
- **Split‑proof menus** — long menus chunked automatically so WhatsApp never truncates them.

## 🚀 Quick Start

### 1. Install

```bash
git clone https://github.com/fadhlanel/arcanis-bot.git
cd arcanis-bot
cp .env.example .env
npm install
```

### 2. Pair

```bash
npm start
```

When the pairing panel shows `MENUNGGU INPUT`, enter your bot number (e.g., `6281234567890`).

On the bot's phone:  
**Settings → Linked Devices → Link a Device → Link with phone number instead**, then type `ARCANISS`.

Wait for the **Connected!** banner — session saved, reconnects automatically.

## 🧩 Features

| Category | Highlights |
|----------|------------|
| **🛡️ Admin** | Tag all / hidden tag, kick, promote/demote, mute/unmute, warn system, pin messages |
| **🧰 Moderation** | Anti‑link, anti‑spam, anti‑delete backup, group info, lock, welcome/goodbye messages |
| **🔧 Utilities** | AI chat (`.ai`/`.gpt`/`.gemini`), translation, URL converter, website screenshot, view‑once viewer |
| **🖼️ Stickers & images** | Sticker maker, sticker→image, crop, blur, background removal, emoji mixer, Telegram sticker grab |
| **📥 Downloads** | YouTube, TikTok, Instagram, Facebook, Twitter/X, Pinterest, Threads, Reddit, SoundCloud, Bilibili |
| **🎮 Fun & effects** | Ship memes, user memes, anime actions, image filters, flag effects |
| **👑 Owner controls** | Public/private mode, sudo users, session cleanup, auto‑typing/auto‑read/auto‑react toggles |

## ⚙️ Configuration

All configuration in `.env` (optional):

```bash
BOT_NUMBER=6281234567890       # Bot's WhatsApp number (digits only)
OWNER_NUMBER=6289876543210     # Your personal number (gets owner privileges)
PAIRING_MODE=                  # Set to `qr` for QR pairing instead of code
NO_ANSI=0                      # Set `1` to disable ANSI colors (panels/log files)
```

Further settings (bot name, version, sticker pack) in `settings.js`.

## 📁 Project Structure

```
arcanis-bot/
├── index.js              # Supervisor – forks bot.js, relaunches on exit code 42 (.update)
├── bot.js                # Worker – banners, pairing logic, connection handling
├── settings.js           # Base config (name, version, owner fallback, packname)
├── commands/             # 100+ command modules
├── lib/                  # Core helpers (banner.js, antilink.js, sticker.js, …)
├── data/                 # JSON state (anti‑delete, autoread, message counts)
├── assets/               # Images, sticker assets, README banner
├── scrapr-main/          # Vendored @coflyn/scrapr v1.4.0 downloader modules
├── session/              # WhatsApp credentials – DO NOT COMMIT
└── baileys_store.json    # Chat/message index
```

## 🔧 Troubleshooting

| Symptom | Likely fix |
|---------|------------|
| Banner appears, nothing connects | Ensure `BOT_NUMBER` is set in `.env` (digits only). |
| "Connection closed / 401" loop | Delete `session/` folder and re‑pair. |
| Pairing code rejected | Enter code on **bot's phone**, within the time window, and ensure the number isn't already logged in elsewhere. |
| Banner shows garbage characters | Set `NO_ANSI=1` or `NO_COLOR=1`. |
| `npm install` fails on panels/VPS | Run `npm run install:panel`. |
| SoundCloud fails with "butuh ffmpeg" | Install ffmpeg (`apt install ffmpeg`). |

## 🔐 Security

- **Never commit/share the `session/` folder** — contains WhatsApp credentials.
- The fixed pairing code (`ARCANISS`) is safe for personal bots as long as only you can read the terminal.
- Downloaders rely on third‑party services; respect each platform's terms.
- This project is **not affiliated with WhatsApp or Meta**.

## 📄 License

MIT License — see [LICENSE](LICENSE).

Copyright © 2026 fadhlanel.