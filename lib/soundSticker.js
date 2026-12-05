/**
 * Native WhatsApp Audio Sticker memakai Baileys saja (issue #2932).
 *
 * Alur:
 *  1. Video -> WebP visual (animasi, maks 512x512) + OGG Opus mono 48 kHz (maks MAX_AUDIO_SECONDS, maks MAX_AUDIO_BYTES).
 *  2. Audio di-upload lewat prepareWAMessageMedia, sticker juga.
 *  3. Pesan sticker biasa dibuat dengan generateWAMessageFromContent, lalu audio didaftarkan
 *     ke registry berdasarkan fileSha256 sticker.
 *  4. Saat proto.Message.encode dipanggil untuk pesan yang terdaftar, payload dibungkus
 *     sesuai struktur field 134 > 1 > 26 (sticker) dengan field 24 = 0 dan AudioMessage di field 26.
 *     Pesan lain diencode normal. Monkeypatch hanya dipasang sekali.
 */

const fs = require('fs');
const path = require('path');
const {
    prepareWAMessageMedia,
    generateWAMessageFromContent,
    proto
} = require('@whiskeysockets/baileys');
const {
    MAX_AUDIO_SECONDS,
    MAX_AUDIO_BYTES,
    AUDIO_BITRATES_KBPS,
    AUDIO_SAMPLE_RATE,
    AUDIO_CHANNELS,
    AUDIO_MIMETYPE,
    FFMPEG_ENCODE_TIMEOUT_MS,
    RETRY_TTL_MS
} = require('./soundStickerConfig');
const {
    ensureTmpDir,
    createStickerError,
    runBinary: defaultRunBinary,
    probeVideoStream,
    convertVideoFileToAnimatedSticker
} = require('./stickerMedia');

const ANIMATION_TRY_SECONDS = [16, 12, 8, 6, 4, 3];

const FIELD_AUDIO_STICKER = 134; // wrapper FutureProofMessage pada Message
const FIELD_STICKER_IN_MESSAGE = 26;
const FIELD_FUTURE_PROOF_MESSAGE = 1;
const FIELD_AUDIO_IN_STICKER = 26;
const FIELD_STICKER_FLAG = 24;

// ---------- registry audio per sticker (key: fileSha256 base64) ----------
const pendingAudio = new Map();
// ---------- pesan terkirim, untuk retry receipt ----------
const sentForRetry = new Map();

function registryKey(fileSha256) {
    return Buffer.from(fileSha256).toString('base64');
}

function purgeExpired(map) {
    const now = Date.now();
    for (const [key, entry] of map) {
        if (entry.expiresAt < now) map.delete(key);
    }
}

function registerAudioForSticker(fileSha256, audioMessage) {
    purgeExpired(pendingAudio);
    pendingAudio.set(registryKey(fileSha256), { audioMessage, expiresAt: Date.now() + RETRY_TTL_MS });
}

function findAudioForSticker(stickerMessage) {
    if (!stickerMessage || !stickerMessage.fileSha256) return null;
    const entry = pendingAudio.get(registryKey(stickerMessage.fileSha256));
    if (!entry || entry.expiresAt < Date.now()) return null;
    return entry.audioMessage;
}

/**
 * Dipakai bot.js di getMessage, agar retry receipt untuk Audio Sticker tetap membawa audio.
 * @param {{ id?: string }} key
 * @returns {object|null}
 */
function getSoundStickerMessageForRetry(key) {
    purgeExpired(sentForRetry);
    const entry = sentForRetry.get(key?.id);
    if (entry) {
        const hasAudio = !!findAudioForSticker(entry.message?.stickerMessage);
        console.log(`[SA RETRY] id ${key?.id} ditemukan, audio ${hasAudio ? 'masih terdaftar' : 'SUDAH KEDALUWARSA (retry tanpa audio)'}`);
    } else {
        console.log(`[SA RETRY] id ${key?.id} tidak ada di riwayat kirim (kemungkinan lebih dari 10 menit)`);
    }
    return entry ? entry.message : null;
}

// ---------- encoding kecil untuk wire format protobuf ----------
function varint(value) {
    const bytes = [];
    let v = value;
    while (v > 0x7f) {
        bytes.push((v & 0x7f) | 0x80);
        v = Math.floor(v / 128);
    }
    bytes.push(v);
    return bytes;
}

function tagOf(fieldNumber, wireType) {
    return varint((fieldNumber << 3) | wireType);
}

function lengthDelimited(fieldNumber, bytes) {
    return Buffer.concat([
        Buffer.from(tagOf(fieldNumber, 2)),
        Buffer.from(varint(bytes.length)),
        Buffer.from(bytes)
    ]);
}

