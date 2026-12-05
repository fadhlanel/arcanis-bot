# Project: knightbot (bot WhatsApp, Baileys 7.0.0-rc14)
- Entry: index.js (supervisor, menjalankan bot.js sebagai child process). MAIN_FILE = index.js. Tidak membuka port HTTP.
- Startup: node --max-old-space-size=700 /home/container/index.js. Tanpa npm install saat start (dulu OOM 137).
- Runtime Node 20.20.2, RAM 1024 MB. Pasang satu paket per npm install dengan timeout besar.
- .env: BOT_NUMBER, OWNER_NUMBER. Pairing memakai BOT_NUMBER.
- Satu library WA: @whiskeysockets/baileys. @xbibzlibrary/whatsbibz SUDAH DIHAPUS (jangan dipasang lagi).
- Sesi: ./session (jangan dihapus kecuali pairing ulang). session-audio-sticker/ tidak dipakai.
- Pengguna melarang auto-follow channel dan auto-join grup. Jangan tambahkan kode itu.
- Engine jsdom/undici/@distube/ytdl-core minta Node 22, container Node 20: hanya warning.

## Native WhatsApp Audio Sticker (.sa / .soundsticker / .stikeraudio, .s audio)
- Konfigurasi: lib/soundStickerConfig.js. MAX_AUDIO_SECONDS = 240, MAX_AUDIO_BYTES = 950000, bitrate 28,24,20,16 kbps, OGG Opus mono 48 kHz, audio/ogg; codecs=opus, ptt false.
- lib/soundSticker.js: buildSoundStickerPayload, sendSoundSticker, sendSoundStickerFromVideo (antrian serial), formatDurationNote, formatAudioStickerError. Animasi dicoba 16, 12, 8, 6, 4, 3 detik (ANIMATION_TRY_SECONDS) hanya jika SIZE_EXCEEDED.
- Monkeypatch proto.Message.encode sekali: sticker terdaftar (registry per fileSha256, TTL 10 menit) dibungkus field 134 > 1 > 26, field 24 = 0, AudioMessage di field 26.
- Retry: bot.js getMessage memanggil getSoundStickerMessageForRetry(key) dulu.
- commands/soundsticker.js: getQuotedVideo hanya membaca quotedMessage (bukan pesan command), normalizeMessageContent, ephemeral/viewOnce. Jika url/directPath kosong, sock.updateMediaMessage lalu downloadMediaMessage. Batas unduh DOWNLOAD_TIMEOUT_MS 60 detik. Cooldown 15 detik, lock per chat, tanpa fallback.
- .s audio (commands/sticker.js sendAudioSticker) memakai pipeline yang sama.
- Jika audio dipotong, bot mengirim catatan durasi asli dan hasil. Tidak ada pemotongan diam-diam.
- Patch WAProto Baileys tetap di scripts/patch-node-modules.js.

## Sticker utama dan auto crop 1:1
- lib/stickerMedia.js (gambar, video, pass 1–3) dan lib/sticker.js (gambar) memakai scale increase + crop (512 atau 320), bukan pad. Uji video 1280x720 → WebP 512x512.
- Jalur lain (commands/igs.js, anime.js, stickertelegram.js, sticker-alt.js, lib/sticker.js baris 136) masih pad, belum diubah.
- Pass 2 dan 3 memakai durationLimitSec penuh (sebelumnya terpotong 2–3 detik).

## Status uji
- Test: node --test test/sticker.test.js test/dependency-check.test.js (21 lulus).
- Durasi WebP diukur dari chunk ANMF karena ffmpeg/ffprobe tidak bisa membaca durasi WebP animasi di container ini.
- Uji: 8 detik → 752 KB; 12 detik → 596 KB (31 dtk); 16 detik muat; 20 detik → 542 KB tapi 63 dtk (tidak dipakai).
- Restart 08:23 dan 08:40: bot TERHUBUNG. Perubahan auto crop belum direstart.
- Log .sa 08:13/08:14 di grup: url/directPath/mediaKey true, lalu tidak ada log lanjutan (kemungkinan unduhan macet sampai timeout). Belum selesai dianalisis.
- Belum diuji di WhatsApp: audio di perangkat penerima, chat pribadi, deviceSentMessage, retry, video tanpa audio, durasi 10–300 detik.
## Bug .video tidak terkirim (diperbaiki)
- Penyebab: lib/converter.js ffmpeg() tidak membaca stderr, jadi ffmpeg macet saat buffer pipe penuh. Tanpa timeout dan tanpa error, pesan tidak pernah terkirim dan tidak ada pesan error.
- Perbaikan: stderr dibaca, timeout 150 detik (SIGKILL), error jelas, temp dibersihkan. toVideo memakai -preset ultrafast dan parameter timeout. Jika konversi gagal atau timeout, commands/video.js mengirim video asli (raw).
- commands/video.js mencatat log [Downloader][youtube][CONVERT] start / status=success / status=failed.
- Uji: test 21 lulus. Video uji 30 detik: ultrafast 40 dtk, veryfast 84 dtk (CPU efektif 1 core). Uji timeout 1 detik: error dalam 1,2 detik, temp bersih.
- Pemakai lain wrapper yang sama (song.js toAudio, sticker.js ffmpeg gambar) ikut mendapat timeout dan error baru.
