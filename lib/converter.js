/**
 * BotGajeJir - A WhatsApp Bot
 * Copyright (c) 2024 Professor
 * 
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the MIT License.
 * 
 * Credits:
 * - Baileys Library by @adiwajshing
 * - Pair Code implementation inspired by TechGod143 & DGXEON
 */
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

const FFMPEG_DEFAULT_TIMEOUT_MS = 150000

function ffmpeg(buffer, args = [], ext = '', ext2 = '', timeoutMs = FFMPEG_DEFAULT_TIMEOUT_MS) {
  return new Promise(async (resolve, reject) => {
    let tmp = ''
    let out = ''
    const cleanup = async () => {
      if (tmp) await fs.promises.unlink(tmp).catch(() => {})
      if (out) await fs.promises.unlink(out).catch(() => {})
    }
    try {
      const tempDir = path.join(__dirname, '../temp')
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true })
      }
      tmp = path.join(tempDir, Date.now() + '.' + ext)
      out = tmp + '.' + ext2
      await fs.promises.writeFile(tmp, buffer)

      // stdout diabaikan, stderr dibaca. Jika stderr tidak dibaca, ffmpeg menunggu
      // buffer pipe penuh dan macet selamanya (penyebab bug .video tidak terkirim).
      const proc = spawn('ffmpeg', ['-y', '-i', tmp, ...args, out], {
        stdio: ['ignore', 'ignore', 'pipe']
      })
      let stderr = ''
      proc.stderr.on('data', (chunk) => {
        stderr = (stderr + chunk.toString()).slice(-2000)
      })

      let settled = false
      const timer = setTimeout(async () => {
        if (settled) return
        settled = true
        try { proc.kill('SIGKILL') } catch (_) {}
        await cleanup()
        reject(new Error(`ffmpeg timeout setelah ${Math.round(timeoutMs / 1000)} detik`))
      }, timeoutMs)

      proc.on('error', async (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        await cleanup()
        reject(err)
      })

      proc.on('close', async (code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          if (code !== 0) {
            await cleanup()
            return reject(new Error(`ffmpeg exit code ${code}: ${stderr.slice(-300).trim()}`))
          }
          const data = await fs.promises.readFile(out)
          await cleanup()
          resolve(data)
        } catch (e) {
          await cleanup()
          reject(e)
        }
      })
    } catch (e) {
      await cleanup()
      reject(e)
    }
  })
}

/**
 * Convert Audio to Playable WhatsApp Audio
 * @param {Buffer} buffer Audio Buffer
 * @param {String} ext File Extension 
 */
function toAudio(buffer, ext) {
  return ffmpeg(buffer, [
    '-vn',
    '-ac', '2',
    '-b:a', '128k',
    '-ar', '44100',
    '-f', 'mp3'
  ], ext, 'mp3')
}

/**
 * Convert Audio to Playable WhatsApp PTT
 * @param {Buffer} buffer Audio Buffer
 * @param {String} ext File Extension 
 */
function toPTT(buffer, ext) {
  return ffmpeg(buffer, [
    '-vn',
    '-c:a', 'libopus',
    '-b:a', '128k',
    '-vbr', 'on',
    '-compression_level', '10'
  ], ext, 'opus')
}

/**
 * Convert Audio to Playable WhatsApp Video
 * @param {Buffer} buffer Video Buffer
 * @param {String} ext File Extension 
 * @param {Number} timeoutMs Batas waktu konversi (default 150 detik)
 */
function toVideo(buffer, ext, timeoutMs = FFMPEG_DEFAULT_TIMEOUT_MS) {
  return ffmpeg(buffer, [
    '-c:v', 'libx264',
    '-c:a', 'aac',
    '-ab', '128k',
    '-ar', '44100',
    '-crf', '32',
    '-preset', 'ultrafast'
  ], ext, 'mp4', timeoutMs)
}

module.exports = {
  toAudio,
  toPTT,
  toVideo,
  ffmpeg,
}