let encodePatchInstalled = false;

/**
 * Pasang monkeypatch pada proto.Message.encode. Idempotent: hanya sekali per proses.
 * Pesan yang tidak terdaftar diteruskan ke encode asli tanpa perubahan.
 * @param {object} protoNs objek proto dari Baileys
 */
function installEncodePatch(protoNs = proto) {
    if (encodePatchInstalled) return;
    const MessageType = protoNs.Message;
    const originalEncode = MessageType.encode;
    if (typeof originalEncode !== 'function') {
        throw new Error('proto.Message.encode tidak ditemukan di Baileys');
    }
    if (originalEncode.__soundStickerPatched) {
        encodePatchInstalled = true;
        return;
    }

    const patchedEncode = function encodeWithSoundSticker(message, writer) {
        const sticker = message && message.stickerMessage;
        const audioMessage = findAudioForSticker(sticker);
        if (!audioMessage) {
            return originalEncode.call(this, message, writer);
        }

        // Sticker biasa tanpa field tambahan: field 1-23 dari StickerMessage asli.
        const stickerBytes = Buffer.from(MessageType.StickerMessage.encode(sticker).finish());
        const audioBytes = Buffer.from(MessageType.AudioMessage.encode(audioMessage).finish());

        const stickerFlag = Buffer.concat([Buffer.from(tagOf(FIELD_STICKER_FLAG, 0)), Buffer.from([0])]);
        const audioInSticker = lengthDelimited(FIELD_AUDIO_IN_STICKER, audioBytes);
        const innerSticker = Buffer.concat([stickerBytes, stickerFlag, audioInSticker]);

        // Message { field 26: StickerMessage }, lalu FutureProofMessage { field 1: Message }
        const innerMessage = lengthDelimited(FIELD_STICKER_IN_MESSAGE, innerSticker);
        const futureProof = lengthDelimited(FIELD_FUTURE_PROOF_MESSAGE, innerMessage);

        // Sisa field pesan diencode normal tanpa stickerMessage asli
        const rest = Object.assign(Object.create(Object.getPrototypeOf(message)), message);
        rest.stickerMessage = null;
        const w = originalEncode.call(this, rest, writer);
        w.uint32((FIELD_AUDIO_STICKER << 3) | 2).bytes(futureProof);
        return w;
    };
    patchedEncode.__soundStickerPatched = true;
    MessageType.encode = patchedEncode;
    encodePatchInstalled = true;
}

installEncodePatch();

// ---------- antrian: satu konversi FFmpeg dalam satu waktu ----------
let queueTail = Promise.resolve();
function runSerialized(task) {
    const run = queueTail.then(task);
    queueTail = run.catch(() => {});
    return run;
}

// ---------- konversi ----------
async function encodeAudio(videoPath, outPath, { bitrateKbps, durationSec, runBinary }) {
    const args = [
        '-y',
        '-i', videoPath,
        '-vn',
        '-map', '0:a:0',
        '-t', String(durationSec),
        '-c:a', 'libopus',
        '-b:a', `${bitrateKbps}k`,
        '-ac', String(AUDIO_CHANNELS),
        '-ar', String(AUDIO_SAMPLE_RATE),
        '-f', 'ogg',
        outPath
    ];
    try {
        await runBinary('ffmpeg', args, FFMPEG_ENCODE_TIMEOUT_MS);
    } catch (err) {
        if (err.code === 'ENOENT') {
            throw createStickerError('FFMPEG_MISSING', 'FFmpeg tidak tersedia di sistem.');
        }
        throw createStickerError('AUDIO_ENCODE_FAILED', 'Gagal mengekstrak audio dari video.');
    }
    return fs.readFileSync(outPath);
}

/**
 * Membuat payload Audio Sticker dari file video di disk.
 * @param {string} videoPath
 * @param {{ runBinary?: Function, probe?: object, jobDir: string }} opts
 * @returns {Promise<{ webp: Buffer, audio: Buffer, info: object }>}
 */
