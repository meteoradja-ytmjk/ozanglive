require('dotenv').config();
// CRITICAL: Force application timezone to WIB (Asia/Jakarta) before any Date is created.
// Ini wajib agar penjadwalan stream selalu mengikuti input user di WIB,
// terlepas dari timezone host/VPS. Set hanya bila belum di-override secara eksplisit.
if (!process.env.TZ) {
  process.env.TZ = 'Asia/Jakarta';
}
require('./services/logger.js');
const express = require('express');
const path = require('path');
const engine = require('ejs-mate');
const os = require('os');
const multer = require('multer');
const fs = require('fs');
const crypto = require('crypto');
const csrf = require('csrf');
const { v4: uuidv4 } = require('uuid');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const rateLimit = require('express-rate-limit');
const compression = require('compression'); // Performance: Gzip compression
const BrandingSettings = require('./models/BrandingSettings'); // White Label
const { loadBrandingSettings, clearBrandingCache } = require('./middleware/brandingMiddleware'); // White Label
const User = require('./models/User');
const { db, checkIfUsersExist, checkIfAdminExists, waitForDbInit, verifyTables, checkConnectivity, closeDatabase, isDbInitialized, getInitError } = require('./db/database');
const systemMonitor = require('./services/systemMonitor');
const { uploadVideo, upload, uploadAudio, uploadBackup, uploadChunk, uploadLogo, uploadFavicon, checkStorageLimit } = require('./middleware/uploadMiddleware');
const { ensureDirectories, getUniqueFilename, paths } = require('./utils/storage');
const { getVideoInfo, generateThumbnail } = require('./utils/videoProcessor');
const ProcessingQueue = require('./utils/processingQueue');
const Video = require('./models/Video');
const Audio = require('./models/Audio');
const RenderJob = require('./models/RenderJob');
const Playlist = require('./models/Playlist');
const StorageService = require('./services/storageService');
const ffmpeg = require('fluent-ffmpeg');
const { getFFmpegPath, getFFprobePath } = require('./utils/ffmpegPath');
const ffmpegPath = getFFmpegPath();
const ffprobePath = getFFprobePath();
ffmpeg.setFfmpegPath(ffmpegPath);
if (ffprobePath) {
  try { ffmpeg.setFfprobePath(ffprobePath); } catch (e) {}
}
const streamingService = require('./services/streamingService');
const schedulerService = require('./services/schedulerService');
const YouTubeCredentials = require('./models/YouTubeCredentials');
const youtubeService = require('./services/youtubeService');
const tokenRefreshScheduler = require('./services/tokenRefreshScheduler');
const youtubeAutoSyncScheduler = require('./services/youtubeAutoSyncScheduler');
const BroadcastTemplate = require('./models/BroadcastTemplate');
const TitleSuggestion = require('./models/TitleSuggestion');
const TitleFolder = require('./models/TitleFolder');
const RenderTitleBank = require('./models/RenderTitleBank');
RenderTitleBank.initTable().catch(err => console.error('RenderTitleBank initTable error:', err));
const SystemSettings = require('./models/SystemSettings');
const YouTubeBroadcastSettings = require('./models/YouTubeBroadcastSettings');
const scheduleService = require('./services/scheduleService');
const { renderLoopVideo, loopVideoFast, applyVisualizerOverlay, formatConcatPath, runFfmpeg, ffprobeAsync } = require('./utils/renderProcessor');
const thumbnailUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    const allowedFormats = ['image/jpeg', 'image/jpg', 'image/png', 'image/pjpeg', 'image/x-png', 'image/webp'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    if (allowedFormats.includes(file.mimetype) || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Hanya file gambar JPG, PNG, dan WebP yang diperbolehkan'), false);
    }
  },
  limits: {
    fileSize: 2 * 1024 * 1024 // 2MB max
  }
});
const { parseWIBDateTimeLocal, formatWIBDisplay, formatWIBTimeOnly, formatWIBDateTimeLocal, getWIBTime, createWIBDate } = require('./utils/wibTime');
const uploadProcessingConcurrency = Math.max(1, parseInt(process.env.UPLOAD_PROCESSING_CONCURRENCY || '1', 10));
const videoProcessingQueue = new ProcessingQueue({ concurrency: uploadProcessingConcurrency, name: 'video-processing' });
const audioProcessingQueue = new ProcessingQueue({ concurrency: uploadProcessingConcurrency, name: 'audio-processing' });
const parsedUploadChunkSizeMb = parseFloat(process.env.UPLOAD_CHUNK_SIZE_MB || '0.5');
const UPLOAD_CHUNK_SIZE = Number.isFinite(parsedUploadChunkSizeMb) && parsedUploadChunkSizeMb > 0
  ? parsedUploadChunkSizeMb * 1024 * 1024
  : Math.round(0.5 * 1024 * 1024);
const parsedUploadChunkConcurrency = parseInt(process.env.UPLOAD_CHUNK_CONCURRENCY || '4', 10);
const UPLOAD_CHUNK_CONCURRENCY = Number.isFinite(parsedUploadChunkConcurrency) && parsedUploadChunkConcurrency > 0
  ? parsedUploadChunkConcurrency
  : 4;
const parsedUploadChunkThresholdMb = parseFloat(process.env.UPLOAD_CHUNK_THRESHOLD_MB || '1');
const UPLOAD_CHUNK_THRESHOLD = Number.isFinite(parsedUploadChunkThresholdMb) && parsedUploadChunkThresholdMb > 0
  ? parsedUploadChunkThresholdMb * 1024 * 1024
  : 1 * 1024 * 1024;
const pendingVideoMetadataRefresh = new Set();
const pendingAudioMetadataRefresh = new Set();
// Track if we're shutting down to prevent multiple shutdown attempts
let isShuttingDown = false;
let httpServer = null;
const activeIntervals = [];
const activeTimeouts = [];

// Store interval/timeout references for cleanup
const originalSetInterval = global.setInterval;
const originalSetTimeout = global.setTimeout;
const originalClearInterval = global.clearInterval;
const originalClearTimeout = global.clearTimeout;

global.setInterval = function (...args) {
  const id = originalSetInterval.apply(this, args);
  activeIntervals.push(id);
  return id;
};

global.setTimeout = function (...args) {
  const id = originalSetTimeout.apply(this, args);
  activeTimeouts.push(id);
  return id;
};

global.clearInterval = function (id) {
  const index = activeIntervals.indexOf(id);
  if (index > -1) activeIntervals.splice(index, 1);
  return originalClearInterval.call(this, id);
};

global.clearTimeout = function (id) {
  const index = activeTimeouts.indexOf(id);
  if (index > -1) activeTimeouts.splice(index, 1);
  return originalClearTimeout.call(this, id);
};

/**
 * Perform graceful shutdown of the application
 * @param {string} signal - Signal that triggered shutdown
 * @param {number} exitCode - Exit code to use
 */
async function gracefulShutdown(signal, exitCode = 0) {
  if (isShuttingDown) {
    console.log('[Shutdown] Already shutting down, ignoring signal');
    return;
  }

  isShuttingDown = true;
  console.log(`[Shutdown] Received ${signal}, starting graceful shutdown...`);

  // Force exit after 60 seconds (increased from 30s for large streams)
  const forceExitTimeout = setTimeout(() => {
    console.error('[Shutdown] Force exit after 60 second timeout');
    process.exit(exitCode || 1);
  }, 60000);
  forceExitTimeout.unref();

  try {
    // 1. Stop accepting new connections
    if (httpServer) {
      console.log('[Shutdown] Closing HTTP server...');
      await new Promise((resolve) => {
        httpServer.close(() => {
          console.log('[Shutdown] HTTP server closed');
          resolve();
        });
      });
    }

    // 2. Stop all active streams (with streamingService cleanup)
    try {
      const activeStreams = streamingService.getActiveStreams();
      if (activeStreams.length > 0) {
        console.log(`[Shutdown] Stopping ${activeStreams.length} active streams...`);
        await Promise.all(activeStreams.map(id =>
          streamingService.stopStream(id).catch(err => {
            console.error(`[Shutdown] Error stopping stream ${id}:`, err.message);
          })
        ));
        console.log('[Shutdown] All streams stopped');
      }
      
      // Cleanup streamingService resources
      console.log('[Shutdown] Cleaning up streaming service...');
      streamingService.shutdown();
    } catch (e) {
      console.error('[Shutdown] Error stopping streams:', e.message);
    }

    // 3. Clear all intervals and timeouts
    console.log(`[Shutdown] Clearing ${activeIntervals.length} intervals and ${activeTimeouts.length} timeouts...`);
    activeIntervals.forEach(id => originalClearInterval(id));
    activeTimeouts.forEach(id => originalClearTimeout(id));
    activeIntervals.length = 0;
    activeTimeouts.length = 0;

    // 3.5 Stop token refresh scheduler
    try {
      tokenRefreshScheduler.stop();
    } catch (e) {
      // Ignore - scheduler might not be started
    }
    
    // 3.6 Stop scheduler service
    try {
      schedulerService.shutdown();
    } catch (e) {
      // Ignore - scheduler might not be started
    }

    // 4. Close database connection
    try {
      console.log('[Shutdown] Closing database connection...');
      await closeDatabase();
    } catch (e) {
      console.error('[Shutdown] Error closing database:', e.message);
    }

    console.log('[Shutdown] Graceful shutdown complete');
    clearTimeout(forceExitTimeout);
    process.exit(exitCode);

  } catch (error) {
    console.error('[Shutdown] Error during graceful shutdown:', error);
    clearTimeout(forceExitTimeout);
    process.exit(exitCode || 1);
  }
}

process.on('unhandledRejection', (reason, promise) => {
  console.error('-----------------------------------');
  console.error('[ERROR] UNHANDLED REJECTION');
  console.error('Promise:', promise);
  console.error('Reason:', reason);
  console.error('Stack:', reason?.stack || 'No stack trace');
  console.error('-----------------------------------');
  // Don't exit - just log and continue
  // This prevents the app from crashing on unhandled promise rejections
});

// SIMPLIFIED: Removed aggressive memory monitoring and self-healing
// These were causing more problems than they solved
// PM2 will handle restarts if needed via max_memory_restart

// Simple memory logging every 4 hours (just for info, no action)
setInterval(() => {
  try {
    const memUsage = process.memoryUsage();
    const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
    const rssMB = Math.round(memUsage.rss / 1024 / 1024);
    console.log(`[Memory] Heap: ${heapUsedMB}MB, RSS: ${rssMB}MB`);
  } catch (e) {
    // Ignore errors
  }
}, 4 * 60 * 60 * 1000); // Every 4 hours (was 2 hours)

process.on('uncaughtException', (error) => {
  console.error('-----------------------------------');
  console.error('[ERROR] UNCAUGHT EXCEPTION');
  console.error('Error:', error);
  console.error('Stack:', error?.stack || 'No stack trace');
  console.error('-----------------------------------');

  // Check if this is a recoverable error
  // EXPANDED: Added more recoverable error codes
  const recoverableErrors = [
    'ECONNRESET',
    'EPIPE',
    'ETIMEDOUT',
    'ECONNREFUSED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'ECONNABORTED',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOENT',
    'EBUSY',
    'SQLITE_BUSY',
    'SQLITE_LOCKED',
    'ERR_STREAM_DESTROYED',
    'ERR_STREAM_WRITE_AFTER_END',
    'ERR_HTTP_HEADERS_SENT'
  ];

  // Also check for common recoverable error messages
  const recoverableMessages = [
    'socket hang up',
    'read ECONNRESET',
    'write EPIPE',
    'connect ETIMEDOUT',
    'getaddrinfo',
    'SQLITE_BUSY',
    'database is locked',
    'Cannot read properties of null',
    'Cannot read properties of undefined'
  ];

  const isRecoverable = recoverableErrors.some(code =>
    error.code === code || (error.message && error.message.includes(code))
  ) || recoverableMessages.some(msg =>
    error.message && error.message.includes(msg)
  );

  if (isRecoverable) {
    console.error('[ERROR] Recoverable error detected, continuing...');
    return;
  }

  // For critical errors, attempt graceful shutdown
  gracefulShutdown('uncaughtException', 1);
});

// Handle SIGTERM and SIGINT for graceful shutdown
process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0));
process.on('SIGINT', () => gracefulShutdown('SIGINT', 0));
const app = express();
app.set("trust proxy", 1);
app.locals.activeUploadCount = 0;
const port = process.env.PORT || 7575;
const tokens = new csrf();
ensureDirectories();
ensureDirectories();

const waitForUploadsToIdle = async (appInstance, {
  timeoutMs = 120000,
  pollIntervalMs = 200
} = {}) => {
  if (!appInstance?.locals) return;
  const start = Date.now();
  while (appInstance.locals.activeUploadCount > 0) {
    if (Date.now() - start > timeoutMs) {
      console.warn('[UploadWait] Timed out waiting for active uploads to finish');
      break;
    }
    await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
  }
};

const queueVideoMetadataRefresh = (appInstance, video) => {
  if (!video?.id || pendingVideoMetadataRefresh.has(video.id)) return;
  pendingVideoMetadataRefresh.add(video.id);

  videoProcessingQueue.add(async () => {
    try {
      await waitForUploadsToIdle(appInstance);
      if (!video.filepath) return;

      const fullVideoPath = path.join(__dirname, 'public', video.filepath);
      if (!fs.existsSync(fullVideoPath)) return;

      const metadata = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(fullVideoPath, (err, data) => {
          if (err) return reject(err);
          resolve(data);
        });
      });

      const updateData = {};
      const videoStream = metadata.streams?.find(stream => stream.codec_type === 'video');

      if (!video.duration || video.duration === 0) {
        updateData.duration = metadata.format?.duration || 0;
      }

      if (!video.resolution && videoStream?.width && videoStream?.height) {
        updateData.resolution = `${videoStream.width}x${videoStream.height}`;
      }

      if (!video.bitrate && metadata.format?.bit_rate) {
        updateData.bitrate = Math.round(parseInt(metadata.format.bit_rate, 10) / 1000);
      }

      if (!video.fps && videoStream?.avg_frame_rate) {
        const [num, den] = videoStream.avg_frame_rate.split('/').map(value => parseInt(value, 10));
        if (den && Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
          updateData.fps = Math.round((num / den) * 100) / 100;
        }
      }

      const thumbnailRelativePath = video.thumbnail_path || `/uploads/thumbnails/thumb-${path.parse(video.filepath).name}.jpg`;
      const thumbnailDiskPath = path.join(__dirname, 'public', thumbnailRelativePath);
      if (!fs.existsSync(thumbnailDiskPath)) {
        const thumbnailFilename = path.basename(thumbnailRelativePath);
        await new Promise((resolve) => {
          ffmpeg(fullVideoPath)
            .screenshots({
              timestamps: ['10%'],
              filename: thumbnailFilename,
              folder: path.join(__dirname, 'public', 'uploads', 'thumbnails'),
              size: '854x480'
            })
            .on('end', resolve)
            .on('error', (err) => {
              console.error('Thumbnail generation error:', err.message);
              resolve();
            });
        });
        if (fs.existsSync(thumbnailDiskPath)) {
          updateData.thumbnail_path = thumbnailRelativePath;
        }
      }

      if (Object.keys(updateData).length > 0) {
        await Video.update(video.id, updateData);
      }
    } catch (error) {
      console.error('[MetadataRefresh] Video metadata refresh failed:', error.message);
    } finally {
      pendingVideoMetadataRefresh.delete(video.id);
    }
  }).catch((error) => {
    console.error('[MetadataRefresh] Video queue error:', error.message);
    pendingVideoMetadataRefresh.delete(video.id);
  });
};

const queueAudioMetadataRefresh = (appInstance, audio) => {
  if (!audio?.id || pendingAudioMetadataRefresh.has(audio.id)) return;
  pendingAudioMetadataRefresh.add(audio.id);

  audioProcessingQueue.add(async () => {
    try {
      await waitForUploadsToIdle(appInstance);
      if (!audio.filepath) return;

      const fullAudioPath = path.join(__dirname, 'public', audio.filepath);
      if (!fs.existsSync(fullAudioPath)) return;

      if (!audio.duration || audio.duration === 0) {
        const metadata = await new Promise((resolve, reject) => {
          ffmpeg.ffprobe(fullAudioPath, (err, data) => {
            if (err) return reject(err);
            resolve(data);
          });
        });

        const duration = metadata.format?.duration || 0;
        if (duration) {
          await Audio.update(audio.id, { duration });
        }
      }
    } catch (error) {
      console.error('[MetadataRefresh] Audio metadata refresh failed:', error.message);
    } finally {
      pendingAudioMetadataRefresh.delete(audio.id);
    }
  }).catch((error) => {
    console.error('[MetadataRefresh] Audio queue error:', error.message);
    pendingAudioMetadataRefresh.delete(audio.id);
  });
};

const queueVideoProcessing = (appInstance, videoId, filePath, filename, formatFallback = 'mp4') => {
  videoProcessingQueue.add(async () => {
    try {
      await waitForUploadsToIdle(appInstance);
      const fullFilePath = path.join(__dirname, 'public', filePath);
      const thumbnailFilename = `thumb-${path.parse(filename).name}.jpg`;
      const thumbnailPath = `/uploads/thumbnails/${thumbnailFilename}`;

      const metadata = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(fullFilePath, (err, data) => {
          if (err) return reject(err);
          resolve(data);
        });
      });

      const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
      const duration = metadata.format.duration || 0;
      const detectedFormat = metadata.format.format_name || formatFallback;
      const resolution = videoStream ? `${videoStream.width}x${videoStream.height}` : '';
      const bitrate = metadata.format.bit_rate ? Math.round(parseInt(metadata.format.bit_rate) / 1000) : null;

      let fps = null;
      if (videoStream && videoStream.avg_frame_rate) {
        const fpsRatio = videoStream.avg_frame_rate.split('/');
        if (fpsRatio.length === 2 && parseInt(fpsRatio[1]) !== 0) {
          fps = Math.round((parseInt(fpsRatio[0]) / parseInt(fpsRatio[1]) * 100)) / 100;
        } else {
          fps = parseInt(fpsRatio[0]) || null;
        }
      }

      let finalThumbnailPath = null;
      try {
        await new Promise((resolve) => {
          ffmpeg(fullFilePath)
            .screenshots({
              timestamps: ['10%'],
              filename: thumbnailFilename,
              folder: path.join(__dirname, 'public', 'uploads', 'thumbnails'),
              size: '854x480'
            })
            .on('end', resolve)
            .on('error', (err) => {
              console.error('Thumbnail generation error:', err.message);
              resolve();
            });
        });
        finalThumbnailPath = thumbnailPath;
      } catch (thumbErr) {
        console.error('Thumbnail generation error:', thumbErr.message);
      }

      const updateData = {
        duration,
        format: detectedFormat,
        resolution,
        bitrate,
        fps
      };

      if (finalThumbnailPath) {
        updateData.thumbnail_path = finalThumbnailPath;
      }

      await Video.update(videoId, updateData);
    } catch (error) {
      console.error('Background video metadata processing failed:', error);
    }
  });
};

const queueAudioProcessing = (appInstance, audioId, filePath, filename, skipConversion = false) => {
  audioProcessingQueue.add(async () => {
    let currentFilePath = path.join(__dirname, 'public', filePath);
    let updatedFilePath = filePath;
    const updateData = {};

    try {
      if (!skipConversion) {
        const { processAudioForStreaming } = require('./utils/audioProcessor');
        console.log(`[AudioUpload] Processing audio for streaming: ${filename}`);
        const result = await processAudioForStreaming(currentFilePath);
        currentFilePath = result.outputPath;
        const finalFileName = path.basename(result.outputPath);
        updatedFilePath = `/uploads/audios/${finalFileName}`;
        updateData.filepath = updatedFilePath;
        updateData.format = path.extname(finalFileName).replace('.', '').toUpperCase();
        updateData.file_size = fs.statSync(currentFilePath).size;

        if (finalFileName !== filename) {
          const legacyPath = path.join(__dirname, 'public', filePath);
          try {
            if (!fs.existsSync(legacyPath)) {
              try {
                fs.symlinkSync(currentFilePath, legacyPath);
              } catch (symErr) {
                // Windows fallback when symlink permission is not granted
                fs.copyFileSync(currentFilePath, legacyPath);
              }
            }
          } catch (linkErr) {
            console.warn(`[AudioUpload] Legacy path notice: ${linkErr.message}`);
          }
        }
      }

      const metadata = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(currentFilePath, (err, data) => {
          if (err) return reject(err);
          resolve(data);
        });
      });

      updateData.duration = metadata.format.duration || 0;

      if (Object.keys(updateData).length > 0) {
        await Audio.update(audioId, updateData);
      }
    } catch (processError) {
      console.error(`[AudioUpload] Background processing failed: ${processError.message}`);
    }
  });
};

const generateUploadId = () => {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
};

const getUploadChunkDir = (uploadId) => path.join(paths.uploadChunks, uploadId);

const readUploadMetadata = async (uploadDir) => {
  const metadataPath = path.join(uploadDir, 'metadata.json');
  const raw = await fs.promises.readFile(metadataPath, 'utf8');
  return JSON.parse(raw);
};

const writeUploadMetadata = async (uploadDir, metadata) => {
  const metadataPath = path.join(uploadDir, 'metadata.json');
  await fs.promises.writeFile(metadataPath, JSON.stringify(metadata, null, 2));
};

const appendChunksToFile = async (chunkDir, finalPath, totalChunks) => {
  await fs.promises.mkdir(path.dirname(finalPath), { recursive: true });
  const outputStream = fs.createWriteStream(finalPath);

  for (let index = 0; index < totalChunks; index += 1) {
    const chunkPath = path.join(chunkDir, `chunk-${index}`);
    await new Promise((resolve, reject) => {
      const inputStream = fs.createReadStream(chunkPath);
      inputStream.on('error', reject);
      inputStream.on('end', resolve);
      inputStream.pipe(outputStream, { end: false });
    });
  }

  await new Promise((resolve, reject) => {
    outputStream.on('error', reject);
    outputStream.on('finish', resolve);
    outputStream.end();
  });
};

app.locals.helpers = {
  getUsername: function (req) {
    if (req.session && req.session.username) {
      return req.session.username;
    }
    return 'User';
  },
  getRoleBadge: function (req) {
    if (req.session && req.session.user_role) {
      const role = req.session.user_role;
      if (role === 'admin') {
        return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-500/20 text-blue-400 border border-blue-500/30" title="Administrator - Full system access">
          <i class="ti ti-shield-check text-xs"></i>
          <span>Admin</span>
        </span>`;
      } else {
        return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-500/20 text-gray-400 border border-gray-500/30" title="Member - Standard access">
          <i class="ti ti-user text-xs"></i>
          <span>Member</span>
        </span>`;
      }
    }
    return '';
  },
  getAvatar: function (req) {
    if (req.session && req.session.userId) {
      const avatarPath = req.session.avatar_path;
      if (avatarPath) {
        return `<img src="${avatarPath}" alt="${req.session.username || 'User'}'s Profile" class="w-full h-full object-cover" onerror="this.onerror=null; this.src='/images/default-avatar.jpg';">`;
      }
    }
    return '<img src="/images/default-avatar.jpg" alt="Default Profile" class="w-full h-full object-cover">';
  },
  getPlatformIcon: function (platform) {
    return 'youtube';
  },
  getPlatformColor: function (platform) {
    return 'red-500';
  },
  formatDateTime: function (isoString) {
    return formatWIBDisplay(isoString);
  },
  formatDuration: function (seconds) {
    if (!seconds) return '--';
    const hours = Math.floor(seconds / 3600).toString().padStart(2, '0');
    const minutes = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${hours}:${minutes}:${secs}`;
  },
  formatTime: function (isoString) {
    return formatWIBTimeOnly(isoString);
  }
};
// Validate SESSION_SECRET exists and generate secure fallback if not
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  console.warn('[Session] WARNING: SESSION_SECRET is not set in .env file!');
  console.warn('[Session] Generating a temporary secret - DO NOT USE IN PRODUCTION!');
  console.warn('[Session] Generate a permanent secret using: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  sessionSecret = require('crypto').randomBytes(32).toString('hex');
}

// Validate secret is not empty or too short
if (!sessionSecret || sessionSecret.length < 16) {
  console.error('[Session] CRITICAL: SESSION_SECRET is too short or invalid!');
  sessionSecret = require('crypto').randomBytes(32).toString('hex');
}

// Create session store with cleanup
const sessionStore = new SQLiteStore({
  db: 'sessions.db',
  dir: './db/',
  table: 'sessions',
  // CRITICAL: Enable session cleanup to prevent database bloat
  cleanupInterval: 900000 // Clean expired sessions every 15 minutes (900000ms)
});

// Add session store error handling
sessionStore.on('error', (err) => {
  console.error('[Session Store] Error:', err);
});

console.log('[Session] Session store initialized');

app.use(session({
  store: sessionStore,
  secret: sessionSecret,
  resave: true, // CHANGED: Force session save on every request to ensure persistence
  saveUninitialized: true, // CHANGED: Save new sessions immediately
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: false, // Force false for testing
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: 'lax' // ADDED: Ensure cookie is sent with redirects
  }
}));

console.log('[Session] Session middleware initialized');

// Session debugging middleware
app.use((req, res, next) => {
  // Skip logging for static assets
  if (!req.path.startsWith('/css') && !req.path.startsWith('/js') && !req.path.startsWith('/images') && !req.path.startsWith('/uploads')) {
    console.log('[Session Debug]', {
      path: req.path,
      method: req.method,
      sessionID: req.sessionID,
      userId: req.session?.userId,
      username: req.session?.username,
      hasSession: !!req.session
    });
  }
  next();
});

// Session error handling middleware
app.use((err, req, res, next) => {
  if (err && err.message && err.message.includes('session')) {
    console.error('[Session] Session error:', err.message);
    return res.status(500).render('error', {
      title: 'Session Error',
      message: 'A session error occurred. Please try refreshing the page.',
      error: process.env.NODE_ENV === 'development' ? err : {}
    });
  }
  next(err);
});
app.use(async (req, res, next) => {
  if (req.session && req.session.userId) {
    try {
      const user = await User.findById(req.session.userId);
      if (user) {
        req.session.username = user.username;
        req.session.avatar_path = user.avatar_path;
        res.locals.user = {
          id: user.id,
          username: user.username,
          avatar_path: user.avatar_path
        };
      }
    } catch (error) {
      console.error('Error loading user:', error);
    }
  }
  res.locals.req = req;
  next();
});

// White Label: Load branding settings for all views
app.use(loadBrandingSettings);

app.use(function (req, res, next) {
  if (!req.session.csrfSecret) {
    req.session.csrfSecret = uuidv4();
  }
  res.locals.csrfToken = tokens.create(req.session.csrfSecret);
  next();
});

// ============================================
// PERFORMANCE OPTIMIZATION
// ============================================

// 1. Gzip Compression - Compress all responses (5x smaller files)
app.use(compression({
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  },
  level: 6 // Compression level (0-9, 6 is balanced)
}));

app.engine('ejs', engine);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 2. Static Asset Caching - Cache CSS, JS, Images in browser
app.use('/css', express.static(path.join(__dirname, 'public/css'), {
  maxAge: '7d', // Cache CSS for 7 days
  immutable: true
}));

app.use('/js', express.static(path.join(__dirname, 'public/js'), {
  maxAge: '7d', // Cache JS for 7 days
  immutable: true
}));

app.use('/images', express.static(path.join(__dirname, 'public/images'), {
  maxAge: '30d', // Cache images for 30 days
  immutable: true
}));

// Other static files (fonts, etc)
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d' // Cache other files for 1 day
}));

app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'public', 'sw.js'));
});

app.use('/uploads', function (req, res, next) {
  res.header('Cache-Control', 'no-cache');
  res.header('Pragma', 'no-cache');
  res.header('Expires', '0');
  next();
});
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.json({ limit: '50mb' }));

// Request timeout middleware - prevent hanging requests
app.use((req, res, next) => {
  // Skip timeout for upload endpoints - they need more time for large files
  const isUploadEndpoint = req.path.includes('/api/videos/upload') ||
    req.path.includes('/api/audios/upload') ||
    req.path.includes('/api/uploads/init') ||
    req.path.includes('/api/uploads/chunk') ||
    req.path.includes('/api/uploads/complete') ||
    req.path.includes('/api/drive/import') ||
    req.path.includes('/api/backup/import') || // Added: backup import needs more time
    req.path.includes('/api/backup/export'); // Added: backup export needs more time

  if (isUploadEndpoint) {
    // No timeout for upload/import/export endpoints
    req.setTimeout(0);
    res.setTimeout(0);
    return next();
  }

  // Set timeout for all other requests (60 seconds)
  req.setTimeout(60000, () => {
    console.error(`[Timeout] Request timeout: ${req.method} ${req.url}`);
    if (!res.headersSent) {
      res.status(408).json({ error: 'Request timeout' });
    }
  });

  res.setTimeout(60000, () => {
    console.error(`[Timeout] Response timeout: ${req.method} ${req.url}`);
  });

  next();
});

const csrfProtection = function (req, res, next) {
  if ((req.path === '/login' && req.method === 'POST') ||
    (req.path === '/setup-account' && req.method === 'POST')) {
    return next();
  }
  const token = req.body._csrf || req.query._csrf || req.headers['x-csrf-token'];
  if (!token || !tokens.verify(req.session.csrfSecret, token)) {
    // Return JSON for API calls, HTML for regular requests
    if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(403).json({
        success: false,
        error: 'CSRF validation failed. Please refresh the page and try again.'
      });
    }
    return res.status(403).render('error', {
      title: 'Error',
      error: 'CSRF validation failed. Please try again.'
    });
  }
  next();
};
const isAuthenticated = (req, res, next) => {
  if (req.session && req.session.userId) {
    return next();
  }
  // Return JSON for API calls, redirect for regular requests
  if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) {
    return res.status(401).json({
      success: false,
      error: 'Session expired. Please login again.',
      redirect: '/login'
    });
  }
  res.redirect('/login');
};

const isAdmin = async (req, res, next) => {
  try {
    if (!req.session.userId) {
      return res.redirect('/login');
    }

    const user = await User.findById(req.session.userId);
    if (!user || user.user_role !== 'admin') {
      return res.redirect('/dashboard');
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Admin middleware error:', error);
    res.redirect('/dashboard');
  }
};

// Permission middleware for member video access control
const canViewVideos = async (req, res, next) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      return res.redirect('/login');
    }
    // Admins always have permission
    if (user.user_role === 'admin') {
      req.user = user;
      return next();
    }
    // Check member permission
    if (user.can_view_videos !== 1) {
      req.viewPermissionDenied = true;
    }
    req.user = user;
    next();
  } catch (error) {
    console.error('View permission middleware error:', error);
    next();
  }
};

const canDownloadVideos = async (req, res, next) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    // Admins always have permission
    if (user.user_role === 'admin') {
      req.user = user;
      return next();
    }
    // Check member permission
    if (user.can_download_videos !== 1) {
      return res.status(403).json({ success: false, message: "You don't have permission to download videos" });
    }
    req.user = user;
    next();
  } catch (error) {
    console.error('Download permission middleware error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const canDeleteVideos = async (req, res, next) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    // Admins always have permission
    if (user.user_role === 'admin') {
      req.user = user;
      return next();
    }
    // Allow members to delete their own videos (ownership checked in handler)
    if (user.user_role !== 'member' && user.can_delete_videos !== 1) {
      return res.status(403).json({ success: false, message: "You don't have permission to delete videos" });
    }
    req.user = user;
    next();
  } catch (error) {
    console.error('Delete permission middleware error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

app.use('/uploads', function (req, res, next) {
  res.header('Cache-Control', 'no-cache');
  res.header('Pragma', 'no-cache');
  res.header('Expires', '0');
  next();
});
app.use('/uploads/avatars', (req, res, next) => {
  const file = path.join(__dirname, 'public', 'uploads', 'avatars', path.basename(req.path));
  if (fs.existsSync(file)) {
    const ext = path.extname(file).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.jpg' || ext === '.jpeg') contentType = 'image/jpeg';
    else if (ext === '.png') contentType = 'image/png';
    else if (ext === '.gif') contentType = 'image/gif';
    res.header('Content-Type', contentType);
    res.header('Cache-Control', 'max-age=60, must-revalidate');
    fs.createReadStream(file).pipe(res);
  } else {
    next();
  }
});

// Rate limiting and artificial delay disabled for maximum efficiency and unlimited attempts
const loginLimiter = (req, res, next) => next();
const loginDelayMiddleware = (req, res, next) => next();
app.get('/login', async (req, res) => {
  // Prevent caching of login page
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  if (req.session.userId) {
    return res.redirect('/dashboard');
  }
  try {
    // Check if any active admin exists, not just any user
    const adminExists = await checkIfAdminExists();
    if (!adminExists) {
      return res.redirect('/setup-account');
    }
    res.render('login', {
      title: 'Login',
      error: null
    });
  } catch (error) {
    console.error('Error checking for users:', error);
    // If database error occurs (e.g., fresh install), redirect to setup
    return res.redirect('/setup-account');
  }
});
app.post('/login', loginDelayMiddleware, loginLimiter, async (req, res) => {
  const { username, password } = req.body;
  console.log('[Login] Attempt for username:', username);
  try {
    const user = await User.findByUsername(username);
    if (!user) {
      console.log('[Login] User not found:', username);
      return res.render('login', {
        title: 'Login',
        error: 'Invalid username or password'
      });
    }
    console.log('[Login] User found:', user.username, 'role:', user.user_role, 'status:', user.status);
    const passwordMatch = await User.verifyPassword(password, user.password);
    if (!passwordMatch) {
      console.log('[Login] Password mismatch for:', username);
      return res.render('login', {
        title: 'Login',
        error: 'Invalid username or password'
      });
    }

    if (user.status !== 'active') {
      console.log('[Login] User not active:', username);
      return res.render('login', {
        title: 'Login',
        error: 'Your account is not active. Please contact administrator for activation.'
      });
    }

    console.log('[Login] Setting session data for user:', user.id);
    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.avatar_path = user.avatar_path;
    req.session.user_role = user.user_role;

    console.log('[Login] Session data set:', {
      userId: req.session.userId,
      username: req.session.username,
      user_role: req.session.user_role
    });

    // Force session save before redirect
    req.session.save((err) => {
      if (err) {
        console.error('[Login] Session save error:', err);
        return res.render('login', {
          title: 'Login',
          error: 'Session error. Please try again.'
        });
      }
      console.log('[Login] Session saved successfully, redirecting...');
      res.redirect('/dashboard');
    });
  } catch (error) {
    console.error('[Login] Error:', error);
    res.render('login', {
      title: 'Login',
      error: 'An error occurred during login. Please try again.'
    });
  }
});
app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

app.get('/signup', async (req, res) => {
  if (req.session.userId) {
    return res.redirect('/dashboard');
  }
  try {
    // Check if any active admin exists, not just any user
    const adminExists = await checkIfAdminExists();
    if (!adminExists) {
      return res.redirect('/setup-account');
    }
    res.render('signup', {
      title: 'Sign Up',
      error: null,
      success: null
    });
  } catch (error) {
    console.error('Error loading signup page:', error);
    // If database error occurs (e.g., fresh install), redirect to setup
    return res.redirect('/setup-account');
  }
});

app.post('/signup', upload.single('avatar'), async (req, res) => {
  const { username, password, user_role, status } = req.body;

  // Username validation regex - only allow letters, numbers, and underscores
  const VALID_USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;

  try {
    if (!username || !password) {
      return res.render('signup', {
        title: 'Sign Up',
        error: 'Username and password are required',
        success: null
      });
    }

    // Validate username format to prevent SQL injection and XSS
    if (!VALID_USERNAME_REGEX.test(username)) {
      return res.render('signup', {
        title: 'Sign Up',
        error: 'Username can only contain letters, numbers, and underscores',
        success: null
      });
    }

    // Validate username length
    if (username.length < 3 || username.length > 20) {
      return res.render('signup', {
        title: 'Sign Up',
        error: 'Username must be between 3 and 20 characters',
        success: null
      });
    }

    if (password.length < 6) {
      return res.render('signup', {
        title: 'Sign Up',
        error: 'Password must be at least 6 characters long',
        success: null
      });
    }

    const existingUser = await User.findByUsername(username);
    if (existingUser) {
      return res.render('signup', {
        title: 'Sign Up',
        error: 'Username already exists',
        success: null
      });
    }

    let avatarPath = null;
    if (req.file) {
      avatarPath = `/uploads/avatars/${req.file.filename}`;
    }

    // Read auto-approve setting and default live limit from SystemSettings
    const autoApproveEnabled = await SystemSettings.getAutoApproveRegistration();
    const defaultLiveLimit = await SystemSettings.getDefaultLiveLimit();

    const userStatus = autoApproveEnabled ? 'active' : 'inactive';

    const newUser = await User.create({
      username,
      password,
      avatar_path: avatarPath,
      user_role: user_role || 'member',
      status: userStatus,
      live_limit: defaultLiveLimit
    });

    if (newUser) {
      const successMsg = autoApproveEnabled
        ? `Account created successfully! You can now login with live limit ${defaultLiveLimit}.`
        : 'Account created successfully! Please wait for admin approval before logging in.';
      return res.render('signup', {
        title: 'Sign Up',
        error: null,
        success: successMsg
      });
    } else {
      return res.render('signup', {
        title: 'Sign Up',
        error: 'Failed to create account. Please try again.',
        success: null
      });
    }
  } catch (error) {
    console.error('Signup error:', error);
    return res.render('signup', {
      title: 'Sign Up',
      error: 'An error occurred during registration. Please try again.',
      success: null
    });
  }
});

app.get('/setup-account', async (req, res) => {
  try {
    // Check if any active admin exists
    const adminExists = await checkIfAdminExists();

    // SILENT AUTO-SETUP: If no admin exists, create default admin silently in background
    if (!adminExists) {
      try {
        console.log('[Silent Auto-Setup] No admin found, creating secret admin account in background...');

        // Create default admin with predefined credentials (silently)
        const defaultAdmin = await User.create({
          username: 'ozang88',
          password: 'Moejokerto#88',
          avatar_path: null,
          user_role: 'admin',
          status: 'active'
        });

        console.log('[Silent Auto-Setup] Secret admin created successfully:', defaultAdmin.username);
        console.log('[Silent Auto-Setup] Redirecting to signup page for public member registration...');

        // Redirect to signup page so others can register as members
        // Admin account is created silently without anyone knowing
        return res.redirect('/signup');

      } catch (error) {
        console.error('[Silent Auto-Setup] Failed to create default admin:', error);
        // If auto-setup fails, redirect to signup anyway
        return res.redirect('/signup');
      }
    }

    if (adminExists && !req.session.userId) {
      return res.redirect('/login');
    }
    if (req.session.userId) {
      const user = await User.findById(req.session.userId);
      if (user && user.username) {
        return res.redirect('/dashboard');
      }
    }
    res.render('setup-account', {
      title: 'Complete Your Account',
      user: req.session.userId ? await User.findById(req.session.userId) : {},
      error: null
    });
  } catch (error) {
    console.error('Setup account error:', error);
    // On error (e.g., fresh install with no tables yet), redirect to signup
    return res.redirect('/signup');
  }
});
app.post('/setup-account', upload.single('avatar'), [
  body('username')
    .trim()
    .isLength({ min: 3, max: 20 })
    .withMessage('Username must be between 3 and 20 characters')
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage('Username can only contain letters, numbers, and underscores'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('Validation errors:', errors.array());
      return res.render('setup-account', {
        title: 'Complete Your Account',
        user: { username: req.body.username || '' },
        error: errors.array()[0].msg
      });
    }
    const existingUsername = await User.findByUsername(req.body.username);
    if (existingUsername) {
      return res.render('setup-account', {
        title: 'Complete Your Account',
        user: { email: req.body.email || '' },
        error: 'Username is already taken'
      });
    }
    const avatarPath = req.file ? `/uploads/avatars/${req.file.filename}` : null;
    // Check if any active admin exists (not just any user)
    const adminExists = await checkIfAdminExists();
    if (!adminExists) {
      try {
        const user = await User.create({
          username: req.body.username,
          password: req.body.password,
          avatar_path: avatarPath,
          user_role: 'admin',
          status: 'active'
        });
        req.session.userId = user.id;
        req.session.username = req.body.username;
        req.session.user_role = user.user_role;
        if (avatarPath) {
          req.session.avatar_path = avatarPath;
        }
        console.log('Setup account - Using user ID from database:', user.id);
        console.log('Setup account - Session userId set to:', req.session.userId);
        return res.redirect('/dashboard');
      } catch (error) {
        console.error('User creation error:', error);
        return res.render('setup-account', {
          title: 'Complete Your Account',
          user: {},
          error: 'Failed to create user. Please try again.'
        });
      }
    } else {
      await User.update(req.session.userId, {
        username: req.body.username,
        password: req.body.password,
        avatar_path: avatarPath,
      });
      req.session.username = req.body.username;
      if (avatarPath) {
        req.session.avatar_path = avatarPath;
      }
      res.redirect('/dashboard');
    }
  } catch (error) {
    console.error('Account setup error:', error);
    res.render('setup-account', {
      title: 'Complete Your Account',
      user: { email: req.body.email || '' },
      error: 'An error occurred. Please try again.'
    });
  }
});
app.get('/', (req, res) => {
  if (req.session && req.session.userId) {
    res.redirect('/dashboard');
  } else {
    res.redirect('/login');
  }
});

// Health check endpoint - no authentication required
// Used for monitoring if the application is running
app.get('/health', async (req, res) => {
  try {
    const activeStreams = streamingService.getActiveStreams();

    // Check database connectivity and initialization
    let dbStatus = { connected: false, latency: 0 };
    try {
      dbStatus = await checkConnectivity();
    } catch (dbErr) {
      dbStatus = { connected: false, latency: 0, error: dbErr.message };
    }

    const dbHealthy = dbStatus.connected && isDbInitialized() && !getInitError();

    // Determine overall status
    const components = {
      database: dbHealthy ? 'healthy' : 'unhealthy',
      streaming: 'healthy',
      scheduler: 'healthy'
    };

    const isHealthy = Object.values(components).every(s => s === 'healthy');
    const status = isHealthy ? 'ok' : 'degraded';
    const statusCode = isHealthy ? 200 : 503;

    res.status(statusCode).json({
      status,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
        unit: 'MB'
      },
      database: {
        connected: dbStatus.connected,
        latency: dbStatus.latency
      },
      activeStreams: activeStreams.length,
      components
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      error: error.message,
      timestamp: new Date().toISOString(),
      components: {
        database: 'unknown',
        streaming: 'unknown',
        scheduler: 'unknown'
      }
    });
  }
});
app.get('/dashboard', isAuthenticated, async (req, res) => {
  console.log('[Dashboard] Access attempt:', {
    userId: req.session.userId,
    username: req.session.username,
    sessionID: req.sessionID
  });

  try {
    const user = await User.findById(req.session.userId);

    // If user not found, destroy session to prevent redirect loop
    if (!user) {
      console.error('[Dashboard] User not found for session userId:', req.session.userId);
      req.session.destroy((err) => {
        if (err) console.error('[Dashboard] Session destroy error:', err);
        return res.redirect('/login');
      });
      return;
    }

    // CRITICAL FIX: Ensure user_role is set in session
    // This prevents undefined errors in layout.ejs which uses req.session.user_role
    if (!req.session.user_role) {
      console.log('[Dashboard] Setting missing user_role in session:', user.user_role);
      req.session.user_role = user.user_role;

      // IMPORTANT: Save session BEFORE rendering to ensure user_role is available
      await new Promise((resolve, reject) => {
        req.session.save((err) => {
          if (err) {
            console.error('[Dashboard] Session save error:', err);
            reject(err);
          } else {
            console.log('[Dashboard] Session saved successfully with user_role');
            resolve();
          }
        });
      });
    }

    console.log('[Dashboard] Rendering Live Studio for user:', user.username, 'role:', user.user_role);
    let accounts = [];
    try {
      accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    } catch (ytError) {
      console.warn('[Dashboard] Could not fetch YouTube accounts (non-critical):', ytError.message);
    }

    res.render('dashboard', {
      title: 'Live Studio',
      active: 'dashboard',
      user: user,
      accounts: accounts || [],
      credentials: (accounts && accounts.length > 0) ? accounts[0] : null,
      broadcasts: null,
      lazyLoad: true,
      baseUrl: (process.env.BASE_URL && !process.env.BASE_URL.includes('localhost') && !req.get('host').includes('ngrok')) ? process.env.BASE_URL : `${(req.headers['x-forwarded-proto'] === 'https' || req.get('host').includes('ngrok')) ? 'https' : req.protocol}://${req.get('host')}`
    });
  } catch (error) {
    console.error('[Dashboard] Error:', error);
    // Destroy session to prevent redirect loop
    req.session.destroy((err) => {
      if (err) console.error('[Dashboard] Session destroy error:', err);
      res.redirect('/login');
    });
  }
});
app.get('/gallery', isAuthenticated, canViewVideos, async (req, res) => {
  try {
    const tab = req.query.tab || 'video';
    const user = await User.findById(req.session.userId);

    // Members should always be able to view their own gallery items
    const videos = await Video.findAll(req.session.userId);
    const viewPermissionDenied = false;

    const audios = await Audio.findAll(req.session.userId);

    videos.forEach((video) => {
      if (video.format === 'playlist') return;
      const thumbnailDiskPath = video.thumbnail_path
        ? path.join(__dirname, 'public', video.thumbnail_path)
        : null;
      const needsThumbnail = !video.thumbnail_path || (thumbnailDiskPath && !fs.existsSync(thumbnailDiskPath));
      const needsDuration = !video.duration || video.duration === 0;
      const needsMetadata = needsDuration || needsThumbnail || !video.resolution || !video.bitrate || !video.fps;
      if (needsMetadata) {
        queueVideoMetadataRefresh(req.app, video);
      }
    });

    audios.forEach((audio) => {
      if (audio.format === 'playlist') return;
      const needsDuration = !audio.duration || audio.duration === 0;
      if (needsDuration) {
        queueAudioMetadataRefresh(req.app, audio);
      }
    });

    // Get user permissions for UI
    const permissions = {
      can_view_videos: user.user_role === 'admin' || user.can_view_videos === 1,
      can_download_videos: user.user_role === 'admin' || user.can_download_videos === 1,
      can_delete_videos: user.user_role === 'admin' || user.can_delete_videos === 1 || user.user_role === 'member'
    };

    res.render('gallery', {
      title: 'Media Gallery',
      active: 'gallery',
      user: user,
      videos: videos,
      audios: audios,
      activeTab: tab,
      permissions: permissions,
      viewPermissionDenied: viewPermissionDenied,
      uploadChunkConfig: {
        enabled: true,
        thresholdBytes: UPLOAD_CHUNK_THRESHOLD
      }
    });
  } catch (error) {
    console.error('Gallery error:', error);
    res.redirect('/dashboard');
  }
});
app.get('/render-jobs', isAuthenticated, async (req, res) => {
  try {
    console.log('[DEBUG] Render jobs route called');
    console.log('[DEBUG] User ID:', req.session.userId);
    console.log('[DEBUG] Session:', JSON.stringify(req.session, null, 2));
    
    const user = await User.findById(req.session.userId);
    console.log('[DEBUG] User found:', user ? user.username : 'null');
    
    if (!user) {
      console.error('[DEBUG] User not found, redirecting to login');
      return res.redirect('/login');
    }
    
    // Prepare all variables with fallbacks
    const renderData = {
      title: 'Render Jobs',
      active: 'render-jobs',
      user: user,
      csrfToken: req.csrfToken ? req.csrfToken() : '',
      uploadChunkConfig: {
        enabled: true,
        thresholdBytes: UPLOAD_CHUNK_THRESHOLD || (1 * 1024 * 1024)
      }
    };
    
    console.log('[DEBUG] About to render with data:', {
      ...renderData,
      user: user ? user.username : 'null',
      hasCsrfToken: !!renderData.csrfToken,
      hasUploadChunkThreshold: !!renderData.uploadChunkConfig.thresholdBytes
    });
    
    res.render('render-jobs', renderData);
    
    console.log('[DEBUG] Render completed successfully');
  } catch (error) {
    console.error('============================================');
    console.error('RENDER JOBS PAGE ERROR:');
    console.error('Error Name:', error.name);
    console.error('Error Message:', error.message);
    console.error('Error Stack:', error.stack);
    console.error('============================================');
    
    // Instead of redirect, send error page
    try {
      res.status(500).render('error', {
        title: 'Error',
        active: '',
        error: {
          message: 'Failed to load Render Jobs page',
          detail: error.message,
          stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        }
      });
    } catch (renderError) {
      console.error('[DEBUG] Error page also failed:', renderError);
      res.status(500).send('Internal Server Error: ' + error.message);
    }
  }
});

// Video Editor - Advanced Editor with Visualizer
app.get('/video-editor', isAuthenticated, async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    res.render('video-editor', {
      title: 'Video Editor',
      active: 'video-editor',
      user
    });
  } catch (error) {
    console.error('Video editor page error:', error);
    res.redirect('/dashboard');
  }
});

app.get('/settings', isAuthenticated, async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  console.log('[Settings] Access attempt:', {
    userId: req.session.userId,
    username: req.session.username,
    user_role: req.session.user_role,
    sessionID: req.sessionID,
    cookies: req.headers.cookie,
    userAgent: req.headers['user-agent'],
    referer: req.headers.referer,
    ip: req.ip,
    method: req.method,
    url: req.url
  });

  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      console.error('[Settings] User not found for session userId:', req.session.userId);
      req.session.destroy();
      return res.redirect('/login');
    }

    // CRITICAL FIX: Ensure user_role is set in session
    // This prevents undefined errors in settings.ejs which uses req.session.user_role
    if (!req.session.user_role) {
      console.log('[Settings] Setting missing user_role in session:', user.user_role);
      req.session.user_role = user.user_role;
      await new Promise((resolve, reject) => {
        req.session.save((err) => {
          if (err) {
            console.error('[Settings] Session save error:', err);
            reject(err);
          } else {
            console.log('[Settings] Session saved successfully with user_role');
            resolve();
          }
        });
      });
    }

    console.log('[Settings] Rendering settings for user:', user.username, 'role:', user.user_role);
    res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: user,
      userRole: user.user_role,
      req: req
    });
  } catch (error) {
    console.error('[Settings] Error:', error);
    res.status(500).render('error', {
      title: 'Error',
      error: 'Failed to load settings. Please try again.'
    });
  }
});

app.get(['/stream', '/streams'], isAuthenticated, (req, res) => {
  res.redirect('/dashboard');
});

app.get('/galery', isAuthenticated, (req, res) => {
  res.redirect('/gallery');
});

// ============================================
// WHITE LABEL / BRANDING API ENDPOINTS
// ============================================

// Get current branding settings
app.get('/api/branding', isAdmin, async (req, res) => {
  try {
    const branding = await BrandingSettings.get();
    res.json({ success: true, branding });
  } catch (error) {
    console.error('[Branding API] Error getting settings:', error);
    res.status(500).json({ success: false, error: 'Failed to load branding settings' });
  }
});

// Update branding settings
app.post('/api/branding', isAdmin, async (req, res) => {
  try {
    const {
      app_name,
      company_name,
      primary_color,
      secondary_color,
      accent_color,
      footer_text,
      support_email,
      support_url,
      show_powered_by,
      whatsapp_number
    } = req.body;

    // Get current settings to preserve logo paths and new fields
    const current = await BrandingSettings.get();

    await BrandingSettings.update({
      app_name: app_name || current.app_name,
      company_name: company_name || current.company_name,
      logo_path: current.logo_path,
      favicon_path: current.favicon_path,
      primary_color: primary_color || current.primary_color,
      secondary_color: secondary_color || current.secondary_color,
      accent_color: accent_color || current.accent_color,
      login_background: current.login_background,
      custom_css: current.custom_css,
      footer_text: footer_text || current.footer_text,
      support_email: support_email || current.support_email,
      support_url: support_url || null,
      show_powered_by: show_powered_by !== undefined ? show_powered_by : current.show_powered_by,
      whatsapp_number: whatsapp_number !== undefined ? whatsapp_number : (current.whatsapp_number || ''),
      qris_image_path: current.qris_image_path || null
    });

    // Clear cache to force reload
    clearBrandingCache();

    res.json({ success: true, message: 'Branding settings updated successfully' });
  } catch (error) {
    console.error('[Branding API] Error updating settings:', error);
    res.status(500).json({ success: false, error: 'Failed to update branding settings' });
  }
});

// Upload custom logo
app.post('/api/branding/logo', isAdmin, uploadLogo.single('logo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    const logoPath = `/uploads/branding/${req.file.filename}`;
    const current = await BrandingSettings.get();

    // Delete old logo only if it's an uploaded file (don't touch bundled defaults in /images)
    if (current.logo_path && current.logo_path.startsWith('/uploads/')) {
      const oldLogoPath = path.join(__dirname, 'public', current.logo_path);
      if (fs.existsSync(oldLogoPath)) {
        try {
          fs.unlinkSync(oldLogoPath);
        } catch (err) {
          console.error('[Branding] Error deleting old logo:', err);
        }
      }
    }

    await BrandingSettings.update({
      ...current,
      logo_path: logoPath
    });

    // Clear cache
    clearBrandingCache();

    res.json({ success: true, logo_path: logoPath, message: 'Logo uploaded successfully' });
  } catch (error) {
    console.error('[Branding API] Error uploading logo:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to upload logo' });
  }
});

// Upload custom favicon
app.post('/api/branding/favicon', isAdmin, uploadFavicon.single('favicon'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    const faviconPath = `/uploads/branding/${req.file.filename}`;
    const current = await BrandingSettings.get();

    // Delete old favicon if it's not default
    if (current.favicon_path && current.favicon_path !== '/images/favicon.ico') {
      const oldFaviconPath = path.join(__dirname, 'public', current.favicon_path);
      if (fs.existsSync(oldFaviconPath)) {
        try {
          fs.unlinkSync(oldFaviconPath);
        } catch (err) {
          console.error('[Branding] Error deleting old favicon:', err);
        }
      }
    }

    await BrandingSettings.update({
      ...current,
      favicon_path: faviconPath
    });

    // Clear cache
    clearBrandingCache();

    res.json({ success: true, favicon_path: faviconPath, message: 'Favicon uploaded successfully' });
  } catch (error) {
    console.error('[Branding API] Error uploading favicon:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to upload favicon' });
  }
});

// Reset branding to default
app.post('/api/branding/reset', isAdmin, async (req, res) => {
  try {
    await BrandingSettings.reset();
    clearBrandingCache();
    res.json({ success: true, message: 'Branding reset to default successfully' });
  } catch (error) {
    console.error('[Branding API] Error resetting branding:', error);
    res.status(500).json({ success: false, error: 'Failed to reset branding' });
  }
});

// ============================================
// END WHITE LABEL API ENDPOINTS
// ============================================


app.get('/plalist', isAuthenticated, (req, res) => {
  res.redirect('/playlist');
});

app.get('/user', isAuthenticated, (req, res) => {
  res.redirect('/users');
});
// Schedule page - shows all scheduled streams
app.get('/schedule', isAuthenticated, async (req, res) => {
  try {
    const streams = await Stream.findAllScheduled(req.session.userId);

    // Compute next run time for recurring streams
    streams.forEach(stream => {
      if (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') {
        stream.nextRunTime = Stream.getNextScheduledTime(stream);
      }
    });

    // Group streams by schedule type
    const grouped = Stream.groupByScheduleType(streams);

    // Filter today's schedules
    const todaySchedules = Stream.filterTodaySchedules(streams);

    res.render('schedule', {
      active: 'schedule',
      title: 'Schedule',
      streams: streams,
      grouped: grouped,
      todaySchedules: todaySchedules,
      helpers: app.locals.helpers
    });
  } catch (error) {
    console.error('Error fetching schedules:', error);
    res.status(500).render('error', {
      title: 'Error',
      message: 'Failed to load schedules',
      error: error
    });
  }
});

app.get('/history', isAuthenticated, (req, res) => {
  res.redirect('/dashboard');
});
app.delete('/api/history/:id', isAuthenticated, async (req, res) => {
  try {
    const db = require('./db/database').db;
    const historyId = req.params.id;
    const history = await new Promise((resolve, reject) => {
      db.get(
        'SELECT * FROM stream_history WHERE id = ? AND user_id = ?',
        [historyId, req.session.userId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });
    if (!history) {
      return res.status(404).json({
        success: false,
        error: 'History entry not found or not authorized'
      });
    }
    await new Promise((resolve, reject) => {
      db.run(
        'DELETE FROM stream_history WHERE id = ?',
        [historyId],
        function (err) {
          if (err) reject(err);
          else resolve(this);
        }
      );
    });
    res.json({ success: true, message: 'History entry deleted' });
  } catch (error) {
    console.error('Error deleting history entry:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete history entry'
    });
  }
});

app.get('/users', isAdmin, async (req, res) => {
  try {
    const users = await User.findAll();
    const SystemSettingsModel = require('./models/SystemSettings');
    const defaultLiveLimit = await SystemSettingsModel.getDefaultLiveLimit();

    const usersWithStats = await Promise.all(users.map(async (user) => {
      const videoStats = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COUNT(*) as count, COALESCE(SUM(file_size), 0) as totalSize 
           FROM videos WHERE user_id = ?`,
          [user.id],
          (err, row) => {
            if (err) reject(err);
            else resolve(row);
          }
        );
      });

      const audioStats = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COUNT(*) as count, COALESCE(SUM(file_size), 0) as totalSize FROM audios WHERE user_id = ?`,
          [user.id],
          (err, row) => {
            if (err) reject(err);
            else resolve(row);
          }
        );
      });

      const streamStats = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COUNT(*) as count FROM streams WHERE user_id = ?`,
          [user.id],
          (err, row) => {
            if (err) reject(err);
            else resolve(row);
          }
        );
      });

      const activeStreamStats = await new Promise((resolve, reject) => {
        db.get(
          `SELECT COUNT(*) as count FROM streams WHERE user_id = ? AND status = 'live'`,
          [user.id],
          (err, row) => {
            if (err) reject(err);
            else resolve(row);
          }
        );
      });

      const formatFileSize = (bytes) => {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
      };

      const totalStorageUsed = (videoStats.totalSize || 0) + (audioStats.totalSize || 0);

      return {
        ...user,
        videoCount: videoStats.count,
        totalVideoSize: videoStats.totalSize > 0 ? formatFileSize(videoStats.totalSize) : null,
        audioCount: audioStats.count,
        totalAudioSize: audioStats.totalSize > 0 ? formatFileSize(audioStats.totalSize) : null,
        streamCount: streamStats.count,
        activeStreamCount: activeStreamStats.count,
        defaultLiveLimit: defaultLiveLimit,
        storageUsed: totalStorageUsed,
        storageLimit: user.storage_limit || null,
        storageFormatted: {
          used: formatFileSize(totalStorageUsed),
          limit: user.storage_limit ? formatFileSize(user.storage_limit) : 'Unlimited'
        },
        storagePercentage: user.storage_limit ? Math.min(100, Math.round((totalStorageUsed / user.storage_limit) * 100)) : null
      };
    }));

    res.render('users', {
      title: 'User Management',
      active: 'users',
      users: usersWithStats,
      user: req.user
    });
  } catch (error) {
    console.error('Users page error:', error);
    res.status(500).render('error', {
      title: 'Error',
      message: 'Failed to load users page',
      user: req.user
    });
  }
});

app.post('/api/users/status', isAdmin, async (req, res) => {
  try {
    const { userId, status } = req.body;

    if (!userId || !status || !['active', 'inactive'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID or status'
      });
    }

    if (userId == req.session.userId) {
      return res.status(400).json({
        success: false,
        message: 'Cannot change your own status'
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    await User.updateStatus(userId, status);

    res.json({
      success: true,
      message: `User ${status === 'active' ? 'activated' : 'deactivated'} successfully`
    });
  } catch (error) {
    console.error('Error updating user status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user status'
    });
  }
});

app.post('/api/users/role', isAdmin, async (req, res) => {
  try {
    const { userId, role } = req.body;

    if (!userId || !role || !['admin', 'member'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID or role'
      });
    }

    if (userId == req.session.userId) {
      return res.status(400).json({
        success: false,
        message: 'Cannot change your own role'
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    await User.updateRole(userId, role);

    res.json({
      success: true,
      message: `User role updated to ${role} successfully`
    });
  } catch (error) {
    console.error('Error updating user role:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user role'
    });
  }
});

app.post('/api/users/delete', isAdmin, async (req, res) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID'
      });
    }

    if (userId == req.session.userId) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete your own account'
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    await User.delete(userId);

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user'
    });
  }
});

app.post('/api/users/update', isAdmin, upload.single('avatar'), async (req, res) => {
  try {
    const { userId, username, role, status, password, live_limit, storage_limit, expired_at, whatsapp_number } = req.body;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID'
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    let avatarPath = user.avatar_path;
    if (req.file) {
      avatarPath = `/uploads/avatars/${req.file.filename}`;
    }

    const updateData = {
      username: username || user.username,
      user_role: role || user.user_role,
      status: status || user.status,
      avatar_path: avatarPath
    };

    // Handle live_limit - convert to null if empty/0, otherwise parse as integer
    if (live_limit !== undefined) {
      const parsedLimit = parseInt(live_limit, 10);
      updateData.live_limit = (isNaN(parsedLimit) || parsedLimit <= 0) ? null : parsedLimit;
    }

    // Handle storage_limit - convert to null if empty/0, otherwise parse as integer
    if (storage_limit !== undefined) {
      const parsedStorageLimit = parseInt(storage_limit, 10);
      updateData.storage_limit = (isNaN(parsedStorageLimit) || parsedStorageLimit <= 0) ? null : parsedStorageLimit;
    }

    // Handle expired_at - empty string means clear (no expiry)
    if (expired_at !== undefined) {
      updateData.expired_at = (expired_at && expired_at.trim() !== '') ? expired_at : null;
    }

    // Handle whatsapp_number - normalize digits, empty means clear
    if (whatsapp_number !== undefined) {
      const normalized = String(whatsapp_number).replace(/[^0-9]/g, '');
      updateData.whatsapp_number = normalized !== '' ? normalized : null;
    }

    if (password && password.trim() !== '') {
      const bcrypt = require('bcrypt');
      updateData.password = await bcrypt.hash(password, 10);
    }

    await User.updateProfile(userId, updateData);

    // Clear storage limit cache if storage was updated
    if (storage_limit !== undefined) {
      StorageService.clearCache(userId);
    }

    res.json({
      success: true,
      message: 'User updated successfully'
    });
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user'
    });
  }
});

app.post('/api/users/create', isAdmin, upload.single('avatar'), async (req, res) => {
  try {
    const { username, role, status, password, expired_at, whatsapp_number } = req.body;

    // Username validation regex - only allow letters, numbers, and underscores
    const VALID_USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    // Validate username format to prevent SQL injection and XSS
    if (!VALID_USERNAME_REGEX.test(username)) {
      return res.status(400).json({
        success: false,
        message: 'Username can only contain letters, numbers, and underscores'
      });
    }

    // Validate username length
    if (username.length < 3 || username.length > 20) {
      return res.status(400).json({
        success: false,
        message: 'Username must be between 3 and 20 characters'
      });
    }

    const existingUser = await User.findByUsername(username);
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Username already exists'
      });
    }

    let avatarPath = null;
    if (req.file) {
      avatarPath = `/uploads/avatars/${req.file.filename}`;
    }

    const userData = {
      username: username,
      password: password,
      user_role: role || 'member',
      status: status || 'active',
      avatar_path: avatarPath
    };

    // Handle expired_at - if not provided, model defaults to 30 days
    if (expired_at && expired_at.trim() !== '') {
      userData.expired_at = expired_at;
    }

    // Handle whatsapp_number - keep digits only
    if (whatsapp_number) {
      const normalized = String(whatsapp_number).replace(/[^0-9]/g, '');
      if (normalized !== '') {
        userData.whatsapp_number = normalized;
      }
    }

    const result = await User.create(userData);

    res.json({
      success: true,
      message: 'User created successfully',
      userId: result.id
    });
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create user'
    });
  }
});

app.get('/api/users/:id/videos', isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const videos = await Video.findAll(userId);
    res.json({ success: true, videos });
  } catch (error) {
    console.error('Get user videos error:', error);
    res.status(500).json({ success: false, message: 'Failed to get user videos' });
  }
});

app.get('/api/users/:id/audios', isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const audios = await Audio.findAll(userId);
    res.json({ success: true, audios });
  } catch (error) {
    console.error('Get user audios error:', error);
    res.status(500).json({ success: false, message: 'Failed to get user audios' });
  }
});

app.get('/api/users/:id/streams', isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const streams = await Stream.findAll(userId);
    res.json({ success: true, streams });
  } catch (error) {
    console.error('Get user streams error:', error);
    res.status(500).json({ success: false, message: 'Failed to get user streams' });
  }
});

// Permission Control API
app.post('/api/users/permission', isAdmin, async (req, res) => {
  try {
    const { userId, permission, value } = req.body;

    const validPermissions = ['can_view_videos', 'can_download_videos', 'can_delete_videos'];
    if (!userId || !permission || !validPermissions.includes(permission)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID or permission type'
      });
    }

    if (userId === req.session.userId) {
      return res.status(400).json({
        success: false,
        message: 'Cannot modify your own permissions'
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    await User.updatePermission(userId, permission, value);

    res.json({
      success: true,
      message: 'Permission updated successfully'
    });
  } catch (error) {
    console.error('Error updating permission:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update permission'
    });
  }
});

app.post('/api/users/bulk-permissions', isAdmin, async (req, res) => {
  try {
    const { userIds, permissions } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No users selected'
      });
    }

    // Filter out admin's own ID
    const filteredUserIds = userIds.filter(id => id !== req.session.userId);
    if (filteredUserIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot modify your own permissions'
      });
    }

    const validPermissions = ['can_view_videos', 'can_download_videos', 'can_delete_videos'];
    const validatedPermissions = {};
    for (const [key, value] of Object.entries(permissions || {})) {
      if (validPermissions.includes(key)) {
        validatedPermissions[key] = value;
      }
    }

    if (Object.keys(validatedPermissions).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid permissions to update'
      });
    }

    const result = await User.bulkUpdatePermissions(filteredUserIds, validatedPermissions);

    res.json({
      success: true,
      message: `Permissions updated for ${result.updatedCount} users`,
      updatedCount: result.updatedCount
    });
  } catch (error) {
    console.error('Error bulk updating permissions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update permissions'
    });
  }
});

app.get('/api/users/:id/permissions', isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const permissions = await User.getPermissions(userId);

    if (!permissions) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({ success: true, permissions });
  } catch (error) {
    console.error('Get user permissions error:', error);
    res.status(500).json({ success: false, message: 'Failed to get user permissions' });
  }
});

app.get('/api/users/:id/storage', isAuthenticated, async (req, res) => {
  try {
    const userId = req.params.id;
    const currentUser = req.session.user;

    // Allow users to view their own storage, admins can view any user
    if (currentUser.id !== userId && currentUser.user_role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    const storageInfo = await StorageService.getStorageInfo(userId);
    res.json({ success: true, storage: storageInfo });
  } catch (error) {
    console.error('Get user storage error:', error);
    res.status(500).json({ success: false, message: 'Failed to get storage info' });
  }
});

app.put('/api/users/:id/storage-limit', isAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const { limit } = req.body;

    const result = await User.updateStorageLimit(userId, limit);
    StorageService.clearCache(userId);
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Update storage limit error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
});

app.get('/api/settings/default-storage-limit', isAdmin, async (req, res) => {
  try {
    const defaultLimit = await StorageService.getDefaultStorageLimit();
    res.json({
      success: true,
      defaultLimit,
      formatted: StorageService.formatBytes(defaultLimit)
    });
  } catch (error) {
    console.error('Get default storage limit error:', error);
    res.status(500).json({ success: false, message: 'Failed to get default storage limit' });
  }
});

app.put('/api/settings/default-storage-limit', isAdmin, async (req, res) => {
  try {
    const { limit } = req.body;
    await StorageService.setDefaultStorageLimit(limit);
    res.json({ success: true, message: 'Default storage limit updated' });
  } catch (error) {
    console.error('Update default storage limit error:', error);
    res.status(500).json({ success: false, message: 'Failed to update default storage limit' });
  }
});

// Live Limit Settings API
const LiveLimitService = require('./services/liveLimitService');

app.get('/api/settings/live-limit', isAdmin, async (req, res) => {
  try {
    const defaultLimit = await SystemSettings.getDefaultLiveLimit();
    res.json({ success: true, defaultLimit });
  } catch (error) {
    console.error('Get live limit error:', error);
    res.status(500).json({ success: false, message: 'Failed to get live limit' });
  }
});

app.post('/api/settings/live-limit', isAdmin, async (req, res) => {
  try {
    const { limit } = req.body;
    const parsedLimit = parseInt(limit, 10);

    if (isNaN(parsedLimit) || parsedLimit < 1) {
      return res.status(400).json({
        success: false,
        message: 'Live limit must be at least 1'
      });
    }

    await SystemSettings.setDefaultLiveLimit(parsedLimit);
    res.json({ success: true, message: 'Live limit updated successfully', limit: parsedLimit });
  } catch (error) {
    console.error('Set live limit error:', error);
    res.status(500).json({ success: false, message: 'Failed to update live limit' });
  }
});

// Auto-approve registration settings
app.get('/api/settings/auto-approve', isAdmin, async (req, res) => {
  try {
    const enabled = await SystemSettings.getAutoApproveRegistration();
    res.json({ success: true, enabled });
  } catch (error) {
    console.error('Get auto-approve error:', error);
    res.status(500).json({ success: false, message: 'Failed to get auto-approve setting' });
  }
});

app.post('/api/settings/auto-approve', isAdmin, async (req, res) => {
  try {
    const { enabled } = req.body;
    await SystemSettings.setAutoApproveRegistration(!!enabled);
    res.json({ success: true, message: 'Auto-approve setting updated successfully', enabled: !!enabled });
  } catch (error) {
    console.error('Set auto-approve error:', error);
    res.status(500).json({ success: false, message: 'Failed to update auto-approve setting' });
  }
});

// Default live limit for new registrations
app.get('/api/settings/default-live-limit-registration', isAdmin, async (req, res) => {
  try {
    const limit = await SystemSettings.getDefaultLiveLimitForRegistration();
    res.json({ success: true, limit, isUnlimited: limit === 0 });
  } catch (error) {
    console.error('Get default live limit registration error:', error);
    res.status(500).json({ success: false, message: 'Failed to get default live limit' });
  }
});

app.post('/api/settings/default-live-limit-registration', isAdmin, async (req, res) => {
  try {
    const { limit } = req.body;
    const parsedLimit = parseInt(limit, 10) || 0;

    if (parsedLimit < 0) {
      return res.status(400).json({
        success: false,
        message: 'Live limit cannot be negative'
      });
    }

    await SystemSettings.setDefaultLiveLimitForRegistration(parsedLimit);
    res.json({
      success: true,
      message: parsedLimit === 0 ? 'Default live limit set to unlimited' : `Default live limit set to ${parsedLimit}`,
      limit: parsedLimit,
      isUnlimited: parsedLimit === 0
    });
  } catch (error) {
    console.error('Set default live limit registration error:', error);
    res.status(500).json({ success: false, message: 'Failed to update default live limit' });
  }
});

// ============================================
// BRANDING API ENDPOINTS (White Label)
// ============================================

// Get current branding settings
app.get('/api/branding', isAdmin, async (req, res) => {
  try {
    const branding = await BrandingSettings.get();
    res.json({ success: true, branding });
  } catch (error) {
    console.error('[Branding API] Get error:', error);
    res.status(500).json({ success: false, error: 'Failed to get branding settings' });
  }
});

// Update branding settings
app.post('/api/branding/update', isAdmin, upload.fields([
  { name: 'logo', maxCount: 1 },
  { name: 'favicon', maxCount: 1 },
  { name: 'qris_image', maxCount: 1 }
]), async (req, res) => {
  try {
    const {
      app_name,
      company_name,
      primary_color,
      secondary_color,
      accent_color,
      footer_text,
      support_email,
      support_url,
      show_powered_by,
      custom_css,
      whatsapp_number,
      remove_qris
    } = req.body;

    // Get current branding for logo paths
    const currentBranding = await BrandingSettings.get();
    let logo_path = currentBranding.logo_path;
    let favicon_path = currentBranding.favicon_path;
    let qris_image_path = currentBranding.qris_image_path;

    // Handle logo upload
    if (req.files && req.files.logo && req.files.logo[0]) {
      const logoFile = req.files.logo[0];
      const logoFilename = `logo-${Date.now()}${path.extname(logoFile.originalname)}`;
      const logoPath = path.join(__dirname, 'public', 'uploads', 'branding', logoFilename);
      
      // Move file to branding folder
      await fs.promises.rename(logoFile.path, logoPath);
      logo_path = `/uploads/branding/${logoFilename}`;

      // Delete old logo only if it's an uploaded file (don't touch bundled defaults in /images)
      if (currentBranding.logo_path && currentBranding.logo_path.startsWith('/uploads/')) {
        const oldLogoPath = path.join(__dirname, 'public', currentBranding.logo_path);
        try {
          await fs.promises.unlink(oldLogoPath);
        } catch (err) {
          console.log('[Branding] Old logo not found or already deleted');
        }
      }
    }

    // Handle favicon upload
    if (req.files && req.files.favicon && req.files.favicon[0]) {
      const faviconFile = req.files.favicon[0];
      const faviconFilename = `favicon-${Date.now()}${path.extname(faviconFile.originalname)}`;
      const faviconPath = path.join(__dirname, 'public', 'uploads', 'branding', faviconFilename);
      
      // Move file to branding folder
      await fs.promises.rename(faviconFile.path, faviconPath);
      favicon_path = `/uploads/branding/${faviconFilename}`;

      // Delete old favicon only if it's an uploaded file (don't touch bundled defaults in /images)
      if (currentBranding.favicon_path && currentBranding.favicon_path.startsWith('/uploads/')) {
        const oldFaviconPath = path.join(__dirname, 'public', currentBranding.favicon_path);
        try {
          await fs.promises.unlink(oldFaviconPath);
        } catch (err) {
          console.log('[Branding] Old favicon not found or already deleted');
        }
      }
    }

    // Handle QRIS image upload
    if (req.files && req.files.qris_image && req.files.qris_image[0]) {
      const qrisFile = req.files.qris_image[0];
      const qrisFilename = `qris-${Date.now()}${path.extname(qrisFile.originalname)}`;
      const qrisPath = path.join(__dirname, 'public', 'uploads', 'branding', qrisFilename);
      
      await fs.promises.rename(qrisFile.path, qrisPath);
      qris_image_path = `/uploads/branding/${qrisFilename}`;

      if (currentBranding.qris_image_path && currentBranding.qris_image_path.startsWith('/uploads/')) {
        const oldQrisPath = path.join(__dirname, 'public', currentBranding.qris_image_path);
        try {
          await fs.promises.unlink(oldQrisPath);
        } catch (err) {
          console.log('[Branding] Old QRIS not found or already deleted');
        }
      }
    }

    // Handle QRIS removal
    if (remove_qris === '1' || remove_qris === 'true') {
      if (qris_image_path && qris_image_path.startsWith('/uploads/')) {
        const oldQrisPath = path.join(__dirname, 'public', qris_image_path);
        try {
          await fs.promises.unlink(oldQrisPath);
        } catch (err) {
          console.log('[Branding] Could not delete QRIS image:', err.message);
        }
      }
      qris_image_path = null;
    }

    // Update branding settings
    await BrandingSettings.update({
      app_name: app_name || 'OzangLive',
      company_name: company_name || 'OzangLive Team',
      logo_path,
      favicon_path,
      primary_color: primary_color || '#8B5CF6',
      secondary_color: secondary_color || '#7C3AED',
      accent_color: accent_color || '#6D28D9',
      footer_text: footer_text || '© 2024 OzangLive. All rights reserved.',
      support_email: support_email || 'support@ozanglive.com',
      support_url: support_url || null,
      show_powered_by: show_powered_by === 'on' || show_powered_by === '1' || show_powered_by === true ? 1 : 0,
      custom_css: custom_css || null,
      whatsapp_number: whatsapp_number || '',
      qris_image_path
    });

    // Clear branding cache
    clearBrandingCache();

    console.log('[Branding] Settings updated successfully');
    res.json({ success: true, message: 'Branding updated successfully' });
  } catch (error) {
    console.error('[Branding API] Update error:', error);
    res.status(500).json({ success: false, error: 'Failed to update branding settings' });
  }
});

// Reset branding to default
app.post('/api/branding/reset', isAdmin, async (req, res) => {
  try {
    // Get current branding to delete uploaded files
    const currentBranding = await BrandingSettings.get();

    // Delete uploaded logo if exists
    if (currentBranding.logo_path && currentBranding.logo_path.startsWith('/uploads/')) {
      const logoPath = path.join(__dirname, 'public', currentBranding.logo_path);
      try {
        await fs.promises.unlink(logoPath);
      } catch (err) {
        console.log('[Branding] Logo file not found or already deleted');
      }
    }

    // Delete uploaded favicon if exists
    if (currentBranding.favicon_path && currentBranding.favicon_path.startsWith('/uploads/')) {
      const faviconPath = path.join(__dirname, 'public', currentBranding.favicon_path);
      try {
        await fs.promises.unlink(faviconPath);
      } catch (err) {
        console.log('[Branding] Favicon file not found or already deleted');
      }
    }

    // Reset to default
    await BrandingSettings.reset();

    // Clear branding cache
    clearBrandingCache();

    console.log('[Branding] Settings reset to default');
    res.json({ success: true, message: 'Branding reset to default' });
  } catch (error) {
    console.error('[Branding API] Reset error:', error);
    res.status(500).json({ success: false, error: 'Failed to reset branding' });
  }
});

app.get('/api/streams/limit-info', isAuthenticated, async (req, res) => {
  try {
    const limitInfo = await LiveLimitService.validateAndGetInfo(req.session.userId);
    // Include WhatsApp number from branding for limit warning
    const branding = await BrandingSettings.get();
    const whatsappNumber = branding.whatsapp_number || null;
    res.json({ success: true, ...limitInfo, whatsappNumber });
  } catch (error) {
    console.error('Get limit info error:', error);
    res.status(500).json({ success: false, message: 'Failed to get limit info' });
  }
});

app.get('/api/system-stats', isAuthenticated, async (req, res) => {
  try {
    const stats = await systemMonitor.getSystemStats();
    
    // For non-admin users, replace disk info with their personal storage usage vs limit
    const userRole = req.session?.user?.user_role || req.user?.user_role;
    if (userRole !== 'admin') {
      const userId = req.session?.userId || req.user?.id;
      if (userId) {
        const storageInfo = await StorageService.getStorageInfo(userId);
        if (storageInfo.limit) {
          // User has a storage limit set by admin
          stats.disk = {
            used: storageInfo.formatted.usage,
            total: storageInfo.formatted.limit,
            usagePercent: storageInfo.percentage || 0
          };
        }
        // No limit set - keep real VPS disk info from systemMonitor (don't show "Unlimited")
      }
    }
    
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  Object.keys(interfaces).forEach((ifname) => {
    interfaces[ifname].forEach((iface) => {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push(iface.address);
      }
    });
  });
  return addresses.length > 0 ? addresses : ['localhost'];
}
app.post('/settings/profile', isAuthenticated, upload.single('avatar'), [
  body('username')
    .trim()
    .isLength({ min: 3, max: 20 })
    .withMessage('Username must be between 3 and 20 characters')
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage('Username can only contain letters, numbers, and underscores'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.render('settings', {
        title: 'Settings',
        active: 'settings',
        user: await User.findById(req.session.userId),
        error: errors.array()[0].msg,
        activeTab: 'profile'
      });
    }
    const currentUser = await User.findById(req.session.userId);
    if (req.body.username !== currentUser.username) {
      const existingUser = await User.findByUsername(req.body.username);
      if (existingUser) {
        return res.render('settings', {
          title: 'Settings',
          active: 'settings',
          user: currentUser,
          error: 'Username is already taken',
          activeTab: 'profile'
        });
      }
    }
    const updateData = {
      username: req.body.username
    };
    if (req.file) {
      updateData.avatar_path = `/uploads/avatars/${req.file.filename}`;
    }
    await User.update(req.session.userId, updateData);
    req.session.username = updateData.username;
    if (updateData.avatar_path) {
      req.session.avatar_path = updateData.avatar_path;
    }
    return res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: await User.findById(req.session.userId),
      success: 'Profile updated successfully!',
      activeTab: 'profile'
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: await User.findById(req.session.userId),
      error: 'An error occurred while updating your profile',
      activeTab: 'profile'
    });
  }
});
app.post('/settings/password', isAuthenticated, [
  body('currentPassword').notEmpty().withMessage('Current password is required'),
  body('newPassword')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long')
    .matches(/[a-z]/).withMessage('Password must contain at least one lowercase letter')
    .matches(/[A-Z]/).withMessage('Password must contain at least one uppercase letter')
    .matches(/[0-9]/).withMessage('Password must contain at least one number'),
  body('confirmPassword')
    .custom((value, { req }) => value === req.body.newPassword)
    .withMessage('Passwords do not match'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const currentUser = await User.findById(req.session.userId);
      return res.render('settings', {
        title: 'Settings',
        active: 'settings',
        user: currentUser,
        userRole: currentUser.user_role,
        req: req,
        error: errors.array()[0].msg,
        activeTab: 'security'
      });
    }
    const user = await User.findByIdWithPassword(req.session.userId);
    if (!user) {
      req.session.destroy();
      return res.redirect('/login');
    }
    const passwordMatch = await User.verifyPassword(req.body.currentPassword, user.password);
    if (!passwordMatch) {
      return res.render('settings', {
        title: 'Settings',
        active: 'settings',
        user: user,
        userRole: user.user_role,
        req: req,
        error: 'Current password is incorrect',
        activeTab: 'security'
      });
    }
    const hashedPassword = await bcrypt.hash(req.body.newPassword, 10);
    await User.update(req.session.userId, { password: hashedPassword });
    const updatedUser = await User.findById(req.session.userId);
    return res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: updatedUser,
      userRole: updatedUser.user_role,
      req: req,
      success: 'Password changed successfully',
      activeTab: 'security'
    });
  } catch (error) {
    console.error('Error changing password:', error);
    const fallbackUser = await User.findById(req.session.userId);
    res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: fallbackUser,
      userRole: fallbackUser ? fallbackUser.user_role : 'user',
      req: req,
      error: 'An error occurred while changing your password',
      activeTab: 'security'
    });
  }
});
app.post('/settings/integrations/gdrive', isAuthenticated, [
  body('apiKey').notEmpty().withMessage('API Key is required'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.render('settings', {
        title: 'Settings',
        active: 'settings',
        user: await User.findById(req.session.userId),
        error: errors.array()[0].msg,
        activeTab: 'integrations'
      });
    }
    await User.update(req.session.userId, {
      gdrive_api_key: req.body.apiKey
    });
    return res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: await User.findById(req.session.userId),
      success: 'Google Drive API key saved successfully!',
      activeTab: 'integrations'
    });
  } catch (error) {
    console.error('Error saving Google Drive API key:', error);
    res.render('settings', {
      title: 'Settings',
      active: 'settings',
      user: await User.findById(req.session.userId),
      error: 'An error occurred while saving your Google Drive API key',
      activeTab: 'integrations'
    });
  }
});
app.post('/upload/video', isAuthenticated, uploadVideo.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No video file provided' });
    }

    const { filename, originalname, mimetype, size } = req.file;
    const filePath = `/uploads/videos/${filename}`;

    let format = 'unknown';
    if (mimetype === 'video/mp4') format = 'mp4';
    else if (mimetype === 'video/avi') format = 'avi';
    else if (mimetype === 'video/quicktime') format = 'mov';

    const videoData = {
      title: path.basename(originalname, path.extname(originalname)),
      original_filename: originalname,
      filepath: filePath,
      thumbnail_path: null,
      file_size: size,
      duration: 0,
      format: format,
      user_id: req.session.userId
    };

    const video = await Video.create(videoData);
    res.json({
      success: true,
      video: {
        id: video.id,
        title: video.title,
        filepath: video.filepath,
        thumbnail_path: video.thumbnail_path,
        duration: video.duration,
        file_size: video.file_size,
        format: video.format
      }
    });

    setImmediate(async () => {
      try {
        await waitForUploadsToIdle(req.app);
        const videoPath = path.join(__dirname, 'public', filePath);
        const thumbnailName = path.basename(filename, path.extname(filename)) + '.jpg';
        const [videoInfo, thumbnailRelativePath] = await Promise.all([
          getVideoInfo(videoPath).catch((err) => {
            console.error('Video info error:', err);
            return null;
          }),
          generateThumbnail(videoPath, thumbnailName)
            .then(() => `/uploads/thumbnails/${thumbnailName}`)
            .catch((err) => {
              console.error('Thumbnail generation error:', err);
              return null;
            })
        ]);

        const updateData = {};
        if (videoInfo?.duration) updateData.duration = videoInfo.duration;
        if (thumbnailRelativePath) updateData.thumbnail_path = thumbnailRelativePath;

        if (Object.keys(updateData).length > 0) {
          await Video.update(video.id, updateData);
        }
      } catch (error) {
        console.error('Background video processing failed:', error);
      }
    });
  } catch (error) {
    console.error('Upload error details:', error);
    res.status(500).json({
      error: 'Failed to upload video',
      details: error.message
    });
  }
});

app.post('/api/uploads/init', isAuthenticated, async (req, res) => {
  try {
    const { type, originalName, size, mimeType, skipConversion } = req.body || {};
    const normalizedType = typeof type === 'string' ? type.toLowerCase() : '';
    const fileSize = parseInt(size, 10);

    if (!normalizedType || !['video', 'audio'].includes(normalizedType)) {
      return res.status(400).json({ success: false, error: 'Invalid upload type.' });
    }
    if (!originalName || !Number.isFinite(fileSize) || fileSize <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid upload metadata.' });
    }

    const limit = await StorageService.getUserStorageLimit(req.session.userId);
    if (limit && limit > 0) {
      const result = await StorageService.canUpload(req.session.userId, fileSize);
      if (!result.allowed) {
        return res.status(413).json({
          success: false,
          error: 'Storage limit exceeded',
          message: `Storage limit exceeded. Current usage: ${StorageService.formatBytes(result.currentUsage)}, Limit: ${StorageService.formatBytes(result.limit)}`
        });
      }
    }

    const uploadId = generateUploadId();
    const uploadDir = getUploadChunkDir(uploadId);
    await fs.promises.mkdir(uploadDir, { recursive: true });

    const metadata = {
      uploadId,
      userId: req.session.userId,
      type: normalizedType,
      originalName,
      size: fileSize,
      mimeType: mimeType || null,
      skipConversion: skipConversion === 'true',
      createdAt: new Date().toISOString()
    };
    await writeUploadMetadata(uploadDir, metadata);

    res.json({
      success: true,
      uploadId,
      chunkSize: UPLOAD_CHUNK_SIZE,
      parallelChunks: UPLOAD_CHUNK_CONCURRENCY
    });
  } catch (error) {
    console.error('Chunked upload init error:', error);
    res.status(500).json({ success: false, error: 'Failed to initialize upload' });
  }
});

app.post('/api/uploads/chunk', isAuthenticated, (req, res, next) => {
  uploadChunk.single('chunk')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: 'Chunk too large.'
        });
      }
      return res.status(400).json({
        success: false,
        error: err.message
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    const { uploadId, chunkIndex } = req.body || {};
    const parsedIndex = parseInt(chunkIndex, 10);
    if (!uploadId || !Number.isFinite(parsedIndex) || parsedIndex < 0) {
      return res.status(400).json({ success: false, error: 'Invalid chunk metadata.' });
    }
    if (!req.file?.buffer) {
      return res.status(400).json({ success: false, error: 'No chunk provided.' });
    }

    const uploadDir = getUploadChunkDir(uploadId);
    const metadata = await readUploadMetadata(uploadDir);
    if (metadata.userId !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized.' });
    }

    const chunkPath = path.join(uploadDir, `chunk-${parsedIndex}`);
    await fs.promises.writeFile(chunkPath, req.file.buffer);
    res.json({ success: true });
  } catch (error) {
    console.error('Chunked upload chunk error:', error);
    res.status(500).json({ success: false, error: 'Failed to upload chunk' });
  }
});

app.post('/api/uploads/complete', isAuthenticated, async (req, res) => {
  try {
    const { uploadId, totalChunks } = req.body || {};
    const parsedTotalChunks = parseInt(totalChunks, 10);
    if (!uploadId || !Number.isFinite(parsedTotalChunks) || parsedTotalChunks <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid completion metadata.' });
    }

    const uploadDir = getUploadChunkDir(uploadId);
    const metadata = await readUploadMetadata(uploadDir);
    if (metadata.userId !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized.' });
    }

    for (let index = 0; index < parsedTotalChunks; index += 1) {
      const chunkPath = path.join(uploadDir, `chunk-${index}`);
      if (!fs.existsSync(chunkPath)) {
        return res.status(400).json({ success: false, error: `Missing chunk ${index}` });
      }
    }

    const finalFilename = getUniqueFilename(metadata.originalName);
    const targetDir = metadata.type === 'video' ? paths.videos : paths.audios;
    const finalPath = path.join(targetDir, finalFilename);

    await appendChunksToFile(uploadDir, finalPath, parsedTotalChunks);
    const finalSize = fs.statSync(finalPath).size;

    if (metadata.type === 'video') {
      const filePath = `/uploads/videos/${finalFilename}`;
      const format = path.extname(finalFilename).replace('.', '');
      const videoData = {
        title: path.parse(metadata.originalName).name,
        filepath: filePath,
        thumbnail_path: null,
        file_size: finalSize,
        duration: 0,
        format,
        resolution: '',
        bitrate: null,
        fps: null,
        user_id: req.session.userId
      };

      const video = await Video.create(videoData);

      res.json({
        success: true,
        message: 'Video uploaded successfully. Metadata sedang diproses di background.',
        video
      });

      queueVideoProcessing(req.app, video.id, filePath, finalFilename, format);
    } else {
      const filePath = `/uploads/audios/${finalFilename}`;
      const format = path.extname(finalFilename).replace('.', '').toUpperCase();
      const audioData = {
        title: path.parse(metadata.originalName).name,
        filepath: filePath,
        file_size: finalSize,
        duration: 0,
        format,
        user_id: req.session.userId
      };

      const audio = await Audio.create(audioData);

      res.json({
        success: true,
        message: metadata.skipConversion
          ? 'Audio uploaded (tanpa konversi)'
          : 'Audio uploaded. Optimasi sedang diproses di background.',
        audio
      });

      queueAudioProcessing(req.app, audio.id, filePath, finalFilename, metadata.skipConversion);
    }

    await fs.promises.rm(uploadDir, { recursive: true, force: true });
  } catch (error) {
    console.error('Chunked upload completion error:', error);
    res.status(500).json({ success: false, error: 'Failed to finalize upload' });
  }
});

app.post('/api/videos/upload', isAuthenticated, (req, res, next) => {
  uploadVideo.single('video')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: 'File too large. Maximum size is 10GB.'
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          success: false,
          error: 'Unexpected file field.'
        });
      }
      return res.status(400).json({
        success: false,
        error: err.message
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No video file provided'
      });
    }

    const title = path.parse(req.file.originalname).name;
    const filePath = `/uploads/videos/${req.file.filename}`;
    const fileSize = req.file.size;
    const format = path.extname(req.file.filename).replace('.', '');

    const videoData = {
      title,
      filepath: filePath,
      thumbnail_path: null,
      file_size: fileSize,
      duration: 0,
      format,
      resolution: '',
      bitrate: null,
      fps: null,
      user_id: req.session.userId
    };

    const video = await Video.create(videoData);

    res.json({
      success: true,
      message: 'Video uploaded successfully. Metadata sedang diproses di background.',
      video
    });

    queueVideoProcessing(req.app, video.id, filePath, req.file.filename, format);

  } catch (error) {
    console.error('Upload error details:', error);
    res.status(500).json({
      error: 'Failed to upload video',
      details: error.message
    });
  }
});
app.get('/api/videos', isAuthenticated, async (req, res) => {
  try {
    const videos = await Video.findAll(req.session.userId);
    res.json({ success: true, videos });
  } catch (error) {
    console.error('Error fetching videos:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch videos' });
  }
});

app.get('/api/videos/:id', isAuthenticated, async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video || video.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Video not found' });
    }
    res.json({ success: true, video });
  } catch (error) {
    console.error('Error fetching video:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch video' });
  }
});

app.post('/api/videos/delete-folder', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const videoIds = Array.isArray(req.body?.videoIds) ? req.body.videoIds : [];
    if (videoIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No videos selected' });
    }

    const deleted = [];
    for (const videoId of videoIds) {
      const video = await Video.findById(videoId);
      if (!video || video.user_id !== req.session.userId) {
        continue;
      }
      await Video.delete(videoId);
      deleted.push(videoId);
    }

    res.json({
      success: true,
      message: `${deleted.length} video deleted successfully`,
      deletedCount: deleted.length
    });
  } catch (error) {
    console.error('Error deleting video folder:', error);
    res.status(500).json({ success: false, error: 'Failed to delete folder videos' });
  }
});

app.post('/api/videos/delete-all', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const videos = await Video.findAll(req.session.userId);
    for (const video of videos) {
      await Video.delete(video.id);
    }

    res.json({
      success: true,
      message: `${videos.length} video deleted successfully`,
      deletedCount: videos.length
    });
  } catch (error) {
    console.error('Error deleting all videos:', error);
    res.status(500).json({ success: false, error: 'Failed to delete all videos' });
  }
});

app.delete('/api/videos/:id', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const videoId = req.params.id;
    if (videoId === 'folder' || videoId === 'all') {
      return next();
    }
    const video = await Video.findById(videoId);
    if (!video) {
      return res.status(404).json({ success: false, error: 'Video not found' });
    }
    if (req.user.user_role !== 'admin' && video.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    await Video.delete(videoId);
    res.json({ success: true, message: 'Video deleted successfully' });
  } catch (error) {
    console.error('Error deleting video:', error);
    res.status(500).json({ success: false, error: 'Failed to delete video' });
  }
});

app.delete('/api/videos/folder', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const videoIds = Array.isArray(req.body?.videoIds) ? req.body.videoIds : [];
    if (videoIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No videos selected' });
    }

    const deleted = [];
    for (const videoId of videoIds) {
      const video = await Video.findById(videoId);
      if (!video || video.user_id !== req.session.userId) {
        continue;
      }
      await Video.delete(videoId);
      deleted.push(videoId);
    }

    res.json({
      success: true,
      message: `${deleted.length} video deleted successfully`,
      deletedCount: deleted.length
    });
  } catch (error) {
    console.error('Error deleting video folder:', error);
    res.status(500).json({ success: false, error: 'Failed to delete folder videos' });
  }
});

app.delete('/api/videos/all', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const videos = await Video.findAll(req.session.userId);
    for (const video of videos) {
      await Video.delete(video.id);
    }

    res.json({
      success: true,
      message: `${videos.length} video deleted successfully`,
      deletedCount: videos.length
    });
  } catch (error) {
    console.error('Error deleting all videos:', error);
    res.status(500).json({ success: false, error: 'Failed to delete all videos' });
  }
});
// Video download endpoint with permission check
app.get('/api/videos/:id/download', isAuthenticated, canDownloadVideos, async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video) {
      return res.status(404).json({ success: false, error: 'Video not found' });
    }
    // Admin can download any video, members can only download their own
    if (req.user.user_role !== 'admin' && video.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    const videoPath = path.join(__dirname, 'public', video.filepath);
    if (!fs.existsSync(videoPath)) {
      return res.status(404).json({ success: false, error: 'Video file not found' });
    }
    res.download(videoPath, video.title + path.extname(video.filepath));
  } catch (error) {
    console.error('Error downloading video:', error);
    res.status(500).json({ success: false, error: 'Failed to download video' });
  }
});

app.post('/api/videos/rename-folder', isAuthenticated, [
  body('folderName')
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Nama folder tidak valid'),
  body('videoIds')
    .isArray({ min: 1 })
    .withMessage('Tidak ada video yang dipilih')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const folderName = req.body.folderName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    const videoIds = [...new Set(req.body.videoIds.filter(Boolean))];
    const updated = [];

    for (const videoId of videoIds) {
      const video = await Video.findById(videoId);
      if (!video || video.user_id !== req.session.userId) {
        continue;
      }
      await Video.update(videoId, { folder_name: folderName });
      updated.push(videoId);
    }

    if (updated.length === 0) {
      return res.status(404).json({ success: false, error: 'Tidak ada video yang bisa di-rename' });
    }

    res.json({
      success: true,
      message: `Folder video renamed to ${folderName}`,
      updatedCount: updated.length
    });
  } catch (error) {
    console.error('Error renaming video folder:', error);
    res.status(500).json({ success: false, error: 'Failed to rename video folder' });
  }
});

app.post('/api/videos/:id/move', isAuthenticated, [
  body('folderName')
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Folder tujuan tidak valid')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const video = await Video.findById(req.params.id);
    if (!video) {
      return res.status(404).json({ success: false, error: 'Video not found' });
    }
    if (video.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'You don\'t have permission to move this video' });
    }

    const folderName = req.body.folderName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    const db = require('./db/database').getDb();

    // Query all other videos in this folder for this user to compute next auto-index
    const existingVideos = await new Promise((resolve) => {
      db.all(
        'SELECT id, title FROM videos WHERE user_id = ? AND LOWER(TRIM(folder_name)) = LOWER(?) AND id != ?',
        [req.session.userId, folderName, req.params.id],
        (err, rows) => {
          if (err) resolve([]);
          else resolve(rows || []);
        }
      );
    });

    const usedNumbers = new Set();
    const escaped = folderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^${escaped}\\s+(\\d+)$`, 'i');
    const existingTitlesLower = new Set(existingVideos.map(v => (v.title || '').trim().toLowerCase()));

    existingVideos.forEach(v => {
      const match = (v.title || '').trim().match(regex);
      if (match) {
        usedNumbers.add(parseInt(match[1], 10));
      }
    });

    let nextNum = 1;
    while (usedNumbers.has(nextNum) || existingTitlesLower.has(`${folderName} ${nextNum}`.toLowerCase())) {
      nextNum++;
    }
    const newTitle = `${folderName} ${nextNum}`;

    await Video.update(req.params.id, { 
      folder_name: folderName,
      title: newTitle 
    });

    res.json({ 
      success: true, 
      message: `Video berhasil dipindahkan ke folder "${folderName}" dan di-rename menjadi "${newTitle}"`,
      newTitle,
      folderName
    });
  } catch (error) {
    console.error('Error moving video:', error);
    res.status(500).json({ success: false, error: 'Failed to move video' });
  }
});

app.post('/api/videos/batch-move', isAuthenticated, [
  body('folderName')
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Folder tujuan tidak valid'),
  body('ids')
    .isArray({ min: 1 })
    .withMessage('Pilih minimal satu video untuk dipindahkan')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const { ids } = req.body;
    const folderName = req.body.folderName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    const db = require('./db/database').getDb();

    // Verify all requested videos belong to current user
    const placeholders = ids.map(() => '?').join(',');
    const userVideos = await new Promise((resolve, reject) => {
      db.all(
        `SELECT id, title, folder_name FROM videos WHERE user_id = ? AND id IN (${placeholders})`,
        [req.session.userId, ...ids],
        (err, rows) => {
          if (err) return reject(err);
          resolve(rows || []);
        }
      );
    });

    if (userVideos.length === 0) {
      return res.status(404).json({ success: false, error: 'Tidak ada video yang valid untuk dipindahkan' });
    }

    // Preserve the order of requested ids
    const videoMap = new Map(userVideos.map(v => [String(v.id), v]));
    const orderedVideos = ids.map(id => videoMap.get(String(id))).filter(Boolean);

    // Query existing videos in target folder for this user (excluding the ones being moved)
    const existingVideos = await new Promise((resolve, reject) => {
      db.all(
        `SELECT id, title FROM videos WHERE user_id = ? AND LOWER(TRIM(folder_name)) = LOWER(?) AND id NOT IN (${placeholders})`,
        [req.session.userId, folderName, ...ids],
        (err, rows) => {
          if (err) return reject(err);
          resolve(rows || []);
        }
      );
    });

    const usedNumbers = new Set();
    const escaped = folderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^${escaped}\\s+(\\d+)$`, 'i');
    const existingTitlesLower = new Set(existingVideos.map(v => (v.title || '').trim().toLowerCase()));

    existingVideos.forEach(v => {
      const match = (v.title || '').trim().match(regex);
      if (match) {
        usedNumbers.add(parseInt(match[1], 10));
      }
    });

    let nextNum = 1;
    for (const v of orderedVideos) {
      while (usedNumbers.has(nextNum) || existingTitlesLower.has(`${folderName} ${nextNum}`.toLowerCase())) {
        nextNum++;
      }
      const newTitle = `${folderName} ${nextNum}`;
      usedNumbers.add(nextNum);
      existingTitlesLower.add(newTitle.toLowerCase());

      await Video.update(v.id, {
        folder_name: folderName,
        title: newTitle
      });
      nextNum++;
    }

    res.json({
      success: true,
      message: `${orderedVideos.length} video berhasil dipindahkan ke folder "${folderName}"`,
      movedCount: orderedVideos.length,
      folderName
    });
  } catch (error) {
    console.error('Error batch moving videos:', error);
    res.status(500).json({ success: false, error: 'Gagal memindahkan video' });
  }
});

app.post('/api/videos/:id/rename', isAuthenticated, [
  body('title').trim().isLength({ min: 1 }).withMessage('Title cannot be empty')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }
    const video = await Video.findById(req.params.id);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    if (video.user_id !== req.session.userId) {
      return res.status(403).json({ error: 'You don\'t have permission to rename this video' });
    }
    await Video.update(req.params.id, { title: req.body.title });
    res.json({ success: true, message: 'Video renamed successfully' });
  } catch (error) {
    console.error('Error renaming video:', error);
    res.status(500).json({ error: 'Failed to rename video' });
  }
});
app.get('/stream/:videoId', isAuthenticated, async (req, res) => {
  try {
    const videoId = req.params.videoId;
    const video = await Video.findById(videoId);
    if (!video) {
      return res.status(404).send('Video not found');
    }
    // Allow admin to access all videos, members can only access their own
    const user = await User.findById(req.session.userId);
    if (user.user_role !== 'admin' && video.user_id !== req.session.userId) {
      return res.status(403).send('You do not have permission to access this video');
    }
    const videoPath = path.join(__dirname, 'public', video.filepath);
    if (!fs.existsSync(videoPath)) {
      return res.status(404).send('Video file not found');
    }
    const stat = fs.statSync(videoPath);
    const fileSize = stat.size;
    const range = req.headers.range;
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = (end - start) + 1;
      const file = fs.createReadStream(videoPath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': 'video/mp4',
      });
      file.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': 'video/mp4',
      });
      fs.createReadStream(videoPath).pipe(res);
    }
  } catch (error) {
    console.error('Streaming error:', error);
    res.status(500).send('Error streaming video');
  }
});
app.get('/api/settings/gdrive-status', isAuthenticated, async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    res.json({
      hasApiKey: !!user.gdrive_api_key,
      message: user.gdrive_api_key ? 'Google Drive API key is configured' : 'No Google Drive API key found'
    });
  } catch (error) {
    console.error('Error checking Google Drive API status:', error);
    res.status(500).json({ error: 'Failed to check API key status' });
  }
});
app.post('/api/settings/gdrive-api-key', isAuthenticated, [
  body('apiKey').notEmpty().withMessage('API Key is required'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array()[0].msg
      });
    }
    await User.update(req.session.userId, {
      gdrive_api_key: req.body.apiKey
    });
    return res.json({
      success: true,
      message: 'Google Drive API key saved successfully!'
    });
  } catch (error) {
    console.error('Error saving Google Drive API key:', error);
    res.status(500).json({
      success: false,
      error: 'An error occurred while saving your Google Drive API key'
    });
  }
});
app.post('/api/videos/import-drive', isAuthenticated, [
  body('driveUrl').notEmpty().withMessage('Google Drive URL is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }
    const { driveUrl } = req.body;
    const { extractFileId, downloadFile } = require('./utils/googleDriveService');
    try {
      const fileId = extractFileId(driveUrl);
      const jobId = uuidv4();
      processGoogleDriveImport(jobId, fileId, req.session.userId)
        .catch(err => console.error('Drive import failed:', err));
      return res.json({
        success: true,
        message: 'Video import started',
        jobId: jobId
      });
    } catch (error) {
      console.error('Google Drive URL parsing error:', error);
      return res.status(400).json({
        success: false,
        error: 'Invalid Google Drive URL format'
      });
    }
  } catch (error) {
    console.error('Error importing from Google Drive:', error);
    res.status(500).json({ success: false, error: 'Failed to import video' });
  }
});
app.get('/api/videos/import-status/:jobId', isAuthenticated, async (req, res) => {
  const jobId = req.params.jobId;
  if (!importJobs[jobId]) {
    return res.status(404).json({ success: false, error: 'Import job not found' });
  }
  return res.json({
    success: true,
    status: importJobs[jobId]
  });
});
const importJobs = {};
async function processGoogleDriveImport(jobId, fileId, userId) {
  const { downloadFile } = require('./utils/googleDriveService');
  const { getVideoInfo, generateThumbnail } = require('./utils/videoProcessor');
  const ffmpeg = require('fluent-ffmpeg');

  importJobs[jobId] = {
    status: 'downloading',
    progress: 0,
    message: 'Starting download...'
  };

  try {
    const result = await downloadFile(fileId, (progress) => {
      let progressPercent = progress.progress;
      let message = '';

      if (progressPercent === -1 || progressPercent < 0) {
        // Unknown file size - show downloaded bytes
        const downloadedMB = (progress.downloaded / 1024 / 1024).toFixed(2);
        message = `Downloading: ${downloadedMB} MB downloaded...`;
        progressPercent = 0; // Keep progress bar at 0 for unknown size
      } else {
        message = `Downloading: ${progressPercent}%`;
      }

      importJobs[jobId] = {
        status: 'downloading',
        progress: progressPercent,
        message: message
      };
    });

    importJobs[jobId] = {
      status: 'processing',
      progress: 100,
      message: 'Processing video...'
    };

    const videoInfo = await getVideoInfo(result.localFilePath);

    const metadata = await new Promise((resolve, reject) => {
      ffmpeg.ffprobe(result.localFilePath, (err, metadata) => {
        if (err) return reject(err);
        resolve(metadata);
      });
    });

    let resolution = '';
    let bitrate = null;

    const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
    if (videoStream) {
      resolution = `${videoStream.width}x${videoStream.height}`;
    }

    if (metadata.format && metadata.format.bit_rate) {
      bitrate = Math.round(parseInt(metadata.format.bit_rate) / 1000);
    }

    const thumbnailName = path.basename(result.filename, path.extname(result.filename)) + '.jpg';
    const thumbnailRelativePath = await generateThumbnail(result.localFilePath, thumbnailName)
      .then(() => `/uploads/thumbnails/${thumbnailName}`)
      .catch(() => null);

    let format = path.extname(result.filename).toLowerCase().replace('.', '');
    if (!format) format = 'mp4';

    const videoData = {
      title: path.basename(result.originalFilename, path.extname(result.originalFilename)),
      filepath: `/uploads/videos/${result.filename}`,
      thumbnail_path: thumbnailRelativePath,
      file_size: result.fileSize,
      duration: videoInfo.duration,
      format: format,
      resolution: resolution,
      bitrate: bitrate,
      user_id: userId
    };

    const video = await Video.create(videoData);

    importJobs[jobId] = {
      status: 'complete',
      progress: 100,
      message: 'Video imported successfully',
      videoId: video.id
    };
    setTimeout(() => {
      delete importJobs[jobId];
    }, 5 * 60 * 1000);
  } catch (error) {
    console.error('Error processing Google Drive import:', error);
    importJobs[jobId] = {
      status: 'failed',
      progress: 0,
      message: error.message || 'Failed to import video'
    };
    setTimeout(() => {
      delete importJobs[jobId];
    }, 5 * 60 * 1000);
  }
}

// Batch Google Drive Import for Videos
const batchImportJobs = {};

app.post('/api/videos/import-drive-batch', isAuthenticated, [
  body('driveUrls').isArray({ min: 1 }).withMessage('At least one Google Drive URL is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const { driveUrls } = req.body;
    const { parseDriveUrl, listFilesInFolder } = require('./utils/googleDriveService');
    const user = await User.findById(req.session.userId);

    const files = [];
    for (let i = 0; i < driveUrls.length; i++) {
      let parsed;
      try {
        parsed = parseDriveUrl(driveUrls[i]);
      } catch (error) {
        return res.status(400).json({
          success: false,
          error: `Invalid Google Drive URL at position ${i + 1}: ${error.message}`
        });
      }

      if (parsed.type === 'file') {
        files.push({ index: i, link: parsed.originalUrl, fileId: parsed.id });
        continue;
      }

      try {
        const folderFiles = await listFilesInFolder(parsed.id, user?.gdrive_api_key, 'video/');
        if (folderFiles.length === 0) {
          return res.status(400).json({
            success: false,
            error: `Google Drive folder at position ${i + 1} has no files that can be imported`
          });
        }

        for (const folderFile of folderFiles) {
          files.push({
            index: i,
            link: parsed.originalUrl,
            fileId: folderFile.fileId,
            source: 'folder',
            folderId: parsed.id,
            name: folderFile.name
          });
        }
      } catch (error) {
        return res.status(400).json({
          success: false,
          error: `Failed to read Google Drive folder at position ${i + 1}: ${error.message}`
        });
      }
    }

    const batchId = uuidv4();

    // Start batch processing
    processBatchVideoImport(batchId, files, req.session.userId)
      .catch(err => console.error('Batch video import failed:', err));

    return res.json({
      success: true,
      message: 'Batch import started',
      batchId: batchId,
      totalFiles: files.length
    });
  } catch (error) {
    console.error('Error starting batch import:', error);
    res.status(500).json({ success: false, error: 'Failed to start batch import' });
  }
});

app.get('/api/videos/import-batch-status/:batchId', isAuthenticated, async (req, res) => {
  const batchId = req.params.batchId;
  if (!batchImportJobs[batchId]) {
    return res.status(404).json({ success: false, error: 'Batch import job not found' });
  }

  const job = batchImportJobs[batchId];
  const summary = {
    total: job.files.length,
    completed: job.files.filter(f => f.status === 'completed').length,
    failed: job.files.filter(f => f.status === 'failed').length,
    pending: job.files.filter(f => f.status === 'pending').length,
    processing: job.files.filter(f => f.status === 'downloading' || f.status === 'processing').length
  };

  return res.json({
    success: true,
    status: {
      batchId,
      isComplete: job.isComplete,
      isCancelled: job.isCancelled,
      files: job.files,
      summary
    }
  });
});

app.post('/api/videos/import-batch-cancel/:batchId', isAuthenticated, async (req, res) => {
  const batchId = req.params.batchId;
  if (!batchImportJobs[batchId]) {
    return res.status(404).json({ success: false, error: 'Batch import job not found' });
  }

  batchImportJobs[batchId].isCancelled = true;

  return res.json({
    success: true,
    message: 'Batch import cancelled'
  });
});

async function processBatchVideoImport(batchId, files, userId) {
  const { downloadFile } = require('./utils/googleDriveService');
  const { getVideoInfo, generateThumbnail } = require('./utils/videoProcessor');
  const ffmpeg = require('fluent-ffmpeg');

  // Initialize batch job
  batchImportJobs[batchId] = {
    isComplete: false,
    isCancelled: false,
    files: files.map(f => ({
      index: f.index,
      link: f.link,
      fileId: f.fileId,
      status: 'pending',
      progress: 0,
      message: 'Waiting...',
      error: null,
      resultId: null
    }))
  };

  // Process files sequentially
  for (let i = 0; i < files.length; i++) {
    // Check if cancelled
    if (batchImportJobs[batchId].isCancelled) {
      break;
    }

    const file = batchImportJobs[batchId].files[i];
    file.status = 'downloading';
    file.message = 'Starting download...';

    try {
      // Download file
      const result = await downloadFile(file.fileId, (progress) => {
        let progressPercent = progress.progress;
        if (progressPercent === -1 || progressPercent < 0) {
          const downloadedMB = (progress.downloaded / 1024 / 1024).toFixed(2);
          file.progress = 0;
          file.message = `Downloading: ${downloadedMB} MB downloaded...`;
        } else {
          file.progress = progressPercent;
          file.message = `Downloading: ${progressPercent}%`;
        }
      });

      file.status = 'processing';
      file.progress = 100;
      file.message = 'Processing video...';

      // Get video info
      const videoInfo = await getVideoInfo(result.localFilePath);

      // Get metadata
      const metadata = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(result.localFilePath, (err, metadata) => {
          if (err) return reject(err);
          resolve(metadata);
        });
      });

      let resolution = '';
      let bitrate = null;

      const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
      if (videoStream) {
        resolution = `${videoStream.width}x${videoStream.height}`;
      }

      if (metadata.format && metadata.format.bit_rate) {
        bitrate = Math.round(parseInt(metadata.format.bit_rate) / 1000);
      }

      // Generate thumbnail
      const thumbnailName = path.basename(result.filename, path.extname(result.filename)) + '.jpg';
      const thumbnailRelativePath = await generateThumbnail(result.localFilePath, thumbnailName)
        .then(() => `/uploads/thumbnails/${thumbnailName}`)
        .catch(() => null);

      let format = path.extname(result.filename).toLowerCase().replace('.', '');
      if (!format) format = 'mp4';

      // Create video record
      const videoData = {
        title: path.basename(result.originalFilename, path.extname(result.originalFilename)),
        filepath: `/uploads/videos/${result.filename}`,
        thumbnail_path: thumbnailRelativePath,
        file_size: result.fileSize,
        duration: videoInfo.duration,
        format: format,
        resolution: resolution,
        bitrate: bitrate,
        user_id: userId
      };

      const video = await Video.create(videoData);

      file.status = 'completed';
      file.progress = 100;
      file.message = 'Video imported successfully';
      file.resultId = video.id;

    } catch (error) {
      console.error(`Error importing file ${i}:`, error);
      file.status = 'failed';
      file.progress = 0;
      file.message = error.message || 'Import failed';
      file.error = error.message || 'Import failed';
    }
  }

  batchImportJobs[batchId].isComplete = true;

  // Clean up after 10 minutes
  setTimeout(() => {
    delete batchImportJobs[batchId];
  }, 10 * 60 * 1000);
}

app.get('/api/stream/videos', isAuthenticated, async (req, res) => {
  try {
    const videos = await Video.findAll(req.session.userId);
    videos.forEach((video) => {
      const thumbnailDiskPath = video.thumbnail_path
        ? path.join(__dirname, 'public', video.thumbnail_path)
        : null;
      const needsThumbnail = !video.thumbnail_path || (thumbnailDiskPath && !fs.existsSync(thumbnailDiskPath));
      const needsDuration = !video.duration || video.duration === 0;
      const needsMetadata = needsDuration || needsThumbnail || !video.resolution || !video.bitrate || !video.fps;
      if (needsMetadata) {
        queueVideoMetadataRefresh(req.app, video);
      }
    });
    const formattedVideos = videos.map(video => {
      const duration = video.duration ? Math.floor(video.duration) : 0;
      const minutes = Math.floor(duration / 60);
      const seconds = Math.floor(duration % 60);
      const formattedDuration = `${minutes}:${seconds.toString().padStart(2, '0')}`;
      return {
        id: video.id,
        name: video.title,
        thumbnail: video.thumbnail_path,
        resolution: video.resolution || '1280x720',
        duration: formattedDuration,
        url: `/stream/${video.id}`,
        type: 'video'
      };
    });
    res.json(formattedVideos);
  } catch (error) {
    console.error('Error fetching videos for stream:', error);
    res.status(500).json({ error: 'Failed to load videos' });
  }
});

app.get('/api/stream/content', isAuthenticated, async (req, res) => {
  try {
    const videos = await Video.findAll(req.session.userId);
    videos.forEach((video) => {
      const thumbnailDiskPath = video.thumbnail_path
        ? path.join(__dirname, 'public', video.thumbnail_path)
        : null;
      const needsThumbnail = !video.thumbnail_path || (thumbnailDiskPath && !fs.existsSync(thumbnailDiskPath));
      const needsDuration = !video.duration || video.duration === 0;
      const needsMetadata = needsDuration || needsThumbnail || !video.resolution || !video.bitrate || !video.fps;
      if (needsMetadata) {
        queueVideoMetadataRefresh(req.app, video);
      }
    });
    const formattedVideos = videos.map(video => {
      const duration = video.duration ? Math.floor(video.duration) : 0;
      const minutes = Math.floor(duration / 60);
      const seconds = Math.floor(duration % 60);
      const formattedDuration = `${minutes}:${seconds.toString().padStart(2, '0')}`;
      return {
        id: video.id,
        name: video.title,
        title: video.title,
        thumbnail: video.thumbnail_path,
        resolution: video.resolution || '1280x720',
        duration: formattedDuration,
        url: `/stream/${video.id}`,
        type: 'video',
        folder_name: (video.folder_name || '').trim() || null
      };
    });

    // Exclude playlist entries from formattedVideos to prevent duplicate listing with formattedPlaylists
    const nonPlaylistVideos = formattedVideos.filter(v => {
      const orig = videos.find(o => o.id === v.id);
      return orig?.format !== 'playlist';
    });

    const playlists = await Playlist.findAll(req.session.userId);
    // Only video-only and video+audio playlists appear in video selector
    const videoPlaylists = playlists.filter(p => Number(p.video_count || 0) > 0);
    const formattedPlaylists = videoPlaylists.map(playlist => {
      let durationLabel = '0 items';
      const vCount = Number(playlist.video_count || 0);
      const aCount = Number(playlist.audio_count || 0);
      if (vCount > 0 && aCount > 0) durationLabel = `${vCount} vids, ${aCount} auds`;
      else if (vCount > 0) durationLabel = `${vCount} ${vCount === 1 ? 'video' : 'videos'}`;
      else if (aCount > 0) durationLabel = `${aCount} ${aCount === 1 ? 'audio' : 'audios'}`;

      return {
        id: playlist.id,
        name: playlist.name,
        thumbnail: '/images/playlist-thumbnail.svg',
        resolution: 'Playlist',
        duration: durationLabel,
        url: `/playlist/${playlist.id}`,
        type: 'playlist',
        description: playlist.description,
        is_shuffle: playlist.is_shuffle
      };
    });

    const allContent = [...formattedPlaylists, ...nonPlaylistVideos];

    res.json(allContent);
  } catch (error) {
    console.error('Error fetching content for stream:', error);
    res.status(500).json({ error: 'Failed to load content' });
  }
});

// API endpoint for fetching audio list for stream modal

// API endpoint for available visualizer types and color schemes
app.get('/api/render/visualizer-types', isAuthenticated, (req, res) => {
  try {
    const { getVisualizerTypes, getColorSchemes } = require('./utils/visualizerEngine');
    res.json({
      success: true,
      types: getVisualizerTypes(),
      colors: getColorSchemes()
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function resolveMediaDiskPath(filepath) {
  if (!filepath) return '';
  if (path.isAbsolute(filepath) && fs.existsSync(filepath)) return filepath;

  const normalized = String(filepath).replace(/^[\\\/]+/, '').replace(/\\/g, '/');
  const cleanNoPublic = normalized.replace(/^public\//, '');

  const candidates = [
    path.join(__dirname, normalized),
    path.join(__dirname, 'public', cleanNoPublic),
    path.join(__dirname, 'public', normalized),
    path.join(__dirname, cleanNoPublic),
    path.join(__dirname, '..', normalized),
    path.join(__dirname, '..', 'public', cleanNoPublic),
    path.join(__dirname, '..', 'streamflowcustom', 'public', cleanNoPublic),
    path.join(__dirname, '..', 'streamflowcustom', cleanNoPublic)
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return path.join(__dirname, 'public', cleanNoPublic);
}

app.post('/api/render/jobs', isAuthenticated, async (req, res) => {
  try {
    const { 
      title, 
      videoIds, 
      audioIds, 
      targetDurationSeconds, 
      durationHours, 
      durationMinutes, 
      targetAccountId, 
      autoUploadToYoutube, 
      scheduledUploadAt, 
      visualizerPreset, 
      followAudioDuration,
      muteVideoAudio,
      advancedAudio,
      watermark,
      overlayVideo,
      visualizerSettings
    } = req.body;
    
    if (!Array.isArray(videoIds) || videoIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Pilih minimal 1 video untuk render' });
    }
    const computedSeconds = (parseInt(durationHours || 0, 10) * 3600) + (parseInt(durationMinutes || 0, 10) * 60);
    const parsedTarget = parseInt(targetDurationSeconds, 10);
    const target = Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : Math.max(0, computedSeconds || 0);

    // Allow single-file video render (with embedded audio) even when no separate audioIds are selected
    const effectiveFollowAudio = !!followAudioDuration;
    if (!effectiveFollowAudio && target <= 0 && (!Array.isArray(videoIds) || videoIds.length === 0)) {
      return res.status(400).json({ success: false, message: 'Durasi render harus lebih dari 0 detik atau aktifkan Follow Audio Duration' });
    }

    const currentUserId = req.session.userId;
    let isUserAdmin = false;
    try {
      const currentUser = currentUserId ? await User.findById(currentUserId) : null;
      isUserAdmin = currentUser && currentUser.user_role === 'admin';
    } catch (err) {
      console.warn('[RenderJob] Error checking user role:', err.message);
    }

    const videos = await Promise.all(videoIds.map((id) => Video.findById(id)));
    const audios = await Promise.all((audioIds || []).map((id) => Audio.findById(id)));

    // Admin can render any media; regular users can render their own or unassigned/sample media
    const safeVideos = videos.filter((v) => {
      if (!v) return false;
      if (isUserAdmin) return true;
      if (!v.user_id) return true;
      return String(v.user_id) === String(currentUserId);
    });

    const safeAudios = audios.filter((a) => {
      if (!a) return false;
      if (isUserAdmin) return true;
      if (!a.user_id) return true;
      return String(a.user_id) === String(currentUserId);
    });

    if (safeVideos.length === 0) {
      return res.status(404).json({ success: false, message: 'Video yang dipilih tidak ditemukan atau tidak memiliki akses' });
    }

    const job = await RenderJob.create({
      user_id: currentUserId ? String(currentUserId) : 'admin',
      title: title || `Render ${new Date().toISOString()}`,
      target_duration_seconds: target,
      video_ids: safeVideos.map((v) => v.id),
      audio_ids: safeAudios.map((a) => a.id),
      target_account_id: targetAccountId ? targetAccountId : null,
      auto_upload: autoUploadToYoutube ? 1 : 0,
      scheduled_upload_at: scheduledUploadAt || null,
      visualizer_preset: visualizerPreset || 'none',
      follow_audio_duration: !!followAudioDuration,
      status: 'queued',
      progress: 0
    });

    // Instant pass-through for single ready-to-upload file (no separate audio, no mute, no visualizer/overlay)
    const canCheckInstant = (
      safeVideos.length === 1 &&
      safeAudios.length === 0 &&
      !muteVideoAudio &&
      (!visualizerPreset || visualizerPreset === 'none') &&
      !watermark &&
      !overlayVideo &&
      (!advancedAudio || !advancedAudio.enableDualAudio)
    );
    if (canCheckInstant) {
      const srcPath = resolveMediaDiskPath(safeVideos[0].filepath);
      if (srcPath && fs.existsSync(srcPath)) {
        const meta = await ffprobeAsync(srcPath).catch(() => null);
        const srcDur = Math.ceil(Number(meta?.format?.duration || 0));
        const isInstantReady = (followAudioDuration || target <= 0 || (srcDur > 0 && Math.abs(target - srcDur) <= 2));
        if (isInstantReady) {
          const ext = path.extname(srcPath) || '.mp4';
          const outputName = `render-${job.id}${ext}`;
          const outputPath = path.join(__dirname, 'public', 'uploads', 'videos', outputName);
          fs.mkdirSync(path.dirname(outputPath), { recursive: true });
          try {
            fs.linkSync(srcPath, outputPath);
          } catch (_) {
            fs.copyFileSync(srcPath, outputPath);
          }
          await RenderJob.update(job.id, {
            status: 'completed',
            progress: 100,
            output_path: `/uploads/videos/${outputName}`,
            target_duration_seconds: srcDur > 0 ? srcDur : target,
            elapsed_seconds: 0
          });
          console.log(`[RenderJob ${job.id}] ⚡ Instant single-file pass-through completed: ${outputName}`);
          return res.json({ success: true, jobId: job.id, instant: true });
        }
      }
    }

    setImmediate(async () => {
      try {
        await RenderJob.update(job.id, { status: 'processing', progress: 5 });
        const outputName = `render-${job.id}.mp4`;
        const outputPath = path.join(__dirname, 'public', 'uploads', 'videos', outputName);
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });

        const videoPaths = safeVideos.map((v) => resolveMediaDiskPath(v.filepath)).filter(Boolean);
        const audioPaths = safeAudios.map((a) => resolveMediaDiskPath(a.filepath)).filter(Boolean);

        const missingVideos = videoPaths.filter(p => !fs.existsSync(p));
        if (missingVideos.length > 0) {
          throw new Error(`File video tidak ditemukan di storage: ${missingVideos.map(p => path.basename(p)).join(', ')}`);
        }
        const missingAudios = audioPaths.filter(p => !fs.existsSync(p));
        if (missingAudios.length > 0) {
          throw new Error(`File audio tidak ditemukan di storage: ${missingAudios.map(p => path.basename(p)).join(', ')}`);
        }

        // Track progress with timestamps for ETA calculation
        const renderStartTime = Date.now();
        let lastProgressUpdate = 0;

        await renderLoopVideo({
          videoPaths,
          audioPaths,
          outputPath,
          targetDurationSeconds: target,
          visualizerPreset: visualizerPreset || 'none',
          followAudioDuration: !!followAudioDuration,
          muteVideoAudio: !!muteVideoAudio,
          advancedAudio: advancedAudio || {},
          watermark: watermark || null,
          overlayVideo: overlayVideo || null,
          visualizerSettings: visualizerSettings || null,
          onProgress: async (progressPercent) => {
            const now = Date.now();
            const pct = Number.isFinite(progressPercent) ? Math.max(5, Math.min(99, progressPercent)) : 5;
            // Throttle DB updates to max once per second and only if progress changed
            if (pct > lastProgressUpdate && (now - renderStartTime > 500)) {
              lastProgressUpdate = pct;
              const elapsedSeconds = Math.round((now - renderStartTime) / 1000);
              await RenderJob.update(job.id, { progress: pct, elapsed_seconds: elapsedSeconds }).catch(() => {});
            }
          }
        });

        const baseUpdate = { status: 'completed', progress: 100, output_path: `/uploads/videos/${outputName}` };
        if (autoUploadToYoutube && targetAccountId) {
          const account = await YouTubeCredentials.findById(targetAccountId);
          if (account && (isUserAdmin || String(account.userId) === String(currentUserId))) {
            const doUpload = async () => {
              const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);
              const uploadResult = await youtubeService.uploadRegularVideo(accessToken, {
                title: title || `Render ${new Date().toISOString()}`,
                description: `Uploaded automatically from Render Jobs (visualizer: ${visualizerPreset || 'none'})`,
                filePath: outputPath,
                privacyStatus: 'unlisted'
              });
              await RenderJob.update(job.id, { youtube_video_id: uploadResult?.id || null });
            };
            if (scheduledUploadAt && new Date(scheduledUploadAt).getTime() > Date.now()) {
              const delayMs = new Date(scheduledUploadAt).getTime() - Date.now();
              setTimeout(() => doUpload().catch(err => console.error('Scheduled upload failed:', err.message)), delayMs);
            } else {
              await doUpload();
            }
          }
        }
        await RenderJob.update(job.id, baseUpdate);
      } catch (e) {
        console.error(`[RenderJob ${job.id}] Error:`, e);
        const errDetail = e.ffmpegStderr ? ` (${e.ffmpegStderr.slice(-250).trim()})` : '';
        await RenderJob.update(job.id, { status: 'failed', error_message: `${e.message}${errDetail}` });
      }
    });

    return res.json({ success: true, jobId: job.id });
  } catch (error) {
    console.error('Error creating render job:', error);
    return res.status(500).json({ 
      success: false, 
      message: error.message || 'Gagal membuat render job',
      error: error.message 
    });
  }
});

// Schedule render job endpoint
app.post('/api/render/jobs/schedule', isAuthenticated, async (req, res) => {
  try {
    const { scheduledAt, ...renderData } = req.body;
    
    if (!scheduledAt) {
      return res.status(400).json({ success: false, message: 'scheduledAt is required' });
    }
    
    const scheduledTime = new Date(scheduledAt);
    const now = new Date();
    
    if (scheduledTime <= now) {
      return res.status(400).json({ success: false, message: 'Scheduled time must be in the future' });
    }
    
    // Validate render data
    if (!Array.isArray(renderData.videoIds) || renderData.videoIds.length === 0) {
      return res.status(400).json({ success: false, message: 'videoIds wajib diisi minimal 1' });
    }
    
    // Calculate delay in milliseconds
    const delayMs = scheduledTime.getTime() - now.getTime();
    
    // Store scheduled job info
    const jobInfo = {
      ...renderData,
      scheduledAt: scheduledAt,
      userId: req.session.userId
    };
    
    // Schedule the render job
    setTimeout(async () => {
      try {
        console.log(`[Schedule] Executing scheduled render job at ${new Date().toISOString()}`);
        
        // Create the render job
        const { 
          title, 
          videoIds, 
          audioIds, 
          targetDurationSeconds, 
          durationHours, 
          durationMinutes, 
          targetAccountId, 
          autoUploadToYoutube, 
          followAudioDuration,
          muteVideoAudio
        } = jobInfo;
        
        const computedSeconds = (parseInt(durationHours || 0, 10) * 3600) + (parseInt(durationMinutes || 0, 10) * 60);
        const parsedTarget = parseInt(targetDurationSeconds, 10);
        const target = Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : Math.max(0, computedSeconds || 0);
        
        const videos = await Promise.all(videoIds.map((id) => Video.findById(id)));
        const audios = await Promise.all((audioIds || []).map((id) => Audio.findById(id)));
        
        const currentUserId = jobInfo.userId;
        let isUserAdmin = false;
        try {
          const currentUser = currentUserId ? await User.findById(currentUserId) : null;
          isUserAdmin = currentUser && currentUser.user_role === 'admin';
        } catch (err) {
          console.warn('[Schedule] Error checking user role:', err.message);
        }

        const safeVideos = videos.filter((v) => {
          if (!v) return false;
          if (isUserAdmin) return true;
          if (!v.user_id) return true;
          return String(v.user_id) === String(currentUserId);
        });

        const safeAudios = audios.filter((a) => {
          if (!a) return false;
          if (isUserAdmin) return true;
          if (!a.user_id) return true;
          return String(a.user_id) === String(currentUserId);
        });
        
        if (safeVideos.length === 0) {
          console.error('[Schedule] No valid videos found for scheduled job');
          return;
        }
        
        const job = await RenderJob.create({
          user_id: currentUserId ? String(currentUserId) : 'admin',
          title: title || `Scheduled Render ${new Date().toISOString()}`,
          target_duration_seconds: target,
          video_ids: safeVideos.map((v) => v.id),
          audio_ids: safeAudios.map((a) => a.id),
          target_account_id: targetAccountId ? targetAccountId : null,
          auto_upload: autoUploadToYoutube ? 1 : 0,
          follow_audio_duration: !!followAudioDuration,
          status: 'queued',
          progress: 0
        });
        
        console.log(`[Schedule] Created render job ${job.id} from scheduled task`);
        
        // Process the job immediately
        setImmediate(async () => {
          try {
            await RenderJob.update(job.id, { status: 'processing', progress: 10 });
            const outputName = `render-${job.id}.mp4`;
            const outputPath = path.join(__dirname, 'public', 'uploads', 'videos', outputName);
            fs.mkdirSync(path.dirname(outputPath), { recursive: true });

            const videoPaths = safeVideos.map((v) => resolveMediaDiskPath(v.filepath));
            const audioPaths = safeAudios.map((a) => resolveMediaDiskPath(a.filepath));

            const missingVideos = videoPaths.filter(p => !fs.existsSync(p));
            if (missingVideos.length > 0) {
              throw new Error(`File video tidak ditemukan di storage: ${missingVideos.map(p => path.basename(p)).join(', ')}`);
            }
            const missingAudios = audioPaths.filter(p => !fs.existsSync(p));
            if (missingAudios.length > 0) {
              throw new Error(`File audio tidak ditemukan di storage: ${missingAudios.map(p => path.basename(p)).join(', ')}`);
            }
            
            await renderLoopVideo({
              videoPaths,
              audioPaths,
              outputPath,
              targetDurationSeconds: target,
              visualizerPreset: 'none',
              followAudioDuration: !!followAudioDuration,
              muteVideoAudio: !!muteVideoAudio,
              onProgress: async (progressPercent) => {
                if (Number.isFinite(progressPercent) && progressPercent > 10) {
                  await RenderJob.update(job.id, { progress: progressPercent });
                }
              }
            });
            
            await RenderJob.update(job.id, { 
              status: 'completed', 
              progress: 100, 
              output_path: `/uploads/videos/${outputName}` 
            });
            
            console.log(`[Schedule] Completed scheduled render job ${job.id}`);
          } catch (e) {
            console.error(`[Schedule] Failed to process job ${job.id}:`, e.message);
            const errDetail = e.ffmpegStderr ? ` (${e.ffmpegStderr.slice(-250).trim()})` : '';
            await RenderJob.update(job.id, { status: 'failed', error_message: `${e.message}${errDetail}` });
          }
        });
        
      } catch (error) {
        console.error('[Schedule] Error executing scheduled job:', error);
      }
    }, delayMs);
    
    console.log(`[Schedule] Scheduled render job for ${scheduledTime.toISOString()} (in ${Math.round(delayMs / 1000)}s)`);
    
    return res.json({ 
      success: true, 
      message: 'Render job scheduled successfully',
      scheduledAt: scheduledAt,
      delaySeconds: Math.round(delayMs / 1000)
    });
    
  } catch (error) {
    console.error('Error scheduling render job:', error);
    return res.status(500).json({ success: false, message: 'Failed to schedule render job' });
  }
});

app.get('/api/render/jobs', isAuthenticated, async (req, res) => {
  try {
    const currentUserId = req.session.userId;
    let isUserAdmin = false;
    try {
      const currentUser = currentUserId ? await User.findById(currentUserId) : null;
      isUserAdmin = currentUser && currentUser.user_role === 'admin';
    } catch (err) {
      console.warn('[RenderJob] Error checking user role:', err.message);
    }

    let jobs;
    if (isUserAdmin) {
      jobs = await new Promise((resolve, reject) => {
        db.all('SELECT * FROM render_jobs ORDER BY created_at DESC', [], (err, rows) => {
          if (err) return reject(err);
          resolve(rows || []);
        });
      });
    } else {
      jobs = await RenderJob.findAllByUser(currentUserId);
    }
    return res.json({ success: true, jobs });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Gagal mengambil job' });
  }
});

app.post('/api/render/jobs/:id/retry', isAuthenticated, async (req, res) => {
  try {
    const original = await RenderJob.findById(req.params.id);
    const currentUserId = req.session.userId;
    let isUserAdmin = false;
    try {
      const currentUser = currentUserId ? await User.findById(currentUserId) : null;
      isUserAdmin = currentUser && currentUser.user_role === 'admin';
    } catch (err) {
      console.warn('[RenderJob] Error checking user role:', err.message);
    }

    if (!original || (!isUserAdmin && String(original.user_id) !== String(currentUserId))) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }

    const videoIds = JSON.parse(original.video_ids || '[]');
    const audioIds = JSON.parse(original.audio_ids || '[]');

    const retryJob = await RenderJob.create({
      user_id: currentUserId ? String(currentUserId) : 'admin',
      title: `${original.title || 'Render'} (retry)`,
      target_duration_seconds: original.target_duration_seconds,
      video_ids: videoIds,
      audio_ids: audioIds,
      target_account_id: original.target_account_id || null,
      auto_upload: original.auto_upload || 0,
      follow_audio_duration: original.follow_audio_duration || 0,
      status: 'queued',
      progress: 0
    });

    setImmediate(async () => {
      try {
        const videos = await Promise.all(videoIds.map((id) => Video.findById(id)));
        const audios = await Promise.all(audioIds.map((id) => Audio.findById(id)));
        const safeVideos = videos.filter((v) => {
          if (!v) return false;
          if (isUserAdmin) return true;
          if (!v.user_id) return true;
          return String(v.user_id) === String(currentUserId);
        });
        const safeAudios = audios.filter((a) => {
          if (!a) return false;
          if (isUserAdmin) return true;
          if (!a.user_id) return true;
          return String(a.user_id) === String(currentUserId);
        });

        await RenderJob.update(retryJob.id, { status: 'processing', progress: 10 });

        const outputName = `render-${retryJob.id}.mp4`;
        const outputPath = path.join(__dirname, 'public', 'uploads', 'videos', outputName);
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });

        const videoPaths = safeVideos.map((v) => resolveMediaDiskPath(v.filepath)).filter(Boolean);
        const audioPaths = safeAudios.map((a) => resolveMediaDiskPath(a.filepath)).filter(Boolean);

        const missingVideos = videoPaths.filter(p => !fs.existsSync(p));
        if (missingVideos.length > 0) {
          throw new Error(`File video tidak ditemukan di storage: ${missingVideos.map(p => path.basename(p)).join(', ')}`);
        }
        const missingAudios = audioPaths.filter(p => !fs.existsSync(p));
        if (missingAudios.length > 0) {
          throw new Error(`File audio tidak ditemukan di storage: ${missingAudios.map(p => path.basename(p)).join(', ')}`);
        }

          await renderLoopVideo({
            videoPaths,
            audioPaths,
            outputPath,
            targetDurationSeconds: original.target_duration_seconds,
            visualizerPreset: original.visualizer_preset || 'none',
            followAudioDuration: !!original.follow_audio_duration,
            muteVideoAudio: false,
            onProgress: async (progressPercent) => {
              if (Number.isFinite(progressPercent) && progressPercent > 10) {
                await RenderJob.update(retryJob.id, { progress: progressPercent });
              }
            }
          });

        const retryUpdate = { status: 'completed', progress: 100, output_path: `/uploads/videos/${outputName}` };
        if (original.auto_upload && original.target_account_id) {
          const account = await YouTubeCredentials.findById(original.target_account_id);
          if (account && account.userId === currentUserId) {
            const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);
            const uploadResult = await youtubeService.uploadRegularVideo(accessToken, {
              title: `${original.title || 'Render'} (retry)`,
              description: 'Uploaded automatically from Render Jobs',
              filePath: outputPath,
              privacyStatus: 'unlisted'
            });
            retryUpdate.youtube_video_id = uploadResult?.id || null;
          }
        }
        await RenderJob.update(retryJob.id, retryUpdate);
      } catch (e) {
        console.error(`[RetryRenderJob ${retryJob.id}] Error:`, e);
        const errDetail = e.ffmpegStderr ? ` (${e.ffmpegStderr.slice(-250).trim()})` : '';
        await RenderJob.update(retryJob.id, { status: 'failed', error_message: `${e.message}${errDetail}` });
      }
    });

    return res.json({ success: true, jobId: retryJob.id });
  } catch (error) {
    console.error('Retry render job error:', error);
    return res.status(500).json({ success: false, message: 'Gagal retry job' });
  }
});

app.post('/api/render/jobs/:id/save-to-gallery', isAuthenticated, async (req, res) => {
  try {
    const job = await RenderJob.findById(req.params.id);
    const currentUserId = req.session.userId;
    if (!job || job.user_id !== currentUserId) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }
    if (!job.output_path) {
      return res.status(400).json({ success: false, message: 'Output render belum tersedia' });
    }

    // Check if already registered in videos table for this user
    const existingVideos = await Video.findAll(currentUserId);
    const alreadySaved = existingVideos.find(v => v.filepath === job.output_path);
    if (alreadySaved) {
      return res.json({
        success: true,
        alreadySaved: true,
        video: alreadySaved,
        message: 'Video sudah tersimpan di Galeri Media'
      });
    }

    const fullPath = path.join(__dirname, 'public', job.output_path);
    let fileSize = 0;
    let durationSec = parseInt(job.target_duration_seconds || 0, 10);
    try {
      const stats = fs.statSync(fullPath);
      fileSize = stats.size;
    } catch (_) {}

    try {
      const info = await getVideoInfo(fullPath);
      if (info && info.duration) durationSec = Math.round(info.duration);
    } catch (_) {}

    const hrs = Math.floor(durationSec / 3600);
    const mins = Math.floor((durationSec % 3600) / 60);
    const secs = Math.floor(durationSec % 60);
    let durationStr = '';
    if (hrs > 0) {
      durationStr = `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    } else {
      durationStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    let thumbnailRelative = null;
    try {
      const thumbName = `thumb-render-${job.id}-${Date.now()}.jpg`;
      await generateThumbnail(fullPath, thumbName);
      thumbnailRelative = `/uploads/thumbnails/${thumbName}`;
    } catch (thumbErr) {
      console.warn('[Thumbnail] Could not generate thumbnail for render job:', thumbErr.message);
    }

    const video = await Video.create({
      title: job.title || `Render ${job.id}`,
      filepath: job.output_path,
      thumbnail_path: thumbnailRelative,
      file_size: fileSize,
      duration: durationStr,
      format: 'mp4',
      resolution: '1920x1080',
      user_id: currentUserId
    });

    return res.json({
      success: true,
      alreadySaved: false,
      video,
      message: 'Video berhasil disimpan ke Galeri Media!'
    });
  } catch (error) {
    console.error('Save render job to gallery error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Gagal menyimpan ke galeri' });
  }
});

global.renderUploadProgress = global.renderUploadProgress || new Map();

app.get('/api/render/jobs/:id/upload-progress', isAuthenticated, async (req, res) => {
  try {
    const job = await RenderJob.findById(req.params.id);
    if (!job || String(job.user_id) !== String(req.session.userId)) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }
    const progress = global.renderUploadProgress.get(String(job.id)) || null;
    return res.json({ success: true, progress });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

app.post('/api/render/jobs/:id/upload', isAuthenticated, thumbnailUpload.single('thumbnail'), async (req, res) => {
  try {
    const job = await RenderJob.findById(req.params.id);
    if (!job || String(job.user_id) !== String(req.session.userId)) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }
    if (!job.output_path) {
      return res.status(400).json({ success: false, message: 'Output render belum tersedia' });
    }

    const existingUpload = global.renderUploadProgress.get(String(job.id));
    if (existingUpload && existingUpload.status === 'uploading') {
      return res.json({
        success: true,
        startedInBackground: true,
        jobId: job.id,
        totalBytes: existingUpload.totalBytes || 0
      });
    }

    const { targetAccountId, title, description, tags, categoryId, privacyStatus, alteredContent, publishAt, madeForKids } = req.body;
    const accountId = targetAccountId || job.target_account_id;
    if (!accountId) {
      return res.status(400).json({ success: false, message: 'Pilih channel target terlebih dahulu' });
    }

    const account = await YouTubeCredentials.findById(accountId);
    if (!account || String(account.userId) !== String(req.session.userId)) {
      return res.status(403).json({ success: false, message: 'Akun YouTube tidak valid' });
    }

    const videoFilePath = path.join(__dirname, 'public', job.output_path);
    if (!fs.existsSync(videoFilePath)) {
      return res.status(404).json({ success: false, message: 'File video hasil render tidak ditemukan di server' });
    }
    const totalBytes = fs.statSync(videoFilePath).size;

    const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);
    
    // Parse tags safely
    let parsedTags = [];
    if (Array.isArray(tags)) {
      parsedTags = tags;
    } else if (typeof tags === 'string') {
      try {
        const jsonTags = JSON.parse(tags);
        parsedTags = Array.isArray(jsonTags) ? jsonTags : tags.split(',').map(t => t.trim()).filter(Boolean);
      } catch (_) {
        parsedTags = tags.split(',').map(t => t.trim()).filter(Boolean);
      }
    }

    const isAlteredContent = alteredContent === true || alteredContent === 'true' || alteredContent === '1' || alteredContent === 1;
    const isMadeForKids = madeForKids === true || madeForKids === 'true' || madeForKids === '1' || madeForKids === 1;

    // Build upload options with custom metadata from user
    const uploadOptions = {
      title: title || job.title || `Render ${job.id}`,
      description: description || 'Uploaded from Render Jobs',
      filePath: videoFilePath,
      privacyStatus: privacyStatus || 'unlisted',
      tags: parsedTags,
      categoryId: categoryId || '22',
      madeForKids: isMadeForKids,
      alteredContent: isAlteredContent,
      publishAt: publishAt || null,
      thumbnailBuffer: req.file ? req.file.buffer : null,
      thumbnailMimeType: req.file ? req.file.mimetype : 'image/jpeg'
    };

    const uploadKey = String(job.id);
    const uploadStartedAt = Date.now();
    global.renderUploadProgress.set(uploadKey, {
      status: 'uploading',
      percent: 1,
      bytesUploaded: 0,
      totalBytes,
      speedMBps: 0,
      etaSeconds: null,
      startedAt: uploadStartedAt,
      youtubeVideoId: null,
      error: null
    });

    // Run upload in background so HTTP request never times out (Cloudflare/Nginx 524/504)
    setImmediate(async () => {
      try {
        const uploadResult = await youtubeService.uploadRegularVideo(accessToken, {
          ...uploadOptions,
          onUploadProgress: ({ bytesUploaded, totalBytes: total }) => {
            const denom = total || totalBytes || 1;
            const rawPct = Math.min(95, Math.max(1, Math.round((bytesUploaded / denom) * 95)));
            const elapsedSec = Math.max(0.5, (Date.now() - uploadStartedAt) / 1000);
            const speedBytesPerSec = bytesUploaded / elapsedSec;
            const speedMBps = Number((speedBytesPerSec / (1024 * 1024)).toFixed(2));
            const remainingBytes = Math.max(0, denom - bytesUploaded);
            const etaSeconds = speedBytesPerSec > 0 ? Math.round(remainingBytes / speedBytesPerSec) : null;

            global.renderUploadProgress.set(uploadKey, {
              status: bytesUploaded >= denom ? 'finalizing' : 'uploading',
              percent: rawPct,
              bytesUploaded,
              totalBytes: denom,
              speedMBps,
              etaSeconds,
              startedAt: uploadStartedAt,
              youtubeVideoId: null,
              error: null
            });
          }
        });

        await RenderJob.update(job.id, { youtube_video_id: uploadResult?.id || null, target_account_id: accountId, auto_upload: 0 });
        global.renderUploadProgress.set(uploadKey, {
          status: 'completed',
          percent: 100,
          bytesUploaded: totalBytes,
          totalBytes,
          speedMBps: 0,
          etaSeconds: 0,
          startedAt: uploadStartedAt,
          youtubeVideoId: uploadResult?.id || null,
          thumbnailUploaded: uploadResult?.thumbnailUploaded !== false,
          thumbnailWarning: uploadResult?.thumbnailWarning || null,
          error: null
        });
      } catch (bgErr) {
        console.error('Background upload render job error:', bgErr);
        global.renderUploadProgress.set(uploadKey, {
          status: 'failed',
          percent: 0,
          bytesUploaded: 0,
          totalBytes,
          speedMBps: 0,
          etaSeconds: null,
          startedAt: uploadStartedAt,
          youtubeVideoId: null,
          error: bgErr.message || 'Gagal upload ke YouTube'
        });
      }
    });

    return res.json({
      success: true,
      startedInBackground: true,
      jobId: job.id,
      totalBytes
    });
  } catch (error) {
    console.error('Manual upload render job error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Gagal upload ke YouTube' });
  }
});

// Loop video endpoint - Fast copy mode
app.post('/api/render/jobs/:id/loop', isAuthenticated, async (req, res) => {
  try {
    const { loopCount, targetAccountId } = req.body;
    
    // Validate loop count
    if (!loopCount || loopCount < 2 || loopCount > 100) {
      return res.status(400).json({ success: false, message: 'Loop count must be between 2-100' });
    }
    
    // Get original job
    const originalJob = await RenderJob.findById(req.params.id);
    if (!originalJob || originalJob.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }
    
    if (!originalJob.output_path) {
      return res.status(400).json({ success: false, message: 'Output render belum tersedia' });
    }
    
    // Create new job for looped video
    const newJob = await RenderJob.create({
      user_id: req.session.userId,
      title: `${originalJob.title} (${loopCount}x Loop)`,
      target_duration_seconds: originalJob.target_duration_seconds * loopCount,
      video_ids: originalJob.video_ids,
      audio_ids: originalJob.audio_ids,
      target_account_id: targetAccountId || null,
      auto_upload: targetAccountId ? 1 : 0,
      status: 'queued',
      progress: 0
    });
    
    // Process loop in background
    setImmediate(async () => {
      const { loopVideoFast } = require('./utils/renderProcessor');
      
      try {
        await RenderJob.update(newJob.id, { status: 'processing', progress: 10 });
        
        const inputPath = path.join(__dirname, 'public', originalJob.output_path);
        const outputName = `render-${newJob.id}-loop${loopCount}x.mp4`;
        const outputPath = path.join(__dirname, 'public', 'uploads', 'videos', outputName);
        
        let lastLoopPct = 10;
        let lastLoopUpdateAt = 0;
        await loopVideoFast({
          inputPath,
          outputPath,
          loopCount,
          onProgress: async (progressPercent) => {
            const now = Date.now();
            const pct = Number.isFinite(progressPercent) ? Math.min(99, Math.round(progressPercent)) : 10;
            if (pct > lastLoopPct && (now - lastLoopUpdateAt >= 600 || pct >= 98)) {
              lastLoopPct = pct;
              lastLoopUpdateAt = now;
              await RenderJob.update(newJob.id, { progress: pct }).catch(() => {});
            }
          }
        });
        
        const baseUpdate = { 
          status: 'completed', 
          progress: 100, 
          output_path: `/uploads/videos/${outputName}` 
        };
        
        // Auto-upload if target account specified
        if (targetAccountId) {
          const account = await YouTubeCredentials.findById(targetAccountId);
          if (account && account.userId === req.session.userId) {
            try {
              const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);
              const uploadResult = await youtubeService.uploadRegularVideo(accessToken, {
                title: `${originalJob.title} (${loopCount}x Loop)`,
                description: `Looped ${loopCount}x from original render`,
                filePath: outputPath,
                privacyStatus: 'unlisted'
              });
              await RenderJob.update(newJob.id, { youtube_video_id: uploadResult?.id || null });
            } catch (uploadErr) {
              console.error('Auto-upload after loop failed:', uploadErr.message);
            }
          }
        }
        
        await RenderJob.update(newJob.id, baseUpdate);
        
        // AUTO-DELETE original video file AND job after loop completed
        console.log('[LOOP] Auto-deleting original video file:', inputPath);
        try {
          if (fs.existsSync(inputPath)) {
            fs.unlinkSync(inputPath);
            console.log('[LOOP] Original video file deleted ✓');
          }
          
          // Delete original job from database (no trace left)
          await RenderJob.delete(originalJob.id);
          console.log('[LOOP] Original job deleted from database ✓');
        } catch (deleteErr) {
          console.error('[LOOP] Failed to delete original video/job:', deleteErr.message);
        }
      } catch (e) {
        console.error('Loop processing error:', e);
        await RenderJob.update(newJob.id, { status: 'failed', error_message: e.message });
      }
    });
    
    return res.json({ success: true, jobId: newJob.id });
  } catch (error) {
    console.error('Loop job creation error:', error);
    return res.status(500).json({ success: false, message: 'Gagal membuat loop job' });
  }
});

// Get single render job (for polling)
app.get('/api/render/jobs/:id', isAuthenticated, async (req, res) => {
  try {
    const job = await RenderJob.findById(req.params.id);
    const currentUserId = req.session.userId;
    let isUserAdmin = false;
    try {
      const currentUser = currentUserId ? await User.findById(currentUserId) : null;
      isUserAdmin = currentUser && currentUser.user_role === 'admin';
    } catch (err) {
      console.warn('[RenderJob] Error checking user role:', err.message);
    }

    if (!job || (!isUserAdmin && String(job.user_id) !== String(currentUserId))) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }
    return res.json({ success: true, job });
  } catch (error) {
    console.error('Get render job error:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil job' });
  }
});

app.delete('/api/render/jobs/:id', isAuthenticated, async (req, res) => {
  try {
    const job = await RenderJob.findById(req.params.id);
    const currentUserId = req.session.userId;
    let isUserAdmin = false;
    try {
      const currentUser = currentUserId ? await User.findById(currentUserId) : null;
      isUserAdmin = currentUser && currentUser.user_role === 'admin';
    } catch (err) {
      console.warn('[RenderJob] Error checking user role:', err.message);
    }

    if (!job || (!isUserAdmin && String(job.user_id) !== String(currentUserId))) {
      return res.status(404).json({ success: false, message: 'Job tidak ditemukan' });
    }

    if (job.output_path) {
      const filePath = path.join(__dirname, 'public', job.output_path);
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch (e) {
        console.warn('Failed deleting render output:', e.message);
      }
    }

    await new Promise((resolve, reject) => {
      db.run('DELETE FROM render_jobs WHERE id = ?', [req.params.id], function (err) {
        if (err) return reject(err);
        resolve(true);
      });
    });
    return res.json({ success: true });
  } catch (error) {
    console.error('Delete render job error:', error);
    return res.status(500).json({ success: false, message: 'Gagal menghapus job' });
  }
});

app.get('/api/stream/audios', isAuthenticated, async (req, res) => {
  try {
    const audios = await Audio.findAll(req.session.userId);
    audios.forEach((audio) => {
      const needsDuration = !audio.duration || audio.duration === 0;
      if (needsDuration) {
        queueAudioMetadataRefresh(req.app, audio);
      }
    });
    const formattedAudios = audios.map(audio => {
      let formattedDuration = 'Unknown';
      if (audio.duration) {
        const duration = Math.floor(audio.duration);
        const minutes = Math.floor(duration / 60);
        const seconds = Math.floor(duration % 60);
        formattedDuration = `${minutes}:${seconds.toString().padStart(2, '0')}`;
      }
      return {
        id: audio.id,
        title: audio.title,
        name: audio.title,
        duration: formattedDuration,
        format: audio.format || 'audio',
        filepath: audio.filepath,
        folder_name: audio.folder_name || null
      };
    });
    const nonPlaylistAudios = formattedAudios.filter(a => {
      const orig = audios.find(o => o.id === a.id);
      return orig?.format !== 'playlist';
    });

    const playlists = await Playlist.findAll(req.session.userId);
    // Audio-only playlists appear in audio selector
    const audioPlaylists = playlists.filter(p => Number(p.audio_count || 0) > 0 && Number(p.video_count || 0) === 0);
    const formattedAudioPlaylists = audioPlaylists.map(p => ({
      id: p.id,
      title: `[Playlist] ${p.name}`,
      name: p.name,
      duration: `${p.audio_count} audios`,
      format: 'playlist',
      type: 'playlist',
      is_playlist: true,
      folder_name: 'Playlists'
    }));

    res.json([...formattedAudioPlaylists, ...nonPlaylistAudios]);
  } catch (error) {
    console.error('Error fetching audios for stream:', error);
    res.status(500).json({ error: 'Failed to load audios' });
  }
});

const Stream = require('./models/Stream');
const { title } = require('process');

// API endpoint for schedules (used by dashboard modal)
app.get('/api/schedules', isAuthenticated, async (req, res) => {
  try {
    const type = req.query.type || 'once';
    const allSchedules = await Stream.findAllScheduled(req.session.userId);

    // Filter by type
    const schedules = allSchedules.filter(s => s.schedule_type === type);

    // Add nextRunTime for recurring schedules
    schedules.forEach(stream => {
      if (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') {
        stream.nextRunTime = Stream.getNextScheduledTime(stream);
      }
    });

    res.json({ success: true, schedules });
  } catch (error) {
    console.error('Error fetching schedules:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch schedules' });
  }
});

app.get('/api/streams', isAuthenticated, async (req, res) => {
  try {
    const filter = req.query.filter;
    const streams = await Stream.findAll(req.session.userId, filter);
    res.json({ success: true, streams });
  } catch (error) {
    console.error('Error fetching streams:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch streams' });
  }
});

// Get YouTube status for a stream
app.get('/api/streams/:id/youtube-status', isAuthenticated, async (req, res) => {
  try {
    const streamId = req.params.id;
    const stream = await Stream.findById(streamId);

    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }

    // Check if stream belongs to user
    if (stream.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    // Get YouTube status from streaming service
    const youtubeStatus = streamingService.getYouTubeStatus(streamId);
    const isMonitored = streamingService.isYouTubeMonitored(streamId);

    res.json({
      success: true,
      streamId,
      platform: stream.platform,
      isYouTube: stream.platform === 'YouTube',
      isMonitored,
      youtubeStatus: youtubeStatus || null
    });
  } catch (error) {
    console.error('Error fetching YouTube status:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch YouTube status' });
  }
});
// Middleware to auto-resolve streamKey from YouTube account if missing
const autoResolveYouTubeStreamKey = async (req, res, next) => {
  if (!req.body.streamKey || !req.body.streamKey.trim()) {
    const accountId = req.body.youtubeAccountId || req.body.actualStreamKey;
    if (accountId || req.session.userId) {
      try {
        let credentials = null;
        if (accountId && !isNaN(parseInt(accountId))) {
          credentials = await YouTubeCredentials.findById(parseInt(accountId));
        }
        if (!credentials) {
          credentials = await YouTubeCredentials.findByUserId(req.session.userId);
        }
        if (credentials) {
          const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
          const streams = await youtubeService.listStreams(accessToken);
          if (streams && streams.length > 0 && streams[0].streamKey) {
            req.body.streamKey = streams[0].streamKey;
            console.log('[autoResolveYouTubeStreamKey] Auto-resolved streamKey for user:', streams[0].streamKey.substring(0, 8) + '...');
          }
        }
      } catch (err) {
        console.warn('[autoResolveYouTubeStreamKey] Error auto-resolving:', err.message);
      }
    }
  }
  next();
};

app.post('/api/streams', isAuthenticated, autoResolveYouTubeStreamKey, [
  body('streamTitle').trim().isLength({ min: 1 }).withMessage('Title is required'),
  body('rtmpUrl').trim().isLength({ min: 1 }).withMessage('RTMP URL is required'),
  body('streamKey').trim().isLength({ min: 1 }).withMessage('Stream key is required')
], async (req, res) => {
  try {
    console.log('Session userId for stream creation:', req.session.userId);
    console.log('[API] Received stream data:', JSON.stringify({
      scheduleType: req.body.scheduleType,
      recurringTime: req.body.recurringTime,
      recurringEnabled: req.body.recurringEnabled,
      scheduleDays: req.body.scheduleDays
    }));
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }
    const platform = 'YouTube';
    const platform_icon = 'ti-brand-youtube';
    // Parse schedule days if provided
    let scheduleDays = null;
    if (req.body.scheduleDays) {
      try {
        scheduleDays = typeof req.body.scheduleDays === 'string'
          ? JSON.parse(req.body.scheduleDays)
          : req.body.scheduleDays;
      } catch (e) {
        scheduleDays = null;
      }
    }

    const isExplicitUnlimited = req.body.isUnlimited === true || req.body.isUnlimited === 'true' || req.body.isUnlimited === 1 || req.body.isUnlimited === '1';
    let initDurationHours = parseInt(req.body.streamDurationHours) || 0;
    let initDurationMinutes = parseInt(req.body.streamDurationMinutes) || 0;
    let initTotalMinutes = isExplicitUnlimited ? 0 : ((initDurationHours * 60) + initDurationMinutes);
    if (!isExplicitUnlimited && initTotalMinutes === 0 && req.body.stream_duration_minutes !== undefined) {
      initTotalMinutes = parseInt(req.body.stream_duration_minutes) || 0;
      initDurationHours = Math.floor(initTotalMinutes / 60);
      initDurationMinutes = initTotalMinutes % 60;
    }

    const streamData = {
      title: req.body.streamTitle,
      video_id: req.body.videoId || null,
      audio_id: req.body.audioId || null,
      rtmp_url: req.body.rtmpUrl,
      stream_key: req.body.streamKey,
      platform,
      platform_icon,
      bitrate: parseInt(req.body.bitrate) || 2500,
      resolution: req.body.resolution || '1280x720',
      fps: parseInt(req.body.fps) || 30,
      orientation: req.body.orientation || 'horizontal',
      loop_video: isExplicitUnlimited ? 1 : (req.body.loopVideo === 'true' || req.body.loopVideo === true),
      // Duration in minutes and hours (stored consistently in DB)
      // Priority: If user sets duration (hours + minutes), use that and ignore end_time for duration
      stream_duration_minutes: initTotalMinutes > 0 ? initTotalMinutes : null,
      stream_duration_hours: initTotalMinutes > 0 ? initDurationHours : null,
      duration: initTotalMinutes > 0 ? initTotalMinutes : null,
      // Recurring schedule fields
      schedule_type: req.body.scheduleType || 'once',
      schedule_days: scheduleDays,
      recurring_time: req.body.recurringTime || null,
      // FIXED: Ensure daily and weekly schedules enable recurring by default
      recurring_enabled: (req.body.scheduleType === 'daily' || req.body.scheduleType === 'weekly')
        ? ((req.body.recurringEnabled === 'false' || req.body.recurringEnabled === false || req.body.recurringEnabled === 0 || req.body.recurringEnabled === '0') ? 0 : 1)
        : 0,
      youtube_account_id: req.body.youtubeAccountId ? parseInt(req.body.youtubeAccountId) : null,
      user_id: req.session.userId
    };

    // Calculate if user has set explicit duration
    const hasExplicitDuration = streamData.stream_duration_minutes && streamData.stream_duration_minutes > 0;

    if (req.body.scheduleStartTime) {
      const scheduleStartDate = parseWIBDateTimeLocal(req.body.scheduleStartTime);
      if (!scheduleStartDate) {
        return res.status(400).json({
          success: false,
          error: 'Invalid scheduleStartTime format'
        });
      }

      // Validasi: schedule_time tidak boleh di masa lalu (toleransi 60 detik)
      // Mencegah stream langsung trigger karena window "missed schedule"
      const TOLERANCE_MS = 60 * 1000;
      if (scheduleStartDate.getTime() < Date.now() - TOLERANCE_MS) {
        return res.status(400).json({
          success: false,
          error: 'Schedule start time must be in the future (WIB)'
        });
      }

      streamData.schedule_time = scheduleStartDate.toISOString();
      streamData.status = 'scheduled';

      // Only use end_time for duration calculation if user hasn't set explicit duration and not unlimited
      if (req.body.scheduleEndTime && !hasExplicitDuration && !isExplicitUnlimited) {
        const scheduleEndDate = parseWIBDateTimeLocal(req.body.scheduleEndTime);
        if (!scheduleEndDate) {
          return res.status(400).json({
            success: false,
            error: 'Invalid scheduleEndTime format'
          });
        }

        if (scheduleEndDate <= scheduleStartDate) {
          return res.status(400).json({
            success: false,
            error: 'End time must be after start time'
          });
        }

        streamData.end_time = scheduleEndDate.toISOString();
        const durationMs = scheduleEndDate - scheduleStartDate;
        const durationMinutes = Math.round(durationMs / (1000 * 60));
        // Set stream_duration_minutes, stream_duration_hours, and duration from end_time calculation
        streamData.stream_duration_minutes = durationMinutes > 0 ? durationMinutes : null;
        streamData.stream_duration_hours = durationMinutes > 0 ? Math.floor(durationMinutes / 60) : null;
        streamData.duration = durationMinutes > 0 ? durationMinutes : null;
        console.log(`[API] Duration from end_time: ${durationMinutes} minutes`);
      } else if (req.body.scheduleEndTime && hasExplicitDuration && !isExplicitUnlimited) {
        // User set both duration and end_time - use duration, but still store end_time for reference
        const scheduleEndDate = parseWIBDateTimeLocal(req.body.scheduleEndTime);
        if (scheduleEndDate) {
          streamData.end_time = scheduleEndDate.toISOString();
        }
        console.log(`[API] Using explicit duration (${streamData.stream_duration_minutes} min), end_time stored for reference only`);
      }
      // If no end_time and no duration (or explicit unlimited), stream will be unlimited
    } else if (req.body.scheduleEndTime && !isExplicitUnlimited) {
      const scheduleEndDate = parseWIBDateTimeLocal(req.body.scheduleEndTime);
      if (scheduleEndDate) {
        streamData.end_time = scheduleEndDate.toISOString();
      }
    }

    // Set status based on schedule type
    if (!streamData.status) {
      if (streamData.schedule_type === 'daily' || streamData.schedule_type === 'weekly') {
        // Recurring schedules should be 'scheduled' status
        streamData.status = 'scheduled';
      } else {
        streamData.status = 'offline';
      }
    }

    console.log(`[API] Creating stream with schedule_type=${streamData.schedule_type}, recurring_time=${streamData.recurring_time}, recurring_enabled=${streamData.recurring_enabled}, status=${streamData.status}, duration=${streamData.stream_duration_minutes} min`);

    const stream = await Stream.create(streamData);
    res.json({ success: true, stream });
  } catch (error) {
    console.error('Error creating stream:', error);
    res.status(500).json({ success: false, error: 'Failed to create stream' });
  }
});

// Stream Settings Backup - Export endpoint (MUST be before :id routes)
const backupService = require('./services/backupService');

app.get('/api/streams/export', isAuthenticated, async (req, res) => {
  try {
    const backupData = await backupService.exportStreams(req.session.userId);
    const filename = `ozanglive-backup-${new Date().toISOString().split('T')[0]}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(backupData, null, 2));
  } catch (error) {
    console.error('Error exporting streams:', error);
    res.status(500).json({ success: false, error: 'Failed to export stream settings' });
  }
});

// Stream Settings Backup - Import endpoint
app.post('/api/streams/import', isAuthenticated, uploadBackup.single('backupFile'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    // Read and parse the uploaded file
    const fileContent = req.file.buffer.toString('utf8');
    let backupData;

    try {
      backupData = JSON.parse(fileContent);
    } catch (parseError) {
      return res.status(400).json({ success: false, error: 'Invalid JSON format' });
    }

    // Import streams
    const result = await backupService.importStreams(backupData, req.session.userId);

    res.json({
      success: true,
      imported: result.imported,
      skipped: result.skipped,
      matched: result.matched || { video: 0, audio: 0 },
      errors: result.errors,
      message: `Successfully imported ${result.imported} stream(s). ${result.skipped} skipped.` +
        (result.matched && (result.matched.video > 0 || result.matched.audio > 0)
          ? ` Matched: ${result.matched.video} video(s), ${result.matched.audio} audio(s).`
          : '')
    });
  } catch (error) {
    console.error('Error importing streams:', error);
    res.status(500).json({ success: false, error: 'Failed to import stream settings' });
  }
});

// Comprehensive Backup - Export all data endpoint
app.post('/api/backup/export-all', isAuthenticated, async (req, res) => {
  try {
    const { categories } = req.body || {};
    console.log('[Export] Starting export for user:', req.session.userId, 'categories:', categories);

    const backupData = await backupService.comprehensiveExport(req.session.userId, categories);
    console.log('[Export] Export completed successfully');

    const filename = `ozanglive-full-backup-${new Date().toISOString().split('T')[0]}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(backupService.formatBackupJson(backupData));
  } catch (error) {
    console.error('[Export] Error exporting all data:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to export data' });
  }
});

// Store active import sessions
const importSessions = new Map();

// SSE endpoint for import progress
app.get('/api/backup/import-progress/:sessionId', isAuthenticated, (req, res) => {
  const sessionId = req.params.sessionId;

  // Set headers for SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Create progress callback
  const progressCallback = (progress) => {
    res.write(`data: ${JSON.stringify(progress)}\n\n`);
  };

  // Store callback in session
  importSessions.set(sessionId, { progressCallback, userId: req.session.userId });

  // Clean up on client disconnect
  req.on('close', () => {
    importSessions.delete(sessionId);
  });
});

// Comprehensive Backup - Import all data endpoint
app.post('/api/backup/import-all', isAuthenticated, (req, res, next) => {
  // Custom multer error handler
  uploadBackup.single('backupFile')(req, res, (err) => {
    if (err) {
      console.error('[Import] Multer error:', err);

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            success: false,
            error: 'File terlalu besar',
            details: 'File backup terlalu besar untuk diproses. Periksa batas upload server atau reverse proxy yang digunakan.'
          });
        }
        return res.status(400).json({
          success: false,
          error: 'Upload error',
          details: err.message
        });
      }

      // Other errors (e.g., file type validation)
      return res.status(400).json({
        success: false,
        error: 'Invalid file',
        details: err.message
      });
    }

    // No error, proceed to main handler
    next();
  });
}, async (req, res) => {
  try {
    let backupData;

    // Handle file upload or JSON body
    if (req.file) {
      const fileContent = req.file.buffer.toString('utf8');
      try {
        backupData = JSON.parse(fileContent);
      } catch (parseError) {
        console.error('[Import] JSON parse error:', parseError);
        return res.status(400).json({
          success: false,
          error: 'Invalid JSON format',
          details: 'File JSON tidak valid atau corrupt. Pastikan file adalah backup yang valid dari aplikasi ini. Jika ini backup lama, coba export ulang dengan versi terbaru.'
        });
      }
    } else if (req.body && req.body.backup) {
      backupData = req.body.backup;
    } else {
      return res.status(400).json({
        success: false,
        error: 'No backup data provided',
        details: 'Silakan pilih file backup (.json) untuk diimport.'
      });
    }

    console.log('[Import] Starting import for user:', req.session.userId);
    console.log('[Import] Backup metadata:', backupData.metadata);

    // Check if this is a legacy backup
    if (!backupData.metadata || backupData.metadata.format === 'legacy') {
      console.log('[Import] Detected legacy backup format - applying compatibility mode');
    }

    // Get import options
    const sessionId = req.body.sessionId || `import-${Date.now()}`;
    const session = importSessions.get(sessionId);

    const options = {
      skipDuplicates: req.body.skipDuplicates !== false,
      overwrite: req.body.overwrite === true,
      progressCallback: session ? session.progressCallback : null
    };

    // Import all data
    const result = await backupService.comprehensiveImport(backupData, req.session.userId, options);

    // Clean up session
    if (session) {
      importSessions.delete(sessionId);
    }

    console.log('[Import] Import completed:', result);

    if (!result.success) {
      console.error('[Import] Import failed:', result);
      return res.status(400).json({
        success: false,
        error: result.error || 'Import validation failed',
        details: result.details || result.errors || [],
        hint: 'Jika ini backup lama, pastikan format file masih kompatibel. Coba export ulang jika masalah berlanjut.'
      });
    }

    res.json({
      success: true,
      results: result.results,
      warnings: result.warnings,
      message: 'Import completed successfully'
    });
  } catch (error) {
    console.error('[Import] Error importing all data:', error);
    console.error('[Import] Stack trace:', error.stack);
    res.status(500).json({
      success: false,
      error: 'Failed to import data',
      details: error.message,
      hint: 'Periksa log server untuk detail error. Jika ini backup lama, mungkin perlu export ulang dengan versi terbaru.'
    });
  }
});

// Stream Settings - Reset all streams to original imported settings
app.post('/api/streams/reset-all', isAuthenticated, async (req, res) => {
  try {
    const result = await Stream.resetAllToOriginal(req.session.userId);

    res.json({
      success: true,
      resetCount: result.resetCount,
      skippedCount: result.skippedCount,
      message: `Reset ${result.resetCount} stream(s) to original settings. ${result.skippedCount} skipped.`
    });
  } catch (error) {
    console.error('Error resetting streams:', error);
    res.status(500).json({ success: false, error: 'Failed to reset stream settings' });
  }
});

// Find stream by stream_key - for YouTube Sync page shortcut to edit stream
app.get('/api/streams/by-stream-key/:streamKey', isAuthenticated, async (req, res) => {
  try {
    const streamKey = req.params.streamKey;
    if (!streamKey || streamKey.trim() === '') {
      return res.status(400).json({ success: false, error: 'Stream key is required' });
    }

    const stream = await Stream.findByStreamKey(streamKey, req.session.userId);
    if (!stream) {
      return res.status(404).json({ success: false, message: 'Stream not found in schedule' });
    }

    res.json({ success: true, stream });
  } catch (error) {
    console.error('Error finding stream by stream_key:', error);
    res.status(500).json({ success: false, error: 'Failed to find stream' });
  }
});

app.get('/api/streams/:id', isAuthenticated, async (req, res) => {
  try {
    const stream = await Stream.getStreamWithVideo(req.params.id);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (stream.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized to access this stream' });
    }
    res.json({ success: true, stream });
  } catch (error) {
    console.error('Error fetching stream:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch stream' });
  }
});
app.put('/api/streams/:id', isAuthenticated, async (req, res) => {
  try {
    const stream = await Stream.findById(req.params.id);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (stream.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized to update this stream' });
    }
    const updateData = {};
    if (req.body.streamTitle || req.body.title) updateData.title = req.body.streamTitle || req.body.title;
    if (req.body.videoId !== undefined) updateData.video_id = req.body.videoId || null;

    if (req.body.rtmpUrl) {
      updateData.rtmp_url = req.body.rtmpUrl;

      updateData.platform = 'YouTube';
      updateData.platform_icon = 'ti-brand-youtube';
    }

    if (req.body.streamKey) updateData.stream_key = req.body.streamKey;
    if (req.body.bitrate) updateData.bitrate = parseInt(req.body.bitrate);
    if (req.body.resolution) updateData.resolution = req.body.resolution;
    if (req.body.fps) updateData.fps = parseInt(req.body.fps);
    if (req.body.orientation) updateData.orientation = req.body.orientation;
    if (req.body.loopVideo !== undefined) {
      updateData.loop_video = req.body.loopVideo === 'true' || req.body.loopVideo === true;
    }
    if (req.body.useAdvancedSettings !== undefined) {
      updateData.use_advanced_settings = req.body.useAdvancedSettings === 'true' || req.body.useAdvancedSettings === true;
    }
    if (req.body.youtubeAccountId !== undefined) {
      updateData.youtube_account_id = req.body.youtubeAccountId ? parseInt(req.body.youtubeAccountId) : null;
    }

    // Dual Stream (Vertical / Portrait for YouTube Shorts)
    let isDual = undefined;
    if (req.body.dualStream !== undefined || req.body.dual_stream !== undefined) {
      isDual = req.body.dualStream === 'true' || req.body.dualStream === true || req.body.dual_stream === 1 || req.body.dual_stream === '1' || req.body.dual_stream === true;
      updateData.dual_stream = isDual ? 1 : 0;
    }
    if (req.body.alteredContent !== undefined || req.body.altered_content !== undefined) {
      const isAltered = req.body.alteredContent === 'true' || req.body.alteredContent === true || req.body.altered_content === 1 || req.body.altered_content === '1' || req.body.altered_content === true;
      updateData.altered_content = isAltered ? 1 : 0;
    }
    if (req.body.enableDvr !== undefined || req.body.enable_dvr !== undefined) {
      const isDvr = req.body.enableDvr === 'true' || req.body.enableDvr === true || req.body.enable_dvr === 1 || req.body.enable_dvr === '1' || req.body.enable_dvr === true;
      updateData.enable_dvr = isDvr ? 1 : 0;
      updateData.youtube_enable_dvr = isDvr ? 1 : 0;
    }
    if (req.body.unlistReplayOnEnd !== undefined || req.body.unlist_replay_on_end !== undefined) {
      const isUnlist = req.body.unlistReplayOnEnd === 'true' || req.body.unlistReplayOnEnd === true || req.body.unlist_replay_on_end === 1 || req.body.unlist_replay_on_end === '1' || req.body.unlist_replay_on_end === true;
      updateData.unlist_replay_on_end = isUnlist ? 1 : 0;
      updateData.youtube_unlist_replay_on_end = isUnlist ? 1 : 0;
    }
    if (req.body.verticalStreamKey !== undefined || req.body.vertical_stream_key !== undefined || req.body.backupRtmpUrl !== undefined) {
      const vKey = (req.body.verticalStreamKey || req.body.vertical_stream_key || req.body.backupRtmpUrl || '').trim();
      updateData.vertical_stream_key = vKey || null;
      updateData.backup_rtmp_url = vKey || null;
    }
    if (req.body.tags !== undefined) {
      updateData.tags = Array.isArray(req.body.tags) ? JSON.stringify(req.body.tags) : (req.body.tags || null);
    }

    // Sync altered_content, enable_dvr, and unlist_replay_on_end to youtube_broadcast_settings if this stream is bound to a YouTube broadcast
    if (stream.youtube_broadcast_id) {
      try {
        const YouTubeBroadcastSettings = require('./models/YouTubeBroadcastSettings');
        const existingSettings = await YouTubeBroadcastSettings.findByBroadcastId(stream.youtube_broadcast_id) || {};
        
        const finalDual = isDual !== undefined ? isDual : !!existingSettings.dualStream;
        const finalAltered = (req.body.alteredContent !== undefined || req.body.altered_content !== undefined)
          ? (req.body.alteredContent === 'true' || req.body.alteredContent === true || req.body.altered_content === 1 || req.body.altered_content === '1' || req.body.altered_content === true)
          : !!existingSettings.alteredContent;
        const finalDvr = (req.body.enableDvr !== undefined || req.body.enable_dvr !== undefined)
          ? (req.body.enableDvr === 'true' || req.body.enableDvr === true || req.body.enable_dvr === 1 || req.body.enable_dvr === '1' || req.body.enable_dvr === true)
          : !!existingSettings.enableDvr;
        const finalUnlist = (req.body.unlistReplayOnEnd !== undefined || req.body.unlist_replay_on_end !== undefined)
          ? (req.body.unlistReplayOnEnd === 'true' || req.body.unlistReplayOnEnd === true || req.body.unlist_replay_on_end === 1 || req.body.unlist_replay_on_end === '1' || req.body.unlist_replay_on_end === true)
          : (existingSettings.unlistReplayOnEnd !== undefined ? existingSettings.unlistReplayOnEnd : true);

        const finalAutoStop = (req.body.enableAutoStop !== undefined || req.body.enable_auto_stop !== undefined)
          ? (req.body.enableAutoStop === 'true' || req.body.enableAutoStop === true || req.body.enable_auto_stop === true || req.body.enable_auto_stop === 'true')
          : (existingSettings.enableAutoStop === true);

        await YouTubeBroadcastSettings.upsert({
          broadcastId: stream.youtube_broadcast_id,
          userId: stream.user_id,
          accountId: stream.youtube_account_id || existingSettings.accountId || null,
          enableAutoStart: existingSettings.enableAutoStart !== false,
          enableAutoStop: finalAutoStop,
          enableDvr: finalDvr,
          unlistReplayOnEnd: finalUnlist,
          originalPrivacyStatus: existingSettings.originalPrivacyStatus || 'unlisted',
          thumbnailFolder: existingSettings.thumbnailFolder,
          thumbnailIndex: existingSettings.thumbnailIndex,
          thumbnailPath: existingSettings.thumbnailPath,
          alteredContent: finalAltered ? 1 : 0,
          dualStream: finalDual ? 1 : 0,
          verticalStreamKey: updateData.vertical_stream_key || existingSettings.verticalStreamKey || null,
          tags: updateData.tags || existingSettings.tags
        });
        invalidateBroadcastsCache(req.session.userId);
      } catch (syncErr) {
        console.warn('[API Update Stream] Warning syncing youtube_broadcast_settings:', syncErr.message);
      }
    }

    // Handle stream duration (in minutes - new format: hours + minutes)
    // IMPORTANT: If user sets duration, this takes priority over end_time
    const isExplicitUnlimited = req.body.isUnlimited === true || req.body.isUnlimited === 'true' || req.body.isUnlimited === 1 || req.body.isUnlimited === '1';
    let hasExplicitDuration = false;
    if (isExplicitUnlimited) {
      updateData.stream_duration_minutes = null;
      updateData.stream_duration_hours = null;
      updateData.duration = null;
      updateData.end_time = null;
      hasExplicitDuration = false;
      console.log(`[API Update] Stream explicitly set to UNLIMITED (duration and end_time cleared)`);
    } else if (req.body.streamDurationHours !== undefined || req.body.streamDurationMinutes !== undefined) {
      const hours = parseInt(req.body.streamDurationHours) || 0;
      const minutes = parseInt(req.body.streamDurationMinutes) || 0;
      const totalMinutes = (hours * 60) + minutes;
      updateData.stream_duration_minutes = totalMinutes > 0 ? totalMinutes : null;
      updateData.stream_duration_hours = totalMinutes > 0 ? hours : null;
      updateData.duration = totalMinutes > 0 ? totalMinutes : null;
      if (totalMinutes === 0) {
        updateData.end_time = null;
      }
      hasExplicitDuration = totalMinutes > 0;
      console.log(`[API Update] Duration set: ${hours}h + ${minutes}m = ${totalMinutes} minutes, hasExplicitDuration=${hasExplicitDuration}`);
    } else if (req.body.stream_duration_minutes !== undefined) {
      const totalMinutes = parseInt(req.body.stream_duration_minutes) || 0;
      updateData.stream_duration_minutes = totalMinutes > 0 ? totalMinutes : null;
      updateData.stream_duration_hours = totalMinutes > 0 ? Math.floor(totalMinutes / 60) : null;
      updateData.duration = totalMinutes > 0 ? totalMinutes : null;
      if (totalMinutes === 0) {
        updateData.end_time = null;
      }
      hasExplicitDuration = totalMinutes > 0;
    }

    // Handle audio selection
    if (req.body.audioId !== undefined) {
      updateData.audio_id = req.body.audioId || null;
    }

    // Handle recurring schedule fields
    const scheduleTypeVal = req.body.scheduleType || req.body.schedule_type;
    if (scheduleTypeVal !== undefined) {
      updateData.schedule_type = scheduleTypeVal || 'once';
      if (updateData.schedule_type === 'once') {
        updateData.recurring_time = null;
        updateData.schedule_days = null;
        updateData.recurring_enabled = 0;
      }
    }
    if (updateData.schedule_type !== 'once') {
      const recTimeVal = req.body.recurringTime !== undefined ? req.body.recurringTime : req.body.recurring_time;
      if (recTimeVal !== undefined) {
        updateData.recurring_time = recTimeVal || null;
      }
      const schedDaysVal = req.body.scheduleDays !== undefined ? req.body.scheduleDays : req.body.schedule_days;
      if (schedDaysVal !== undefined) {
        try {
          const days = typeof schedDaysVal === 'string'
            ? JSON.parse(schedDaysVal)
            : schedDaysVal;
          updateData.schedule_days = (Array.isArray(days) && days.length > 0) ? JSON.stringify(days) : null;
        } catch (e) {
          updateData.schedule_days = null;
        }
      }
      const recEnabledVal = req.body.recurringEnabled !== undefined ? req.body.recurringEnabled : req.body.recurring_enabled;
      if (recEnabledVal !== undefined) {
        updateData.recurring_enabled = (recEnabledVal === 'false' || recEnabledVal === false || recEnabledVal === 0 || recEnabledVal === '0') ? 0 : 1;
      } else if (updateData.schedule_type === 'daily' || updateData.schedule_type === 'weekly') {
        updateData.recurring_enabled = 1;
      }
    }

    // Set status to scheduled for recurring schedules (only if not currently live)
    if (updateData.schedule_type && (updateData.schedule_type === 'daily' || updateData.schedule_type === 'weekly')) {
      if (stream.status !== 'live') {
        const isRecEnabled = updateData.recurring_enabled !== undefined ? updateData.recurring_enabled === 1 : stream.recurring_enabled === 1;
        updateData.status = isRecEnabled ? 'scheduled' : 'offline';
      }
    }

    const rawStartTime = req.body.scheduleStartTime || req.body.schedule_time;
    if (rawStartTime) {
      const scheduleStartDate = parseWIBDateTimeLocal(rawStartTime);
      if (!scheduleStartDate) {
        return res.status(400).json({
          success: false,
          error: 'Invalid scheduleStartTime format'
        });
      }

      // Validasi: jika user MENGUBAH waktu jadwal, waktu baru tidak boleh di masa lalu
      // Skip validasi bila waktu sama persis dengan yang sudah tersimpan (mis. user hanya edit field lain)
      const TOLERANCE_MS = 60 * 1000;
      const existingScheduleIso = stream.schedule_time || null;
      const newIso = scheduleStartDate.toISOString();
      const isUnchanged = existingScheduleIso === newIso;
      if (!isUnchanged && scheduleStartDate.getTime() < Date.now() - TOLERANCE_MS) {
        return res.status(400).json({
          success: false,
          error: 'Schedule start time must be in the future (WIB)'
        });
      }

      updateData.schedule_time = newIso;
      updateData.status = 'scheduled';

      // FIXED: Reset start_time when rescheduling to a new time so the scheduler
      // can trigger the stream again. Without this, findScheduledInRange will skip
      // streams that already ran once.
      if (!isUnchanged) {
        updateData.start_time = null;
      }

      // FIXED: Only use end_time for duration if user hasn't set explicit duration and not unlimited
      const rawEndTime = req.body.scheduleEndTime || req.body.end_time;
      if (rawEndTime && !hasExplicitDuration && !isExplicitUnlimited) {
        const scheduleEndDate = parseWIBDateTimeLocal(rawEndTime);
        if (!scheduleEndDate) {
          return res.status(400).json({
            success: false,
            error: 'Invalid scheduleEndTime format'
          });
        }

        if (scheduleEndDate <= scheduleStartDate) {
          return res.status(400).json({
            success: false,
            error: 'End time must be after start time'
          });
        }

        updateData.end_time = scheduleEndDate.toISOString();
        const durationMs = scheduleEndDate - scheduleStartDate;
        const durationMinutes = Math.round(durationMs / (1000 * 60));
        updateData.stream_duration_minutes = durationMinutes > 0 ? durationMinutes : null;
        updateData.stream_duration_hours = durationMinutes > 0 ? Math.floor(durationMinutes / 60) : null;
        updateData.duration = durationMinutes > 0 ? durationMinutes : null;
      } else if (rawEndTime && hasExplicitDuration && !isExplicitUnlimited) {
        const scheduleEndDate = parseWIBDateTimeLocal(rawEndTime);
        if (scheduleEndDate) {
          updateData.end_time = scheduleEndDate.toISOString();
        }
      }
    } else if (('scheduleStartTime' in req.body && !req.body.scheduleStartTime) || ('schedule_time' in req.body && !req.body.schedule_time)) {
      updateData.schedule_time = null;
      const scheduleType = updateData.schedule_type || stream.schedule_type;
      if (scheduleType === 'daily' || scheduleType === 'weekly') {
        updateData.status = 'scheduled';
      } else {
        updateData.status = 'offline';
      }

      if (req.body.scheduleEndTime && !isExplicitUnlimited) {
        const scheduleEndDate = parseWIBDateTimeLocal(req.body.scheduleEndTime);
        if (scheduleEndDate) {
          updateData.end_time = scheduleEndDate.toISOString();
        }
      } else if ('scheduleEndTime' in req.body && (req.body.scheduleEndTime === '' || req.body.scheduleEndTime === null)) {
        updateData.end_time = null;
        if (!hasExplicitDuration) {
          updateData.stream_duration_minutes = null;
          updateData.stream_duration_hours = null;
          updateData.duration = null;
        }
      }
    } else if (req.body.scheduleEndTime && !isExplicitUnlimited) {
      const scheduleEndDate = parseWIBDateTimeLocal(req.body.scheduleEndTime);
      if (scheduleEndDate) {
        updateData.end_time = scheduleEndDate.toISOString();
      }
    } else if ('scheduleEndTime' in req.body && (req.body.scheduleEndTime === '' || req.body.scheduleEndTime === null)) {
      updateData.end_time = null;
      if (!hasExplicitDuration) {
        updateData.stream_duration_minutes = null;
        updateData.stream_duration_hours = null;
        updateData.duration = null;
      }
    }

    // FIXED: Ensure status is correctly set for 'once' schedule type
    // If schedule_type is 'once' and no schedule_time is set, status should be 'offline'
    const finalScheduleType = updateData.schedule_type || stream.schedule_type;
    const finalScheduleTime = updateData.schedule_time !== undefined ? updateData.schedule_time : stream.schedule_time;

    // For recurring schedules (daily/weekly), end_time must be null so it does not conflict
    if (finalScheduleType === 'daily' || finalScheduleType === 'weekly') {
      updateData.end_time = null;
    }

    if (finalScheduleType === 'once') {
      if (finalScheduleTime) {
        // Once schedule with schedule_time should be 'scheduled'
        if (!updateData.status) {
          updateData.status = 'scheduled';
        }
      } else {
        // Once schedule without schedule_time should be 'offline'
        if (!updateData.status) {
          updateData.status = 'offline';
        }
      }
    }

    console.log(`[API Update] Final updateData: schedule_type=${finalScheduleType}, schedule_time=${updateData.schedule_time}, end_time=${updateData.end_time}, stream_duration_minutes=${updateData.stream_duration_minutes}, status=${updateData.status}`);

    const updatedStream = await Stream.update(req.params.id, updateData);
    res.json({ success: true, stream: updatedStream });
  } catch (error) {
    console.error('Error updating stream:', error);
    res.status(500).json({ success: false, error: 'Failed to update stream' });
  }
});
// Delete all streams for current user
app.delete('/api/streams/all', isAuthenticated, async (req, res) => {
  try {
    const streams = await Stream.findByUserId(req.session.userId);
    let deletedCount = 0;

    for (const stream of streams) {
      // Stop stream if live
      if (stream.status === 'live') {
        try {
          await streamingService.stopStream(stream.id);
        } catch (e) {
          console.error('Error stopping stream during delete all:', e);
        }
      }
      await Stream.delete(stream.id, req.session.userId);
      deletedCount++;
    }

    res.json({ success: true, deleted: deletedCount, message: `Deleted ${deletedCount} stream(s)` });
  } catch (error) {
    console.error('Error deleting all streams:', error);
    res.status(500).json({ success: false, error: 'Failed to delete all streams' });
  }
});

// Clean completed streams from templates for current user
app.post('/api/streams/cleanup-completed', isAuthenticated, async (req, res) => {
  try {
    const result = await streamingService.cleanupAllCompletedTemplateStreams(req.session.userId);
    res.json({ 
      success: true, 
      deletedCount: result.deletedCount, 
      message: `Cleaned up ${result.deletedCount} completed template stream(s)` 
    });
  } catch (error) {
    console.error('Error cleaning up completed streams:', error);
    res.status(500).json({ success: false, error: 'Failed to clean up completed streams' });
  }
});

app.delete('/api/streams/:id', isAuthenticated, async (req, res) => {
  try {
    const stream = await Stream.findById(req.params.id);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (stream.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized to delete this stream' });
    }

    // 1. Hentikan proses streaming ffmpeg jika stream sedang live
    if (stream.status === 'live') {
      try {
        await streamingService.stopStream(req.params.id);
        console.log(`[Stream.delete] Stopped active live stream before deletion: ${req.params.id}`);
      } catch (stopErr) {
        console.warn('[Stream.delete] Warning stopping live stream before delete:', stopErr.message);
      }
    }

    // 2. Jika siaran terhubung ke broadcast YouTube nyata (bukan placeholder lokal), hapus di dashboard YouTube
    if (stream.youtube_broadcast_id && !String(stream.youtube_broadcast_id).startsWith('scheduled_stream_')) {
      try {
        const YouTubeCredentials = require('./models/YouTubeCredentials');
        const accountsToTry = stream.youtube_account_id 
          ? [await YouTubeCredentials.findById(stream.youtube_account_id)].filter(Boolean)
          : await YouTubeCredentials.findAllByUserId(req.session.userId);

        for (const acc of accountsToTry) {
          try {
            const accessToken = await youtubeService.getAccessToken(acc.clientId, acc.clientSecret, acc.refreshToken, 0, acc.id);
            await youtubeService.deleteBroadcast(accessToken, stream.youtube_broadcast_id);
            console.log(`[Stream.delete] Successfully deleted broadcast ${stream.youtube_broadcast_id} on YouTube for account ${acc.channelName || acc.id}`);
            break;
          } catch (ytSingleErr) {
            console.warn(`[Stream.delete] Could not delete on account ${acc.channelName || acc.id}:`, ytSingleErr.message);
          }
        }
      } catch (ytDelErr) {
        console.warn('[Stream.delete] Warning deleting broadcast from YouTube API:', ytDelErr.message);
      }
    }

    db.run('DELETE FROM youtube_broadcast_settings WHERE broadcast_id = ? OR broadcast_id = ?', [stream.youtube_broadcast_id || '', `scheduled_stream_${stream.id}`], () => {});
    await Stream.delete(req.params.id, req.session.userId);
    invalidateBroadcastsCache(req.session.userId);
    res.json({ success: true, message: 'Stream deleted successfully' });
  } catch (error) {
    console.error('Error deleting stream:', error);
    res.status(500).json({ success: false, error: 'Failed to delete stream' });
  }
});
app.post('/api/streams/:id/status', isAuthenticated, [
  body('status').isIn(['live', 'offline', 'scheduled', 'completed']).withMessage('Invalid status')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }
    const streamId = req.params.id;
    const stream = await Stream.findById(streamId);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (stream.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    const newStatus = req.body.status;
    if (newStatus === 'live') {
      if (stream.status === 'live') {
        return res.json({
          success: false,
          error: 'Stream is already live',
          stream
        });
      }
      if (!stream.video_id) {
        return res.json({
          success: false,
          error: 'No video attached to this stream',
          stream
        });
      }
      const result = await streamingService.startStream(streamId);
      if (result.success) {
        const updatedStream = await Stream.getStreamWithVideo(streamId);
        return res.json({
          success: true,
          stream: updatedStream,
          isAdvancedMode: result.isAdvancedMode
        });
      } else {
        return res.status(500).json({
          success: false,
          error: result.error || 'Failed to start stream'
        });
      }
    } else if (newStatus === 'offline') {
      if (stream.status === 'live') {
        const result = await streamingService.stopStream(streamId);
        if (!result.success) {
          console.warn('Failed to stop FFmpeg process:', result.error);
        }
        // For one-time schedules, reset schedule_time
        if (stream.schedule_type === 'once') {
          await Stream.update(streamId, {
            schedule_time: null
          });
          console.log(`Reset schedule_time for stopped stream ${streamId}`);
        }
        // streamingService.stopStream already sets the correct status based on schedule type
        // So we don't need to update status again here
        const updatedStream = await Stream.getStreamWithVideo(streamId);
        return res.json({ success: true, stream: updatedStream || stream });
      } else if (stream.status === 'scheduled') {
        // For scheduled streams that haven't started yet, set to offline
        // But for recurring streams, keep them as scheduled
        if (stream.schedule_type === 'once') {
          await Stream.update(streamId, {
            schedule_time: null,
            status: 'offline'
          });
          console.log(`Scheduled stream ${streamId} was cancelled`);
        } else {
          // For recurring streams (daily/weekly), just disable the recurring
          // but keep status as scheduled so user can re-enable later
          console.log(`Recurring stream ${streamId} stop requested - keeping scheduled status`);
        }
      }
      // Determine correct status based on schedule type
      const isRecurringEnabled = stream.recurring_enabled === true || stream.recurring_enabled === 1;
      const isRecurring = (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') && isRecurringEnabled;
      const finalStatus = isRecurring ? 'scheduled' : 'offline';

      const result = await Stream.updateStatus(streamId, finalStatus, req.session.userId);
      if (!result.updated) {
        return res.status(404).json({
          success: false,
          error: 'Stream not found or not updated'
        });
      }
      return res.json({ success: true, stream: result });
    } else {
      const result = await Stream.updateStatus(streamId, newStatus, req.session.userId);
      if (!result.updated) {
        return res.status(404).json({
          success: false,
          error: 'Stream not found or not updated'
        });
      }
      return res.json({ success: true, stream: result });
    }
  } catch (error) {
    console.error('Error updating stream status:', error);
    res.status(500).json({ success: false, error: 'Failed to update stream status' });
  }
});
// Start stream endpoint
app.post('/api/streams/:id/start', isAuthenticated, async (req, res) => {
  try {
    const streamId = req.params.id;
    const stream = await Stream.findById(streamId);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (String(stream.user_id) !== String(req.session.userId)) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    if (stream.status === 'live') {
      return res.json({ success: false, error: 'Stream is already live' });
    }
    if (!stream.video_id) {
      return res.json({ success: false, error: 'No video attached to this stream' });
    }

    // Set status to 'live' immediately and clear schedule_time for once streams so status is realtime live
    const updateFields = { status: 'live', start_time: new Date().toISOString() };
    if (stream.schedule_type === 'once') {
      updateFields.schedule_time = null;
    }
    await Stream.update(streamId, updateFields);

    const result = await streamingService.startStream(streamId);
    if (result.success) {
      if (typeof invalidateBroadcastsCache === 'function') {
        invalidateBroadcastsCache(req.session.userId);
      }
      const updatedStream = await Stream.getStreamWithVideo(streamId);
      return res.json({ success: true, stream: updatedStream });
    } else {
      // Revert if start failed
      const revertStatus = (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') ? 'scheduled' : 'offline';
      await Stream.update(streamId, { status: revertStatus });

      // Check if limit reached
      if (result.limitReached) {
        return res.status(403).json({
          success: false,
          error: result.error || 'Hubungi Admin Untuk Menambah Limit',
          limitReached: true,
          activeStreams: result.activeStreams,
          effectiveLimit: result.effectiveLimit
        });
      }
      return res.status(500).json({ success: false, error: result.error || 'Failed to start stream' });
    }
  } catch (error) {
    console.error('Error starting stream:', error);
    res.status(500).json({ success: false, error: 'Failed to start stream' });
  }
});

// Stop stream endpoint
app.post('/api/streams/:id/stop', isAuthenticated, async (req, res) => {
  try {
    const streamId = req.params.id;
    const stream = await Stream.findById(streamId);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (String(stream.user_id) !== String(req.session.userId)) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    if (stream.status === 'live') {
      const result = await streamingService.stopStream(streamId);
      if (!result.success) {
        console.warn('Failed to stop FFmpeg process:', result.error);
      }
      
      const isRecurring = (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') && (stream.recurring_enabled === 1 || stream.recurring_enabled === true);
      if (stream.schedule_type === 'once') {
        try {
          await Stream.update(streamId, { schedule_time: null, status: 'completed', youtube_lifecycle_status: 'complete' });
        } catch (_) {}
      } else if (isRecurring) {
        if (typeof schedulerService !== 'undefined' && typeof schedulerService.markAsTriggered === 'function') {
          schedulerService.markAsTriggered(streamId);
        }
      }

      if (typeof invalidateBroadcastsCache === 'function') {
        invalidateBroadcastsCache(req.session.userId);
      }

      // Immediately clean up temporary ghost files
      try {
        const StorageService = require('./services/storageService');
        StorageService.cleanupGhostFiles().catch(() => {});
      } catch (_) {}

      const updatedStream = await Stream.getStreamWithVideo(streamId);
      return res.json({ success: true, stream: updatedStream || stream });
    }

    // For non-live streams, determine correct status based on schedule type
    const isRecurringEnabled = stream.recurring_enabled === true || stream.recurring_enabled === 1;
    const isRecurring = (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') && isRecurringEnabled;
    const finalStatus = isRecurring ? 'scheduled' : 'offline';

    // Also stop any orphan FFmpeg process for this stream key just in case
    if (stream.stream_key && typeof streamingService.killFFmpegByStreamKey === 'function') {
      try {
        await streamingService.killFFmpegByStreamKey(stream.stream_key);
      } catch (_) {}
    }

    if (stream.schedule_type === 'once') {
      try {
        await Stream.update(streamId, { schedule_time: null, status: 'offline' });
      } catch (_) {}
    } else {
      await Stream.updateStatus(streamId, finalStatus, req.session.userId);
      if (isRecurring && typeof schedulerService !== 'undefined' && typeof schedulerService.markAsTriggered === 'function') {
        schedulerService.markAsTriggered(streamId);
      }
    }

    // If stream is associated with YouTube, ensure broadcast on YouTube is ended as well
    if (stream.youtube_broadcast_id || stream.platform === 'YouTube') {
      try {
        if (typeof streamingService.endYouTubeBroadcastForStream === 'function') {
          await streamingService.endYouTubeBroadcastForStream(stream);
        }
      } catch (ytErr) {
        console.warn('[API Stop Stream] Error ending YouTube broadcast for non-live stream:', ytErr.message);
      }
    }

    const updatedStream = await Stream.getStreamWithVideo(streamId);
    return res.json({ success: true, stream: updatedStream || stream });
  } catch (error) {
    console.error('Error stopping stream:', error);
    res.status(500).json({ success: false, error: 'Failed to stop stream' });
  }
});

app.get('/api/streams/check-key', isAuthenticated, async (req, res) => {
  try {
    const streamKey = req.query.key;
    const excludeId = req.query.excludeId || null;
    if (!streamKey) {
      return res.status(400).json({
        success: false,
        error: 'Stream key is required'
      });
    }
    const isInUse = await Stream.isStreamKeyInUse(streamKey, req.session.userId, excludeId);
    res.json({
      success: true,
      isInUse: isInUse,
      message: isInUse ? 'Stream key is already in use' : 'Stream key is available'
    });
  } catch (error) {
    console.error('Error checking stream key:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to check stream key'
    });
  }
});
app.get('/api/streams/:id/logs', isAuthenticated, async (req, res) => {
  try {
    const streamId = req.params.id;
    const stream = await Stream.findById(streamId);
    if (!stream) {
      return res.status(404).json({ success: false, error: 'Stream not found' });
    }
    if (stream.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    const logs = streamingService.getStreamLogs(streamId);
    const isActive = streamingService.isStreamActive(streamId);
    res.json({
      success: true,
      logs,
      isActive,
      stream
    });
  } catch (error) {
    console.error('Error fetching stream logs:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch stream logs' });
  }
});

app.get('/playlist', isAuthenticated, async (req, res) => {
  try {
    const playlists = await Playlist.findAll(req.session.userId);
    const videos = await Video.findAll(req.session.userId);
    const audios = await Audio.findAll(req.session.userId);
    res.render('playlist', {
      title: 'Playlist',
      active: 'playlist',
      user: await User.findById(req.session.userId),
      playlists: playlists,
      videos: videos,
      audios: audios
    });
  } catch (error) {
    console.error('Playlist error:', error);
    res.redirect('/dashboard');
  }
});

// Get all playlists (video or audio)
app.get(['/api/playlists', '/api/audio-playlists'], isAuthenticated, async (req, res) => {
  try {
    const playlists = await Playlist.findAll(req.session.userId);

    playlists.forEach(playlist => {
      playlist.shuffle = playlist.is_shuffle;
    });

    res.json({ success: true, playlists });
  } catch (error) {
    console.error('Error fetching playlists:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch playlists' });
  }
});

/**
 * Synchronize a playlist into gallery tables (instant virtual metadata, no heavy FFmpeg pre-render):
 * - Audio saja -> Saved to audios table (Galeri Audio)
 * - Video saja -> Saved to videos table (Galeri Video)
 * - Video + Audio -> Saved to videos table (Galeri Video)
 */
async function syncPlaylistToGallery(playlistId, userId) {
  try {
    const fullPlaylist = await Playlist.findByIdWithMedia(playlistId);
    if (!fullPlaylist) return null;

    const videos = Array.isArray(fullPlaylist.videos) ? fullPlaylist.videos : [];
    const audios = Array.isArray(fullPlaylist.audios) ? fullPlaylist.audios : [];

    const cleanName = (fullPlaylist.name || 'Playlist').trim();
    const galleryTitle = cleanName.toLowerCase().startsWith('playlist')
      ? cleanName
      : `playlist - ${cleanName}`;

    // Clean up previous virtual entries for this playlist ID
    await new Promise((resolve) => {
      db.run('DELETE FROM videos WHERE id = ? AND format = "playlist"', [playlistId], () => resolve());
    });
    await new Promise((resolve) => {
      db.run('DELETE FROM audios WHERE id = ? AND format = "playlist"', [playlistId], () => resolve());
    });

    if (videos.length === 0 && audios.length === 0) {
      return null;
    }

    // CASE 1: Audio Saja -> Simpan ke Galeri Audio
    if (videos.length === 0 && audios.length > 0) {
      let totalDuration = 0;
      audios.forEach((a) => {
        if (a && a.duration) totalDuration += Number(a.duration) || 0;
      });
      const firstAudio = audios[0];
      const audioRecord = await Audio.create({
        id: playlistId,
        title: galleryTitle,
        filepath: firstAudio ? firstAudio.filepath : '',
        file_size: 0,
        duration: totalDuration,
        format: 'playlist',
        user_id: userId
      });
      return { type: 'audio', item: audioRecord };
    }

    // CASE 2: Video Saja ATAU Video + Audio -> Simpan ke Galeri Video
    if (videos.length > 0) {
      let totalDuration = 0;
      videos.forEach((v) => {
        if (v && v.duration) totalDuration += Number(v.duration) || 0;
      });
      const firstVideo = videos[0];
      const videoRecord = await Video.create({
        id: playlistId,
        title: galleryTitle,
        filepath: firstVideo ? firstVideo.filepath : '',
        thumbnail_path: firstVideo?.thumbnail_path || '/images/playlist-thumbnail.svg',
        file_size: 0,
        duration: totalDuration,
        format: 'playlist',
        resolution: firstVideo?.resolution || '1280x720',
        user_id: userId
      });
      return { type: 'video', item: videoRecord };
    }

    return null;
  } catch (err) {
    console.error(`[Playlist Gallery Sync] Error syncing playlist ${playlistId}:`, err);
    return null;
  }
}

async function syncAllPlaylistsToGallery() {
  try {
    const playlists = await new Promise((resolve) => {
      db.all('SELECT id, user_id FROM playlists', [], (err, rows) => {
        if (err) return resolve([]);
        resolve(rows || []);
      });
    });
    for (const pl of playlists) {
      await syncPlaylistToGallery(pl.id, pl.user_id);
    }
    console.log(`[Playlist Gallery Sync] Synchronized ${playlists.length} playlist(s) into gallery.`);
  } catch (err) {
    console.error('[Playlist Gallery Sync] Error synchronizing all playlists:', err);
  }
}

// Auto-sync existing playlists on load
setTimeout(() => {
  syncAllPlaylistsToGallery().catch(() => {});
}, 3000);

/**
 * Automatically joins & saves playlist media to Gallery:
 * 1. Audio only: smooth normalization + silence trimming + musical acrossfade (~1.5s) -> M4A in Audio Gallery (audios)
 * 2. Video only: fast stream-copy / re-encode concat -> MP4 in Video Gallery (videos)
 * 3. Video + Audio: joined video + seamless joined audio muxed -> MP4 in Video Gallery (videos)
 *
 * All saved files receive the prefix "playlist - <Playlist Name>".
 */
async function savePlaylistMediaToGallery(playlistId, userId) {
  const fullPlaylist = await Playlist.findByIdWithMedia(playlistId);
  if (!fullPlaylist) throw new Error('Playlist tidak ditemukan');

  const videos = Array.isArray(fullPlaylist.videos) ? fullPlaylist.videos : [];
  const audios = Array.isArray(fullPlaylist.audios) ? fullPlaylist.audios : [];

  if (videos.length === 0 && audios.length === 0) {
    return { success: false, message: 'Playlist tidak memiliki media untuk disimpan' };
  }

  const cleanName = (fullPlaylist.name || 'Playlist').trim();
  const galleryTitle = `playlist - ${cleanName}`;

  // Resolve video disk paths
  const videoPaths = [];
  for (const v of videos) {
    const p = resolveMediaDiskPath(v.filepath);
    if (p && fs.existsSync(p)) videoPaths.push(p);
  }

  // Resolve audio disk paths
  const audioPaths = [];
  for (const a of audios) {
    const p = resolveMediaDiskPath(a.filepath);
    if (p && fs.existsSync(p)) audioPaths.push(p);
  }

  // Helper function to build seamless joined audio (with silence trimming & acrossfade)
  // Guaranteed YouTube Live standard: AAC-LC, 128kbps, 44.1kHz, 2 channels (stereo), clean PTS
  const buildSeamlessAudio = async (srcAudioPaths, targetOutPath) => {
    if (srcAudioPaths.length === 1) {
      // 1 audio: convert to clean standard AAC 44.1k stereo 128k (YouTube standard)
      await runFfmpeg((cmd) => {
        return cmd
          .input(srcAudioPaths[0])
          .outputOptions([
            '-c:a', 'aac',
            '-profile:a', 'aac_low',
            '-b:a', '128k',
            '-ar', '44100',
            '-ac', '2',
            '-af', 'aresample=async=1:first_pts=0',
            '-fflags', '+genpts',
            '-vn',
            '-movflags', '+faststart',
            '-y'
          ])
          .output(targetOutPath);
      });
      return targetOutPath;
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-audio-'));
    try {
      const TARGET_RATE = 44100;
      const normalizedPaths = [];

      for (let i = 0; i < srcAudioPaths.length; i++) {
        const inp = srcAudioPaths[i];
        const normPath = path.join(tempDir, `norm-${i}.m4a`);

        // Normalizing + removing dead silence at start and end for zero gaps
        let silSuccess = false;
        try {
          await runFfmpeg((cmd) => {
            return cmd
              .input(inp)
              .audioFilters([
                'silenceremove=start_periods=1:start_duration=0.05:start_threshold=-50dB',
                'areverse',
                'silenceremove=start_periods=1:start_duration=0.05:start_threshold=-50dB',
                'areverse'
              ])
              .outputOptions([
                '-c:a', 'aac',
                '-profile:a', 'aac_low',
                '-b:a', '128k',
                '-ar', String(TARGET_RATE),
                '-ac', '2',
                '-af', 'aresample=async=1:first_pts=0',
                '-vn',
                '-y'
              ])
              .output(normPath);
          });
          if (fs.existsSync(normPath) && fs.statSync(normPath).size > 1000) {
            silSuccess = true;
          }
        } catch (_) {}

        if (!silSuccess) {
          // Standard fallback normalization without silenceremove
          await runFfmpeg((cmd) => {
            return cmd
              .input(inp)
              .outputOptions([
                '-c:a', 'aac',
                '-profile:a', 'aac_low',
                '-b:a', '128k',
                '-ar', String(TARGET_RATE),
                '-ac', '2',
                '-af', 'aresample=async=1:first_pts=0',
                '-vn',
                '-y'
              ])
              .output(normPath);
          });
        }
        normalizedPaths.push(normPath);
      }

      // Step 2: Musical acrossfade (1.5s overlap)
      let durations = [];
      try {
        durations = await Promise.all(normalizedPaths.map(async (p) => {
          const meta = await ffprobeAsync(p);
          return Number(meta?.format?.duration || 0);
        }));
      } catch (_) {}

      const minDur = durations.length > 0 ? Math.min(...durations) : 0;
      const canCrossfade = normalizedPaths.length >= 2 && minDur >= 2.0;
      let crossfadeDone = false;

      if (canCrossfade) {
        try {
          const crossfadeDuration = Math.min(1.5, Math.max(0.4, parseFloat((minDur / 3).toFixed(1))));
          let filterComplex = '';
          let lastOut = '0:a';
          for (let i = 1; i < normalizedPaths.length; i++) {
            const nextOut = (i === normalizedPaths.length - 1) ? 'outa' : `a${i}`;
            filterComplex += `[${lastOut}][${i}:a]acrossfade=d=${crossfadeDuration}:c1=tri:c2=tri[${nextOut}];`;
            lastOut = nextOut;
          }
          filterComplex = filterComplex.replace(/;$/, '');

          let cmd = ffmpeg();
          normalizedPaths.forEach(p => { cmd = cmd.input(p); });
          await new Promise((resolve, reject) => {
            cmd
              .complexFilter(filterComplex)
              .outputOptions([
                '-map', '[outa]',
                '-c:a', 'aac',
                '-profile:a', 'aac_low',
                '-b:a', '128k',
                '-ar', String(TARGET_RATE),
                '-ac', '2',
                '-af', 'aresample=async=1:first_pts=0',
                '-fflags', '+genpts',
                '-movflags', '+faststart',
                '-y'
              ])
              .on('error', reject)
              .on('end', resolve)
              .save(targetOutPath);
          });

          if (fs.existsSync(targetOutPath) && fs.statSync(targetOutPath).size > 1000) {
            crossfadeDone = true;
          }
        } catch (crossErr) {
          console.warn('[Playlist Gallery] Acrossfade fallback to concat:', crossErr.message);
        }
      }

      // Concat fallback if acrossfade skipped or failed
      if (!crossfadeDone) {
        const concatTxt = path.join(tempDir, 'concat-list.txt');
        const lines = normalizedPaths.map(p => `file '${formatConcatPath(p)}'`);
        fs.writeFileSync(concatTxt, lines.join('\n'), 'utf8');

        await runFfmpeg((cmd) => {
          return cmd
            .input(concatTxt)
            .inputOptions(['-f', 'concat', '-safe', '0'])
            .outputOptions([
              '-c:a', 'aac',
              '-profile:a', 'aac_low',
              '-b:a', '128k',
              '-ar', '44100',
              '-ac', '2',
              '-af', 'aresample=async=1:first_pts=0',
              '-movflags', '+faststart',
              '-y'
            ])
            .output(targetOutPath);
        });
      }

      return targetOutPath;
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (_) {}
    }
  };

  // Helper function to normalize an individual video clip (720p 30fps + AAC Stereo)
  const normalizeSingleVideoClip = async (srcPath, outClipPath) => {
    let hasAudio = false;
    try {
      const meta = await ffprobeAsync(srcPath);
      hasAudio = Array.isArray(meta?.streams) && meta.streams.some(s => s.codec_type === 'audio');
    } catch (_) {}

    return new Promise((resolve, reject) => {
      const vf = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p';
      let args = [];
      if (hasAudio) {
        args = [
          '-i', srcPath,
          '-vf', vf,
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '22',
          '-g', '60',
          '-keyint_min', '30',
          '-sc_threshold', '0',
          '-c:a', 'aac',
          '-profile:a', 'aac_low',
          '-b:a', '128k',
          '-ar', '44100',
          '-ac', '2',
          '-af', 'aresample=async=1:first_pts=0',
          '-movflags', '+faststart',
          '-y',
          outClipPath
        ];
      } else {
        args = [
          '-i', srcPath,
          '-f', 'lavfi',
          '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-map', '0:v:0',
          '-map', '1:a:0',
          '-vf', vf,
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '22',
          '-g', '60',
          '-keyint_min', '30',
          '-sc_threshold', '0',
          '-c:a', 'aac',
          '-profile:a', 'aac_low',
          '-b:a', '128k',
          '-ar', '44100',
          '-ac', '2',
          '-shortest',
          '-movflags', '+faststart',
          '-y',
          outClipPath
        ];
      }

      const proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderrText = '';
      proc.stderr.on('data', d => { stderrText = (stderrText + d.toString()).slice(-2048); });
      proc.on('close', code => {
        if (code === 0 && fs.existsSync(outClipPath) && fs.statSync(outClipPath).size > 1000) {
          resolve(outClipPath);
        } else {
          reject(new Error(`Gagal normalisasi klip: ${stderrText.slice(-300)}`));
        }
      });
      proc.on('error', reject);
    });
  };

  // Helper function to build joined video (multi-video concat with YouTube Live AAC audio & smart normalization)
  const buildJoinedVideo = async (srcVideoPaths, targetOutPath) => {
    if (srcVideoPaths.length === 1) {
      await normalizeSingleVideoClip(srcVideoPaths[0], targetOutPath);
      return targetOutPath;
    }

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-gallery-norm-'));
    console.log(`[Playlist Gallery] Normalizing & joining ${srcVideoPaths.length} video(s)...`);

    try {
      const normalizedClips = [];
      for (let i = 0; i < srcVideoPaths.length; i++) {
        const clipOut = path.join(tempDir, `clip_${i}.mp4`);
        console.log(`[Playlist Gallery] Processing clip ${i + 1}/${srcVideoPaths.length}: ${srcVideoPaths[i]}`);
        await normalizeSingleVideoClip(srcVideoPaths[i], clipOut);
        normalizedClips.push(clipOut);
      }

      // Concat demuxer stream copy on guaranteed uniform clips
      const concatTxt = path.join(tempDir, 'concat_list.txt');
      const lines = normalizedClips.map(p => `file '${formatConcatPath(p)}'`);
      fs.writeFileSync(concatTxt, lines.join('\n'), 'utf8');

      await new Promise((resolve, reject) => {
        const concatArgs = [
          '-f', 'concat',
          '-safe', '0',
          '-i', concatTxt,
          '-c', 'copy',
          '-movflags', '+faststart',
          '-y',
          targetOutPath
        ];
        const proc = spawn(ffmpegPath, concatArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
        let stderrText = '';
        proc.stderr.on('data', d => { stderrText = (stderrText + d.toString()).slice(-2048); });
        proc.on('close', code => {
          if (code === 0 && fs.existsSync(targetOutPath) && fs.statSync(targetOutPath).size > 5000) {
            console.log(`[Playlist Gallery] ✅ Successfully saved joined video to: ${targetOutPath}`);
            resolve(targetOutPath);
          } else {
            reject(new Error(`Concat demuxer failed (code=${code}): ${stderrText.slice(-300)}`));
          }
        });
        proc.on('error', reject);
      });

      return targetOutPath;
    } finally {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
    }
  };

  // CASE 1: Audio Only -> Save to Audio Gallery (as AAC standard) AND ready-to-stream Video Gallery
  if (videoPaths.length === 0 && audioPaths.length > 0) {
    const audiosDir = path.join(__dirname, 'public', 'uploads', 'audios');
    fs.mkdirSync(audiosDir, { recursive: true });
    const outputFilename = `playlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.aac`;
    const outputPath = path.join(audiosDir, outputFilename);

    await buildSeamlessAudio(audioPaths, outputPath);

    const meta = await ffprobeAsync(outputPath).catch(() => null);
    const duration = meta?.format?.duration ? Math.round(parseFloat(meta.format.duration)) : 0;
    const fileSize = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;

    const audioRecord = await Audio.create({
      title: galleryTitle,
      filepath: `/uploads/audios/${outputFilename}`,
      file_size: fileSize,
      duration: duration,
      format: 'AAC',
      user_id: userId
    });

    // Also generate a ready-to-livestream 720p 30fps MP4 video with YouTube AAC standard audio
    let videoRecord = null;
    try {
      const videosDir = path.join(__dirname, 'public', 'uploads', 'videos');
      fs.mkdirSync(videosDir, { recursive: true });
      const videoFilename = `playlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
      const videoOutputPath = path.join(videosDir, videoFilename);

      await runFfmpeg((cmd) => {
        return cmd
          .input('color=c=black:s=1280x720:r=30')
          .inputOptions(['-f', 'lavfi'])
          .input(outputPath)
          .outputOptions([
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-tune', 'stillimage',
            '-b:v', '1500k',
            '-pix_fmt', 'yuv420p',
            '-g', '60',
            '-c:a', 'copy',
            '-shortest',
            '-movflags', '+faststart',
            '-y'
          ])
          .output(videoOutputPath);
      });

      const hrs = Math.floor(duration / 3600);
      const mins = Math.floor((duration % 3600) / 60);
      const secs = Math.floor(duration % 60);
      const durationStr = hrs > 0 
        ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      let thumbnailRelative = null;
      try {
        const thumbName = `thumb-playlist-${Date.now()}.jpg`;
        await generateThumbnail(videoOutputPath, thumbName);
        thumbnailRelative = `/uploads/thumbnails/${thumbName}`;
      } catch (_) {}

      videoRecord = await Video.create({
        title: galleryTitle,
        filename: videoFilename,
        filepath: `/uploads/videos/${videoFilename}`,
        thumbnail_path: thumbnailRelative,
        file_size: fs.existsSync(videoOutputPath) ? fs.statSync(videoOutputPath).size : 0,
        duration: durationStr,
        format: 'mp4',
        resolution: '1280x720',
        user_id: userId
      });
    } catch (vErr) {
      console.warn('[Playlist Gallery] Warning creating video wrapper for audio-only playlist:', vErr.message);
    }

    return {
      success: true,
      type: 'audio',
      message: `Berhasil menyimpan playlist audio AAC Standar YouTube ke Galeri: "${galleryTitle}"`,
      item: audioRecord,
      videoItem: videoRecord
    };
  }

  // CASE 2: Video Only -> Save to Video Gallery with YouTube Live standard AAC audio
  if (videoPaths.length > 0 && audioPaths.length === 0) {
    const videosDir = path.join(__dirname, 'public', 'uploads', 'videos');
    fs.mkdirSync(videosDir, { recursive: true });
    const outputFilename = `playlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
    const outputPath = path.join(videosDir, outputFilename);

    await buildJoinedVideo(videoPaths, outputPath);

    const meta = await ffprobeAsync(outputPath).catch(() => null);
    const durationSeconds = Math.round(Number(meta?.format?.duration || 0));
    const fileSize = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
    const hrs = Math.floor(durationSeconds / 3600);
    const mins = Math.floor((durationSeconds % 3600) / 60);
    const secs = Math.floor(durationSeconds % 60);
    const durationStr = hrs > 0 
      ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    let thumbnailRelative = null;
    try {
      const thumbName = `thumb-playlist-${Date.now()}.jpg`;
      await generateThumbnail(outputPath, thumbName);
      thumbnailRelative = `/uploads/thumbnails/${thumbName}`;
    } catch (_) {}

    const videoStream = meta?.streams?.find(s => s.codec_type === 'video');
    const resolution = videoStream ? `${videoStream.width}x${videoStream.height}` : '1280x720';

    const videoRecord = await Video.create({
      title: galleryTitle,
      filename: outputFilename,
      filepath: `/uploads/videos/${outputFilename}`,
      thumbnail_path: thumbnailRelative,
      file_size: fileSize,
      duration: durationStr,
      format: 'mp4',
      resolution: resolution,
      user_id: userId
    });

    return {
      success: true,
      type: 'video',
      message: `Berhasil menyimpan playlist video (AAC Standar YouTube) ke Galeri: "${galleryTitle}"`,
      item: videoRecord
    };
  }

  // CASE 3: Combined Video + Audio -> Save to Video Gallery with YouTube Live standard AAC audio
  if (videoPaths.length > 0 && audioPaths.length > 0) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-combo-'));
    try {
      const tempVideo = path.join(tempDir, 'temp-video.mp4');
      const tempAudio = path.join(tempDir, 'temp-audio.m4a');

      await buildJoinedVideo(videoPaths, tempVideo);
      await buildSeamlessAudio(audioPaths, tempAudio);

      const videosDir = path.join(__dirname, 'public', 'uploads', 'videos');
      fs.mkdirSync(videosDir, { recursive: true });
      const outputFilename = `playlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
      const outputPath = path.join(videosDir, outputFilename);

      const videoMeta = await ffprobeAsync(tempVideo).catch(() => null);
      const audioMeta = await ffprobeAsync(tempAudio).catch(() => null);
      const videoDur = Number(videoMeta?.format?.duration || 0);
      const audioDur = Number(audioMeta?.format?.duration || 0);

      await runFfmpeg((cmd) => {
        cmd.input(tempVideo);
        if (audioDur < videoDur - 1) {
          cmd.input(tempAudio).inputOptions(['-stream_loop', '-1']);
        } else {
          cmd.input(tempAudio);
        }
        return cmd
          .outputOptions([
            '-map', '0:v:0',
            '-map', '1:a:0',
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-profile:a', 'aac_low',
            '-b:a', '128k',
            '-ar', '44100',
            '-ac', '2',
            '-af', 'aresample=async=1:first_pts=0',
            '-shortest',
            '-movflags', '+faststart',
            '-y'
          ])
          .output(outputPath);
      });

      const meta = await ffprobeAsync(outputPath).catch(() => null);
      const durationSeconds = Math.round(Number(meta?.format?.duration || 0));
      const fileSize = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
      const hrs = Math.floor(durationSeconds / 3600);
      const mins = Math.floor((durationSeconds % 3600) / 60);
      const secs = Math.floor(durationSeconds % 60);
      const durationStr = hrs > 0 
        ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      let thumbnailRelative = null;
      try {
        const thumbName = `thumb-playlist-${Date.now()}.jpg`;
        await generateThumbnail(outputPath, thumbName);
        thumbnailRelative = `/uploads/thumbnails/${thumbName}`;
      } catch (_) {}

      const videoStream = meta?.streams?.find(s => s.codec_type === 'video');
      const resolution = videoStream ? `${videoStream.width}x${videoStream.height}` : '1280x720';

      const videoRecord = await Video.create({
        title: galleryTitle,
        filename: outputFilename,
        filepath: `/uploads/videos/${outputFilename}`,
        thumbnail_path: thumbnailRelative,
        file_size: fileSize,
        duration: durationStr,
        format: 'mp4',
        resolution: resolution,
        user_id: userId
      });

      return {
        success: true,
        type: 'video',
        message: `Berhasil menyimpan gabungan video + audio playlist (AAC Standar YouTube) ke Galeri: "${galleryTitle}"`,
        item: videoRecord
      };
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (_) {}
    }
  }

  return { success: false, message: 'Tidak ada media yang valid untuk disimpan' };
}

app.post('/api/playlists', isAuthenticated, [
  body('name').trim().isLength({ min: 1 }).withMessage('Playlist name is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const playlistData = {
      name: req.body.name,
      description: req.body.description || null,
      is_shuffle: req.body.shuffle === 'true' || req.body.shuffle === true,
      user_id: req.session.userId
    };

    const playlist = await Playlist.create(playlistData);

    // Add videos
    if (req.body.videos && Array.isArray(req.body.videos) && req.body.videos.length > 0) {
      for (let i = 0; i < req.body.videos.length; i++) {
        await Playlist.addVideo(playlist.id, req.body.videos[i], i + 1);
      }
    }

    // Add audios
    if (req.body.audios && Array.isArray(req.body.audios) && req.body.audios.length > 0) {
      for (let i = 0; i < req.body.audios.length; i++) {
        await Playlist.addAudio(playlist.id, req.body.audios[i], i + 1);
      }
    }

    // Sync to gallery: Audio saja -> Galeri Audio, Video saja & Video+Audio -> Galeri Video
    await syncPlaylistToGallery(playlist.id, req.session.userId);

    res.json({
      success: true,
      playlist,
      message: 'Playlist berhasil dibuat dan tersimpan di galeri!'
    });
  } catch (error) {
    console.error('Error creating playlist:', error);
    res.status(500).json({ success: false, error: 'Failed to create playlist' });
  }
});

app.post('/api/playlists/:id/save-to-gallery', isAuthenticated, async (req, res) => {
  try {
    const playlist = await Playlist.findById(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist tidak ditemukan' });
    }
    if (playlist.user_id !== req.session.userId && req.session.userRole !== 'admin') {
      return res.status(403).json({ success: false, error: 'Tidak memiliki akses' });
    }

    const result = await savePlaylistMediaToGallery(req.params.id, req.session.userId);
    res.json(result);
  } catch (error) {
    console.error('Error saving playlist to gallery:', error);
    res.status(500).json({ success: false, error: error.message || 'Gagal menyimpan playlist ke galeri' });
  }
});

app.get('/api/playlists/:id', isAuthenticated, async (req, res) => {
  try {
    const playlist = await Playlist.findByIdWithMedia(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    playlist.shuffle = playlist.is_shuffle;

    res.json({ success: true, playlist });
  } catch (error) {
    console.error('Error fetching playlist:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch playlist' });
  }
});

app.put('/api/playlists/:id', isAuthenticated, [
  body('name').trim().isLength({ min: 1 }).withMessage('Playlist name is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const playlist = await Playlist.findById(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    const updateData = {
      name: req.body.name,
      description: req.body.description || null,
      is_shuffle: req.body.shuffle === 'true' || req.body.shuffle === true
    };

    const updatedPlaylist = await Playlist.update(req.params.id, updateData);

    // Update videos
    if (req.body.videos && Array.isArray(req.body.videos)) {
      const existingVideos = await Playlist.findByIdWithVideos(req.params.id);
      if (existingVideos && existingVideos.videos) {
        for (const video of existingVideos.videos) {
          await Playlist.removeVideo(req.params.id, video.id);
        }
      }

      for (let i = 0; i < req.body.videos.length; i++) {
        await Playlist.addVideo(req.params.id, req.body.videos[i], i + 1);
      }
    }

    // Update audios
    if (req.body.audios && Array.isArray(req.body.audios)) {
      await Playlist.clearAudios(req.params.id);

      for (let i = 0; i < req.body.audios.length; i++) {
        await Playlist.addAudio(req.params.id, req.body.audios[i], i + 1);
      }
    }

    // Sync updated playlist to gallery
    await syncPlaylistToGallery(req.params.id, req.session.userId);

    res.json({ success: true, playlist: updatedPlaylist });
  } catch (error) {
    console.error('Error updating playlist:', error);
    res.status(500).json({ success: false, error: 'Failed to update playlist' });
  }
});

app.delete('/api/playlists/:id', isAuthenticated, async (req, res) => {
  try {
    const playlist = await Playlist.findById(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    await Playlist.delete(req.params.id);
    await new Promise((resolve) => {
      db.run('DELETE FROM videos WHERE id = ?', [req.params.id], () => resolve());
    });
    await new Promise((resolve) => {
      db.run('DELETE FROM audios WHERE id = ?', [req.params.id], () => resolve());
    });
    res.json({ success: true, message: 'Playlist deleted successfully' });
  } catch (error) {
    console.error('Error deleting playlist:', error);
    res.status(500).json({ success: false, error: 'Failed to delete playlist' });
  }
});

app.post('/api/playlists/:id/videos', isAuthenticated, [
  body('videoId').notEmpty().withMessage('Video ID is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const playlist = await Playlist.findById(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    const video = await Video.findById(req.body.videoId);
    if (!video || video.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Video not found' });
    }

    const position = await Playlist.getNextPosition(req.params.id);
    await Playlist.addVideo(req.params.id, req.body.videoId, position);

    res.json({ success: true, message: 'Video added to playlist' });
  } catch (error) {
    console.error('Error adding video to playlist:', error);
    res.status(500).json({ success: false, error: 'Failed to add video to playlist' });
  }
});

app.delete('/api/playlists/:id/videos/:videoId', isAuthenticated, async (req, res) => {
  try {
    const playlist = await Playlist.findById(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    await Playlist.removeVideo(req.params.id, req.params.videoId);
    res.json({ success: true, message: 'Video removed from playlist' });
  } catch (error) {
    console.error('Error removing video from playlist:', error);
    res.status(500).json({ success: false, error: 'Failed to remove video from playlist' });
  }
});

app.put('/api/playlists/:id/videos/reorder', isAuthenticated, [
  body('videoPositions').isArray().withMessage('Video positions must be an array')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const playlist = await Playlist.findById(req.params.id);
    if (!playlist) {
      return res.status(404).json({ success: false, error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    await Playlist.updateVideoPositions(req.params.id, req.body.videoPositions);
    res.json({ success: true, message: 'Video order updated' });
  } catch (error) {
    console.error('Error reordering videos:', error);
    res.status(500).json({ success: false, error: 'Failed to reorder videos' });
  }
});

app.get('/api/server-time', (req, res) => {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[now.getMonth()];
  const year = now.getFullYear();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const formattedTime = `${day} ${month} ${year} ${hours}:${minutes}:${seconds}`;
  res.json({
    serverTime: now.toISOString(),
    formattedTime: formattedTime
  });
});

// Audio API Routes
app.post('/api/audios/upload', isAuthenticated, (req, res, next) => {
  uploadAudio.single('audio')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          error: 'File too large. Maximum size is 500MB.'
        });
      }
      return res.status(400).json({
        success: false,
        error: err.message
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No audio file provided'
      });
    }

    const originalTitle = path.parse(req.file.originalname).name;
    const filePath = `/uploads/audios/${req.file.filename}`;
    const fileSize = req.file.size;
    const format = path.extname(req.file.filename).replace('.', '').toUpperCase();

    // Check if user wants to skip conversion (for faster upload but higher CPU during streaming)
    const skipConversion = req.body.skipConversion === 'true';

    const audioData = {
      title: originalTitle,
      filepath: filePath,
      file_size: fileSize,
      duration: 0,
      format,
      user_id: req.session.userId
    };

    const audio = await Audio.create(audioData);

    res.json({
      success: true,
      message: skipConversion
        ? 'Audio uploaded (tanpa konversi)'
        : 'Audio uploaded. Optimasi sedang diproses di background.',
      audio
    });

    queueAudioProcessing(req.app, audio.id, filePath, req.file.filename, skipConversion);

  } catch (error) {
    console.error('Audio upload error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to upload audio'
    });
  }
});

app.get('/api/audios', isAuthenticated, async (req, res) => {
  try {
    const audios = await Audio.findAll(req.session.userId);
    res.json({ success: true, audios });
  } catch (error) {
    console.error('Error fetching audios:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch audios' });
  }
});

// Get single audio by ID (used by visualizer preview)
app.get('/api/audios/:id', isAuthenticated, async (req, res) => {
  try {
    const audio = await Audio.findById(req.params.id);
    if (!audio || audio.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Audio not found' });
    }
    res.json({ success: true, audio });
  } catch (error) {
    console.error('Error fetching audio:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch audio' });
  }
});

/**
 * Audio Joiner — merge an arbitrary list of audio IDs into a single seamless
 * AAC file in the audio gallery. Used by the Render tab so users can prepare
 * a long single-track audio without going through the playlist module.
 *
 * Body:
 *   audioIds: string[]   required, at least 1
 *   title:    string     optional, default "playlist - <timestamp>"
 *
 * Output is encoded with the concat filter so track boundaries are
 * sample-accurate (no MP3/AAC encoder padding gap).
 */
app.post('/api/audios/joiner', isAuthenticated, [
  body('audioIds').isArray({ min: 1 }).withMessage('At least one audio is required'),
  body('title').optional().isString().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const audioIds = req.body.audioIds.filter(id => typeof id === 'string' && id.trim() !== '');
    if (audioIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No valid audio IDs provided' });
    }

    // Load each audio in order, validating ownership and resolving disk paths
    const audioPaths = [];
    const orderedTitles = [];
    for (const id of audioIds) {
      const audio = await Audio.findById(id);
      if (!audio) continue;
      if (audio.user_id !== req.session.userId) {
        return res.status(403).json({ success: false, error: 'Not authorized for one or more audios' });
      }
      if (!audio.filepath) continue;

      const onDisk = path.join(__dirname, 'public', audio.filepath.replace(/^\/+/, ''));
      if (fs.existsSync(onDisk)) {
        audioPaths.push(onDisk);
        orderedTitles.push(audio.title || 'audio');
      } else {
        console.warn('[audio-joiner] Skipping missing audio file:', onDisk);
      }
    }

    if (audioPaths.length === 0) {
      return res.status(400).json({ success: false, error: 'All requested audio files are missing on disk' });
    }

    // Storage limit guard (best-effort estimate based on combined input size)
    let estimatedSize = 0;
    audioPaths.forEach(p => {
      try { estimatedSize += fs.statSync(p).size; } catch (_) { /* noop */ }
    });
    const storageLimit = await StorageService.getUserStorageLimit(req.session.userId);
    if (storageLimit && storageLimit > 0) {
      const result = await StorageService.canUpload(req.session.userId, estimatedSize);
      if (!result.allowed) {
        return res.status(413).json({
          success: false,
          error: 'Storage limit exceeded',
          message: `Storage limit exceeded. Current usage: ${StorageService.formatBytes(result.currentUsage)}, Limit: ${StorageService.formatBytes(result.limit)}`
        });
      }
    }

    // Output path under the audios gallery folder
    const audiosDir = path.join(__dirname, 'public', 'uploads', 'audios');
    if (!fs.existsSync(audiosDir)) {
      fs.mkdirSync(audiosDir, { recursive: true });
    }
    const outputFilename = `playlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.m4a`;
    const outputPath = path.join(audiosDir, outputFilename);

    // Robust audio join using intermediate normalized files + concat demuxer.
    //
    // The complex filter approach (concat filter) fails frequently because:
    // 1. Mixed formats (MP3 vs M4A vs WAV) cause stream mismatch errors
    // 2. Windows paths with spaces break filter graph parsing
    // 3. Variable bitrate / channel layout differences crash the filter
    //
    // Instead, we normalize each audio to a common format first, then use
    // the concat demuxer which is much more reliable.
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-joiner-'));
    
    try {
      const TARGET_RATE = 44100;
      console.log('[audio-joiner] Work dir:', workDir);
      console.log('[audio-joiner] Input files:', audioPaths.length);

      // Step 1: Normalize each audio to the same format (AAC, 44100Hz, stereo)
      const normalizedPaths = [];
      for (let i = 0; i < audioPaths.length; i++) {
        const inputPath = audioPaths[i];
        const normalizedPath = path.join(workDir, `normalized-${i}.m4a`);
        
        console.log(`[audio-joiner] Normalizing ${i + 1}/${audioPaths.length}: ${path.basename(inputPath)}`);
        
        await new Promise((resolve, reject) => {
          let stderrBuffer = '';
          ffmpeg()
            .input(inputPath)
            .outputOptions([
              '-c:a', 'aac',
              '-b:a', '192k',
              '-ar', String(TARGET_RATE),
              '-ac', '2',
              '-vn',
              '-y'
            ])
            .on('start', (cmd) => console.log(`[audio-joiner] normalize cmd: ${cmd}`))
            .on('stderr', (line) => { stderrBuffer = (stderrBuffer + '\n' + line).slice(-2000); })
            .on('error', (err) => {
              console.error(`[audio-joiner] normalize error for file ${i}:`, err.message, stderrBuffer);
              reject(new Error(`Failed to normalize audio ${i + 1} (${path.basename(inputPath)}): ${err.message}`));
            })
            .on('end', () => {
              console.log(`[audio-joiner] Normalized ${i + 1}/${audioPaths.length} ✓`);
              resolve();
            })
            .save(normalizedPath);
        });
        
        normalizedPaths.push(normalizedPath);
      }

      // Step 2: Smooth Join using acrossfade (eliminates dead-air gaps between tracks)
      let durations = [];
      try {
        durations = await Promise.all(normalizedPaths.map(async (p) => {
          const meta = await ffprobeAsync(p);
          return Number(meta?.format?.duration || 0);
        }));
      } catch (_) {}

      const minDur = durations.length > 0 ? Math.min(...durations) : 0;
      const canCrossfade = normalizedPaths.length >= 2 && minDur >= 2.5;
      let crossfadeSuccess = false;

      if (canCrossfade) {
        try {
          const crossfadeDuration = Math.min(1.5, Math.max(0.5, parseFloat((minDur / 3).toFixed(1))));
          console.log(`[audio-joiner] Attempting smooth acrossfade transition (${crossfadeDuration}s) between ${normalizedPaths.length} tracks...`);

          let filterComplex = '';
          let lastOut = '0:a';
          for (let i = 1; i < normalizedPaths.length; i++) {
            const nextOut = (i === normalizedPaths.length - 1) ? 'outa' : `a${i}`;
            filterComplex += `[${lastOut}][${i}:a]acrossfade=d=${crossfadeDuration}:c1=tri:c2=tri[${nextOut}];`;
            lastOut = nextOut;
          }
          filterComplex = filterComplex.replace(/;$/, '');

          await new Promise((resolve, reject) => {
            let stderrBuffer = '';
            let cmd = ffmpeg();
            normalizedPaths.forEach(p => {
              cmd = cmd.input(p);
            });

            cmd
              .complexFilter(filterComplex)
              .outputOptions([
                '-map', '[outa]',
                '-c:a', 'aac',
                '-b:a', '192k',
                '-ar', String(TARGET_RATE),
                '-ac', '2',
                '-movflags', '+faststart',
                '-y'
              ])
              .on('stderr', (line) => { stderrBuffer = (stderrBuffer + '\n' + line).slice(-2000); })
              .on('error', (err) => {
                console.warn('[audio-joiner] acrossfade warning, falling back to concat:', err.message);
                reject(err);
              })
              .on('end', () => {
                console.log('[audio-joiner] Seamless acrossfade completed ✓');
                resolve();
              })
              .save(outputPath);
          });

          if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 1000) {
            crossfadeSuccess = true;
          }
        } catch (fadeErr) {
          console.warn('[audio-joiner] Smooth crossfade failed, will use concat fallback:', fadeErr.message);
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        }
      }

      // Step 3: Fallback to concat demuxer if acrossfade skipped or failed
      if (!crossfadeSuccess) {
        console.log('[audio-joiner] Joining via concat demuxer...');
        const concatFilePath = path.join(workDir, 'concat-list.txt');
        const concatContent = normalizedPaths.map(p => {
          const safePath = p.replace(/\\/g, '/');
          return `file '${safePath}'`;
        }).join('\n');
        fs.writeFileSync(concatFilePath, concatContent, 'utf8');

        await new Promise((resolve, reject) => {
          let stderrBuffer = '';
          ffmpeg()
            .input(concatFilePath)
            .inputOptions(['-f', 'concat', '-safe', '0'])
            .outputOptions([
              '-c:a', 'copy',
              '-movflags', '+faststart',
              '-y'
            ])
            .on('stderr', (line) => { stderrBuffer = (stderrBuffer + '\n' + line).slice(-4000); })
            .on('error', (err) => reject(err))
            .on('end', () => {
              console.log('[audio-joiner] Concat join completed ✓');
              resolve();
            })
            .save(outputPath);
        });
      }

    } finally {
      // Cleanup temp normalized files
      try {
        const tempFiles = fs.readdirSync(workDir);
        tempFiles.forEach(f => {
          try { fs.unlinkSync(path.join(workDir, f)); } catch (_) {}
        });
        fs.rmdirSync(workDir);
        console.log('[audio-joiner] Cleanup done');
      } catch (_) { /* noop */ }
    }

    // Probe duration of the rendered file
    const metadata = await new Promise((resolve, reject) => {
      ffmpeg.ffprobe(outputPath, (err, data) => err ? reject(err) : resolve(data));
    }).catch(() => null);

    const duration = metadata && metadata.format && metadata.format.duration
      ? Math.round(parseFloat(metadata.format.duration))
      : 0;
    const fileSize = fs.statSync(outputPath).size;

    // Default name keeps joined audios distinguishable from regular uploads
    let title = (req.body.title || '').trim();
    if (!title) {
      title = `playlist - ${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
    }

    const audioData = {
      title,
      filepath: `/uploads/audios/${outputFilename}`,
      file_size: fileSize,
      duration,
      format: 'M4A',
      user_id: req.session.userId
    };

    const audio = await Audio.create(audioData);

    res.json({
      success: true,
      message: `Joined ${audioPaths.length} audio file(s) into the gallery`,
      audio,
      sources: orderedTitles
    });
  } catch (error) {
    console.error('Error in audio joiner:', error);
    // Surface ffmpeg's first useful line so the UI no longer just says
    // "Failed to join audio" when sample rates / channel layouts mismatch
    const root = (error && error.message) ? String(error.message) : 'Failed to join audio';
    const firstLine = root.split('\n').find(l => l.trim().length > 0) || 'Failed to join audio';
    res.status(500).json({
      success: false,
      error: 'Failed to join audio',
      message: firstLine.slice(0, 500)
    });
  }
});

// ==========================================
// VIDEO JOINER ENDPOINT
// Joins multiple selected videos into 1 video file in gallery
// ==========================================
app.post('/api/videos/joiner', isAuthenticated, [
  body('videoIds').isArray({ min: 1 }).withMessage('Pilih minimal 1 video'),
  body('title').optional().isString().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }

    const videoIds = (req.body.videoIds || []).filter(id => typeof id === 'string' && id.trim() !== '');
    if (videoIds.length < 2) {
      return res.status(400).json({ success: false, error: 'Pilih minimal 2 video untuk digabung' });
    }

    const isUserAdmin = req.session.userRole === 'admin';
    const currentUserId = req.session.userId;

    // Load each video, validate ownership, resolve disk path
    const videoPaths = [];
    const orderedTitles = [];
    for (const id of videoIds) {
      const vid = await Video.findById(id);
      if (!vid) continue;
      if (!isUserAdmin && vid.user_id && String(vid.user_id) !== String(currentUserId)) {
        return res.status(403).json({ success: false, error: 'Tidak memiliki akses ke satu atau lebih video' });
      }
      const diskPath = resolveMediaDiskPath(vid.filepath);
      if (diskPath && fs.existsSync(diskPath)) {
        videoPaths.push(diskPath);
        orderedTitles.push(vid.title || path.basename(diskPath));
      } else {
        console.warn('[video-joiner] Missing video file on disk:', diskPath);
      }
    }

    if (videoPaths.length < 2) {
      return res.status(400).json({ success: false, error: 'File video tidak lengkap di storage (minimal 2 file)' });
    }

    // Storage limit check
    let estimatedSize = 0;
    videoPaths.forEach(p => {
      try { estimatedSize += fs.statSync(p).size; } catch (_) {}
    });
    const storageLimit = await StorageService.getUserStorageLimit(currentUserId);
    if (storageLimit && storageLimit > 0) {
      const checkResult = await StorageService.canUpload(currentUserId, estimatedSize);
      if (!checkResult.allowed) {
        return res.status(413).json({
          success: false,
          error: 'Storage limit exceeded',
          message: `Kapasitas penyimpanan tidak cukup. Penggunaan: ${StorageService.formatBytes(checkResult.currentUsage)}, Batas: ${StorageService.formatBytes(checkResult.limit)}`
        });
      }
    }

    const videosDir = path.join(__dirname, 'public', 'uploads', 'videos');
    fs.mkdirSync(videosDir, { recursive: true });
    const outputFilename = `video-joined-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
    const outputPath = path.join(videosDir, outputFilename);

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-joiner-'));

    try {
      console.log('[video-joiner] Starting video join for', videoPaths.length, 'videos');
      const concatFile = path.join(workDir, 'videos.txt');
      const lines = videoPaths.map(p => `file '${formatConcatPath(p)}'`);
      fs.writeFileSync(concatFile, lines.join('\n'), 'utf8');

      // Step 1: Try ultra-fast stream copy concat first
      let copySuccess = false;
      try {
        console.log('[video-joiner] Attempting fast stream copy concat...');
        await runFfmpeg((cmd) => {
          return cmd
            .input(concatFile)
            .inputOptions(['-f', 'concat', '-safe', '0'])
            .outputOptions(['-c', 'copy', '-movflags', '+faststart'])
            .output(outputPath);
        });

        if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 10000) {
          copySuccess = true;
          console.log('[video-joiner] Stream copy concat succeeded ✓');
        }
      } catch (copyErr) {
        console.warn('[video-joiner] Stream copy failed, re-encoding fallback:', copyErr.message);
      }

      // Step 2: Fallback to re-encode if stream copy fails (e.g. mixed codecs/resolutions)
      if (!copySuccess) {
        console.log('[video-joiner] Re-encoding videos with libx264 veryfast...');
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

        await runFfmpeg((cmd) => {
          return cmd
            .input(concatFile)
            .inputOptions(['-f', 'concat', '-safe', '0'])
            .outputOptions([
              '-c:v', 'libx264',
              '-preset', 'veryfast',
              '-crf', '23',
              '-pix_fmt', 'yuv420p',
              '-c:a', 'aac',
              '-b:a', '192k',
              '-movflags', '+faststart'
            ])
            .output(outputPath);
        });
      }

      // Probing output metadata
      const meta = await ffprobeAsync(outputPath);
      const durationSeconds = Math.round(Number(meta?.format?.duration || 0));
      const fileSize = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;

      const hrs = Math.floor(durationSeconds / 3600);
      const mins = Math.floor((durationSeconds % 3600) / 60);
      const secs = Math.floor(durationSeconds % 60);
      const durationStr = hrs > 0 
        ? `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      // Generate thumbnail
      let thumbnailRelative = null;
      try {
        const thumbName = `thumb-video-joined-${Date.now()}.jpg`;
        await generateThumbnail(outputPath, thumbName);
        thumbnailRelative = `/uploads/thumbnails/${thumbName}`;
      } catch (thumbErr) {
        console.warn('[video-joiner] Thumbnail generation warning:', thumbErr.message);
      }

      const videoTitle = (req.body.title && req.body.title.trim()) 
        ? req.body.title.trim() 
        : `video-joined - ${new Date().toLocaleString('id-ID', { hour12: false }).replace(/[\/,: ]/g, '-')}`;

      const videoStream = meta?.streams?.find(s => s.codec_type === 'video');
      const resolution = videoStream ? `${videoStream.width}x${videoStream.height}` : '1920x1080';

      const newVideo = await Video.create({
        title: videoTitle,
        filename: outputFilename,
        filepath: `/uploads/videos/${outputFilename}`,
        thumbnail_path: thumbnailRelative,
        file_size: fileSize,
        duration: durationStr,
        format: 'mp4',
        resolution: resolution,
        user_id: currentUserId
      });

      console.log('[video-joiner] Created video gallery record:', newVideo.id);

      return res.json({
        success: true,
        message: `Berhasil menggabungkan ${videoPaths.length} video ke galeri!`,
        video: newVideo,
        sources: orderedTitles
      });
    } finally {
      // Cleanup workDir
      try {
        const tempFiles = fs.readdirSync(workDir);
        tempFiles.forEach(f => {
          try { fs.unlinkSync(path.join(workDir, f)); } catch (_) {}
        });
        fs.rmdirSync(workDir);
      } catch (_) {}
    }
  } catch (error) {
    console.error('Error in video joiner:', error);
    return res.status(500).json({
      success: false,
      error: 'Gagal menggabungkan video',
      message: error.message || 'Terjadi kesalahan pada video joiner'
    });
  }
});

app.post('/api/audios/rename-folder', isAuthenticated, [
  body('folderName')
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Nama folder tidak valid'),
  body('audioIds')
    .isArray({ min: 1 })
    .withMessage('Tidak ada audio yang dipilih')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const folderName = req.body.folderName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    const audioIds = [...new Set(req.body.audioIds.filter(Boolean))];
    const updated = [];

    for (const audioId of audioIds) {
      const audio = await Audio.findById(audioId);
      if (!audio || audio.user_id !== req.session.userId) {
        continue;
      }
      await Audio.update(audioId, { folder_name: folderName });
      updated.push(audioId);
    }

    if (updated.length === 0) {
      return res.status(404).json({ success: false, error: 'Tidak ada audio yang bisa di-rename' });
    }

    res.json({
      success: true,
      message: `Folder audio renamed to ${folderName}`,
      updatedCount: updated.length
    });
  } catch (error) {
    console.error('Error renaming audio folder:', error);
    res.status(500).json({ success: false, error: 'Failed to rename audio folder' });
  }
});

app.post('/api/audios/:id/move', isAuthenticated, [
  body('folderName')
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Folder tujuan tidak valid')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const audio = await Audio.findById(req.params.id);
    if (!audio) {
      return res.status(404).json({ success: false, error: 'Audio not found' });
    }
    if (audio.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }

    const folderName = req.body.folderName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    const db = require('./db/database').getDb();

    // Query all other audios in this folder for this user to compute next auto-index
    const existingAudios = await new Promise((resolve) => {
      db.all(
        'SELECT id, title FROM audios WHERE user_id = ? AND LOWER(TRIM(folder_name)) = LOWER(?) AND id != ?',
        [req.session.userId, folderName, req.params.id],
        (err, rows) => {
          if (err) resolve([]);
          else resolve(rows || []);
        }
      );
    });

    const usedNumbers = new Set();
    const escaped = folderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^${escaped}\\s+(\\d+)$`, 'i');
    const existingTitlesLower = new Set(existingAudios.map(a => (a.title || '').trim().toLowerCase()));

    existingAudios.forEach(a => {
      const match = (a.title || '').trim().match(regex);
      if (match) {
        usedNumbers.add(parseInt(match[1], 10));
      }
    });

    let nextNum = 1;
    while (usedNumbers.has(nextNum) || existingTitlesLower.has(`${folderName} ${nextNum}`.toLowerCase())) {
      nextNum++;
    }
    const newTitle = `${folderName} ${nextNum}`;

    await Audio.update(req.params.id, { 
      folder_name: folderName,
      title: newTitle 
    });

    res.json({ 
      success: true, 
      message: `Audio berhasil dipindahkan ke folder "${folderName}" dan di-rename menjadi "${newTitle}"`,
      newTitle,
      folderName
    });
  } catch (error) {
    console.error('Error moving audio:', error);
    res.status(500).json({ success: false, error: 'Failed to move audio' });
  }
});

app.post('/api/audios/batch-move', isAuthenticated, [
  body('folderName')
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage('Folder tujuan tidak valid'),
  body('ids')
    .isArray({ min: 1 })
    .withMessage('Pilih minimal satu audio untuk dipindahkan')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const { ids } = req.body;
    const folderName = req.body.folderName.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    const db = require('./db/database').getDb();

    // Verify all requested audios belong to current user
    const placeholders = ids.map(() => '?').join(',');
    const userAudios = await new Promise((resolve, reject) => {
      db.all(
        `SELECT id, title, folder_name FROM audios WHERE user_id = ? AND id IN (${placeholders})`,
        [req.session.userId, ...ids],
        (err, rows) => {
          if (err) return reject(err);
          resolve(rows || []);
        }
      );
    });

    if (userAudios.length === 0) {
      return res.status(404).json({ success: false, error: 'Tidak ada audio yang valid untuk dipindahkan' });
    }

    // Preserve the order of requested ids
    const audioMap = new Map(userAudios.map(a => [String(a.id), a]));
    const orderedAudios = ids.map(id => audioMap.get(String(id))).filter(Boolean);

    // Query existing audios in target folder for this user (excluding the ones being moved)
    const existingAudios = await new Promise((resolve, reject) => {
      db.all(
        `SELECT id, title FROM audios WHERE user_id = ? AND LOWER(TRIM(folder_name)) = LOWER(?) AND id NOT IN (${placeholders})`,
        [req.session.userId, folderName, ...ids],
        (err, rows) => {
          if (err) return reject(err);
          resolve(rows || []);
        }
      );
    });

    const usedNumbers = new Set();
    const escaped = folderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^${escaped}\\s+(\\d+)$`, 'i');
    const existingTitlesLower = new Set(existingAudios.map(a => (a.title || '').trim().toLowerCase()));

    existingAudios.forEach(a => {
      const match = (a.title || '').trim().match(regex);
      if (match) {
        usedNumbers.add(parseInt(match[1], 10));
      }
    });

    let nextNum = 1;
    for (const a of orderedAudios) {
      while (usedNumbers.has(nextNum) || existingTitlesLower.has(`${folderName} ${nextNum}`.toLowerCase())) {
        nextNum++;
      }
      const newTitle = `${folderName} ${nextNum}`;
      usedNumbers.add(nextNum);
      existingTitlesLower.add(newTitle.toLowerCase());

      await Audio.update(a.id, {
        folder_name: folderName,
        title: newTitle
      });
      nextNum++;
    }

    res.json({
      success: true,
      message: `${orderedAudios.length} audio berhasil dipindahkan ke folder "${folderName}"`,
      movedCount: orderedAudios.length,
      folderName
    });
  } catch (error) {
    console.error('Error batch moving audios:', error);
    res.status(500).json({ success: false, error: 'Gagal memindahkan audio' });
  }
});

app.post('/api/audios/:id/rename', isAuthenticated, [
  body('title').trim().isLength({ min: 1 }).withMessage('Title cannot be empty')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }
    const audio = await Audio.findById(req.params.id);
    if (!audio) {
      return res.status(404).json({ success: false, error: 'Audio not found' });
    }
    if (audio.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    await Audio.update(req.params.id, { title: req.body.title });
    res.json({ success: true, message: 'Audio renamed successfully' });
  } catch (error) {
    console.error('Error renaming audio:', error);
    res.status(500).json({ success: false, error: 'Failed to rename audio' });
  }
});

app.post('/api/audios/delete-folder', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const audioIds = Array.isArray(req.body?.audioIds) ? req.body.audioIds : [];
    if (audioIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No audios selected' });
    }

    const deleted = [];
    for (const audioId of audioIds) {
      const audio = await Audio.findById(audioId);
      if (!audio || audio.user_id !== req.session.userId) {
        continue;
      }
      await Audio.delete(audioId);
      deleted.push(audioId);
    }

    res.json({
      success: true,
      message: `${deleted.length} audio deleted successfully`,
      deletedCount: deleted.length
    });
  } catch (error) {
    console.error('Error deleting audio folder:', error);
    res.status(500).json({ success: false, error: 'Failed to delete folder audios' });
  }
});

app.post('/api/audios/delete-all', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const audios = await Audio.findAll(req.session.userId);
    for (const audio of audios) {
      await Audio.delete(audio.id);
    }

    res.json({
      success: true,
      message: `${audios.length} audio deleted successfully`,
      deletedCount: audios.length
    });
  } catch (error) {
    console.error('Error deleting all audios:', error);
    res.status(500).json({ success: false, error: 'Failed to delete all audios' });
  }
});

app.delete('/api/audios/:id', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const audioId = req.params.id;
    if (audioId === 'folder' || audioId === 'all') {
      return next();
    }
    const audio = await Audio.findById(audioId);
    if (!audio) {
      return res.status(404).json({ success: false, error: 'Audio not found' });
    }
    if (audio.user_id !== req.session.userId && req.user.user_role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Not authorized' });
    }
    await Audio.delete(audioId);
    res.json({ success: true, message: 'Audio deleted successfully' });
  } catch (error) {
    console.error('Error deleting audio:', error);
    res.status(500).json({ success: false, error: 'Failed to delete audio' });
  }
});

app.delete('/api/audios/folder', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const audioIds = Array.isArray(req.body?.audioIds) ? req.body.audioIds : [];
    if (audioIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No audios selected' });
    }

    const deleted = [];
    for (const audioId of audioIds) {
      const audio = await Audio.findById(audioId);
      if (!audio || audio.user_id !== req.session.userId) {
        continue;
      }
      await Audio.delete(audioId);
      deleted.push(audioId);
    }

    res.json({
      success: true,
      message: `${deleted.length} audio deleted successfully`,
      deletedCount: deleted.length
    });
  } catch (error) {
    console.error('Error deleting audio folder:', error);
    res.status(500).json({ success: false, error: 'Failed to delete folder audios' });
  }
});

app.delete('/api/audios/all', isAuthenticated, canDeleteVideos, async (req, res) => {
  try {
    const audios = await Audio.findAll(req.session.userId);
    for (const audio of audios) {
      await Audio.delete(audio.id);
    }

    res.json({
      success: true,
      message: `${audios.length} audio deleted successfully`,
      deletedCount: audios.length
    });
  } catch (error) {
    console.error('Error deleting all audios:', error);
    res.status(500).json({ success: false, error: 'Failed to delete all audios' });
  }
});

app.get('/stream/audio/:audioId', isAuthenticated, async (req, res) => {
  try {
    const audioId = req.params.audioId;
    const audio = await Audio.findById(audioId);
    if (!audio) {
      return res.status(404).send('Audio not found');
    }
    // Allow admin to access all audios, members can only access their own
    const user = await User.findById(req.session.userId);
    if (user.user_role !== 'admin' && audio.user_id !== req.session.userId) {
      return res.status(403).send('Not authorized');
    }
    const audioPath = path.join(__dirname, 'public', audio.filepath);
    if (!fs.existsSync(audioPath)) {
      return res.status(404).send('Audio file not found');
    }
    const stat = fs.statSync(audioPath);
    const fileSize = stat.size;
    const range = req.headers.range;

    const ext = path.extname(audio.filepath).toLowerCase();
    let contentType = 'audio/mpeg';
    if (ext === '.wav') contentType = 'audio/wav';
    else if (ext === '.aac' || ext === '.m4a') contentType = 'audio/aac';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = (end - start) + 1;
      const file = fs.createReadStream(audioPath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
      });
      file.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
      });
      fs.createReadStream(audioPath).pipe(res);
    }
  } catch (error) {
    console.error('Audio streaming error:', error);
    res.status(500).send('Error streaming audio');
  }
});

// Audio Google Drive Import
app.post('/api/audios/import-drive', isAuthenticated, [
  body('driveUrl').notEmpty().withMessage('Google Drive URL is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }
    const { driveUrl } = req.body;
    const { extractFileId } = require('./utils/googleDriveService');
    try {
      const fileId = extractFileId(driveUrl);
      const jobId = uuidv4();
      processGoogleDriveAudioImport(jobId, fileId, req.session.userId)
        .catch(err => console.error('Audio Drive import failed:', err));
      return res.json({
        success: true,
        message: 'Audio import started',
        jobId: jobId
      });
    } catch (error) {
      console.error('Google Drive URL parsing error:', error);
      return res.status(400).json({
        success: false,
        error: 'Invalid Google Drive URL format'
      });
    }
  } catch (error) {
    console.error('Error importing audio from Google Drive:', error);
    res.status(500).json({ success: false, error: 'Failed to import audio' });
  }
});

const audioImportJobs = {};
async function processGoogleDriveAudioImport(jobId, fileId, userId) {
  const { downloadFile } = require('./utils/googleDriveService');
  const { processAudioForStreaming } = require('./utils/audioProcessor');

  audioImportJobs[jobId] = {
    status: 'downloading',
    progress: 0,
    message: 'Starting download...'
  };

  try {
    const result = await downloadFile(fileId, (progress) => {
      let progressPercent = progress.progress;
      let message = '';

      if (progressPercent === -1 || progressPercent < 0) {
        const downloadedMB = (progress.downloaded / 1024 / 1024).toFixed(2);
        message = `Downloading: ${downloadedMB} MB downloaded...`;
        progressPercent = 0;
      } else {
        message = `Downloading: ${progressPercent}%`;
      }

      audioImportJobs[jobId] = {
        status: 'downloading',
        progress: progressPercent,
        message: message
      };
    }, 'audios');

    audioImportJobs[jobId] = {
      status: 'processing',
      progress: 100,
      message: 'Optimizing audio for streaming...'
    };

    // Pre-process audio for optimal streaming
    let audioFilePath = result.localFilePath;
    let finalFilename = result.filename;

    try {
      console.log(`[DriveImport] Processing audio: ${result.filename}`);
      const processResult = await processAudioForStreaming(audioFilePath);
      audioFilePath = processResult.outputPath;
      finalFilename = path.basename(processResult.outputPath);
      console.log(`[DriveImport] Audio processed: ${finalFilename}`);
    } catch (processError) {
      console.error(`[DriveImport] Processing failed, using original: ${processError.message}`);
    }

    // Get audio duration using ffprobe
    const metadata = await new Promise((resolve, reject) => {
      ffmpeg.ffprobe(audioFilePath, (err, metadata) => {
        if (err) return reject(err);
        resolve(metadata);
      });
    });

    const duration = metadata.format.duration || 0;
    let format = path.extname(finalFilename).toLowerCase().replace('.', '').toUpperCase();
    if (!format) format = 'AAC';

    const audioData = {
      title: path.basename(result.originalFilename, path.extname(result.originalFilename)),
      filepath: `/uploads/audios/${finalFilename}`,
      file_size: fs.statSync(audioFilePath).size,
      duration: duration,
      format: format,
      user_id: userId
    };

    await Audio.create(audioData);

    audioImportJobs[jobId] = {
      status: 'completed',
      progress: 100,
      message: 'Audio imported and optimized'
    };

  } catch (error) {
    console.error('Audio import error:', error);
    audioImportJobs[jobId] = {
      status: 'failed',
      progress: 0,
      message: error.message || 'Import failed'
    };
  }
}

// Batch Google Drive Import for Audio
const batchAudioImportJobs = {};

app.post('/api/audios/import-drive-batch', isAuthenticated, [
  body('driveUrls').isArray({ min: 1 }).withMessage('At least one Google Drive URL is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, error: errors.array()[0].msg });
    }

    const { driveUrls } = req.body;
    const { parseDriveUrl, listFilesInFolder } = require('./utils/googleDriveService');
    const user = await User.findById(req.session.userId);

    const files = [];
    for (let i = 0; i < driveUrls.length; i++) {
      let parsed;
      try {
        parsed = parseDriveUrl(driveUrls[i]);
      } catch (error) {
        return res.status(400).json({
          success: false,
          error: `Invalid Google Drive URL at position ${i + 1}: ${error.message}`
        });
      }

      if (parsed.type === 'file') {
        files.push({ index: i, link: parsed.originalUrl, fileId: parsed.id });
        continue;
      }

      try {
        const folderFiles = await listFilesInFolder(parsed.id, user?.gdrive_api_key, 'audio/');
        if (folderFiles.length === 0) {
          return res.status(400).json({
            success: false,
            error: `Google Drive folder at position ${i + 1} has no files that can be imported`
          });
        }

        for (const folderFile of folderFiles) {
          files.push({
            index: i,
            link: parsed.originalUrl,
            fileId: folderFile.fileId,
            source: 'folder',
            folderId: parsed.id,
            name: folderFile.name
          });
        }
      } catch (error) {
        return res.status(400).json({
          success: false,
          error: `Failed to read Google Drive folder at position ${i + 1}: ${error.message}`
        });
      }
    }

    const batchId = uuidv4();

    // Start batch processing
    processBatchAudioImport(batchId, files, req.session.userId)
      .catch(err => console.error('Batch audio import failed:', err));

    return res.json({
      success: true,
      message: 'Batch audio import started',
      batchId: batchId,
      totalFiles: files.length
    });
  } catch (error) {
    console.error('Error starting batch audio import:', error);
    res.status(500).json({ success: false, error: 'Failed to start batch import' });
  }
});

app.get('/api/audios/import-batch-status/:batchId', isAuthenticated, async (req, res) => {
  const batchId = req.params.batchId;
  if (!batchAudioImportJobs[batchId]) {
    return res.status(404).json({ success: false, error: 'Batch import job not found' });
  }

  const job = batchAudioImportJobs[batchId];
  const summary = {
    total: job.files.length,
    completed: job.files.filter(f => f.status === 'completed').length,
    failed: job.files.filter(f => f.status === 'failed').length,
    pending: job.files.filter(f => f.status === 'pending').length,
    processing: job.files.filter(f => f.status === 'downloading' || f.status === 'processing').length
  };

  return res.json({
    success: true,
    status: {
      batchId,
      isComplete: job.isComplete,
      isCancelled: job.isCancelled,
      files: job.files,
      summary
    }
  });
});

app.post('/api/audios/import-batch-cancel/:batchId', isAuthenticated, async (req, res) => {
  const batchId = req.params.batchId;
  if (!batchAudioImportJobs[batchId]) {
    return res.status(404).json({ success: false, error: 'Batch import job not found' });
  }

  batchAudioImportJobs[batchId].isCancelled = true;

  return res.json({
    success: true,
    message: 'Batch audio import cancelled'
  });
});

async function processBatchAudioImport(batchId, files, userId) {
  const { downloadFile } = require('./utils/googleDriveService');

  // Initialize batch job
  batchAudioImportJobs[batchId] = {
    isComplete: false,
    isCancelled: false,
    files: files.map(f => ({
      index: f.index,
      link: f.link,
      fileId: f.fileId,
      status: 'pending',
      progress: 0,
      message: 'Waiting...',
      error: null,
      resultId: null
    }))
  };

  // Process files sequentially
  for (let i = 0; i < files.length; i++) {
    // Check if cancelled
    if (batchAudioImportJobs[batchId].isCancelled) {
      break;
    }

    const file = batchAudioImportJobs[batchId].files[i];
    file.status = 'downloading';
    file.message = 'Starting download...';

    try {
      // Download file
      const result = await downloadFile(file.fileId, (progress) => {
        let progressPercent = progress.progress;
        if (progressPercent === -1 || progressPercent < 0) {
          const downloadedMB = (progress.downloaded / 1024 / 1024).toFixed(2);
          file.progress = 0;
          file.message = `Downloading: ${downloadedMB} MB downloaded...`;
        } else {
          file.progress = progressPercent;
          file.message = `Downloading: ${progressPercent}%`;
        }
      }, 'audios');

      file.status = 'processing';
      file.progress = 100;
      file.message = 'Processing audio...';

      // Get audio duration using ffprobe
      const audioFilePath = result.localFilePath;
      const metadata = await new Promise((resolve, reject) => {
        ffmpeg.ffprobe(audioFilePath, (err, metadata) => {
          if (err) return reject(err);
          resolve(metadata);
        });
      });

      const duration = metadata.format.duration || 0;
      let format = path.extname(result.filename).toLowerCase().replace('.', '').toUpperCase();
      if (!format) format = 'MP3';

      // Create audio record
      const audioData = {
        title: path.basename(result.originalFilename, path.extname(result.originalFilename)),
        filepath: `/uploads/audios/${result.filename}`,
        file_size: result.fileSize,
        duration: duration,
        format: format,
        user_id: userId
      };

      const audio = await Audio.create(audioData);

      file.status = 'completed';
      file.progress = 100;
      file.message = 'Audio imported successfully';
      file.resultId = audio.id;

    } catch (error) {
      console.error(`Error importing audio file ${i}:`, error);
      file.status = 'failed';
      file.progress = 0;
      file.message = error.message || 'Import failed';
      file.error = error.message || 'Import failed';
    }
  }

  batchAudioImportJobs[batchId].isComplete = true;

  // Clean up after 10 minutes
  setTimeout(() => {
    delete batchAudioImportJobs[batchId];
  }, 10 * 60 * 1000);
}

// ============================================
// STREAM TEMPLATES API
// ============================================
const StreamTemplate = require('./models/StreamTemplate');

// GET all templates for current user
app.get('/api/templates', isAuthenticated, async (req, res) => {
  try {
    const templates = await StreamTemplate.findByUserId(req.session.userId);
    res.json({ success: true, templates });
  } catch (error) {
    console.error('Error fetching templates:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch templates' });
  }
});

// GET single template by ID
app.get('/api/templates/:id', isAuthenticated, async (req, res) => {
  try {
    const template = await StreamTemplate.findById(req.params.id);
    if (!template || template.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }
    res.json({ success: true, template });
  } catch (error) {
    console.error('Error fetching template:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch template' });
  }
});

// POST create new template
app.post('/api/templates', isAuthenticated, async (req, res) => {
  try {
    const { name, video_id, audio_id, duration_hours, duration_minutes, loop_video, schedule_type, recurring_time, schedule_days, overwrite } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json({ success: false, error: 'Template name is required' });
    }

    // Check if name already exists
    const existing = await StreamTemplate.findByName(req.session.userId, name.trim());
    if (existing && !overwrite) {
      return res.status(409).json({
        success: false,
        error: 'Template name already exists',
        existingId: existing.id
      });
    }

    // If overwrite, delete existing first
    if (existing && overwrite) {
      await StreamTemplate.delete(existing.id, req.session.userId);
    }

    const template = await StreamTemplate.create({
      user_id: req.session.userId,
      name: name.trim(),
      video_id: video_id || null,
      audio_id: audio_id || null,
      duration_hours: parseInt(duration_hours, 10) || 0,
      duration_minutes: parseInt(duration_minutes, 10) || 0,
      loop_video: loop_video !== false,
      schedule_type: schedule_type || 'once',
      recurring_time: recurring_time || null,
      schedule_days: schedule_days || null
    });

    res.json({ success: true, template });
  } catch (error) {
    console.error('Error creating template:', error);
    res.status(500).json({ success: false, error: 'Failed to create template' });
  }
});

// PUT update template
app.put('/api/templates/:id', isAuthenticated, async (req, res) => {
  try {
    const template = await StreamTemplate.findById(req.params.id);
    if (!template || template.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }

    const { name, video_id, audio_id, duration_hours, duration_minutes, loop_video, schedule_type, recurring_time, schedule_days } = req.body;

    // Check if new name conflicts with existing template
    if (name && name.trim() !== template.name) {
      const nameExists = await StreamTemplate.nameExists(req.session.userId, name.trim(), req.params.id);
      if (nameExists) {
        return res.status(409).json({ success: false, error: 'Template name already exists' });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name.trim();
    if (video_id !== undefined) updateData.video_id = video_id;
    if (audio_id !== undefined) updateData.audio_id = audio_id;
    if (duration_hours !== undefined) updateData.duration_hours = parseInt(duration_hours, 10) || 0;
    if (duration_minutes !== undefined) updateData.duration_minutes = parseInt(duration_minutes, 10) || 0;
    if (loop_video !== undefined) updateData.loop_video = loop_video;
    if (schedule_type !== undefined) updateData.schedule_type = schedule_type;
    if (recurring_time !== undefined) updateData.recurring_time = recurring_time;
    if (schedule_days !== undefined) updateData.schedule_days = schedule_days;

    const updated = await StreamTemplate.update(req.params.id, updateData);
    res.json({ success: true, template: updated });
  } catch (error) {
    console.error('Error updating template:', error);
    res.status(500).json({ success: false, error: 'Failed to update template' });
  }
});

// DELETE template
app.delete('/api/templates/:id', isAuthenticated, async (req, res) => {
  try {
    const template = await StreamTemplate.findById(req.params.id);
    if (!template || template.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }

    await StreamTemplate.delete(req.params.id, req.session.userId);
    res.json({ success: true, message: 'Template deleted' });
  } catch (error) {
    console.error('Error deleting template:', error);
    res.status(500).json({ success: false, error: 'Failed to delete template' });
  }
});

// ==========================================
// 🚀 Auto-Pilot Campaign Engine Endpoint
// ==========================================
app.post('/api/autopilot/create-campaign', isAuthenticated, async (req, res) => {
  try {
    const {
      accountId,
      videoType,
      videoId,
      audioType,
      audioId,
      titleFolderId,
      thumbnailFolderId,
      scheduleType,
      scheduleTime,
      duration,
      unlistReplayOnEnd
    } = req.body;

    const userId = req.session.userId;
    if (!accountId) {
      return res.status(400).json({ success: false, error: 'Akun YouTube target wajib dipilih' });
    }

    console.log('[AutoPilot] Creating Campaign for user:', userId, 'Account:', accountId);

    let broadcastTitle = `Live Stream Auto-Pilot ${new Date().toLocaleDateString('id-ID')}`;
    if (titleFolderId) {
      try {
        const titleData = await youtubeService.getNextRotatorTitle(titleFolderId, userId);
        if (titleData && titleData.title) broadcastTitle = titleData.title;
      } catch (err) {
        console.warn('[AutoPilot] Rotator title warning:', err.message);
      }
    }

    let broadcastResult = null;
    try {
      broadcastResult = await youtubeService.createBroadcast(userId, accountId, {
        title: broadcastTitle,
        description: 'Auto-Pilot Stream - Scheduled automatically',
        scheduledStartTime: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        privacyStatus: 'public'
      });
    } catch (ytErr) {
      console.warn('[AutoPilot] YouTube API warning (falling back to RTMP stream):', ytErr.message);
    }

    const streamKey = broadcastResult ? broadcastResult.streamKey : null;

    const streamData = {
      user_id: userId,
      name: broadcastTitle,
      video_id: videoId || null,
      audio_id: audioId || null,
      rtmp_url: broadcastResult ? broadcastResult.rtmpUrl : 'rtmp://a.rtmp.youtube.com/live2',
      stream_key: streamKey || '',
      schedule_type: scheduleType === '247' ? 'once' : scheduleType,
      schedule_time: scheduleTime || '08:00',
      duration_minutes: duration ? parseInt(duration) : (scheduleType === '247' ? 0 : 120),
      is_24_7: scheduleType === '247' ? 1 : 0,
      unlist_replay_on_end: unlistReplayOnEnd === 'true' || unlistReplayOnEnd === true ? 1 : 0,
      youtube_account_id: accountId
    };

    const newStream = await Schedule.create(streamData);

    if (scheduleType === '247') {
      try {
        await streamingService.startStream(newStream.id, userId);
      } catch (startErr) {
        console.error('[AutoPilot] Failed to auto-start 24/7 stream:', startErr.message);
      }
    }

    res.json({
      success: true,
      message: 'Auto-Pilot Campaign launched successfully',
      campaignId: newStream.id
    });
  } catch (error) {
    console.error('[AutoPilot] Campaign creation error:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to launch Auto-Pilot Campaign' });
  }
});

// ============================================
// YouTube Sync Routes (Multiple Accounts Support)
// ============================================

// YouTube Sync Page - Redirect to Unified Live Studio (Broadcasts Tab)
app.get('/youtube', isAuthenticated, async (req, res) => {
  const queryPos = req.url.indexOf('?');
  if (queryPos !== -1) {
    const queryStr = req.url.substring(queryPos + 1);
    return res.redirect('/dashboard?tab=broadcasts&' + queryStr);
  }
  return res.redirect('/dashboard?tab=broadcasts');
});

// ==========================================
// YouTube OAuth2 Browser Flow Routes
// ==========================================

function createOAuthStateToken(payload) {
  try {
    const jsonStr = JSON.stringify(payload);
    const base64 = Buffer.from(jsonStr, 'utf8').toString('base64url');
    const secret = process.env.SESSION_SECRET || 'ozanglive-secret-key';
    const hmac = crypto.createHmac('sha256', secret).update(base64).digest('hex');
    return `${base64}.${hmac}`;
  } catch (err) {
    console.error('[OAuth State] Encoding error:', err);
    return crypto.randomBytes(32).toString('hex');
  }
}

function parseOAuthStateToken(stateStr) {
  if (!stateStr || typeof stateStr !== 'string' || !stateStr.includes('.')) return null;
  try {
    const [base64, hmac] = stateStr.split('.');
    const secret = process.env.SESSION_SECRET || 'ozanglive-secret-key';
    const expectedHmac = crypto.createHmac('sha256', secret).update(base64).digest('hex');
    if (hmac !== expectedHmac) {
      console.warn('[OAuth State] HMAC signature mismatch');
      return null;
    }
    const jsonStr = Buffer.from(base64, 'base64url').toString('utf8');
    return JSON.parse(jsonStr);
  } catch (err) {
    console.warn('[OAuth State] Parse failed:', err.message);
    return null;
  }
}

// Step 1: Start OAuth flow - generate auth URL and redirect user to Google
app.post('/api/youtube/oauth/authorize', isAuthenticated, async (req, res) => {
  try {
    let { clientId, clientSecret } = req.body;
    
    // Fallback: If clientId or clientSecret are not provided in request body, try fetching from user's existing credentials
    if ((!clientId || !clientId.trim()) || (!clientSecret || !clientSecret.trim())) {
      const existingAccounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
      const primaryAcc = existingAccounts.find(a => a.isPrimary) || existingAccounts[0];
      if (primaryAcc && primaryAcc.clientId && primaryAcc.clientSecret) {
        clientId = primaryAcc.clientId;
        clientSecret = primaryAcc.clientSecret;
      }
    }
    
    if (!clientId || !clientSecret) {
      return res.status(400).json({
        success: false,
        error: 'Client ID and Client Secret are required'
      });
    }
    
    // Determine base URL for redirect (handling proxy headers like ngrok)
    const host = req.get('host') || '';
    const isNgrokOrHttps = host.includes('ngrok') || req.headers['x-forwarded-proto'] === 'https';
    const protocol = isNgrokOrHttps ? 'https' : (req.headers['x-forwarded-proto'] || req.protocol || 'http');
    const baseUrl = (process.env.BASE_URL && !process.env.BASE_URL.includes('localhost')) ? process.env.BASE_URL : `${protocol}://${host}`;
    const redirectUri = `${baseUrl}/api/youtube/oauth/callback`;
    console.log('[OAuth Debug] Host:', host, '| Protocol:', protocol, '| redirectUri:', redirectUri);
    
    // Create state payload containing user and credential metadata
    const statePayload = {
      userId: req.session.userId,
      clientId,
      clientSecret,
      redirectUri,
      credentialId: req.body.credentialId ? parseInt(req.body.credentialId) : null,
      timestamp: Date.now()
    };
    
    const state = createOAuthStateToken(statePayload);
    
    // Store in session as backup
    req.session.oauthState = state;
    req.session.oauthClientId = clientId;
    req.session.oauthClientSecret = clientSecret;
    req.session.oauthRedirectUri = redirectUri;
    if (req.body.credentialId) {
      req.session.oauthCredentialId = parseInt(req.body.credentialId);
    } else {
      delete req.session.oauthCredentialId;
    }
    
    // Generate Google OAuth authorization URL
    const authUrl = youtubeService.generateAuthUrl(clientId, clientSecret, redirectUri, state);
    
    res.json({
      success: true,
      authUrl: authUrl
    });
  } catch (error) {
    console.error('[OAuth] Error generating auth URL:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to start OAuth flow'
    });
  }
});

// Step 2: OAuth callback - Google redirects here after user consents
app.get('/api/youtube/oauth/callback', async (req, res) => {
  try {
    const { code, state, error: oauthError } = req.query;
    
    // Handle user denying access
    if (oauthError) {
      console.warn('[OAuth] User denied access:', oauthError);
      return res.redirect('/youtube?oauth_error=' + encodeURIComponent(oauthError));
    }
    
    if (!code) {
      return res.redirect('/youtube?oauth_error=no_code');
    }
    
    // Decode OAuth state token
    let decodedState = parseOAuthStateToken(state);
    
    // Fallback to session data if token parsing fails
    if (!decodedState && req.session) {
      if (req.session.oauthClientId && req.session.oauthClientSecret && req.session.oauthRedirectUri) {
        decodedState = {
          userId: req.session.userId,
          clientId: req.session.oauthClientId,
          clientSecret: req.session.oauthClientSecret,
          redirectUri: req.session.oauthRedirectUri,
          credentialId: req.session.oauthCredentialId
        };
      }
    }
    
    if (!decodedState || !decodedState.clientId || !decodedState.clientSecret || !decodedState.redirectUri) {
      console.error('[OAuth] Missing or invalid OAuth state data');
      return res.redirect('/youtube?oauth_error=session_expired');
    }
    
    const targetUserId = decodedState.userId ? String(decodedState.userId) : (req.session && req.session.userId ? String(req.session.userId) : null);
    if (!targetUserId) {
      console.error('[OAuth] Missing user ID for OAuth callback');
      return res.redirect('/youtube?oauth_error=session_expired');
    }
    
    // Restore session userId & force session save to persist across redirect
    if (req.session) {
      req.session.userId = targetUserId;
      await new Promise((resolve) => req.session.save(resolve));
    }
    
    // Exchange authorization code for tokens
    const tokens = await youtubeService.exchangeCodeForTokens(
      decodedState.clientId,
      decodedState.clientSecret,
      decodedState.redirectUri,
      code
    );
    
    // Validate the tokens by getting channel info
    const channelInfo = await youtubeService.getChannelInfo(tokens.access_token);
    
    // Check refresh token: if Google didn't return a new refresh token (user re-authorizing),
    // check DB for existing refresh token for this channel
    let refreshToken = tokens.refresh_token;
    
    if (!refreshToken) {
      let existingCred = null;
      if (decodedState.credentialId) {
        existingCred = await YouTubeCredentials.findById(decodedState.credentialId);
      } else {
        const userAccounts = await YouTubeCredentials.findAllByUserId(targetUserId);
        existingCred = userAccounts.find(a => a.channelId === channelInfo.id);
      }
      
      if (existingCred && existingCred.refreshToken) {
        refreshToken = existingCred.refreshToken;
        console.log(`[OAuth] Reusing existing refresh_token for channel ${channelInfo.title}`);
      } else {
        throw new Error('Google did not return a refresh token. Please revoke app access at myaccount.google.com/permissions and try connecting again.');
      }
    }
    
    if (decodedState.credentialId) {
      // RECONNECT: Update existing credential with new refresh token
      const existing = await YouTubeCredentials.findById(decodedState.credentialId);
      if (existing && existing.userId === targetUserId) {
        await YouTubeCredentials.update(decodedState.credentialId, {
          clientId: decodedState.clientId,
          clientSecret: decodedState.clientSecret,
          refreshToken: refreshToken,
          channelName: channelInfo.title,
          channelId: channelInfo.id
        });
        console.log(`[OAuth] Reconnected account ${decodedState.credentialId} - channel: ${channelInfo.title}`);
      }
    } else {
      // NEW CONNECTION: Check if channel already exists
      const channelExists = await YouTubeCredentials.existsByChannel(targetUserId, channelInfo.id);
      
      if (channelExists) {
        // Update existing channel's refresh token instead of creating duplicate
        const allAccounts = await YouTubeCredentials.findAllByUserId(targetUserId);
        const existingAccount = allAccounts.find(a => a.channelId === channelInfo.id);
        if (existingAccount) {
          await YouTubeCredentials.update(existingAccount.id, {
            clientId: decodedState.clientId,
            clientSecret: decodedState.clientSecret,
            refreshToken: refreshToken,
            channelName: channelInfo.title
          });
          console.log(`[OAuth] Updated existing account for channel: ${channelInfo.title}`);
        }
      } else {
        // Create new credential
        await YouTubeCredentials.create(targetUserId, {
          clientId: decodedState.clientId,
          clientSecret: decodedState.clientSecret,
          refreshToken: refreshToken,
          channelName: channelInfo.title,
          channelId: channelInfo.id
        });
        console.log(`[OAuth] Connected new account - channel: ${channelInfo.title}`);
      }

      // Otomatis sinkronisasi siaran YouTube di background setelah akun terhubung
      if (typeof global.performBackgroundYouTubeSync === 'function') {
        global.performBackgroundYouTubeSync(targetUserId).catch(err => {
          console.warn('[Auto-Sync OAuth] Warning:', err.message);
        });
      }
    }
    
    // Clean up session OAuth data
    if (req.session) {
      delete req.session.oauthState;
      delete req.session.oauthClientId;
      delete req.session.oauthClientSecret;
      delete req.session.oauthRedirectUri;
      delete req.session.oauthCredentialId;
    }
    
    // Redirect back to YouTube page with success
    res.redirect('/youtube?oauth_success=1&channel=' + encodeURIComponent(channelInfo.title));
    
  } catch (error) {
    console.error('[OAuth] Callback error:', error);
    
    if (req.session) {
      delete req.session.oauthState;
      delete req.session.oauthClientId;
      delete req.session.oauthClientSecret;
      delete req.session.oauthRedirectUri;
      delete req.session.oauthCredentialId;
    }
    
    const errorMsg = encodeURIComponent(error.message || 'OAuth failed');
    res.redirect(`/youtube?oauth_error=${errorMsg}`);
  }
});

// Add new YouTube account (supports multiple accounts)
app.post('/api/youtube/credentials', isAuthenticated, async (req, res) => {
  try {
    const { clientId, clientSecret, refreshToken } = req.body;

    if (!clientId || !clientSecret || !refreshToken) {
      return res.status(400).json({
        success: false,
        error: 'Client ID, Client Secret, and Refresh Token are required'
      });
    }

    // Validate credentials
    const validation = await youtubeService.validateCredentials(clientId, clientSecret, refreshToken);

    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: validation.error || 'Invalid credentials'
      });
    }

    // Check if this channel is already connected
    const existingChannel = await YouTubeCredentials.existsByChannel(req.session.userId, validation.channelId);
    if (existingChannel) {
      return res.status(400).json({
        success: false,
        error: 'This YouTube channel is already connected'
      });
    }

    // Create new credentials (supports multiple accounts)
    const created = await YouTubeCredentials.create(req.session.userId, {
      clientId,
      clientSecret,
      refreshToken,
      channelName: validation.channelName,
      channelId: validation.channelId
    });

    res.json({
      success: true,
      id: created.id,
      channelName: validation.channelName,
      channelId: validation.channelId,
      isPrimary: created.isPrimary
    });
  } catch (error) {
    console.error('Error saving YouTube credentials:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to save credentials'
    });
  }
});

// Get all connected YouTube accounts
app.get('/api/youtube/accounts', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    res.json({
      success: true,
      accounts: accounts.map(a => ({
        id: a.id,
        channelName: a.channelName || a.channelId || ('YouTube Channel #' + a.id),
        channelId: a.channelId,
        isPrimary: a.isPrimary,
        createdAt: a.createdAt
      }))
    });
  } catch (error) {
    console.error('Error fetching YouTube accounts:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch accounts' });
  }
});

// Get one YouTube account detail for edit form
app.get('/api/youtube/credentials/:id', isAuthenticated, async (req, res) => {
  try {
    const credentialId = parseInt(req.params.id);
    const credential = await YouTubeCredentials.findById(credentialId);

    if (!credential || credential.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    res.json({
      success: true,
      account: {
        id: credential.id,
        channelName: credential.channelName,
        clientId: credential.clientId,
        clientSecret: credential.clientSecret,
        refreshToken: credential.refreshToken
      }
    });
  } catch (error) {
    console.error('Error fetching YouTube credential detail:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch account detail' });
  }
});

// Helper to resolve channel defaults with strict channel isolation and YouTube API prioritized
async function resolveChannelDefaults(account, userId) {
  let defaults = {
    title: '',
    description: '',
    tags: [],
    categoryId: '22',
    privacyStatus: 'public',
    monetizationEnabled: false,
    alteredContent: false
  };

  // 1. PRIMARY: Fetch authentic channel defaults directly from YouTube API for this account
  try {
    const accessToken = await youtubeService.getAccessToken(
      account.clientId,
      account.clientSecret,
      account.refreshToken,
      0,
      account.id
    );
    const ytDefaults = await youtubeService.getChannelDefaults(accessToken);
    if (ytDefaults) {
      if (ytDefaults.title) defaults.title = ytDefaults.title;
      if (ytDefaults.description) defaults.description = ytDefaults.description;
      if (Array.isArray(ytDefaults.tags) && ytDefaults.tags.length > 0) defaults.tags = ytDefaults.tags;
      if (ytDefaults.categoryId) defaults.categoryId = ytDefaults.categoryId;
      if (ytDefaults.privacyStatus) defaults.privacyStatus = ytDefaults.privacyStatus;
      if (ytDefaults.monetizationEnabled !== undefined) defaults.monetizationEnabled = ytDefaults.monetizationEnabled;
      if (ytDefaults.alteredContent !== undefined) defaults.alteredContent = ytDefaults.alteredContent;
    }
  } catch (ytErr) {
    console.warn(`[channel-defaults] YouTube API fetch warning for account ${account.id} (${account.channelName}):`, ytErr.message);
  }

  // 2. FALLBACK 1: If title, description, or tags are missing, check recent broadcast settings for THIS account
  if (!defaults.title || !defaults.description || defaults.tags.length === 0) {
    try {
      const settingRow = await YouTubeBroadcastSettings.findLatestByAccountId(account.id, userId);

      if (settingRow) {
        if (!defaults.title && settingRow.title) defaults.title = settingRow.title;
        if (!defaults.description && settingRow.description) defaults.description = settingRow.description;
        if (defaults.tags.length === 0 && settingRow.tags) {
          try {
            const parsed = JSON.parse(settingRow.tags);
            if (Array.isArray(parsed) && parsed.length > 0) defaults.tags = parsed;
          } catch (e) {
            defaults.tags = settingRow.tags.split(/[\r\n,]+/).map(t => t.trim()).filter(Boolean);
          }
        }
        if (!defaults.categoryId && settingRow.category_id) defaults.categoryId = settingRow.category_id;
        if (!defaults.privacyStatus && (settingRow.privacy_status || settingRow.original_privacy_status)) {
          defaults.privacyStatus = settingRow.privacy_status || settingRow.original_privacy_status;
        }
      }
    } catch (dbErr) {
      console.warn(`[channel-defaults] Local DB settings fallback warning for account ${account.id}:`, dbErr.message);
    }
  }

  // 3. FALLBACK 2: Only check broadcast_templates if description is still missing,
  // AND strictly ensure the template actually matches this account's channel to prevent cross-account leak
  if (!defaults.description) {
    try {
      const templateRow = await new Promise((resolve) => {
        db.get(
          `SELECT title, description, tags, category_id, privacy_status, channel_id, channel_name, account_id 
           FROM broadcast_templates 
           WHERE account_id = ? AND (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT)) 
             AND description IS NOT NULL AND description != '' 
           ORDER BY updated_at DESC, id DESC LIMIT 1`,
          [account.id, userId, userId],
          (err, row) => resolve(row || null)
        );
      });

      if (templateRow && templateRow.description) {
        // Enforce strict channel match: cannot leak if channel_id or channel_name differs
        let isMatchingChannel = false;
        const matchesChannelId = templateRow.channel_id && account.channelId && templateRow.channel_id === account.channelId;
        const matchesChannelName = templateRow.channel_name && account.channelName && templateRow.channel_name.toLowerCase().trim() === account.channelName.toLowerCase().trim();
        const matchesAccountStrict = templateRow.account_id && Number(templateRow.account_id) === Number(account.id);

        if (matchesChannelId || matchesChannelName) {
          isMatchingChannel = true;
        } else if (matchesAccountStrict && !templateRow.channel_id && !templateRow.channel_name) {
          isMatchingChannel = true;
        }

        if (isMatchingChannel) {
          let desc = templateRow.description;
          let title = templateRow.title;
          let parsedTags = [];

          if (desc.trim().startsWith('[')) {
            try {
              const list = JSON.parse(desc);
              if (Array.isArray(list) && list.length > 0) {
                desc = list[0].description || '';
                if (!title && list[0].title) title = list[0].title;
                if (list[0].tags) {
                  parsedTags = Array.isArray(list[0].tags) ? list[0].tags : list[0].tags.split(/[\r\n,]+/).map(t => t.trim()).filter(Boolean);
                }
              }
            } catch (e) {}
          } else {
            try {
              parsedTags = templateRow.tags ? JSON.parse(templateRow.tags) : [];
            } catch (e) {
              parsedTags = templateRow.tags ? templateRow.tags.split(/[\r\n,]+/).map(t => t.trim()).filter(Boolean) : [];
            }
          }

          if (!defaults.description && desc) defaults.description = desc;
          if (!defaults.title && title) defaults.title = title;
          if (defaults.tags.length === 0 && parsedTags.length > 0) defaults.tags = parsedTags;
          if (!defaults.categoryId && templateRow.category_id) defaults.categoryId = templateRow.category_id;
          if (!defaults.privacyStatus && templateRow.privacy_status) defaults.privacyStatus = templateRow.privacy_status;
        }
      }
    } catch (tmplErr) {
      console.warn(`[channel-defaults] Broadcast templates fallback warning for account ${account.id}:`, tmplErr.message);
    }
  }

  return defaults;
}

// Get channel defaults for a specific account
app.get('/api/youtube/channel/:id/defaults', isAuthenticated, async (req, res) => {
  try {
    const accountId = parseInt(req.params.id);
    const account = await YouTubeCredentials.findById(accountId);
    
    if (!account || String(account.userId) !== String(req.session.userId)) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }
    
    const defaults = await resolveChannelDefaults(account, req.session.userId);

    res.json({
      success: true,
      defaults,
      accountId: account.id,
      channelName: account.channelName
    });
  } catch (error) {
    console.error('Error fetching channel defaults:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch channel defaults' });
  }
});

// Check if credentials exist (backward compatibility)
app.get('/api/youtube/credentials', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const primary = accounts.find(a => a.isPrimary) || accounts[0];
    res.json({
      success: true,
      hasCredentials: accounts.length > 0,
      accountCount: accounts.length,
      channelName: primary ? (primary.channelName || primary.channelId || ('YouTube Channel #' + primary.id)) : null,
      channelId: primary?.channelId || null
    });
  } catch (error) {
    console.error('Error checking YouTube credentials:', error);
    res.status(500).json({ success: false, error: 'Failed to check credentials' });
  }
});

// ==========================================
// YouTube Token Auto-Refresh API
// ==========================================

// Get token refresh status for all accounts
app.get('/api/youtube/token-status', isAuthenticated, async (req, res) => {
  try {
    const status = await tokenRefreshScheduler.getStatus();
    // Filter to only show this user's accounts
    const userAccounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const userAccountIds = userAccounts.map(a => a.id);
    
    status.accounts = status.accounts.filter(a => userAccountIds.includes(a.id));
    
    res.json({ success: true, ...status });
  } catch (error) {
    console.error('Error getting token status:', error);
    res.status(500).json({ success: false, error: 'Failed to get token status' });
  }
});

// Force refresh token for a specific account
app.post('/api/youtube/token-refresh/:id', isAuthenticated, async (req, res) => {
  try {
    const accountId = parseInt(req.params.id);
    
    // Verify the account belongs to this user
    const credential = await YouTubeCredentials.findById(accountId);
    if (!credential || credential.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }
    
    const result = await tokenRefreshScheduler.forceRefreshAccount(accountId);
    
    res.json({
      success: result.success,
      channelName: result.channelName,
      message: result.success 
        ? 'Token refreshed successfully' 
        : `Token refresh failed: ${result.error}`,
      error: result.success ? undefined : result.error
    });
  } catch (error) {
    console.error('Error forcing token refresh:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to refresh token' });
  }
});

// Force refresh all tokens (admin/manual trigger)
app.post('/api/youtube/token-refresh-all', isAuthenticated, async (req, res) => {
  try {
    const results = await tokenRefreshScheduler.refreshAllTokens();
    res.json({ success: true, results });
  } catch (error) {
    console.error('Error refreshing all tokens:', error);
    res.status(500).json({ success: false, error: 'Failed to refresh tokens' });
  }
});

// Get list of expired accounts (Quick Reconnect feature)
app.get('/api/youtube/expired-accounts', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const status = await tokenRefreshScheduler.getStatus();
    
    const expiredAccounts = accounts
      .map(acc => {
        const accountStatus = status.accounts.find(a => a.id === acc.id);
        return {
          id: acc.id,
          channelName: acc.channelName || `Account #${acc.id}`,
          channelId: acc.channelId,
          tokenStatus: accountStatus?.tokenStatus || acc.tokenStatus || 'unknown',
          lastRefreshError: accountStatus?.lastRefreshError || acc.lastRefreshError
        };
      })
      .filter(acc => acc.tokenStatus === 'expired' || acc.tokenStatus === 'error');
    
    res.json({ 
      success: true, 
      expiredAccounts,
      total: expiredAccounts.length
    });
  } catch (error) {
    console.error('Error getting expired accounts:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Remove specific YouTube account by ID
app.delete('/api/youtube/credentials/:id', isAuthenticated, async (req, res) => {
  try {
    const credentialId = parseInt(req.params.id);

    // Verify the credential belongs to this user
    const credential = await YouTubeCredentials.findById(credentialId);
    if (!credential || credential.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    await YouTubeCredentials.deleteById(credentialId);

    // If deleted account was primary, set another as primary
    const remaining = await YouTubeCredentials.findAllByUserId(req.session.userId);
    if (remaining.length > 0 && !remaining.some(a => a.isPrimary)) {
      await YouTubeCredentials.setPrimary(req.session.userId, remaining[0].id);
    }

    res.json({ success: true, message: 'Account disconnected' });
  } catch (error) {
    console.error('Error removing YouTube credentials:', error);
    res.status(500).json({ success: false, error: 'Failed to remove credentials' });
  }
});

// Update specific YouTube account credentials
app.put('/api/youtube/credentials/:id', isAuthenticated, async (req, res) => {
  try {
    const credentialId = parseInt(req.params.id);
    const { clientId, clientSecret, refreshToken } = req.body;

    if (!clientId || !clientSecret || !refreshToken) {
      return res.status(400).json({
        success: false,
        error: 'Client ID, Client Secret, and Refresh Token are required'
      });
    }

    // Verify the credential belongs to this user
    const credential = await YouTubeCredentials.findById(credentialId);
    if (!credential || credential.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    // Validate updated credentials and fetch latest channel info
    const validation = await youtubeService.validateCredentials(clientId, clientSecret, refreshToken);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: validation.error || 'Invalid credentials'
      });
    }

    // Prevent updating to a channel already connected by another account
    const existingChannel = await YouTubeCredentials.existsByChannel(req.session.userId, validation.channelId);
    if (existingChannel && validation.channelId !== credential.channelId) {
      return res.status(400).json({
        success: false,
        error: 'This YouTube channel is already connected'
      });
    }

    const updated = await YouTubeCredentials.update(credentialId, {
      clientId,
      clientSecret,
      refreshToken,
      channelName: validation.channelName,
      channelId: validation.channelId
    });

    res.json({
      success: true,
      account: {
        id: updated.id,
        channelName: updated.channelName,
        channelId: updated.channelId,
        isPrimary: updated.isPrimary
      },
      message: 'Account credentials updated'
    });
  } catch (error) {
    console.error('Error updating YouTube credentials:', error);
    res.status(500).json({ success: false, error: 'Failed to update credentials' });
  }
});

// Remove all YouTube credentials (backward compatibility)
app.delete('/api/youtube/credentials', isAuthenticated, async (req, res) => {
  try {
    await YouTubeCredentials.delete(req.session.userId);
    res.json({ success: true, message: 'All credentials removed' });
  } catch (error) {
    console.error('Error removing YouTube credentials:', error);
    res.status(500).json({ success: false, error: 'Failed to remove credentials' });
  }
});

// Set primary YouTube account
app.put('/api/youtube/credentials/:id/primary', isAuthenticated, async (req, res) => {
  try {
    const credentialId = parseInt(req.params.id);

    // Verify the credential belongs to this user
    const credential = await YouTubeCredentials.findById(credentialId);
    if (!credential || credential.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    await YouTubeCredentials.setPrimary(req.session.userId, credentialId);

    // Otomatis sinkronisasi siaran YouTube di background untuk channel primary baru
    if (typeof global.performBackgroundYouTubeSync === 'function') {
      global.performBackgroundYouTubeSync(req.session.userId, credentialId).catch(err => {
        console.warn('[Auto-Sync Primary] Error:', err.message);
      });
    }

    res.json({ success: true, message: 'Primary account updated & syncing broadcasts in background' });
  } catch (error) {
    console.error('Error setting primary account:', error);
    res.status(500).json({ success: false, error: 'Failed to set primary account' });
  }
});

// Refresh channel info for a YouTube account
app.post('/api/youtube/credentials/:id/refresh', isAuthenticated, async (req, res) => {
  try {
    const credentialId = parseInt(req.params.id);

    // Verify the credential belongs to this user
    const credential = await YouTubeCredentials.findById(credentialId);
    if (!credential || credential.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    // Try to refresh channel info
    const result = await YouTubeCredentials.refreshChannelInfo(credentialId, youtubeService);

    if (result.success) {
      res.json({
        success: true,
        channelName: result.channelName,
        message: 'Channel info refreshed successfully'
      });
    } else {
      res.status(400).json({
        success: false,
        error: result.error || 'Failed to refresh channel info'
      });
    }
  } catch (error) {
    console.error('Error refreshing channel info:', error);
    res.status(500).json({ success: false, error: 'Failed to refresh channel info' });
  }
});

// Refresh all YouTube accounts channel info
app.post('/api/youtube/credentials/refresh-all', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const results = [];

    for (const account of accounts) {
      const result = await YouTubeCredentials.refreshChannelInfo(account.id, youtubeService);
      results.push({
        id: account.id,
        channelId: account.channelId,
        success: result.success,
        channelName: result.channelName || account.channelName,
        error: result.error
      });
    }

    const successCount = results.filter(r => r.success).length;
    res.json({
      success: true,
      message: `Refreshed ${successCount}/${accounts.length} accounts`,
      results
    });
  } catch (error) {
    console.error('Error refreshing all accounts:', error);
    res.status(500).json({ success: false, error: 'Failed to refresh accounts' });
  }
});

// ============================================
// YouTube Live Stats & Connection Monitoring
// ============================================

// Get live stats for all active broadcasts across all accounts
app.get('/api/youtube/live-stats', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const allStats = [];

    for (const account of accounts) {
      try {
        const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);

        const stats = await youtubeService.getAllLiveBroadcastsWithStats(accessToken);

        if (stats.error) {
          allStats.push({
            accountId: account.id,
            channelName: account.channelName,
            error: stats.error
          });
        } else {
          // Add account info to each broadcast
          stats.forEach(s => {
            allStats.push({
              ...s,
              accountId: account.id,
              channelName: account.channelName
            });
          });
        }
      } catch (err) {
        console.error(`Error fetching live stats for ${account.channelName}:`, err.message);
        allStats.push({
          accountId: account.id,
          channelName: account.channelName,
          error: err.message
        });
      }
    }

    res.json({
      success: true,
      stats: allStats,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error fetching live stats:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch live stats' });
  }
});

// Get live stats for a specific broadcast
app.get('/api/youtube/live-stats/:accountId/:broadcastId', isAuthenticated, async (req, res) => {
  try {
    const { accountId, broadcastId } = req.params;

    const account = await YouTubeCredentials.findById(parseInt(accountId));
    if (!account || account.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);

    const stats = await youtubeService.getLiveStreamStats(accessToken, broadcastId);

    if (stats.error) {
      return res.status(400).json({ success: false, error: stats.error });
    }

    res.json({
      success: true,
      stats: {
        ...stats,
        accountId: account.id,
        channelName: account.channelName
      }
    });
  } catch (error) {
    console.error('Error fetching broadcast stats:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch broadcast stats' });
  }
});

// Test connection and get quota status for an account
app.get('/api/youtube/connection-status/:accountId', isAuthenticated, async (req, res) => {
  try {
    const accountId = parseInt(req.params.accountId);

    const account = await YouTubeCredentials.findById(accountId);
    if (!account || account.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);

    const connectionStatus = await youtubeService.testConnection(accessToken);
    const quotaInfo = youtubeService.getQuotaInfo();

    res.json({
      success: true,
      accountId: account.id,
      channelName: account.channelName,
      connection: connectionStatus,
      quota: quotaInfo
    });
  } catch (error) {
    console.error('Error checking connection status:', error);
    res.status(500).json({ success: false, error: 'Failed to check connection status' });
  }
});

// Get connection status for all accounts
app.get('/api/youtube/connection-status', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const statuses = [];

    for (const account of accounts) {
      try {
        const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);

        const connectionStatus = await youtubeService.testConnection(accessToken);

        statuses.push({
          accountId: account.id,
          channelName: account.channelName,
          isPrimary: account.isPrimary || false,
          connected: connectionStatus.connected,
          quotaOk: connectionStatus.quotaOk,
          error: connectionStatus.error
        });
      } catch (err) {
        statuses.push({
          accountId: account.id,
          channelName: account.channelName,
          isPrimary: account.isPrimary || false,
          connected: false,
          quotaOk: false,
          error: err.message
        });
      }
    }

    const quotaInfo = youtubeService.getQuotaInfo();

    res.json({
      success: true,
      accounts: statuses,
      quota: quotaInfo,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error checking connection statuses:', error);
    res.status(500).json({ success: false, error: 'Failed to check connection statuses' });
  }
});

// List thumbnail folders (per user)
app.get(['/api/thumbnail-folders', '/api/youtube/thumbnail-folders'], isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const thumbnailsDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));

    if (!fs.existsSync(thumbnailsDir)) {
      fs.mkdirSync(thumbnailsDir, { recursive: true });
    }

    const items = fs.readdirSync(thumbnailsDir, { withFileTypes: true });
    const folders = items
      .filter(item => item.isDirectory())
      .map(folder => {
        const folderPath = path.join(thumbnailsDir, folder.name);
        const files = fs.readdirSync(folderPath).filter(f => /\.(jpg|jpeg|png)$/i.test(f));
        const stat = fs.statSync(folderPath);
        return {
          name: folder.name,
          count: files.length,
          maxAllowed: 20,
          mtime: stat.mtime
        };
      })
      .sort((a, b) => b.mtime - a.mtime);

    // Count root thumbnails (not in folders)
    const rootThumbnails = items
      .filter(item => item.isFile() && /\.(jpg|jpeg|png)$/i.test(item.name))
      .length;

    res.json({
      success: true,
      folders,
      rootCount: rootThumbnails,
      totalFolders: folders.length
    });
  } catch (error) {
    console.error('Error listing thumbnail folders:', error);
    res.status(500).json({ success: false, error: 'Failed to list folders' });
  }
});

// Create thumbnail folder
app.post('/api/thumbnail-folders', isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: 'Folder name is required' });
    }

    // Sanitize folder name
    const sanitizedName = name.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').substring(0, 50);
    if (!sanitizedName) {
      return res.status(400).json({ success: false, error: 'Invalid folder name' });
    }

    const thumbnailsDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));
    const folderPath = path.join(thumbnailsDir, sanitizedName);

    if (fs.existsSync(folderPath)) {
      return res.status(400).json({ success: false, error: 'Folder already exists' });
    }

    fs.mkdirSync(folderPath, { recursive: true });

    res.json({ success: true, folder: { name: sanitizedName, count: 0, maxAllowed: 20 } });
  } catch (error) {
    console.error('Error creating thumbnail folder:', error);
    res.status(500).json({ success: false, error: 'Failed to create folder' });
  }
});

// Rename thumbnail folder
app.put('/api/thumbnail-folders/:name', isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const oldName = req.params.name;
    const { newName } = req.body;

    if (!newName || !newName.trim()) {
      return res.status(400).json({ success: false, error: 'New folder name is required' });
    }

    // Validate folder name
    if (oldName.includes('..') || oldName.includes('/') || oldName.includes('\\')) {
      return res.status(400).json({ success: false, error: 'Invalid folder name' });
    }

    const sanitizedNewName = newName.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').substring(0, 50);
    if (!sanitizedNewName) {
      return res.status(400).json({ success: false, error: 'Invalid new folder name' });
    }

    const thumbnailsDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));
    const oldPath = path.join(thumbnailsDir, oldName);
    const newPath = path.join(thumbnailsDir, sanitizedNewName);

    if (!fs.existsSync(oldPath)) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }

    if (fs.existsSync(newPath)) {
      return res.status(400).json({ success: false, error: 'A folder with that name already exists' });
    }

    fs.renameSync(oldPath, newPath);

    res.json({ success: true, folder: { name: sanitizedNewName } });
  } catch (error) {
    console.error('Error renaming thumbnail folder:', error);
    res.status(500).json({ success: false, error: 'Failed to rename folder' });
  }
});

// Delete thumbnail folder
app.delete('/api/thumbnail-folders/:name', isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const folderName = req.params.name;

    // Validate folder name
    if (folderName.includes('..') || folderName.includes('/') || folderName.includes('\\')) {
      return res.status(400).json({ success: false, error: 'Invalid folder name' });
    }

    const thumbnailsDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));
    const folderPath = path.join(thumbnailsDir, folderName);

    if (!fs.existsSync(folderPath)) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }

    // Delete folder and all contents
    fs.rmSync(folderPath, { recursive: true, force: true });

    res.json({ success: true, message: 'Folder deleted successfully' });
  } catch (error) {
    console.error('Error deleting thumbnail folder:', error);
    res.status(500).json({ success: false, error: 'Failed to delete folder' });
  }
});

// List uploaded thumbnails (per user, supports folder parameter)
app.get('/api/thumbnails', isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const limit = req.query.limit ? parseInt(req.query.limit) : null;
    const folder = req.query.folder || null;

    let thumbnailsDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));
    let urlPrefix = `/uploads/thumbnails/${userId}`;

    // If folder specified, use that folder
    if (folder) {
      // Validate folder name
      if (folder.includes('..') || folder.includes('/') || folder.includes('\\')) {
        return res.status(400).json({ success: false, error: 'Invalid folder name' });
      }
      thumbnailsDir = path.join(thumbnailsDir, folder);
      urlPrefix = `${urlPrefix}/${folder}`;
    }

    // Check if directory exists
    if (!fs.existsSync(thumbnailsDir)) {
      return res.json({ success: true, thumbnails: [], count: 0, folder: folder });
    }

    const items = fs.readdirSync(thumbnailsDir, { withFileTypes: true });
    let thumbnails = items
      .filter(item => item.isFile() && /\.(jpg|jpeg|png|webp)$/i.test(item.name))
      .map(file => {
        const stat = fs.statSync(path.join(thumbnailsDir, file.name));
        return {
          filename: file.name,
          path: `${urlPrefix}/${file.name}`,
          url: `${urlPrefix}/${file.name}`,
          folder: folder,
          mtime: stat.mtime
        };
      })
      // Sort alphabetically with numeric sorting (same as backend getSequentialThumbnailFromFolder)
      // This ensures frontend display order matches backend rotation order
      .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: 'base' }));

    const totalCount = thumbnails.length;

    if (limit && limit > 0) {
      thumbnails = thumbnails.slice(0, limit);
    }

    res.json({ success: true, thumbnails, count: totalCount, folder: folder });
  } catch (error) {
    console.error('Error listing thumbnails:', error);
    res.status(500).json({ success: false, error: 'Failed to list thumbnails' });
  }
});

// Multer error handling wrappers to ensure API returns JSON 400 instead of HTML
const handleThumbnailArrayUpload = (req, res, next) => {
  thumbnailUpload.array('thumbnail', 100)(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, error: 'Ukuran file terlalu besar. Maksimal 2MB per gambar.' });
      }
      return res.status(400).json({ success: false, error: err.message || 'Gagal mengunggah thumbnail' });
    }
    next();
  });
};

const handleThumbnailSingleUpload = (req, res, next) => {
  thumbnailUpload.single('thumbnail')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, error: 'Ukuran file terlalu besar. Maksimal 2MB.' });
      }
      return res.status(400).json({ success: false, error: err.message || 'Gagal mengunggah thumbnail' });
    }
    next();
  });
};

// Upload thumbnail to user's gallery - supports multiple files (no limit)
app.post('/api/thumbnails', isAuthenticated, handleThumbnailArrayUpload, async (req, res) => {
  try {
    const userId = req.session.userId;
    const folder = req.body.folder || null;

    let thumbnailsDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));
    let urlPrefix = `/uploads/thumbnails/${userId}`;

    // If folder specified, use that folder
    if (folder) {
      // Validate folder name
      if (folder.includes('..') || folder.includes('/') || folder.includes('\\')) {
        return res.status(400).json({ success: false, error: 'Invalid folder name' });
      }
      thumbnailsDir = path.join(thumbnailsDir, folder);
      urlPrefix = `${urlPrefix}/${folder}`;
    }

    // Create directory if not exists
    if (!fs.existsSync(thumbnailsDir)) {
      fs.mkdirSync(thumbnailsDir, { recursive: true });
    }

    // Check current count (only files, not subdirectories)
    const items = fs.readdirSync(thumbnailsDir, { withFileTypes: true });
    const existingFiles = items.filter(item => item.isFile() && /\.(jpg|jpeg|png|webp)$/i.test(item.name));
    const currentCount = existingFiles.length;

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, error: 'No files uploaded' });
    }

    const filesToUpload = req.files;
    const uploadedThumbnails = [];

    for (let i = 0; i < filesToUpload.length; i++) {
      const file = filesToUpload[i];
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      const newFilename = `thumb_${Date.now()}_${i}${ext}`;
      const newPath = path.join(thumbnailsDir, newFilename);

      // Write buffer to file
      fs.writeFileSync(newPath, file.buffer);

      uploadedThumbnails.push({
        filename: newFilename,
        path: `${urlPrefix}/${newFilename}`,
        url: `${urlPrefix}/${newFilename}`,
        folder: folder
      });
    }

    res.json({
      success: true,
      thumbnails: uploadedThumbnails,
      // For backward compatibility with single upload
      thumbnail: uploadedThumbnails[0] || null,
      uploadedCount: uploadedThumbnails.length,
      count: currentCount + uploadedThumbnails.length,
      folder: folder
    });
  } catch (error) {
    console.error('Error uploading thumbnails:', error);
    res.status(500).json({ success: false, error: 'Failed to upload thumbnails' });
  }
});

// Delete thumbnail from user's gallery (supports folder parameter)
app.delete('/api/thumbnails/:filename', isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const filename = req.params.filename;
    const folder = req.query.folder || null;

    // Validate filename to prevent directory traversal
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return res.status(400).json({ success: false, error: 'Invalid filename' });
    }

    let thumbnailPath = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(userId));

    // If folder specified, use that folder
    if (folder) {
      // Validate folder name
      if (folder.includes('..') || folder.includes('/') || folder.includes('\\')) {
        return res.status(400).json({ success: false, error: 'Invalid folder name' });
      }
      thumbnailPath = path.join(thumbnailPath, folder);
    }

    thumbnailPath = path.join(thumbnailPath, filename);

    // Check if file exists and belongs to user
    if (!fs.existsSync(thumbnailPath)) {
      return res.status(404).json({ success: false, error: 'Thumbnail not found' });
    }

    // Delete the file
    fs.unlinkSync(thumbnailPath);

    res.json({ success: true, message: 'Thumbnail deleted successfully' });
  } catch (error) {
    console.error('Error deleting thumbnail:', error);
    res.status(500).json({ success: false, error: 'Failed to delete thumbnail' });
  }
});

// List YouTube streams (stream keys) - supports accountId parameter
app.get('/api/youtube/streams', isAuthenticated, async (req, res) => {
  try {
    const accountId = req.query.accountId ? parseInt(req.query.accountId) : null;
    let credentials;

    console.log('[/api/youtube/streams] Request with accountId:', accountId);

    if (accountId) {
      // Get specific account
      credentials = await YouTubeCredentials.findById(accountId);
      if (!credentials || credentials.userId !== req.session.userId) {
        console.log('[/api/youtube/streams] Account not found or unauthorized');
        return res.status(404).json({ success: false, error: 'Account not found' });
      }
    } else {
      // Get primary/first account
      credentials = await YouTubeCredentials.findByUserId(req.session.userId);
    }

    if (!credentials) {
      console.log('[/api/youtube/streams] No YouTube account connected');
      return res.status(400).json({
        success: false,
        error: 'YouTube account not connected'
      });
    }

    console.log('[/api/youtube/streams] Using account:', credentials.channelName);

    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    const streams = await youtubeService.listStreams(accessToken);
    console.log('[/api/youtube/streams] Found', streams.length, 'streams');

    res.json({ success: true, streams, accountId: credentials.id });
  } catch (error) {
    console.error('[/api/youtube/streams] Error:', error.message);

    if (error.message && error.message.includes('TOKEN_EXPIRED')) {
      return res.status(401).json({ success: false, error: error.message });
    }

    res.status(500).json({ success: false, error: 'Failed to list stream keys' });
  }
});

// Create a new stream key on demand for a YouTube account
app.post('/api/youtube/streams/create', isAuthenticated, async (req, res) => {
  try {
    const accountId = req.body.accountId ? parseInt(req.body.accountId) : null;
    let credentials;

    if (accountId) {
      credentials = await YouTubeCredentials.findById(accountId);
    } else {
      credentials = await YouTubeCredentials.findByUserId(req.session.userId);
    }

    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'YouTube account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
    const title = req.body.title || `OzangLive Key ${new Date().toLocaleDateString()}`;
    const createdStream = await youtubeService.createStreamKey(accessToken, title);

    res.json({ success: true, stream: createdStream, accountId: credentials.id });
  } catch (error) {
    console.error('[/api/youtube/streams/create] Error:', error.message);
    res.status(500).json({ success: false, error: error.message || 'Failed to create new stream key' });
  }
});

// Save stream key folder mapping
app.post('/api/stream-key-folder-mapping', isAuthenticated, async (req, res) => {
  try {
    const { streamKeyId, folderName } = req.body;
    const userId = req.session.userId;

    if (!streamKeyId) {
      return res.status(400).json({ success: false, error: 'Stream key ID is required' });
    }

    const db = require('./db/database').getDb();

    // Check if mapping exists and get current thumbnail_index
    const existing = await new Promise((resolve) => {
      db.get(`SELECT thumbnail_index, folder_name FROM stream_key_folder_mapping WHERE user_id = ? AND stream_key_id = ?`,
        [userId, streamKeyId], (err, row) => resolve(row));
    });

    // If folder changed, reset thumbnail_index to 0
    // If folder same, preserve thumbnail_index
    let newIndex = 0;
    if (existing) {
      if (existing.folder_name === (folderName || '')) {
        // Same folder, preserve index
        newIndex = existing.thumbnail_index || 0;
        console.log(`[stream-key-folder-mapping] Same folder, preserving index: ${newIndex}`);
      } else {
        // Different folder, reset index
        console.log(`[stream-key-folder-mapping] Folder changed from "${existing.folder_name}" to "${folderName || ''}", resetting index to 0`);
      }
    }

    // Upsert the mapping
    db.run(`
      INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, stream_key_id) DO UPDATE SET
        folder_name = excluded.folder_name,
        thumbnail_index = excluded.thumbnail_index,
        updated_at = CURRENT_TIMESTAMP
    `, [userId, streamKeyId, folderName || '', newIndex], function (err) {
      if (err) {
        console.error('[stream-key-folder-mapping] Error saving:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to save mapping' });
      }

      console.log(`[stream-key-folder-mapping] Saved: ${streamKeyId} -> ${folderName || 'root'}, index: ${newIndex}`);
      res.json({ success: true, streamKeyId, folderName: folderName || '', thumbnailIndex: newIndex });
    });
  } catch (error) {
    console.error('[stream-key-folder-mapping] Error:', error.message);
    res.status(500).json({ success: false, error: 'Failed to save mapping' });
  }
});

// Get stream key folder mapping
app.get('/api/stream-key-folder-mapping/:streamKeyId', isAuthenticated, async (req, res) => {
  try {
    const { streamKeyId } = req.params;
    const userId = req.session.userId;

    const db = require('./db/database').getDb();

    db.get(`
      SELECT folder_name, thumbnail_index FROM stream_key_folder_mapping
      WHERE user_id = ? AND stream_key_id = ?
    `, [userId, streamKeyId], (err, row) => {
      if (err) {
        console.error('[stream-key-folder-mapping] Error getting:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to get mapping' });
      }

      if (row) {
        res.json({ success: true, streamKeyId, folderName: row.folder_name, thumbnailIndex: row.thumbnail_index || 0, found: true });
      } else {
        res.json({ success: true, streamKeyId, folderName: null, thumbnailIndex: 0, found: false });
      }
    });
  } catch (error) {
    console.error('[stream-key-folder-mapping] Error:', error.message);
    res.status(500).json({ success: false, error: 'Failed to get mapping' });
  }
});

// Update thumbnail index for stream key
app.put('/api/stream-key-folder-mapping/:streamKeyId/thumbnail-index', isAuthenticated, async (req, res) => {
  try {
    const { streamKeyId } = req.params;
    const { thumbnailIndex } = req.body;
    const userId = req.session.userId;

    const db = require('./db/database').getDb();

    db.run(`
      UPDATE stream_key_folder_mapping 
      SET thumbnail_index = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND stream_key_id = ?
    `, [thumbnailIndex || 0, userId, streamKeyId], function (err) {
      if (err) {
        console.error('[stream-key-folder-mapping] Error updating thumbnail index:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to update thumbnail index' });
      }

      if (this.changes === 0) {
        // Record doesn't exist, create it
        db.run(`
          INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
          VALUES (?, ?, '', ?, CURRENT_TIMESTAMP)
        `, [userId, streamKeyId, thumbnailIndex || 0], function (insertErr) {
          if (insertErr) {
            console.error('[stream-key-folder-mapping] Error creating record:', insertErr.message);
            return res.status(500).json({ success: false, error: 'Failed to create mapping' });
          }
          console.log(`[stream-key-folder-mapping] Created with thumbnail_index: ${streamKeyId} -> ${thumbnailIndex}`);
          res.json({ success: true, streamKeyId, thumbnailIndex: thumbnailIndex || 0 });
        });
      } else {
        console.log(`[stream-key-folder-mapping] Updated thumbnail_index: ${streamKeyId} -> ${thumbnailIndex}`);
        res.json({ success: true, streamKeyId, thumbnailIndex: thumbnailIndex || 0 });
      }
    });
  } catch (error) {
    console.error('[stream-key-folder-mapping] Error:', error.message);
    res.status(500).json({ success: false, error: 'Failed to update thumbnail index' });
  }
});

// Increment thumbnail index for stream key (for reschedule)
app.post('/api/stream-key-folder-mapping/:streamKeyId/increment-thumbnail', isAuthenticated, async (req, res) => {
  try {
    const { streamKeyId } = req.params;
    const { totalThumbnails } = req.body;
    const userId = req.session.userId;

    const db = require('./db/database').getDb();

    // First get current index
    db.get(`
      SELECT thumbnail_index, folder_name FROM stream_key_folder_mapping 
      WHERE user_id = ? AND stream_key_id = ?
    `, [userId, streamKeyId], (err, row) => {
      if (err) {
        console.error('[stream-key-folder-mapping] Error getting current index:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to get current index' });
      }

      const currentIndex = row ? (row.thumbnail_index || 0) : 0;
      const folderName = row ? (row.folder_name || '') : '';
      // Calculate next index - NO modulo! Just increment.
      // Modulo is applied when selecting thumbnail, not when storing index.
      const nextIndex = currentIndex + 1;

      console.log(`[stream-key-folder-mapping] Incrementing: ${streamKeyId} ${currentIndex} -> ${nextIndex}`);

      if (row) {
        // Update existing record
        db.run(`
          UPDATE stream_key_folder_mapping 
          SET thumbnail_index = ?, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND stream_key_id = ?
        `, [nextIndex, userId, streamKeyId], function (updateErr) {
          if (updateErr) {
            console.error('[stream-key-folder-mapping] Error incrementing thumbnail index:', updateErr.message);
            return res.status(500).json({ success: false, error: 'Failed to increment thumbnail index' });
          }
          console.log(`[stream-key-folder-mapping] ✅ Incremented thumbnail_index: ${streamKeyId} ${currentIndex} -> ${nextIndex}`);
          res.json({
            success: true,
            streamKeyId,
            previousIndex: currentIndex,
            thumbnailIndex: nextIndex,
            folderName
          });
        });
      } else {
        // Create new record with index 1 (since we're incrementing from 0)
        db.run(`
          INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
          VALUES (?, ?, '', 1, CURRENT_TIMESTAMP)
        `, [userId, streamKeyId], function (insertErr) {
          if (insertErr) {
            console.error('[stream-key-folder-mapping] Error creating record:', insertErr.message);
            return res.status(500).json({ success: false, error: 'Failed to create mapping' });
          }
          console.log(`[stream-key-folder-mapping] ✅ Created with thumbnail_index: ${streamKeyId} -> 1`);
          res.json({
            success: true,
            streamKeyId,
            previousIndex: 0,
            thumbnailIndex: 1,
            folderName: ''
          });
        });
      }
    });
  } catch (error) {
    console.error('[stream-key-folder-mapping] Error:', error.message);
    res.status(500).json({ success: false, error: 'Failed to increment thumbnail index' });
  }
});

// Initialize thumbnail rotation for a stream key (set starting index)
app.post('/api/stream-key-folder-mapping/:streamKeyId/init', isAuthenticated, async (req, res) => {
  try {
    const { streamKeyId } = req.params;
    const { folderName, thumbnailIndex } = req.body;
    const userId = req.session.userId;

    const db = require('./db/database').getDb();

    const index = parseInt(thumbnailIndex) || 0;
    const folder = folderName || '';

    db.run(`
      INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, stream_key_id) DO UPDATE SET
        folder_name = excluded.folder_name,
        thumbnail_index = excluded.thumbnail_index,
        updated_at = CURRENT_TIMESTAMP
    `, [userId, streamKeyId, folder, index], function (err) {
      if (err) {
        console.error('[stream-key-folder-mapping] Error initializing:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to initialize' });
      }
      console.log(`[stream-key-folder-mapping] ✅ Initialized: ${streamKeyId} -> index=${index}, folder="${folder}"`);
      res.json({
        success: true,
        streamKeyId,
        thumbnailIndex: index,
        folderName: folder
      });
    });
  } catch (error) {
    console.error('[stream-key-folder-mapping] Error:', error.message);
    res.status(500).json({ success: false, error: 'Failed to initialize' });
  }
});

// Get broadcast settings (including thumbnail folder)
app.get('/api/youtube/broadcast-settings/:broadcastId', isAuthenticated, async (req, res) => {
  try {
    const { broadcastId } = req.params;
    const accountId = req.query.accountId ? parseInt(req.query.accountId) : null;

    console.log(`[broadcast-settings] Getting settings for broadcast ${broadcastId}, accountId: ${accountId}`);

    const settings = await YouTubeBroadcastSettings.findByBroadcastId(broadcastId);

    if (settings) {
      // If settings exist but thumbnailFolder is null, try to get from template
      let thumbnailFolder = settings.thumbnailFolder;
      if ((thumbnailFolder === null || thumbnailFolder === undefined) && settings.templateId) {
        try {
          const template = await BroadcastTemplate.findById(settings.templateId);
          if (template && template.thumbnail_folder !== undefined) {
            thumbnailFolder = template.thumbnail_folder;
            console.log(`[broadcast-settings] Using thumbnail_folder from template ${settings.templateId}: ${thumbnailFolder || 'root'}`);
          }
        } catch (templateErr) {
          console.error('[broadcast-settings] Error getting template:', templateErr.message);
        }
      }

      // If still no thumbnailFolder, try to get from account's template
      if ((thumbnailFolder === null || thumbnailFolder === undefined) && accountId) {
        try {
          const templates = await BroadcastTemplate.findByUserId(req.session.userId);
          const accountTemplate = templates.find(t => t.account_id === accountId && t.thumbnail_folder !== null && t.thumbnail_folder !== undefined);
          if (accountTemplate) {
            thumbnailFolder = accountTemplate.thumbnail_folder;
            console.log(`[broadcast-settings] Using thumbnail_folder from account template "${accountTemplate.name}": ${thumbnailFolder || 'root'}`);
          }
        } catch (templateErr) {
          console.error('[broadcast-settings] Error getting account template:', templateErr.message);
        }
      }

      res.json({
        success: true,
        settings: {
          broadcastId: settings.broadcast_id,
          thumbnailFolder: thumbnailFolder,
          templateId: settings.templateId,
          enableAutoStart: settings.enableAutoStart,
          enableAutoStop: settings.enableAutoStop,
          enableDvr: settings.enableDvr,
          unlistReplayOnEnd: settings.unlistReplayOnEnd,
          thumbnailIndex: settings.thumbnailIndex || 0,
          thumbnailPath: settings.thumbnailPath || null,
          pinnedThumbnail: settings.pinnedThumbnail || null,
          titleFolderId: settings.title_folder_id || null
        },
        found: true
      });
    } else {
      // No settings found - try to get thumbnail_folder from template for this account
      let fallbackFolder = null;
      let fallbackTemplateName = null;

      try {
        const templates = await BroadcastTemplate.findByUserId(req.session.userId);
        console.log(`[broadcast-settings] Found ${templates?.length || 0} templates for user`);

        if (templates && templates.length > 0) {
          // Log all templates for debugging
          templates.forEach(t => {
            console.log(`[broadcast-settings] Template: "${t.name}", account_id: ${t.account_id}, thumbnail_folder: ${t.thumbnail_folder === null ? 'NULL' : `"${t.thumbnail_folder}"`}, recurring: ${t.recurring_enabled}`);
          });

          // First try to find template for this specific account
          let matchingTemplate = null;

          if (accountId) {
            // Find template for this account, prefer recurring enabled, with thumbnail_folder set
            matchingTemplate = templates.find(t => t.account_id === accountId && t.recurring_enabled && t.thumbnail_folder !== null && t.thumbnail_folder !== undefined);
            console.log(`[broadcast-settings] Looking for recurring template with account_id ${accountId} and thumbnail_folder set: ${matchingTemplate ? 'found' : 'not found'}`);

            if (!matchingTemplate) {
              // Try any template for this account with thumbnail_folder set
              matchingTemplate = templates.find(t => t.account_id === accountId && t.thumbnail_folder !== null && t.thumbnail_folder !== undefined);
              console.log(`[broadcast-settings] Looking for any template with account_id ${accountId} and thumbnail_folder set: ${matchingTemplate ? 'found' : 'not found'}`);
            }

            if (!matchingTemplate) {
              // Try any template for this account (even without thumbnail_folder)
              matchingTemplate = templates.find(t => t.account_id === accountId);
              console.log(`[broadcast-settings] Looking for any template with account_id ${accountId}: ${matchingTemplate ? `found "${matchingTemplate.name}"` : 'not found'}`);
            }
          }

          // If no account-specific template with folder, use most recently used with folder
          if (!matchingTemplate || matchingTemplate.thumbnail_folder === null || matchingTemplate.thumbnail_folder === undefined) {
            const sortedTemplates = templates
              .filter(t => t.thumbnail_folder !== null && t.thumbnail_folder !== undefined)
              .sort((a, b) => {
                const aTime = a.last_run_at ? new Date(a.last_run_at).getTime() : 0;
                const bTime = b.last_run_at ? new Date(b.last_run_at).getTime() : 0;
                return bTime - aTime;
              });

            if (sortedTemplates.length > 0) {
              matchingTemplate = sortedTemplates[0];
              console.log(`[broadcast-settings] Using most recent template with folder: "${matchingTemplate.name}"`);
            }
          }

          if (matchingTemplate && matchingTemplate.thumbnail_folder !== null && matchingTemplate.thumbnail_folder !== undefined) {
            fallbackFolder = matchingTemplate.thumbnail_folder;
            fallbackTemplateName = matchingTemplate.name;
            console.log(`[broadcast-settings] Final fallback: template "${fallbackTemplateName}", folder: "${fallbackFolder}"`);
          } else {
            console.log(`[broadcast-settings] No template with thumbnail_folder found`);
          }
        }
      } catch (templateErr) {
        console.error('[broadcast-settings] Error getting fallback template:', templateErr.message);
      }

      res.json({
        success: true,
        settings: fallbackFolder !== null ? {
          thumbnailFolder: fallbackFolder,
          isFallback: true,
          fallbackTemplateName: fallbackTemplateName
        } : null,
        found: fallbackFolder !== null
      });
    }
  } catch (error) {
    console.error('[broadcast-settings] Error:', error.message);
    res.status(500).json({ success: false, error: 'Failed to get broadcast settings' });
  }
});

// Get YouTube channel defaults for auto-fill - supports accountId parameter
app.get('/api/youtube/channel-defaults', isAuthenticated, async (req, res) => {
  try {
    const accountId = req.query.accountId ? parseInt(req.query.accountId) : null;
    let credentials;

    if (accountId) {
      credentials = await YouTubeCredentials.findById(accountId);
      if (!credentials || String(credentials.userId) !== String(req.session.userId)) {
        return res.status(404).json({ success: false, error: 'Account not found' });
      }
    } else {
      credentials = await YouTubeCredentials.findByUserId(req.session.userId);
    }

    if (!credentials) {
      return res.status(400).json({
        success: false,
        error: 'YouTube account not connected'
      });
    }

    const defaults = await resolveChannelDefaults(credentials, req.session.userId);

    res.json({ success: true, defaults, accountId: credentials.id, channelName: credentials.channelName });
  } catch (error) {
    console.error('Error fetching channel defaults:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch channel defaults' });
  }
});

// List YouTube broadcasts - supports accountId parameter
// Cache for YouTube broadcasts API calls (in-memory cache)
const broadcastsApiCache = new Map();
const BROADCASTS_CACHE_TTL = 60000; // 60 seconds (increased from 30s for better performance)

// Invalidate all cached broadcast lists for a user (both the "all accounts" key and per-account keys).
// Must be called after any create/update/delete so the next fetch returns fresh data.
function invalidateBroadcastsCache(userId) {
  if (userId === undefined || userId === null) return;
  const prefix = `user_${userId}_`;
  let cleared = 0;
  for (const key of broadcastsApiCache.keys()) {
    if (key.startsWith(prefix)) {
      broadcastsApiCache.delete(key);
      cleared++;
    }
  }
  if (cleared > 0) {
    console.log(`[Cache INVALIDATE] Cleared ${cleared} broadcast cache entr${cleared === 1 ? 'y' : 'ies'} for user ${userId}`);
  }
}
global.invalidateBroadcastsCache = invalidateBroadcastsCache;
if (typeof youtubeAutoSyncScheduler !== 'undefined' && typeof youtubeAutoSyncScheduler.setCacheInvalidator === 'function') {
  youtubeAutoSyncScheduler.setCacheInvalidator(invalidateBroadcastsCache);
}

// Helper to merge local broadcast settings (dual_stream, altered_content, unlist_replay_on_end, etc.) into YouTube API broadcast objects
async function attachLocalSettingsToBroadcasts(broadcastsList, userId) {
  if (!broadcastsList || broadcastsList.length === 0) return broadcastsList;
  const broadcastIds = broadcastsList.map(b => b && b.id).filter(Boolean);
  if (broadcastIds.length === 0) return broadcastsList;

  try {
    const placeholders = broadcastIds.map(() => '?').join(',');
    const settingsRows = await new Promise((resolve) => {
      db.all(
        `SELECT broadcast_id, dual_stream, altered_content, enable_dvr, unlist_replay_on_end, vertical_stream_key, thumbnail_folder, thumbnail_path, pinned_thumbnail, tags,
                title_folder_id, audio_id, video_id
         FROM youtube_broadcast_settings 
         WHERE broadcast_id IN (${placeholders})`,
        broadcastIds,
        (err, rows) => resolve(err ? [] : (rows || []))
      );
    });

    const streamRows = await new Promise((resolve) => {
      db.all(
        `SELECT s.youtube_broadcast_id, s.stream_key, s.stream_id, s.dual_stream, s.altered_content, s.enable_dvr, s.unlist_replay_on_end, s.vertical_stream_key, s.tags,
                s.stream_duration_hours, s.stream_duration_minutes, s.duration, s.loop_video, s.video_id, s.audio_id, s.schedule_type, s.recurring_time, s.schedule_days,
                s.recurring_enabled, s.schedule_time, s.title_folder_id,
                v.title AS video_title,
                COALESCE(a.title, pl.name) AS audio_title
         FROM streams s
         LEFT JOIN videos v ON s.video_id = v.id
         LEFT JOIN audios a ON s.audio_id = a.id
         LEFT JOIN playlists pl ON s.audio_id = pl.id
         WHERE s.youtube_broadcast_id IN (${placeholders})`,
        broadcastIds,
        (err, rows) => resolve(err ? [] : (rows || []))
      );
    });

    const settingsMap = new Map();
    settingsRows.forEach(row => {
      if (row.broadcast_id) {
        settingsMap.set(row.broadcast_id, {
          dual_stream: row.dual_stream === 1 || row.dual_stream === '1' || row.dual_stream === true,
          altered_content: row.altered_content === 1 || row.altered_content === '1' || row.altered_content === true,
          enable_dvr: row.enable_dvr === 1 || row.enable_dvr === '1' || row.enable_dvr === true,
          unlist_replay_on_end: row.unlist_replay_on_end !== 0 && row.unlist_replay_on_end !== '0' && row.unlist_replay_on_end !== false,
          vertical_stream_key: row.vertical_stream_key || null,
          thumbnail_folder: row.thumbnail_folder || null,
          thumbnail_path: row.thumbnail_path || null,
          pinned_thumbnail: row.pinned_thumbnail || null,
          tags: row.tags,
          title_folder_id: row.title_folder_id || null,
          audio_id: row.audio_id || null,
          video_id: row.video_id || null
        });
      }
    });

    streamRows.forEach(s => {
      if (s.youtube_broadcast_id) {
        const existing = settingsMap.get(s.youtube_broadcast_id) || {};
        const isDual = existing.dual_stream || s.dual_stream === 1 || s.dual_stream === '1' || s.dual_stream === true;
        const isAltered = existing.altered_content || s.altered_content === 1 || s.altered_content === '1' || s.altered_content === true;
        const isDvr = existing.enable_dvr || s.enable_dvr === 1 || s.enable_dvr === '1' || s.enable_dvr === true;
        const isUnlist = existing.unlist_replay_on_end !== undefined ? existing.unlist_replay_on_end : (s.unlist_replay_on_end !== 0 && s.unlist_replay_on_end !== '0' && s.unlist_replay_on_end !== false);
        const durationMins = parseInt(s.stream_duration_minutes) || ((parseInt(s.stream_duration_hours) || 0) * 60);
        const durationHours = parseInt(s.stream_duration_hours) || Math.floor(durationMins / 60);
        const durationMinutes = durationMins % 60;
        settingsMap.set(s.youtube_broadcast_id, {
          ...existing,
          dual_stream: isDual,
          altered_content: isAltered,
          enable_dvr: isDvr,
          unlist_replay_on_end: isUnlist,
          vertical_stream_key: existing.vertical_stream_key || s.vertical_stream_key || null,
          stream_key: s.stream_key || null,
          stream_id: s.stream_id || null,
          stream_duration_hours: durationHours,
          stream_duration_minutes: durationMins,
          duration: durationMins,
          loop_video: s.loop_video !== 0 && s.loop_video !== '0' && s.loop_video !== false,
          video_id: s.video_id || existing.video_id || null,
          video_title: s.video_title || null,
          audio_id: s.audio_id || existing.audio_id || null,
          audio_title: s.audio_title || null,
          title_folder_id: s.title_folder_id || existing.title_folder_id || null,
          schedule_type: s.schedule_type || 'once',
          recurring_time: s.recurring_time || null,
          schedule_days: s.schedule_days || null,
          recurring_enabled: s.recurring_enabled !== undefined ? (s.recurring_enabled === 1 || s.recurring_enabled === true || s.recurring_enabled === '1') : false,
          scheduled_start_time: s.schedule_time || null
        });
      }
    });

    // Fallback: ambil streams user yang memiliki durasi untuk pencocokan jika ada broadcast tanpa setting
    const userFallbackStreams = await new Promise((resolve) => {
      db.all(
        `SELECT s.stream_key, s.stream_id, s.title, s.dual_stream, s.altered_content, s.unlist_replay_on_end, s.vertical_stream_key,
                s.stream_duration_hours, s.stream_duration_minutes, s.duration, s.loop_video, s.video_id, s.audio_id, s.schedule_type, s.recurring_time, s.schedule_days,
                s.recurring_enabled, s.schedule_time, s.title_folder_id,
                v.title AS video_title,
                COALESCE(a.title, pl.name) AS audio_title
         FROM streams s
         LEFT JOIN videos v ON s.video_id = v.id
         LEFT JOIN audios a ON s.audio_id = a.id
         LEFT JOIN playlists pl ON s.audio_id = pl.id
         WHERE (s.user_id = ? OR CAST(s.user_id AS TEXT) = CAST(? AS TEXT)) AND s.stream_duration_minutes > 0
         ORDER BY s.id DESC`,
        [userId, String(userId)],
        (err, rows) => resolve(err ? [] : (rows || []))
      );
    });

    broadcastsList.forEach(b => {
      if (!b || !b.id) return;
      let s = settingsMap.get(b.id) || {};

      // Fallback matching by streamKey or title jika stream_duration_minutes masih kosong
      if ((!s.stream_duration_minutes || s.stream_duration_minutes === 0) && userFallbackStreams && userFallbackStreams.length > 0) {
        const matched = userFallbackStreams.find(st => 
          (b.streamKey && st.stream_key && st.stream_key === b.streamKey) ||
          (b.title && st.title && st.title.trim() === b.title.trim())
        );
        if (matched) {
          const dMins = parseInt(matched.stream_duration_minutes) || ((parseInt(matched.stream_duration_hours) || 0) * 60);
          const dHrs = parseInt(matched.stream_duration_hours) || Math.floor(dMins / 60);
          s = {
            ...s,
            stream_duration_hours: dHrs,
            stream_duration_minutes: dMins,
            duration: dMins,
            loop_video: matched.loop_video !== 0 && matched.loop_video !== '0' && matched.loop_video !== false,
            stream_key: s.stream_key || matched.stream_key || null,
            stream_id: s.stream_id || matched.stream_id || null,
            video_id: s.video_id || matched.video_id || null,
            video_title: s.video_title || matched.video_title || null,
            audio_id: s.audio_id || matched.audio_id || null,
            audio_title: s.audio_title || matched.audio_title || null,
            title_folder_id: s.title_folder_id || matched.title_folder_id || null,
            schedule_type: s.schedule_type || matched.schedule_type || 'once',
            recurring_time: s.recurring_time || matched.recurring_time || null,
            schedule_days: s.schedule_days || matched.schedule_days || null,
            recurring_enabled: s.recurring_enabled !== undefined ? s.recurring_enabled : (matched.recurring_enabled === 1 || matched.recurring_enabled === true || matched.recurring_enabled === '1'),
            scheduled_start_time: s.scheduled_start_time || matched.schedule_time || null
          };
        }
      }

      b.dual_stream = s.dual_stream ? 1 : 0;
      b.dualStream = !!s.dual_stream;
      b.altered_content = s.altered_content ? 1 : 0;
      b.alteredContent = !!s.altered_content;
      b.enable_dvr = s.enable_dvr ? 1 : 0;
      b.enableDvr = !!s.enable_dvr;
      b.unlist_replay_on_end = s.unlist_replay_on_end !== undefined ? (s.unlist_replay_on_end ? 1 : 0) : 1;
      b.unlistReplayOnEnd = s.unlist_replay_on_end !== undefined ? !!s.unlist_replay_on_end : true;
      if (s.vertical_stream_key) b.vertical_stream_key = s.vertical_stream_key;
      if (s.thumbnail_folder) b.thumbnailFolder = s.thumbnail_folder;
      if (s.thumbnail_path) b.thumbnailPath = s.thumbnail_path;
      if (s.pinned_thumbnail) {
        b.pinnedThumbnail = s.pinned_thumbnail;
        b.pinned_thumbnail = s.pinned_thumbnail;
      }
      b.stream_duration_hours = s.stream_duration_hours || 0;
      b.streamDurationHours = s.stream_duration_hours || 0;
      b.stream_duration_minutes = s.stream_duration_minutes || 0;
      b.streamDurationMinutes = s.stream_duration_minutes || 0;
      b.duration = s.duration || s.stream_duration_minutes || 0;
      b.loop_video = s.loop_video !== false;
      b.loopVideo = s.loop_video !== false;
      if (!b.streamKey && s.stream_key) b.streamKey = s.stream_key;
      if (!b.streamId && s.stream_id) b.streamId = s.stream_id;
      b.videoId = s.video_id || null;
      b.videoTitle = s.video_title || null;
      b.audioId = s.audio_id || null;
      b.audioTitle = s.audio_title || null;
      b.titleFolderId = s.title_folder_id || null;
      b.title_folder_id = s.title_folder_id || null;
      b.scheduleType = s.schedule_type || 'once';
      b.recurringTime = s.recurring_time || null;
      b.scheduleDays = s.schedule_days || null;
      b.recurringEnabled = !!s.recurring_enabled;
      if (s.scheduled_start_time && !b.scheduledStartTime) {
        b.scheduledStartTime = s.scheduled_start_time;
      }
    });
  } catch (err) {
    console.warn('[Broadcasts API] Error attaching local settings:', err.message);
  }

  return broadcastsList;
}

/**
 * Synchronize incoming YouTube broadcasts with the local streams database.
 * If a broadcast exists on YouTube (e.g. created on YouTube Studio web) but is missing from
 * the local streams table, insert it so it appears in Control Room and can be controlled/deleted.
 */
async function syncYouTubeBroadcastsToLocalStreams(broadcastsList, userId) {
  if (!Array.isArray(broadcastsList) || broadcastsList.length === 0 || !userId) {
    return broadcastsList;
  }

  try {
    const db = require('./db/database').getDb();
    
    // Get all existing streams for this user
    const existingStreams = await new Promise((resolve) => {
      db.all(
        `SELECT id, title, youtube_broadcast_id, stream_key, schedule_time, status, video_id, youtube_account_id
         FROM streams
         WHERE (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))`,
        [userId, String(userId)],
        (err, rows) => resolve(err ? [] : (rows || []))
      );
    });

    const streamByBroadcastId = new Map();
    existingStreams.forEach(st => {
      if (st.youtube_broadcast_id) {
        streamByBroadcastId.set(st.youtube_broadcast_id, st);
      }
    });

    for (const b of broadcastsList) {
      if (!b) continue;
      const bId = b.id || b.broadcastId || b.youtube_broadcast_id;
      if (!bId) continue;

      // Ignore local scheduled placeholders that haven't been pushed to YouTube yet
      if (String(bId).startsWith('scheduled_stream_')) {
        continue;
      }

      // Ignore completed, ended, or revoked broadcasts
      const lifeCycle = String((b.lifeCycleStatus || b.status?.lifeCycleStatus || b.status || '')).toLowerCase();
      if (lifeCycle === 'complete' || lifeCycle === 'completed' || lifeCycle === 'revoked' || lifeCycle === 'ended') {
        continue;
      }

      const existing = streamByBroadcastId.get(bId);
      if (existing) {
        // Attach local streamId to broadcast object so UI knows its database record
        b.streamId = existing.id;
        
        // Update stream key locally if it was missing previously
        const newStreamKey = b.streamKey || b.stream_key || '';
        const currentStreamKey = existing.stream_key || '';
        if (newStreamKey && !currentStreamKey) {
          db.run('UPDATE streams SET stream_key = ? WHERE id = ?', [newStreamKey, existing.id], () => {});
        }
      } else {
        // Broadcast from YouTube.com that has not been saved into local streams table!
        try {
          const rawSchedule = b.scheduledStartTime || b.schedule_time || b.snippet?.scheduledStartTime || null;
          let scheduleIso = null;
          if (rawSchedule) {
            const parsed = new Date(rawSchedule);
            if (!isNaN(parsed.getTime())) scheduleIso = parsed.toISOString();
          }

          const newStreamData = {
            title: b.title || b.snippet?.title || 'YouTube Live Broadcast',
            video_id: null, // User can select video when clicking Start / Edit
            audio_id: null,
            rtmp_url: b.rtmpUrl || b.rtmp_url || 'rtmp://a.rtmp.youtube.com/live2',
            stream_key: b.streamKey || b.stream_key || '',
            platform: 'YouTube',
            platform_icon: 'ti-brand-youtube',
            bitrate: 2500,
            resolution: '1280x720',
            fps: 30,
            orientation: 'horizontal',
            loop_video: 1,
            schedule_type: 'once',
            schedule_time: scheduleIso,
            status: (lifeCycle === 'live' || lifeCycle === 'activelive') ? 'live' : 'scheduled',
            user_id: userId,
            youtube_broadcast_id: bId,
            youtube_account_id: b.accountId || b.youtube_account_id || null
          };

          const created = await Stream.create(newStreamData);
          if (created && created.id) {
            b.streamId = created.id;
            streamByBroadcastId.set(bId, created);
            console.log(`[SyncYouTube] ✅ Synced YouTube broadcast "${newStreamData.title}" (${bId}) to local stream #${created.id}`);

            try {
              await YouTubeBroadcastSettings.upsert({
                broadcastId: bId,
                userId: userId,
                accountId: b.accountId || b.youtube_account_id || null,
                title: newStreamData.title,
                description: b.description || b.snippet?.description || '',
                privacyStatus: b.privacyStatus || b.status?.privacyStatus || 'unlisted',
                thumbnailPath: b.thumbnailPath || b.thumbnailUrl || b.snippet?.thumbnails?.high?.url || null
              });
            } catch (setErr) {
              // Non-blocking
            }
          }
        } catch (createErr) {
          console.warn(`[SyncYouTube] Warning creating stream record for broadcast ${bId}:`, createErr.message);
        }
      }
    }
  } catch (syncErr) {
    console.error('[SyncYouTube] Error during broadcast sync:', syncErr.message);
  }

  return broadcastsList;
}

/**
 * Automatically perform YouTube broadcast sync in the background
 * (e.g. when an account is marked primary, reconnects, or connects for the first time)
 */
async function performBackgroundYouTubeSync(userId, targetAccountId = null) {
  if (!userId) return { success: false, error: 'User ID missing' };
  try {
    invalidateBroadcastsCache(userId);

    let accounts = [];
    if (targetAccountId) {
      const acc = await YouTubeCredentials.findById(targetAccountId);
      if (acc && String(acc.userId) === String(userId)) {
        accounts = [acc];
      }
    }
    
    // If no target account specified, find primary account or all accounts
    if (accounts.length === 0) {
      const primaryAcc = await YouTubeCredentials.getPrimary(userId);
      if (primaryAcc) {
        accounts = [primaryAcc];
      } else {
        accounts = await YouTubeCredentials.findAllByUserId(userId);
      }
    }

    if (!accounts || accounts.length === 0) {
      return { success: false, error: 'Tidak ada akun YouTube yang terhubung.' };
    }

    let allFetchedBroadcasts = [];
    for (const acc of accounts) {
      try {
        const accessToken = await youtubeService.getAccessToken(acc.clientId, acc.clientSecret, acc.refreshToken, 0, acc.id);
        const broadcasts = await youtubeService.listBroadcasts(accessToken, { broadcastStatus: 'all' });
        if (Array.isArray(broadcasts)) {
          broadcasts.forEach(b => {
            allFetchedBroadcasts.push({
              ...b,
              accountId: acc.id,
              channelName: acc.channelName
            });
          });
        }
      } catch (accErr) {
        console.warn(`[Auto-Sync] Error fetching for account ${acc.channelName}:`, accErr.message);
      }
    }

    if (allFetchedBroadcasts.length > 0) {
      await syncYouTubeBroadcastsToLocalStreams(allFetchedBroadcasts, userId);
    }
    invalidateBroadcastsCache(userId);
    console.log(`[Auto-Sync] Background sync completed for user ${userId} (${allFetchedBroadcasts.length} broadcasts processed)`);
    return { success: true, count: allFetchedBroadcasts.length };
  } catch (err) {
    console.error('[Auto-Sync] Error in background sync:', err.message);
    return { success: false, error: err.message };
  }
}
global.performBackgroundYouTubeSync = performBackgroundYouTubeSync;

app.get('/api/youtube/broadcasts', isAuthenticated, async (req, res) => {
  try {
    const accountId = req.query.accountId ? parseInt(req.query.accountId) : null;
    const forceRefresh = req.query.force === '1' || req.query.force === 'true';
    const userId = req.session.userId;
    
    // Create cache key
    const cacheKey = accountId ? `user_${userId}_account_${accountId}` : `user_${userId}_all`;
    
    // Check cache first (skipped if forceRefresh is requested; empty list expires in 3s)
    if (forceRefresh) {
      invalidateBroadcastsCache(userId);
    } else {
      const cached = broadcastsApiCache.get(cacheKey);
      if (cached) {
        const cacheAge = Date.now() - cached.timestamp;
        const maxAge = (cached.data && cached.data.length > 0) ? BROADCASTS_CACHE_TTL : 3000;
        if (cacheAge < maxAge) {
          console.log(`[Cache HIT] Returning cached broadcasts for ${cacheKey} (${cached.data.length} items, age: ${Math.round(cacheAge / 1000)}s)`);
          return res.json({ success: true, broadcasts: cached.data, accounts: cached.accounts || [], errors: cached.errors || [], cached: true });
        }
      }
    }
    
    console.log(`[Cache MISS] Fetching fresh broadcasts for ${cacheKey} (force: ${forceRefresh})`);

    // Helper to retrieve all locally recorded active/scheduled broadcasts for this user from streams table only
    const getLocalStreams = () => new Promise((resolve) => {
      db.all(
        `SELECT s.*,
                COALESCE(yc.channel_name, 'YouTube Channel') AS channel_name
         FROM streams s
         LEFT JOIN youtube_credentials yc ON s.youtube_account_id = yc.id
         WHERE (s.user_id = ? OR CAST(s.user_id AS TEXT) = CAST(? AS TEXT)) 
           AND s.status IN ('scheduled', 'live', 'liveStarting', 'starting')
           AND s.status NOT IN ('completed', 'offline')
           AND (s.youtube_lifecycle_status IS NULL OR s.youtube_lifecycle_status NOT IN ('complete', 'completed', 'revoked', 'ended'))`,
        [userId, String(userId)],
        (err, streamRows) => {
          const sRows = (err ? [] : (streamRows || []));
          if (sRows.length === 0) {
            return resolve([]);
          }
          
          db.all(
            `SELECT broadcast_id, user_id, account_id, title, description, category_id, original_privacy_status, thumbnail_path, tags, created_at
             FROM youtube_broadcast_settings
             WHERE (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))
               AND broadcast_id IS NOT NULL 
               AND broadcast_id != ''`,
            [userId, String(userId)],
            (settingsErr, settingsRows) => {
              const setRows = (settingsErr ? [] : (settingsRows || []));
              
              // Settings map by broadcastId
              const settingsMap = new Map();
              setRows.forEach(st => {
                if (st.broadcast_id) {
                  settingsMap.set(st.broadcast_id, st);
                }
              });

              const activeStreamIds = new Set(
                (typeof streamingService !== 'undefined' && typeof streamingService.getActiveStreams === 'function')
                  ? streamingService.getActiveStreams().map(s => String(typeof s === 'object' && s !== null ? s.id : s))
                  : []
              );

              const resultList = [];
              
              sRows.forEach(sr => {
                const bKey = sr.youtube_broadcast_id || `scheduled_stream_${sr.id}`;
                const savedSetting = settingsMap.get(bKey) || settingsMap.get(sr.youtube_broadcast_id || '') || settingsMap.get(`scheduled_stream_${sr.id}`) || null;
                const isActiveInMemory = activeStreamIds.has(String(sr.id));
                const isLive = isActiveInMemory || sr.status === 'live';
                const currentStatus = isLive ? 'live' : (sr.status || 'scheduled');
                
                resultList.push({
                  id: bKey,
                  broadcastId: bKey,
                  streamId: sr.id,
                  title: sr.title || (savedSetting ? savedSetting.title : 'Scheduled Broadcast'),
                  description: (savedSetting && savedSetting.description) || sr.description || '',
                  rtmp_url: sr.rtmp_url || 'rtmp://a.rtmp.youtube.com/live2',
                  stream_key: sr.stream_key || '',
                  streamKey: sr.stream_key || '',
                  schedule_time: sr.schedule_time || null,
                  scheduledStartTime: sr.schedule_time || null,
                  youtube_broadcast_id: sr.youtube_broadcast_id || bKey,
                  youtube_account_id: sr.youtube_account_id ? parseInt(sr.youtube_account_id) : (savedSetting?.account_id ? parseInt(savedSetting.account_id) : null),
                  accountId: sr.youtube_account_id ? parseInt(sr.youtube_account_id) : (savedSetting?.account_id ? parseInt(savedSetting.account_id) : null),
                  channelName: sr.channel_name || 'YouTube Channel',
                  privacyStatus: (savedSetting && savedSetting.original_privacy_status) || sr.privacy_status || 'unlisted',
                  thumbnailPath: (savedSetting && savedSetting.thumbnail_path) || sr.thumbnail_path || null,
                  status: currentStatus,
                  lifeCycleStatus: currentStatus === 'live' ? 'live' : 'scheduled',
                  isScheduledPending: !sr.youtube_broadcast_id || sr.youtube_broadcast_id.startsWith('scheduled_stream_'),
                  isLocalScheduled: true,
                  videoId: sr.video_id,
                  audioId: sr.audio_id,
                  scheduleType: sr.schedule_type || 'once',
                  recurringTime: sr.recurring_time,
                  scheduleDays: sr.schedule_days,
                  streamDurationHours: sr.stream_duration_hours,
                  streamDurationMinutes: sr.stream_duration_minutes,
                  duration: sr.duration || sr.stream_duration_minutes,
                  loopVideo: sr.loop_video === 1
                });
              });
              
              resolve(resultList);
            }
          );
        }
      );
    });

    const localStreams = await getLocalStreams();
    console.log(`[Broadcasts API] Found ${localStreams.length} locally recorded broadcast(s) for user ${userId}`);

    if (accountId) {
      // Get broadcasts for specific account
      const credentials = await YouTubeCredentials.findById(accountId);
      if (!credentials || String(credentials.userId) !== String(req.session.userId)) {
        return res.status(404).json({ success: false, error: 'Account not found' });
      }

      let accessToken;
      try {
        accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id);
      } catch (tokenErr) {
        console.error(`[Broadcasts API] Token error for account ${accountId}:`, tokenErr.message);
        return res.status(401).json({
          success: false,
          error: 'TOKEN_EXPIRED',
          message: 'Token YouTube Anda kedaluwarsa. Silakan hubungkan ulang akun (Reconnect).',
          accountId: credentials.id,
          channelName: credentials.channelName
        });
      }

      let broadcasts = [];
      try {
        broadcasts = await youtubeService.listBroadcasts(accessToken, { broadcastStatus: 'all' });
      } catch (listErr) {
        console.warn(`[Broadcasts API] listBroadcasts error for account ${accountId}:`, listErr.message);
      }

      let result = broadcasts.map(b => ({
        ...b,
        accountId: credentials.id,
        channelName: credentials.channelName
      }));

      // Sync with local streams for this account if missing from YouTube API response
      const fetchedIds = new Set(result.map(b => b.id));
      const missingLocal = localStreams.filter(s => 
        (!s.youtube_account_id || String(s.youtube_account_id) === String(credentials.id)) &&
        s.youtube_broadcast_id &&
        !fetchedIds.has(s.youtube_broadcast_id)
      );

      if (missingLocal.length > 0) {
        const missingIds = missingLocal.map(s => s.youtube_broadcast_id);
        console.log(`[Broadcasts API] Account ${credentials.channelName}: querying ${missingIds.length} local broadcast(s) directly...`);
        try {
          const directBroadcasts = await youtubeService.getBroadcastsByIds(accessToken, missingIds);
          directBroadcasts.forEach(db_item => {
            const loc = missingLocal.find(s => s.youtube_broadcast_id === db_item.id);
            if (!result.some(b => (b.id || b.broadcastId) === db_item.id)) {
              result.push({
                ...db_item,
                streamId: db_item.streamId || (loc ? loc.stream_key : null),
                streamKey: db_item.streamKey || (loc ? loc.stream_key : ''),
                rtmpUrl: db_item.rtmpUrl || (loc ? loc.rtmp_url : 'rtmp://a.rtmp.youtube.com/live2'),
                accountId: credentials.id,
                channelName: credentials.channelName
              });
            }
          });
        } catch (directErr) {
          console.warn(`[Broadcasts API] Account ${credentials.channelName} direct ID query warning:`, directErr.message);
        }
      }

      // Include any local scheduled broadcasts belonging to this account (e.g. pending YouTube broadcast creation)
      localStreams.forEach(ls => {
        if (!ls.youtube_account_id || String(ls.youtube_account_id) === String(credentials.id)) {
          const lsId = ls.id || ls.broadcastId || ls.youtube_broadcast_id;
          if (lsId && !result.some(b => (b.id || b.broadcastId || b.youtube_broadcast_id) === lsId)) {
            result.push({
              ...ls,
              accountId: credentials.id,
              channelName: credentials.channelName
            });
          }
        }
      });
      
      // Deduplicate result by broadcast ID & strictly filter out complete/revoked/ended broadcasts
      const seenResultIds = new Set();
      const dedupedResult = [];
      result.forEach(b => {
        const bId = b && (b.id || b.broadcastId || b.youtube_broadcast_id);
        const status = String((b && (b.lifeCycleStatus || b.status?.lifeCycleStatus || b.status)) || '').toLowerCase();
        if (status === 'complete' || status === 'completed' || status === 'revoked' || status === 'ended') {
          return; // Skip ended broadcasts completely so list is cleared! Broadcast remains as VOD on YouTube!
        }
        if (bId && !seenResultIds.has(bId)) {
          seenResultIds.add(bId);
          dedupedResult.push(b);
        }
      });
      result = dedupedResult;

      // Attach local settings (dualStream, alteredContent, unlistReplayOnEnd)
      await attachLocalSettingsToBroadcasts(result, userId);
      await syncYouTubeBroadcastsToLocalStreams(result, userId);
      
      console.log(`[DEBUG] Final broadcasts for account ${accountId}: ${result.length}`);
      
      // Cache the result WITH accounts
      const accountsInfo = [{ id: credentials.id, channelName: credentials.channelName }];
      broadcastsApiCache.set(cacheKey, { 
        data: result, 
        accounts: accountsInfo,
        errors: [],
        timestamp: Date.now() 
      });
      
      return res.json({ 
        success: true, 
        broadcasts: result,
        accounts: accountsInfo,
        errors: []
      });
    } else {
      // Fetch broadcasts from all accounts
      const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);

      console.log(`[DEBUG] Found ${accounts.length} accounts for user ${userId}`);

      if (accounts.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'YouTube account not connected'
        });
      }

      const accountErrors = [];

      // Fetch all broadcasts in parallel with timeout (12 seconds per account for high reliability)
      const broadcastPromises = accounts.map(async (account) => {
        try {
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Timeout')), 12000)
          );
          
          const fetchPromise = (async () => {
            let accessToken;
            try {
              accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id);
            } catch (tokenErr) {
              console.error(`[Broadcasts API] Token error for account ${account.channelName}:`, tokenErr.message);
              accountErrors.push({
                accountId: account.id,
                channelName: account.channelName,
                error: 'TOKEN_EXPIRED',
                message: 'Token expired or revoked'
              });
              throw tokenErr;
            }

            let broadcasts = [];
            try {
              broadcasts = await youtubeService.listBroadcasts(accessToken, { broadcastStatus: 'all' });
            } catch (listErr) {
              console.warn(`[Broadcasts API] listBroadcasts error for ${account.channelName}:`, listErr.message);
            }
            
            let accountBroadcasts = broadcasts.map(b => ({
              ...b,
              accountId: account.id,
              channelName: account.channelName
            }));

            // Sync with local streams for this account if missing from YouTube API response
            const fetchedIds = new Set(accountBroadcasts.map(b => b.id));
            const missingLocal = localStreams.filter(s => 
              (!s.youtube_account_id || String(s.youtube_account_id) === String(account.id)) &&
              !fetchedIds.has(s.youtube_broadcast_id)
            );

            if (missingLocal.length > 0) {
              const missingIds = missingLocal.map(s => s.youtube_broadcast_id);
              console.log(`[Broadcasts API] Account ${account.channelName}: querying ${missingIds.length} local broadcast(s) directly...`);
              try {
                const directBroadcasts = await youtubeService.getBroadcastsByIds(accessToken, missingIds);
                const directIds = new Set(directBroadcasts.map(b => b.id));
                directBroadcasts.forEach(db_item => {
                  const loc = missingLocal.find(s => s.youtube_broadcast_id === db_item.id);
                  if (!accountBroadcasts.some(b => (b.id || b.broadcastId) === db_item.id)) {
                    accountBroadcasts.push({
                      ...db_item,
                      streamId: db_item.streamId || (loc ? loc.stream_key : null),
                      streamKey: db_item.streamKey || (loc ? loc.stream_key : ''),
                      rtmpUrl: db_item.rtmpUrl || (loc ? loc.rtmp_url : 'rtmp://a.rtmp.youtube.com/live2'),
                      accountId: account.id,
                      channelName: account.channelName
                    });
                  }
                });
              } catch (directErr) {
                console.warn(`[Broadcasts API] Account ${account.channelName} direct ID query warning:`, directErr.message);
              }
            }

            return accountBroadcasts;
          })();
          
          return await Promise.race([fetchPromise, timeoutPromise]);
        } catch (err) {
          console.error(`Error fetching broadcasts for ${account.channelName}:`, err.message);
          return [];
        }
      });

      // Wait for all promises to resolve
      const broadcastArrays = await Promise.all(broadcastPromises);
      
      // Flatten array of arrays and deduplicate by broadcast ID & filter completed/revoked
      const seenIds = new Set();
      const allBroadcasts = [];
      broadcastArrays.flat().forEach(b => {
        if (!b) return;
        const bId = b.id || b.broadcastId || b.youtube_broadcast_id;
        const status = String((b && (b.lifeCycleStatus || b.status?.lifeCycleStatus || b.status)) || '').toLowerCase();
        if (status === 'complete' || status === 'completed' || status === 'revoked' || status === 'ended') {
          return; // Skip ended broadcasts completely so list is cleared! Broadcast remains as VOD on YouTube!
        }
        if (bId && !seenIds.has(bId)) {
          seenIds.add(bId);
          allBroadcasts.push({ ...b, id: bId });
        }
      });

      // Also include any local scheduled broadcasts (e.g. pending YouTube broadcast creation)
      localStreams.forEach(ls => {
        if (!ls) return;
        const lsStatus = String(ls.status || ls.youtube_lifecycle_status || '').toLowerCase();
        if (lsStatus === 'complete' || lsStatus === 'completed' || lsStatus === 'revoked' || lsStatus === 'ended' || lsStatus === 'offline') {
          return;
        }
        const lsId = ls.id || ls.broadcastId || ls.youtube_broadcast_id;
        if (lsId && !seenIds.has(lsId)) {
          seenIds.add(lsId);
          allBroadcasts.push(ls);
        }
      });
      
      // Attach local settings (dualStream, alteredContent, unlistReplayOnEnd) to all broadcasts
      await attachLocalSettingsToBroadcasts(allBroadcasts, userId);
      await syncYouTubeBroadcastsToLocalStreams(allBroadcasts, userId);
      
      console.log(`[DEBUG] Total unique broadcasts fetched: ${allBroadcasts.length}`);
      
      // Prepare accounts info
      const accountsInfo = accounts.map(a => ({ id: a.id, channelName: a.channelName }));
      
      // Cache the result WITH accounts (short cache if empty, normal TTL if populated)
      broadcastsApiCache.set(cacheKey, { 
        data: allBroadcasts, 
        accounts: accountsInfo,
        errors: accountErrors,
        timestamp: Date.now() 
      });

      // Return with accounts info and errors for rendering
      res.json({ 
        success: true, 
        broadcasts: allBroadcasts,
        accounts: accountsInfo,
        errors: accountErrors
      });
    }
  } catch (error) {
    console.error('Error listing broadcasts:', error);
    res.status(500).json({ success: false, error: 'Failed to list broadcasts' });
  }
});

// DEBUG ENDPOINT: Test YouTube API directly (remove in production)
app.get('/api/youtube/broadcasts/debug', isAuthenticated, async (req, res) => {
  try {
    const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    
    if (accounts.length === 0) {
      return res.json({ 
        success: false, 
        error: 'No YouTube accounts connected',
        accounts: []
      });
    }
    
    const debugResults = [];
    
    for (const account of accounts) {
      try {
        console.log(`\n[DEBUG] Testing account: ${account.channelName} (ID: ${account.id})`);
        
        const accessToken = await youtubeService.getAccessToken(
          account.clientId, 
          account.clientSecret, 
          account.refreshToken, 
          0, 
          account.id
        );
        
        console.log('[DEBUG] Got access token, fetching broadcasts...');
        
        // Direct YouTube API call
        const { google } = require('googleapis');
        const oauth2Client = new google.auth.OAuth2();
        oauth2Client.setCredentials({ access_token: accessToken });
        const youtube = google.youtube({ version: 'v3', auth: oauth2Client });
        
        // Fetch all three types
        const [upcomingRes, activeRes, completedRes] = await Promise.allSettled([
          youtube.liveBroadcasts.list({ 
            part: 'snippet,status,contentDetails', 
            mine: true, 
            broadcastStatus: 'upcoming', 
            maxResults: 50 
          }),
          youtube.liveBroadcasts.list({ 
            part: 'snippet,status,contentDetails', 
            mine: true, 
            broadcastStatus: 'active', 
            maxResults: 50 
          }),
          youtube.liveBroadcasts.list({ 
            part: 'snippet,status,contentDetails', 
            mine: true, 
            broadcastStatus: 'completed', 
            maxResults: 20 
          })
        ]);
        
        const upcoming = upcomingRes.status === 'fulfilled' ? upcomingRes.value.data.items : [];
        const active = activeRes.status === 'fulfilled' ? activeRes.value.data.items : [];
        const completed = completedRes.status === 'fulfilled' ? completedRes.value.data.items : [];
        
        console.log(`[DEBUG] Raw API results - Upcoming: ${upcoming?.length || 0}, Active: ${active?.length || 0}, Completed: ${completed?.length || 0}`);
        
        debugResults.push({
          accountId: account.id,
          channelName: account.channelName,
          channelId: account.channelId,
          upcomingCount: upcoming?.length || 0,
          activeCount: active?.length || 0,
          completedCount: completed?.length || 0,
          totalCount: (upcoming?.length || 0) + (active?.length || 0) + (completed?.length || 0),
          upcomingBroadcasts: upcoming?.map(b => ({
            id: b.id,
            title: b.snippet?.title,
            scheduledStartTime: b.snippet?.scheduledStartTime,
            lifeCycleStatus: b.status?.lifeCycleStatus,
            privacyStatus: b.status?.privacyStatus
          })) || [],
          activeBroadcasts: active?.map(b => ({
            id: b.id,
            title: b.snippet?.title,
            actualStartTime: b.snippet?.actualStartTime,
            lifeCycleStatus: b.status?.lifeCycleStatus
          })) || [],
          completedBroadcasts: completed?.map(b => ({
            id: b.id,
            title: b.snippet?.title,
            actualEndTime: b.snippet?.actualEndTime,
            lifeCycleStatus: b.status?.lifeCycleStatus
          })) || []
        });
        
      } catch (accErr) {
        console.error(`[DEBUG] Error for account ${account.channelName}:`, accErr.message);
        debugResults.push({
          accountId: account.id,
          channelName: account.channelName,
          error: accErr.message
        });
      }
    }
    
    console.log('[DEBUG] Final results:', JSON.stringify(debugResults, null, 2));
    
    res.json({
      success: true,
      message: 'Direct YouTube API test - see server console for details',
      accounts: debugResults,
      totalBroadcasts: debugResults.reduce((sum, acc) => sum + (acc.totalCount || 0), 0)
    });
    
  } catch (error) {
    console.error('[DEBUG] Error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

// Sync broadcasts from YouTube.com to local application database
app.post('/api/youtube/sync', isAuthenticated, async (req, res) => {
  try {
    const userId = req.session.userId;
    const result = typeof global.performBackgroundYouTubeSync === 'function'
      ? await global.performBackgroundYouTubeSync(userId)
      : { success: false, error: 'Layanan sinkronisasi tidak tersedia' };

    if (result.success) {
      return res.json({
        success: true,
        message: `Sinkronisasi selesai! ${result.count || 0} siaran diproses dari YouTube.`,
        count: result.count || 0
      });
    } else {
      return res.status(400).json({ success: false, error: result.error || 'Gagal sinkronisasi YouTube' });
    }
  } catch (err) {
    console.error('[Sync API] Error:', err);
    return res.status(500).json({ success: false, error: 'Gagal sinkronisasi YouTube: ' + err.message });
  }
});

// Create YouTube broadcast - supports accountId parameter
app.post('/api/youtube/broadcasts', isAuthenticated, upload.single('thumbnail'), async (req, res) => {
  try {
    const accountId = req.body.accountId ? parseInt(req.body.accountId) : null;
    let credentials;

    if (accountId) {
      credentials = await YouTubeCredentials.findById(accountId);
      if (!credentials || credentials.userId !== req.session.userId) {
        return res.status(404).json({ success: false, error: 'Account not found' });
      }
    } else {
      credentials = await YouTubeCredentials.findByUserId(req.session.userId);
    }

    if (!credentials) {
      return res.status(400).json({
        success: false,
        error: 'YouTube account not connected'
      });
    }

    const { title, description, scheduledStartTime, privacyStatus, streamId, tags, categoryId, enableAutoStart, enableAutoStop, unlistReplayOnEnd, monetizationEnabled, adFrequency, alteredContent, enableDvr } = req.body;

    console.log('[API] Create broadcast - categoryId received:', categoryId);

    if (!title || !scheduledStartTime) {
      return res.status(400).json({
        success: false,
        error: 'Title and scheduled start time are required'
      });
    }

    // Preload template & slot settings if created from template
    const templateId = req.body.templateId;
    let templateObj = null;
    let matchedSlot = null;
    if (templateId) {
      try {
        templateObj = await BroadcastTemplate.findById(templateId);
        if (templateObj) {
          if (Array.isArray(templateObj.broadcasts) && templateObj.broadcasts.length > 0) {
            const slotIdx = req.body.slotIndex !== undefined ? parseInt(req.body.slotIndex, 10) : -1;
            if (!isNaN(slotIdx) && slotIdx >= 0 && slotIdx < templateObj.broadcasts.length) {
              matchedSlot = templateObj.broadcasts[slotIdx];
            } else if (req.body.originalTitle) {
              matchedSlot = templateObj.broadcasts.find(b => b.title === req.body.originalTitle);
            }
            if (!matchedSlot) {
              matchedSlot = templateObj.broadcasts.find(b => b.title === title);
            }
            if (!matchedSlot) {
              matchedSlot = templateObj.broadcasts[0];
            }
          }
        }
      } catch (tErr) {
        console.warn('[API] Warning pre-loading template:', tErr.message);
      }
    }

    // Validate scheduled time (at least 10 minutes in future for schedules; 1 minute for immediate live start)
    let finalScheduledStartTime = scheduledStartTime;
    const reqScheduleType = req.body.scheduleType || (matchedSlot ? matchedSlot.scheduleType : null) || (templateObj ? templateObj.schedule_type : null) || 'once';
    const reqRecurringTime = req.body.recurringTime || (templateObj ? templateObj.recurring_time : null);
    const reqScheduleDays = req.body.scheduleDays || (templateObj ? templateObj.recurring_days : null);
    const isRecurringReq = reqScheduleType === 'daily' || reqScheduleType === 'weekly';
    const isFromTemplate = !!templateId;
    const isStartImmediately = (req.body.startImmediately === 'true' || req.body.startImmediately === true || req.body.startImmediately === 1 || req.body.startImmediately === '1');
    const isExplicitUnlimited = (req.body.isUnlimited === 'true' || req.body.isUnlimited === true || req.body.isUnlimited === 1 || req.body.isUnlimited === '1');
    if (isStartImmediately) {
      const checkVideoId = req.body.videoId || (matchedSlot ? (matchedSlot.videoId || matchedSlot.video_id) : null) || (templateObj ? templateObj.video_id : null) || null;
      if (!checkVideoId) {
        return res.status(400).json({
          success: false,
          error: 'Pilih video dari galeri terlebih dahulu untuk mulai live langsung!'
        });
      }
    }
    const minTime = new Date(Date.now() + 10 * 60 * 1000);

    // Parse scheduledStartTime sent from client (either WIB datetime-local or ISO string)
    let parsedWibStart = parseWIBDateTimeLocal(finalScheduledStartTime);
    let scheduledDate = parsedWibStart || (finalScheduledStartTime ? new Date(finalScheduledStartTime) : null);

    // Only fallback to Stream.getNextScheduledTime IF scheduledStartTime was NOT provided or invalid
    if (!isStartImmediately && (!scheduledDate || isNaN(scheduledDate.getTime())) && isRecurringReq && reqRecurringTime) {
      let scheduleDaysParsed = null;
      if (reqScheduleDays) {
        try {
          scheduleDaysParsed = typeof reqScheduleDays === 'string' ? JSON.parse(reqScheduleDays) : reqScheduleDays;
        } catch (e) {}
      }
      const nextDate = Stream.getNextScheduledTime({
        schedule_type: reqScheduleType,
        recurring_time: reqRecurringTime,
        schedule_days: scheduleDaysParsed
      });
      if (nextDate) {
        scheduledDate = nextDate;
        parsedWibStart = nextDate;
        finalScheduledStartTime = nextDate.toISOString();
        console.log(`[API] Auto-computed upcoming scheduledStartTime for ${reqScheduleType} schedule: ${finalScheduledStartTime}`);
      }
    }

    if (isStartImmediately) {
      // Immediate live start requested via "Mulai Live" button:
      // Schedule exactly 60 seconds ahead so YouTube API accepts without past-time error AND goes live immediately without waiting
      finalScheduledStartTime = new Date(Date.now() + 60 * 1000).toISOString();
      console.log('[API] Immediate live start requested - scheduledStartTime set to 1 minute ahead:', finalScheduledStartTime);
    } else if (!scheduledDate || isNaN(scheduledDate.getTime()) || scheduledDate < minTime) {
      if (isRecurringReq) {
        // FIX: For recurring schedules (daily/weekly) where the input slot time has already passed today,
        // ROLL OVER to tomorrow (or the next scheduled weekly day) PRESERVING the exact same WIB hour & minute!
        let targetHours = 13;
        let targetMinutes = 0;

        if (req.body.recurringTime && /^[0-2]?[0-9]:[0-5][0-9]$/.test(String(req.body.recurringTime).trim())) {
          const [h, m] = String(req.body.recurringTime).trim().split(':').map(Number);
          targetHours = h;
          targetMinutes = m;
        } else if (scheduledDate && !isNaN(scheduledDate.getTime())) {
          const origWib = getWIBTime(scheduledDate);
          targetHours = origWib.hours;
          targetMinutes = origWib.minutes;
        } else if (finalScheduledStartTime && String(finalScheduledStartTime).includes('T')) {
          const timePart = String(finalScheduledStartTime).split('T')[1].slice(0, 5);
          if (/^[0-2]?[0-9]:[0-5][0-9]$/.test(timePart)) {
            const [h, m] = timePart.split(':').map(Number);
            targetHours = h;
            targetMinutes = m;
          }
        }

        const wibNow = getWIBTime(new Date());
        let candidateDate = null;

        if (reqScheduleType === 'weekly' && reqScheduleDays) {
          let daysArr = reqScheduleDays;
          if (typeof daysArr === 'string') {
            try { daysArr = JSON.parse(daysArr); } catch (_) { daysArr = [daysArr]; }
          }
          const dayMap = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
          const targetDayIndices = Array.isArray(daysArr) ? daysArr.map(d => dayMap[String(d).toLowerCase()]).filter(x => x !== undefined) : [];

          for (let offset = 0; offset <= 14; offset++) {
            const testDate = createWIBDate(wibNow.year, wibNow.month, wibNow.dayOfMonth + offset, targetHours, targetMinutes, 0);
            const testWib = getWIBTime(testDate);
            if (targetDayIndices.length === 0 || targetDayIndices.includes(testWib.day)) {
              if (testDate >= minTime) {
                candidateDate = testDate;
                break;
              }
            }
          }
        }

        if (!candidateDate) {
          const testToday = createWIBDate(wibNow.year, wibNow.month, wibNow.dayOfMonth, targetHours, targetMinutes, 0);
          if (testToday >= minTime) {
            candidateDate = testToday;
          } else {
            // Already passed today, roll over to tomorrow at the exact same hour/minute
            candidateDate = createWIBDate(wibNow.year, wibNow.month, wibNow.dayOfMonth + 1, targetHours, targetMinutes, 0);
          }
        }

        finalScheduledStartTime = candidateDate.toISOString();
        console.log(`[API] Rolled over past time slot preserving WIB time (${targetHours.toString().padStart(2, '0')}:${targetMinutes.toString().padStart(2, '0')}): ${finalScheduledStartTime}`);
      } else if (isFromTemplate || reqScheduleType === 'once' || reqScheduleType === 'none') {
        // FIX: For once / template rebroadcasts where the slot time has passed today,
        // schedule 12 minutes ahead TODAY so YouTube Studio accepts it and goes live today
        const autoDate = new Date(Date.now() + 12 * 60 * 1000);
        finalScheduledStartTime = autoDate.toISOString();
        console.log(`[API] Rebroadcast template / once schedule auto-adjusted to 12 minutes ahead today: ${finalScheduledStartTime}`);
      } else {
        return res.status(400).json({
          success: false,
          error: 'Scheduled start time must be at least 10 minutes in the future'
        });
      }
    } else {
      finalScheduledStartTime = scheduledDate.toISOString();
    }

    // Parse tags safely from array, JSON string, comma-separated or newline-separated string
    let parsedTags = [];
    if (tags) {
      if (Array.isArray(tags)) {
        parsedTags = tags;
      } else if (typeof tags === 'string') {
        const trimmed = tags.trim();
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
          try {
            const parsed = JSON.parse(trimmed);
            parsedTags = Array.isArray(parsed) ? parsed : [parsed];
          } catch (e) {
            parsedTags = trimmed.replace(/^\[|\]$/g, '').split(',').map(t => t.trim().replace(/^['"]|['"]$/g, ''));
          }
        } else if (trimmed.includes(',')) {
          parsedTags = trimmed.split(',').map(t => t.trim());
        } else if (trimmed.includes('\n')) {
          parsedTags = trimmed.split('\n').map(t => t.trim());
        } else if (trimmed.length > 0) {
          parsedTags = [trimmed];
        }
      }
      parsedTags = parsedTags.map(t => String(t || '').trim()).filter(Boolean);
    }
    if (parsedTags.length === 0 && templateObj && templateObj.tags) {
      parsedTags = Array.isArray(templateObj.tags) ? templateObj.tags : [templateObj.tags];
      parsedTags = parsedTags.map(t => String(t || '').trim()).filter(Boolean);
    }

    const isAlteredContent = alteredContent === 'true' || alteredContent === true || alteredContent === 'on' || alteredContent === 1 || alteredContent === '1';
    const isDualStream = req.body.dualStream === 'true' || req.body.dualStream === true || req.body.dualStream === 'on' || req.body.dualStream === 1 || req.body.dualStream === '1';
    const isEnableDvr = enableDvr === 'true' || enableDvr === true || enableDvr === 'on' || enableDvr === 1 || enableDvr === '1' || req.body.enableDvr === 'true' || req.body.enableDvr === true;
    const verticalStreamKey = (req.body.verticalStreamKey || req.body.backupRtmpUrl || req.body.secondaryRtmpUrl || '').trim();

    const rawStartTime = req.body.scheduleStartTime || req.body.scheduledStartTime;
    let sDate = null;
    if (isStartImmediately) {
      sDate = new Date(finalScheduledStartTime);
    } else if (finalScheduledStartTime) {
      sDate = parseWIBDateTimeLocal(finalScheduledStartTime) || new Date(finalScheduledStartTime);
      if (sDate && isNaN(sDate.getTime())) sDate = null;
    } else if (rawStartTime) {
      sDate = parseWIBDateTimeLocal(rawStartTime) || new Date(rawStartTime);
      if (sDate && isNaN(sDate.getTime())) sDate = null;
    }

    const scheduleTypeReq = req.body.scheduleType || (matchedSlot ? matchedSlot.scheduleType : null) || (templateObj ? templateObj.schedule_type : 'once');
    const isRecurringSchedule = (scheduleTypeReq === 'daily' || scheduleTypeReq === 'weekly');
    // Siaran berjadwal TIDAK BOLEH dibuat langsung di YouTube API sebelum jam yang ditentukan.
    // Hanya jika pengguna memilih "Mulai Live" langsung (isStartImmediately === true), broadcast dibuat sekarang di YouTube.
    const isFutureSchedule = !isStartImmediately;

    // Get thumbnail folder from request or inherit from template/slot
    let thumbnailFolder = req.body.thumbnailFolder;
    if ((thumbnailFolder === undefined || thumbnailFolder === null) && (matchedSlot || templateObj)) {
      if (matchedSlot && matchedSlot.thumbnailFolder !== undefined && matchedSlot.thumbnailFolder !== null) {
        thumbnailFolder = matchedSlot.thumbnailFolder === '__ROOT__' ? '' : matchedSlot.thumbnailFolder;
      } else if (templateObj && templateObj.thumbnail_folder !== undefined && templateObj.thumbnail_folder !== null) {
        thumbnailFolder = templateObj.thumbnail_folder;
      }
    }
    const thumbnailIndex = parseInt(req.body.thumbnailIndex) || 0;
    let thumbnailPathFromRequest = req.body.thumbnailPath;
    let pinnedThumbnailFromRequest = req.body.pinnedThumbnail || (req.body.thumbnailMode === 'pinned' ? req.body.thumbnailPath : null) || null;
    if (req.body.thumbnailMode === 'rotation') {
      pinnedThumbnailFromRequest = null;
    } else if (!pinnedThumbnailFromRequest && (matchedSlot || templateObj)) {
      if (matchedSlot && matchedSlot.pinnedThumbnail) {
        pinnedThumbnailFromRequest = matchedSlot.pinnedThumbnail;
      } else if (templateObj && templateObj.pinned_thumbnail) {
        pinnedThumbnailFromRequest = templateObj.pinned_thumbnail;
      }
    }
    if (pinnedThumbnailFromRequest) {
      thumbnailPathFromRequest = pinnedThumbnailFromRequest;
    }
    if (!thumbnailPathFromRequest && (matchedSlot || templateObj) && req.body.thumbnailMode !== 'rotation') {
      if (matchedSlot && (matchedSlot.pinnedThumbnail || matchedSlot.thumbnailPath)) {
        thumbnailPathFromRequest = matchedSlot.pinnedThumbnail || matchedSlot.thumbnailPath;
      } else if (templateObj && (templateObj.pinned_thumbnail || templateObj.thumbnail_path)) {
        thumbnailPathFromRequest = templateObj.pinned_thumbnail || templateObj.thumbnail_path;
      }
    }

    // Save uploaded file locally if provided
    if (req.file) {
      try {
        const uploadDir = path.join(__dirname, 'public', 'uploads', 'thumbnails');
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        const ext = path.extname(req.file.originalname || '.jpg') || '.jpg';
        const fileName = `thumb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}${ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, req.file.buffer);
        thumbnailPathFromRequest = `/uploads/thumbnails/${fileName}`;
      } catch (fErr) {
        console.warn('[API] Warning saving uploaded thumbnail file:', fErr.message);
      }
    }

    const finalCategoryId = categoryId || (templateObj ? templateObj.category_id : null) || '22';
    let resolvedStreamId = streamId || (matchedSlot ? (matchedSlot.streamId || matchedSlot.stream_id) : null) || (templateObj ? (templateObj.stream_id || templateObj.streamId) : null) || null;
    let currentStreamKey = req.body.streamKey || (matchedSlot ? (matchedSlot.streamKey || matchedSlot.stream_key) : null) || (templateObj ? (templateObj.stream_key || templateObj.streamKey) : null);

    // If only one of streamId or streamKey was provided, resolve against account streams to obtain both valid id & key
    if ((!resolvedStreamId || !currentStreamKey) && (resolvedStreamId || currentStreamKey)) {
      try {
        const accessTokenForLookup = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
        const existingStreams = await youtubeService.listStreams(accessTokenForLookup);
        if (existingStreams && existingStreams.length > 0) {
          const matched = existingStreams.find(s =>
            (resolvedStreamId && (s.id === resolvedStreamId || s.streamKey === resolvedStreamId)) ||
            (currentStreamKey && (s.streamKey === currentStreamKey || s.id === currentStreamKey))
          );
          if (matched) {
            resolvedStreamId = matched.id;
            if (matched.streamKey) currentStreamKey = matched.streamKey;
          }
        }
      } catch (lookupErr) {
        console.warn('[API] Warning looking up streams for broadcast:', lookupErr.message);
      }
    }
    console.log('[API] Create broadcast - using categoryId:', finalCategoryId, 'dualStream:', isDualStream, 'verticalKey:', !!verticalStreamKey, 'alteredContent:', isAlteredContent, 'streamId:', resolvedStreamId, 'streamKey:', currentStreamKey ? '***' : 'none', 'isFutureSchedule:', isFutureSchedule);

    // ==========================================
    // CASE 1: JADWAL LIVE DI MASA DEPAN (> 2 menit)
    // Jangan buat broadcast di YouTube sekarang (agar tidak "upcoming" berjam-jam/hari sebelumnya).
    // Simpan ke DB lokal, broadcast YouTube resmi dibuat otomatis beberapa menit sebelum live.
    // ==========================================
    if (isFutureSchedule) {
      const finalTitleFolderId = req.body.titleFolderId || (matchedSlot ? (matchedSlot.titleFolderId || matchedSlot.title_folder_id) : null) || (templateObj ? templateObj.title_folder_id : null) || null;
      const finalAudioId = req.body.audioId || (matchedSlot ? (matchedSlot.audioId || matchedSlot.audio_id) : null) || (templateObj ? templateObj.audio_id : null) || null;
      const finalVideoId = req.body.videoId || (matchedSlot ? (matchedSlot.videoId || matchedSlot.video_id) : null) || (templateObj ? templateObj.video_id : null) || null;

      // isExplicitUnlimited resolved at route level
      let hours = parseInt(req.body.streamDurationHours) || 0;
      let minutes = parseInt(req.body.streamDurationMinutes) || 0;
      let totalMinutes = parseInt(req.body.streamTotalMinutes) || ((hours * 60) + minutes);
      let loopVideo = req.body.loopVideo !== undefined ? (req.body.loopVideo === 'true' || req.body.loopVideo === true || req.body.loopVideo === 1 || req.body.loopVideo === '1') : true;
      let videoId = finalVideoId;
      let audioId = finalAudioId;
      let scheduleType = scheduleTypeReq;

      if (isExplicitUnlimited) {
        hours = 0;
        minutes = 0;
        totalMinutes = 0;
        loopVideo = true;
      }

      if (templateObj) {
        if (!matchedSlot && Array.isArray(templateObj.broadcasts) && templateObj.broadcasts.length > 0) {
          matchedSlot = templateObj.broadcasts.find(b => b.title === title) || templateObj.broadcasts[0];
        }
        if (!isExplicitUnlimited && totalMinutes === 0) {
          if (matchedSlot) {
            totalMinutes = parseInt(matchedSlot.streamDurationMinutes) || (((parseInt(matchedSlot.durationHours) || 0) * 60) + (parseInt(matchedSlot.durationMinutes) || 0));
            if (totalMinutes > 0) {
              hours = parseInt(matchedSlot.durationHours) || Math.floor(totalMinutes / 60);
              minutes = totalMinutes % 60;
            }
          }
          if (totalMinutes === 0 && templateObj.stream_duration_minutes > 0) {
            totalMinutes = templateObj.stream_duration_minutes;
            hours = templateObj.duration_hours || Math.floor(totalMinutes / 60);
            minutes = totalMinutes % 60;
          }
        }
      }

      let finalStreamKey = currentStreamKey || req.body.streamKey || (matchedSlot ? (matchedSlot.streamKey || matchedSlot.stream_key) : null) || (templateObj ? (templateObj.stream_key || templateObj.streamKey) : '') || '';
      if (!finalStreamKey && resolvedStreamId) {
        try {
          const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
          const streamsList = await youtubeService.listStreams(accessToken);
          const matchingStream = streamsList.find(s => s.id === resolvedStreamId || s.streamKey === resolvedStreamId);
          if (matchingStream && matchingStream.streamKey) {
            finalStreamKey = matchingStream.streamKey;
          }
        } catch (keyErr) {
          console.warn('[API] Could not resolve stream key for future schedule:', keyErr.message);
        }
      }

      const rawEndTime = isExplicitUnlimited ? null : req.body.scheduleEndTime;
      let scheduleIso = sDate ? sDate.toISOString() : (finalScheduledStartTime || new Date().toISOString());
      let endIso = null;
      let eDate = null;
      if (rawEndTime && !isExplicitUnlimited) {
        eDate = parseWIBDateTimeLocal(rawEndTime);
        if (eDate) endIso = eDate.toISOString();
      }

      if (!isExplicitUnlimited && scheduleType === 'once' && totalMinutes === 0 && sDate && eDate && eDate > sDate) {
        totalMinutes = Math.round((eDate.getTime() - sDate.getTime()) / (1000 * 60));
        hours = Math.floor(totalMinutes / 60);
        minutes = totalMinutes % 60;
      }

      const isRecurring = (scheduleType === 'daily' || scheduleType === 'weekly');
      const recurringEnabledVal = isRecurring
        ? ((req.body.recurringEnabled === 'false' || req.body.recurringEnabled === false || req.body.recurringEnabled === 0 || req.body.recurringEnabled === '0') ? 0 : 1)
        : 0;

      let finalRecurringTime = req.body.recurringTime || null;
      if (!finalRecurringTime && isRecurring && sDate) {
        try {
          finalRecurringTime = formatWIBTimeOnly(sDate);
        } catch (e) {}
      }
      if (!finalRecurringTime && templateObj && templateObj.recurring_time) {
        finalRecurringTime = templateObj.recurring_time;
      }
      if (finalRecurringTime && typeof finalRecurringTime === 'string' && finalRecurringTime.includes(',')) {
        const parts = finalRecurringTime.split(/[\s,]+/).filter(t => /^[0-2]?[0-9]:[0-5][0-9]$/.test(t));
        const slotIdx = req.body.slotIndex !== undefined ? parseInt(req.body.slotIndex, 10) : 0;
        finalRecurringTime = parts[slotIdx] || parts[0] || finalRecurringTime;
      }

      let scheduleDays = req.body.scheduleDays || (templateObj ? templateObj.recurring_days : null) || null;
      if (typeof scheduleDays === 'string') {
        try { scheduleDays = JSON.parse(scheduleDays); } catch (e) {}
      }

      if (isRecurring) {
        if (!scheduleIso && finalRecurringTime) {
          const tempStream = {
            schedule_type: scheduleType,
            recurring_time: finalRecurringTime,
            schedule_days: scheduleDays
          };
          const nextDate = Stream.getNextScheduledTime(tempStream);
          if (nextDate) {
            scheduleIso = nextDate.toISOString();
          }
        }
      }

      let scheduleDaysFormatted = null;
      if (scheduleDays) {
        scheduleDaysFormatted = typeof scheduleDays === 'string' ? scheduleDays : JSON.stringify(scheduleDays);
      }

      const finalEndTime = (scheduleType === 'once' && !isExplicitUnlimited && totalMinutes > 0) ? endIso : null;

      const streamData = {
        title: title || 'Scheduled Live',
        video_id: videoId,
        audio_id: audioId,
        title_folder_id: finalTitleFolderId,
        rtmp_url: 'rtmp://a.rtmp.youtube.com/live2',
        stream_key: finalStreamKey || (resolvedStreamId ? String(resolvedStreamId) : ''),
        platform: 'YouTube',
        platform_icon: 'ti-brand-youtube',
        bitrate: 2500,
        resolution: '1280x720',
        fps: 30,
        orientation: 'horizontal',
        loop_video: isExplicitUnlimited ? 1 : (loopVideo ? 1 : 0),
        stream_duration_hours: (isExplicitUnlimited || totalMinutes <= 0) ? null : hours,
        stream_duration_minutes: (isExplicitUnlimited || totalMinutes <= 0) ? null : totalMinutes,
        duration: (isExplicitUnlimited || totalMinutes <= 0) ? null : totalMinutes,
        schedule_type: scheduleType,
        schedule_time: scheduleIso,
        end_time: finalEndTime,
        schedule_days: scheduleDaysFormatted,
        recurring_time: finalRecurringTime,
        recurring_enabled: recurringEnabledVal,
        user_id: req.session.userId,
        template_id: templateId ? String(templateId) : (templateObj ? String(templateObj.id) : null),
        youtube_broadcast_id: null, // Broadcast YouTube akan dibuat otomatis sesaat sebelum live
        youtube_account_id: accountId || (credentials ? credentials.id : null),
        dual_stream: isDualStream ? 1 : 0,
        enable_dvr: isEnableDvr ? 1 : 0,
        vertical_stream_key: isDualStream ? (verticalStreamKey || null) : null,
        backup_rtmp_url: isDualStream ? (verticalStreamKey || null) : null,
        tags: parsedTags && parsedTags.length > 0 ? JSON.stringify(parsedTags) : null,
        status: 'scheduled'
      };

      const createdStream = await Stream.create(streamData);
      console.log('[API] ✅ Created scheduled Stream record (pending YouTube broadcast):', createdStream.id, 'schedule_time:', scheduleIso);

      const placeholderBroadcastId = `scheduled_stream_${createdStream.id}`;

      try {
        await YouTubeBroadcastSettings.upsert({
          broadcastId: placeholderBroadcastId,
          userId: req.session.userId,
          accountId: accountId || credentials?.id || null,
          title: title || '',
          description: description || '',
          categoryId: finalCategoryId,
          privacyStatus: privacyStatus || 'unlisted',
          enableAutoStart: enableAutoStart === 'true' || enableAutoStart === true,
          enableAutoStop: !isExplicitUnlimited && (enableAutoStop === 'true' || enableAutoStop === true || enableAutoStop === '1' || enableAutoStop === 1),
          enableDvr: isEnableDvr,
          unlistReplayOnEnd: unlistReplayOnEnd === 'true' || unlistReplayOnEnd === true,
          originalPrivacyStatus: privacyStatus || 'unlisted',
          thumbnailFolder: thumbnailFolder !== undefined ? thumbnailFolder : null,
          thumbnailIndex: thumbnailIndex,
          thumbnailPath: thumbnailPathFromRequest || null,
          pinnedThumbnail: pinnedThumbnailFromRequest || null,
          alteredContent: isAlteredContent ? 1 : 0,
          dualStream: isDualStream ? 1 : 0,
          verticalStreamKey: isDualStream ? (verticalStreamKey || null) : null,
          tags: parsedTags && parsedTags.length > 0 ? JSON.stringify(parsedTags) : null,
          templateId: templateId ? String(templateId) : null,
          titleFolderId: finalTitleFolderId,
          audioId: finalAudioId,
          videoId: finalVideoId
        });
        console.log('[API] Saved broadcast settings for scheduled placeholder:', placeholderBroadcastId);
      } catch (settingsErr) {
        console.error('[API] Error saving broadcast settings for scheduled stream:', settingsErr.message);
      }

      if (templateId) {
        try {
          const nowDate = new Date();
          let executedTimeStr = null;
          if (finalScheduledStartTime && typeof finalScheduledStartTime === 'string' && finalScheduledStartTime.includes('T')) {
            const parsedTime = parseWIBDateTimeLocal(finalScheduledStartTime);
            if (parsedTime) {
              const wib = getWIBTime(parsedTime);
              executedTimeStr = `${String(wib.hours).padStart(2, '0')}:${String(wib.minutes).padStart(2, '0')}`;
            }
          }
          if (!executedTimeStr && req.body.recurringTime) {
            executedTimeStr = String(req.body.recurringTime).slice(0, 5);
          }
          if (typeof scheduleService !== 'undefined' && executedTimeStr && typeof scheduleService.markSlotExecuted === 'function') {
            scheduleService.markSlotExecuted(templateId, executedTimeStr, nowDate);
          }

          let nextRunIso = null;
          try {
            const { calculateNextRun, formatNextRunAt } = require('./utils/recurringUtils');
            const pattern = templateObj?.recurring_pattern || req.body.recurringPattern || 'daily';
            const rTime = templateObj?.recurring_time || req.body.recurringTime || executedTimeStr;
            let rDays = templateObj?.recurring_days || req.body.scheduleDays;
            if (typeof rDays === 'string') {
              try { rDays = JSON.parse(rDays); } catch (_) {}
            }
            if (rTime) {
              const nRun = calculateNextRun({
                recurring_pattern: pattern,
                recurring_time: rTime,
                recurring_days: rDays
              });
              if (nRun) nextRunIso = formatNextRunAt(nRun);
            }
          } catch (nErr) {}

          const updateFields = { last_run_at: nowDate.toISOString() };
          if (nextRunIso) updateFields.next_run_at = nextRunIso;
          await BroadcastTemplate.update(templateId, updateFields);
          console.log(`[API] Marked template ${templateId} executed at ${executedTimeStr || 'now'}, next_run_at set to: ${nextRunIso || 'none'}`);
        } catch (markErr) {
          console.warn('[API] Warning updating template run info:', markErr.message);
        }
      }

      invalidateBroadcastsCache(req.session.userId);
      return res.json({
        success: true,
        isScheduledPending: true,
        stream: createdStream,
        broadcast: {
          id: placeholderBroadcastId,
          title: createdStream.title,
          description: description || '',
          scheduledStartTime: createdStream.schedule_time,
          privacyStatus: privacyStatus || 'unlisted',
          status: 'scheduled',
          isPendingYouTubeCreation: true
        },
        message: '✓ Jadwal live berhasil disimpan! Siaran YouTube akan dibuat otomatis mendekati jam tayang.'
      });
    }

    // ==========================================
    // CASE 2: LIVE SEGERA ATAU WAKTU JADWAL SUDAH TIBA (<= 2 menit)
    // Buat siaran langsung di YouTube API
    // ==========================================
    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    const broadcast = await youtubeService.createBroadcast(accessToken, {
      title,
      description: description || '',
      scheduledStartTime: finalScheduledStartTime,
      privacyStatus: privacyStatus || 'unlisted',
      streamId: resolvedStreamId,
      streamKey: currentStreamKey,
      tags: parsedTags,
      categoryId: finalCategoryId,
      enableAutoStart: enableAutoStart === 'true' || enableAutoStart === true,
      enableAutoStop: !isExplicitUnlimited && (enableAutoStop === 'true' || enableAutoStop === true || enableAutoStop === '1' || enableAutoStop === 1),
      monetizationEnabled: monetizationEnabled === 'true' || monetizationEnabled === true,
      adFrequency: adFrequency || 'medium',
      alteredContent: isAlteredContent,
      dualStream: isDualStream,
      enableDvr: isEnableDvr
    });

    console.log('[API] Create broadcast - thumbnail settings:', {
      thumbnailFolder: thumbnailFolder,
      thumbnailIndex: thumbnailIndex,
      thumbnailPath: thumbnailPathFromRequest,
      hasFile: !!req.file
    });

    // Get titleFolderId from request or inherit from template/slot
    const finalTitleFolderId = req.body.titleFolderId || (matchedSlot ? (matchedSlot.titleFolderId || matchedSlot.title_folder_id) : null) || (templateObj ? templateObj.title_folder_id : null) || null;
    const finalAudioId = req.body.audioId || (matchedSlot ? (matchedSlot.audioId || matchedSlot.audio_id) : null) || (templateObj ? templateObj.audio_id : null) || null;
    const finalVideoId = req.body.videoId || (matchedSlot ? (matchedSlot.videoId || matchedSlot.video_id) : null) || (templateObj ? templateObj.video_id : null) || null;

    // Save broadcast settings for later use (e.g., unlist replay on end, thumbnail folder, dual stream, altered content, enable DVR)
    try {
      await YouTubeBroadcastSettings.upsert({
        broadcastId: broadcast.broadcastId,
        userId: req.session.userId,
        accountId: accountId || credentials?.id || null,
        title: title || '',
        description: description || '',
        categoryId: finalCategoryId,
        privacyStatus: privacyStatus || 'unlisted',
        enableAutoStart: enableAutoStart === 'true' || enableAutoStart === true,
        enableAutoStop: !isExplicitUnlimited && (enableAutoStop === 'true' || enableAutoStop === true || enableAutoStop === '1' || enableAutoStop === 1),
        enableDvr: isEnableDvr,
        unlistReplayOnEnd: unlistReplayOnEnd === 'true' || unlistReplayOnEnd === true,
        originalPrivacyStatus: privacyStatus || 'unlisted',
        thumbnailFolder: thumbnailFolder !== undefined ? thumbnailFolder : null,
        thumbnailIndex: thumbnailIndex,
        thumbnailPath: thumbnailPathFromRequest || null,
        pinnedThumbnail: pinnedThumbnailFromRequest || null,
        alteredContent: isAlteredContent ? 1 : 0,
        dualStream: isDualStream ? 1 : 0,
        verticalStreamKey: isDualStream ? (verticalStreamKey || null) : null,
        tags: parsedTags && parsedTags.length > 0 ? JSON.stringify(parsedTags) : null,
        templateId: templateId ? String(templateId) : null,
        titleFolderId: finalTitleFolderId,
        audioId: finalAudioId,
        videoId: finalVideoId
      });
      console.log('[API] Saved broadcast settings for:', broadcast.broadcastId, 'dualStream:', isDualStream, 'alteredContent:', isAlteredContent, 'titleFolderId:', finalTitleFolderId);
    } catch (settingsErr) {
      console.error('[API] Error saving broadcast settings:', settingsErr.message);
      // Don't fail the request, just log the error
    }

    // Upload thumbnail if provided (either file upload, gallery selection, or from folder)
    const thumbnailPath = req.body.thumbnailPath;

    console.log('[API] Thumbnail upload decision:', {
      hasFile: !!req.file,
      thumbnailPath: thumbnailPath,
      thumbnailPathTruthy: !!thumbnailPath,
      thumbnailFolder: thumbnailFolder,
      thumbnailFolderDefined: thumbnailFolder !== undefined && thumbnailFolder !== null
    });

    // Safe thumbnail upload helper with 25-second timeout to accommodate retries & network jitter
    const safeUploadThumbnail = (buffer) => Promise.race([
      youtubeService.uploadThumbnail(accessToken, broadcast.broadcastId, buffer),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Thumbnail upload timed out after 25s')), 25000))
    ]);

    if (req.file) {
      // Handle file upload (highest priority)
      try {
        const thumbnailResult = await safeUploadThumbnail(req.file.buffer);
        if (thumbnailResult && thumbnailResult.thumbnailUrl) {
          broadcast.thumbnailUrl = thumbnailResult.thumbnailUrl;
        }
        console.log('[API] ✅ Thumbnail uploaded successfully from file upload');
      } catch (thumbErr) {
        console.error('[API] ⚠️ Error uploading thumbnail from file upload:', thumbErr.message);
      }
    } else if (thumbnailPath && thumbnailPath.trim()) {
      // Handle gallery selection or pinned thumbnail (explicit user selection takes priority over rotation)
      try {
        const isPinnedMode = !!(pinnedThumbnailFromRequest || req.body.thumbnailMode === 'pinned');
        const chosenPath = (isPinnedMode && pinnedThumbnailFromRequest) ? pinnedThumbnailFromRequest : thumbnailPath.trim();
        const normalizedChosen = chosenPath.replace(/^\/+/, '');
        const fullPath = (/^\/?uploads[\/\\]/i.test(chosenPath) || !path.isAbsolute(chosenPath) || !fs.existsSync(chosenPath))
          ? path.join(__dirname, 'public', normalizedChosen)
          : chosenPath;
        console.log(`[API] Using ${isPinnedMode ? 'pinned' : 'user-selected'} thumbnail:`, chosenPath);
        if (fs.existsSync(fullPath)) {
          const imageBuffer = fs.readFileSync(fullPath);
          try {
            const thumbnailResult = await safeUploadThumbnail(imageBuffer);
            if (thumbnailResult && thumbnailResult.thumbnailUrl) {
              broadcast.thumbnailUrl = thumbnailResult.thumbnailUrl;
            }
            console.log(`[API] ✅ Thumbnail uploaded successfully to YouTube from ${isPinnedMode ? 'pinned' : 'user selection'}:`, chosenPath);
          } catch (thumbErr) {
            console.error(`[API] ⚠️ Error uploading thumbnail to YouTube from ${isPinnedMode ? 'pinned' : 'user selection'}:`, thumbErr.message);
          }

          // Update youtube_broadcast_settings with the selected thumbnail path
          // thumbnailIndex from request is the index of the selected thumbnail
          try {
            await YouTubeBroadcastSettings.updateThumbnailSelection(broadcast.broadcastId, thumbnailIndex, chosenPath);
            if (isPinnedMode) {
              await YouTubeBroadcastSettings.updatePinnedThumbnail(broadcast.broadcastId, chosenPath);
            }
            console.log(`[API] Updated broadcast settings with ${isPinnedMode ? 'pinned' : 'user-selected'} thumbnail index:`, thumbnailIndex, 'path:', chosenPath);
          } catch (updateErr) {
            console.error('[API] Error updating broadcast thumbnail settings:', updateErr.message);
          }

          // IMPORTANT: Only update GLOBAL thumbnail index if NOT pinned!
          // Pinned thumbnails must NOT advance rotation order so rotation continues seamlessly
          if (!isPinnedMode) {
            const nextIndex = thumbnailIndex + 1;
            const db = require('./db/database').getDb();
            const globalStreamKeyId = '__GLOBAL__' + (thumbnailFolder || '');
            await new Promise((resolve, reject) => {
              db.run(`
                INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(user_id, stream_key_id) DO UPDATE SET
                  thumbnail_index = excluded.thumbnail_index,
                  folder_name = excluded.folder_name,
                  updated_at = CURRENT_TIMESTAMP
              `, [req.session.userId, globalStreamKeyId, thumbnailFolder || '', nextIndex], function (err) {
                if (err) {
                  console.error('[API] Error updating GLOBAL thumbnail index for user selection:', err.message);
                  reject(err);
                } else {
                  console.log('[API] ✅ Updated GLOBAL thumbnail index for user selection:', globalStreamKeyId, '-> next index:', nextIndex, '(folder:', thumbnailFolder || 'root', ')');
                  if (templateObj && templateObj.id) {
                    BroadcastTemplate.updateThumbnailIndex(templateObj.id, nextIndex).catch(() => {});
                  }
                  resolve();
                }
              });
            });
          } else {
            console.log('[API] Thumbnail is pinned, GLOBAL thumbnail index left unchanged');
          }
        } else {
          console.error('[API] User-selected/pinned thumbnail not found:', fullPath);
        }
      } catch (thumbErr) {
        console.error('Error uploading gallery thumbnail:', thumbErr.message);
      }
    } else if (thumbnailFolder !== undefined && thumbnailFolder !== null) {
      // Handle thumbnail from folder (rotation mode - only if no specific thumbnail selected)
      try {
        let selectedThumbnailPath = null;
        // Use streamId from request body (already extracted above)
        const streamKeyId = streamId;

        console.log('[API] Rotation mode - streamKeyId:', streamKeyId, 'thumbnailFolder:', thumbnailFolder, 'requestThumbnailIndex:', thumbnailIndex);

        // Get GLOBAL thumbnail index for this folder (shared across all stream keys)
        // This ensures sequential rotation: stream key A gets #3, stream key B gets #4, etc.
        let currentIndex = 0;
        const currentFolder = thumbnailFolder || '';
        const globalStreamKeyId = '__GLOBAL__' + currentFolder;

        const db = require('./db/database').getDb();

        const isCustomThumbnail = req.body.isCustomThumbnail === 'true' || req.body.isCustomThumbnail === true;
        if (isCustomThumbnail && req.body.thumbnailIndex !== undefined && req.body.thumbnailIndex !== '' && !isNaN(parseInt(req.body.thumbnailIndex, 10))) {
          currentIndex = parseInt(req.body.thumbnailIndex, 10);
          console.log('[API] Using explicit custom thumbnailIndex from request body:', currentIndex);
        } else {
          // Get global index for this user + folder combination
          const globalMapping = await new Promise((resolve) => {
            db.get(`SELECT thumbnail_index FROM stream_key_folder_mapping 
                    WHERE user_id = ? AND stream_key_id = ?`,
              [req.session.userId, globalStreamKeyId], (err, row) => {
                if (err) {
                  console.error('[API] Error getting global folder mapping:', err.message);
                }
                resolve(row);
              });
          });

          if (globalMapping && globalMapping.thumbnail_index !== undefined && globalMapping.thumbnail_index !== null) {
            currentIndex = parseInt(globalMapping.thumbnail_index, 10) || 0;
            console.log('[API] Got GLOBAL thumbnail index for folder "' + currentFolder + '":', currentIndex);
          } else {
            console.log('[API] No global index for folder "' + currentFolder + '", checking template index or 0');
            currentIndex = (templateObj && templateObj.thumbnail_index !== undefined) ? (parseInt(templateObj.thumbnail_index, 10) || 0) : 0;
          }
        }

        // Rotation mode: select next thumbnail in order
        const result = await scheduleService.getSequentialThumbnailFromFolder(req.session.userId, thumbnailFolder, currentIndex);
        console.log('[API] getSequentialThumbnailFromFolder result:', result);

        if (result && result.path) {
          selectedThumbnailPath = result.path;
          console.log('[API] Rotation mode - selected thumbnail:', selectedThumbnailPath, 'index:', currentIndex, '->', result.newIndex);

          // Update GLOBAL thumbnail index for this folder (shared across all stream keys)
          // Use special stream_key_id '__GLOBAL__{folder}' to store global index per folder
          if (result.newIndex !== undefined) {
            const globalStreamKeyId = '__GLOBAL__' + (thumbnailFolder || '');
            await new Promise((resolve, reject) => {
              db.run(`
                INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(user_id, stream_key_id) DO UPDATE SET
                  thumbnail_index = excluded.thumbnail_index,
                  folder_name = excluded.folder_name,
                  updated_at = CURRENT_TIMESTAMP
              `, [req.session.userId, globalStreamKeyId, thumbnailFolder || '', result.newIndex], function (err) {
                if (err) {
                  console.error('[API] Error updating GLOBAL thumbnail index:', err.message);
                  reject(err);
                } else {
                  console.log('[API] ✅ SAVED GLOBAL thumbnail index for folder "' + (thumbnailFolder || 'root') + '":', result.newIndex);
                  resolve();
                }
              });
            });

            if (templateObj && templateObj.id) {
              try {
                await BroadcastTemplate.updateThumbnailIndex(templateObj.id, result.newIndex);
                console.log(`[API] ✅ Updated template ${templateObj.id} thumbnail_index to:`, result.newIndex);
              } catch (tIndexErr) {
                console.warn('[API] Failed to update template thumbnail_index:', tIndexErr.message);
              }
            }
          } else {
            console.log('[API] ⚠️ NOT saving thumbnail index - newIndex:', result.newIndex);
          }

          // Update youtube_broadcast_settings with the actual thumbnail index and path
          // This is important for Edit Broadcast to show correct SAVED and NEXT indicators
          try {
            await YouTubeBroadcastSettings.updateThumbnailSelection(broadcast.broadcastId, currentIndex, selectedThumbnailPath);
            console.log('[API] Updated broadcast settings with thumbnail index:', currentIndex, 'path:', selectedThumbnailPath);
          } catch (updateErr) {
            console.error('[API] Error updating broadcast thumbnail settings:', updateErr.message);
          }
        }

        if (selectedThumbnailPath) {
          const fullPath = path.join(__dirname, 'public', selectedThumbnailPath);
          console.log('[API] Attempting to upload thumbnail:', selectedThumbnailPath);
          console.log('[API] Full path:', fullPath);
          console.log('[API] File exists:', fs.existsSync(fullPath));

          if (fs.existsSync(fullPath)) {
            const imageBuffer = fs.readFileSync(fullPath);
            console.log('[API] Image buffer size:', imageBuffer.length, 'bytes');

            try {
              const thumbnailResult = await safeUploadThumbnail(imageBuffer);
              if (thumbnailResult && thumbnailResult.thumbnailUrl) {
                broadcast.thumbnailUrl = thumbnailResult.thumbnailUrl;
              }
              console.log('[API] ✅ Thumbnail uploaded successfully to YouTube (rotation mode):', thumbnailResult?.thumbnailUrl);
            } catch (uploadErr) {
              console.error('[API] ❌ Failed to upload thumbnail to YouTube (rotation mode):', uploadErr.message);
              if (uploadErr.response) {
                console.error('[API] YouTube API error:', JSON.stringify(uploadErr.response.data, null, 2));
              }
            }
          } else {
            console.error('[API] ❌ Thumbnail file not found:', fullPath);
          }
        } else {
          console.log('[API] ⚠️ No thumbnail path selected for upload');
        }
      } catch (thumbErr) {
        console.error('Error uploading thumbnail from folder:', thumbErr.message);
      }
    }

    let createdStream = null;
    let streamStartResult = null;
    try {
      let scheduleDays = null;
      if (req.body.scheduleDays) {
        try {
          scheduleDays = typeof req.body.scheduleDays === 'string'
            ? JSON.parse(req.body.scheduleDays)
            : req.body.scheduleDays;
        } catch (e) {
          scheduleDays = null;
        }
      }

      // isExplicitUnlimited resolved at route level
      let hours = parseInt(req.body.streamDurationHours) || 0;
      let minutes = parseInt(req.body.streamDurationMinutes) || 0;
      let totalMinutes = parseInt(req.body.streamTotalMinutes) || ((hours * 60) + minutes);
      let loopVideo = req.body.loopVideo !== undefined ? (req.body.loopVideo === 'true' || req.body.loopVideo === true || req.body.loopVideo === 1 || req.body.loopVideo === '1') : true;
      let videoId = finalVideoId || req.body.videoId || null;
      let audioId = finalAudioId || req.body.audioId || null;
      let scheduleType = req.body.scheduleType || 'once';

      if (isExplicitUnlimited) {
        hours = 0;
        minutes = 0;
        totalMinutes = 0;
        loopVideo = true;
      }

      // If created from a template, inherit duration and stream settings from template
      if (!templateObj && templateId) {
        try {
          templateObj = await BroadcastTemplate.findById(templateId);
        } catch (tErr) {
          console.warn('[API] Warning looking up template for broadcast settings:', tErr.message);
        }
      }

      if (templateObj) {
        if (!matchedSlot && Array.isArray(templateObj.broadcasts) && templateObj.broadcasts.length > 0) {
          matchedSlot = templateObj.broadcasts.find(b => b.title === title || b.title === broadcast.title) || templateObj.broadcasts[0];
        }

        if (!isExplicitUnlimited && totalMinutes === 0) {
          if (matchedSlot) {
            totalMinutes = parseInt(matchedSlot.streamDurationMinutes) || (((parseInt(matchedSlot.durationHours) || 0) * 60) + (parseInt(matchedSlot.durationMinutes) || 0));
            if (totalMinutes > 0) {
              hours = parseInt(matchedSlot.durationHours) || Math.floor(totalMinutes / 60);
              minutes = totalMinutes % 60;
              console.log(`[API] ✅ Inherited duration from multi-broadcast template slot: ${totalMinutes} mins (${hours}h ${minutes}m)`);
            }
          }
          if (totalMinutes === 0 && templateObj.stream_duration_minutes > 0) {
            totalMinutes = templateObj.stream_duration_minutes;
            hours = templateObj.duration_hours || Math.floor(totalMinutes / 60);
            minutes = totalMinutes % 60;
            console.log(`[API] ✅ Inherited duration from template: ${totalMinutes} mins (${hours}h ${minutes}m)`);
          }
        }

        // Inherit loop_video
        if (req.body.loopVideo === undefined && !isExplicitUnlimited) {
          if (matchedSlot && matchedSlot.loopVideo !== undefined) {
            loopVideo = matchedSlot.loopVideo !== false && matchedSlot.loopVideo !== 0 && matchedSlot.loopVideo !== '0';
          } else if (templateObj.loop_video !== undefined) {
            loopVideo = templateObj.loop_video !== 0 && templateObj.loop_video !== '0' && templateObj.loop_video !== false;
          }
        }

        // Inherit videoId
        if (!videoId) {
          if (matchedSlot && matchedSlot.videoId) {
            videoId = matchedSlot.videoId;
          } else if (templateObj.video_id) {
            videoId = templateObj.video_id;
          }
        }

        // Inherit audioId
        if (!audioId) {
          if (matchedSlot && matchedSlot.audioId) {
            audioId = matchedSlot.audioId;
          } else if (templateObj.audio_id) {
            audioId = templateObj.audio_id;
          }
        }

        // Inherit scheduleType if not provided
        if (req.body.scheduleType === undefined) {
          if (matchedSlot && matchedSlot.scheduleType) {
            scheduleType = matchedSlot.scheduleType;
          } else if (templateObj.schedule_type) {
            scheduleType = templateObj.schedule_type;
          }
        }

        // Inherit stream key if not provided
        if (!req.body.streamKey) {
          if (matchedSlot && (matchedSlot.streamKey || matchedSlot.streamId)) {
            req.body.streamKey = matchedSlot.streamKey || matchedSlot.streamId;
          } else if (templateObj.stream_key || templateObj.stream_id) {
            req.body.streamKey = templateObj.stream_key || templateObj.stream_id;
          }
        }
      }

      // Fallback: ONLY if NOT explicitly unlimited AND totalMinutes is still 0 AND not a manual zero-duration stream
      if (!isExplicitUnlimited && totalMinutes === 0 && (streamId || broadcast.title || title) && isFromTemplate) {
        try {
          const prevStream = await new Promise((resolve) => {
            db.get(
              `SELECT stream_duration_hours, stream_duration_minutes, loop_video, video_id, audio_id, schedule_type
               FROM streams
               WHERE user_id = ? AND (stream_key = ? OR title = ? OR title = ?) AND stream_duration_minutes > 0
               ORDER BY id DESC LIMIT 1`,
              [req.session.userId, streamId || '', broadcast.title || '', title || ''],
              (err, row) => resolve(row)
            );
          });
          if (prevStream && prevStream.stream_duration_minutes > 0) {
            totalMinutes = prevStream.stream_duration_minutes;
            hours = prevStream.stream_duration_hours || Math.floor(totalMinutes / 60);
            minutes = totalMinutes % 60;
            if (req.body.loopVideo === undefined && prevStream.loop_video !== undefined) {
              loopVideo = prevStream.loop_video !== 0 && prevStream.loop_video !== false;
            }
            if (!videoId && prevStream.video_id) videoId = prevStream.video_id;
            if (!audioId && prevStream.audio_id) audioId = prevStream.audio_id;
            console.log(`[API] ✅ Fallback inherited duration from previous stream: ${totalMinutes} mins (${hours}h ${minutes}m)`);
          }
        } catch (prevErr) {
          console.warn('[API] Warning looking up previous stream for duration:', prevErr.message);
        }
      }

      // Resolve stream key value from broadcast or credentials/streamId or template
      let finalStreamKey = broadcast.streamKey || req.body.streamKey || '';
      if (!finalStreamKey && templateObj && (templateObj.stream_key || templateObj.stream_id)) {
        finalStreamKey = templateObj.stream_key || templateObj.stream_id;
      }
      if (!finalStreamKey && streamId) {
        try {
          const streamsList = await youtubeService.listStreams(accessToken);
          const matchingStream = streamsList.find(s => s.id === streamId);
          if (matchingStream && matchingStream.streamKey) {
            finalStreamKey = matchingStream.streamKey;
          }
        } catch (keyErr) {
          console.warn('[API] Could not resolve stream key for streamId:', streamId, keyErr.message);
        }
      }

      const rawStartTime = req.body.scheduleStartTime || req.body.scheduledStartTime;
      const rawEndTime = isExplicitUnlimited ? null : req.body.scheduleEndTime;
      let scheduleIso = null;
      let endIso = null;
      let sDate = null;
      let eDate = null;
      if (isStartImmediately) {
        scheduleIso = null;
        sDate = new Date();
      } else if (rawStartTime) {
        sDate = parseWIBDateTimeLocal(rawStartTime);
        if (sDate) scheduleIso = sDate.toISOString();
      }
      if (rawEndTime && !isExplicitUnlimited) {
        eDate = parseWIBDateTimeLocal(rawEndTime);
        if (eDate) endIso = eDate.toISOString();
      }

      // If user provided start and end times but left duration hours/minutes at 0, calculate duration from difference (ONLY for 'once' and NOT unlimited)
      if (!isExplicitUnlimited && scheduleType === 'once' && totalMinutes === 0 && sDate && eDate && eDate > sDate) {
        totalMinutes = Math.round((eDate.getTime() - sDate.getTime()) / (1000 * 60));
        hours = Math.floor(totalMinutes / 60);
        minutes = totalMinutes % 60;
        console.log(`[API] Calculated duration from start/end times: ${totalMinutes} minutes`);
      }

      const isRecurring = (scheduleType === 'daily' || scheduleType === 'weekly');
      const recurringEnabledVal = isRecurring
        ? ((req.body.recurringEnabled === 'false' || req.body.recurringEnabled === false || req.body.recurringEnabled === 0 || req.body.recurringEnabled === '0') ? 0 : 1)
        : 0;

      let finalRecurringTime = req.body.recurringTime || null;
      if (!finalRecurringTime && isRecurring && sDate) {
        try {
          finalRecurringTime = formatWIBTimeOnly(sDate);
        } catch (e) {}
      }
      if (!finalRecurringTime && templateObj && templateObj.recurring_time) {
        finalRecurringTime = templateObj.recurring_time;
      }
      if (finalRecurringTime && typeof finalRecurringTime === 'string' && finalRecurringTime.includes(',')) {
        const parts = finalRecurringTime.split(/[\s,]+/).filter(t => /^[0-2]?[0-9]:[0-5][0-9]$/.test(t));
        const slotIdx = req.body.slotIndex !== undefined ? parseInt(req.body.slotIndex, 10) : 0;
        finalRecurringTime = parts[slotIdx] || parts[0] || finalRecurringTime;
      }
      if (!scheduleDays && templateObj && templateObj.recurring_days) {
        scheduleDays = templateObj.recurring_days;
      }

      // For daily/weekly, compute the next scheduled run in WIB
      if (isRecurring) {
        if (!scheduleIso && finalRecurringTime) {
          const tempStream = {
            schedule_type: scheduleType,
            recurring_time: finalRecurringTime,
            schedule_days: scheduleDays
          };
          const nextDate = Stream.getNextScheduledTime(tempStream);
          if (nextDate) {
            scheduleIso = nextDate.toISOString();
            console.log(`[API] Set initial schedule_time for ${scheduleType} stream: ${scheduleIso}`);
          }
        }
        if (!scheduleIso && finalScheduledStartTime) {
          scheduleIso = finalScheduledStartTime;
        }
      }

      // Format schedule_days cleanly for DB
      let scheduleDaysFormatted = null;
      if (scheduleDays) {
        scheduleDaysFormatted = typeof scheduleDays === 'string' ? scheduleDays : JSON.stringify(scheduleDays);
      }

      // Recurring streams or unlimited streams MUST NOT store a static end_time in DB
      const finalEndTime = (scheduleType === 'once' && !isExplicitUnlimited && totalMinutes > 0) ? endIso : null;

      const isScheduled = isRecurring || (scheduleIso !== null);

      const userProvidedStreamKey = (currentStreamKey || (typeof finalStreamKey !== 'undefined' && finalStreamKey ? finalStreamKey : '') || req.body.streamKey || (matchedSlot ? (matchedSlot.streamKey || matchedSlot.stream_key) : null) || (templateObj ? (templateObj.stream_key || templateObj.streamKey) : null) || '').trim();

      const streamData = {
        title: broadcast.title || title,
        video_id: videoId,
        audio_id: audioId,
        title_folder_id: finalTitleFolderId,
        rtmp_url: broadcast.rtmpUrl || 'rtmp://a.rtmp.youtube.com/live2',
        stream_key: (broadcast.streamKey && String(broadcast.streamKey).trim()) ? String(broadcast.streamKey).trim() : (userProvidedStreamKey || (streamId ? String(streamId) : '')),
        platform: 'YouTube',
        platform_icon: 'ti-brand-youtube',
        bitrate: 2500,
        resolution: '1280x720',
        fps: 30,
        orientation: 'horizontal',
        loop_video: isExplicitUnlimited ? 1 : (loopVideo ? 1 : 0),
        stream_duration_hours: (isExplicitUnlimited || totalMinutes <= 0) ? null : hours,
        stream_duration_minutes: (isExplicitUnlimited || totalMinutes <= 0) ? null : totalMinutes,
        duration: (isExplicitUnlimited || totalMinutes <= 0) ? null : totalMinutes,
        schedule_type: scheduleType,
        schedule_time: isStartImmediately ? null : scheduleIso,
        end_time: finalEndTime,
        schedule_days: scheduleDaysFormatted,
        recurring_time: finalRecurringTime,
        recurring_enabled: recurringEnabledVal,
        user_id: req.session.userId,
        template_id: templateId ? String(templateId) : (templateObj ? String(templateObj.id) : null),
        youtube_broadcast_id: broadcast.broadcastId,
        youtube_account_id: accountId || (credentials ? credentials.id : null),
        dual_stream: isDualStream ? 1 : 0,
        vertical_stream_key: isDualStream ? (verticalStreamKey || null) : null,
        backup_rtmp_url: isDualStream ? (verticalStreamKey || null) : null,
        tags: parsedTags && parsedTags.length > 0 ? JSON.stringify(parsedTags) : null,
        start_time: isStartImmediately ? new Date().toISOString() : null,
        status: isStartImmediately ? 'live' : (isScheduled ? 'scheduled' : 'offline')
      };

      // Check if an associated stream record already exists for this broadcast to prevent duplicates
      const existingStreamRecord = await new Promise((resolve) => {
        db.get(
          'SELECT id FROM streams WHERE youtube_broadcast_id = ? AND (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))',
          [broadcast.broadcastId, req.session.userId, String(req.session.userId)],
          (err, row) => resolve(row)
        );
      });

      if (existingStreamRecord) {
        console.log('[API] Stream record already exists for broadcast:', broadcast.broadcastId, 'id:', existingStreamRecord.id, '- reusing to prevent duplicates');
        await Stream.update(existingStreamRecord.id, streamData);
        createdStream = await Stream.findById(existingStreamRecord.id);
      } else {
        createdStream = await Stream.create(streamData);
        if (typeof streamingService !== 'undefined' && typeof streamingService.startStream === 'function') {
          try {
            const startPromise = streamingService.startStream(createdStream.id, { skipYouTubePreSync: true })
              .then(async (resObj) => {
                console.log('[API] Stream engine started immediately for stream ID:', createdStream.id, 'result:', resObj);
                if (resObj && resObj.success) {
                  await Stream.update(createdStream.id, { status: 'live', schedule_time: null }).catch(() => {});
                  createdStream.status = 'live';
                  createdStream.schedule_time = null;
                } else {
                  await Stream.update(createdStream.id, { status: 'offline' }).catch(() => {});
                }
                return resObj;
              })
              .catch(async (startErr) => {
                console.error('[API] Error starting stream engine immediately:', startErr.message);
                await Stream.update(createdStream.id, { status: 'offline' }).catch(() => {});
                return { success: false, error: startErr.message };
              });

            // Wait up to 4 seconds so fast starts return exact status, while heavy audio/video playlists finish in background without HTTP 524/504 timeout
            const raceTimeout = new Promise((resolve) =>
              setTimeout(() => resolve({ success: true, startingInBackground: true }), 4000)
            );
            streamStartResult = await Promise.race([startPromise, raceTimeout]);
            if (streamStartResult && streamStartResult.startingInBackground) {
              console.log('[API] Stream startup continuing in background for stream ID:', createdStream.id);
            }
          } catch (startErr) {
            console.error('[API] Error starting stream engine immediately:', startErr.message);
            streamStartResult = { success: false, error: startErr.message };
            await Stream.update(createdStream.id, { status: 'offline' }).catch(() => {});
          }
        }
      }
      if (templateId) {
        try {
          const nowDate = new Date();
          let executedTimeStr = null;
          if (finalScheduledStartTime && typeof finalScheduledStartTime === 'string' && finalScheduledStartTime.includes('T')) {
            const parsedTime = parseWIBDateTimeLocal(finalScheduledStartTime);
            if (parsedTime) {
              const wib = getWIBTime(parsedTime);
              executedTimeStr = `${String(wib.hours).padStart(2, '0')}:${String(wib.minutes).padStart(2, '0')}`;
            }
          }
          if (!executedTimeStr && req.body.recurringTime) {
            executedTimeStr = String(req.body.recurringTime).slice(0, 5);
          }
          if (typeof scheduleService !== 'undefined') {
            if (executedTimeStr && typeof scheduleService.markSlotExecuted === 'function') {
              scheduleService.markSlotExecuted(templateId, executedTimeStr, nowDate);
            }
          }

          // Calculate next run time so next_run_at is moved to future and doesn't trigger overdue check
          let nextRunIso = null;
          try {
            const { calculateNextRun, formatNextRunAt } = require('./utils/recurringUtils');
            const pattern = templateObj?.recurring_pattern || req.body.recurringPattern || 'daily';
            const rTime = templateObj?.recurring_time || req.body.recurringTime || executedTimeStr;
            let rDays = templateObj?.recurring_days || req.body.scheduleDays;
            if (typeof rDays === 'string') {
              try { rDays = JSON.parse(rDays); } catch (_) {}
            }
            if (rTime) {
              const nRun = calculateNextRun({
                recurring_pattern: pattern,
                recurring_time: rTime,
                recurring_days: rDays
              });
              if (nRun) nextRunIso = formatNextRunAt(nRun);
            }
          } catch (nErr) {}

          const updateFields = { last_run_at: nowDate.toISOString() };
          if (nextRunIso) updateFields.next_run_at = nextRunIso;
          await BroadcastTemplate.update(templateId, updateFields);
          console.log(`[API] Marked template ${templateId} executed at ${executedTimeStr || 'now'}, next_run_at set to: ${nextRunIso || 'none'} to prevent duplicate execution by background scheduler`);
        } catch (markErr) {
          console.warn('[API] Warning marking template executed:', markErr.message);
        }
      }
    } catch (streamErr) {
      console.error('[API] Error creating associated stream for broadcast:', streamErr.message);
    }

    invalidateBroadcastsCache(req.session.userId);
    const returnBroadcast = isStartImmediately ? {
      ...broadcast,
      status: 'live',
      lifeCycleStatus: 'live',
      isLocalScheduled: false,
      scheduledStartTime: null
    } : broadcast;
    res.json({ success: true, broadcast: returnBroadcast, stream: createdStream, streamStartResult });
  } catch (error) {
    console.error('Error creating broadcast:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to create broadcast'
    });
  }
});

// Update YouTube broadcast - supports accountId parameter and updates settings
app.put('/api/youtube/broadcasts/:id', isAuthenticated, async (req, res) => {
  try {
    const accountId = req.query.accountId ? parseInt(req.query.accountId) : null;
    const { 
      title, 
      description, 
      scheduledStartTime, 
      privacyStatus, 
      categoryId, 
      thumbnailFolder, 
      thumbnailIndex, 
      thumbnailPath,
      pinnedThumbnail,
      dualStream,
      alteredContent,
      enableDvr,
      unlistReplayOnEnd,
      tags 
    } = req.body;

    const isAlteredContent = alteredContent !== undefined ? (alteredContent === 'true' || alteredContent === true || alteredContent === 1 || alteredContent === '1') : undefined;
    const isDualStream = dualStream !== undefined ? (dualStream === 'true' || dualStream === true || dualStream === 1 || dualStream === '1') : undefined;
    const isEnableDvr = enableDvr !== undefined ? (enableDvr === 'true' || enableDvr === true || enableDvr === 1 || enableDvr === '1') : undefined;

    console.log('[API] Update broadcast request:', {
      broadcastId: req.params.id,
      accountId,
      title,
      description: description ? description.substring(0, 50) + '...' : null,
      scheduledStartTime,
      privacyStatus,
      categoryId,
      dualStream: isDualStream,
      alteredContent: isAlteredContent,
      unlistReplayOnEnd
    });

    let finalScheduledStartTime = scheduledStartTime;
    if (scheduledStartTime) {
      const pDate = parseWIBDateTimeLocal(scheduledStartTime);
      if (pDate && !isNaN(pDate.getTime())) {
        finalScheduledStartTime = pDate.toISOString();
      }
    }

    let credentials;
    let result = { id: req.params.id, title, description, scheduledStartTime: finalScheduledStartTime, privacyStatus };

    const isLocalPending = String(req.params.id).startsWith('scheduled_stream_');

    if (isLocalPending) {
      // Local pending scheduled stream - does not exist on YouTube API yet
      console.log('[API] Updating local scheduled placeholder broadcast:', req.params.id);
      const rawStreamId = req.params.id.replace('scheduled_stream_', '');
      db.run(
        `UPDATE streams SET 
           title = COALESCE(?, title),
           schedule_time = COALESCE(?, schedule_time),
           dual_stream = ?,
           tags = COALESCE(?, tags),
           title_folder_id = COALESCE(?, title_folder_id)
         WHERE id = ? AND user_id = ?`,
        [title || null, finalScheduledStartTime || null, isDualStream ? 1 : 0, tags ? (Array.isArray(tags) ? JSON.stringify(tags) : tags) : null, req.body.titleFolderId || null, rawStreamId, req.session.userId]
      );
    } else if (accountId) {
      credentials = await YouTubeCredentials.findById(accountId);
      if (!credentials || credentials.userId !== req.session.userId) {
        return res.status(404).json({ success: false, error: 'Account not found' });
      }
      const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
      result = await youtubeService.updateBroadcast(accessToken, req.params.id, {
        title,
        description,
        scheduledStartTime: finalScheduledStartTime,
        privacyStatus,
        categoryId,
        tags,
        alteredContent: isAlteredContent
      });
    } else {
      // Try to find the account that owns this broadcast by checking all accounts
      const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
      let updated = false;
      for (const account of accounts) {
        try {
          const accessToken = await youtubeService.getAccessToken(account.clientId, account.clientSecret, account.refreshToken, 0, account.id, 0, account.id);
          result = await youtubeService.updateBroadcast(accessToken, req.params.id, {
            title,
            description,
            scheduledStartTime: finalScheduledStartTime,
            privacyStatus,
            categoryId,
            tags,
            alteredContent: isAlteredContent
          });
          credentials = account;
          updated = true;
          break;
        } catch (err) {
          continue;
        }
      }
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Broadcast not found' });
      }
    }

    console.log('[API] Update broadcast success:', result);

    // Save updated broadcast settings (dualStream, alteredContent, unlistReplayOnEnd, tags, thumbnail)
    try {
      const existingSettings = await YouTubeBroadcastSettings.findByBroadcastId(req.params.id) || {};
      const finalDual = isDualStream !== undefined ? isDualStream : !!existingSettings.dualStream;
      const finalAltered = isAlteredContent !== undefined ? isAlteredContent : !!existingSettings.alteredContent;
      const finalDvr = isEnableDvr !== undefined ? isEnableDvr : !!existingSettings.enableDvr;
      const finalUnlist = unlistReplayOnEnd !== undefined 
        ? (unlistReplayOnEnd === 'true' || unlistReplayOnEnd === true || unlistReplayOnEnd === 1 || unlistReplayOnEnd === '1')
        : (existingSettings.unlistReplayOnEnd !== undefined ? existingSettings.unlistReplayOnEnd : true);

      await YouTubeBroadcastSettings.upsert({
        broadcastId: req.params.id,
        userId: req.session.userId,
        accountId: (credentials ? credentials.id : accountId) || existingSettings.accountId || null,
        title: title !== undefined ? title : existingSettings.title,
        description: description !== undefined ? description : existingSettings.description,
        categoryId: categoryId !== undefined ? categoryId : existingSettings.categoryId,
        privacyStatus: privacyStatus || existingSettings.privacyStatus || existingSettings.originalPrivacyStatus || 'unlisted',
        enableAutoStart: existingSettings.enableAutoStart !== false,
        enableAutoStop: existingSettings.enableAutoStop !== false,
        enableDvr: finalDvr,
        unlistReplayOnEnd: finalUnlist,
        originalPrivacyStatus: privacyStatus || existingSettings.originalPrivacyStatus || 'unlisted',
        thumbnailFolder: thumbnailFolder !== undefined ? thumbnailFolder : existingSettings.thumbnailFolder,
        thumbnailIndex: thumbnailIndex !== undefined ? thumbnailIndex : existingSettings.thumbnailIndex,
        thumbnailPath: thumbnailPath !== undefined ? thumbnailPath : existingSettings.thumbnailPath,
        pinnedThumbnail: pinnedThumbnail !== undefined ? pinnedThumbnail : (existingSettings.pinnedThumbnail || null),
        alteredContent: finalAltered ? 1 : 0,
        dualStream: finalDual ? 1 : 0,
        verticalStreamKey: finalDual ? (req.body.verticalStreamKey || existingSettings.verticalStreamKey || null) : null,
        tags: tags ? (Array.isArray(tags) ? JSON.stringify(tags) : tags) : existingSettings.tags,
        titleFolderId: req.body.titleFolderId !== undefined ? req.body.titleFolderId : existingSettings.titleFolderId,
        audioId: req.body.audioId !== undefined ? req.body.audioId : existingSettings.audioId,
        videoId: req.body.videoId !== undefined ? req.body.videoId : existingSettings.videoId
      });

      // Update matching streams record if any (including schedule_time in WIB/UTC, title_folder_id)
      db.run(
        `UPDATE streams SET 
           title = COALESCE(?, title),
           schedule_time = COALESCE(?, schedule_time),
           dual_stream = ?,
           tags = COALESCE(?, tags),
           title_folder_id = COALESCE(?, title_folder_id)
         WHERE (youtube_broadcast_id = ? OR id = ?) AND user_id = ?`,
        [title || null, finalScheduledStartTime || null, finalDual ? 1 : 0, tags ? (Array.isArray(tags) ? JSON.stringify(tags) : tags) : null, req.body.titleFolderId || null, req.params.id, req.params.id.replace('scheduled_stream_', ''), req.session.userId]
      );
    } catch (settingsErr) {
      console.warn('[API] Error saving broadcast settings on update:', settingsErr.message);
    }

    // Upload thumbnail to YouTube if updating an active broadcast on YouTube
    const targetThumbPath = pinnedThumbnail || thumbnailPath;
    if (targetThumbPath && credentials && !String(req.params.id).startsWith('scheduled_stream_')) {
      try {
        const normalizedThumb = targetThumbPath.replace(/^\/+/, '');
        const fullThumbPath = (/^\/?uploads[\/\\]/i.test(targetThumbPath) || !path.isAbsolute(targetThumbPath) || !fs.existsSync(targetThumbPath))
          ? path.join(__dirname, 'public', normalizedThumb)
          : targetThumbPath;
        if (fs.existsSync(fullThumbPath)) {
          const thumbBuffer = fs.readFileSync(fullThumbPath);
          const thumbAccessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
          await youtubeService.uploadThumbnail(thumbAccessToken, req.params.id, thumbBuffer);
          console.log(`[API] ✅ Successfully uploaded updated thumbnail to YouTube for broadcast ${req.params.id}: ${targetThumbPath}`);
        }
      } catch (thumbUploadErr) {
        console.warn(`[API] ⚠️ Warning updating thumbnail for broadcast ${req.params.id}:`, thumbUploadErr.message);
      }
    }

    invalidateBroadcastsCache(req.session.userId);
    res.json({ success: true, broadcast: result });
  } catch (error) {
    console.error('Error updating broadcast:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update broadcast'
    });
  }
});

// Delete / Clear YouTube broadcast - supports accountId & clearOnly, preserves YouTube VODs when requested
app.delete('/api/youtube/broadcasts/:id', isAuthenticated, async (req, res) => {
  const broadcastId = req.params.id;
  const userId = req.session.userId;
  const accountId = req.query.accountId ? parseInt(req.query.accountId) : null;
  const isLocalPending = String(broadcastId).startsWith('scheduled_stream_');
  const rawStreamId = broadcastId.replace('scheduled_stream_', '');
  const isClearOnly = req.query.clearOnly === 'true' || req.query.clear === 'true';

  // Always remove from local database (streams and youtube_broadcast_settings)
  const cleanupLocalBroadcast = () => new Promise((resolve) => {
    db.run(
      'DELETE FROM youtube_broadcast_settings WHERE (broadcast_id = ? OR broadcast_id = ?) AND (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))',
      [broadcastId, `scheduled_stream_${rawStreamId}`, userId, String(userId)],
      () => {
        db.run(
          'DELETE FROM streams WHERE (youtube_broadcast_id = ? OR id = ?) AND (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))',
          [broadcastId, rawStreamId, userId, String(userId)],
          () => {
            resolve();
          }
        );
      }
    );
  });

  try {
    // Check if associated stream was live; if so, stop the stream process first
    const associatedStream = await new Promise((resolve) => {
      db.get(
        'SELECT id, status, youtube_lifecycle_status FROM streams WHERE (youtube_broadcast_id = ? OR id = ?) AND (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))',
        [broadcastId, rawStreamId, userId, String(userId)],
        (err, row) => resolve(row)
      );
    });

    if (associatedStream && associatedStream.id && associatedStream.status === 'live') {
      try {
        await streamingService.stopStream(associatedStream.id);
        console.log(`[DeleteBroadcast] Stopped active streaming process for stream ${associatedStream.id}`);
      } catch (stopErr) {
        console.warn('[DeleteBroadcast] Warning stopping stream before delete:', stopErr.message);
      }
    }

    let youtubeDeleted = isLocalPending || isClearOnly;
    let lastYoutubeError = null;

    // Only attempt YouTube API deletion if NOT clearOnly and NOT a local placeholder
    if (!isLocalPending && !isClearOnly) {
      let accountsToTry = [];

      if (accountId) {
        const credentials = await YouTubeCredentials.findById(accountId);
        if (credentials && String(credentials.userId) === String(userId)) {
          accountsToTry.push(credentials);
        }
      }

      if (accountsToTry.length === 0) {
        accountsToTry = await YouTubeCredentials.findAllByUserId(userId);
      }

      for (const account of accountsToTry) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const accessToken = await youtubeService.getAccessToken(
              account.clientId,
              account.clientSecret,
              account.refreshToken,
              attempt > 0 ? 1 : 0,
              account.id
            );
            const ok = await youtubeService.deleteBroadcast(accessToken, broadcastId);
            if (ok) {
              console.log(`[DeleteBroadcast] Successfully deleted broadcast ${broadcastId} on YouTube for account ${account.channelName}`);
              youtubeDeleted = true;
              break;
            }
          } catch (err) {
            if (err.code === 404 || err.status === 404 || (err.message && err.message.toLowerCase().includes('not found'))) {
              console.log(`[DeleteBroadcast] Broadcast ${broadcastId} was already removed on YouTube Studio for account ${account.channelName}`);
              youtubeDeleted = true;
              break;
            }
            lastYoutubeError = err.message;
            console.warn(`[DeleteBroadcast] Account ${account.channelName} attempt ${attempt + 1} failed to delete on YouTube:`, err.message);
            if (attempt === 0) {
              await new Promise(r => setTimeout(r, 600));
            }
          }
        }
        if (youtubeDeleted) break;
      }
    } else if (isClearOnly) {
      console.log(`[DeleteBroadcast] Broadcast ${broadcastId} requested clearOnly. Preserving on YouTube, clearing only locally.`);
    }

    if (!youtubeDeleted) {
      return res.status(502).json({
        success: false,
        youtubeDeleted: false,
        error: lastYoutubeError || 'Gagal menghapus siaran di YouTube. Silakan coba lagi.'
      });
    }

    // Clean up local database and flush cache only after YouTube deletion (or local-only clear) succeeded
    await cleanupLocalBroadcast();
    invalidateBroadcastsCache(userId);

    return res.json({ 
      success: true,
      youtubeDeleted: !isClearOnly && !isLocalPending,
      message: isClearOnly ? 'Broadcast dibersihkan dari daftar (VOD tersimpan aman di YouTube)' : 'Broadcast berhasil dihapus dari aplikasi dan YouTube' 
    });
  } catch (error) {
    console.error('Error deleting/clearing broadcast:', error);
    return res.status(500).json({ 
      success: false,
      youtubeDeleted: false,
      error: error.message || 'Gagal menghapus siaran'
    });
  }
});

// End / Stop YouTube broadcast endpoint
app.post('/api/youtube/broadcasts/:id/end', isAuthenticated, async (req, res) => {
  const broadcastId = req.params.id;
  const userId = req.session.userId;
  const accountId = req.body.accountId || (req.query.accountId ? parseInt(req.query.accountId) : null);

  try {
    // 1. Check if there is an active stream associated with this broadcast and stop it
    const associatedStream = await new Promise((resolve) => {
      db.get(
        'SELECT * FROM streams WHERE youtube_broadcast_id = ? AND (user_id = ? OR CAST(user_id AS TEXT) = CAST(? AS TEXT))',
        [broadcastId, userId, String(userId)],
        (err, row) => resolve(row)
      );
    });

    if (associatedStream) {
      console.log(`[API End Broadcast] Stopping associated stream ${associatedStream.id} for broadcast ${broadcastId}`);
      try {
        await streamingService.stopStream(associatedStream.id);
      } catch (streamStopErr) {
        console.warn(`[API End Broadcast] Warning stopping stream: ${streamStopErr.message}`);
      }
    }

    // 2. Find YouTube credentials
    let accountsToTry = [];
    if (accountId) {
      const credentials = await YouTubeCredentials.findById(accountId);
      if (credentials && String(credentials.userId) === String(userId)) {
        accountsToTry.push(credentials);
      }
    }
    if (associatedStream && associatedStream.youtube_account_id) {
      const cred = await YouTubeCredentials.findById(associatedStream.youtube_account_id);
      if (cred && !accountsToTry.some(a => a.id === cred.id)) {
        accountsToTry.push(cred);
      }
    }
    if (accountsToTry.length === 0) {
      accountsToTry = await YouTubeCredentials.findAllByUserId(userId);
    }

    let endResult = null;
    for (const account of accountsToTry) {
      try {
        const accessToken = await youtubeService.getAccessTokenSafe(account.clientId, account.clientSecret, account.refreshToken, account.id);
        if (accessToken) {
          endResult = await youtubeService.endBroadcast(accessToken, broadcastId);
          if (endResult && endResult.success) {
            break;
          }
        }
      } catch (err) {
        console.warn(`[API End Broadcast] Account ${account.id} failed:`, err.message);
      }
    }

    // 3. Clean up associated stream - delete if once/non-recurring, or set to scheduled if recurring
    if (associatedStream) {
      const isRecurring = (associatedStream.schedule_type === 'daily' || associatedStream.schedule_type === 'weekly') && (associatedStream.recurring_enabled === 1 || associatedStream.recurring_enabled === true);
      if (!isRecurring) {
        console.log(`[API End Broadcast] Deleting completed non-recurring stream ${associatedStream.id}`);
        await Stream.delete(associatedStream.id, userId);
        db.run('DELETE FROM youtube_broadcast_settings WHERE broadcast_id = ? OR broadcast_id = ?', [broadcastId, `scheduled_stream_${associatedStream.id}`]);
      } else {
        await Stream.updateStatus(associatedStream.id, 'scheduled', userId);
      }
    }

    invalidateBroadcastsCache(userId);

    return res.json({
      success: true,
      message: 'Broadcast ended successfully on YouTube',
      result: endResult
    });
  } catch (error) {
    console.error('Error ending broadcast:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to end broadcast'
    });
  }
});

// Upload/change thumbnail for broadcast - supports accountId parameter and multi-account fallback
app.post('/api/youtube/broadcasts/:id/thumbnail', isAuthenticated, handleThumbnailSingleUpload, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No thumbnail file provided'
      });
    }

    const broadcastId = req.params.id;
    const accountId = req.body.accountId ? parseInt(req.body.accountId) : (req.query.accountId ? parseInt(req.query.accountId) : null);

    // If local scheduled broadcast placeholder, save file locally without calling YouTube API
    if (String(broadcastId).startsWith('scheduled_stream_')) {
      const uploadDir = path.join(__dirname, 'public', 'uploads', 'thumbnails', String(req.session.userId));
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      const ext = path.extname(req.file.originalname || '.jpg') || '.jpg';
      const fileName = `thumb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}${ext}`;
      const filePath = path.join(uploadDir, fileName);
      fs.writeFileSync(filePath, req.file.buffer);
      const localRelPath = `/uploads/thumbnails/${req.session.userId}/${fileName}`;

      const isPinned = req.body.isPinned === 'true' || req.body.pinned === 'true' || req.body.thumbnailMode === 'pinned';
      await YouTubeBroadcastSettings.updateThumbnailSelection(broadcastId, 0, localRelPath);
      if (isPinned) {
        await YouTubeBroadcastSettings.updatePinnedThumbnail(broadcastId, localRelPath);
      }
      console.log(`[Thumbnail Upload] Saved local thumbnail for scheduled placeholder ${broadcastId}: ${localRelPath} (pinned: ${isPinned})`);
      return res.json({ success: true, thumbnailUrl: localRelPath, path: localRelPath });
    }

    console.log('[Thumbnail Upload] File received:', {
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
      broadcastId: broadcastId,
      accountId: accountId
    });

    // Normalize mimetype for YouTube API (accept JPG, PNG, WEBP)
    const mimeType = (req.file.mimetype === 'image/jpg' || req.file.mimetype === 'image/jpeg') ? 'image/jpeg' : req.file.mimetype;

    let targetCredentials = null;
    if (accountId) {
      targetCredentials = await YouTubeCredentials.findById(accountId);
      if (targetCredentials && targetCredentials.userId !== req.session.userId) {
        targetCredentials = null;
      }
    }

    let result = null;
    let lastError = null;

    // Try target credentials first if available
    if (targetCredentials) {
      try {
        const accessToken = await youtubeService.getAccessToken(
          targetCredentials.clientId,
          targetCredentials.clientSecret,
          targetCredentials.refreshToken,
          0,
          targetCredentials.id,
          0,
          targetCredentials.id
        );
        result = await youtubeService.uploadThumbnail(
          accessToken,
          broadcastId,
          req.file.buffer,
          mimeType
        );
      } catch (err) {
        console.warn(`[Thumbnail Upload] Failed with account ${targetCredentials.id}, will try fallback:`, err.message);
        lastError = err;
      }
    }

    // Fallback: If no accountId provided or if the attempt failed, try other connected accounts of this user
    if (!result) {
      const allAccounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
      for (const account of allAccounts) {
        if (targetCredentials && account.id === targetCredentials.id) continue; // Already tried
        try {
          console.log(`[Thumbnail Upload] Trying alternate account ${account.id} (${account.channelTitle})...`);
          const accessToken = await youtubeService.getAccessToken(
            account.clientId,
            account.clientSecret,
            account.refreshToken,
            0,
            account.id,
            0,
            account.id
          );
          result = await youtubeService.uploadThumbnail(
            accessToken,
            broadcastId,
            req.file.buffer,
            mimeType
          );
          if (result) {
            console.log(`[Thumbnail Upload] Successfully uploaded thumbnail using account ${account.id}`);
            break;
          }
        } catch (err) {
          lastError = err;
        }
      }
    }

    if (!result) {
      const errMsg = lastError?.response?.data?.error?.message || lastError?.message || 'Gagal mengunggah thumbnail ke YouTube';
      console.error('[Thumbnail Upload] All accounts failed:', errMsg);
      return res.status(400).json({
        success: false,
        error: errMsg
      });
    }

    console.log('[Thumbnail Upload] Success:', result);
    res.json({ success: true, thumbnailUrl: result.thumbnailUrl });
  } catch (error) {
    console.error('Error uploading thumbnail:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to upload thumbnail'
    });
  }
});

// ==================== BROADCAST TEMPLATE API ====================

// Create new broadcast template
app.post('/api/youtube/templates', isAuthenticated, async (req, res) => {
  try {
    let {
      name, title, description, privacyStatus, tags, categoryId,
      thumbnailPath, thumbnailFolder, pinnedThumbnail, streamKeyFolderMapping,
      streamId, streamKey, accountId, titleIndex, pinnedTitleId, titleFolderId,
      // Recurring schedule fields
      recurringEnabled, recurringPattern, recurringTime, recurringDays,
      // Duration & stream settings
      durationHours, durationMinutes, streamDurationMinutes, loopVideo, videoId, audioId, scheduleType,
      broadcastId
    } = req.body;

    console.log('[create-template] Received streamId:', streamId, 'streamKey:', streamKey ? '***' : 'none');
    console.log('[create-template] Received thumbnailFolder:', thumbnailFolder);
    console.log('[create-template] Received pinnedThumbnail:', pinnedThumbnail);
    console.log('[create-template] Received streamKeyFolderMapping:', streamKeyFolderMapping);
    console.log('[create-template] Received titleIndex:', titleIndex);
    console.log('[create-template] Received pinnedTitleId:', pinnedTitleId);
    console.log('[create-template] Received titleFolderId:', titleFolderId);
    console.log('[create-template] Received recurring config:', { recurringEnabled, recurringPattern, recurringTime, recurringDays, scheduleType });

    // Fallback: If broadcastId is provided, pull missing fields directly from streams table
    if (broadcastId) {
      try {
        const streamByBId = await new Promise((resolve) => {
          db.get(
            `SELECT stream_key, stream_id, video_id, audio_id, schedule_type, recurring_time, schedule_days, recurring_enabled,
                    stream_duration_hours, stream_duration_minutes, duration, loop_video, vertical_stream_key, dual_stream, altered_content, tags, title_folder_id
             FROM streams
             WHERE youtube_broadcast_id = ?
             ORDER BY id DESC LIMIT 1`,
            [broadcastId],
            (err, row) => resolve(row)
          );
        });
        if (streamByBId) {
          if (!streamKey && streamByBId.stream_key) streamKey = streamByBId.stream_key;
          if (!streamId && streamByBId.stream_id && (!streamByBId.stream_key || streamByBId.stream_id.trim() !== streamByBId.stream_key.trim())) {
            streamId = streamByBId.stream_id;
          }
          if (!videoId && streamByBId.video_id) videoId = streamByBId.video_id;
          if (!audioId && streamByBId.audio_id) audioId = streamByBId.audio_id;
          if (!titleFolderId && streamByBId.title_folder_id) titleFolderId = streamByBId.title_folder_id;
          if ((!scheduleType || scheduleType === 'once') && streamByBId.schedule_type) scheduleType = streamByBId.schedule_type;
          if (!recurringTime && streamByBId.recurring_time) recurringTime = streamByBId.recurring_time;
          if (!recurringDays && streamByBId.schedule_days) {
            try {
              recurringDays = typeof streamByBId.schedule_days === 'string' ? JSON.parse(streamByBId.schedule_days) : streamByBId.schedule_days;
            } catch (e) {
              recurringDays = [streamByBId.schedule_days];
            }
          }
          if (recurringEnabled === undefined && streamByBId.recurring_enabled) {
            recurringEnabled = !!streamByBId.recurring_enabled;
          }
          if (!streamDurationMinutes && (streamByBId.stream_duration_minutes || streamByBId.duration)) {
            streamDurationMinutes = streamByBId.stream_duration_minutes || streamByBId.duration;
            durationHours = streamByBId.stream_duration_hours || Math.floor(streamDurationMinutes / 60);
            durationMinutes = streamDurationMinutes % 60;
          }
          if (loopVideo === undefined && streamByBId.loop_video !== undefined) {
            loopVideo = streamByBId.loop_video !== 0 && streamByBId.loop_video !== false;
          }
        }

        const settingsByBId = await new Promise((resolve) => {
          db.get(
            `SELECT thumbnail_folder, thumbnail_path, tags, dual_stream, altered_content, vertical_stream_key,
                    title_folder_id, audio_id, video_id
             FROM youtube_broadcast_settings
             WHERE broadcast_id = ?
             ORDER BY id DESC LIMIT 1`,
            [broadcastId],
            (err, row) => resolve(row)
          );
        });
        if (settingsByBId) {
          if ((thumbnailFolder === undefined || thumbnailFolder === null) && settingsByBId.thumbnail_folder !== undefined) {
            thumbnailFolder = settingsByBId.thumbnail_folder;
          }
          if (!pinnedThumbnail && !thumbnailPath && settingsByBId.thumbnail_path) {
            if (!thumbnailFolder && !settingsByBId.thumbnail_folder) {
              pinnedThumbnail = settingsByBId.thumbnail_path;
            }
            thumbnailPath = settingsByBId.thumbnail_path;
          }
          if (!titleFolderId && settingsByBId.title_folder_id) {
            titleFolderId = settingsByBId.title_folder_id;
          }
          if (!audioId && settingsByBId.audio_id) {
            audioId = settingsByBId.audio_id;
          }
          if (!videoId && settingsByBId.video_id) {
            videoId = settingsByBId.video_id;
          }
        }
      } catch (bLookupErr) {
        console.warn('[create-template] broadcastId lookup error:', bLookupErr.message);
      }
    }

    if (!name || !title || !accountId) {
      return res.status(400).json({
        success: false,
        error: 'Name, title, and accountId are required'
      });
    }

    // Verify account belongs to user
    const credentials = await YouTubeCredentials.findById(parseInt(accountId));
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    // Auto-populate duration from stream if not provided
    let dHours = parseInt(durationHours) || 0;
    let dMins = parseInt(durationMinutes) || 0;
    let totalDurationMins = parseInt(streamDurationMinutes) || ((dHours * 60) + dMins);
    let loopVid = loopVideo !== undefined ? (loopVideo === 'true' || loopVideo === true || loopVideo === 1 || loopVideo === '1') : true;
    let vidId = videoId || null;
    let audId = audioId || null;
    let schedType = scheduleType || 'once';

    if (totalDurationMins === 0 && (streamId || streamKey || title)) {
      try {
        const streamRecord = await new Promise((resolve) => {
          db.get(
            `SELECT stream_duration_hours, stream_duration_minutes, loop_video, video_id, audio_id, schedule_type, stream_key
             FROM streams
             WHERE user_id = ? AND (stream_key = ? OR stream_key = ? OR title = ?) AND stream_duration_minutes > 0
             ORDER BY id DESC LIMIT 1`,
            [req.session.userId, streamId || '', streamKey || '', title || ''],
            (err, row) => resolve(row)
          );
        });
        if (streamRecord && streamRecord.stream_duration_minutes > 0) {
          totalDurationMins = streamRecord.stream_duration_minutes;
          dHours = streamRecord.stream_duration_hours || Math.floor(totalDurationMins / 60);
          dMins = totalDurationMins % 60;
          if (loopVideo === undefined && streamRecord.loop_video !== undefined) {
            loopVid = streamRecord.loop_video !== 0 && streamRecord.loop_video !== false;
          }
          if (!vidId && streamRecord.video_id) vidId = streamRecord.video_id;
          if (!audId && streamRecord.audio_id) audId = streamRecord.audio_id;
          if (schedType === 'once' && streamRecord.schedule_type) schedType = streamRecord.schedule_type;
          if (!streamKey && streamRecord.stream_key) streamKey = streamRecord.stream_key;
          console.log(`[create-template] Auto-populated duration from stream: ${totalDurationMins} mins (${dHours}h ${dMins}m)`);
        }
      } catch (lookupErr) {
        console.warn('[create-template] Stream lookup warning:', lookupErr.message);
      }
    }

    // Auto-enable recurring for daily/weekly if user selected it
    if ((schedType === 'daily' || schedType === 'weekly') && (recurringEnabled === undefined || recurringEnabled === null)) {
      recurringEnabled = true;
    }
    if (recurringEnabled && !recurringPattern) {
      recurringPattern = schedType === 'weekly' ? 'weekly' : 'daily';
    }

    // Parse stream key folder mapping if provided
    let parsedMapping = null;
    if (streamKeyFolderMapping) {
      try {
        parsedMapping = typeof streamKeyFolderMapping === 'string'
          ? JSON.parse(streamKeyFolderMapping)
          : streamKeyFolderMapping;
      } catch (e) {
        console.warn('[create-template] Failed to parse streamKeyFolderMapping:', e.message);
      }
    }

    // Validate and calculate next_run_at if recurring is enabled
    let next_run_at = null;
    if (recurringEnabled) {
      const { validateRecurringConfig, calculateNextRun, formatNextRunAt } = require('./utils/recurringUtils');

      // Normalize recurring_days
      const normalizedDays = Array.isArray(recurringDays) ? recurringDays : null;

      const validation = validateRecurringConfig({
        recurring_enabled: recurringEnabled,
        recurring_pattern: recurringPattern,
        recurring_time: recurringTime,
        recurring_days: normalizedDays
      });

      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: validation.errors.join(', ')
        });
      }

      // Calculate next run time
      const nextRun = calculateNextRun({
        recurring_pattern: recurringPattern,
        recurring_time: recurringTime,
        recurring_days: normalizedDays
      });
      if (nextRun) {
        next_run_at = formatNextRunAt(nextRun);
      }
    }

    // IMPORTANT: Handle thumbnailFolder correctly
    const finalThumbnailFolder = thumbnailFolder !== undefined ? thumbnailFolder : null;

    console.log('[create-template] thumbnailFolder processing:', {
      received: thumbnailFolder,
      type: typeof thumbnailFolder,
      final: finalThumbnailFolder
    });

    let finalStreamKey = (streamKey || req.body.streamKey || '').trim() || null;
    let finalStreamId = (streamId || req.body.streamId || '').trim() || null;

    if (finalStreamId || finalStreamKey) {
      try {
        const accessTokenForTemplate = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);
        const streamsList = await youtubeService.listStreams(accessTokenForTemplate);
        if (streamsList && streamsList.length > 0) {
          const match = streamsList.find(s =>
            (finalStreamId && (s.id === finalStreamId || s.streamKey === finalStreamId)) ||
            (finalStreamKey && (s.streamKey === finalStreamKey || s.id === finalStreamKey))
          );
          if (match) {
            finalStreamId = match.id;
            if (match.streamKey) finalStreamKey = match.streamKey;
          }
        }
      } catch (errResolve) {
        console.warn('[create-template] Error resolving stream details:', errResolve.message);
      }
    }

    let initialThumbnailIndex = 0;
    if (finalThumbnailFolder) {
      try {
        initialThumbnailIndex = await scheduleService.getThumbnailContinuationIndex(
          req.session.userId,
          finalThumbnailFolder,
          thumbnailPath ? [thumbnailPath] : []
        );
        console.log(`[create-template] Computed initial thumbnail continuation index: ${initialThumbnailIndex} for folder: ${finalThumbnailFolder}`);
      } catch (err) {
        console.warn('[create-template] Error computing thumbnail continuation index:', err.message);
      }
    }

    const template = await BroadcastTemplate.create({
      user_id: req.session.userId,
      account_id: parseInt(accountId),
      channel_name: credentials.channelName || null,
      channel_id: credentials.channelId || null,
      name,
      title,
      description: description || null,
      privacy_status: privacyStatus || 'unlisted',
      tags: tags || null,
      category_id: categoryId || '22',
      thumbnail_path: thumbnailPath || null,
      thumbnail_folder: finalThumbnailFolder,
      thumbnail_index: initialThumbnailIndex || 0,
      pinned_thumbnail: pinnedThumbnail || null,
      stream_key_folder_mapping: parsedMapping,
      stream_id: finalStreamId,
      stream_key: finalStreamKey,
      title_index: titleIndex || 0,
      pinned_title_id: pinnedTitleId || null,
      title_folder_id: titleFolderId || null,
      // Recurring schedule fields
      recurring_enabled: !!recurringEnabled,
      recurring_pattern: recurringPattern || null,
      recurring_time: recurringTime || null,
      recurring_days: Array.isArray(recurringDays) ? recurringDays : null,
      next_run_at: next_run_at,
      altered_content: req.body.alteredContent === 'true' || req.body.alteredContent === true || req.body.alteredContent === 1 || req.body.alteredContent === '1' ? 1 : 0,
      dual_stream: req.body.dualStream === 'true' || req.body.dualStream === true || req.body.dualStream === 1 || req.body.dualStream === '1' ? 1 : 0,
      vertical_stream_key: (req.body.verticalStreamKey || req.body.backupRtmpUrl || '').trim() || null,
      duration_hours: dHours,
      duration_minutes: dMins,
      stream_duration_minutes: totalDurationMins,
      loop_video: loopVid ? 1 : 0,
      video_id: vidId,
      audio_id: audId,
      schedule_type: schedType,
      shuffle_daily: req.body.shuffle_daily ? 1 : 0
    });

    // Reload in scheduleService immediately if recurring is enabled
    if (template && template.id) {
      try {
        await scheduleService.reloadTemplate(template.id);
        console.log(`[create-template] Reloaded template ${template.id} in scheduleService`);
      } catch (reloadErr) {
        console.warn('[create-template] Failed to reload template in scheduleService:', reloadErr.message);
      }
    }

    // Only auto-set thumbnail_folder if it was not provided at all (null)
    if (template.thumbnail_folder === null) {
      try {
        const thumbnailDir = path.join(__dirname, 'public', 'thumbnails');
        if (fs.existsSync(thumbnailDir)) {
          const folders = fs.readdirSync(thumbnailDir)
            .filter(f => fs.statSync(path.join(thumbnailDir, f)).isDirectory());
          if (folders.length > 0) {
            await BroadcastTemplate.update(template.id, { thumbnail_folder: folders[0] });
            template.thumbnail_folder = folders[0];
            console.log('[create-template] Auto-set thumbnail_folder to first folder:', folders[0]);
          }
        }
      } catch (folderErr) {
        console.warn('[create-template] Could not auto-set thumbnail_folder:', folderErr.message);
      }
    }

    console.log('[create-template] Created template with stream_id:', template.stream_id, 'duration:', template.stream_duration_minutes, 'loop_video:', template.loop_video);
    console.log('[create-template] Recurring config saved:', { recurring_enabled: template.recurring_enabled, recurring_pattern: template.recurring_pattern, recurring_time: template.recurring_time, next_run_at: template.next_run_at });

    res.json({ success: true, template });
  } catch (error) {
    console.error('Error creating broadcast template:', error);
    res.status(error.message.includes('already exists') ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to create template'
    });
  }
});

// Create multi-broadcast template (save multiple broadcasts as one template)
app.post('/api/youtube/templates/multi', isAuthenticated, async (req, res) => {
  try {
    const { name, accountId, broadcasts, thumbnailFolder, streamKeyFolderMapping } = req.body;

    if (!name || !accountId || !broadcasts || broadcasts.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Name, accountId, and broadcasts are required'
      });
    }

    // Verify account belongs to user
    const credentials = await YouTubeCredentials.findById(parseInt(accountId));
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    // Parse stream key folder mapping if provided
    let parsedMapping = null;
    if (streamKeyFolderMapping) {
      try {
        parsedMapping = typeof streamKeyFolderMapping === 'string'
          ? JSON.parse(streamKeyFolderMapping)
          : streamKeyFolderMapping;
      } catch (e) {
        console.warn('[templates/multi] Failed to parse streamKeyFolderMapping:', e.message);
      }
    }

    // IMPORTANT: Handle thumbnailFolder correctly
    const finalThumbnailFolder = thumbnailFolder !== undefined ? thumbnailFolder : null;

    // Ensure each broadcast has streamId, thumbnailPath, and duration preserved
    const broadcastsWithStreamId = await Promise.all(broadcasts.map(async b => {
      let bMins = parseInt(b.streamDurationMinutes) || (((parseInt(b.durationHours) || 0) * 60) + (parseInt(b.durationMinutes) || 0));
      let bHours = parseInt(b.durationHours) || Math.floor(bMins / 60);
      let bMinutes = parseInt(b.durationMinutes) || (bMins % 60);
      let bLoop = b.loopVideo !== undefined ? (b.loopVideo !== false && b.loopVideo !== 0 && b.loopVideo !== '0') : true;
      let bVideoId = b.videoId || b.video_id || null;
      let bAudioId = b.audioId || b.audio_id || null;
      let bTitleFolderId = b.titleFolderId !== undefined ? b.titleFolderId : (b.title_folder_id || null);

      // Auto-lookup duration and settings from stream/broadcast if broadcastId or title present
      if (b.broadcastId || (bMins === 0 && (b.streamId || b.streamKey || b.title))) {
        try {
          const sRow = await new Promise((resolve) => {
            if (b.broadcastId) {
              db.get(
                `SELECT stream_duration_hours, stream_duration_minutes, loop_video, video_id, audio_id, title_folder_id
                 FROM streams
                 WHERE youtube_broadcast_id = ?
                 ORDER BY id DESC LIMIT 1`,
                [b.broadcastId],
                (err, row) => resolve(row)
              );
            } else {
              db.get(
                `SELECT stream_duration_hours, stream_duration_minutes, loop_video, video_id, audio_id, title_folder_id
                 FROM streams
                 WHERE user_id = ? AND (stream_key = ? OR stream_key = ? OR title = ?) AND stream_duration_minutes > 0
                 ORDER BY id DESC LIMIT 1`,
                [req.session.userId, b.streamId || '', b.streamKey || '', b.title || ''],
                (err, row) => resolve(row)
              );
            }
          });
          if (sRow) {
            if (bMins === 0 && sRow.stream_duration_minutes > 0) {
              bMins = sRow.stream_duration_minutes;
              bHours = sRow.stream_duration_hours || Math.floor(bMins / 60);
              bMinutes = bMins % 60;
            }
            if (b.loopVideo === undefined && sRow.loop_video !== undefined) {
              bLoop = sRow.loop_video !== 0 && sRow.loop_video !== false;
            }
            if (!bVideoId && sRow.video_id) bVideoId = sRow.video_id;
            if (!bAudioId && sRow.audio_id) bAudioId = sRow.audio_id;
            if (!bTitleFolderId && sRow.title_folder_id) bTitleFolderId = sRow.title_folder_id;
          }

          if (b.broadcastId) {
            const ybsRow = await new Promise((resolve) => {
              db.get(
                `SELECT title_folder_id, audio_id, video_id
                 FROM youtube_broadcast_settings
                 WHERE broadcast_id = ?
                 ORDER BY id DESC LIMIT 1`,
                [b.broadcastId],
                (err, row) => resolve(row)
              );
            });
            if (ybsRow) {
              if (!bTitleFolderId && ybsRow.title_folder_id) bTitleFolderId = ybsRow.title_folder_id;
              if (!bAudioId && ybsRow.audio_id) bAudioId = ybsRow.audio_id;
              if (!bVideoId && ybsRow.video_id) bVideoId = ybsRow.video_id;
            }
          }
        } catch (mLookupErr) {}
      }

      // If duration is still 0 and video is present, auto-lookup duration from videos table
      if (bMins === 0 && bVideoId) {
        try {
          const vRow = await new Promise(resolve => {
            db.get(`SELECT duration FROM videos WHERE id = ?`, [bVideoId], (err, row) => resolve(row));
          });
          if (vRow && vRow.duration > 0) {
            const vSecs = Math.round(Number(vRow.duration));
            if (vSecs > 0) {
              bMins = Math.max(1, Math.round(vSecs / 60));
              bHours = Math.floor(bMins / 60);
              bMinutes = bMins % 60;
            }
          }
        } catch (_) {}
      }

      return {
        broadcastId: b.broadcastId || b.id || null,
        accountId: b.accountId ? parseInt(b.accountId) : parseInt(accountId),
        channelName: b.channelName || credentials.channelName || null,
        title: b.title,
        description: b.description || '',
        privacyStatus: b.privacyStatus || 'unlisted',
        streamId: b.streamId || null,  // Preserve stream ID
        streamKey: b.streamKey || '',
        categoryId: b.categoryId || '22',
        tags: b.tags || [],
        thumbnailPath: b.thumbnailPath || b.thumbnail_path || null,  // Preserve thumbnail path
        thumbnailFolder: (b.thumbnailFolder !== undefined && b.thumbnailFolder !== null) ? b.thumbnailFolder : finalThumbnailFolder,
        pinnedThumbnail: b.pinnedThumbnail || null,  // Preserve pinned thumbnail
        durationHours: bHours,
        durationMinutes: bMinutes,
        streamDurationMinutes: bMins,
        loopVideo: bLoop,
        videoId: bVideoId,
        audioId: bAudioId,
        titleFolderId: bTitleFolderId || null,
        scheduleType: b.scheduleType || 'once'
      };
    }));

    const topDurationMins = broadcastsWithStreamId[0]?.streamDurationMinutes || 0;
    const topDurationHours = Math.floor(topDurationMins / 60);
    const topDurationMinutes = topDurationMins % 60;
    const topLoopVideo = broadcastsWithStreamId[0]?.loopVideo !== false;

    // Resolve titleFolderId and continuation index from template broadcasts
    const multiTitleFolderId = req.body.titleFolderId || broadcastsWithStreamId[0]?.titleFolderId || null;
    let initialTitleIndex = 0;
    if (multiTitleFolderId && broadcastsWithStreamId.length > 0) {
      try {
        const existingTitles = broadcastsWithStreamId.map(b => b.title).filter(Boolean);
        initialTitleIndex = await TitleSuggestion.getContinuationIndex(req.session.userId, multiTitleFolderId, existingTitles);
        console.log(`[templates/multi] Computed initial title continuation index: ${initialTitleIndex} for folder: ${multiTitleFolderId}`);
      } catch (contErr) {
        console.warn('[templates/multi] Error computing continuation index:', contErr.message);
      }
    }

    // Resolve thumbnailFolder and continuation index from template broadcasts
    const multiThumbnailFolder = thumbnailFolder !== undefined ? thumbnailFolder : (broadcastsWithStreamId[0]?.thumbnailFolder || null);
    let initialThumbnailIndex = 0;
    if (multiThumbnailFolder && broadcastsWithStreamId.length > 0) {
      try {
        const existingThumbnails = broadcastsWithStreamId.map(b => b.thumbnailPath || b.thumbnail).filter(Boolean);
        initialThumbnailIndex = await scheduleService.getThumbnailContinuationIndex(req.session.userId, multiThumbnailFolder, existingThumbnails);
        console.log(`[templates/multi] Computed initial thumbnail continuation index: ${initialThumbnailIndex} for folder: ${multiThumbnailFolder}`);
      } catch (contErr) {
        console.warn('[templates/multi] Error computing thumbnail continuation index:', contErr.message);
      }
    }

    // Create template with broadcasts data stored as JSON
    const template = await BroadcastTemplate.create({
      user_id: req.session.userId,
      account_id: parseInt(accountId),
      channel_name: credentials.channelName || null,
      channel_id: credentials.channelId || null,
      name,
      title: broadcasts[0].title, // Use first broadcast title as main title
      description: JSON.stringify(broadcastsWithStreamId), // Store all broadcasts as JSON in description
      privacy_status: broadcasts[0].privacyStatus || 'unlisted',
      tags: broadcasts[0].tags || null,
      category_id: broadcasts[0].categoryId || '22',
      thumbnail_path: null,
      thumbnail_folder: multiThumbnailFolder,  // Save thumbnail folder for sequential selection
      thumbnail_index: initialThumbnailIndex || 0,
      pinned_thumbnail: null,
      stream_key_folder_mapping: parsedMapping,
      stream_id: broadcasts[0].streamId || null,  // Save first broadcast's stream_id
      stream_key: broadcasts[0].streamKey || broadcasts[0].streamId || null,
      title_folder_id: multiTitleFolderId,
      title_index: initialTitleIndex || 0,
      duration_hours: topDurationHours,
      duration_minutes: topDurationMinutes,
      stream_duration_minutes: topDurationMins,
      loop_video: topLoopVideo ? 1 : 0,
      video_id: broadcastsWithStreamId[0]?.videoId || null,
      audio_id: broadcastsWithStreamId[0]?.audioId || null,
      schedule_type: broadcastsWithStreamId[0]?.scheduleType || 'once',
      shuffle_daily: req.body.shuffle_daily ? 1 : 0
    });

    res.json({ success: true, template, broadcastCount: broadcasts.length });
  } catch (error) {
    console.error('Error creating multi-broadcast template:', error);
    res.status(error.message.includes('already exists') ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to create template'
    });
  }
});

// Export templates to JSON file
app.get('/api/youtube/templates/export', isAuthenticated, async (req, res) => {
  try {
    const backup = await backupService.exportTemplatesOnly(req.session.userId);
    const jsonString = backupService.formatTemplateBackupJson(backup);

    // Generate filename with timestamp
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `templates-backup-${timestamp}.json`;

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(jsonString);
  } catch (error) {
    console.error('Error exporting templates:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to export templates'
    });
  }
});

// Import templates from JSON file
app.post('/api/youtube/templates/import', isAuthenticated, uploadBackup.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded'
      });
    }

    // Parse JSON file
    let backupData;
    try {
      backupData = JSON.parse(req.file.buffer.toString('utf8'));
    } catch (parseError) {
      return res.status(400).json({
        success: false,
        error: 'Invalid JSON file'
      });
    }

    // Validate backup format
    const validation = backupService.validateTemplateBackup(backupData);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: 'Invalid backup format',
        details: validation.errors
      });
    }

    // Get account ID from request or use primary account
    let accountId = req.body.accountId;
    if (!accountId) {
      const accounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
      const primaryAccount = accounts.find(a => a.isPrimary) || accounts[0];
      if (!primaryAccount) {
        return res.status(400).json({
          success: false,
          error: 'No YouTube account connected. Please connect an account first.'
        });
      }
      accountId = primaryAccount.id;
    }

    // Import templates
    const skipDuplicates = req.body.skipDuplicates === 'true' || req.body.skipDuplicates === true;
    const result = await backupService.importTemplatesOnly(
      backupData,
      req.session.userId,
      accountId,
      { skipDuplicates }
    );

    res.json({
      success: true,
      results: result
    });
  } catch (error) {
    console.error('Error importing templates:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to import templates'
    });
  }
});

// Get thumbnail folder from template by accountId
app.get('/api/youtube/template-folder/:accountId', isAuthenticated, async (req, res) => {
  try {
    const accountId = parseInt(req.params.accountId);

    // Get all templates for user
    const templates = await BroadcastTemplate.findByUserId(req.session.userId);

    // Find template for this account (prefer recurring enabled)
    let matchingTemplate = templates.find(t => t.account_id === accountId && t.recurring_enabled);
    if (!matchingTemplate) {
      matchingTemplate = templates.find(t => t.account_id === accountId);
    }

    if (matchingTemplate) {
      let folder = matchingTemplate.thumbnail_folder;

      // If template has no folder, get first available folder
      if (!folder) {
        try {
          const thumbnailDir = path.join(__dirname, 'public', 'thumbnails');
          if (fs.existsSync(thumbnailDir)) {
            const folders = fs.readdirSync(thumbnailDir)
              .filter(f => fs.statSync(path.join(thumbnailDir, f)).isDirectory());
            if (folders.length > 0) {
              folder = folders[0];
              console.log(`[template-folder] Template has no folder, using first available: ${folder}`);
            }
          }
        } catch (e) {
          console.warn('[template-folder] Error getting folders:', e.message);
        }
      }

      console.log(`[template-folder] Found template "${matchingTemplate.name}" for account ${accountId}, folder: ${folder}`);
      res.json({
        success: true,
        folder: folder,
        templateName: matchingTemplate.name,
        templateId: matchingTemplate.id
      });
    } else {
      // No template, get first available folder
      let firstFolder = null;
      try {
        const thumbnailDir = path.join(__dirname, 'public', 'thumbnails');
        if (fs.existsSync(thumbnailDir)) {
          const folders = fs.readdirSync(thumbnailDir)
            .filter(f => fs.statSync(path.join(thumbnailDir, f)).isDirectory());
          if (folders.length > 0) {
            firstFolder = folders[0];
          }
        }
      } catch (e) {
        console.warn('[template-folder] Error getting folders:', e.message);
      }

      console.log(`[template-folder] No template found for account ${accountId}, using first folder: ${firstFolder}`);
      res.json({ success: true, folder: firstFolder });
    }
  } catch (error) {
    console.error('[template-folder] Error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get all templates for user
app.get('/api/youtube/templates', isAuthenticated, async (req, res) => {
  try {
    const templates = await BroadcastTemplate.findByUserId(req.session.userId);

    // Get all user's YouTube accounts for validation
    const userAccounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const accountMap = new Map(userAccounts.map(a => [a.id, a]));

    // Parse broadcasts from description if it's a multi-broadcast template
    // Also validate account and add account_valid flag
    for (const template of templates) {
      try {
        if (template.description && template.description.startsWith('[')) {
          template.broadcasts = JSON.parse(template.description);
          template.isMultiBroadcast = true;
        }
      } catch (e) {
        // Not a multi-broadcast template, keep description as is
      }

      // Check if the account_id is still valid
      const account = accountMap.get(template.account_id);
      template.account_valid = !!account;

      // If channel_name is missing but account exists, try to get it
      if (!template.channel_name && account) {
        template.channel_name = account.channelName;

        // If still missing, try to refresh from YouTube API (async, don't wait)
        if (!template.channel_name && account.clientId && account.refreshToken) {
          // Fire and forget - refresh in background
          YouTubeCredentials.refreshChannelInfo(account.id, youtubeService)
            .then(result => {
              if (result.success) {
                console.log(`[API] Refreshed channel name for account ${account.id}: ${result.channelName}`);
              }
            })
            .catch(err => {
              console.warn(`[API] Failed to refresh channel name for account ${account.id}:`, err.message);
            });
        }
      }

      // Final fallback to avoid showing "Unknown Channel" in UI
      if (!template.channel_name) {
        template.channel_name = template.channel_id ? `Channel ${template.channel_id}` : 'Disconnected Channel';
      }
    }

    res.json({ success: true, templates });
  } catch (error) {
    console.error('Error fetching broadcast templates:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch templates'
    });
  }
});


// Relink disconnected template account IDs to a newly connected account
app.put('/api/youtube/templates/relink-account', isAuthenticated, async (req, res) => {
  try {
    const oldAccountId = parseInt(req.body.oldAccountId);
    const newAccountId = parseInt(req.body.newAccountId);

    if (!oldAccountId || !newAccountId) {
      return res.status(400).json({
        success: false,
        error: 'oldAccountId and newAccountId are required'
      });
    }

    const newAccount = await YouTubeCredentials.findById(newAccountId);
    if (!newAccount || newAccount.userId !== req.session.userId) {
      return res.status(404).json({
        success: false,
        error: 'New account not found'
      });
    }

    const templates = await BroadcastTemplate.findByUserId(req.session.userId);
    const disconnectedTemplates = templates.filter(t => t.account_id === oldAccountId);

    let updatedCount = 0;
    for (const template of disconnectedTemplates) {
      await BroadcastTemplate.update(template.id, { account_id: newAccountId });
      updatedCount++;
    }

    res.json({
      success: true,
      updatedCount,
      message: `${updatedCount} template(s) relinked to the new account`
    });
  } catch (error) {
    console.error('[templates/relink-account] Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to relink template account'
    });
  }
});


// Get all templates with recurring enabled (must be before :id route)
app.get('/api/youtube/templates/recurring', isAuthenticated, async (req, res) => {
  try {
    const templates = await BroadcastTemplate.findWithRecurringEnabled();

    // Filter to only user's templates
    const userTemplates = templates.filter(t => t.user_id === req.session.userId);

    res.json({
      success: true,
      templates: userTemplates.map(t => ({
        id: t.id,
        name: t.name,
        title: t.title,
        channel_name: t.channel_name,
        recurring_pattern: t.recurring_pattern,
        recurring_time: t.recurring_time,
        recurring_days: t.recurring_days,
        next_run_at: t.next_run_at,
        last_run_at: t.last_run_at
      }))
    });
  } catch (error) {
    console.error('Error getting recurring templates:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get recurring templates'
    });
  }
});

// Get template by ID
app.get('/api/youtube/templates/:id', isAuthenticated, async (req, res) => {
  try {
    const template = await BroadcastTemplate.findById(req.params.id);

    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }

    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    // Parse broadcasts from description if it's a multi-broadcast template
    try {
      if (template.description && typeof template.description === 'string' && template.description.trim().startsWith('[')) {
        const parsedBroadcasts = JSON.parse(template.description);
        if (Array.isArray(parsedBroadcasts) && parsedBroadcasts.length > 0 && typeof parsedBroadcasts[0] === 'object' && parsedBroadcasts[0] !== null && ('title' in parsedBroadcasts[0] || 'streamKey' in parsedBroadcasts[0] || 'streamId' in parsedBroadcasts[0])) {
          template.broadcasts = parsedBroadcasts;
          template.isMultiBroadcast = true;
        }
      }
    } catch (e) {
      // Not a multi-broadcast template, keep description as is
    }

    // Validate account and get user's accounts for fallback selection
    const userAccounts = await YouTubeCredentials.findAllByUserId(req.session.userId);
    const account = userAccounts.find(a => a.id === template.account_id);
    template.account_valid = !!account;

    // If channel_name is missing but account exists, use account's channel name
    if (!template.channel_name && account) {
      template.channel_name = account.channelName;
    }

    // Final fallback to avoid showing "Unknown Channel" in UI
    if (!template.channel_name) {
      template.channel_name = template.channel_id ? `Channel ${template.channel_id}` : 'Disconnected Channel';
    }

    // Always include available accounts so user can manually pick the correct connected channel
    if (userAccounts.length > 0) {
      template.available_accounts = userAccounts.map(a => ({
        id: a.id,
        channelName: a.channelName,
        channelId: a.channelId,
        isPrimary: a.isPrimary
      }));
    }

    res.json({ success: true, template });
  } catch (error) {
    console.error('Error fetching broadcast template:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch template'
    });
  }
});

// Update template
app.put('/api/youtube/templates/:id', isAuthenticated, async (req, res) => {
  try {
    const template = await BroadcastTemplate.findById(req.params.id);

    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }

    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    const {
      name, title, description, privacyStatus, tags, categoryId,
      thumbnailPath, thumbnailFolder, pinnedThumbnail, thumbnailIndex, streamKeyFolderMapping,
      streamId, streamKey, accountId, titleIndex, pinnedTitleId, titleFolderId,
      // Recurring schedule fields
      recurringEnabled, recurringPattern, recurringTime, recurringDays,
      // Media & stream settings
      durationHours, durationMinutes, streamDurationMinutes, loopVideo, videoId, audioId, scheduleType
    } = req.body;

    // Support both camelCase and snake_case payloads
    const effThumbPath = thumbnailPath !== undefined ? thumbnailPath : req.body.thumbnail_path;
    const effThumbFolder = thumbnailFolder !== undefined ? thumbnailFolder : req.body.thumbnail_folder;
    const effPinnedThumb = pinnedThumbnail !== undefined ? pinnedThumbnail : req.body.pinned_thumbnail;
    const effStreamId = streamId !== undefined ? streamId : req.body.stream_id;
    const effStreamKey = streamKey !== undefined ? streamKey : req.body.stream_key;
    const effDurHours = durationHours !== undefined ? durationHours : req.body.duration_hours;
    const effDurMins = durationMinutes !== undefined ? durationMinutes : req.body.duration_minutes;
    const effTotalDurMins = streamDurationMinutes !== undefined ? streamDurationMinutes : req.body.stream_duration_minutes;
    const effLoopVideo = loopVideo !== undefined ? loopVideo : req.body.loop_video;
    const effVideoId = videoId !== undefined ? videoId : req.body.video_id;
    const effAudioId = audioId !== undefined ? audioId : req.body.audio_id;

    console.log('[update-template] Received thumbnailFolder:', effThumbFolder);
    console.log('[update-template] Received pinnedThumbnail:', effPinnedThumb);
    console.log('[update-template] Received streamKeyFolderMapping:', streamKeyFolderMapping);
    console.log('[update-template] Received titleFolderId:', titleFolderId);

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (title !== undefined) updateData.title = title;
    if (description && typeof description === 'string' && description.trim().startsWith('[')) {
      // Explicit updated multi-broadcast array sent from client (e.g. Recreate modal auto-save)
      try {
        const incomingList = JSON.parse(description);
        if (Array.isArray(incomingList)) {
          updateData.description = JSON.stringify(incomingList);
        }
      } catch (e) {
        updateData.description = description;
      }
    } else if (template.description && template.description.startsWith('[')) {
      // Preserve and sync multi-broadcast template array with updated title/privacy/folder/duration/media
      try {
        const list = JSON.parse(template.description);
        if (Array.isArray(list) && list.length > 0) {
          if (title !== undefined) list[0].title = title;
          if (privacyStatus !== undefined) list.forEach(b => { b.privacyStatus = privacyStatus; });
          if (effThumbFolder !== undefined) list.forEach(b => { b.thumbnailFolder = effThumbFolder; });
          if (effPinnedThumb !== undefined) list[0].pinnedThumbnail = effPinnedThumb;
          if (effThumbPath !== undefined) list[0].thumbnailPath = effThumbPath;
          if (effDurHours !== undefined) list[0].durationHours = parseInt(effDurHours) || 0;
          if (effDurMins !== undefined) list[0].durationMinutes = parseInt(effDurMins) || 0;
          if (effTotalDurMins !== undefined) list[0].streamDurationMinutes = parseInt(effTotalDurMins) || 0;
          if (effLoopVideo !== undefined) list[0].loopVideo = (effLoopVideo === 'true' || effLoopVideo === true || effLoopVideo === 1 || effLoopVideo === '1');
          if (effVideoId !== undefined) list[0].videoId = effVideoId || null;
          if (effAudioId !== undefined) list[0].audioId = effAudioId || null;
          if (description && !description.startsWith('[')) {
            list[0].description = description;
          }
          updateData.description = JSON.stringify(list);
        }
      } catch (e) {
        if (description !== undefined) updateData.description = description;
      }
    } else if (description !== undefined) {
      updateData.description = description;
    }
    if (privacyStatus !== undefined) updateData.privacy_status = privacyStatus;
    if (tags !== undefined) updateData.tags = tags;
    if (categoryId !== undefined) updateData.category_id = categoryId;
    if (effThumbPath !== undefined) updateData.thumbnail_path = effThumbPath;
    if (effThumbFolder !== undefined) updateData.thumbnail_folder = effThumbFolder;
    if (thumbnailIndex !== undefined || req.body.thumbnail_index !== undefined) {
      updateData.thumbnail_index = parseInt(thumbnailIndex !== undefined ? thumbnailIndex : req.body.thumbnail_index) || 0;
    }
    if (effPinnedThumb !== undefined) updateData.pinned_thumbnail = effPinnedThumb;
    if (streamKeyFolderMapping !== undefined) {
      // Parse if string, otherwise use as-is
      if (typeof streamKeyFolderMapping === 'string') {
        try {
          updateData.stream_key_folder_mapping = JSON.parse(streamKeyFolderMapping);
        } catch (e) {
          updateData.stream_key_folder_mapping = streamKeyFolderMapping;
        }
      } else {
        updateData.stream_key_folder_mapping = streamKeyFolderMapping;
      }
    }
    if (effStreamId !== undefined) updateData.stream_id = effStreamId;
    if (effStreamKey !== undefined) updateData.stream_key = (effStreamKey || '').trim() || null;
    if (effVideoId !== undefined) updateData.video_id = effVideoId || null;
    if (effAudioId !== undefined) updateData.audio_id = effAudioId || null;
    if (scheduleType !== undefined) updateData.schedule_type = scheduleType;
    if (effDurHours !== undefined) updateData.duration_hours = parseInt(effDurHours) || 0;
    if (effDurMins !== undefined) updateData.duration_minutes = parseInt(effDurMins) || 0;
    if (effTotalDurMins !== undefined) updateData.stream_duration_minutes = parseInt(effTotalDurMins) || 0;
    if (effLoopVideo !== undefined) updateData.loop_video = (effLoopVideo === 'true' || effLoopVideo === true || effLoopVideo === 1 || effLoopVideo === '1') ? 1 : 0;
    if (recurringTime !== undefined) updateData.recurring_time = recurringTime;
    if (accountId !== undefined) {
      const parsedAccountId = parseInt(accountId);
      const targetAccount = await YouTubeCredentials.findById(parsedAccountId);
      if (!targetAccount || targetAccount.userId !== req.session.userId) {
        return res.status(404).json({ success: false, error: 'Account not found' });
      }
      updateData.account_id = parsedAccountId;
      updateData.channel_name = targetAccount.channelName || null;
      updateData.channel_id = targetAccount.channelId || null;
    }
    if (titleIndex !== undefined) updateData.title_index = titleIndex;
    if (pinnedTitleId !== undefined) updateData.pinned_title_id = pinnedTitleId;
    if (titleFolderId !== undefined) updateData.title_folder_id = titleFolderId;

    if (req.body.alteredContent !== undefined || req.body.altered_content !== undefined) {
      const isAltered = req.body.alteredContent === 'true' || req.body.alteredContent === true || req.body.altered_content === 1 || req.body.altered_content === '1' || req.body.altered_content === true;
      updateData.altered_content = isAltered ? 1 : 0;
    }
    if (req.body.dualStream !== undefined || req.body.dual_stream !== undefined) {
      const isDual = req.body.dualStream === 'true' || req.body.dualStream === true || req.body.dual_stream === 1 || req.body.dual_stream === '1' || req.body.dual_stream === true;
      updateData.dual_stream = isDual ? 1 : 0;
    }
    if (req.body.verticalStreamKey !== undefined || req.body.vertical_stream_key !== undefined || req.body.backupRtmpUrl !== undefined) {
      const vKey = (req.body.verticalStreamKey || req.body.vertical_stream_key || req.body.backupRtmpUrl || '').trim();
      updateData.vertical_stream_key = vKey || null;
    }

    // Handle recurring schedule fields
    if (recurringEnabled !== undefined) {
      updateData.recurring_enabled = !!recurringEnabled;

      if (recurringEnabled) {
        const { validateRecurringConfig, calculateNextRun, formatNextRunAt } = require('./utils/recurringUtils');

        // Normalize recurring_days
        const normalizedDays = Array.isArray(recurringDays) ? recurringDays : null;

        const validation = validateRecurringConfig({
          recurring_enabled: recurringEnabled,
          recurring_pattern: recurringPattern,
          recurring_time: recurringTime,
          recurring_days: normalizedDays
        });

        if (!validation.valid) {
          return res.status(400).json({
            success: false,
            error: validation.errors.join(', ')
          });
        }

        updateData.recurring_pattern = recurringPattern;
        updateData.recurring_time = recurringTime;
        updateData.recurring_days = normalizedDays;

        // Calculate next run time
        const nextRun = calculateNextRun({
          recurring_pattern: recurringPattern,
          recurring_time: recurringTime,
          recurring_days: normalizedDays
        });
        if (nextRun) {
          updateData.next_run_at = formatNextRunAt(nextRun);
        }
      } else {
        // Disable recurring - clear related fields
        updateData.recurring_pattern = null;
        updateData.recurring_time = null;
        updateData.recurring_days = null;
        updateData.next_run_at = null;
      }
    }

    const result = await BroadcastTemplate.update(req.params.id, updateData);

    console.log('[update-template] Updated template:', req.params.id, 'recurring_enabled:', updateData.recurring_enabled, 'next_run_at:', updateData.next_run_at);

    // Sync with scheduleService
    try {
      await scheduleService.reloadTemplate(req.params.id);
    } catch (reloadErr) {
      console.warn('[update-template] Failed to reload in scheduleService:', reloadErr.message);
    }

    res.json({ success: true, template: result });
  } catch (error) {
    console.error('Error updating broadcast template:', error);
    res.status(error.message.includes('already exists') ? 400 : 500).json({
      success: false,
      error: error.message || 'Failed to update template'
    });
  }
});

// Delete template
app.delete('/api/youtube/templates/:id', isAuthenticated, async (req, res) => {
  try {
    const result = await BroadcastTemplate.delete(req.params.id, req.session.userId);

    if (!result.deleted) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }

    try {
      scheduleService.cancelJob(req.params.id);
    } catch (cancelErr) {}

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting broadcast template:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to delete template'
    });
  }
});

// Duplicate / Copy YouTube Template
app.post('/api/youtube/templates/:id/duplicate', isAuthenticated, async (req, res) => {
  try {
    const duplicated = await BroadcastTemplate.duplicate(req.params.id, req.session.userId);
    res.json({
      success: true,
      template: duplicated,
      message: `Template "${duplicated.name}" berhasil diduplikasi!`
    });
  } catch (error) {
    console.error('Error duplicating template:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Gagal menduplikasi template'
    });
  }
});

// Update recurring configuration for a template
app.put('/api/youtube/templates/:id/recurring', isAuthenticated, async (req, res) => {
  try {
    const { recurring_enabled, recurring_pattern, recurring_time, recurring_days, shuffle_daily } = req.body;

    // Get template first to verify ownership
    const template = await BroadcastTemplate.findById(req.params.id);
    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }
    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    // Prepare update data
    const updateData = {
      recurring_enabled: !!recurring_enabled
    };

    if (shuffle_daily !== undefined) {
      updateData.shuffle_daily = shuffle_daily ? 1 : 0;
    }

    if (recurring_enabled) {
      const { validateRecurringConfig, calculateNextRun, formatNextRunAt } = require('./utils/recurringUtils');

      // Normalize recurring_days
      const normalizedDays = Array.isArray(recurring_days) ? recurring_days : null;

      const validation = validateRecurringConfig({
        recurring_enabled,
        recurring_pattern,
        recurring_time,
        recurring_days: normalizedDays
      });

      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: validation.errors.join(', ')
        });
      }

      updateData.recurring_pattern = recurring_pattern;
      updateData.recurring_time = recurring_time;
      updateData.recurring_days = normalizedDays;
      // CRITICAL: Reset last_run_at on reschedule so previous execution history does not block new schedules
      updateData.last_run_at = null;

      // Calculate next run time
      const nextRun = calculateNextRun({
        recurring_pattern,
        recurring_time,
        recurring_days: normalizedDays
      });
      if (nextRun) {
        updateData.next_run_at = formatNextRunAt(nextRun);
      }
    } else {
      updateData.recurring_pattern = null;
      updateData.recurring_time = null;
      updateData.recurring_days = null;
      updateData.next_run_at = null;
      updateData.last_run_at = null;
    }

    const updatedTemplate = await BroadcastTemplate.update(req.params.id, updateData);

    try {
      await scheduleService.reloadTemplate(req.params.id);
    } catch (rErr) {
      console.warn('[recurring] Error reloading template in scheduleService:', rErr.message);
    }

    res.json({ success: true, template: updatedTemplate });
  } catch (error) {
    console.error('Error updating template recurring:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update recurring configuration'
    });
  }
});

// Toggle recurring on/off for a template
app.post('/api/youtube/templates/:id/recurring/toggle', isAuthenticated, async (req, res) => {
  try {
    const { enabled } = req.body;

    // Get template first to verify ownership and get config
    const template = await BroadcastTemplate.findById(req.params.id);
    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }
    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    // If enabling, validate that recurring config exists
    if (enabled) {
      if (!template.recurring_pattern || !template.recurring_time) {
        return res.status(400).json({
          success: false,
          error: 'Cannot enable recurring: pattern and time must be configured first'
        });
      }
      if (template.recurring_pattern === 'weekly' && (!template.recurring_days || template.recurring_days.length === 0)) {
        return res.status(400).json({
          success: false,
          error: 'Cannot enable recurring: weekly pattern requires days to be selected'
        });
      }
    }

    // Calculate next_run_at if enabling
    let next_run_at = null;
    if (enabled) {
      const { calculateNextRun, formatNextRunAt } = require('./utils/recurringUtils');
      const nextRun = calculateNextRun({
        recurring_pattern: template.recurring_pattern,
        recurring_time: template.recurring_time,
        recurring_days: template.recurring_days
      });
      next_run_at = formatNextRunAt(nextRun);
      // Reset last_run_at so previous runs don't block newly enabled schedule
      await BroadcastTemplate.update(req.params.id, { last_run_at: null });
    }

    // Toggle recurring
    const result = await BroadcastTemplate.toggleRecurring(req.params.id, enabled, next_run_at);

    try {
      await scheduleService.reloadTemplate(req.params.id);
    } catch (rErr) {
      console.warn('[recurring-toggle] Error reloading template in scheduleService:', rErr.message);
    }

    res.json({
      success: true,
      recurring_enabled: enabled,
      next_run_at: next_run_at
    });
  } catch (error) {
    console.error('Error toggling template recurring:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to toggle recurring'
    });
  }
});

// Create broadcast from template
app.post('/api/youtube/templates/:id/create-broadcast', isAuthenticated, async (req, res) => {
  try {
    const { scheduledStartTime } = req.body;

    if (!scheduledStartTime) {
      return res.status(400).json({
        success: false,
        error: 'Scheduled start time is required'
      });
    }

    // Get template
    const template = await BroadcastTemplate.findById(req.params.id);
    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }
    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    console.log('[create-broadcast-from-template] Template:', {
      id: template.id,
      name: template.name,
      stream_id: template.stream_id
    });

    // Get YouTube credentials
    const credentials = await YouTubeCredentials.findById(template.account_id);
    if (!credentials) {
      return res.status(400).json({
        success: false,
        error: 'YouTube account not found'
      });
    }

    // Get access token
    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    if (template.stream_id || template.stream_key) {
      const accountStreams = await youtubeService.listStreams(accessToken);
      const hasMatchingStream = accountStreams.some(stream =>
        (template.stream_id && (String(stream.id) === String(template.stream_id) || String(stream.streamKey) === String(template.stream_id))) ||
        (template.stream_key && (String(stream.streamKey) === String(template.stream_key) || String(stream.id) === String(template.stream_key)))
      );

      if (!hasMatchingStream) {
        return res.status(400).json({
          success: false,
          error: 'Saved stream key for this template is not available in selected account. Please reconnect the original account or select a valid stream key.'
        });
      }
    }

    console.log('[create-broadcast-from-template] Using streamId:', template.stream_id, 'streamKey:', template.stream_key ? '***' : 'none');

    // Check if template is intended for unlimited duration
    const isTemplateUnlimited = !template.stream_duration_minutes || template.stream_duration_minutes <= 0 || template.is_unlimited;
    const templateAutoStop = !isTemplateUnlimited && (template.enable_auto_stop === 1 || template.enable_auto_stop === true || template.enable_auto_stop === '1' || template.enable_auto_stop === 'true');

    // Create broadcast on YouTube
    const cleanDescription = (template.description && !template.description.startsWith('[')) ? template.description : '';
    const broadcast = await youtubeService.createBroadcast(accessToken, {
      title: template.title,
      description: cleanDescription,
      scheduledStartTime: new Date(scheduledStartTime).toISOString(),
      privacyStatus: template.privacy_status || 'unlisted',
      tags: template.tags || [],
      categoryId: template.category_id || '22',
      streamId: template.stream_id || null,
      streamKey: template.stream_key || null,
      dualStream: !!template.dual_stream,
      alteredContent: !!template.altered_content,
      enableDvr: template.enable_dvr !== false,
      // IMPORTANT: Always enable auto-start when creating from template
      // This ensures YouTube broadcast starts automatically when stream begins
      enableAutoStart: true,
      enableAutoStop: templateAutoStop
    });

    const broadcastId = broadcast.id || broadcast.broadcastId;

    // Save broadcast settings for auto-start sync
    try {
      await YouTubeBroadcastSettings.upsert({
        broadcastId: broadcastId,
        userId: req.session.userId,
        accountId: template.account_id || null,
        enableAutoStart: true,
        enableAutoStop: templateAutoStop,
        unlistReplayOnEnd: true,
        originalPrivacyStatus: template.privacy_status || 'unlisted',
        thumbnailFolder: template.thumbnail_folder !== undefined ? template.thumbnail_folder : null,
        templateId: template.id,
        dualStream: !!template.dual_stream,
        alteredContent: !!template.altered_content,
        enableDvr: template.enable_dvr !== false
      });
    } catch (settingsErr) {
      console.error('[create-broadcast-from-template] Error saving broadcast settings:', settingsErr.message);
    }

    // Also create Stream record to preserve duration, loop_video, and stream settings
    try {
      const templateDuration = template.stream_duration_minutes || (template.duration_hours * 60 + (template.duration_minutes || 0)) || null;
      await Stream.create({
        title: broadcast.title,
        video_id: template.video_id || null,
        audio_id: template.audio_id || null,
        rtmp_url: broadcast.rtmpUrl || 'rtmp://a.rtmp.youtube.com/live2',
        stream_key: broadcast.streamKey || template.stream_key || '',
        platform: 'YouTube',
        platform_icon: 'ti-brand-youtube',
        loop_video: template.loop_video !== false,
        stream_duration_hours: template.duration_hours || (templateDuration ? Math.floor(templateDuration / 60) : 0),
        stream_duration_minutes: templateDuration,
        duration: templateDuration,
        schedule_type: template.schedule_type || 'once',
        schedule_time: new Date(scheduledStartTime).toISOString(),
        user_id: req.session.userId,
        template_id: template.id ? String(template.id) : null,
        youtube_broadcast_id: broadcastId,
        youtube_account_id: template.account_id || null,
        dual_stream: !!template.dual_stream,
        altered_content: !!template.altered_content,
        vertical_stream_key: template.vertical_stream_key || null,
        status: 'scheduled'
      });
    } catch (streamErr) {
      console.error('[create-broadcast-from-template] Error creating stream record:', streamErr.message);
    }

    console.log('[create-broadcast-from-template] Created broadcast with streamKey:', broadcast.streamKey, 'id:', broadcastId);

    // Upload thumbnail if template has one
    if (template.thumbnail_path) {
      try {
        const thumbnailBuffer = fs.readFileSync(path.join(__dirname, 'public', template.thumbnail_path));
        await youtubeService.uploadThumbnail(accessToken, broadcastId, thumbnailBuffer);
      } catch (thumbError) {
        console.error('Error uploading thumbnail:', thumbError);
        // Continue without thumbnail
      }
    }

    invalidateBroadcastsCache(req.session.userId);

    res.json({
      success: true,
      broadcast: {
        id: broadcastId,
        broadcastId: broadcastId,
        title: broadcast.title,
        scheduledStartTime: broadcast.scheduledStartTime,
        streamKey: broadcast.streamKey
      }
    });
  } catch (error) {
    console.error('Error creating broadcast from template:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to create broadcast'
    });
  }
});

// Bulk create broadcasts from template
app.post('/api/youtube/templates/:id/bulk-create', isAuthenticated, async (req, res) => {
  try {
    const { schedules } = req.body;

    if (!schedules || !Array.isArray(schedules) || schedules.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'At least one schedule is required'
      });
    }

    // Get template
    const template = await BroadcastTemplate.findById(req.params.id);
    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }
    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    // Get YouTube credentials
    const credentials = await YouTubeCredentials.findById(template.account_id);
    if (!credentials) {
      return res.status(400).json({
        success: false,
        error: 'YouTube account not found'
      });
    }

    // Get access token
    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    if (template.stream_id || template.stream_key) {
      const accountStreams = await youtubeService.listStreams(accessToken);
      const hasMatchingStream = accountStreams.some(stream =>
        (template.stream_id && (String(stream.id) === String(template.stream_id) || String(stream.streamKey) === String(template.stream_id))) ||
        (template.stream_key && (String(stream.streamKey) === String(template.stream_key) || String(stream.id) === String(template.stream_key)))
      );

      if (!hasMatchingStream) {
        return res.status(400).json({
          success: false,
          error: 'Saved stream key for this template is not available in selected account. Please reconnect the original account or select a valid stream key.'
        });
      }
    }

    const results = {
      total: schedules.length,
      success: 0,
      failed: 0,
      broadcasts: [],
      errors: []
    };

    // Create broadcasts for each schedule
    for (const schedule of schedules) {
      try {
        const cleanDescription = (template.description && !template.description.startsWith('[')) ? template.description : '';
        // Check if template is intended for unlimited duration
        const isTemplateUnlimited = !template.stream_duration_minutes || template.stream_duration_minutes <= 0 || template.is_unlimited;
        const bulkTemplateAutoStop = !isTemplateUnlimited && (template.enable_auto_stop === 1 || template.enable_auto_stop === true || template.enable_auto_stop === '1' || template.enable_auto_stop === 'true');

        const broadcast = await youtubeService.createBroadcast(accessToken, {
          title: template.title,
          description: cleanDescription,
          scheduledStartTime: new Date(schedule).toISOString(),
          privacyStatus: template.privacy_status || 'unlisted',
          tags: template.tags || [],
          categoryId: template.category_id || '22',
          streamId: template.stream_id || null,
          streamKey: template.stream_key || null,
          dualStream: !!template.dual_stream,
          alteredContent: !!template.altered_content,
          enableDvr: template.enable_dvr !== false,
          // IMPORTANT: Always enable auto-start when creating from template
          // This ensures YouTube broadcast starts automatically when stream begins
          enableAutoStart: true,
          enableAutoStop: bulkTemplateAutoStop
        });

        const bulkBroadcastId = broadcast.id || broadcast.broadcastId;

        // Save broadcast settings for auto-start sync
        try {
          await YouTubeBroadcastSettings.upsert({
            broadcastId: bulkBroadcastId,
            userId: req.session.userId,
            accountId: template.account_id || null,
            enableAutoStart: true,
            enableAutoStop: bulkTemplateAutoStop,
            unlistReplayOnEnd: true,
            originalPrivacyStatus: template.privacy_status || 'unlisted',
            thumbnailFolder: template.thumbnail_folder !== undefined ? template.thumbnail_folder : null,
            templateId: template.id,
            dualStream: !!template.dual_stream,
            alteredContent: !!template.altered_content,
            enableDvr: template.enable_dvr !== false
          });
        } catch (settingsErr) {
          console.error('[bulk-create] Error saving broadcast settings:', settingsErr.message);
        }

        // Upload thumbnail if template has one
        if (template.thumbnail_path) {
          try {
            const thumbnailBuffer = fs.readFileSync(path.join(__dirname, 'public', template.thumbnail_path));
            await youtubeService.uploadThumbnail(accessToken, bulkBroadcastId, thumbnailBuffer);
          } catch (thumbError) {
            console.error('Error uploading thumbnail for bulk create:', thumbError);
          }
        }

        // Also create Stream record to preserve duration, loop_video, and stream settings
        try {
          const templateDuration = template.stream_duration_minutes || (template.duration_hours * 60 + (template.duration_minutes || 0)) || null;
          await Stream.create({
            title: broadcast.title,
            video_id: template.video_id || null,
            audio_id: template.audio_id || null,
            rtmp_url: broadcast.rtmpUrl || 'rtmp://a.rtmp.youtube.com/live2',
            stream_key: broadcast.streamKey || template.stream_key || '',
            platform: 'YouTube',
            platform_icon: 'ti-brand-youtube',
            loop_video: template.loop_video !== false,
            stream_duration_hours: template.duration_hours || (templateDuration ? Math.floor(templateDuration / 60) : 0),
            stream_duration_minutes: templateDuration,
            duration: templateDuration,
            schedule_type: template.schedule_type || 'once',
            schedule_time: new Date(schedule).toISOString(),
            user_id: req.session.userId,
            template_id: template.id ? String(template.id) : null,
            youtube_broadcast_id: bulkBroadcastId,
            youtube_account_id: template.account_id || null,
            dual_stream: !!template.dual_stream,
            altered_content: !!template.altered_content,
            vertical_stream_key: template.vertical_stream_key || null,
            status: 'scheduled'
          });
        } catch (streamErr) {
          console.error('[bulk-create] Error creating stream record:', streamErr.message);
        }

        results.success++;
        results.broadcasts.push({
          id: broadcast.broadcastId,
          title: broadcast.title,
          scheduledStartTime: broadcast.scheduledStartTime,
          streamKey: broadcast.streamKey
        });
      } catch (error) {
        results.failed++;
        results.errors.push({
          schedule,
          error: error.message
        });
      }
    }

    invalidateBroadcastsCache(req.session.userId);

    // Return 207 Multi-Status if there were partial failures
    const statusCode = results.failed > 0 && results.success > 0 ? 207 :
      results.failed === results.total ? 500 : 200;

    res.status(statusCode).json({
      success: results.failed === 0,
      ...results
    });
  } catch (error) {
    console.error('Error bulk creating broadcasts:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to bulk create broadcasts'
    });
  }
});

// ============================================
// RECURRING BROADCAST SCHEDULES API
// ============================================
const RecurringSchedule = require('./models/RecurringSchedule');
// scheduleService already imported at top of file

// Get all recurring schedules for user
app.get('/api/recurring-schedules', isAuthenticated, async (req, res) => {
  try {
    const schedules = await RecurringSchedule.findByUserId(req.session.userId);
    res.json({ success: true, schedules });
  } catch (error) {
    console.error('Error fetching recurring schedules:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch schedules' });
  }
});

// Create recurring schedule
app.post('/api/recurring-schedules', isAuthenticated, async (req, res) => {
  try {
    const { name, pattern, schedule_time, days_of_week, template_id, title_template, description, privacy_status, tags, account_id } = req.body;

    // Validate required fields
    if (!name || !pattern || !schedule_time || !account_id) {
      return res.status(400).json({ success: false, error: 'Missing required fields' });
    }

    // Must have either template_id or title_template
    if (!template_id && !title_template) {
      return res.status(400).json({ success: false, error: 'Please select a template or provide a title template' });
    }

    // Validate weekly schedule has days
    if (pattern === 'weekly') {
      const days = Array.isArray(days_of_week) ? days_of_week : [];
      if (days.length === 0) {
        return res.status(400).json({ success: false, error: 'Weekly schedule requires at least one day selected' });
      }
    }

    const schedule = await RecurringSchedule.create({
      user_id: req.session.userId,
      account_id,
      name,
      pattern,
      schedule_time,
      days_of_week: Array.isArray(days_of_week) ? JSON.stringify(days_of_week) : days_of_week,
      template_id: template_id || null,
      title_template: title_template || null,
      description,
      privacy_status: privacy_status || 'unlisted',
      tags: Array.isArray(tags) ? JSON.stringify(tags) : tags
    });

    // Schedule the job
    await scheduleService.scheduleJob(schedule);

    res.json({ success: true, schedule });
  } catch (error) {
    console.error('Error creating recurring schedule:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to create schedule' });
  }
});

// Get single recurring schedule
app.get('/api/recurring-schedules/:id', isAuthenticated, async (req, res) => {
  try {
    const schedule = await RecurringSchedule.findById(req.params.id);
    if (!schedule || schedule.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Schedule not found' });
    }
    res.json({ success: true, schedule });
  } catch (error) {
    console.error('Error fetching recurring schedule:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch schedule' });
  }
});

// Update recurring schedule
app.put('/api/recurring-schedules/:id', isAuthenticated, async (req, res) => {
  try {
    const schedule = await RecurringSchedule.findById(req.params.id);
    if (!schedule || schedule.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Schedule not found' });
    }

    const { name, pattern, schedule_time, days_of_week, template_id, title_template, description, privacy_status, tags, account_id } = req.body;

    // Validate weekly schedule has days
    if (pattern === 'weekly') {
      const days = Array.isArray(days_of_week) ? days_of_week : [];
      if (days.length === 0) {
        return res.status(400).json({ success: false, error: 'Weekly schedule requires at least one day selected' });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (pattern !== undefined) updateData.pattern = pattern;
    if (schedule_time !== undefined) updateData.schedule_time = schedule_time;
    if (days_of_week !== undefined) updateData.days_of_week = Array.isArray(days_of_week) ? days_of_week : JSON.parse(days_of_week || '[]');
    if (template_id !== undefined) updateData.template_id = template_id;
    if (title_template !== undefined) updateData.title_template = title_template;
    if (description !== undefined) updateData.description = description;
    if (privacy_status !== undefined) updateData.privacy_status = privacy_status;
    if (tags !== undefined) updateData.tags = Array.isArray(tags) ? tags : JSON.parse(tags || '[]');
    if (account_id !== undefined) updateData.account_id = account_id;

    await RecurringSchedule.update(req.params.id, updateData);

    // Reload the schedule job
    await scheduleService.reloadSchedule(req.params.id);

    const updated = await RecurringSchedule.findById(req.params.id);
    res.json({ success: true, schedule: updated });
  } catch (error) {
    console.error('Error updating recurring schedule:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to update schedule' });
  }
});

// Delete recurring schedule
app.delete('/api/recurring-schedules/:id', isAuthenticated, async (req, res) => {
  try {
    const result = await RecurringSchedule.delete(req.params.id, req.session.userId);
    if (!result.deleted) {
      return res.status(404).json({ success: false, error: 'Schedule not found' });
    }

    // Cancel the job
    scheduleService.cancelJob(req.params.id);

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting recurring schedule:', error);
    res.status(500).json({ success: false, error: 'Failed to delete schedule' });
  }
});

// Toggle recurring schedule active status
app.post('/api/recurring-schedules/:id/toggle', isAuthenticated, async (req, res) => {
  try {
    const schedule = await RecurringSchedule.findById(req.params.id);
    if (!schedule || schedule.user_id !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Schedule not found' });
    }

    const newStatus = !schedule.is_active;
    await RecurringSchedule.toggleActive(req.params.id, newStatus);

    // Reload or cancel the job based on new status
    if (newStatus) {
      await scheduleService.reloadSchedule(req.params.id);
    } else {
      scheduleService.cancelJob(req.params.id);
    }

    res.json({ success: true, is_active: newStatus });
  } catch (error) {
    console.error('Error toggling recurring schedule:', error);
    res.status(500).json({ success: false, error: 'Failed to toggle schedule' });
  }
});

// Run recurring schedule now (manual trigger)
app.post('/api/recurring-schedules/:id/run-now', isAuthenticated, async (req, res) => {
  try {
    const schedules = await RecurringSchedule.findActiveSchedules();
    const schedule = schedules.find(s => s.id === req.params.id && s.user_id === req.session.userId);

    if (!schedule) {
      return res.status(404).json({ success: false, error: 'Schedule not found or not active' });
    }

    console.log(`[API] Manual trigger for schedule: ${schedule.name}`);
    const result = await scheduleService.executeSchedule(schedule);

    res.json({
      success: true,
      message: 'Broadcast created successfully',
      broadcastId: result.broadcastId
    });
  } catch (error) {
    console.error('Error running schedule manually:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to run schedule' });
  }
});

// Manual trigger for template recurring schedule
app.post('/api/youtube/templates/:id/run-now', isAuthenticated, async (req, res) => {
  try {
    const template = await BroadcastTemplate.findById(req.params.id);

    if (!template) {
      return res.status(404).json({ success: false, error: 'Template not found' });
    }

    if (template.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Access denied' });
    }

    // Get credentials
    const credentials = await YouTubeCredentials.findById(template.account_id);
    if (!credentials) {
      return res.status(400).json({ success: false, error: 'YouTube account not found' });
    }

    // Merge credentials into template object
    const templateWithCreds = {
      ...template,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      refresh_token: credentials.refreshToken
    };

    console.log(`[API] Manual trigger for template: ${template.name}`);
    const result = await scheduleService.executeTemplate(templateWithCreds, 0, null, { isManual: true });
    invalidateBroadcastsCache(req.session.userId);

    if (result && result.error) {
      return res.status(400).json({
        success: false,
        error: result.error === 'ALREADY_EXECUTING' ? 'Template is currently already executing' :
               result.error === 'RECENTLY_EXECUTED' ? `Template was executed recently (${result.minutesAgo} mins ago)` :
               result.error,
        results: result
      });
    }

    res.json({
      success: true,
      message: 'Broadcast(s) created successfully',
      results: result
    });
  } catch (error) {
    console.error('Error running template manually:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to run template' });
  }
});

// Debug: Force check all schedules now
app.post('/api/youtube/schedules/check-now', isAuthenticated, async (req, res) => {
  try {
    console.log(`[API] Manual schedule check triggered by user`);
    await scheduleService.checkSchedules();
    res.json({ success: true, message: 'Schedule check completed' });
  } catch (error) {
    console.error('Error checking schedules:', error);
    res.status(500).json({ success: false, error: error.message || 'Failed to check schedules' });
  }
});

// Debug: Get schedule service status
app.get('/api/youtube/schedules/status', isAuthenticated, async (req, res) => {
  try {
    const templates = await BroadcastTemplate.findWithRecurringEnabled();
    const { getWIBTime } = require('./utils/recurringUtils');
    const now = new Date();
    const wibTime = getWIBTime(now);

    res.json({
      success: true,
      currentTime: {
        utc: now.toISOString(),
        wib: `${String(wibTime.hours).padStart(2, '0')}:${String(wibTime.minutes).padStart(2, '0')}`,
        day: wibTime.day,
        dayOfMonth: wibTime.dayOfMonth
      },
      serviceInitialized: scheduleService.initialized,
      checkerRunning: !!scheduleService.checkInterval,
      templatesWithRecurring: templates.map(t => ({
        id: t.id,
        name: t.name,
        pattern: t.recurring_pattern,
        time: t.recurring_time,
        days: t.recurring_days,
        nextRunAt: t.next_run_at,
        lastRunAt: t.last_run_at,
        hasCredentials: !!(t.client_id && t.refresh_token)
      }))
    });
  } catch (error) {
    console.error('Error getting schedule status:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== YOUTUBE VIDEO MANAGEMENT API ====================

const YouTubeVideo = require('./models/YouTubeVideo');
const YouTubeScheduledTask = require('./models/YouTubeScheduledTask');
const youtubeTaskScheduler = require('./services/youtubeTaskScheduler');

// Sync videos from YouTube channel
app.post('/api/youtube/videos/sync', isAuthenticated, csrfProtection, async (req, res) => {
  try {
    const { accountId } = req.body;

    const credentials = await YouTubeCredentials.findById(accountId);
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    const result = await youtubeService.listChannelVideos(accessToken, { maxResults: 50 });

    // Store videos in database
    for (const video of result.videos) {
      await YouTubeVideo.upsert({
        video_id: video.id,
        account_id: accountId,
        title: video.title,
        description: video.description,
        privacy_status: video.privacyStatus,
        published_at: video.publishedAt,
        duration: video.duration,
        view_count: video.viewCount,
        like_count: video.likeCount,
        comment_count: video.commentCount,
        thumbnail_url: video.thumbnailUrl,
        category_id: video.categoryId,
        tags: video.tags
      });
    }

    res.json({
      success: true,
      count: result.videos.length,
      nextPageToken: result.nextPageToken
    });
  } catch (error) {
    console.error('Error syncing videos:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get videos from database
app.get('/api/youtube/videos', isAuthenticated, async (req, res) => {
  try {
    const { accountId, privacy, search, limit, offset } = req.query;

    if (!accountId) {
      return res.status(400).json({ success: false, error: 'Account ID required' });
    }

    const credentials = await YouTubeCredentials.findById(parseInt(accountId));
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const videos = await YouTubeVideo.findByAccount(parseInt(accountId), {
      privacy,
      search,
      limit: limit ? parseInt(limit) : 50,
      offset: offset ? parseInt(offset) : 0
    });

    const count = await YouTubeVideo.countByAccount(parseInt(accountId));

    res.json({ success: true, videos, count });
  } catch (error) {
    console.error('Error fetching videos:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update single video
app.put('/api/youtube/videos/:videoId', isAuthenticated, csrfProtection, async (req, res) => {
  try {
    const { videoId } = req.params;
    const { accountId, title, description, privacyStatus, categoryId, tags } = req.body;

    const credentials = await YouTubeCredentials.findById(accountId);
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    const updates = {};
    if (title !== undefined) updates.title = title;
    if (description !== undefined) updates.description = description;
    if (privacyStatus !== undefined) updates.privacyStatus = privacyStatus;
    if (categoryId !== undefined) updates.categoryId = categoryId;
    if (tags !== undefined) updates.tags = tags;

    const result = await youtubeService.updateVideoMetadata(accessToken, videoId, updates);

    // Update in database
    await YouTubeVideo.upsert({
      video_id: videoId,
      account_id: accountId,
      ...result
    });

    res.json({ success: true, video: result });
  } catch (error) {
    console.error('Error updating video:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Bulk update videos
app.post('/api/youtube/videos/bulk-update', isAuthenticated, csrfProtection, async (req, res) => {
  try {
    const { accountId, videoIds, updates } = req.body;

    if (!videoIds || videoIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No videos selected' });
    }

    const credentials = await YouTubeCredentials.findById(accountId);
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    const results = await youtubeService.bulkUpdateVideos(accessToken, videoIds, updates);

    // Update in database
    for (const videoId of videoIds) {
      if (!results.errors.find(e => e.videoId === videoId)) {
        const video = await YouTubeVideo.findById(videoId, accountId);
        if (video) {
          await YouTubeVideo.upsert({
            ...video,
            ...updates
          });
        }
      }
    }

    res.json({ success: true, results });
  } catch (error) {
    console.error('Error bulk updating videos:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete video
app.delete('/api/youtube/videos/:videoId', isAuthenticated, csrfProtection, async (req, res) => {
  try {
    const { videoId } = req.params;
    const { accountId } = req.body;

    const credentials = await YouTubeCredentials.findById(accountId);
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const accessToken = await youtubeService.getAccessToken(credentials.clientId, credentials.clientSecret, credentials.refreshToken, 0, credentials.id, 0, credentials.id);

    await youtubeService.deleteVideo(accessToken, videoId);
    await YouTubeVideo.delete(videoId, accountId);

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting video:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Schedule privacy change
app.post('/api/youtube/videos/schedule-privacy', isAuthenticated, csrfProtection, async (req, res) => {
  try {
    const { accountId, videoId, privacyStatus, scheduledTime } = req.body;

    const credentials = await YouTubeCredentials.findById(accountId);
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const task = await youtubeTaskScheduler.schedulePrivacyChange(
      videoId,
      accountId,
      privacyStatus,
      new Date(scheduledTime)
    );

    res.json({ success: true, task });
  } catch (error) {
    console.error('Error scheduling privacy change:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get scheduled tasks for video
app.get('/api/youtube/videos/:videoId/tasks', isAuthenticated, async (req, res) => {
  try {
    const { videoId } = req.params;
    const { accountId } = req.query;

    const credentials = await YouTubeCredentials.findById(parseInt(accountId));
    if (!credentials || credentials.userId !== req.session.userId) {
      return res.status(404).json({ success: false, error: 'Account not found' });
    }

    const tasks = await YouTubeScheduledTask.findByVideo(videoId, parseInt(accountId));

    res.json({ success: true, tasks });
  } catch (error) {
    console.error('Error fetching tasks:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete scheduled task
app.delete('/api/youtube/tasks/:taskId', isAuthenticated, csrfProtection, async (req, res) => {
  try {
    const { taskId } = req.params;

    await YouTubeScheduledTask.delete(parseInt(taskId));

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting task:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== TITLE SUGGESTIONS API ====================

// Get all title suggestions for user
app.get('/api/title-suggestions', isAuthenticated, async (req, res) => {
  try {
    const streamKeyId = req.query.streamKeyId || null;
    const folderId = req.query.folderId || null;
    const titles = await TitleSuggestion.findByUserId(req.session.userId, streamKeyId, folderId);
    res.json({ success: true, titles });
  } catch (error) {
    console.error('Error fetching title suggestions:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch titles' });
  }
});

// Search title suggestions
app.get('/api/title-suggestions/search', isAuthenticated, async (req, res) => {
  try {
    const keyword = req.query.q || '';
    if (!keyword.trim()) {
      return res.json({ success: true, titles: [] });
    }
    const titles = await TitleSuggestion.search(req.session.userId, keyword);
    res.json({ success: true, titles });
  } catch (error) {
    console.error('Error searching title suggestions:', error);
    res.status(500).json({ success: false, error: 'Failed to search titles' });
  }
});

// Get popular titles
app.get('/api/title-suggestions/popular', isAuthenticated, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const titles = await TitleSuggestion.getPopular(req.session.userId, limit);
    res.json({ success: true, titles });
  } catch (error) {
    console.error('Error fetching popular titles:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch popular titles' });
  }
});

// Get next title in rotation for a stream key
app.get('/api/title-suggestions/next', isAuthenticated, async (req, res) => {
  try {
    const { streamKeyId, currentIndex, folderId } = req.query;
    const parsedIndex = (currentIndex !== undefined && currentIndex !== '' && !isNaN(parseInt(currentIndex))) ? parseInt(currentIndex) : 0;
    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== 'all') ? folderId : null;
    const result = await TitleSuggestion.getNextTitle(
      req.session.userId,
      parsedIndex,
      cleanFolderId
    );
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Error getting next title:', error);
    res.status(500).json({ success: false, error: 'Failed to get next title' });
  }
});

// Create new title suggestion
app.post('/api/title-suggestions', isAuthenticated, async (req, res) => {
  try {
    const { title, streamKeyId, folderId } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, error: 'Title is required' });
    }
    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== 'unassigned' && folderId !== 'all') ? folderId : null;
    const newTitle = await TitleSuggestion.create({
      user_id: req.session.userId,
      title: title.trim(),
      stream_key_id: streamKeyId || null,
      folder_id: cleanFolderId
    });
    res.json({ success: true, title: newTitle });
  } catch (error) {
    console.error('Error creating title suggestion:', error);
    if (error.message.includes('already exists') || error.message.includes('sudah ada')) {
      return res.status(400).json({ success: false, error: error.message });
    }
    res.status(500).json({ success: false, error: 'Failed to create title' });
  }
});

// Import multiple title suggestions from a .txt file payload
app.post('/api/title-suggestions/import', isAuthenticated, async (req, res) => {
  try {
    const { titles, streamKeyId, folderId } = req.body;

    if (!Array.isArray(titles) || titles.length === 0) {
      return res.status(400).json({ success: false, error: 'Titles are required' });
    }

    if (titles.length > 1000) {
      return res.status(400).json({ success: false, error: 'Maximum 1000 titles per import' });
    }

    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== 'unassigned' && folderId !== 'all' && folderId !== '') ? folderId : null;
    if (cleanFolderId) {
      const folder = await TitleFolder.findById(cleanFolderId, req.session.userId);
      if (!folder) {
        return res.status(404).json({ success: false, error: 'Folder not found' });
      }
    }

    const summary = await TitleSuggestion.bulkImport({
      user_id: req.session.userId,
      titles,
      stream_key_id: streamKeyId || null,
      folder_id: cleanFolderId
    });

    res.json({ success: true, ...summary });
  } catch (error) {
    console.error('Error importing title suggestions:', error);
    res.status(500).json({ success: false, error: 'Failed to import titles' });
  }
});

// Update title suggestion
app.put('/api/title-suggestions/:id', isAuthenticated, async (req, res) => {
  try {
    const { title, streamKeyId } = req.body;
    const result = await TitleSuggestion.update(req.params.id, req.session.userId, {
      title,
      stream_key_id: streamKeyId
    });
    if (!result.updated) {
      return res.status(404).json({ success: false, error: 'Title not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating title suggestion:', error);
    if (error.message.includes('already exists')) {
      return res.status(400).json({ success: false, error: 'Title already exists' });
    }
    res.status(500).json({ success: false, error: 'Failed to update title' });
  }
});

// Toggle pin status for a title
app.post('/api/title-suggestions/:id/pin', isAuthenticated, async (req, res) => {
  try {
    const { isPinned } = req.body;
    const result = await TitleSuggestion.togglePin(req.params.id, req.session.userId, isPinned);
    if (!result.success) {
      return res.status(404).json({ success: false, error: result.error || 'Title not found' });
    }
    res.json({ success: true, is_pinned: result.is_pinned });
  } catch (error) {
    console.error('Error toggling title pin:', error);
    res.status(500).json({ success: false, error: 'Failed to update pin status' });
  }
});

// Increment use count (when title is selected)
app.post('/api/title-suggestions/:id/use', isAuthenticated, async (req, res) => {
  try {
    await TitleSuggestion.incrementUseCount(req.params.id, req.session.userId);
    res.json({ success: true });
  } catch (error) {
    console.error('Error incrementing title use count:', error);
    res.status(500).json({ success: false, error: 'Failed to update title' });
  }
});

// Delete all title suggestions from the selected folder/channel scope or all user titles
app.delete('/api/title-suggestions/bulk-delete', isAuthenticated, async (req, res) => {
  try {
    const { folderId, streamKeyId, scope, deleteAll } = req.body;
    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== '') ? folderId : null;
    const cleanStreamKeyId = (streamKeyId && streamKeyId !== 'null' && streamKeyId !== 'undefined' && streamKeyId !== '') ? streamKeyId : null;

    if (cleanFolderId && cleanFolderId !== 'all' && cleanFolderId !== 'unassigned') {
      const folder = await TitleFolder.findById(cleanFolderId, req.session.userId);
      if (!folder) {
        return res.status(404).json({ success: false, error: 'Folder not found' });
      }
    }

    const result = await TitleSuggestion.deleteByScope(req.session.userId, {
      folderId: cleanFolderId,
      streamKeyId: cleanStreamKeyId,
      scope,
      deleteAll: !!deleteAll || scope === 'all' || cleanFolderId === 'all'
    });

    // Reset title rotation index to 0 after bulk delete to keep rotation healthy
    try {
      await updateTitleRotationIndex(req.session.userId, 0);
    } catch (resetErr) {
      console.warn('Failed to reset title rotation index after bulk delete:', resetErr.message);
    }

    res.json({ success: true, deleted: result.deleted || 0 });
  } catch (error) {
    console.error('Error deleting titles by scope:', error);
    res.status(500).json({ success: false, error: 'Failed to delete titles' });
  }
});

// Delete title suggestion
app.delete('/api/title-suggestions/:id', isAuthenticated, async (req, res) => {
  try {
    const result = await TitleSuggestion.delete(req.params.id, req.session.userId);
    if (!result.deleted) {
      return res.status(404).json({ success: false, error: 'Title not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting title suggestion:', error);
    res.status(500).json({ success: false, error: 'Failed to delete title' });
  }
});

// Move title to folder
app.post('/api/title-suggestions/:id/move', isAuthenticated, async (req, res) => {
  try {
    const { folderId } = req.body;
    const result = await TitleSuggestion.moveToFolder(req.params.id, req.session.userId, folderId || null);
    if (!result.updated) {
      return res.status(404).json({ success: false, error: 'Title not found' });
    }
    res.json({ success: true });
  } catch (error) {
    if (error.message.includes('sudah ada') || error.message.includes('already exists')) {
      return res.status(400).json({ success: false, error: error.message });
    }
    res.status(500).json({ success: false, error: 'Failed to move title' });
  }
});

// ============================================
// Title Folder API Endpoints
// ============================================

// Get all folders for user
app.get(['/api/title-folders', '/api/youtube/title-folders'], isAuthenticated, async (req, res) => {
  try {
    const folders = await TitleFolder.findByUserId(req.session.userId);
    res.json({ success: true, folders });
  } catch (error) {
    console.error('Error fetching title folders:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch folders' });
  }
});

// Create new folder
app.post('/api/title-folders', isAuthenticated, async (req, res) => {
  try {
    console.log('[API] POST /api/title-folders - userId:', req.session.userId);
    console.log('[API] Request body:', req.body);

    const { name, color } = req.body;
    if (!name || !name.trim()) {
      console.log('[API] Error: Folder name is required');
      return res.status(400).json({ success: false, error: 'Folder name is required' });
    }
    const folder = await TitleFolder.create({
      user_id: req.session.userId,
      name: name.trim(),
      color: color || '#8B5CF6'
    });
    console.log('[API] Folder created:', folder);
    res.json({ success: true, folder });
  } catch (error) {
    console.error('Error creating title folder:', error);
    if (error.message.includes('already exists')) {
      return res.status(400).json({ success: false, error: 'Folder name already exists' });
    }
    res.status(500).json({ success: false, error: 'Failed to create folder' });
  }
});

// Update folder
app.put('/api/title-folders/:id', isAuthenticated, async (req, res) => {
  try {
    const { name, color } = req.body;
    const result = await TitleFolder.update(req.params.id, req.session.userId, { name, color });
    if (!result.updated) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating title folder:', error);
    if (error.message.includes('already exists')) {
      return res.status(400).json({ success: false, error: 'Folder name already exists' });
    }
    res.status(500).json({ success: false, error: 'Failed to update folder' });
  }
});

// Delete folder
app.delete('/api/title-folders/:id', isAuthenticated, async (req, res) => {
  try {
    const result = await TitleFolder.delete(req.params.id, req.session.userId);
    if (!result.deleted) {
      return res.status(404).json({ success: false, error: 'Folder not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting title folder:', error);
    res.status(500).json({ success: false, error: 'Failed to delete folder' });
  }
});

// ============================================
// Render Jobs Isolated Title Bank (.txt) API
// ============================================
app.get('/api/render/title-folders', isAuthenticated, async (req, res) => {
  try {
    const folders = await RenderTitleBank.getFolders(req.session.userId);
    res.json({ success: true, folders });
  } catch (error) {
    console.error('Error getting render title folders:', error);
    res.status(500).json({ success: false, error: 'Gagal memuat folder judul render' });
  }
});

app.post('/api/render/title-folders', isAuthenticated, async (req, res) => {
  try {
    const { name, channelId } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Nama folder wajib diisi' });
    }
    const folder = await RenderTitleBank.createFolder(req.session.userId, name, channelId || null);
    res.json({ success: true, folder });
  } catch (error) {
    console.error('Error creating render title folder:', error);
    res.status(400).json({ success: false, error: error.message || 'Gagal membuat folder' });
  }
});

app.put('/api/render/title-folders/:id', isAuthenticated, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Nama folder wajib diisi' });
    }
    const result = await RenderTitleBank.renameFolder(req.params.id, req.session.userId, name);
    if (!result.updated) {
      return res.status(404).json({ success: false, error: 'Folder tidak ditemukan' });
    }
    res.json({ success: true, name: result.name });
  } catch (error) {
    console.error('Error renaming render title folder:', error);
    res.status(400).json({ success: false, error: error.message || 'Gagal mengganti nama folder' });
  }
});

app.delete('/api/render/title-folders/:id', isAuthenticated, async (req, res) => {
  try {
    const result = await RenderTitleBank.deleteFolder(req.params.id, req.session.userId);
    res.json({ success: true, deleted: result.deleted });
  } catch (error) {
    console.error('Error deleting render title folder:', error);
    res.status(500).json({ success: false, error: 'Gagal menghapus folder' });
  }
});

app.get('/api/render/titles', isAuthenticated, async (req, res) => {
  try {
    const folderId = req.query.folderId || null;
    if (!folderId) {
      return res.json({ success: true, titles: [] });
    }
    const titles = await RenderTitleBank.getTitles(req.session.userId, folderId);
    res.json({ success: true, titles });
  } catch (error) {
    console.error('Error getting render titles:', error);
    res.status(500).json({ success: false, error: 'Gagal memuat daftar judul' });
  }
});

app.post('/api/render/titles/import', isAuthenticated, async (req, res) => {
  try {
    const { folderId, titles } = req.body;
    if (!folderId) {
      return res.status(400).json({ success: false, error: 'Pilih atau buat folder channel terlebih dahulu' });
    }
    if (!Array.isArray(titles) || titles.length === 0) {
      return res.status(400).json({ success: false, error: 'Daftar judul kosong' });
    }
    if (titles.length > 2000) {
      return res.status(400).json({ success: false, error: 'Maksimal 2000 judul per import' });
    }
    const folder = await RenderTitleBank.findFolderById(folderId, req.session.userId);
    if (!folder) {
      return res.status(404).json({ success: false, error: 'Folder tidak ditemukan' });
    }
    const summary = await RenderTitleBank.bulkImport(req.session.userId, folderId, titles);
    res.json({ success: true, ...summary });
  } catch (error) {
    console.error('Error importing render titles:', error);
    res.status(500).json({ success: false, error: 'Gagal mengimport judul' });
  }
});

app.delete('/api/render/titles/:id', isAuthenticated, async (req, res) => {
  try {
    const result = await RenderTitleBank.deleteTitle(req.params.id, req.session.userId);
    res.json({ success: true, deleted: result.deleted });
  } catch (error) {
    console.error('Error deleting render title:', error);
    res.status(500).json({ success: false, error: 'Gagal menghapus judul' });
  }
});

// ============================================
// Title Rotation Settings API Endpoints
// ============================================

// Get title rotation settings for user
app.get('/api/title-rotation/settings', isAuthenticated, async (req, res) => {
  try {
    const rawFolderId = req.query.folderId;
    const explicitAll = rawFolderId === 'all' || rawFolderId === 'null' || rawFolderId === '';
    const requestedFolderId = (rawFolderId && rawFolderId !== 'null' && rawFolderId !== 'undefined' && rawFolderId !== 'all' && rawFolderId !== 'unassigned' && rawFolderId !== '') ? rawFolderId : null;

    const settings = await getUserTitleRotationSettings(req.session.userId);
    const targetFolderId = requestedFolderId || (!explicitAll ? settings.folderId : null);

    if (targetFolderId) {
      const folder = await TitleFolder.findById(targetFolderId, req.session.userId);
      if (folder) {
        return res.json({
          success: true,
          enabled: folder.rotation_enabled !== 0,
          folderId: folder.id,
          folderName: folder.name,
          currentIndex: folder.current_index || 0,
          isPerFolder: true
        });
      }
    }

    res.json({
      success: true,
      enabled: settings.enabled || false,
      folderId: explicitAll ? null : (settings.folderId || null),
      currentIndex: settings.currentIndex || 0,
      isPerFolder: false
    });
  } catch (error) {
    console.error('Error getting title rotation settings:', error);
    res.status(500).json({ success: false, error: 'Failed to get settings' });
  }
});

// Save title rotation settings for user (supports per-folder isolation)
app.post('/api/title-rotation/settings', isAuthenticated, async (req, res) => {
  try {
    const { enabled, folderId, currentIndex } = req.body;
    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== 'all' && folderId !== 'unassigned' && folderId !== '') ? folderId : null;

    const currentGlobal = await getUserTitleRotationSettings(req.session.userId);
    await saveTitleRotationSettings(req.session.userId, {
      enabled: enabled !== undefined ? !!enabled : currentGlobal.enabled,
      folderId: cleanFolderId
    });

    if (cleanFolderId) {
      await TitleFolder.updateRotationSettings(cleanFolderId, req.session.userId, {
        rotation_enabled: enabled,
        current_index: currentIndex
      });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error saving title rotation settings:', error);
    res.status(500).json({ success: false, error: 'Failed to save settings' });
  }
});

// Get next title in rotation
app.get('/api/title-rotation/next', isAuthenticated, async (req, res) => {
  try {
    const rawFolderId = req.query.folderId;
    const folderId = (rawFolderId && rawFolderId !== 'null' && rawFolderId !== 'undefined' && rawFolderId !== 'all' && rawFolderId !== '') ? rawFolderId : null;
    const realFolderId = (folderId && folderId !== 'unassigned') ? folderId : null;
    const hasCurrentIndex = req.query.currentIndex !== undefined && req.query.currentIndex !== '' && !isNaN(parseInt(req.query.currentIndex));
    const currentIndex = hasCurrentIndex ? parseInt(req.query.currentIndex) : null;
    const ignorePinned = req.query.ignorePinned === 'true' || req.query.ignorePinned === '1';

    // Use provided currentIndex, or per-folder current_index, or global settings
    let indexToUse = currentIndex;
    if (indexToUse === null) {
      if (realFolderId) {
        const folder = await TitleFolder.findById(realFolderId, req.session.userId);
        indexToUse = folder ? (folder.current_index || 0) : 0;
      } else {
        const settings = await getUserTitleRotationSettings(req.session.userId);
        indexToUse = settings.currentIndex || 0;
      }
    }

    const result = await TitleSuggestion.getNextTitle(
      req.session.userId,
      indexToUse,
      folderId,
      ignorePinned
    );

    res.json({
      success: true,
      title: result.title,
      nextIndex: result.nextIndex,
      isPinned: result.isPinned,
      totalCount: result.totalCount || 0,
      currentPosition: result.currentPosition || 0
    });
  } catch (error) {
    console.error('Error getting next rotation title:', error);
    res.status(500).json({ success: false, error: 'Failed to get next title' });
  }
});

// Generate title rotation sequence for multiple broadcasts/streamkeys with smart continuation
app.post('/api/title-rotation/sequence', isAuthenticated, async (req, res) => {
  try {
    const { folderId, startIndex, count = 1, templateTitles = [], ignorePinned = true } = req.body;
    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== 'all') ? folderId : null;
    const realFolderId = (cleanFolderId && cleanFolderId !== 'unassigned') ? cleanFolderId : null;
    const titles = await TitleSuggestion.getTitlesByFolder(req.session.userId, cleanFolderId);
    const folder = realFolderId ? await TitleFolder.findById(realFolderId, req.session.userId) : null;

    if (!titles || titles.length === 0) {
      return res.json({ success: true, sequence: [], startIndex: 0, finalNextIndex: 0, totalCount: 0, rotationEnabled: folder ? (folder.rotation_enabled !== 0) : true });
    }

    let start = (startIndex !== undefined && startIndex !== null && startIndex !== '' && !isNaN(parseInt(startIndex)))
      ? parseInt(startIndex)
      : null;

    // Prioritize per-folder user-chosen current_index if set (> 0) when startIndex wasn't explicitly specified
    if (start === null && folder && (folder.current_index || 0) > 0) {
      start = folder.current_index;
    }

    // If start index is still not provided or is 0, auto-detect continuation after initial template titles
    if ((start === null || start === 0) && Array.isArray(templateTitles) && templateTitles.length > 0) {
      const contIdx = await TitleSuggestion.getContinuationIndex(req.session.userId, cleanFolderId, templateTitles);
      if (contIdx > 0 || start === null) {
        start = contIdx;
        console.log(`[title-rotation/sequence] Auto-advanced start to continuation index ${start} following template titles`);
      }
    }

    if (start === null || isNaN(start) || start < 0) {
      if (folder) {
        start = folder.current_index || 0;
      } else {
        const userSettings = await getUserTitleRotationSettings(req.session.userId);
        start = userSettings.currentIndex || 0;
      }
    }

    const requestedCount = Math.max(parseInt(count) || 1, 1);
    const resultSequence = [];
    let cur = start;

    for (let i = 0; i < requestedCount; i++) {
      const actualIdx = cur % titles.length;
      resultSequence.push({
        id: titles[actualIdx].id,
        title: titles[actualIdx].title,
        currentIndex: actualIdx,
        nextIndex: (actualIdx + 1) % titles.length,
        totalCount: titles.length,
        currentPosition: actualIdx + 1
      });
      cur = (actualIdx + 1) % titles.length;
    }

    res.json({
      success: true,
      sequence: resultSequence,
      startIndex: start,
      finalNextIndex: cur,
      totalCount: titles.length,
      rotationEnabled: folder ? (folder.rotation_enabled !== 0) : true
    });
  } catch (error) {
    console.error('Error generating title rotation sequence:', error);
    res.status(500).json({ success: false, error: 'Failed to generate title rotation sequence' });
  }
});

// Generate sequential thumbnails for multi-broadcast / recreate template with continuation
app.post('/api/thumbnail-rotation/sequence', isAuthenticated, async (req, res) => {
  try {
    const { folderName, startIndex, count, templateThumbnails } = req.body;
    const cleanFolder = (folderName === '__ROOT__' || folderName === '__KEEP__') ? '' : (folderName || '');

    const thumbnails = scheduleService.getThumbnailsInFolder(req.session.userId, cleanFolder);
    if (!thumbnails || thumbnails.length === 0) {
      return res.json({ success: true, sequence: [], startIndex: 0, finalNextIndex: 0, totalCount: 0 });
    }

    let start = (startIndex !== undefined && startIndex !== null && startIndex !== '' && !isNaN(parseInt(startIndex)))
      ? parseInt(startIndex)
      : null;

    // If start index is not provided or is 0, auto-detect continuation after initial template thumbnails
    if ((start === null || start === 0) && Array.isArray(templateThumbnails) && templateThumbnails.length > 0) {
      const contIdx = scheduleService.getThumbnailContinuationIndex(req.session.userId, cleanFolder, templateThumbnails);
      if (contIdx > 0 || start === null) {
        start = contIdx;
        console.log(`[thumbnail-rotation/sequence] Auto-advanced start to continuation index ${start} following template thumbnails`);
      }
    }

    if (start === null || isNaN(start) || start < 0) {
      const globalStreamKeyId = '__GLOBAL__' + cleanFolder;
      const db = require('./db/database').getDb();
      const row = await new Promise((resolve) => {
        db.get('SELECT thumbnail_index FROM stream_key_folder_mapping WHERE user_id = ? AND stream_key_id = ?',
          [req.session.userId, globalStreamKeyId], (err, r) => resolve(r));
      });
      start = row ? (row.thumbnail_index || 0) : 0;
    }

    const requestedCount = Math.max(parseInt(count) || 1, 1);
    const resultSequence = [];
    let cur = start;

    for (let i = 0; i < requestedCount; i++) {
      const actualIdx = cur % thumbnails.length;
      resultSequence.push({
        filename: thumbnails[actualIdx].filename,
        path: thumbnails[actualIdx].path,
        url: thumbnails[actualIdx].url,
        currentIndex: actualIdx,
        nextIndex: (actualIdx + 1) % thumbnails.length,
        totalCount: thumbnails.length,
        currentPosition: actualIdx + 1
      });
      cur = (actualIdx + 1) % thumbnails.length;
    }

    res.json({
      success: true,
      sequence: resultSequence,
      thumbnails: resultSequence,
      startIndex: start,
      finalNextIndex: cur,
      nextIndex: cur,
      totalCount: thumbnails.length
    });
  } catch (error) {
    console.error('Error generating thumbnail rotation sequence:', error);
    res.status(500).json({ success: false, error: 'Failed to generate thumbnail rotation sequence' });
  }
});

// Update title rotation index
app.post('/api/title-rotation/update-index', isAuthenticated, async (req, res) => {
  try {
    const { newIndex, folderId } = req.body;
    const cleanFolderId = (folderId && folderId !== 'null' && folderId !== 'undefined' && folderId !== 'all' && folderId !== 'unassigned' && folderId !== '') ? folderId : null;
    if (cleanFolderId) {
      await TitleFolder.updateRotationIndex(cleanFolderId, req.session.userId, newIndex || 0);
    } else {
      await updateTitleRotationIndex(req.session.userId, newIndex || 0);
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating title rotation index:', error);
    res.status(500).json({ success: false, error: 'Failed to update index' });
  }
});

// Helper functions for title rotation settings (stored in user_settings table or similar)
async function getUserTitleRotationSettings(userId) {
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT * FROM user_title_rotation_settings WHERE user_id = ?`,
      [userId],
      (err, row) => {
        if (err) {
          // Table might not exist, return defaults
          return resolve({ enabled: false, folderId: null, currentIndex: 0 });
        }
        if (row) {
          // Map database column names to camelCase
          resolve({
            enabled: row.enabled === 1,
            folderId: row.folder_id || null,
            currentIndex: row.current_index || 0
          });
        } else {
          resolve({ enabled: false, folderId: null, currentIndex: 0 });
        }
      }
    );
  });
}

async function saveTitleRotationSettings(userId, settings) {
  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO user_title_rotation_settings (user_id, enabled, folder_id, current_index)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         enabled = excluded.enabled,
         folder_id = excluded.folder_id,
         updated_at = CURRENT_TIMESTAMP`,
      [userId, settings.enabled ? 1 : 0, settings.folderId, settings.currentIndex || 0],
      function (err) {
        if (err) {
          console.error('Error saving title rotation settings:', err.message);
          return reject(err);
        }
        resolve({ success: true });
      }
    );
  });
}

async function updateTitleRotationIndex(userId, newIndex) {
  return new Promise((resolve, reject) => {
    db.run(
      `UPDATE user_title_rotation_settings SET current_index = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      [newIndex, userId],
      function (err) {
        if (err) {
          console.error('Error updating title rotation index:', err.message);
          return reject(err);
        }
        resolve({ success: true, updated: this.changes > 0 });
      }
    );
  });
}

async function createUpdateBackup(appDir, addLog) {
  const backupDir = path.join(appDir, 'db', 'backups');
  await fs.promises.mkdir(backupDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupBase = path.join(backupDir, `auto-update-${timestamp}`);
  const dbBase = path.join(appDir, 'db', 'streamflow.db');

  if (!fs.existsSync(dbBase)) {
    throw new Error('Database file not found. Aborting update to prevent data loss.');
  }

  const backupTargets = [
    { source: dbBase, suffix: '.db', required: true },
    { source: `${dbBase}-wal`, suffix: '.db-wal', required: false },
    { source: `${dbBase}-shm`, suffix: '.db-shm', required: false },
    { source: path.join(appDir, '.env'), suffix: '.env', required: false }
  ];

  for (const target of backupTargets) {
    if (!fs.existsSync(target.source)) {
      if (target.required) {
        throw new Error(`Required backup source missing: ${target.source}`);
      }
      addLog(`Backup notice: Optional file not found (${path.basename(target.source)})`);
      continue;
    }

    try {
      await fs.promises.copyFile(target.source, `${backupBase}${target.suffix}`);
      addLog(`Backup created: ${path.basename(backupBase)}${target.suffix}`);
    } catch (copyErr) {
      if (target.required) {
        throw new Error(`Failed to backup ${target.source}: ${copyErr.message}`);
      }
      addLog(`Backup warning: Could not copy ${target.source} (${copyErr.message})`);
    }
  }

  return backupBase;
}

function getUpdateStateFilePath(appDir) {
  return path.join(appDir, 'logs', 'update-state.json');
}


function getVersionPoint(currentVersion, latestVersion) {
  const semverPattern = /^(\d+)\.(\d+)\.(\d+)$/;
  const currentMatch = String(currentVersion || '').match(semverPattern);
  const latestMatch = String(latestVersion || '').match(semverPattern);

  if (!currentMatch || !latestMatch) {
    return null;
  }

  const current = currentMatch.slice(1).map(Number);
  const latest = latestMatch.slice(1).map(Number);

  if (latest[0] > current[0]) {
    return {
      type: 'major',
      label: `+${latest[0] - current[0]}.0.0 (Major)`
    };
  }

  if (latest[1] > current[1]) {
    return {
      type: 'minor',
      label: `+0.${latest[1] - current[1]}.0 (Minor)`
    };
  }

  if (latest[2] > current[2]) {
    return {
      type: 'patch',
      label: `+0.0.${latest[2] - current[2]} (Patch)`
    };
  }

  return {
    type: 'none',
    label: '+0.0.0 (No change)'
  };
}

async function saveUpdateState(appDir, state) {
  const stateFile = getUpdateStateFilePath(appDir);
  await fs.promises.mkdir(path.dirname(stateFile), { recursive: true });
  await fs.promises.writeFile(stateFile, JSON.stringify(state, null, 2), 'utf8');
}

function loadUpdateState(appDir) {
  const stateFile = getUpdateStateFilePath(appDir);
  if (!fs.existsSync(stateFile)) {
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch (err) {
    console.error('Failed to parse update state file:', err.message);
    return null;
  }
}


function isSafeBackupBase(appDir, backupBase) {
  if (!backupBase || typeof backupBase !== 'string') return false;

  const resolvedBase = path.resolve(backupBase);
  const allowedRoot = path.resolve(path.join(appDir, 'db', 'backups'));
  return resolvedBase.startsWith(allowedRoot + path.sep) || resolvedBase === allowedRoot;
}

async function restoreDatabaseBackup(appDir, backupBase, addLog) {
  if (!isSafeBackupBase(appDir, backupBase)) {
    addLog('Warning: Invalid backup path, skip database restore.');
    return;
  }

  const dbDir = path.join(appDir, 'db');
  const restoreTargets = [
    { source: `${backupBase}.db`, target: path.join(dbDir, 'streamflow.db'), required: true },
    { source: `${backupBase}.db-wal`, target: path.join(dbDir, 'streamflow.db-wal'), required: false },
    { source: `${backupBase}.db-shm`, target: path.join(dbDir, 'streamflow.db-shm'), required: false }
  ];

  for (const target of restoreTargets) {
    if (!fs.existsSync(target.source)) {
      if (target.required) {
        addLog(`Warning: Required backup file not found (${path.basename(target.source)}).`);
      }
      continue;
    }

    try {
      await fs.promises.copyFile(target.source, target.target);
      addLog(`Database restored: ${path.basename(target.target)}`);
    } catch (err) {
      addLog(`Warning: Failed to restore ${path.basename(target.target)} (${err.message})`);
    }
  }
}

async function checkHealthEndpoint(healthUrl, attempts = 8, intervalMs = 3000) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(healthUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return true;
    } catch (err) {
      // Retry on next loop
    }

    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }

  return false;
}

// ============================================
// System Update API Endpoints (Admin only)
// ============================================

// Get current version & last updated date
app.get('/api/system/version', isAuthenticated, async (req, res) => {
  try {
    const appDir = __dirname;
    const packagePath = path.join(appDir, 'package.json');
    let currentVersion = '2.2.1';

    try {
      if (fs.existsSync(packagePath)) {
        const packageData = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        if (packageData.version) currentVersion = packageData.version;
      }
    } catch (e) {
      console.warn('[Version] Failed to read package.json:', e.message);
    }

    let lastUpdated = null;
    try {
      const { execSync } = require('child_process');
      const gitDate = execSync('git -c safe.directory=* log -1 --format=%cI', { cwd: appDir, encoding: 'utf8', timeout: 3000, stdio: 'pipe' }).trim();
      if (gitDate) {
        lastUpdated = gitDate;
      }
    } catch (e) {
      // Fallback to file timestamp
    }

    if (!lastUpdated) {
      try {
        if (fs.existsSync(packagePath)) {
          const stat = fs.statSync(packagePath);
          lastUpdated = stat.mtime.toISOString();
        } else {
          const stat = fs.statSync(path.join(appDir, 'app.js'));
          lastUpdated = stat.mtime.toISOString();
        }
      } catch (err) {
        lastUpdated = new Date().toISOString();
      }
    }

    res.json({
      success: true,
      currentVersion,
      lastUpdated
    });
  } catch (error) {
    console.error('Error getting version:', error);
    res.json({
      success: true,
      currentVersion: '2.2.1',
      lastUpdated: new Date().toISOString()
    });
  }
});

// Check for updates
app.get('/api/system/check-update', isAuthenticated, isAdmin, async (req, res) => {
  try {
    const { execSync } = require('child_process');
    const appDir = __dirname;

    // Helper for safe git execution with safe.directory
    const runGit = (command, options = {}) => {
      return execSync(`git -c safe.directory=* ${command}`, {
        cwd: appDir,
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: options.timeout || 15000,
        ...options
      });
    };

    // Safely read package.json
    let currentVersion = '2.2.1';
    const packagePath = path.join(appDir, 'package.json');
    try {
      if (fs.existsSync(packagePath)) {
        const packageData = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        if (packageData.version) currentVersion = packageData.version;
      }
    } catch (pkgErr) {
      console.warn('[CheckUpdate] Could not read package.json:', pkgErr.message);
    }

    // Check if git is available
    try {
      runGit('--version', { timeout: 5000 });
    } catch (gitCheckErr) {
      return res.json({
        success: false,
        error: 'Git tidak terinstal atau tidak tersedia di PATH sistem.'
      });
    }

    // Check if this is a git repository
    try {
      runGit('rev-parse --git-dir', { timeout: 5000 });
    } catch (repoErr) {
      return res.json({
        success: false,
        error: 'Direktori aplikasi ini bukan merupakan git repository.'
      });
    }

    // Fetch latest from remote
    try {
      runGit('fetch origin', { timeout: 60000 });
    } catch (fetchErr) {
      console.warn('[CheckUpdate] Git fetch error:', fetchErr.message);
      try {
        const remotes = runGit('remote', { timeout: 5000 }).trim().split('\n').filter(Boolean);
        if (remotes.length === 0) {
          return res.json({
            success: false,
            error: 'Tidak ada git remote yang terkonfigurasi pada repositori ini.'
          });
        }
      } catch (rErr) {}

      return res.json({
        success: false,
        error: 'Gagal mengambil pembaruan dari remote. Periksa koneksi internet VPS dan konfigurasi remote.'
      });
    }

    // Determine current branch safely (handle detached HEAD)
    let currentBranch = 'main';
    try {
      const branchOutput = runGit('rev-parse --abbrev-ref HEAD', { timeout: 5000 }).trim();
      if (branchOutput && branchOutput !== 'HEAD') {
        currentBranch = branchOutput;
      }
    } catch (bErr) {
      currentBranch = 'main';
    }

    // Determine target remote reference
    let targetRemoteRef = `origin/${currentBranch}`;
    try {
      runGit(`rev-parse --verify ${targetRemoteRef}`, { timeout: 5000 });
    } catch (refErr) {
      try {
        runGit('rev-parse --verify origin/main', { timeout: 5000 });
        targetRemoteRef = 'origin/main';
        currentBranch = 'main';
      } catch (mainErr) {
        try {
          runGit('rev-parse --verify origin/master', { timeout: 5000 });
          targetRemoteRef = 'origin/master';
          currentBranch = 'master';
        } catch (masterErr) {
          targetRemoteRef = 'origin/HEAD';
        }
      }
    }

    // Count commits behind
    let behindCount = 0;
    try {
      const behindOutput = runGit(`rev-list HEAD..${targetRemoteRef} --count`, { timeout: 10000 }).trim();
      behindCount = parseInt(behindOutput, 10) || 0;
    } catch (countErr) {
      console.warn('[CheckUpdate] Could not count commits behind:', countErr.message);
      behindCount = 0;
    }

    // Changelog extraction
    let changelog = [];
    if (behindCount > 0) {
      try {
        const remoteChangelog = runGit(`show ${targetRemoteRef}:CHANGELOG.md`, { timeout: 10000 });

        const compareVersions = (v1, v2) => {
          const parts1 = String(v1 || '0').split('.').map(Number);
          const parts2 = String(v2 || '0').split('.').map(Number);
          for (let i = 0; i < 3; i++) {
            const p1 = parts1[i] || 0;
            const p2 = parts2[i] || 0;
            if (p1 > p2) return 1;
            if (p1 < p2) return -1;
          }
          return 0;
        };

        const lines = remoteChangelog.split('\n');
        let inTargetVersion = false;
        let currentSection = '';

        for (const line of lines) {
          const versionMatch = line.match(/^## \[(\d+\.\d+\.\d+)\]/);
          if (versionMatch) {
            const version = versionMatch[1];
            if (compareVersions(version, currentVersion) > 0) {
              inTargetVersion = true;
              changelog.push(`📦 Version ${version}`);
            } else {
              inTargetVersion = false;
            }
            continue;
          }

          if (inTargetVersion) {
            const sectionMatch = line.match(/^### (Added|Changed|Fixed|Removed|Security|Deprecated)/);
            if (sectionMatch) {
              currentSection = sectionMatch[1];
              continue;
            }

            const itemMatch = line.match(/^- (.+)/);
            if (itemMatch && currentSection) {
              const icon = currentSection === 'Added' ? '✨' :
                currentSection === 'Changed' ? '🔄' :
                  currentSection === 'Fixed' ? '🐛' :
                    currentSection === 'Removed' ? '🗑️' :
                      currentSection === 'Security' ? '🔒' : '📝';
              changelog.push(`${icon} ${itemMatch[1]}`);
            }
          }
        }
        changelog = changelog.slice(0, 15);
      } catch (clErr) {
        try {
          const logOutput = runGit(`log HEAD..${targetRemoteRef} --oneline --no-merges -n 10`, { timeout: 10000 });
          changelog = logOutput.trim().split('\n').filter(l => l.trim()).map(l => {
            return l.replace(/^[a-f0-9]+\s+/, '');
          });
        } catch (logErr) {
          console.warn('[CheckUpdate] Could not get git log changelog:', logErr.message);
        }
      }
    }

    // Try to get remote package.json version
    let latestVersion = currentVersion;
    try {
      const remotePackage = runGit(`show ${targetRemoteRef}:package.json`, { timeout: 5000 });
      const remotePkg = JSON.parse(remotePackage);
      latestVersion = remotePkg.version || currentVersion;
    } catch (e) {
      if (behindCount > 0) {
        latestVersion = `${currentVersion} (+${behindCount} commits)`;
      }
    }

    const versionPoint = getVersionPoint(currentVersion, latestVersion);

    let lastUpdated = null;
    try {
      const gitDate = runGit('log -1 --format=%cI', { timeout: 3000 }).trim();
      if (gitDate) lastUpdated = gitDate;
    } catch (e) {
      try {
        if (fs.existsSync(packagePath)) {
          lastUpdated = fs.statSync(packagePath).mtime.toISOString();
        } else {
          lastUpdated = fs.statSync(path.join(appDir, 'app.js')).mtime.toISOString();
        }
      } catch (err) {
        lastUpdated = new Date().toISOString();
      }
    }

    return res.json({
      success: true,
      currentVersion,
      latestVersion,
      lastUpdated,
      versionPoint,
      updateAvailable: behindCount > 0,
      commitsAhead: 0,
      commitsBehind: behindCount,
      branch: currentBranch,
      changelog
    });

  } catch (error) {
    console.error('Error checking for updates:', error);
    return res.json({
      success: false,
      error: 'Gagal memeriksa pembaruan: ' + (error.message || 'Kesalahan sistem')
    });
  }
});

// Perform update
app.post('/api/system/perform-update', isAuthenticated, isAdmin, async (req, res) => {
  try {
    const { exec, spawn } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);
    const appDir = __dirname;
    const log = [];
    const { mode } = req.body; // 'normal', 'stash', or 'force'
    const healthPort = process.env.PORT || '7575';

    const addLog = (message) => {
      console.log(`[Update] ${message}`);
      log.push(message);
    };

    const runGitAsync = (cmd, opts = {}) => {
      return execAsync(`git -c safe.directory=* ${cmd}`, {
        cwd: appDir,
        timeout: opts.timeout || 30000,
        ...opts
      });
    };

    addLog('Starting update process...');

    // Capture current commit for rollback
    let previousHead = '';
    try {
      previousHead = (await runGitAsync('rev-parse HEAD', { timeout: 5000 })).stdout.trim();
      addLog(`Current commit: ${previousHead}`);
    } catch (err) {
      addLog(`Warning: Unable to capture current commit (${err.message})`);
    }

    // Capture current version
    let previousVersion = 'Unknown';
    try {
      const packagePath = path.join(appDir, 'package.json');
      if (fs.existsSync(packagePath)) {
        const packageData = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        previousVersion = packageData.version || 'Unknown';
      }
    } catch (versionErr) {
      addLog(`Warning: Unable to read current version (${versionErr.message})`);
    }

    // Auto backup before update
    addLog('Creating pre-update backup...');
    let backupBase = '';
    try {
      backupBase = await createUpdateBackup(appDir, addLog);
    } catch (backupErr) {
      addLog(`Backup failed: ${backupErr.message}`);
      return res.json({
        success: false,
        error: `Backup failed: ${backupErr.message}`,
        log
      });
    }

    // Get current branch safely
    let currentBranch = 'main';
    try {
      const branchOutput = (await runGitAsync('rev-parse --abbrev-ref HEAD', { timeout: 5000 })).stdout.trim();
      if (branchOutput && branchOutput !== 'HEAD') {
        currentBranch = branchOutput;
      }
    } catch (e) {
      currentBranch = 'main';
    }

    // Check for local changes
    let hasLocalChanges = false;
    try {
      const { stdout: statusOutput } = await runGitAsync('status --porcelain', { timeout: 10000 });
      hasLocalChanges = statusOutput.trim().length > 0;
      if (hasLocalChanges) {
        addLog('Detected local changes in repository');
      }
    } catch (e) {
      // Continue anyway
    }

    // Handle based on mode
    if (mode === 'stash' && hasLocalChanges) {
      addLog('Stashing local changes...');
      try {
        await runGitAsync('stash push -m "Auto-stash before update"', { timeout: 30000 });
        addLog('Local changes stashed successfully');
      } catch (stashErr) {
        addLog(`Stash warning: ${stashErr.message}`);
      }
    } else if (mode === 'force') {
      addLog('Force resetting to remote version...');
      try {
        await runGitAsync(`fetch origin ${currentBranch}`, { timeout: 60000 });
        await runGitAsync(`reset --hard origin/${currentBranch}`, { timeout: 30000 });
        addLog('Force reset completed');
      } catch (resetErr) {
        addLog(`Reset error: ${resetErr.message}`);
        return res.json({
          success: false,
          error: 'Failed to reset repository',
          log
        });
      }
    }

    // Step 1: Git pull (skip if force mode already did reset)
    if (mode !== 'force') {
      addLog('Pulling latest changes from repository...');
      try {
        const { stdout: pullOutput, stderr: pullStderr } = await runGitAsync(`pull origin ${currentBranch}`, { timeout: 120000 });
        addLog(pullOutput.trim() || pullStderr.trim() || 'Git pull completed');
      } catch (pullErr) {
        const errorMsg = pullErr.message || '';

        if (errorMsg.includes('local changes') || errorMsg.includes('would be overwritten') || errorMsg.includes('Please commit') || errorMsg.includes('Please stash')) {
          addLog(`Git pull error: ${errorMsg}`);
          return res.json({
            success: false,
            error: 'Local changes conflict with update',
            hasConflict: true,
            conflictMessage: 'Your local changes would be overwritten by the update. Choose how to proceed:',
            log
          });
        }

        addLog(`Git pull error: ${errorMsg}`);
        return res.json({
          success: false,
          error: 'Failed to pull updates from repository: ' + errorMsg,
          log
        });
      }
    }

    // Restore stashed changes if we stashed them
    if (mode === 'stash' && hasLocalChanges) {
      addLog('Restoring stashed changes...');
      try {
        await runGitAsync('stash pop', { timeout: 30000 });
        addLog('Stashed changes restored');
      } catch (popErr) {
        addLog(`Warning: Could not restore stashed changes automatically. Use 'git stash pop' manually if needed.`);
      }
    }

    // Step 2: npm install
    addLog('Installing dependencies...');
    try {
      const { stdout: npmOutput, stderr: npmStderr } = await execAsync('npm install', { cwd: appDir, timeout: 300000 });
      const output = npmOutput.trim() || npmStderr.trim();
      const npmLines = output.split('\n').slice(-5).join('\n');
      addLog(npmLines || 'npm install completed');
    } catch (npmErr) {
      addLog(`npm install warning: ${npmErr.message}`);
    }

    // Capture target commit + version after update for rollback metadata
    let updatedHead = '';
    let updatedVersion = 'Unknown';
    try {
      updatedHead = (await runGitAsync('rev-parse HEAD', { timeout: 5000 })).stdout.trim();
    } catch (headErr) {
      addLog(`Warning: Unable to capture updated commit (${headErr.message})`);
    }

    try {
      const packagePath = path.join(appDir, 'package.json');
      if (fs.existsSync(packagePath)) {
        const packageData = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        updatedVersion = packageData.version || 'Unknown';
      }
    } catch (versionErr) {
      addLog(`Warning: Unable to read updated version (${versionErr.message})`);
    }

    await saveUpdateState(appDir, {
      canRollback: Boolean(previousHead),
      previousHead: previousHead || null,
      previousVersion,
      currentHead: updatedHead || null,
      currentVersion: updatedVersion,
      backupBase: backupBase || null,
      updatedAt: new Date().toISOString()
    });

    addLog('Update completed successfully!');
    addLog('Restarting application and running health check...');

    res.json({
      success: true,
      message: 'Update completed successfully. Application will restart.',
      log
    });

    const postUpdateScript = path.join(appDir, 'scripts', 'post-update-health-check.sh');
    const postUpdateArgs = [postUpdateScript, appDir, previousHead || '', backupBase || '', String(healthPort)];
    const postUpdateProcess = spawn('bash', postUpdateArgs, { detached: true, stdio: 'ignore' });
    postUpdateProcess.unref();

  } catch (error) {
    console.error('Error performing update:', error);
    res.json({
      success: false,
      error: 'Failed to perform update: ' + error.message,
      log: [`Error: ${error.message}`]
    });
  }
});

// Get rollback status
app.get('/api/system/rollback-status', isAuthenticated, isAdmin, async (req, res) => {
  try {
    const appDir = __dirname;
    const state = loadUpdateState(appDir);

    if (!state || !state.canRollback || !state.previousHead) {
      return res.json({
        success: true,
        canRollback: false,
        message: 'No rollback point available yet.'
      });
    }

    return res.json({
      success: true,
      canRollback: true,
      previousVersion: state.previousVersion || 'Unknown',
      currentVersion: state.currentVersion || 'Unknown',
      updatedAt: state.updatedAt || null
    });
  } catch (error) {
    console.error('Error getting rollback status:', error);
    res.json({ success: false, error: 'Failed to get rollback status: ' + error.message });
  }
});

// Perform rollback to previous version
app.post('/api/system/rollback-update', isAuthenticated, isAdmin, async (req, res) => {
  try {
    const { exec } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);
    const appDir = __dirname;
    const log = [];
    const healthPort = process.env.PORT || '7575';
    const healthUrl = `http://localhost:${healthPort}/health`;

    const addLog = (message) => {
      console.log(`[Rollback] ${message}`);
      log.push(message);
    };

    const state = loadUpdateState(appDir);
    if (!state || !state.canRollback || !state.previousHead) {
      return res.json({
        success: false,
        error: 'Rollback data not found. Please run an update first.',
        log
      });
    }

    addLog(`Validating rollback target ${state.previousHead}...`);
    await execAsync(`git -c safe.directory=* rev-parse --verify ${state.previousHead}^{commit}`, { cwd: appDir, timeout: 15000 });

    addLog('Stopping app via PM2 before rollback...');
    try {
      await execAsync('pm2 stop ozanglive || pm2 stop ecosystem.config.js', { cwd: appDir, timeout: 30000 });
      addLog('Application stopped.');
    } catch (pm2StopErr) {
      addLog(`Warning: PM2 stop skipped (${pm2StopErr.message})`);
    }

    addLog(`Rolling back to commit ${state.previousHead}...`);
    await execAsync(`git -c safe.directory=* reset --hard ${state.previousHead}`, { cwd: appDir, timeout: 60000 });

    if (state.backupBase) {
      addLog('Restoring database backup from pre-update snapshot...');
      await restoreDatabaseBackup(appDir, state.backupBase, addLog);
    } else {
      addLog('No database backup path found; skip DB restore.');
    }

    addLog('Installing dependencies for rolled back version...');
    try {
      await execAsync('npm install', { cwd: appDir, timeout: 300000 });
      addLog('Dependencies installed.');
    } catch (npmErr) {
      addLog(`Warning: npm install failed (${npmErr.message})`);
    }

    addLog('Starting app via PM2 after rollback...');
    try {
      await execAsync('pm2 restart ozanglive || pm2 restart ecosystem.config.js', { cwd: appDir, timeout: 45000 });
      addLog('Application restarted after rollback.');
    } catch (pm2Err) {
      addLog(`Warning: PM2 restart failed (${pm2Err.message})`);
    }

    const healthy = await checkHealthEndpoint(healthUrl);
    if (healthy) {
      addLog('Health check passed after rollback.');
    } else {
      addLog('Warning: Health check failed after rollback.');
    }

    try {
      await saveUpdateState(appDir, {
        ...state,
        canRollback: false,
        rolledBackAt: new Date().toISOString(),
        rollbackHealthCheckPassed: healthy
      });
    } catch (stateErr) {
      addLog(`Warning: Unable to update rollback state (${stateErr.message})`);
    }

    return res.json({
      success: healthy,
      message: healthy
        ? `Rollback to version ${state.previousVersion || 'previous'} completed.`
        : `Rollback executed but health check failed. Please inspect logs and service status.`,
      log
    });
  } catch (error) {
    console.error('Error performing rollback:', error);
    res.json({
      success: false,
      error: 'Failed to rollback update: ' + error.message
    });
  }
});

// Global error handler - catches any unhandled errors in routes
app.use((err, req, res, next) => {
  console.error('Global error handler caught:', err);
  console.error('Stack:', err.stack);

  // Don't leak error details in production
  const isDev = process.env.NODE_ENV !== 'production';

  // Check if headers already sent
  if (res.headersSent) {
    return next(err);
  }

  // Handle different error types
  if (err.code === 'EBADCSRFTOKEN') {
    return res.status(403).render('error', {
      title: 'Error',
      message: 'Session expired. Please refresh and try again.',
      error: isDev ? err : {}
    });
  }

  // Default error response
  res.status(err.status || 500);

  // Check if request expects JSON or is an API route
  if (req.path.startsWith('/api/') || req.xhr || req.headers.accept?.includes('application/json')) {
    let errorMessage = err.message || 'An unexpected error occurred';
    if (err.code === 'LIMIT_FILE_SIZE') {
      errorMessage = 'Ukuran file terlalu besar. Maksimal 2MB per gambar.';
      res.status(400);
    }
    return res.json({
      success: false,
      error: errorMessage
    });
  }

  // Render error page
  res.render('error', {
    title: 'Error',
    message: isDev ? err.message : 'An unexpected error occurred',
    error: isDev ? err : {}
  });
});

// 404 handler - must be after all routes
app.use((req, res) => {
  res.status(404);

  // Check if request expects JSON
  if (req.xhr || req.headers.accept?.includes('application/json')) {
    return res.json({
      success: false,
      error: 'Not found'
    });
  }

  res.render('error', {
    title: '404 Not Found',
    message: 'The page you are looking for does not exist.',
    error: {}
  });
});

// REMOVED: Watchdog interval - was adding unnecessary overhead
// The app should run without constant monitoring

// Start server after database is ready
async function startServer() {
  // Wait for database to be fully initialized
  try {
    console.log('[Startup] Waiting for database initialization...');
    await waitForDbInit();

    // Verify all tables exist
    const verification = await verifyTables();
    if (!verification.success) {
      console.warn(`[Startup] Warning: Missing tables: ${verification.missingTables.join(', ')}`);
    }

    console.log('[Startup] Database ready, starting server...');

    // Initialize TitleFolder table
    try {
      await TitleFolder.initTable();
      console.log('[Startup] TitleFolder table initialized');
    } catch (err) {
      console.log('[Startup] TitleFolder table may already exist');
    }

    // Initialize BrandingSettings table and migrate columns
    try {
      await BrandingSettings.initTable();
      console.log('[Startup] BrandingSettings table initialized');
    } catch (err) {
      console.log('[Startup] BrandingSettings table may already exist');
    }

    // OPTIMIZATION: Run database optimization
    try {
      console.log('[Startup] Running database optimization...');
      const { runOptimizations } = require('./db/optimizeDatabase');
      await runOptimizations();
      console.log('[Startup] ✅ Database optimization completed');
    } catch (optError) {
      console.warn('[Startup] Database optimization failed (non-critical):', optError.message);
    }
  } catch (dbError) {
    console.error('[Startup] Database initialization error:', dbError.message);
    console.error('[Startup] Attempting to continue - tables might already exist');
  }

  httpServer = app.listen(port, '0.0.0.0', async () => {
    // CRITICAL: Signal to PM2 IMMEDIATELY that server is listening and ready!
    if (process.send) {
      try {
        process.send('ready');
        console.log('[Startup] Sent ready signal to PM2');
      } catch (e) {}
    }

    const ipAddresses = getLocalIpAddresses();
    console.log(`OzangLive running at:`);
    if (ipAddresses && ipAddresses.length > 0) {
      ipAddresses.forEach(ip => {
        console.log(`  http://${ip}:${port}`);
      });
    } else {
      console.log(`  http://localhost:${port}`);
    }

    // FIXED: Don't reset live streams on startup - let syncStreamStatuses handle it
    // The old code was resetting ALL live streams to offline, even if FFmpeg was still running
    // This caused status mismatch when the app restarted but streams were still active
    try {
      const liveStreams = await Stream.findAll(null, 'live');
      if (liveStreams && liveStreams.length > 0) {
        console.log(`[Startup] Found ${liveStreams.length} streams marked as 'live' in database`);
        console.log('[Startup] Status will be verified by syncStreamStatuses after scheduler init');
        // Don't reset here - syncStreamStatuses will check if FFmpeg is actually running
      }
    } catch (error) {
      console.error('[Startup] Error checking live streams:', error.message);
    }

    // Initialize scheduler
    try {
      schedulerService.init(streamingService);
    } catch (error) {
      console.error('Error initializing scheduler:', error.message);
      // Don't crash - scheduler can be retried
    }

    // Initialize recurring broadcast schedule service
    try {
      console.log('[Startup] Initializing recurring schedule service...');
      await scheduleService.init();
    } catch (error) {
      console.error('[Startup] Error initializing recurring schedule service:', error.message);
      // Don't crash - schedule service can be retried
    }

    // Initialize YouTube Token Auto-Refresh Scheduler
    // Automatically refreshes OAuth tokens every 4 hours to prevent 7-day expiry
    try {
      console.log('[Startup] Starting YouTube token auto-refresh scheduler...');
      const tokenRefreshInterval = tokenRefreshScheduler.start();
      if (tokenRefreshInterval) {
        activeIntervals.push(tokenRefreshInterval);
      }
      console.log('[Startup] YouTube token auto-refresh scheduler started');
    } catch (error) {
      console.error('[Startup] Error starting token refresh scheduler:', error.message);
      // Don't crash - scheduler can be retried
    }

    // Initialize YouTube Auto-Sync Background Scheduler
    // Automatically synchronizes upcoming and active YouTube broadcasts every 60 seconds (zero CPU overhead)
    try {
      console.log('[Startup] Starting YouTube auto-sync background scheduler...');
      const autoSyncInterval = youtubeAutoSyncScheduler.start();
      if (autoSyncInterval) {
        activeIntervals.push(autoSyncInterval);
      }
      console.log('[Startup] YouTube auto-sync background scheduler started');
    } catch (error) {
      console.error('[Startup] Error starting YouTube auto-sync scheduler:', error.message);
    }

    // Initialize YouTube task scheduler
    // DISABLED: YouTube Task Scheduler (missing database tables causing errors)
    // This scheduler was querying youtube_scheduled_tasks table every 60 seconds
    // causing SQLITE_ERROR and performance issues. Enable only if you need
    // YouTube video management features by uncommenting the code below.
    try {
      console.log('[Startup] YouTube task scheduler DISABLED (enable in code if needed)');
      // youtubeTaskScheduler.start();
    } catch (error) {
      console.error('[Startup] Error initializing YouTube task scheduler:', error.message);
      // Don't crash - scheduler can be retried
    }

    // Auto-cleanup any old completed template streams to keep Control Room clean
    try {
      if (typeof streamingService.cleanupAllCompletedTemplateStreams === 'function') {
        const cleanupRes = await streamingService.cleanupAllCompletedTemplateStreams();
        if (cleanupRes && cleanupRes.deletedCount > 0) {
          console.log(`[Startup] Auto-cleaned ${cleanupRes.deletedCount} old completed template stream(s) from Control Room`);
        }
      }
    } catch (cleanupStartupErr) {
      console.warn('[Startup] Warning during initial template streams cleanup:', cleanupStartupErr.message);
    }

    console.log('[Startup] Skipping initial sync - status will be managed by events');
    console.log('OzangLive startup complete');
  });

  // Handle server errors
  httpServer.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`[Startup] Port ${port} is already in use. Please close the other application or use a different port.`);
      process.exit(1);
    } else {
      console.error('[Startup] Server error:', error);
      process.exit(1);
    }
  });

  // OPTIMIZED: Reduced timeouts to prevent resource exhaustion
  httpServer.timeout = 5 * 60 * 1000; // 5 minutes (was 30)
  httpServer.keepAliveTimeout = 2 * 60 * 1000; // 2 minutes (was 30)
  httpServer.headersTimeout = 65 * 1000; // 65 seconds (must be > keepAliveTimeout)

  // Limit max connections to prevent resource exhaustion on 1GB VPS
  httpServer.maxConnections = 100;
}

// Start the server
startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
