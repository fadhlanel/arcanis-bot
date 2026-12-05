/**
 * Konfigurasi tunggal fitur Native WhatsApp Audio Sticker (issue Baileys #2932).
 * Semua batas durasi, ukuran, dan bitrate diambil dari file ini. Jangan tulis angka ini di file lain.
 */

// Durasi audio maksimal (detik). Angka ini mengikuti uji komunitas di issue #2932,
// bukan batas resmi WhatsApp. Jika sumber lebih panjang, diambil MAX_AUDIO_SECONDS detik pertama.
const MAX_AUDIO_SECONDS = 240;

// Ukuran maksimal file OGG Opus (byte).
const MAX_AUDIO_BYTES = 950_000;

// Bitrate dicoba berurutan; dipakai yang tertinggi yang masih di bawah MAX_AUDIO_BYTES.
const AUDIO_BITRATES_KBPS = [28, 24, 20, 16];

const AUDIO_SAMPLE_RATE = 48000;
const AUDIO_CHANNELS = 1;
const AUDIO_MIMETYPE = 'audio/ogg; codecs=opus';

// Batas waktu satu kali encode FFmpeg (ms).
const FFMPEG_ENCODE_TIMEOUT_MS = 120_000;

// Batas waktu unduh video dari WhatsApp untuk perintah .sa (ms).
const DOWNLOAD_TIMEOUT_MS = 60_000;

// Berapa lama pesan Audio Sticker yang terkirim tetap bisa diulang saat retry receipt (ms).
const RETRY_TTL_MS = 10 * 60 * 1000;

module.exports = {
    MAX_AUDIO_SECONDS,
    MAX_AUDIO_BYTES,
    AUDIO_BITRATES_KBPS,
    AUDIO_SAMPLE_RATE,
    AUDIO_CHANNELS,
    AUDIO_MIMETYPE,
    FFMPEG_ENCODE_TIMEOUT_MS,
    DOWNLOAD_TIMEOUT_MS,
    RETRY_TTL_MS
};
