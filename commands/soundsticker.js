const {
    downloadMediaMessage,
    normalizeMessageContent,
    getContentType
} = require('@whiskeysockets/baileys');
const {
    MAX_VIDEO_INPUT_BYTES
} = require('../lib/stickerMedia');
const {
    sendSoundStickerFromVideo,
    formatDurationNote,
    formatAudioStickerError
} = require('../lib/soundSticker');
const {
    MAX_AUDIO_SECONDS,
    DOWNLOAD_TIMEOUT_MS
} = require('../lib/soundStickerConfig');

const COOLDOWN_MS = 15_000;

const busyChats = new Set();
const lastRunByChat = new Map();

const VIEW_ONCE_KEYS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];

/**
 * contextInfo dari sebuah isi pesan, setelah wrapper (ephemeral, viewOnce, dll) dibuka
 * oleh normalizeMessageContent.
 */
function getContextInfo(content) {
    const normalized = normalizeMessageContent(content);
    if (!normalized) return null;
    const type = getContentType(normalized);
    return (type && normalized[type]?.contextInfo) || null;
}

/**
 * Ambil video dari pesan yang DIBALAS. Pesan command .sa sendiri tidak pernah dipakai sebagai sumber.
 * @returns {{status: 'ok', quotedWAMessage: object, media: object}
 *   | {status: 'no_quote' | 'no_video' | 'view_once' | 'incomplete'}}
 */
function getQuotedVideo(message) {
    const ctx = getContextInfo(message.message);
    const rawQuoted = ctx?.quotedMessage;
    if (!rawQuoted) return { status: 'no_quote' };

    const inner = rawQuoted.ephemeralMessage?.message || rawQuoted;
    if (VIEW_ONCE_KEYS.some((k) => rawQuoted[k] || inner[k])) return { status: 'view_once' };

    const quoted = normalizeMessageContent(rawQuoted);
    if (!quoted || getContentType(quoted) !== 'videoMessage') return { status: 'no_video' };

    const media = quoted.videoMessage;
    if (!media.mediaKey) return { status: 'incomplete' };

    // Bentuk WAMessage untuk video yang dikutip. Participant diambil dari contextInfo (pengirim video asli).
    const quotedWAMessage = {
        key: {
            remoteJid: ctx.remoteJid || message.key?.remoteJid,
            id: ctx.stanzaId,
            participant: ctx.participant,
            fromMe: false
        },
        message: quoted
    };
    return { status: 'ok', quotedWAMessage, media };
}

/**
 * Unduh video yang dikutip. Jika url dan directPath kosong, minta WhatsApp mengirim ulang
 * alamat media (media retry) lewat socket, lalu unduh dari hasilnya.
 */
async function downloadQuotedVideo(sock, quotedWAMessage) {
    const media = quotedWAMessage.message.videoMessage;
    let target = quotedWAMessage;
    console.log('[SA] quoted video: url:', !!media.url, '| directPath:', !!media.directPath, '| mediaKey:', !!media.mediaKey);

    if (!media.url && !media.directPath) {
        try {
            target = await sock.updateMediaMessage(quotedWAMessage);
        } catch (error) {
            const err = new Error('Metadata media tidak lengkap');
            err.code = 'INCOMPLETE_MEDIA';
            err.cause = error;
            throw err;
        }
    }
    try {
        return await downloadMediaMessage(target, 'buffer', {}, {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage
        });
    } catch (error) {
        if (/No valid media URL|directPath/i.test(error?.message || '')) {
            const err = new Error('Metadata media tidak lengkap');
            err.code = 'INCOMPLETE_MEDIA';
            err.cause = error;
            throw err;
        }
        throw error;
    }
}

/** Batas waktu unduh, supaya chat tidak terkunci lama jika WhatsApp tidak merespons. */
function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error('Unduh video melewati batas waktu');
            err.code = 'DOWNLOAD_TIMEOUT';
            reject(err);
        }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Perintah .sa / .soundsticker / .stikeraudio: balas video, bot membuat satu Audio Sticker
 * (animasi WebP + audio Opus dalam satu pesan). Tidak ada fallback ke sticker biasa.
 * @param {object} sock   socket Baileys utama
 * @param {string} chatId
 * @param {object} message pesan command
 */
async function soundStickerCommand(sock, chatId, message) {
    const reply = (text) => sock.sendMessage(chatId, { text }, { quoted: message }).catch(() => {});

    const source = getQuotedVideo(message);
    if (source.status === 'no_quote') {
        return reply('❌ Reply video yang ingin dijadikan Audio Sticker.');
    }
    if (source.status === 'no_video') {
        return reply('❌ Media video tidak ditemukan dalam pesan yang dibalas.');
    }
    if (source.status === 'view_once') {
        return reply('❌ Video *lihat sekali* tidak didukung untuk Audio Sticker.');
    }
    if (source.status === 'incomplete') {
        return reply('❌ Metadata media tidak lengkap. Silakan kirim ulang video dan coba lagi.');
    }

    // Cegah pemrosesan ganda dan spam dari chat yang sama.
    if (busyChats.has(chatId)) {
        return reply('⏳ Masih ada Audio Sticker yang diproses di chat ini. Tunggu sampai selesai.');
    }
    const now = Date.now();
    const last = lastRunByChat.get(chatId) || 0;
    if (now - last < COOLDOWN_MS) {
        const wait = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
        return reply(`⏳ Tunggu ${wait} detik sebelum membuat Audio Sticker lagi.`);
    }

    busyChats.add(chatId);
    lastRunByChat.set(chatId, now);
    try {
        await reply(`⏳ Sedang memproses *Audio Sticker* (audio maksimal ${MAX_AUDIO_SECONDS} detik). Mohon tunggu...`);

        const declared = source.media.fileLength;
        if (declared && Number(declared) > MAX_VIDEO_INPUT_BYTES) {
            return reply(`❌ Ukuran video melebihi batas ${MAX_VIDEO_INPUT_BYTES / (1024 * 1024)} MB untuk Audio Sticker.`);
        }

        const video = await withTimeout(downloadQuotedVideo(sock, source.quotedWAMessage), DOWNLOAD_TIMEOUT_MS);
        if (!Buffer.isBuffer(video) || video.length === 0) {
            return reply('❌ Gagal mengunduh video dari WhatsApp. Kirim ulang video lalu coba lagi.');
        }
        if (video.length > MAX_VIDEO_INPUT_BYTES) {
            return reply(`❌ Ukuran video melebihi batas ${MAX_VIDEO_INPUT_BYTES / (1024 * 1024)} MB untuk Audio Sticker.`);
        }

        // Probe, konversi OGG Opus + WebP, dan kirim satu pesan Audio Sticker.
        const result = await sendSoundStickerFromVideo(sock, chatId, video, { quoted: message });
        const note = formatDurationNote(result.info);
        if (note) await reply(note);
    } catch (error) {
        console.error('[SA CMD] Error:', error?.code, error?.message);
        if (error?.code === 'INCOMPLETE_MEDIA') {
            await reply('❌ Metadata media tidak lengkap. Silakan kirim ulang video dan coba lagi.');
        } else {
            await reply(formatAudioStickerError(error));
        }
    } finally {
        busyChats.delete(chatId);
    }
}

module.exports = soundStickerCommand;
