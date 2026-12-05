<div align="center">

<img src="assets/readme/hero-simple.svg" alt="ARCANIS BOT" width="600">

# ARCANIS BOT

**Bot WhatsApp multi‑device** — moderasi grup, unduhan media, stiker, utilitas AI, perintah seru.  
Dibangun di atas [Baileys v7](https://github.com/WhiskeySockets/Baileys) dengan alur pairing terminal yang simpel.

[English](README.md) · [Bahasa Indonesia](#)

</div>

---

## ✨ Kenapa ARCANIS BOT

- **Kode pairing tetap `ARCANISS`** — tidak perlu QR. Kode 8 karakter dicetak di terminal, diketik di HP bot.
- **Pengalaman terminal dulu** — logo block‑glyph rapi, panel boot & pairing dengan warna ANSI (bisa dimatikan dengan `NO_ANSI=1`).
- **Multi‑device (MD)** — berjalan di akun WhatsApp khusus bot; nomor personal Anda tetap normal.
- **Toolkit moderasi** — anti‑link, anti‑spam, warning, manajemen grup, perintah media & utilitas.
- **Menu anti‑terpotong** — menu panjang dipecah otomatis agar WhatsApp tidak memotongnya.

## 🚀 Mulai Cepat

### 1. Install

```bash
git clone https://github.com/fadhlanel/arcanis-bot.git
cd arcanis-bot
cp .env.example .env
npm install
```

### 2. Pairing

```bash
npm start
```

Saat panel pairing menampilkan `MENUNGGU INPUT`, masukkan nomor bot (misal `6281234567890`).

Di HP bot:  
**Settings → Linked Devices → Link a Device → Link with phone number instead**, lalu ketik `ARCANISS`.

Tunggu banner **Connected!** — session tersimpan, reconnect otomatis.

## 🧩 Fitur

| Kategori | Sorotan |
|----------|---------|
| **🛡️ Admin** | Tag semua / tag tersembunyi, kick, promote/demote, mute/unmute, sistem warning, pin pesan |
| **🧰 Moderasi** | Anti‑link, anti‑spam, cadangan pesan terhapus, info grup, lock, pesan welcome/goodbye |
| **🔧 Utilitas** | Chat AI (`.ai`/`.gpt`/`.gemini`), terjemahan, konverter URL, screenshot situs, lihat view‑once |
| **🖼️ Stiker & gambar** | Pembuat stiker, stiker→gambar, crop, blur, hapus latar, emoji mix, ambil stiker Telegram |
| **📥 Unduhan** | YouTube, TikTok, Instagram, Facebook, Twitter/X, Pinterest, Threads, Reddit, SoundCloud, Bilibili |
| **🎮 Fun & efek** | Meme ship, meme pengguna, aksi anime, filter gambar, filter bendera |
| **👑 Kontrol owner** | Mode public/private, sudo user, bersihkan session, saklar auto‑typing/auto‑read/auto‑react |

## ⚙️ Konfigurasi

Semua konfigurasi di `.env` (opsional):

```bash
BOT_NUMBER=6281234567890       # Nomor WhatsApp bot (hanya angka)
OWNER_NUMBER=6289876543210     # Nomor pribadi Anda (dapat hak owner)
PAIRING_MODE=                  # Isi `qr` untuk pairing QR
NO_ANSI=0                      # Isi `1` untuk nonaktifkan warna ANSI
```

Pengaturan lanjut (nama bot, versi, paket stiker) di `settings.js`.

## 📁 Struktur Proyek

```
arcanis-bot/
├── index.js              # Supervisor – fork bot.js, relaunch saat exit code 42 (.update)
├── bot.js                # Worker – banner, logika pairing, penanganan koneksi
├── settings.js           # Konfigurasi dasar (nama, versi, fallback owner, packname)
├── commands/             # 100+ modul perintah
├── lib/                  # Helper inti (banner.js, antilink.js, sticker.js, …)
├── data/                 # State JSON (anti‑delete, autoread, hitung pesan)
├── assets/               # Gambar, aset stiker, banner README
├── scrapr-main/          # Modul downloader: @coflyn/scrapr v1.4.0
├── session/              # Kredensial WhatsApp – JANGAN COMMIT
└── baileys_store.json    # Indeks chat/pesan
```

## 🔧 Troubleshooting

| Gejala | Solusi |
|--------|--------|
| Banner muncul, tidak connect | Pastikan `BOT_NUMBER` ada di `.env` (hanya angka). |
| "Connection closed / 401" berulang | Hapus folder `session/` dan pairing ulang. |
| Kode pairing ditolak | Masukkan kode di **HP bot**, dalam jendela waktu, dan nomor belum login di tempat lain. |
| Banner tampil karakter aneh | Set `NO_ANSI=1` atau `NO_COLOR=1`. |
| `npm install` gagal di panel/VPS | Jalankan `npm run install:panel`. |
| SoundCloud gagal "butuh ffmpeg" | Install ffmpeg (`apt install ffmpeg`). |

## 🔐 Keamanan

- **Jangan pernah share/commit folder `session/`** — berisi kredensial WhatsApp.
- Kode pairing tetap (`ARCANISS`) aman untuk bot pribadi selama hanya Anda yang bisa baca terminal.
- Downloader bergantung layanan pihak ketiga; hormati ketentuan masing‑masing platform.
- Proyek ini **tidak berafiliasi dengan WhatsApp atau Meta**.

## 📄 Lisensi

MIT License — lihat [LICENSE](LICENSE).

Copyright © 2026 fadhlanel.