async function buildSoundStickerPayload(videoPath, opts) {
    const runBinary = opts.runBinary || defaultRunBinary;
    const jobDir = opts.jobDir;
    const probe = opts.probe || await probeVideoStream(videoPath, { runBinary });

    if (!probe.valid || !probe.hasVideo) {
        throw createStickerError('INVALID_VIDEO', 'Video tidak valid atau rusak sehingga tidak dapat diproses.');
    }
    if (!probe.hasAudio) {
        throw createStickerError('NO_AUDIO', 'Video ini tidak memiliki audio, jadi tidak bisa dibuat menjadi Audio Sticker.');
    }

    const sourceDurationSec = Number(probe.duration) || 0;
    const durationUnknown = sourceDurationSec <= 0;
    const durationSec = durationUnknown ? MAX_AUDIO_SECONDS : Math.min(sourceDurationSec, MAX_AUDIO_SECONDS);
    const truncated = !durationUnknown && sourceDurationSec > MAX_AUDIO_SECONDS;

    const outPath = path.join(jobDir, 'audio.ogg');
    let audio = null;
    let bitrateKbps = null;
    let finalDurationSec = durationSec;

    for (const kbps of AUDIO_BITRATES_KBPS) {
        const buf = await encodeAudio(videoPath, outPath, { bitrateKbps: kbps, durationSec, runBinary });
        if (buf.length <= MAX_AUDIO_BYTES) {
            audio = buf;
            bitrateKbps = kbps;
            break;
        }
    }

    if (!audio) {
        // Bitrate terendah pun terlalu besar: ambil durasi terpanjang yang masih muat (margin 5%).
        const minKbps = AUDIO_BITRATES_KBPS[AUDIO_BITRATES_KBPS.length - 1];
        finalDurationSec = Math.floor((MAX_AUDIO_BYTES * 8) / (minKbps * 1000) * 0.95);
        const buf = await encodeAudio(videoPath, outPath, { bitrateKbps: minKbps, durationSec: finalDurationSec, runBinary });
        if (buf.length > MAX_AUDIO_BYTES) {
            throw createStickerError('AUDIO_TOO_LARGE', 'Audio tidak bisa dikecilkan sampai batas ukuran WhatsApp.');
        }
        audio = buf;
        bitrateKbps = minKbps;
    }

    // Panjang animasi dicoba dari yang terpanjang. Jika WebP melebihi batas ukuran, coba yang lebih pendek.
    // Animasi tidak boleh di bawah 3 detik.
    let webp = null;
    let animationSec = null;
    let lastError = null;
    for (const sec of ANIMATION_TRY_SECONDS) {
        try {
            webp = await convertVideoFileToAnimatedSticker(videoPath, { runBinary, durationLimitSec: sec });
            animationSec = sec;
            break;
        } catch (err) {
            if (err?.code !== 'SIZE_EXCEEDED') throw err;
            lastError = err;
        }
    }
    if (!webp) throw lastError;

    return {
        webp,
        audio,
        info: {
            bitrateKbps,
            animationSec,
            durationSec: finalDurationSec,
            sourceDurationSec,
            truncated,
            durationUnknown,
            bytes: audio.length
        }
    };
}

/**
 * Kirim satu pesan Audio Sticker (sticker animasi + audio OGG Opus) lewat socket Baileys.
 * @param {object} sock socket Baileys utama
 * @param {string} chatId
 * @param {{ webp: Buffer, audio: Buffer }} payload
 * @param {{ quoted?: object }} [opts]
 * @returns {Promise<{ messageId: string }>}
 */
async function sendSoundSticker(sock, chatId, payload, opts = {}) {
    if (!sock || typeof sock.relayMessage !== 'function' || typeof sock.waUploadToServer !== 'function') {
        throw createStickerError('BAD_SOCKET', 'Socket WhatsApp belum siap untuk mengirim Audio Sticker.');
    }
    installEncodePatch();

    const audioMedia = await prepareWAMessageMedia(
        { audio: payload.audio, mimetype: AUDIO_MIMETYPE, ptt: false },
        { upload: sock.waUploadToServer }
    );
    const stickerMedia = await prepareWAMessageMedia(
        { sticker: payload.webp },
        { upload: sock.waUploadToServer }
    );
    const stickerMessage = stickerMedia.stickerMessage;
    if (!stickerMessage || !audioMedia.audioMessage) {
        throw createStickerError('UPLOAD_FAILED', 'Upload audio atau sticker ke WhatsApp gagal.');
    }
    stickerMessage.isAnimated = true; // WebP hasil video selalu animasi

    // Pesan sticker biasa agar Baileys membuat atribut stanza yang benar
    const userJid = sock.user?.id;
    const full = generateWAMessageFromContent(chatId, { stickerMessage }, {
        userJid,
        quoted: opts.quoted
    });
    const messageId = full.key.id;

    // Audio didaftarkan sebelum encode, lalu tetap disimpan untuk retry
    registerAudioForSticker(stickerMessage.fileSha256, audioMedia.audioMessage);
    purgeExpired(sentForRetry);
    sentForRetry.set(messageId, { message: full.message, expiresAt: Date.now() + RETRY_TTL_MS });

    // Cek diagnostik: pastikan encode menghasilkan field 134 (Audio Sticker) dan bukan sticker biasa.
    const wire = Buffer.from(proto.Message.encode(full.message).finish());
    const hasWrapper = wire.includes(Buffer.from([0xb2, 0x08]));
    console.log(`[SA SEND] ${chatId} | audio ${(payload.audio.length / 1024).toFixed(0)} KB | webp ${(payload.webp.length / 1024).toFixed(0)} KB | wrapper134 ${hasWrapper ? 'ok' : 'HILANG'} | msg ${messageId}`);

    await sock.relayMessage(chatId, full.message, { messageId });
    return { messageId };
}

/**
 * Pipeline lengkap dari buffer video: konversi lalu kirim. Satu job berjalan per waktu.
 * Temp file dihapus setelah selesai (berhasil maupun gagal).
 * @param {object} sock
 * @param {string} chatId
 * @param {Buffer} videoBuffer
 * @param {{ quoted?: object, runBinary?: Function }} [opts]
 * @returns {Promise<{ messageId: string, info: object }>}
 */
function sendSoundStickerFromVideo(sock, chatId, videoBuffer, opts = {}) {
    return runSerialized(async () => {
        const jobDir = fs.mkdtempSync(path.join(ensureTmpDir(), 'sound-'));
        try {
            const videoPath = path.join(jobDir, 'input.mp4');
            fs.writeFileSync(videoPath, videoBuffer);
            const payload = await buildSoundStickerPayload(videoPath, {
                runBinary: opts.runBinary,
                probe: opts.probe,
                jobDir
            });
            const sent = await sendSoundSticker(sock, chatId, payload, { quoted: opts.quoted });
            return { messageId: sent.messageId, info: payload.info };
        } finally {
            try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
        }
    });
}

/**
 * Catatan untuk pengguna jika audio dipotong atau durasinya tidak terbaca.
 * @param {object} info
 * @returns {string|null}
 */
function formatDurationNote(info) {
    if (!info) return null;
    if (info.truncated) {
        return `ℹ️ Audio dipotong: diambil ${info.durationSec} detik pertama dari ${Math.round(info.sourceDurationSec)} detik (batas ${MAX_AUDIO_SECONDS} detik).`;
    }
    if (info.durationUnknown) {
        return `ℹ️ Durasi asli audio tidak terbaca, jadi dibatasi maksimal ${MAX_AUDIO_SECONDS} detik.`;
    }
    return null;
}

/**
 * Pesan error yang aman untuk pengguna. Tidak ada fallback ke sticker biasa atau voice note.
 * @param {Error & { code?: string }} error
 * @returns {string}
 */
function formatAudioStickerError(error) {
    switch (error?.code) {
        case 'NO_AUDIO':
            return '❌ Video ini tidak memiliki audio, jadi tidak bisa dibuat menjadi Audio Sticker. Pilih *Sticker Tanpa Audio*.';
        case 'INVALID_VIDEO':
        case 'NO_VIDEO':
            return '❌ Video tidak valid atau rusak sehingga tidak dapat diproses.';
        case 'VIEW_ONCE_REJECTED':
            return '❌ Video *lihat sekali* tidak didukung untuk Audio Sticker.';
        case 'FFMPEG_MISSING':
            return '❌ FFmpeg tidak tersedia di server, Audio Sticker tidak bisa dibuat.';
        case 'AUDIO_ENCODE_FAILED':
            return '❌ Gagal mengekstrak audio dari video. Coba video lain.';
        case 'AUDIO_TOO_LARGE':
            return '❌ Audio tidak bisa dikecilkan sampai batas ukuran WhatsApp. Coba video yang lebih pendek.';
        case 'UPLOAD_FAILED':
            return '❌ Gagal mengunggah Audio Sticker ke WhatsApp. Coba lagi nanti.';
        case 'BAD_SOCKET':
            return '❌ Koneksi WhatsApp belum siap untuk mengirim Audio Sticker. Coba lagi sebentar.';
        case 'VIDEO_TOO_LARGE':
        case 'STICKER_TOO_LARGE':
            return `❌ ${error.message || 'Ukuran file melebihi batas.'}`;
        default:
            return '❌ Gagal membuat Audio Sticker. Pastikan video valid dan coba lagi nanti.';
    }
}

module.exports = {
    MAX_AUDIO_SECONDS,
    MAX_AUDIO_BYTES,
    buildSoundStickerPayload,
    sendSoundSticker,
    sendSoundStickerFromVideo,
    getSoundStickerMessageForRetry,
    installEncodePatch,
    formatDurationNote,
    formatAudioStickerError,
    // untuk test
    _registerAudioForSticker: registerAudioForSticker,
    _findAudioForSticker: findAudioForSticker
};
