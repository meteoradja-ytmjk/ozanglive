const { spawn, exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const projectRoot = path.resolve(__dirname, '..');
const tempDir = path.join(projectRoot, 'temp');
if (!fs.existsSync(tempDir)) {
  try { fs.mkdirSync(tempDir, { recursive: true }); } catch (_) {}
}
const { getFFmpegPath, getFFprobePath } = require('../utils/ffmpegPath');
const schedulerService = require('./schedulerService');
const LiveLimitService = require('./liveLimitService');
const youtubeStatusSync = require('./youtubeStatusSync');
const rtmpHealthMonitor = require('./rtmpHealthMonitor');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db/database');
const Stream = require('../models/Stream');
const Playlist = require('../models/Playlist');
const { calculateDurationSeconds, calculateRemainingDuration, formatDuration } = require('../utils/durationCalculator');
const ffmpegPath = getFFmpegPath();
const ffprobePath = getFFprobePath();
console.log('[StreamingService] Using FFmpeg at:', ffmpegPath);
const Video = require('../models/Video');
const Audio = require('../models/Audio');
const activeStreams = new Map();
const streamLogs = new Map();
const streamRetryCount = new Map();
// IMPROVED: For unlimited streams (once without duration), allow infinite retries
// For timed streams, use standard retry limit
const MAX_RETRY_ATTEMPTS = 20; // Generous CONSECUTIVE-failure budget for timed streams (resets to 0 on each successful reconnect)
const MAX_RETRY_ATTEMPTS_UNLIMITED = Number.MAX_SAFE_INTEGER; // Unlimited streams run indefinitely until manually stopped
const manuallyStoppingStreams = new Set();
const pendingReconnectTimeouts = new Map();

function isManuallyStopping(streamId) {
  return manuallyStoppingStreams.has(streamId);
}
const MAX_LOG_LINES = 50; // OPTIMIZED: Reduced from 100 to 50 to save memory

// MEMORY LEAK FIX: Hard limits for all Maps to prevent unbounded growth
const MAX_STREAM_LOGS_SIZE = 100; // Maximum number of streams to keep logs for
const MAX_RETRY_COUNT_SIZE = 100; // Maximum retry count entries
const MAX_DURATION_INFO_SIZE = 200; // Maximum duration tracking entries
const MAX_ORIGINAL_TIMING_SIZE = 200; // Maximum original timing entries
const MAX_PIDS_SIZE = 200; // Maximum PID entries
const MAX_MANUAL_STOPPING_SIZE = 50; // Maximum manual stopping entries

// Duration tracking for automatic stream termination
// Structure: { streamId: { startTime: Date, durationMs: number, expectedEndTime: Date } }
const streamDurationInfo = new Map();

// Original start time tracking for reconnect duration calculation
// When a stream is started for the FIRST time, we store its start time here.
// On reconnect, we use this to calculate remaining duration instead of resetting.
// Structure: { streamId: { originalStartTime: Date, originalDurationMs: number } }
const streamOriginalTiming = new Map();

// PID tracking for FFmpeg process verification
// Structure: { streamId: pid }
const streamPids = new Map();

// MEMORY MANAGEMENT: Periodic cleanup of stale entries
// This prevents memory leaks from orphaned entries
const CLEANUP_INTERVAL = 2 * 60 * 60 * 1000; // Every 2 hours - more aggressive cleanup

// PROCESS HEALTH CHECK: Verify FFmpeg processes are still running
// This catches cases where FFmpeg dies without triggering exit event
// IMPROVED: Reduced from 5 minutes to 1 minute for faster detection on unlimited streams
const PROCESS_CHECK_INTERVAL = 1 * 60 * 1000; // Every 1 minute - faster detection for auto-reconnect

// Track cleanup and health check interval IDs for proper shutdown
let cleanupIntervalId = null;
let healthCheckIntervalId = null;

/**
 * Handle unlist replay on stream end
 * Checks if the stream has YouTube broadcast settings with unlistReplayOnEnd enabled
 * Uses delayed retry mechanism to wait for YouTube replay processing
 * @param {Object} stream - Stream object from database
 */
async function handleUnlistReplayOnEnd(stream) {
  if (!stream || !stream.youtube_broadcast_id) return;
  
  try {
    // Lazy require to avoid circular dependency
    const unlistReplayService = require('./unlistReplayService');
    
    // Use the new service which handles delayed retry logic
    await unlistReplayService.handleStreamEnd(stream);
  } catch (err) {
    console.error(`[StreamingService] Error handling unlist replay:`, err.message);
  }
}

/**
 * End YouTube live broadcast when stream ends or is stopped manually.
 * Transitions broadcast to 'complete' on YouTube so YouTube Studio / dashboard
 * stops running and goes offline immediately.
 * @param {Object} stream - Stream object from database
 * @param {string} [broadcastIdHint] - Optional broadcastId if already known
 * @returns {Promise<Object>}
 */
async function endYouTubeBroadcastForStream(stream, broadcastIdHint) {
  if (!stream) return { success: false, error: 'No stream provided' };

  // Determine if stream is YouTube-related
  const isYouTube = stream.platform === 'YouTube' || Boolean(stream.youtube_broadcast_id) || Boolean(broadcastIdHint);
  if (!isYouTube) {
    return { success: false, error: 'Not a YouTube stream' };
  }

  try {
    let broadcastId = broadcastIdHint || stream.youtube_broadcast_id;
    if (!broadcastId && typeof youtubeStatusSync !== 'undefined' && typeof youtubeStatusSync.getBroadcastId === 'function') {
      broadcastId = youtubeStatusSync.getBroadcastId(stream.id);
    }

    // Resolve YouTube credentials
    const YouTubeCredentials = require('../models/YouTubeCredentials');
    let credentials = null;

    if (stream.youtube_account_id) {
      credentials = await YouTubeCredentials.findById(stream.youtube_account_id);
    }
    if (!credentials && stream.user_id) {
      credentials = await YouTubeCredentials.findByUserId(stream.user_id);
    }
    if (!credentials && stream.user_id) {
      const allCreds = await YouTubeCredentials.findAllByUserId(stream.user_id);
      if (allCreds && allCreds.length > 0) {
        credentials = allCreds[0];
      }
    }

    if (!credentials) {
      console.warn(`[StreamingService] Cannot end YouTube broadcast: No YouTube credentials found for user ${stream.user_id}`);
      return { success: false, error: 'No YouTube credentials' };
    }

    const youtubeService = require('./youtubeService');
    const clientId = credentials.clientId || credentials.client_id;
    const clientSecret = credentials.clientSecret || credentials.client_secret;
    const refreshToken = credentials.refreshToken || credentials.refresh_token;

    const accessToken = await youtubeService.getAccessTokenSafe(
      clientId,
      clientSecret,
      refreshToken,
      credentials.id
    );

    if (!accessToken) {
      console.warn(`[StreamingService] Cannot end YouTube broadcast: Failed to obtain access token for credentials ${credentials.id}`);
      return { success: false, error: 'Failed to obtain access token' };
    }

    // If still no broadcastId, try searching by stream_key
    if (!broadcastId && stream.stream_key) {
      try {
        console.log(`[StreamingService] Searching broadcast by stream key for stream ${stream.id}...`);
        const found = await youtubeService.findBroadcastByStreamKey(accessToken, stream.stream_key);
        if (found && found.broadcastId) {
          broadcastId = found.broadcastId;
          try {
            await Stream.update(stream.id, { youtube_broadcast_id: broadcastId });
            stream.youtube_broadcast_id = broadcastId;
          } catch (updateErr) {
            // ignore
          }
        }
      } catch (findErr) {
        console.warn(`[StreamingService] Error finding broadcast by stream key: ${findErr.message}`);
      }
    }

    if (!broadcastId) {
      console.log(`[StreamingService] No YouTube broadcastId found to end for stream ${stream.id}`);
      return { success: false, error: 'No broadcast ID found' };
    }

    console.log(`[StreamingService] Ending YouTube broadcast ${broadcastId} for stream ${stream.id}...`);
    const endResult = await youtubeService.endBroadcast(accessToken, broadcastId);
    console.log(`[StreamingService] End YouTube broadcast result for ${broadcastId}:`, endResult);

    try {
      const finalStatus = (endResult && endResult.lifeCycleStatus) ? endResult.lifeCycleStatus : 'complete';
      await Stream.update(stream.id, { 
        youtube_lifecycle_status: finalStatus,
        status: 'completed'
      });
    } catch (statusUpdateErr) {
      // ignore
    }

    if (stream.user_id && typeof global.invalidateBroadcastsCache === 'function') {
      global.invalidateBroadcastsCache(stream.user_id);
    }

    return endResult;
  } catch (error) {
    console.error(`[StreamingService] Error ending YouTube broadcast for stream ${stream?.id}:`, error.message);
    if (stream?.user_id && typeof global.invalidateBroadcastsCache === 'function') {
      global.invalidateBroadcastsCache(stream.user_id);
    }
    return { success: false, error: error.message };
  }
}

/**
 * Ensure stream has an active, upcoming or live YouTube broadcast (not 'complete' or deleted).
 * For recurring daily streams or rebroadcasts, once a YouTube broadcast transitions to 'complete',
 * it CANNOT be reused. This function detects completed/revoked/missing broadcasts and automatically
 * finds an upcoming broadcast or creates a fresh upcoming broadcast for today's session,
 * binding it to the same stream key.
 * @param {Object} stream - Stream model instance
 */
async function ensureFreshYouTubeBroadcastForStream(stream) {
  if (!stream) return;
  const isYouTube = stream.platform === 'YouTube' || Boolean(stream.youtube_broadcast_id);
  if (!isYouTube) return;

  try {
    const YouTubeCredentials = require('../models/YouTubeCredentials');
    const YouTubeBroadcastSettings = require('../models/YouTubeBroadcastSettings');
    let credentials = null;
    if (stream.youtube_account_id) {
      credentials = await YouTubeCredentials.findById(stream.youtube_account_id);
    }
    if (!credentials && stream.user_id) {
      credentials = await YouTubeCredentials.findByUserId(stream.user_id);
    }
    if (!credentials && stream.user_id) {
      const allCreds = await YouTubeCredentials.findAllByUserId(stream.user_id);
      if (allCreds && allCreds.length > 0) credentials = allCreds[0];
    }
    if (!credentials) return;

    const youtubeService = require('./youtubeService');
    const clientId = credentials.clientId || credentials.client_id;
    const clientSecret = credentials.clientSecret || credentials.client_secret;
    const refreshToken = credentials.refreshToken || credentials.refresh_token;

    const accessToken = await youtubeService.getAccessTokenSafe(clientId, clientSecret, refreshToken, credentials.id);
    if (!accessToken) return;

    // CRITICAL FIX: NEVER create fresh YouTube broadcasts on stream reconnect
    if (isReconnect(stream.id)) {
      console.log(`[StreamingService] Stream #${stream.id} is reconnecting. Preserving existing YouTube broadcast (${stream.youtube_broadcast_id || 'none'}).`);
      return;
    }

    // CRITICAL FIX: Once and Unlimited streams are single broadcast events.
    // If they already have a youtube_broadcast_id, NEVER create additional/unwanted broadcasts!
    const isOnceOrUnlimited = !stream.schedule_type || stream.schedule_type === 'once' || isUnlimitedStream(stream);
    if (isOnceOrUnlimited && stream.youtube_broadcast_id) {
      console.log(`[StreamingService] Stream #${stream.id} is a once/unlimited broadcast with existing ID ${stream.youtube_broadcast_id}. Will NOT create duplicate broadcast.`);
      return;
    }

    let needsNewBroadcast = false;
    let oldStatus = null;

    if (stream.youtube_broadcast_id) {
      const currentBroadcast = await youtubeService.getBroadcastDetails(accessToken, stream.youtube_broadcast_id);
      if (!currentBroadcast) {
        console.log(`[StreamingService] Broadcast ${stream.youtube_broadcast_id} not found on YouTube.`);
        if (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') {
          needsNewBroadcast = true;
        } else {
          return;
        }
      } else {
        oldStatus = currentBroadcast.status?.lifeCycleStatus;
        if (oldStatus === 'complete' || oldStatus === 'completed' || oldStatus === 'revoked') {
          if (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') {
            console.log(`[StreamingService] Broadcast ${stream.youtube_broadcast_id} is in terminal state '${oldStatus}'. Needs fresh broadcast for recurring schedule.`);
            needsNewBroadcast = true;
          } else {
            console.log(`[StreamingService] Broadcast ${stream.youtube_broadcast_id} is in terminal state '${oldStatus}' for once/unlimited stream #${stream.id}. Will NOT create unwanted broadcast.`);
            return;
          }
        } else {
          // Broadcast is valid and upcoming / live / ready / testing / created
          return;
        }
      }
    } else {
      // Platform is YouTube but has no broadcastId linked (e.g. created via delayed 'Jadwal Live')
      needsNewBroadcast = true;
    }

    if (!needsNewBroadcast) return;

    console.log(`[StreamingService] Resolving fresh YouTube broadcast for stream #${stream.id} ("${stream.title}")...`);
    addStreamLog(stream.id, `[YouTube] Mempersiapkan siaran YouTube baru sesaat sebelum live dimulai...`);

    // 1. Try finding an existing upcoming broadcast on this channel that matches this stream key
    let matchingBroadcast = null;
    try {
      const upcomingList = await youtubeService.listBroadcasts(accessToken, 'upcoming');
      if (Array.isArray(upcomingList) && upcomingList.length > 0) {
        if (stream.stream_key) {
          for (const item of upcomingList) {
            const bId = item.id;
            const bDetails = await youtubeService.getBroadcastDetails(accessToken, bId);
            const bStreamId = bDetails?.contentDetails?.boundStreamId;
            if (bStreamId) {
              const bStream = await youtubeService.getBoundStreamDetails(accessToken, bStreamId);
              if (bStream && bStream.streamKey && bStream.streamKey.trim() === stream.stream_key.trim()) {
                matchingBroadcast = item;
                break;
              }
            }
          }
        }
      }
    } catch (findErr) {
      console.warn(`[StreamingService] Warning looking for upcoming broadcasts:`, findErr.message);
    }

    if (matchingBroadcast) {
      console.log(`[StreamingService] Re-linked stream #${stream.id} to existing upcoming broadcast: ${matchingBroadcast.id}`);
      addStreamLog(stream.id, `[YouTube] Terhubung ke siaran upcoming di YouTube Studio: ${matchingBroadcast.id}`);
      stream.youtube_broadcast_id = matchingBroadcast.id;
      stream.youtube_lifecycle_status = 'ready';
      await Stream.update(stream.id, {
        youtube_broadcast_id: matchingBroadcast.id,
        youtube_lifecycle_status: 'ready'
      }).catch(() => {});
      return;
    }

    // 2. Fetch saved broadcast settings from DB if available (e.g., from scheduled_stream_X or previous settings)
    let savedSettings = null;
    try {
      const db = require('../db/database').getDb();
      const placeholderId = `scheduled_stream_${stream.id}`;
      savedSettings = await new Promise((resolve) => {
        db.get(
          `SELECT * FROM youtube_broadcast_settings 
           WHERE broadcast_id = ? OR broadcast_id = ? OR (user_id = ? AND (title = ? OR title_folder_id = ?))
           ORDER BY id DESC LIMIT 1`,
          [placeholderId, stream.youtube_broadcast_id || '', stream.user_id, stream.title || '', stream.title_folder_id || ''],
          (err, row) => resolve(row)
        );
      });
    } catch (sErr) {
      console.warn('[StreamingService] Warning fetching saved broadcast settings:', sErr.message);
    }

    // 3. No matching upcoming broadcast found; automatically create a fresh broadcast!
    console.log(`[StreamingService] Creating a fresh YouTube broadcast for scheduled stream #${stream.id}...`);
    let parsedTags = [];
    const rawTags = stream.tags || savedSettings?.tags;
    if (rawTags) {
      try {
        parsedTags = typeof rawTags === 'string' ? JSON.parse(rawTags) : rawTags;
      } catch (_) {
        parsedTags = String(rawTags).split(',').map(t => t.trim()).filter(Boolean);
      }
    }

    const { replaceTitlePlaceholders } = require('../utils/recurringUtils');
    const finalTitle = replaceTitlePlaceholders(stream.title || savedSettings?.title || 'Live Stream', new Date());
    const finalDescription = replaceTitlePlaceholders(stream.description || savedSettings?.description || '', new Date());
    const scheduledStartTime = new Date(Date.now() + 60 * 1000).toISOString();
    const finalPrivacy = stream.privacy_status || savedSettings?.privacy_status || savedSettings?.original_privacy_status || 'unlisted';
    const finalCategory = stream.category_id || savedSettings?.category_id || '22';
    const isDualStream = Boolean(stream.dual_stream || savedSettings?.dual_stream);
    const isAlteredContent = Boolean(savedSettings?.altered_content);
    const isEnableDvr = Boolean(stream.enable_dvr || savedSettings?.enable_dvr);
    let resolvedStreamId = stream.stream_id || null;
    let targetStreamKey = (stream.stream_key || '').trim() || null;

    // Check template if streamId or streamKey not fully present on stream record
    if ((!resolvedStreamId || !targetStreamKey) && (stream.template_id || savedSettings?.template_id)) {
      try {
        const BroadcastTemplate = require('../models/BroadcastTemplate');
        const tmpl = await BroadcastTemplate.findById(stream.template_id || savedSettings?.template_id);
        if (tmpl) {
          if (!resolvedStreamId && tmpl.stream_id) resolvedStreamId = tmpl.stream_id;
          if (!targetStreamKey && tmpl.stream_key) targetStreamKey = tmpl.stream_key;
        }
      } catch (_) {}
    }

    console.log(`[StreamingService] Creating fresh YouTube broadcast with streamId: ${resolvedStreamId || 'none'}, streamKey: ${targetStreamKey ? '***' : 'none'}`);

    const created = await youtubeService.createBroadcast(accessToken, {
      title: finalTitle,
      description: finalDescription,
      scheduledStartTime,
      privacyStatus: finalPrivacy,
      streamId: resolvedStreamId,
      streamKey: targetStreamKey,
      tags: parsedTags,
      categoryId: finalCategory,
      enableAutoStart: true,
      enableAutoStop: savedSettings && savedSettings.enable_auto_stop !== undefined ? (savedSettings.enable_auto_stop === 1 || savedSettings.enable_auto_stop === true) : false,
      dualStream: isDualStream,
      alteredContent: isAlteredContent,
      enableDvr: isEnableDvr
    });

    if (created && created.broadcastId) {
      console.log(`[StreamingService] ✅ Successfully created fresh YouTube broadcast ${created.broadcastId} for stream #${stream.id}`);
      addStreamLog(stream.id, `[YouTube] ✅ Siaran baru dibuat otomatis (${created.broadcastId}), siap tayang di YouTube Studio!`);

      stream.youtube_broadcast_id = created.broadcastId;
      stream.youtube_lifecycle_status = 'ready';
      // Synchronize stream_key to the confirmed streamKey bound to the new YouTube broadcast
      if (created.streamKey) stream.stream_key = created.streamKey;
      if (created.rtmpUrl) stream.rtmp_url = created.rtmpUrl;

      await Stream.update(stream.id, {
        youtube_broadcast_id: created.broadcastId,
        youtube_lifecycle_status: 'ready',
        stream_key: stream.stream_key,
        rtmp_url: stream.rtmp_url
      }).catch(() => {});

      // Safe upload thumbnail helper (with 25-second timeout and internal retry in youtubeService)
      const safeUploadThumb = (buf) => Promise.race([
        youtubeService.uploadThumbnail(accessToken, created.broadcastId, buf),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Thumbnail upload timeout after 25s')), 25000))
      ]);

      let finalThumbPath = savedSettings?.thumbnail_path || null;
      let finalThumbIndex = (savedSettings?.thumbnail_index !== undefined && savedSettings.thumbnail_index !== null)
        ? (parseInt(savedSettings.thumbnail_index, 10) || 0)
        : 0;

      // Upload thumbnail if available
      try {
        const thumbFolder = savedSettings?.thumbnail_folder;
        const pinnedThumb = savedSettings?.pinned_thumbnail || savedSettings?.pinnedThumbnail || null;
        const specificThumb = savedSettings?.thumbnail_path || null;
        let uploaded = false;

        // Priority 1: Use pinned thumbnail if explicitly set!
        if (pinnedThumb) {
          const absPath = (/^\/?uploads[\/\\]/i.test(pinnedThumb) || !path.isAbsolute(pinnedThumb) || !fs.existsSync(pinnedThumb))
            ? path.join(__dirname, '..', 'public', pinnedThumb.replace(/^\/+/, ''))
            : pinnedThumb;
          if (fs.existsSync(absPath)) {
            const buf = fs.readFileSync(absPath);
            await safeUploadThumb(buf);
            console.log(`[StreamingService] ✅ Uploaded pinned thumbnail for fresh broadcast ${created.broadcastId}: ${pinnedThumb}`);
            uploaded = true;
            finalThumbPath = pinnedThumb;
          } else {
            console.warn(`[StreamingService] ⚠️ Pinned thumbnail not found on disk: ${absPath}`);
          }
        }

        // Priority 2: Use user-selected thumbnail if explicitly chosen (overrides automatic folder rotation)
        if (!uploaded && specificThumb) {
          const absPath = (/^\/?uploads[\/\\]/i.test(specificThumb) || !path.isAbsolute(specificThumb) || !fs.existsSync(specificThumb))
            ? path.join(__dirname, '..', 'public', specificThumb.replace(/^\/+/, ''))
            : specificThumb;
          if (fs.existsSync(absPath)) {
            const buf = fs.readFileSync(absPath);
            await safeUploadThumb(buf);
            console.log(`[StreamingService] ✅ Uploaded user-selected thumbnail for fresh broadcast ${created.broadcastId}: ${specificThumb}`);
            uploaded = true;
            finalThumbPath = specificThumb;

            // Advance GLOBAL stream_key_folder_mapping so future rotations smoothly continue after this thumbnail
            try {
              const currentFolder = String(thumbFolder !== undefined && thumbFolder !== null ? thumbFolder : '').trim();
              const globalStreamKeyId = '__GLOBAL__' + currentFolder;
              const nextIndex = finalThumbIndex + 1;
              const db = require('../db/database').getDb();
              await new Promise((resolve) => {
                db.run(
                  `INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
                   VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id, stream_key_id) DO UPDATE SET
                     thumbnail_index = excluded.thumbnail_index,
                     folder_name = excluded.folder_name,
                     updated_at = CURRENT_TIMESTAMP`,
                  [stream.user_id, globalStreamKeyId, currentFolder, nextIndex],
                  () => resolve()
                );
              });
              console.log(`[StreamingService] Advanced global rotation index to ${nextIndex} after user-selected thumbnail`);
            } catch (idxErr) {
              console.warn('[StreamingService] Warning advancing global rotation index:', idxErr.message);
            }
          } else {
            console.warn(`[StreamingService] ⚠️ User-selected thumbnail not found on disk: ${absPath}`);
          }
        }

        // Priority 3: Sequential rotation from folder ONLY IF no pinned and no user-selected thumbnail
        if (!uploaded && thumbFolder !== undefined && thumbFolder !== null) {
          const scheduleService = require('./scheduleService');
          const currentFolder = String(thumbFolder).trim();
          const globalStreamKeyId = '__GLOBAL__' + currentFolder;
          const db = require('../db/database').getDb();

          // Read latest GLOBAL thumbnail index for this folder from stream_key_folder_mapping
          let currentIndex = 0;
          const globalMapping = await new Promise((resolve) => {
            db.get(
              `SELECT thumbnail_index FROM stream_key_folder_mapping WHERE user_id = ? AND stream_key_id = ?`,
              [stream.user_id, globalStreamKeyId],
              (err, row) => resolve(row)
            );
          });

          if (globalMapping && globalMapping.thumbnail_index !== undefined && globalMapping.thumbnail_index !== null) {
            currentIndex = parseInt(globalMapping.thumbnail_index, 10) || 0;
          } else if (savedSettings?.thumbnail_index !== undefined && savedSettings.thumbnail_index !== null) {
            currentIndex = parseInt(savedSettings.thumbnail_index, 10) || 0;
          }

          const thumbRes = await scheduleService.getSequentialThumbnailFromFolder(stream.user_id, currentFolder, currentIndex);
          if (thumbRes && thumbRes.path) {
            const absPath = (/^\/?uploads[\/\\]/i.test(thumbRes.path) || !path.isAbsolute(thumbRes.path) || !fs.existsSync(thumbRes.path))
              ? path.join(__dirname, '..', 'public', thumbRes.path.replace(/^\/+/, ''))
              : thumbRes.path;
            if (fs.existsSync(absPath)) {
              const buf = fs.readFileSync(absPath);
              await safeUploadThumb(buf);
              console.log(`[StreamingService] ✅ Uploaded rotated thumbnail for fresh broadcast ${created.broadcastId}: ${thumbRes.path} (index: ${currentIndex} -> ${thumbRes.newIndex})`);
              uploaded = true;
              finalThumbPath = thumbRes.path;
              finalThumbIndex = thumbRes.newIndex;

              // Persist next index in GLOBAL stream_key_folder_mapping so rotation never gets stuck
              await new Promise((resolve) => {
                db.run(
                  `INSERT INTO stream_key_folder_mapping (user_id, stream_key_id, folder_name, thumbnail_index, updated_at)
                   VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                   ON CONFLICT(user_id, stream_key_id) DO UPDATE SET
                     thumbnail_index = excluded.thumbnail_index,
                     folder_name = excluded.folder_name,
                     updated_at = CURRENT_TIMESTAMP`,
                  [stream.user_id, globalStreamKeyId, currentFolder, thumbRes.newIndex],
                  () => resolve()
                );
              });

              // Also advance template thumbnail_index if linked to a broadcast template
              if (stream.template_id || savedSettings?.template_id) {
                try {
                  const BroadcastTemplate = require('../models/BroadcastTemplate');
                  await BroadcastTemplate.updateThumbnailIndex(stream.template_id || savedSettings.template_id, thumbRes.newIndex);
                  console.log(`[StreamingService] ✅ Updated template thumbnail_index to: ${thumbRes.newIndex}`);
                } catch (_) {}
              }
            }
          }
        }
      } catch (thumbErr) {
        console.warn(`[StreamingService] Warning uploading thumbnail for broadcast ${created.broadcastId}:`, thumbErr.message);
      }

      // Upsert full settings with the newly created broadcast ID
      try {
        await YouTubeBroadcastSettings.upsert({
          broadcastId: created.broadcastId,
          userId: stream.user_id,
          accountId: credentials.id,
          title: finalTitle,
          description: finalDescription,
          categoryId: finalCategory,
          privacyStatus: finalPrivacy,
          enableAutoStart: true,
          enableAutoStop: savedSettings && savedSettings.enable_auto_stop !== undefined ? Boolean(savedSettings.enable_auto_stop) : false,
          enableDvr: isEnableDvr,
          unlistReplayOnEnd: savedSettings ? Boolean(savedSettings.unlist_replay_on_end) : true,
          originalPrivacyStatus: finalPrivacy,
          thumbnailFolder: savedSettings?.thumbnail_folder !== undefined ? savedSettings.thumbnail_folder : null,
          thumbnailIndex: finalThumbIndex,
          thumbnailPath: finalThumbPath,
          pinnedThumbnail: savedSettings?.pinned_thumbnail || savedSettings?.pinnedThumbnail || null,
          alteredContent: isAlteredContent ? 1 : 0,
          dualStream: isDualStream ? 1 : 0,
          verticalStreamKey: savedSettings?.vertical_stream_key || null,
          tags: parsedTags.length > 0 ? JSON.stringify(parsedTags) : null,
          titleFolderId: stream.title_folder_id || savedSettings?.title_folder_id || null,
          audioId: stream.audio_id || savedSettings?.audio_id || null,
          videoId: stream.video_id || savedSettings?.video_id || null
        });
      } catch (saveErr) {
        console.warn('[StreamingService] Warning upserting broadcast settings:', saveErr.message);
      }

      if (typeof global.invalidateBroadcastsCache === 'function') {
        global.invalidateBroadcastsCache(stream.user_id);
      }
    }
  } catch (err) {
    console.error(`[StreamingService] Error ensuring fresh YouTube broadcast for stream #${stream?.id}:`, err.message);
    addStreamLog(stream?.id, `[YouTube] Catatan siaran: ${err.message}`);
  }
}

/**
 * Synchronize stream_key and rtmp_url from YouTube broadcast's bound liveStream before starting FFmpeg.
 * This guarantees that FFmpeg is pushing video to the EXACT stream key YouTube Studio is expecting.
 * @param {Object} stream - Stream model instance
 */
async function syncYouTubeStreamKeyBeforeStart(stream) {
  if (!stream || !stream.youtube_broadcast_id) return;
  try {
    const YouTubeCredentials = require('../models/YouTubeCredentials');
    let credentials = null;
    if (stream.youtube_account_id) {
      credentials = await YouTubeCredentials.findById(stream.youtube_account_id);
    }
    if (!credentials && stream.user_id) {
      credentials = await YouTubeCredentials.findByUserId(stream.user_id);
    }
    if (!credentials) return;

    const youtubeService = require('./youtubeService');
    const clientId = credentials.clientId || credentials.client_id;
    const clientSecret = credentials.clientSecret || credentials.client_secret;
    const refreshToken = credentials.refreshToken || credentials.refresh_token;

    const accessToken = await youtubeService.getAccessTokenSafe(clientId, clientSecret, refreshToken, credentials.id);
    if (!accessToken) return;

    const broadcast = await youtubeService.getBroadcastDetails(accessToken, stream.youtube_broadcast_id);
    const boundStreamId = broadcast?.contentDetails?.boundStreamId;
    if (!boundStreamId) return;

    const boundStream = await youtubeService.getBoundStreamDetails(accessToken, boundStreamId);
    if (boundStream && boundStream.streamKey) {
      const liveKey = boundStream.streamKey.trim();
      const liveRtmp = (boundStream.rtmpUrl || 'rtmp://a.rtmp.youtube.com/live2').trim();
      // GUARANTEE SYNC TO BOUND STREAM KEY:
      // If the broadcast is bound to a specific liveStream on YouTube, FFmpeg MUST stream to that exact stream key
      if (liveKey && stream.stream_key !== liveKey) {
        console.log(`[StreamingService] Synchronized stream key for stream #${stream.id} to bound YouTube stream key (was: ${stream.stream_key ? '***' : 'empty'} -> now: ***)`);
        stream.stream_key = liveKey;
        if (liveRtmp) stream.rtmp_url = liveRtmp;
        await Stream.update(stream.id, {
          stream_key: liveKey,
          rtmp_url: liveRtmp
        }).catch(() => {});
      } else if (liveRtmp && stream.rtmp_url !== liveRtmp) {
        stream.rtmp_url = liveRtmp;
        await Stream.update(stream.id, { rtmp_url: liveRtmp }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn(`[StreamingService] Warning in syncYouTubeStreamKeyBeforeStart for stream ${stream.id}:`, err.message);
  }
}

/**
 * Ensure YouTube live broadcast is truly synchronized and transitions to 'live' on YouTube Studio / YouTube.com.
 * Runs asynchronously after FFmpeg starts pushing RTMP data.
 * @param {Object} stream - Stream object
 * @param {string} [broadcastIdHint] - Optional broadcastId
 */
async function ensureYouTubeBroadcastLive(stream, broadcastIdHint) {
  if (!stream) return;
  const isYouTube = stream.platform === 'YouTube' || Boolean(stream.youtube_broadcast_id) || Boolean(broadcastIdHint);
  if (!isYouTube) return;

  const streamId = stream.id;
  let broadcastId = broadcastIdHint || stream.youtube_broadcast_id;

  try {
    const YouTubeCredentials = require('../models/YouTubeCredentials');
    let credentials = null;
    if (stream.youtube_account_id) {
      credentials = await YouTubeCredentials.findById(stream.youtube_account_id);
    }
    if (!credentials && stream.user_id) {
      credentials = await YouTubeCredentials.findByUserId(stream.user_id);
    }
    if (!credentials) {
      console.warn(`[StreamingService.ensureLive] No YouTube credentials found for stream #${streamId}`);
      return;
    }

    const youtubeService = require('./youtubeService');
    const clientId = credentials.clientId || credentials.client_id;
    const clientSecret = credentials.clientSecret || credentials.client_secret;
    const refreshToken = credentials.refreshToken || credentials.refresh_token;

    const accessToken = await youtubeService.getAccessTokenSafe(clientId, clientSecret, refreshToken, credentials.id);
    if (!accessToken) {
      console.warn(`[StreamingService.ensureLive] Failed to obtain access token for stream #${streamId}`);
      return;
    }

    // If still no broadcastId, try finding by stream_key
    if (!broadcastId && stream.stream_key) {
      const found = await youtubeService.findBroadcastByStreamKey(accessToken, stream.stream_key);
      if (found && found.broadcastId) {
        broadcastId = found.broadcastId;
        stream.youtube_broadcast_id = broadcastId;
        await Stream.update(streamId, { youtube_broadcast_id: broadcastId }).catch(() => {});
      }
    }

    if (!broadcastId) {
      console.log(`[StreamingService.ensureLive] No YouTube broadcastId found for stream #${streamId} - streaming directly to RTMP key`);
      return;
    }

    console.log(`[StreamingService.ensureLive] Initializing YouTube Studio live synchronization for stream #${streamId} (broadcast: ${broadcastId})...`);
    addStreamLog(streamId, `[YouTube] Menghubungkan ke YouTube Studio (${broadcastId})...`);

    // Give FFmpeg 5 seconds to establish RTMP handshake and send initial keyframes
    await new Promise(r => setTimeout(r, 5000));

    // Poll and transition broadcast to 'live' (25 attempts x 4s = 100s max to allow YouTube CDN buffer)
    const liveResult = await youtubeService.startBroadcastLive(accessToken, broadcastId, 25, 4000);

    if (liveResult && liveResult.success) {
      console.log(`[StreamingService.ensureLive] ✅ Stream #${streamId} broadcast ${broadcastId} is verified LIVE on YouTube.com!`);
      addStreamLog(streamId, `[YouTube] ✅ Siaran SINKRON LIVE di dashboard YouTube Studio!`);
      await Stream.update(streamId, { youtube_lifecycle_status: 'live' }).catch(() => {});
    } else {
      console.warn(`[StreamingService.ensureLive] ⚠️ YouTube broadcast status for ${broadcastId}: ${liveResult?.lifeCycleStatus || 'unknown'}, note: ${liveResult?.error || 'transition pending'}`);
      addStreamLog(streamId, `[YouTube] Status siaran YouTube: ${liveResult?.lifeCycleStatus || 'live starting'}`);
      if (liveResult?.lifeCycleStatus) {
        await Stream.update(streamId, { youtube_lifecycle_status: liveResult.lifeCycleStatus }).catch(() => {});
      }
    }
  } catch (err) {
    console.error(`[StreamingService.ensureLive] Error during YouTube Studio sync for stream #${streamId}:`, err.message);
    addStreamLog(streamId, `[YouTube] Sinkronisasi dashboard YouTube: ${err.message}`);
  }
}

/**
 * Clean up stale entries from Maps to prevent memory leaks
 * Only removes entries for streams that are no longer active
 * ENHANCED: Added hard limits to prevent unbounded growth
 */
async function cleanupStaleMaps() {
  try {
    const activeIds = new Set(activeStreams.keys());
    let cleaned = 0;
    
    // Clean streamLogs for inactive streams (keep last 10 entries for debugging)
    for (const [id] of streamLogs) {
      if (!activeIds.has(id)) {
        streamLogs.delete(id);
        cleaned++;
      }
    }
    
    // HARD LIMIT: If streamLogs exceeds max size, remove oldest entries
    if (streamLogs.size > MAX_STREAM_LOGS_SIZE) {
      const entriesToRemove = streamLogs.size - MAX_STREAM_LOGS_SIZE;
      const keys = Array.from(streamLogs.keys());
      for (let i = 0; i < entriesToRemove; i++) {
        streamLogs.delete(keys[i]);
        cleaned++;
      }
      console.log(`[StreamingService] Hard limit: Removed ${entriesToRemove} old log entries`);
    }
    
    // Clean streamRetryCount for inactive streams
    for (const [id] of streamRetryCount) {
      if (!activeIds.has(id)) {
        streamRetryCount.delete(id);
        cleaned++;
      }
    }
    
    // HARD LIMIT: If streamRetryCount exceeds max size
    if (streamRetryCount.size > MAX_RETRY_COUNT_SIZE) {
      const entriesToRemove = streamRetryCount.size - MAX_RETRY_COUNT_SIZE;
      const keys = Array.from(streamRetryCount.keys());
      for (let i = 0; i < entriesToRemove; i++) {
        streamRetryCount.delete(keys[i]);
        cleaned++;
      }
    }
    
    // Clean streamDurationInfo for inactive streams
    for (const [id] of streamDurationInfo) {
      if (!activeIds.has(id)) {
        streamDurationInfo.delete(id);
        cleaned++;
      }
    }
    
    // HARD LIMIT: If streamDurationInfo exceeds max size
    if (streamDurationInfo.size > MAX_DURATION_INFO_SIZE) {
      const entriesToRemove = streamDurationInfo.size - MAX_DURATION_INFO_SIZE;
      const keys = Array.from(streamDurationInfo.keys());
      for (let i = 0; i < entriesToRemove; i++) {
        streamDurationInfo.delete(keys[i]);
        cleaned++;
      }
    }
    
    // Clean streamOriginalTiming for inactive streams
    // IMPORTANT: Only clean if stream is also NOT in 'live' status in DB
    // During reconnect, stream is removed from activeStreams but originalTiming must persist
    // BUG FIX #10: Use parallel queries instead of sequential await-in-loop
    const inactiveTimingIds = [];
    for (const [id] of streamOriginalTiming) {
      if (!activeIds.has(id)) {
        inactiveTimingIds.push(id);
      }
    }
    if (inactiveTimingIds.length > 0) {
      const streamChecks = await Promise.all(
        inactiveTimingIds.map(id => Stream.findById(id).catch(() => null))
      );
      inactiveTimingIds.forEach((id, index) => {
        const stream = streamChecks[index];
        if (!stream || stream.status !== 'live') {
          streamOriginalTiming.delete(id);
          cleaned++;
        }
      });
    }
    
    // HARD LIMIT: If streamOriginalTiming exceeds max size
    if (streamOriginalTiming.size > MAX_ORIGINAL_TIMING_SIZE) {
      const entriesToRemove = streamOriginalTiming.size - MAX_ORIGINAL_TIMING_SIZE;
      const keys = Array.from(streamOriginalTiming.keys());
      for (let i = 0; i < entriesToRemove; i++) {
        streamOriginalTiming.delete(keys[i]);
        cleaned++;
      }
    }
    
    // Clean streamPids for inactive streams
    for (const [id] of streamPids) {
      if (!activeIds.has(id)) {
        streamPids.delete(id);
        cleaned++;
      }
    }
    
    // HARD LIMIT: If streamPids exceeds max size
    if (streamPids.size > MAX_PIDS_SIZE) {
      const entriesToRemove = streamPids.size - MAX_PIDS_SIZE;
      const keys = Array.from(streamPids.keys());
      for (let i = 0; i < entriesToRemove; i++) {
        streamPids.delete(keys[i]);
        cleaned++;
      }
    }
    
    // Clean manuallyStoppingStreams for inactive streams
    for (const id of manuallyStoppingStreams) {
      if (!activeIds.has(id)) {
        manuallyStoppingStreams.delete(id);
        cleaned++;
      }
    }
    
    // HARD LIMIT: If manuallyStoppingStreams exceeds max size
    if (manuallyStoppingStreams.size > MAX_MANUAL_STOPPING_SIZE) {
      const entriesToRemove = manuallyStoppingStreams.size - MAX_MANUAL_STOPPING_SIZE;
      const ids = Array.from(manuallyStoppingStreams);
      for (let i = 0; i < entriesToRemove; i++) {
        manuallyStoppingStreams.delete(ids[i]);
        cleaned++;
      }
    }
    
    if (cleaned > 0) {
      console.log(`[StreamingService] Cleaned ${cleaned} stale entries from Maps`);
    }
    
    // Log memory usage after cleanup
    const memUsage = process.memoryUsage();
    const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
    console.log(`[StreamingService] Memory after cleanup: ${heapUsedMB}MB heap, ${activeStreams.size} active streams`);
  } catch (error) {
    console.error('[StreamingService] Error during cleanup:', error.message);
  }
}

// Start cleanup interval (will be tracked for proper shutdown)
cleanupIntervalId = setInterval(cleanupStaleMaps, CLEANUP_INTERVAL);

/**
 * Check if a specific process is still running by PID
 * @param {number} pid - Process ID to check
 * @returns {Promise<boolean>} True if process is running
 */
async function isProcessRunning(pid) {
  if (!pid) return false;
  
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32';
    const cmd = isWindows 
      ? `tasklist /FI "PID eq ${pid}" /NH`
      : `ps -p ${pid} -o pid=`;
    
    exec(cmd, { timeout: 5000 }, (error, stdout) => {
      if (error) {
        resolve(false);
        return;
      }
      // Check if PID is in output
      const hasProcess = stdout && stdout.includes(pid.toString());
      resolve(hasProcess);
    });
  });
}

/**
 * Periodic health check for all active streams
 * Verifies FFmpeg processes are still running and updates status if not
 * OPTIMIZED: Uses lightweight process.kill(pid, 0) first, only spawns external commands if needed
 */
async function checkStreamProcessHealth() {
  try {
    const activeStreamIds = Array.from(activeStreams.keys());
    
    if (activeStreamIds.length === 0) {
      return; // No active streams to check
    }
    
    console.log(`[ProcessHealthCheck] Checking ${activeStreamIds.length} active streams...`);
    
    for (const streamId of activeStreamIds) {
      try {
        const ffmpegProcess = activeStreams.get(streamId);
        
        // OPTIMIZED: Method 1 only - use process.kill(pid, 0) which is very lightweight
        // This is sufficient for processes we spawned ourselves
        let processAlive = false;
        if (ffmpegProcess && !ffmpegProcess.killed && ffmpegProcess.pid) {
          try {
            // Sending signal 0 checks if process exists without killing it
            // This is a synchronous, lightweight operation
            process.kill(ffmpegProcess.pid, 0);
            processAlive = true;
          } catch (e) {
            // Process doesn't exist (ESRCH) or no permission (EPERM)
            processAlive = false;
          }
        }
        
        if (!processAlive) {
          console.log(`[ProcessHealthCheck] Stream ${streamId}: FFmpeg process NOT running, checking if should reconnect`);
          
          // Check if stream still has remaining duration - if so, attempt reconnect
          const remainingMs = getOriginalRemainingMs(streamId);
          const shouldReconnect = remainingMs === null || remainingMs > 15000; // null = unlimited, or > 15s remaining
          
          if (shouldReconnect && !manuallyStoppingStreams.has(streamId)) {
            console.log(`[ProcessHealthCheck] Stream ${streamId}: Attempting auto-reconnect (remaining: ${remainingMs ? (remainingMs / 60000).toFixed(1) + ' min' : 'unlimited'})`);
            addStreamLog(streamId, `[AUTO-RECONNECT] Process health check detected FFmpeg stopped, reconnecting...`);
            
            // Clean up current state but preserve original timing for reconnect
            activeStreams.delete(streamId);
            streamPids.delete(streamId);
            clearDurationInfo(streamId);
            // DO NOT clear originalTiming - needed for reconnect duration calculation
            
            // Attempt reconnect
            try {
              const stream = await Stream.findById(streamId);
              if (stream && stream.status === 'live') {
                const isUnlimited = isUnlimitedStream(stream);
                const retryCount = streamRetryCount.get(streamId) || 0;
                const maxRetries = getMaxRetryAttempts(stream);
                if (isUnlimited || retryCount < maxRetries) {
                  streamRetryCount.set(streamId, retryCount + 1);
                  
                  // For unlimited streams, add exponential backoff with cap
                  const backoffDelay = isUnlimited 
                    ? Math.min(3000 + (retryCount * 2000), 30000) // 3s, 5s, 7s... max 30s
                    : 3000;
                  
                  console.log(`[ProcessHealthCheck] Stream ${streamId}: Waiting ${backoffDelay}ms before reconnect attempt #${retryCount + 1}${isUnlimited ? ' (unlimited mode)' : ''}`);
                  
                  await new Promise(resolve => setTimeout(resolve, backoffDelay));
                  
                  const result = await startStream(streamId);
                  if (result.success) {
                    console.log(`[ProcessHealthCheck] Stream ${streamId}: Auto-reconnect successful`);
                    addStreamLog(streamId, `[AUTO-RECONNECT] Reconnect successful (attempt #${retryCount + 1})`);
                    streamRetryCount.set(streamId, 0); // Reset retry count on success
                  } else {
                    console.error(`[ProcessHealthCheck] Stream ${streamId}: Auto-reconnect failed - ${result.error}`);
                    addStreamLog(streamId, `[AUTO-RECONNECT] Failed: ${result.error} (attempt #${retryCount + 1})`);
                  }
                } else {
                  console.log(`[ProcessHealthCheck] Stream ${streamId}: Max retry attempts reached (${maxRetries}), marking offline`);
                  addStreamLog(streamId, `[AUTO-RECONNECT] Max retries reached (${maxRetries}), stopping`);
                  clearOriginalTiming(streamId);
                  const newStatus = getStatusAfterStreamEnd(stream);
                  await Stream.updateStatus(streamId, newStatus, stream.user_id);
                  const updatedStream = await Stream.findById(streamId);
                  await saveStreamHistory(updatedStream);
                }
              } else {
                // Stream not found or not live - clean up
                clearOriginalTiming(streamId);
              }
            } catch (reconnectError) {
              console.error(`[ProcessHealthCheck] Stream ${streamId}: Reconnect error - ${reconnectError.message}`);
              // For unlimited streams, don't clear timing on error - we want to keep trying
              const stream = await Stream.findById(streamId).catch(() => null);
              if (!isUnlimitedStream(stream)) {
                clearOriginalTiming(streamId);
              }
            }
          } else {
            // Duration expired or manual stop - just clean up
            console.log(`[ProcessHealthCheck] Stream ${streamId}: FFmpeg not running, duration expired or manual stop`);
            activeStreams.delete(streamId);
            streamPids.delete(streamId);
            clearDurationInfo(streamId);
            clearOriginalTiming(streamId);
            
            // Update database status
            const stream = await Stream.findById(streamId);
            if (stream && stream.status === 'live') {
              const newStatus = getStatusAfterStreamEnd(stream);
              await Stream.updateStatus(streamId, newStatus, stream.user_id);
              console.log(`[ProcessHealthCheck] Updated stream ${streamId} status to '${newStatus}'`);
              addStreamLog(streamId, `Process health check: duration expired, status updated to '${newStatus}'`);
              
              // Save history
              const updatedStream = await Stream.findById(streamId);
              await saveStreamHistory(updatedStream);
              
              // Cancel any scheduled termination
              if (typeof schedulerService !== 'undefined' && schedulerService.handleStreamStopped) {
                schedulerService.handleStreamStopped(streamId);
              }
            }
          }
        } else {
          // Process is alive, log occasionally for debugging
          const durationInfo = getDurationInfo(streamId);
          if (durationInfo) {
            const remainingMs = getRemainingTime(streamId);
            const remainingMin = remainingMs ? (remainingMs / 60000).toFixed(1) : 'unlimited';
            console.log(`[ProcessHealthCheck] Stream ${streamId}: OK (remaining: ${remainingMin} min)`);
          }
        }
      } catch (streamError) {
        console.error(`[ProcessHealthCheck] Error checking stream ${streamId}:`, streamError.message);
      }
    }
    
    // Safety net: check if any streams are marked 'live' in DB but have no active FFmpeg process in memory
    try {
      const liveStreamsInDb = await Stream.findAll(null, 'live');
      if (Array.isArray(liveStreamsInDb) && liveStreamsInDb.length > 0) {
        for (const s of liveStreamsInDb) {
          if (activeStreams.has(s.id) || manuallyStoppingStreams.has(s.id)) {
            continue;
          }
          // Found an orphaned stream marked live in DB without an active process
          const remainingMs = getOriginalRemainingMs(s.id);
          let shouldKeepRunning = remainingMs === null || remainingMs > 15000;
          if (remainingMs === null && s.start_time) {
            const { calculateDurationSeconds } = require('../utils/durationCalculator');
            const durSeconds = (s.stream_duration_minutes && s.stream_duration_minutes > 0)
              ? s.stream_duration_minutes * 60
              : calculateDurationSeconds(s);
            if (durSeconds && durSeconds > 0) {
              const expectedEndTime = new Date(new Date(s.start_time).getTime() + durSeconds * 1000);
              shouldKeepRunning = (expectedEndTime.getTime() - Date.now()) > 15000;
            }
          }

          if (shouldKeepRunning) {
            const retries = streamRetryCount.get(s.id) || 0;
            const maxRetries = getMaxRetryAttempts(s);
            if (retries < maxRetries) {
              console.log(`[ProcessHealthCheck] Rescuing orphaned live stream #${s.id} ("${s.title}") - starting reconnect #${retries + 1}...`);
              addStreamLog(s.id, `[AUTO-RESCUE] Reconnecting inactive live stream...`);
              streamRetryCount.set(s.id, retries + 1);
              await startStream(s.id);
            }
          } else {
            console.log(`[ProcessHealthCheck] Live stream #${s.id} duration expired while inactive. Ending stream cleanly.`);
            const newStatus = getStatusAfterStreamEnd(s);
            await Stream.updateStatus(s.id, newStatus, s.user_id);
            await endYouTubeBroadcastForStream(s);
            clearOriginalTiming(s.id);
            clearDurationInfo(s.id);
          }
        }
      }
    } catch (dbRescueErr) {
      console.warn(`[ProcessHealthCheck] Warning checking DB live streams:`, dbRescueErr.message);
    }
  } catch (error) {
    console.error('[ProcessHealthCheck] Error during health check:', error.message);
  }
}

// Start process health check interval
healthCheckIntervalId = setInterval(checkStreamProcessHealth, PROCESS_CHECK_INTERVAL);

/**
 * Shutdown function to clean up all resources
 * Called during graceful shutdown from app.js
 */
function shutdown() {
  console.log('[StreamingService] Starting shutdown...');
  
  // Clear intervals
  if (cleanupIntervalId) {
    clearInterval(cleanupIntervalId);
    cleanupIntervalId = null;
  }
  if (healthCheckIntervalId) {
    clearInterval(healthCheckIntervalId);
    healthCheckIntervalId = null;
  }
  
  // Kill all active FFmpeg processes
  for (const [streamId, process] of activeStreams.entries()) {
    try {
      if (process && !process.killed) {
        console.log(`[StreamingService] Killing FFmpeg process for stream ${streamId}`);
        process.kill('SIGTERM');
        // Force kill after 5 seconds if not responding
        setTimeout(() => {
          if (!process.killed) {
            process.kill('SIGKILL');
          }
        }, 5000);
      }
    } catch (err) {
      console.error(`[StreamingService] Error killing process for stream ${streamId}:`, err.message);
    }
  }
  
  // Clear all Maps
  activeStreams.clear();
  streamLogs.clear();
  streamRetryCount.clear();
  streamDurationInfo.clear();
  streamOriginalTiming.clear();
  streamPids.clear();
  manuallyStoppingStreams.clear();
  
  console.log('[StreamingService] Shutdown complete');
}

/**
 * Check if any FFmpeg process is currently running
 * @returns {Promise<boolean>} True if any FFmpeg process is running
 */
async function isAnyFFmpegRunning() {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32';
    const cmd = isWindows 
      ? `tasklist /FI "IMAGENAME eq ffmpeg.exe" /NH`
      : `pgrep -x ffmpeg`;
    
    exec(cmd, { timeout: 5000 }, (error, stdout) => {
      if (error) {
        resolve(false);
        return;
      }
      // Check if any FFmpeg process found
      const hasFFmpeg = stdout && stdout.trim().length > 0;
      resolve(hasFFmpeg);
    });
  });
}

/**
 * Check if FFmpeg is streaming to a specific RTMP URL
 * Uses multiple methods to detect running FFmpeg processes
 * @param {string} streamKey - The stream key to search for
 * @returns {Promise<boolean>} True if FFmpeg process found streaming to this key
 */
async function isFFmpegStreamingToKey(streamKey) {
  if (!streamKey) return false;
  
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32';
    
    // On Linux, use ps with wide output to see full command line
    // Escape special characters in stream key for grep
    const escapedKey = streamKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    
    const cmd = isWindows 
      ? `wmic process where "name='ffmpeg.exe'" get commandline /format:list`
      : `ps auxww | grep ffmpeg | grep -v grep`;
    
    exec(cmd, { timeout: 10000, maxBuffer: 1024 * 1024 }, (error, stdout) => {
      if (error) {
        // Command failed - assume FFmpeg might still be running
        // Don't change status on error
        console.log(`[StreamingService] FFmpeg check command failed: ${error.message}`);
        resolve(true); // Assume running to be safe
        return;
      }
      
      if (!stdout || stdout.trim().length === 0) {
        // No FFmpeg processes at all
        resolve(false);
        return;
      }
      
      // Check if output contains the stream key
      const found = stdout.includes(streamKey);
      if (found) {
        console.log(`[StreamingService] Found FFmpeg process with stream key: ${streamKey.substring(0, 8)}...`);
      }
      resolve(found);
    });
  });
}

/**
 * Determine the correct status after a stream ends
 * For recurring streams (daily/weekly), status should be 'scheduled' so they can run again
 * For one-time streams (manual or template), status is 'completed'
 * 
 * @param {Object} stream - Stream object from database
 * @returns {string} The status to set ('completed' or 'scheduled')
 */
function getStatusAfterStreamEnd(stream) {
  if (!stream) return 'completed';

  // Handle recurring_enabled as both boolean and integer (SQLite stores as 0/1)
  const isRecurringEnabled = stream.recurring_enabled === true || stream.recurring_enabled === 1 || stream.recurring_enabled === '1';
  
  // For manual recurring streams (daily/weekly) that are enabled, set back to 'scheduled'
  if ((stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') && isRecurringEnabled) {
    console.log(`[StreamingService] Recurring stream ${stream.id} (${stream.schedule_type}) - setting status to 'scheduled'`);
    return 'scheduled';
  }
  
  // For one-time streams (manual or template), mark as 'completed'
  console.log(`[StreamingService] Stream ${stream.id} finished - setting status to 'completed'`);
  return 'completed';
}

/**
 * Check if a stream is configured for unlimited duration
 * A stream is unlimited if:
 * 1. schedule_type is 'once' (or not set)
 * 2. No stream_duration_minutes set (or set to 0/null)
 * 3. No end_time set
 * 
 * @param {Object} stream - Stream object from database
 * @returns {boolean} True if stream should run indefinitely
 */
function isUnlimitedStream(stream) {
  if (!stream) return false;
  
  // Explicit flags
  if (stream.is_24_7 === 1 || stream.is_24_7 === true || stream.is_unlimited === 1 || stream.is_unlimited === true || stream.isUnlimited === true || stream.isUnlimited === 'true') {
    return true;
  }

  const hasDuration = (stream.stream_duration_minutes && stream.stream_duration_minutes > 0) || 
                      (stream.stream_duration_hours && stream.stream_duration_hours > 0) || 
                      (stream.duration && stream.duration > 0);
  if (hasDuration) return false;

  const isOnce = !stream.schedule_type || stream.schedule_type === 'once';
  const hasEndTime = isOnce && stream.end_time && new Date(stream.end_time) > new Date();
  if (hasEndTime) return false;

  return true;
}

/**
 * Get the maximum retry attempts for a stream
 * Unlimited streams get virtually infinite retries
 * Timed streams get standard retry limit
 * 
 * @param {Object} stream - Stream object from database
 * @returns {number} Maximum retry attempts
 */
function getMaxRetryAttempts(stream) {
  if (isUnlimitedStream(stream)) {
    console.log(`[StreamingService] Stream ${stream?.id} is UNLIMITED - using infinite retry mode`);
    return MAX_RETRY_ATTEMPTS_UNLIMITED;
  }
  return MAX_RETRY_ATTEMPTS;
}

/**
 * Set duration info for a stream
 * @param {string} streamId - Stream ID
 * @param {Date} startTime - Stream start time
 * @param {number} durationMs - Duration in milliseconds
 * @returns {boolean} True if duration was set successfully
 */
function setDurationInfo(streamId, startTime, durationMs) {
  // Validate durationMs is positive
  if (!durationMs || durationMs <= 0) {
    console.log(`[StreamingService] Duration tracking skipped for stream ${streamId}: invalid duration (${durationMs}ms)`);
    return false;
  }
  
  const expectedEndTime = new Date(startTime.getTime() + durationMs);
  const minutes = durationMs / 60000;
  const seconds = durationMs / 1000;
  
  streamDurationInfo.set(streamId, {
    startTime,
    durationMs,
    expectedEndTime,
    originalDurationMs: durationMs // Store original for restart calculation
  });
  
  // Log with consistent format: "Duration set: X minutes (Y seconds)"
  console.log(`[StreamingService] Duration set: ${minutes.toFixed(1)} minutes (${seconds} seconds)`);
  console.log(`[StreamingService] Stream ${streamId} expected end: ${expectedEndTime.toISOString()}`);
  
  return true;
}

/**
 * Get duration info for a stream
 * @param {string} streamId - Stream ID
 * @returns {Object|null} Duration info or null if not set
 */
function getDurationInfo(streamId) {
  return streamDurationInfo.get(streamId) || null;
}

/**
 * Clear duration info for a stream
 * @param {string} streamId - Stream ID
 */
function clearDurationInfo(streamId) {
  if (streamDurationInfo.has(streamId)) {
    streamDurationInfo.delete(streamId);
    console.log(`[StreamingService] Duration tracking cleared for stream ${streamId}`);
  }
}

/**
 * Check if stream duration has been exceeded
 * @param {string} streamId - Stream ID
 * @returns {boolean} True if duration exceeded
 */
function isStreamDurationExceeded(streamId) {
  const info = getDurationInfo(streamId);
  if (!info || !info.expectedEndTime) {
    const origRemaining = getOriginalRemainingMs(streamId);
    if (origRemaining !== null) {
      return origRemaining <= 10000;
    }
    return false;
  }
  // Toleransi 10 detik agar packet boundaries FFmpeg (-t) tidak dianggap error/crash
  return (Date.now() + 10000) >= info.expectedEndTime.getTime();
}

/**
 * Get remaining time for a stream in milliseconds
 * @param {string} streamId - Stream ID
 * @returns {number|null} Remaining time in ms, or null if no duration set
 */
function getRemainingTime(streamId) {
  const info = getDurationInfo(streamId);
  if (!info || !info.expectedEndTime) return null;
  return Math.max(0, info.expectedEndTime.getTime() - Date.now());
}

/**
 * Check if stream is ending soon (less than 5 minutes remaining)
 * @param {string} streamId - Stream ID
 * @returns {boolean} True if ending soon
 */
function isStreamEndingSoon(streamId) {
  const remainingMs = getRemainingTime(streamId);
  if (remainingMs === null) return false;
  return remainingMs < 300000; // 5 minutes in ms
}

/**
 * Get original duration for a stream (for restart calculation)
 * @param {string} streamId - Stream ID
 * @returns {number|null} Original duration in ms, or null if not set
 */
function getOriginalDurationMs(streamId) {
  const info = getDurationInfo(streamId);
  if (!info) return null;
  return info.originalDurationMs || info.durationMs || null;
}

/**
 * Calculate remaining duration for stream restart
 * Uses the original start time and duration to calculate how much time is left
 * @param {string} streamId - Stream ID
 * @returns {number} Remaining duration in milliseconds (minimum 0)
 */
function calculateStreamRemainingDuration(streamId) {
  const info = getDurationInfo(streamId);
  if (!info || !info.startTime || !info.originalDurationMs) {
    return 0;
  }
  return calculateRemainingDuration(info.startTime, info.originalDurationMs);
}

/**
 * Set original timing for a stream (called only on FIRST start, not on reconnect)
 * This preserves the user's intended start time and total duration across reconnects.
 * @param {string} streamId - Stream ID
 * @param {Date} originalStartTime - The first time the stream started
 * @param {number} originalDurationMs - The total duration the user configured (in ms)
 */
function setOriginalTiming(streamId, originalStartTime, originalDurationMs) {
  if (!originalDurationMs || originalDurationMs <= 0) return;
  streamOriginalTiming.set(streamId, {
    originalStartTime,
    originalDurationMs
  });
  console.log(`[StreamingService] Original timing saved for stream ${streamId}: start=${originalStartTime.toISOString()}, duration=${(originalDurationMs / 60000).toFixed(1)} min`);
}

/**
 * Get the remaining duration for a stream based on original start time.
 * Used during reconnect to calculate how much time the stream should still run.
 * @param {string} streamId - Stream ID
 * @returns {number|null} Remaining duration in ms, or null if no original timing
 */
function getOriginalRemainingMs(streamId) {
  const timing = streamOriginalTiming.get(streamId);
  if (!timing) return null;
  const elapsed = Date.now() - timing.originalStartTime.getTime();
  const remaining = Math.max(0, timing.originalDurationMs - elapsed);
  return remaining;
}

/**
 * Clear original timing for a stream (called when stream fully ends - not on reconnect)
 * @param {string} streamId - Stream ID
 */
function clearOriginalTiming(streamId) {
  if (streamOriginalTiming.has(streamId)) {
    streamOriginalTiming.delete(streamId);
    console.log(`[StreamingService] Original timing cleared for stream ${streamId}`);
  }
}

/**
 * Check if this is a reconnect (original timing exists)
 * @param {string} streamId - Stream ID
 * @returns {boolean}
 */
function isReconnect(streamId) {
  return streamOriginalTiming.has(streamId);
}

function resolvePublicMediaPath(mediaFilePath) {
  if (!mediaFilePath || typeof mediaFilePath !== 'string') {
    throw new Error('Media filepath is missing');
  }

  const projectRoot = path.resolve(__dirname, '..');
  const normalizedMediaPath = mediaFilePath.replace(/\\/g, '/');
  const relativeMediaPath = normalizedMediaPath.replace(/^[\/]+/, '');
  const isPublicRelativePath = relativeMediaPath === 'public' || relativeMediaPath.startsWith('public/');
  const publicCandidate = isPublicRelativePath
    ? path.join(projectRoot, relativeMediaPath)
    : path.join(projectRoot, 'public', relativeMediaPath);

  // Most DB values are URL-style paths like /uploads/videos/foo.mp4. Those are
  // absolute to the web server, not absolute filesystem paths, so resolve them
  // under public/ before considering them as OS paths.
  if (fs.existsSync(publicCandidate)) {
    return publicCandidate;
  }

  if (path.isAbsolute(mediaFilePath) && fs.existsSync(mediaFilePath)) {
    return mediaFilePath;
  }

  return publicCandidate;
}

function formatConcatFilePath(mediaFilePath) {
  return String(mediaFilePath).replace(/\\/g, '/').replace(/'/g, "'\\''");
}

/**
 * Create a robust concat demuxer text file repeating all playlist audio files
 * so the live stream seamlessly loops through all tracks without stopping.
 */
function createConcatTextFallback(audioPaths, baseFile) {
  try {
    const listFile = baseFile.replace(/\.[^.]+$/, '') + '_playlist.txt';
    const lines = [];
    for (let r = 0; r < 200; r++) {
      for (const p of audioPaths) {
        lines.push(`file '${formatConcatFilePath(p)}'`);
      }
    }
    fs.writeFileSync(listFile, lines.join('\n'), 'utf8');
    console.log(`[StreamingService] ✅ Multi-track concat demuxer file ready (${audioPaths.length} tracks x 200 loops): ${listFile}`);
    return listFile;
  } catch (err) {
    console.error('[StreamingService] Failed to create concat text fallback:', err.message);
    return audioPaths[0];
  }
}

/**
 * Generate lightweight hash from list of audio file paths, sizes, and mtimes
 * to enable instant zero-overhead cache hits on subsequent starts.
 */
function getAudioPlaylistHash(audioPaths) {
  try {
    const crypto = require('crypto');
    let str = 'seamless_v2:';
    for (const p of audioPaths) {
      try {
        const stat = fs.statSync(p);
        str += `${p}:${stat.size}:${stat.mtimeMs};`;
      } catch (_) {
        str += `${p};`;
      }
    }
    return crypto.createHash('md5').update(str).digest('hex').slice(0, 12);
  } catch (_) {
    return 'default';
  }
}

function addStreamLog(streamId, message) {
  if (!streamLogs.has(streamId)) {
    streamLogs.set(streamId, []);
  }
  const logs = streamLogs.get(streamId);
  logs.push({
    timestamp: new Date().toISOString(),
    message
  });
  if (logs.length > MAX_LOG_LINES) {
    logs.shift();
  }
}

/**
 * Pre-render every audio file in a playlist into a single seamless AAC file.
 *
 * Why pre-render instead of relying on the concat demuxer at runtime?
 * MP3/AAC files have encoder delay/padding at file boundaries. The concat
 * demuxer just stitches packets, so listeners hear a small silence between
 * tracks. By decoding all inputs to PCM and re-encoding once, the track
 * boundaries become sample-accurate (gapless) and the resulting file can
 * then be looped cleanly during the live stream.
 *
 * Returns the path to the merged audio on success, or null on failure so the
 * caller can fall back to concat-demuxer mode without breaking the stream.
 */
function prerenderGaplessAudio(audioPaths, outputFile) {
  return new Promise((resolve) => {
    if (!Array.isArray(audioPaths) || audioPaths.length === 0) {
      return resolve(null);
    }
    if (audioPaths.length === 1) {
      return resolve(audioPaths[0]);
    }

    const outDir = path.dirname(outputFile);
    if (!fs.existsSync(outDir)) {
      try { fs.mkdirSync(outDir, { recursive: true }); } catch (_) {}
    }

    // 1. SMART CACHE HIT:
    // If outputFile already exists and has valid size, return immediately (0 ms!)
    if (fs.existsSync(outputFile)) {
      try {
        const outStat = fs.statSync(outputFile);
        if (outStat.size > 10000) {
          console.log('[StreamingService] ✅ Instant audio playlist cache hit! Using pre-merged audio:', outputFile);
          return resolve(outputFile);
        }
      } catch (_) {}
    }

    // 2. FAST-PATH FOR LARGE PLAYLISTS (>10 tracks):
    // Decoding 10+ tracks simultaneously in filter_complex can exceed 1GB VPS RAM or stall startup.
    // Use instant concat demuxer fallback so the live stream starts in 0ms without timeout.
    if (audioPaths.length > 10) {
      console.log(`[StreamingService] Playlist has ${audioPaths.length} tracks (>10); using instant concat playlist mode.`);
      return resolve(createConcatTextFallback(audioPaths, outputFile));
    }

    const tempOut = outputFile + '.tmp.m4a';
    try { if (fs.existsSync(tempOut)) fs.unlinkSync(tempOut); } catch (_) {}

    // 3. SEAMLESS CROSSFADE + SILENCE TRIM FILTER:
    // Normalize every track to 44.1kHz stereo, trim leading silence (zero extra RAM),
    // and smoothly crossfade (1.5s triangular curve) between consecutive tracks so
    // transitions feel completely seamless with zero audible pause/gap.
    const args = [];
    audioPaths.forEach((p) => {
      args.push('-i', p);
    });

    const normFilters = audioPaths.map((_, i) =>
      `[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo,aresample=44100:async=1,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-48dB[fnorm${i}]`
    );

    const crossfadeSteps = [];
    let prevLabel = 'fnorm0';
    for (let i = 1; i < audioPaths.length; i++) {
      const isLast = i === audioPaths.length - 1;
      const outLabel = isLast ? 'aout' : `cf${i}`;
      crossfadeSteps.push(`[${prevLabel}][fnorm${i}]acrossfade=d=1.5:c1=tri:c2=tri[${outLabel}]`);
      prevLabel = outLabel;
    }

    const filter = `${normFilters.join(';')};${crossfadeSteps.join(';')}`;

    args.push(
      '-filter_complex', filter,
      '-map', '[aout]',
      '-vn', '-sn', '-dn',
      '-c:a', 'aac',
      '-profile:a', 'aac_low',
      '-b:a', '128k',
      '-ar', '44100',
      '-ac', '2',
      '-movflags', '+faststart',
      '-y',
      tempOut
    );

    const proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrTail = '';
    let settled = false;
    const finish = (resPath) => {
      if (settled) return;
      settled = true;
      clearTimeout(mergeTimeout);
      resolve(resPath);
    };

    // Safety timeout (45s) so a slow/stalled audio merge never blocks stream startup
    const mergeTimeout = setTimeout(() => {
      console.warn(`[StreamingService] Audio merge timed out after 45s for ${audioPaths.length} tracks; falling back to instant concat playlist.`);
      try { proc.kill('SIGKILL'); } catch (_) {}
      try { if (fs.existsSync(tempOut)) fs.unlinkSync(tempOut); } catch (_) {}
      finish(createConcatTextFallback(audioPaths, outputFile));
    }, 45000);

    proc.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-4096);
    });

    proc.on('error', (err) => {
      console.error('[StreamingService] prerenderGaplessAudio spawn error:', err.message);
      // Fallback: Generate multi-track concat text file so all 10+ tracks still play!
      finish(createConcatTextFallback(audioPaths, outputFile));
    });

    proc.on('close', (code) => {
      if (settled) return;
      if (code === 0 && fs.existsSync(tempOut) && fs.statSync(tempOut).size > 1000) {
        try {
          if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile);
          fs.renameSync(tempOut, outputFile);
        } catch (_) {}
        console.log(`[StreamingService] ✅ Seamlessly merged ${audioPaths.length} audio tracks to: ${outputFile}`);
        finish(outputFile);
      } else {
        console.warn(`[StreamingService] Audio merge filter exit=${code} (stderr=${stderrTail.slice(-300)}). Activating multi-track concat playlist fallback...`);
        try { if (fs.existsSync(tempOut)) fs.unlinkSync(tempOut); } catch (_) {}
        // Fallback: Generate multi-track concat text file so all 10+ tracks still play!
        finish(createConcatTextFallback(audioPaths, outputFile));
      }
    });
  });
}

async function buildFFmpegArgsForAudioOnlyPlaylist(stream, playlist, durationSeconds, reconnecting = false) {
  const projectRoot = path.resolve(__dirname, '..');
  const rtmpUrl = `${stream.rtmp_url.replace(/\/$/, '')}/${stream.stream_key}`;

  const playlistAudios = (!reconnecting && (playlist.is_shuffle || playlist.shuffle))
    ? [...playlist.audios].sort(() => Math.random() - 0.5)
    : playlist.audios;

  const audioPaths = [];
  playlistAudios.forEach((audio) => {
    const audioPath = resolvePublicMediaPath(audio.filepath);
    if (fs.existsSync(audioPath)) {
      audioPaths.push(audioPath);
    }
  });

  if (audioPaths.length === 0) {
    throw new Error('All playlist audio files are missing on disk.');
  }

  let gaplessAudioFile = null;
  if (audioPaths.length === 1) {
    gaplessAudioFile = audioPaths[0];
  } else {
    const audioHash = getAudioPlaylistHash(audioPaths);
    const mergedAudioFile = path.join(projectRoot, 'temp', `playlist_${playlist.id}_${audioHash}.m4a`);
    const merged = await prerenderGaplessAudio(audioPaths, mergedAudioFile);
    gaplessAudioFile = merged || createConcatTextFallback(audioPaths, mergedAudioFile);
  }

  const shouldLoop = (stream.loop_video !== false && stream.loop_video !== 0 && stream.loop_video !== 'false') || (durationSeconds && durationSeconds > 0);

  const args = ['-re'];

  // Input 0: generated 1280x720 30fps black video canvas for RTMP live
  args.push('-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=30');

  // Input 1: audio file or concat list
  if (typeof gaplessAudioFile === 'string' && gaplessAudioFile.endsWith('.txt')) {
    args.push('-f', 'concat', '-safe', '0', '-i', gaplessAudioFile);
  } else {
    if (shouldLoop) {
      args.push('-stream_loop', '-1');
    }
    args.push('-i', gaplessAudioFile);
  }

  if (durationSeconds && durationSeconds > 0) {
    args.push('-t', String(durationSeconds));
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-tune', 'stillimage',
    '-b:v', '1500k',
    '-maxrate', '2000k',
    '-bufsize', '4000k',
    '-pix_fmt', 'yuv420p',
    '-g', '60',
    '-c:a', 'aac',
    '-profile:a', 'aac_low',
    '-b:a', '128k',
    '-ar', '44100',
    '-ac', '2',
    '-af', 'aresample=async=1:first_pts=0',
    '-map', '0:v:0',
    '-map', '1:a:0',
    '-avoid_negative_ts', 'make_zero',
    '-max_interleave_delta', '0',
    '-flvflags', 'no_duration_filesize',
    '-f', 'flv',
    rtmpUrl
  );

  return args;
}

/**
 * Safely format file path for concat demuxer
 */
function formatConcatFilePath(filePath) {
  return String(filePath).replace(/\\/g, '/').replace(/'/g, "'\\''");
}

/**
 * Check if a media file has at least one audio stream using ffprobe
 */
function checkMediaHasAudio(filePath) {
  return new Promise((resolve) => {
    const ffprobeBin = (typeof getFFprobePath === 'function' ? getFFprobePath() : null) || 'ffprobe';
    const proc = spawn(ffprobeBin, [
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_type',
      '-of', 'json',
      filePath
    ]);
    let out = '';
    proc.stdout.on('data', d => { out += d.toString(); });
    proc.on('close', code => {
      if (code === 0 && out) {
        try {
          const json = JSON.parse(out);
          if (json.streams && json.streams.length > 0) {
            return resolve(true);
          }
        } catch (_) {}
      }
      resolve(false);
    });
    proc.on('error', () => resolve(false));
  });
}

/**
 * Normalize an individual video clip to a strict standard format:
 * - 1280x720 30fps (scale with letterbox/pillarbox padding)
 * - H.264 High Profile, GOP=60 (2s keyframe)
 * - AAC-LC 128kbps 44.1kHz Stereo (injects silent audio if source has no sound)
 */
async function normalizeVideoClipForPlaylist(srcPath, outClipPath, { width = 1280, height = 720, fps = 30 } = {}) {
  const hasAudio = await checkMediaHasAudio(srcPath);

  return new Promise((resolve, reject) => {
    let args = [];
    const vf = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p`;

    if (hasAudio) {
      args = [
        '-i', srcPath,
        '-vf', vf,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', '22',
        '-g', String(fps * 2),
        '-keyint_min', String(fps),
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
        '-g', String(fps * 2),
        '-keyint_min', String(fps),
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
        reject(new Error(`Failed to normalize clip "${srcPath}": ${stderrText.slice(-300)}`));
      }
    });
    proc.on('error', reject);
  });
}

/**
 * Pre-render multiple video files in a playlist into a single seamless, glitch-free MP4 file.
 * Uses a bulletproof two-stage pipeline:
 * 1. Normalize each clip individually (handles mixed resolutions, FPS, and silent video).
 * 2. Concat demuxer stream-copy to flawlessly join all clips into a unified timeline.
 */
async function prerenderPlaylistVideos(videoPaths, outputFile) {
  if (!Array.isArray(videoPaths) || videoPaths.length === 0) {
    return null;
  }
  if (videoPaths.length === 1) {
    return videoPaths[0];
  }

  const outDir = path.dirname(outputFile);
  if (!fs.existsSync(outDir)) {
    try { fs.mkdirSync(outDir, { recursive: true }); } catch (_) {}
  }
  try { if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile); } catch (_) {}

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-v-norm-'));
  console.log(`[StreamingService] Pre-rendering ${videoPaths.length} playlist video(s) via two-stage normalizer...`);

  try {
    const normalizedClips = [];
    for (let i = 0; i < videoPaths.length; i++) {
      const clipOut = path.join(tempDir, `clip_${i}.mp4`);
      console.log(`[StreamingService] Normalizing playlist clip ${i + 1}/${videoPaths.length}: ${videoPaths[i]}`);
      await normalizeVideoClipForPlaylist(videoPaths[i], clipOut);
      normalizedClips.push(clipOut);
    }

    // Step 2: Instant stream-copy concat demuxer on guaranteed identical clips
    const concatTxt = path.join(tempDir, 'concat_list.txt');
    const lines = normalizedClips.map(p => `file '${formatConcatFilePath(p)}'`);
    fs.writeFileSync(concatTxt, lines.join('\n'), 'utf8');

    await new Promise((resolve, reject) => {
      const concatArgs = [
        '-f', 'concat',
        '-safe', '0',
        '-i', concatTxt,
        '-c', 'copy',
        '-movflags', '+faststart',
        '-y',
        outputFile
      ];
      const proc = spawn(ffmpegPath, concatArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderrText = '';
      proc.stderr.on('data', d => { stderrText = (stderrText + d.toString()).slice(-2048); });
      proc.on('close', code => {
        if (code === 0 && fs.existsSync(outputFile) && fs.statSync(outputFile).size > 5000) {
          console.log(`[StreamingService] ✅ Successfully merged all ${videoPaths.length} videos into: ${outputFile}`);
          resolve(outputFile);
        } else {
          reject(new Error(`Concat demuxer failed (code=${code}): ${stderrText.slice(-300)}`));
        }
      });
      proc.on('error', reject);
    });

    return outputFile;
  } catch (err) {
    console.error('[StreamingService] ❌ Two-stage pre-render error:', err.message);
    try { if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile); } catch (_) {}
    return null;
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
  }
}

// BUG FIX #8: Added reconnecting param so shuffle is NOT re-randomized on reconnect
async function buildFFmpegArgsForPlaylist(stream, playlist, durationOverrideSeconds = null, reconnecting = false) {
  const hasVideos = Array.isArray(playlist.videos) && playlist.videos.length > 0;
  const hasAudios = Array.isArray(playlist.audios) && playlist.audios.length > 0;

  if (!hasVideos && !hasAudios) {
    throw new Error(`Playlist is empty for playlist_id: ${stream.video_id}`);
  }
  
  const projectRoot = path.resolve(__dirname, '..');
  const rtmpUrl = `${stream.rtmp_url.replace(/\/$/, '')}/${stream.stream_key}`;
  
  // Calculate duration - prioritize override (used for reconnect with remaining time)
  // Then fall back to stream_duration_minutes directly
  let durationSeconds = null;
  
  if (durationOverrideSeconds && durationOverrideSeconds > 0) {
    durationSeconds = durationOverrideSeconds;
    console.log(`[StreamingService] Playlist using duration override (reconnect): ${durationSeconds} seconds (${(durationSeconds / 60).toFixed(1)} minutes)`);
  } else if (stream.stream_duration_minutes && stream.stream_duration_minutes > 0) {
    // Priority 1: stream_duration_minutes (most reliable)
    durationSeconds = stream.stream_duration_minutes * 60;
    console.log(`[StreamingService] Playlist using stream_duration_minutes: ${stream.stream_duration_minutes} minutes (${durationSeconds} seconds)`);
  } else {
    // Fallback to centralized calculator
    durationSeconds = calculateDurationSeconds(stream);
    if (durationSeconds) {
      console.log(`[StreamingService] Playlist using calculated duration: ${formatDuration(durationSeconds)}`);
    }
  }
  
  if (durationSeconds) {
    console.log(`[StreamingService] Playlist FFmpeg -t will be set to: ${durationSeconds} seconds (${durationSeconds / 60} minutes)`);
  } else {
    console.log('[StreamingService] No duration set for playlist - stream will run until playlist ends or loop exhausts');
  }

  // If playlist has only audios (0 videos), use audio-only playlist streaming
  if (!hasVideos && hasAudios) {
    return await buildFFmpegArgsForAudioOnlyPlaylist(stream, playlist, durationSeconds, reconnecting);
  }
  
  // BUG FIX #8: Only shuffle on first start; reconnect uses same order to avoid viewer-visible jumps
  const playlistVideos = (!reconnecting && (playlist.is_shuffle || playlist.shuffle))
    ? [...playlist.videos].sort(() => Math.random() - 0.5)
    : playlist.videos;
  const videoPaths = [];
  const missingVideos = [];

  playlistVideos.forEach((video) => {
    const videoPath = resolvePublicMediaPath(video.filepath);
    if (fs.existsSync(videoPath)) {
      videoPaths.push(videoPath);
      return;
    }

    missingVideos.push({ title: video.title || video.id || 'unknown', filepath: video.filepath, checkedPath: videoPath });
  });

  if (missingVideos.length > 0) {
    console.error(`[StreamingService] Playlist ${stream.video_id}: ${missingVideos.length} video file(s) missing.`);
    missingVideos.slice(0, 5).forEach((video) => {
      console.error(`[StreamingService] Missing playlist item: title=${video.title}, filepath=${video.filepath}, checked=${video.checkedPath}`);
    });
  }

  if (videoPaths.length === 0) {
    if (hasAudios) {
      return await buildFFmpegArgsForAudioOnlyPlaylist(stream, playlist, durationSeconds, reconnecting);
    }
    throw new Error('All playlist video files are missing on disk. Please re-upload or remove missing videos from this playlist.');
  }

  // Resolve audio files attached to the playlist (optional)
  const playlistAudios = Array.isArray(playlist.audios)
    ? (playlist.is_shuffle || playlist.shuffle
        ? [...playlist.audios].sort(() => Math.random() - 0.5)
        : playlist.audios)
    : [];
  const audioPaths = [];
  const missingAudios = [];

  playlistAudios.forEach((audio) => {
    const audioPath = resolvePublicMediaPath(audio.filepath);
    if (fs.existsSync(audioPath)) {
      audioPaths.push(audioPath);
      return;
    }
    missingAudios.push({ title: audio.title || audio.id || 'unknown', filepath: audio.filepath, checkedPath: audioPath });
  });

  if (missingAudios.length > 0) {
    console.error(`[StreamingService] Playlist ${stream.video_id}: ${missingAudios.length} audio file(s) missing on disk; they will be skipped.`);
    missingAudios.slice(0, 5).forEach((audio) => {
      console.error(`[StreamingService] Missing playlist audio: title=${audio.title}, filepath=${audio.filepath}, checked=${audio.checkedPath}`);
    });
  }

  // Also check if stream itself has audio_id selected
  if (audioPaths.length === 0 && stream.audio_id) {
    try {
      const Audio = require('../models/Audio');
      const audioPlaylist = await Playlist.findByIdWithMedia(stream.audio_id).catch(() => null);
      if (audioPlaylist && Array.isArray(audioPlaylist.audios) && audioPlaylist.audios.length > 0) {
        let extraAudios = [...audioPlaylist.audios];
        if ((audioPlaylist.is_shuffle || audioPlaylist.shuffle) && !reconnecting) {
          extraAudios.sort(() => Math.random() - 0.5);
        }
        extraAudios.forEach(a => {
          const ap = resolvePublicMediaPath(a.filepath);
          if (fs.existsSync(ap)) audioPaths.push(ap);
        });
      } else {
        const extraAudio = await Audio.findById(stream.audio_id).catch(() => null);
        if (extraAudio && extraAudio.filepath) {
          const ap = resolvePublicMediaPath(extraAudio.filepath);
          if (fs.existsSync(ap)) audioPaths.push(ap);
        }
      }
    } catch (_) {}
  }
  
  // Resolve target video file: 1 video -> use directly; multiple videos -> seamless pre-render
  let targetVideoFile = null;
  if (videoPaths.length === 1) {
    targetVideoFile = videoPaths[0];
  } else {
    const mergedVideoFile = path.join(projectRoot, 'temp', `playlist_${stream.id}_video_merged.mp4`);
    console.log(`[StreamingService] Pre-rendering ${videoPaths.length} playlist video file(s)...`);
    const merged = await prerenderPlaylistVideos(videoPaths, mergedVideoFile);
    if (merged) {
      targetVideoFile = merged;
      console.log(`[StreamingService] Video playlist pre-render ready: ${merged}`);
    } else {
      console.warn('[StreamingService] Video playlist pre-render failed, falling back to first video.');
      targetVideoFile = videoPaths[0];
    }
  }

  // Resolve target audio file
  let usePlaylistAudio = false;
  let gaplessAudioFile = null;

  if (audioPaths.length > 0) {
    if (audioPaths.length === 1) {
      gaplessAudioFile = audioPaths[0];
      usePlaylistAudio = true;
    } else {
      const audioHash = getAudioPlaylistHash(audioPaths);
      const mergedAudioFile = path.join(projectRoot, 'temp', `playlist_audio_${stream.id}_${audioHash}.m4a`);
      console.log(`[StreamingService] Processing ${audioPaths.length} playlist audio file(s)...`);
      const merged = await prerenderGaplessAudio(audioPaths, mergedAudioFile);
      if (merged) {
        gaplessAudioFile = merged;
        usePlaylistAudio = true;
      } else {
        gaplessAudioFile = createConcatTextFallback(audioPaths, mergedAudioFile);
        usePlaylistAudio = true;
      }
    }
  }

  const shouldLoopPlaylist = (stream.loop_video !== false && stream.loop_video !== 0 && stream.loop_video !== 'false') || (durationSeconds && durationSeconds > 0);

  const args = ['-re'];

  // Loop the video input infinitely when required
  if (shouldLoopPlaylist) {
    args.push('-stream_loop', '-1');
    args.push('-fflags', '+genpts+nobuffer');
  }
  args.push('-i', targetVideoFile);

  if (usePlaylistAudio && gaplessAudioFile) {
    if (typeof gaplessAudioFile === 'string' && gaplessAudioFile.endsWith('.txt')) {
      args.push('-f', 'concat', '-safe', '0', '-i', gaplessAudioFile);
    } else {
      if (shouldLoopPlaylist) {
        args.push('-stream_loop', '-1');
      }
      args.push('-i', gaplessAudioFile);
    }
    args.push('-map', '0:v:0', '-map', '1:a:0');
  } else {
    args.push('-map', '0:v:0', '-map', '0:a?');
  }

  // Stream-copy video directly for ~0% CPU, encode audio to standard YouTube AAC stereo
  args.push(
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-profile:a', 'aac_low',
    '-b:a', '128k',
    '-ar', '44100',
    '-ac', '2',
    '-af', 'aresample=async=1:first_pts=0',
    '-sn', '-dn'
  );

  // CRITICAL: -t must be placed BEFORE -f flv and output URL
  if (durationSeconds && durationSeconds > 0) {
    args.push('-t', durationSeconds.toString());
  }

  args.push('-avoid_negative_ts', 'make_zero');
  args.push('-max_interleave_delta', '0');
  args.push('-flvflags', 'no_duration_filesize');
  args.push('-f', 'flv');
  args.push(rtmpUrl);
  console.log(
    `[StreamingService] Playlist video stream ready (videos: ${videoPaths.length}, audio: ${usePlaylistAudio ? 'custom' : 'original'}, loop: ${shouldLoopPlaylist}, duration: ${durationSeconds ? durationSeconds + 's' : 'unlimited'})`
  );
  return args;
}

// BUG FIX #8: Pass reconnecting flag through to playlist builder
async function buildFFmpegArgs(stream, durationOverrideSeconds = null, reconnecting = false) {
  const streamWithVideo = await Stream.getStreamWithVideo(stream.id);
  
  if (streamWithVideo && streamWithVideo.video_type === 'playlist') {
    const Playlist = require('../models/Playlist');
    const playlist = await Playlist.findByIdWithMedia(stream.video_id);
    
    if (!playlist) {
      throw new Error(`Playlist not found for playlist_id: ${stream.video_id}`);
    }
    
    // BUG FIX #8: Pass reconnecting so playlist doesn't re-shuffle
    return await buildFFmpegArgsForPlaylist(stream, playlist, durationOverrideSeconds, reconnecting);
  }
  
  const video = await Video.findById(stream.video_id);
  if (!video) {
    throw new Error(`Video record not found in database for video_id: ${stream.video_id}`);
  }
  
  const videoPath = resolvePublicMediaPath(video.filepath);
  
  if (!fs.existsSync(videoPath)) {
    console.error(`[StreamingService] CRITICAL: Video file not found on disk.`);
    console.error(`[StreamingService] Checked path: ${videoPath}`);
    console.error(`[StreamingService] stream.video_id: ${stream.video_id}`);
    console.error(`[StreamingService] video.filepath (from DB): ${video.filepath}`);
    console.error(`[StreamingService] process.cwd(): ${process.cwd()}`);
    throw new Error('Video file not found on disk. Please check paths and file existence.');
  }
  
  // Check if audio is selected (supports single audio or audio playlist)
  let audioPath = null;
  if (stream.audio_id) {
    const Playlist = require('../models/Playlist');
    const audioPlaylist = await Playlist.findByIdWithMedia(stream.audio_id).catch(() => null);
    if (audioPlaylist && Array.isArray(audioPlaylist.audios) && audioPlaylist.audios.length > 0) {
      let playlistAudios = [...audioPlaylist.audios];
      if ((audioPlaylist.is_shuffle || audioPlaylist.shuffle) && !reconnecting) {
        for (let i = playlistAudios.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [playlistAudios[i], playlistAudios[j]] = [playlistAudios[j], playlistAudios[i]];
        }
      }
      const audioPaths = [];
      playlistAudios.forEach((a) => {
        const ap = resolvePublicMediaPath(a.filepath);
        if (fs.existsSync(ap)) audioPaths.push(ap);
      });
      if (audioPaths.length === 0) {
        throw new Error('All audio files in selected audio playlist are missing on disk.');
      }
      if (audioPaths.length === 1) {
        audioPath = audioPaths[0];
      } else {
        const audioHash = getAudioPlaylistHash(audioPaths);
        const mergedAudioFile = path.join(projectRoot, 'temp', `playlist_${audioPlaylist.id}_${audioHash}.m4a`);
        console.log(`[StreamingService] Processing ${audioPaths.length} tracks from audio playlist "${audioPlaylist.name}" for stream ${stream.id}...`);
        audioPath = await prerenderGaplessAudio(audioPaths, mergedAudioFile);
        if (!audioPath) {
          audioPath = createConcatTextFallback(audioPaths, mergedAudioFile);
        }
        console.log(`[StreamingService] Audio playlist input ready: ${audioPath}`);
      }
    } else {
      const audio = await Audio.findById(stream.audio_id);
      if (!audio) {
        throw new Error(`Audio not found for audio_id: ${stream.audio_id}`);
      }
      audioPath = resolvePublicMediaPath(audio.filepath);
      if (!fs.existsSync(audioPath)) {
        console.error(`[StreamingService] CRITICAL: Audio file not found on disk.`);
        console.error(`[StreamingService] Checked path: ${audioPath}`);
        throw new Error('Audio file not found on disk. Please check paths and file existence.');
      }
    }
  }
  
  const rtmpUrl = `${stream.rtmp_url.replace(/\/$/, '')}/${stream.stream_key}`;
  
  // Calculate duration - prioritize override (used for reconnect with remaining time)
  // Then fall back to stream_duration_minutes directly
  // This is critical for recurring streams where schedule_time/end_time may be stale
  let durationSeconds = null;
  
  if (durationOverrideSeconds && durationOverrideSeconds > 0) {
    durationSeconds = durationOverrideSeconds;
    console.log(`[StreamingService] FFmpeg using duration override (reconnect): ${durationSeconds} seconds (${(durationSeconds / 60).toFixed(1)} minutes)`);
  } else if (stream.stream_duration_minutes && stream.stream_duration_minutes > 0) {
    // Priority 1: stream_duration_minutes (most reliable)
    durationSeconds = stream.stream_duration_minutes * 60;
    console.log(`[StreamingService] FFmpeg using stream_duration_minutes: ${stream.stream_duration_minutes} minutes (${durationSeconds} seconds)`);
  } else {
    // Fallback to centralized calculator for other cases
    durationSeconds = calculateDurationSeconds(stream);
    if (durationSeconds) {
      console.log(`[StreamingService] FFmpeg using calculated duration: ${formatDuration(durationSeconds)}`);
    }
  }
  
  if (durationSeconds) {
    console.log(`[StreamingService] FFmpeg -t will be set to: ${durationSeconds} seconds (${durationSeconds / 60} minutes)`);
  } else {
    console.log('[StreamingService] No duration set for FFmpeg - stream will run indefinitely');
  }
  
  const isUnlimited = isUnlimitedStream(stream);

  // Build FFmpeg args based on whether audio is selected
  if (audioPath) {
    // Video + Audio merge with looping
    return buildFFmpegArgsWithAudio(videoPath, audioPath, rtmpUrl, durationSeconds, stream.loop_video, isUnlimited);
  } else {
    // Video only (preserve original audio)
    return buildFFmpegArgsVideoOnly(videoPath, rtmpUrl, durationSeconds, stream.loop_video, isUnlimited);
  }
}

/**
 * Build FFmpeg args for video + separate audio streaming
 * 
 * MINIMAL CPU (~1%) - Full copy mode
 * 
 * IMPORTANT: -t parameter must be placed BEFORE the output URL to limit output duration
 * When using -stream_loop -1, FFmpeg will loop input infinitely, but -t limits the OUTPUT duration
 */
function buildFFmpegArgsWithAudio(videoPath, audioPath, rtmpUrl, durationSeconds, loopVideo, isUnlimited = false) {
  const args = ['-re'];
  
  // Loop the video when user enabled loop, OR when a finite duration is set (to fill duration).
  // When loop is disabled and no duration is set, video plays once and stops naturally.
  const shouldLoopVideo = (loopVideo !== false && loopVideo !== 0 && loopVideo !== 'false') || (durationSeconds && durationSeconds > 0);
  if (shouldLoopVideo) {
    args.push('-stream_loop', '-1');
    args.push('-fflags', '+genpts+nobuffer');
  }
  args.push('-i', videoPath);
  
  // Audio input with loop (loops independently of video length)
  if (typeof audioPath === 'string' && audioPath.endsWith('.txt')) {
    args.push('-f', 'concat', '-safe', '0', '-i', audioPath);
  } else {
    args.push('-stream_loop', '-1');
    args.push('-i', audioPath);
  }
  
  // Map video from file 0, audio from file 1
  args.push('-map', '0:v:0', '-map', '1:a:0');
  // Copy video directly (0% CPU), encode audio to standard AAC stereo with dynamic sample sync
  args.push('-c:v', 'copy');
  args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2');
  args.push('-af', 'aresample=async=1:first_pts=0');
  args.push('-sn', '-dn');
  
  // CRITICAL: -t must be placed BEFORE -f flv and output URL
  // This limits the OUTPUT duration correctly
  if (durationSeconds && durationSeconds > 0) {
    args.push('-t', durationSeconds.toString());
    console.log(`[StreamingService] Audio-merge: duration limit set to ${durationSeconds} seconds (${durationSeconds / 60} minutes)`);
  }
  
  args.push('-avoid_negative_ts', 'make_zero');
  args.push('-max_interleave_delta', '0');
  args.push('-flvflags', 'no_duration_filesize');
  args.push('-f', 'flv');
  args.push(rtmpUrl);
  console.log(`[StreamingService] Audio-merge: copy video, AAC audio (loop=${shouldLoopVideo}, duration=${durationSeconds ? durationSeconds + 's' : 'unlimited'})`);
  return args;
}

/**
 * Build FFmpeg args for video only streaming
 * 
 * MINIMAL CPU (~1%) - Full copy mode
 * 
 * IMPORTANT: -t parameter must be placed BEFORE the output URL to limit output duration
 * When using -stream_loop -1, FFmpeg will loop input infinitely, but -t limits the OUTPUT duration
 */
function buildFFmpegArgsVideoOnly(videoPath, rtmpUrl, durationSeconds, loopVideo, isUnlimited = false) {
  const args = ['-re'];
  
  // Loop the video when user enabled loop, OR when a finite duration is set (to fill duration).
  // When loop is disabled and no duration is set, video plays once and stops naturally.
  const shouldLoopVideo = (loopVideo !== false && loopVideo !== 0 && loopVideo !== 'false') || (durationSeconds && durationSeconds > 0);
  if (shouldLoopVideo) {
    args.push('-stream_loop', '-1');
    args.push('-fflags', '+genpts+nobuffer');
  }
  args.push('-i', videoPath);
  if (shouldLoopVideo) {
    // When looping, copy video directly (0% CPU) and sync audio samples to prevent A/V timestamp drift over hours
    args.push('-map', '0:v:0', '-map', '0:a?');
    args.push('-c:v', 'copy');
    args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2');
    args.push('-af', 'aresample=async=1:first_pts=0');
  } else {
    args.push('-c', 'copy');
  }
  args.push('-sn', '-dn');
  
  // CRITICAL: -t must be placed BEFORE -f flv and output URL
  // This limits the OUTPUT duration correctly
  if (durationSeconds && durationSeconds > 0) {
    args.push('-t', durationSeconds.toString());
    console.log(`[StreamingService] Video-only: duration limit set to ${durationSeconds} seconds (${durationSeconds / 60} minutes)`);
  }
  
  args.push('-avoid_negative_ts', 'make_zero');
  args.push('-max_interleave_delta', '0');
  args.push('-flvflags', 'no_duration_filesize');
  args.push('-f', 'flv');
  args.push(rtmpUrl);
  console.log(`[StreamingService] Video-only: minimal copy (loop=${shouldLoopVideo}, duration=${durationSeconds ? durationSeconds + 's' : 'unlimited'})`);
  return args;
}

/**
 * Decide whether an FFmpeg startup failure is a transient network/RTMP error that
 * is worth retrying automatically. These are connection-level problems (the server
 * momentarily refused/closed the connection) rather than configuration mistakes.
 * @param {string} stderr - Captured FFmpeg stderr text
 * @returns {boolean}
 */
function isRetryableFFmpegError(stderr) {
  if (!stderr) return false;
  const text = stderr.toLowerCase();
  const retryablePatterns = [
    'input/output error',
    'i/o error',
    'connection refused',
    'connection timed out',
    'operation timed out',
    'timed out',
    'connection reset',
    'broken pipe',
    'end of file',
    'error opening output',
    'failed to connect',
    'rtmp_connect',
    'rtmp_readpacket',
    'server error',
    'temporary failure',
    'network is unreachable'
  ];
  return retryablePatterns.some((p) => text.includes(p));
}

/**
 * Turn a raw FFmpeg stderr dump into a short, human-friendly message (Indonesian)
 * so the UI shows something actionable instead of the full FFmpeg banner.
 * @param {string} stderr - Captured FFmpeg stderr text
 * @returns {string}
 */
function summarizeFFmpegError(stderr) {
  if (!stderr) return 'Gagal memulai stream. Coba lagi sebentar.';
  const text = stderr.toLowerCase();

  if (text.includes('input/output error') || text.includes('i/o error')) {
    return 'Tidak bisa terhubung ke server streaming (Input/output error). Pastikan live di platform sudah dibuat & siap menerima, lalu coba Play lagi.';
  }
  if (text.includes('connection refused')) {
    return 'Koneksi RTMP ditolak (Connection refused). Periksa RTMP URL dan Stream Key, lalu coba lagi.';
  }
  if (text.includes('connection timed out') || text.includes('operation timed out') || text.includes('timed out')) {
    return 'Koneksi ke server RTMP timeout. Periksa jaringan server lalu coba lagi.';
  }
  if (text.includes('connection reset') || text.includes('broken pipe')) {
    return 'Koneksi ke server RTMP terputus. Coba Play lagi dalam beberapa detik.';
  }
  if (text.includes('403') || text.includes('forbidden') || text.includes('unauthorized') || text.includes('access denied')) {
    return 'Stream Key ditolak server (akses ditolak). Periksa kembali Stream Key di platform.';
  }
  if (text.includes('404') || text.includes('not found')) {
    return 'Endpoint RTMP tidak ditemukan (404). Periksa kembali RTMP URL.';
  }
  if (text.includes('no such file') || text.includes('does not exist') || text.includes('not found on disk')) {
    return 'File video/audio tidak ditemukan di server. Coba unggah ulang media.';
  }
  if (text.includes('invalid data') || text.includes('moov atom not found') || text.includes('could not find codec')) {
    return 'File media bermasalah atau formatnya tidak didukung. Coba gunakan file lain.';
  }

  // Generic RTMP/output hint
  if (text.includes('rtmp') || text.includes('flv')) {
    return 'Gagal terhubung ke server streaming. Pastikan live di platform aktif lalu coba lagi.';
  }

  return 'Gagal memulai stream. Coba lagi sebentar.';
}

async function startStream(streamId, options = {}) {
  try {
    if (activeStreams.has(streamId)) {
      return { success: false, error: 'Stream is already active' };
    }
    const stream = await Stream.findById(streamId);
    if (!stream) {
      return { success: false, error: 'Stream not found' };
    }

    // PREVENT DUPLICATE LIVE: Check if another stream is already active with the same stream_key or youtube_broadcast_id
    for (const [activeId, activeData] of activeStreams.entries()) {
      if (String(activeId) !== String(streamId)) {
        if (stream.stream_key && activeData.stream?.stream_key && activeData.stream.stream_key === stream.stream_key) {
          console.warn(`[StreamingService] BLOCKED DUPLICATE: Stream #${streamId} cannot start because stream #${activeId} is already actively streaming to the same stream key!`);
          return { success: false, error: `Stream key sedang digunakan oleh live stream #${activeId}` };
        }
        if (stream.youtube_broadcast_id && activeData.stream?.youtube_broadcast_id && activeData.stream.youtube_broadcast_id === stream.youtube_broadcast_id) {
          console.warn(`[StreamingService] BLOCKED DUPLICATE: Stream #${streamId} cannot start because broadcast ${stream.youtube_broadcast_id} is already actively streaming on stream #${activeId}!`);
          return { success: false, error: `Broadcast YouTube sudah aktif di stream #${activeId}` };
        }
      }
    }
    
    // Check live limit before starting stream (exclude this stream so it doesn't block itself)
    const limitInfo = await LiveLimitService.validateAndGetInfo(stream.user_id, stream.id);
    if (!limitInfo.canStart) {
      console.log(`[StreamingService] User ${stream.user_id} has reached live limit (${limitInfo.activeStreams}/${limitInfo.effectiveLimit})`);
      return { 
        success: false, 
        error: limitInfo.message,
        limitReached: true,
        activeStreams: limitInfo.activeStreams,
        effectiveLimit: limitInfo.effectiveLimit
      };
    }
    
    const startTimeIso = new Date().toISOString();
    const streamStartTime = new Date(startTimeIso);
    
    // BUG FIX #2: Only reset retry counter on FIRST start, not on reconnect.
    // Resetting on reconnect caused the counter to never accumulate, allowing
    // infinite reconnect loops even when MAX_RETRY_ATTEMPTS was theoretically reached.
    const reconnecting = isReconnect(streamId);
    if (!reconnecting) {
      streamRetryCount.set(streamId, 0);
    }
    
    // If this is a reconnect, calculate remaining duration for FFmpeg -t parameter
    let durationOverrideSeconds = null;
    if (reconnecting) {
      const remainingMs = getOriginalRemainingMs(streamId);
      if (remainingMs !== null && remainingMs > 0) {
        durationOverrideSeconds = Math.ceil(remainingMs / 1000);
        console.log(`[StreamingService] RECONNECT: FFmpeg will use remaining duration: ${(remainingMs / 60000).toFixed(1)} minutes`);
      } else if (remainingMs !== null && remainingMs <= 0) {
        // Duration already exceeded - don't start
        console.log(`[StreamingService] RECONNECT: Duration already exceeded for stream ${streamId}, not starting`);
        clearOriginalTiming(streamId);
        return { success: false, error: 'Stream duration already exceeded' };
      }
    }
    
    // BUG FIX: Ensure fresh YouTube broadcast for recurring daily / once streams before starting FFmpeg
    // Skip redundant network pre-sync when starting immediately right after creating a fresh broadcast
    if ((stream.platform === 'YouTube' || stream.youtube_broadcast_id) && !options.skipYouTubePreSync) {
      try {
        await ensureFreshYouTubeBroadcastForStream(stream);
        await syncYouTubeStreamKeyBeforeStart(stream);
      } catch (keySyncErr) {
        console.warn(`[StreamingService] YouTube broadcast pre-sync warning for stream #${streamId}:`, keySyncErr.message);
      }
    }

    // BUG FIX #8: Pass reconnecting so playlist does NOT re-shuffle on reconnect
    const ffmpegArgs = await buildFFmpegArgs(stream, durationOverrideSeconds, reconnecting);
    const fullCommand = `${ffmpegPath} ${ffmpegArgs.join(' ')}`;
    addStreamLog(streamId, `Starting stream with command: ${fullCommand}`);
    console.log(`Starting stream: ${fullCommand}`);

    // YouTube (and other RTMP servers) sometimes reject the very first connection
    // attempt with a transient "Input/output error" even when everything is configured
    // correctly. Instead of failing immediately and showing a scary FFmpeg banner, we
    // retry the spawn a few times on transient network/RTMP errors so Play self-heals.
    const MAX_START_ATTEMPTS = 3;
    const START_RETRY_DELAY_MS = 1500;

    let ffmpegProcess = null;
    let startError = null;

    for (let attempt = 1; attempt <= MAX_START_ATTEMPTS; attempt++) {
      const proc = spawn(ffmpegPath, ffmpegArgs, {
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      // Wait for FFmpeg to confirm it's running before updating status
      let streamConfirmed = false;
      let earlyExitInfo = null;
      let earlyStderrBuffer = '';

      const onEarlyStderr = (data) => {
        if (!streamConfirmed) {
          earlyStderrBuffer = `${earlyStderrBuffer}${data.toString()}`.slice(-2000);
        }
      };
      proc.stderr.on('data', onEarlyStderr);

      // Set up early exit detection
      const earlyExitPromise = new Promise((resolve) => {
        proc.once('exit', (code, signal) => {
          if (!streamConfirmed) {
            earlyExitInfo = { kind: 'exit', code, signal, stderr: earlyStderrBuffer.trim() };
            resolve(false);
          }
        });
        proc.once('error', (err) => {
          if (!streamConfirmed) {
            earlyExitInfo = { kind: 'error', message: err.message, stderr: earlyStderrBuffer.trim() };
            resolve(false);
          }
        });
      });

      // Wait a short time to detect early failures
      const confirmationTimeout = new Promise((resolve) => {
        setTimeout(() => {
          if (!earlyExitInfo) {
            streamConfirmed = true;
            resolve(true);
          }
        }, 1200); // Wait 1.2 seconds to confirm FFmpeg is running
      });

      const isRunning = await Promise.race([earlyExitPromise, confirmationTimeout]);

      if (isRunning && !earlyExitInfo) {
        // Confirmed running. Detach the temporary early-stderr listener; the
        // permanent logging listener is attached further below.
        proc.stderr.removeListener('data', onEarlyStderr);
        ffmpegProcess = proc;
        startError = null;
        if (attempt > 1) {
          console.log(`[StreamingService] Stream ${streamId} started successfully on attempt ${attempt}`);
          addStreamLog(streamId, `Started successfully on attempt ${attempt}`);
        }
        break;
      }

      // This attempt failed. Build a clean message and decide whether to retry.
      const rawStderr = earlyExitInfo?.stderr || '';
      const retryable = earlyExitInfo?.kind === 'exit'
        ? isRetryableFFmpegError(rawStderr)
        : true; // spawn 'error' (e.g. transient OS-level) is worth a retry
      startError = earlyExitInfo?.kind === 'error' && !rawStderr
        ? `Gagal menjalankan FFmpeg: ${earlyExitInfo.message}`
        : summarizeFFmpegError(rawStderr);

      console.error(`[StreamingService] Start attempt ${attempt}/${MAX_START_ATTEMPTS} failed for stream ${streamId}: ${startError}`);
      addStreamLog(streamId, `Start attempt ${attempt} failed: ${startError}`);

      // Clean up the failed process
      try { proc.stderr.removeListener('data', onEarlyStderr); } catch (_) { /* noop */ }
      try { if (!proc.killed) proc.kill('SIGKILL'); } catch (_) { /* noop */ }

      if (!retryable || attempt >= MAX_START_ATTEMPTS) {
        break;
      }

      console.log(`[StreamingService] Retrying start for stream ${streamId} in ${START_RETRY_DELAY_MS}ms (transient error)...`);
      addStreamLog(streamId, `Transient error - retrying in ${START_RETRY_DELAY_MS / 1000}s...`);
      await new Promise((resolve) => setTimeout(resolve, START_RETRY_DELAY_MS));
    }

    if (!ffmpegProcess) {
      activeStreams.delete(streamId);
      streamPids.delete(streamId);
      return { success: false, error: startError || 'Gagal memulai stream. Coba lagi sebentar.' };
    }

    // FFmpeg is confirmed running, now update status
    activeStreams.set(streamId, ffmpegProcess);
    // Track PID for process health monitoring
    if (ffmpegProcess.pid) {
      streamPids.set(streamId, ffmpegProcess.pid);
      console.log(`[StreamingService] Stream ${streamId} PID: ${ffmpegProcess.pid}`);
    }
    await Stream.updateStatus(streamId, 'live', stream.user_id, { 
      startTimeOverride: reconnecting ? null : startTimeIso,
      preserveStartTime: reconnecting
    });
    console.log(`[StreamingService] Stream ${streamId} confirmed running, status updated to live${reconnecting ? ' (reconnect - preserving original start_time)' : ''}`);
    
    // CRITICAL: Set duration tracking for automatic termination
    // Check if this is a RECONNECT (original timing preserved from first start)
    
    if (reconnecting) {
      // RECONNECT: Use remaining duration based on original start time
      const remainingMs = getOriginalRemainingMs(streamId);
      if (remainingMs !== null && remainingMs > 0) {
        setDurationInfo(streamId, streamStartTime, remainingMs);
        console.log(`[StreamingService] RECONNECT: Duration tracking set for stream ${streamId}: ${(remainingMs / 60000).toFixed(1)} minutes remaining`);
        addStreamLog(streamId, `Reconnect: ${(remainingMs / 60000).toFixed(1)} minutes remaining from original duration`);
      } else if (remainingMs !== null && remainingMs <= 0) {
        // Duration already exceeded during reconnect delay - stop immediately
        console.log(`[StreamingService] RECONNECT: Stream ${streamId} duration already exceeded, will stop`);
        addStreamLog(streamId, `Reconnect: duration already exceeded, stopping`);
        clearOriginalTiming(streamId);
      } else {
        console.log(`[StreamingService] RECONNECT: No duration limit for stream ${streamId} - will run indefinitely`);
        addStreamLog(streamId, `Reconnect: no duration set - stream will run indefinitely`);
      }
    } else {
      // FIRST START: Use full configured duration and save original timing
      if (stream.stream_duration_minutes && stream.stream_duration_minutes > 0) {
        const durationMs = stream.stream_duration_minutes * 60 * 1000;
        setDurationInfo(streamId, streamStartTime, durationMs);
        setOriginalTiming(streamId, streamStartTime, durationMs);
        console.log(`[StreamingService] Duration tracking set for stream ${streamId}: ${stream.stream_duration_minutes} minutes (${durationMs}ms)`);
        addStreamLog(streamId, `Duration tracking set: ${stream.stream_duration_minutes} minutes`);
      } else {
        // Fallback to calculated duration from durationCalculator
        const durationSeconds = calculateDurationSeconds(stream);
        if (durationSeconds && durationSeconds > 0) {
          const durationMs = durationSeconds * 1000;
          setDurationInfo(streamId, streamStartTime, durationMs);
          setOriginalTiming(streamId, streamStartTime, durationMs);
          console.log(`[StreamingService] Duration tracking set for stream ${streamId}: ${durationSeconds / 60} minutes (${durationMs}ms) [calculated]`);
          addStreamLog(streamId, `Duration tracking set: ${durationSeconds / 60} minutes (calculated)`);
        } else {
          console.log(`[StreamingService] No duration set for stream ${streamId} - will run indefinitely`);
          addStreamLog(streamId, `No duration set - stream will run indefinitely`);
        }
      }
    }
    
    // Start YouTube status sync if platform is YouTube (run in background to avoid delaying start response)
    if (stream.platform === 'YouTube' && stream.stream_key) {
      try {
        youtubeStatusSync.setStreamingService(module.exports);
        youtubeStatusSync.setRTMPHealthMonitor(rtmpHealthMonitor);
        youtubeStatusSync.startMonitoring(streamId, stream.user_id, stream.stream_key, stream.youtube_account_id, stream.youtube_broadcast_id).catch(ytErr => {
          console.warn(`[StreamingService] Background YouTube status sync warning for stream #${streamId}: ${ytErr.message}`);
        });
      } catch (ytErr) {
        console.log(`[StreamingService] YouTube status sync not started: ${ytErr.message}`);
      }

      // CRITICAL FIX: Actively verify and transition YouTube broadcast to LIVE on YouTube.com dashboard
      // Runs in background with retry so it doesn't block the start response
      ensureYouTubeBroadcastLive(stream, stream.youtube_broadcast_id).catch(syncErr => {
        console.warn(`[StreamingService] Background YouTube live sync warning:`, syncErr.message);
      });
    }
    
    // Start RTMP health monitoring for auto-reconnect
    // This ensures the stream stays connected for the full duration
    try {
      rtmpHealthMonitor.setStreamingService(module.exports);
      // For reconnect, use remaining duration; for first start, use full duration
      let durationForMonitor;
      const streamIsUnlimited = isUnlimitedStream(stream);
      
      if (reconnecting) {
        const remainingMs = getOriginalRemainingMs(streamId);
        durationForMonitor = remainingMs;
      } else {
        durationForMonitor = stream.stream_duration_minutes 
          ? stream.stream_duration_minutes * 60 * 1000 
          : (calculateDurationSeconds(stream) ? calculateDurationSeconds(stream) * 1000 : null);
      }
      
      // Pass isUnlimited flag for enhanced monitoring
      rtmpHealthMonitor.startMonitoring(streamId, streamStartTime, durationForMonitor, streamIsUnlimited);
      console.log(`[StreamingService] RTMP health monitoring started for stream ${streamId}${streamIsUnlimited ? ' (UNLIMITED MODE)' : ''}`);
    } catch (healthErr) {
      console.log(`[StreamingService] RTMP health monitor not started: ${healthErr.message}`);
      // Continue without health monitoring - not critical
    }
    
    ffmpegProcess.stdout.on('data', (data) => {
      const message = data.toString().trim();
      if (message) {
        addStreamLog(streamId, `[OUTPUT] ${message}`);
        console.log(`[FFMPEG_STDOUT] ${streamId}: ${message}`);
      }
    });
    ffmpegProcess.stderr.on('data', (data) => {
      const message = data.toString().trim();
      if (message) {
        addStreamLog(streamId, `[FFmpeg] ${message}`);
        if (!message.includes('frame=')) {
          console.error(`[FFMPEG_STDERR] ${streamId}: ${message}`);
        }
        
        // Detect RTMP connection errors that might cause YouTube to disconnect
        const connectionErrors = [
          'Connection refused',
          'Connection timed out',
          'Connection reset',
          'Broken pipe',
          'RTMP_Connect',
          'RTMP_ReadPacket',
          'Server error',
          'Failed to connect'
        ];
        
        const hasConnectionError = connectionErrors.some(err => 
          message.toLowerCase().includes(err.toLowerCase())
        );
        
        if (hasConnectionError) {
          console.error(`[StreamingService] RTMP connection error detected for stream ${streamId}: ${message}`);
          addStreamLog(streamId, `[WARNING] RTMP connection error detected - may need reconnect`);
        }
      }
    });
    ffmpegProcess.on('exit', async (code, signal) => {
      addStreamLog(streamId, `Stream ended with code ${code}, signal: ${signal}`);
      console.log(`[FFMPEG_EXIT] ${streamId}: Code=${code}, Signal=${signal}`);
      const wasActive = activeStreams.delete(streamId);
      streamPids.delete(streamId); // Clean up PID tracking
      
      const isManualStop = manuallyStoppingStreams.has(streamId);
      
      // Check if duration was exceeded - if so, this is a normal termination
      const durationExceeded = isStreamDurationExceeded(streamId);
      if (durationExceeded) {
        console.log(`[StreamingService] Stream ${streamId} stop reason: duration reached`);
        addStreamLog(streamId, `Stream stop reason: duration reached`);
        rtmpHealthMonitor.stopMonitoring(streamId);
        clearDurationInfo(streamId);
        clearOriginalTiming(streamId);
        if (wasActive) {
          try {
            const streamData = await Stream.findById(streamId);
            if (streamData) {
              // FIXED: Use correct status based on schedule type
              const newStatus = getStatusAfterStreamEnd(streamData);
              await Stream.updateStatus(streamId, newStatus, streamData.user_id);
              const updatedStream = await Stream.findById(streamId);
              await saveStreamHistory(updatedStream);

              // End YouTube broadcast so YouTube Studio / dashboard stops immediately
              await endYouTubeBroadcastForStream(streamData);
              await handleUnlistReplayOnEnd(streamData);

              // Auto-cleanup completed stream from Control Room
              await autoCleanupTemplateStream(updatedStream || streamData, 'duration-exceeded');
            }
            if (typeof schedulerService !== 'undefined' && schedulerService.cancelStreamTermination) {
              schedulerService.handleStreamStopped(streamId);
            }
          } catch (error) {
            console.error(`[StreamingService] Error updating stream status after duration completion: ${error.message}`);
          }
        }
        return;
      }
      
      if (isManualStop) {
        console.log(`[StreamingService] Stream ${streamId} stop reason: manual stop`);
        setTimeout(() => {
          manuallyStoppingStreams.delete(streamId);
        }, 15000);
        rtmpHealthMonitor.stopMonitoring(streamId);
        clearDurationInfo(streamId);
        clearOriginalTiming(streamId);
        if (wasActive) {
          try {
            // FIXED: Use correct status based on schedule type
            const streamData = await Stream.findById(streamId);
            const newStatus = getStatusAfterStreamEnd(streamData);
            await Stream.updateStatus(streamId, newStatus, streamData?.user_id);
            const updatedStream = await Stream.findById(streamId);
            await saveStreamHistory(updatedStream);
            await autoCleanupTemplateStream(updatedStream || streamData, 'manual-stop-exit');
            if (typeof schedulerService !== 'undefined' && schedulerService.cancelStreamTermination) {
              schedulerService.handleStreamStopped(streamId);
            }
          } catch (error) {
            console.error(`[StreamingService] Error updating stream status after manual stop: ${error.message}`);
          }
        }
        return;
      }

      const streamData = await Stream.findById(streamId);
      const isUnlimited = isUnlimitedStream(streamData);

      // If loop is OFF and no finite duration was set, the video played once and reached EOF naturally (code === 0)
      const isLoopDisabled = streamData && (streamData.loop_video === false || streamData.loop_video === 0 || streamData.loop_video === '0' || streamData.loop_video === 'false');
      const isNaturalMediaEnd = code === 0 && !signal && isLoopDisabled && isUnlimited;

      if (isNaturalMediaEnd) {
        console.log(`[StreamingService] Stream ${streamId} stop reason: media ended naturally (loop disabled, code 0)`);
        addStreamLog(streamId, `Stream stop reason: media ended naturally (loop disabled)`);
        rtmpHealthMonitor.stopMonitoring(streamId);
        clearDurationInfo(streamId);
        clearOriginalTiming(streamId);
        if (wasActive) {
          try {
            const newStatus = getStatusAfterStreamEnd(streamData);
            await Stream.updateStatus(streamId, newStatus, streamData.user_id);
            const updatedStream = await Stream.findById(streamId);
            await saveStreamHistory(updatedStream);

            // End YouTube broadcast so YouTube Studio / dashboard stops immediately
            await endYouTubeBroadcastForStream(updatedStream || streamData);
            await handleUnlistReplayOnEnd(updatedStream || streamData);

            // Auto-cleanup completed stream from Control Room
            await autoCleanupTemplateStream(updatedStream || streamData, 'media-ended');
            if (typeof schedulerService !== 'undefined' && schedulerService.cancelStreamTermination) {
              schedulerService.handleStreamStopped(streamId);
            }
          } catch (error) {
            console.error(`[StreamingService] Error updating stream status after media completion: ${error.message}`);
          }
        }
        return;
      }
      
      // Decide whether the stream should keep running after this (unexpected) exit.
      // The user wants the actual end-live time to match the duration they configured,
      // so ANY early exit (clean or error) must reconnect while time still remains.
      const remainingTime = getRemainingTime(streamId);

      // Authoritative remaining time: anchored to the ORIGINAL start time + full
      // configured duration, so it stays correct across multiple reconnect cycles.
      // Falls back to the live duration-info value if original timing isn't tracked.
      const originalRemainingMs = getOriginalRemainingMs(streamId);
      const effectiveRemainingMs = (originalRemainingMs !== null) ? originalRemainingMs : remainingTime;

      // Below this we treat the stream as genuinely finished. Reconnecting in the final
      // seconds adds no value and risks a connect/disconnect flap right at the end.
      const RECONNECT_MIN_REMAINING_MS = 15000; // 15 seconds

      // Keep running if unlimited, or if a finite duration still has meaningful time left.
      const streamShouldKeepRunning = isUnlimited
        || (effectiveRemainingMs !== null && effectiveRemainingMs > RECONNECT_MIN_REMAINING_MS);

      if (streamShouldKeepRunning) {
        const retryCount = streamRetryCount.get(streamId) || 0;
        const maxRetries = getMaxRetryAttempts(streamData);

        if (retryCount < maxRetries) {
          const nextRetry = retryCount + 1;
          streamRetryCount.set(streamId, nextRetry);
          const remainingLabel = isUnlimited
            ? 'unlimited'
            : `${(effectiveRemainingMs / 60000).toFixed(1)} min remaining`;

          const exitReason = signal ? `signal ${signal}` : `exit code ${code}`;
          console.log(`[StreamingService] Stream ${streamId} exited (${exitReason}) but should keep running (${remainingLabel}). Scheduling reconnect attempt #${nextRetry}/${maxRetries}...`);
          addStreamLog(streamId, `Exited (${exitReason}) but ${remainingLabel} - auto-reconnecting #${nextRetry}/${maxRetries}`);

          // Clear duration info before restart - will be recalculated on reconnect
          clearDurationInfo(streamId);
          const backoffDelay = isUnlimited
            ? Math.min(3000 + (retryCount * 2000), 30000)
            : Math.min(3000 + (retryCount * 2000), 20000);

          const scheduleReconnect = (delayMs) => {
            const timerId = setTimeout(async () => {
              pendingReconnectTimeouts.delete(streamId);
              try {
                if (manuallyStoppingStreams.has(streamId)) {
                  console.log(`[StreamingService] Stream ${streamId} was manually stopped during reconnect wait.`);
                  rtmpHealthMonitor.stopMonitoring(streamId);
                  return;
                }

                const streamInfo = await Stream.findById(streamId);
                if (!streamInfo || streamInfo.status !== 'live') {
                  console.log(`[StreamingService] Stream ${streamId} is no longer live in DB (status: ${streamInfo?.status}), aborting reconnect.`);
                  clearOriginalTiming(streamId);
                  rtmpHealthMonitor.stopMonitoring(streamId);
                  return;
                }

                const currentRemaining = getOriginalRemainingMs(streamId);
                if (!isUnlimitedStream(streamInfo) && currentRemaining !== null && currentRemaining <= 15000) {
                  console.log(`[StreamingService] Stream ${streamId} duration elapsed during reconnect wait. Ending stream cleanly.`);
                  rtmpHealthMonitor.stopMonitoring(streamId);
                  clearOriginalTiming(streamId);
                  clearDurationInfo(streamId);
                  const newStatus = getStatusAfterStreamEnd(streamInfo);
                  await Stream.updateStatus(streamId, newStatus, streamInfo.user_id);
                  await endYouTubeBroadcastForStream(streamInfo);
                  return;
                }

                const currentAttempt = streamRetryCount.get(streamId) || 1;
                const maxAttempts = getMaxRetryAttempts(streamInfo);
                console.log(`[StreamingService] Executing auto-reconnect attempt #${currentAttempt}/${maxAttempts} for stream ${streamId}...`);

                const result = await startStream(streamId);
                if (result && result.success) {
                  console.log(`[StreamingService] ✅ Stream ${streamId} reconnected successfully!`);
                  addStreamLog(streamId, `✅ Reconnected successfully (attempt #${currentAttempt})`);
                  streamRetryCount.set(streamId, 0); // Reset on success
                } else {
                  console.error(`[StreamingService] ⚠️ Reconnect attempt #${currentAttempt} failed: ${result?.error || 'Unknown error'}`);
                  addStreamLog(streamId, `Reconnect attempt #${currentAttempt} failed: ${result?.error || 'Unknown error'}`);

                  if (isUnlimitedStream(streamInfo) || currentAttempt < maxAttempts) {
                    const nextAttempt = currentAttempt + 1;
                    streamRetryCount.set(streamId, nextAttempt);
                    const nextDelay = isUnlimitedStream(streamInfo)
                      ? Math.min(3000 + (currentAttempt * 2000), 30000)
                      : Math.min(3000 + (currentAttempt * 2000), 20000);
                    console.log(`[StreamingService] Scheduling retry #${nextAttempt} in ${nextDelay}ms for stream ${streamId}...`);
                    scheduleReconnect(nextDelay);
                  } else {
                    console.error(`[StreamingService] ❌ Max reconnect attempts (${maxAttempts}) reached for stream ${streamId}`);
                    addStreamLog(streamId, `❌ Max reconnect attempts reached, stopping stream`);
                    rtmpHealthMonitor.stopMonitoring(streamId);
                    clearOriginalTiming(streamId);
                    clearDurationInfo(streamId);
                    const newStatus = getStatusAfterStreamEnd(streamInfo);
                    await Stream.updateStatus(streamId, newStatus, streamInfo.user_id);
                    await endYouTubeBroadcastForStream(streamInfo);
                  }
                }
              } catch (reconnectErr) {
                console.error(`[StreamingService] Error during reconnect execution for stream ${streamId}:`, reconnectErr.message);
              }
            }, delayMs);
            pendingReconnectTimeouts.set(streamId, timerId);
          };

          scheduleReconnect(backoffDelay);
          return;
        } else {
          console.error(`[StreamingService] Stream ${streamId} exited early but max reconnect attempts (${maxRetries}) reached - giving up`);
          addStreamLog(streamId, `Max reconnect attempts reached after early exit, stopping`);
          rtmpHealthMonitor.stopMonitoring(streamId);
        }
      }

      // Stream should not restart (duration finished or less than 15s remaining, or max retries exceeded)
      if (code === 0) {
        console.log(`[StreamingService] Stream ${streamId} ended normally with exit code 0`);
        addStreamLog(streamId, `Stream ended normally`);
      } else {
        console.log(`[StreamingService] Stream ${streamId} ending (code ${code}, signal ${signal}) - duration finished or max retries reached`);
      }

      rtmpHealthMonitor.stopMonitoring(streamId);
      clearDurationInfo(streamId);
      clearOriginalTiming(streamId);
      if (wasActive) {
        try {
          // FIXED: Use correct status based on schedule type
          const newStatus = getStatusAfterStreamEnd(streamData);
          console.log(`[StreamingService] Updating stream ${streamId} status to '${newStatus}' after FFmpeg exit`);
          if (streamData) {
            await Stream.updateStatus(streamId, newStatus, streamData.user_id);
            const updatedStream = await Stream.findById(streamId);
            await saveStreamHistory(updatedStream);

            // End YouTube broadcast so YouTube Studio / dashboard stops immediately
            await endYouTubeBroadcastForStream(updatedStream || streamData);

            // Handle unlist replay on end for YouTube streams
            await handleUnlistReplayOnEnd(updatedStream || streamData);

            // Auto-cleanup template stream from Control Room
            await autoCleanupTemplateStream(updatedStream || streamData, 'ffmpeg-exit');
          }
          if (typeof schedulerService !== 'undefined' && schedulerService.cancelStreamTermination) {
            schedulerService.handleStreamStopped(streamId);
          }
        } catch (error) {
          console.error(`[StreamingService] Error updating stream status after exit: ${error.message}`);
        }
      }
    });
    ffmpegProcess.on('error', async (err) => {
      addStreamLog(streamId, `Error in stream process: ${err.message}`);
      console.error(`[FFMPEG_PROCESS_ERROR] ${streamId}: ${err.message}`);
      activeStreams.delete(streamId);
      streamPids.delete(streamId); // Clean up PID tracking
      clearDurationInfo(streamId); // Clean up duration tracking
      clearOriginalTiming(streamId); // Clean up original timing
      try {
        // FIXED: Try to get stream data to determine correct status
        const streamData = await Stream.findById(streamId);
        const newStatus = getStatusAfterStreamEnd(streamData);
        await Stream.updateStatus(streamId, newStatus);
      } catch (error) {
        console.error(`Error updating stream status: ${error.message}`);
      }
    });
    ffmpegProcess.unref();
    
    // Calculate and track stream duration
    // Duration tracking was already set up above (reconnect-aware).
    // This section handles the scheduler termination backup.
    const now = Date.now();
    let durationSeconds = null;
    let durationMs = null;
    
    if (reconnecting) {
      // For reconnect, use remaining time
      const remainingMs = getOriginalRemainingMs(streamId);
      if (remainingMs !== null && remainingMs > 0) {
        durationMs = remainingMs;
        durationSeconds = Math.ceil(remainingMs / 1000);
        console.log(`[StreamingService] Stream ${streamId} reconnect duration: ${(remainingMs / 60000).toFixed(1)} minutes remaining`);
      }
    } else {
      // For first start, use configured duration
      if (stream.stream_duration_minutes && stream.stream_duration_minutes > 0) {
        durationSeconds = stream.stream_duration_minutes * 60;
        console.log(`[StreamingService] Using stream_duration_minutes: ${stream.stream_duration_minutes} minutes (${durationSeconds} seconds)`);
      } else {
        durationSeconds = calculateDurationSeconds(stream);
      }
      durationMs = durationSeconds ? durationSeconds * 1000 : null;
    }
    
    // Log all duration-related fields for debugging
    console.log(`[StreamingService] Stream ${streamId} duration fields: stream_duration_minutes=${stream.stream_duration_minutes}, schedule_time=${stream.schedule_time}, end_time=${stream.end_time}, duration=${stream.duration}`);
    console.log(`[StreamingService] Stream ${streamId} effective duration: ${durationSeconds ? formatDuration(durationSeconds) : 'not set (unlimited)'}`);
    
    // Schedule stream termination based on duration
    // FIXED: No buffer added - FFmpeg -t parameter handles exact duration
    // The scheduler termination is a backup in case FFmpeg -t fails
    if (typeof schedulerService !== 'undefined' && durationMs && durationMs > 0) {
      const shouldEndAt = new Date(streamStartTime.getTime() + durationMs);
      const remainingMs = Math.max(0, shouldEndAt.getTime() - now);
      const remainingMinutes = remainingMs / 60000;
      
      console.log(`[StreamingService] Scheduling termination for stream ${streamId} at ${shouldEndAt.toISOString()} (${remainingMinutes.toFixed(2)} minutes exact)`);
      schedulerService.scheduleStreamTermination(streamId, remainingMinutes);
    }
    return {
      success: true,
      message: 'Stream started successfully',
      isAdvancedMode: stream.use_advanced_settings
    };
  } catch (error) {
    addStreamLog(streamId, `Failed to start stream: ${error.message}`);
    console.error(`Error starting stream ${streamId}:`, error);
    return { success: false, error: error.message };
  }
}
async function stopStream(streamId) {
  manuallyStoppingStreams.add(streamId);
  if (pendingReconnectTimeouts.has(streamId)) {
    clearTimeout(pendingReconnectTimeouts.get(streamId));
    pendingReconnectTimeouts.delete(streamId);
    console.log(`[StreamingService] Cleared pending reconnect timer for stream ${streamId}`);
  }

  try {
    // CRITICAL: Retrieve broadcastIdHint BEFORE stopping monitoring if activeChecks has it
    let broadcastIdHint = null;
    if (typeof youtubeStatusSync !== 'undefined' && typeof youtubeStatusSync.getBroadcastId === 'function') {
      broadcastIdHint = youtubeStatusSync.getBroadcastId(streamId);
    }

    // Stop YouTube status sync monitoring first
    youtubeStatusSync.stopMonitoring(streamId);
    
    // Stop RTMP health monitoring
    rtmpHealthMonitor.stopMonitoring(streamId);
    
    const ffmpegProcess = activeStreams.get(streamId);
    const isActive = ffmpegProcess !== undefined;
    console.log(`[StreamingService] Stop request for stream ${streamId}, isActive: ${isActive}`);
    
    // Get stream info first - we need it for both active and inactive cases
    const stream = await Stream.findById(streamId);
    
    if (!isActive) {
      if (stream && stream.status === 'live') {
        console.log(`[StreamingService] Stream ${streamId} not active in memory but status is 'live' in DB.`);
        
        // CRITICAL FIX: Try to kill any FFmpeg process streaming to this key
        // This handles cases where app restarted but FFmpeg is still running
        if (stream.stream_key) {
          const killed = await killFFmpegByStreamKey(stream.stream_key);
          if (killed) {
            console.log(`[StreamingService] Successfully killed FFmpeg process for stream key: ${stream.stream_key.substring(0, 8)}...`);
          } else {
            console.log(`[StreamingService] No FFmpeg process found for stream key (may have already stopped)`);
          }
        }
        
        // FIXED: Use correct status based on schedule type
        const newStatus = getStatusAfterStreamEnd(stream);
        await Stream.updateStatus(streamId, newStatus, stream.user_id);
        // Clean up duration tracking
        clearDurationInfo(streamId);
        clearOriginalTiming(streamId);
        if (typeof schedulerService !== 'undefined' && schedulerService.cancelStreamTermination) {
          schedulerService.handleStreamStopped(streamId);
        }
        
        // Save history
        const updatedStream = await Stream.findById(streamId);
        await saveStreamHistory(updatedStream);
        
        // End YouTube broadcast so YouTube Studio / dashboard stops immediately
        await endYouTubeBroadcastForStream(stream, broadcastIdHint);

        // Handle unlist replay on end for YouTube streams
        await handleUnlistReplayOnEnd(stream);

        // Auto-cleanup template stream from Control Room
        await autoCleanupTemplateStream(updatedStream || stream, 'stopStream-inactive');
        
        return { success: true, message: 'Stream stopped (was not in memory but FFmpeg killed if running)' };
      }
      return { success: false, error: 'Stream is not active' };
    }
    addStreamLog(streamId, 'Stopping stream...');
    console.log(`[StreamingService] Stopping active stream ${streamId}`);
    manuallyStoppingStreams.add(streamId);

    const pid = streamPids.get(streamId) || (ffmpegProcess ? ffmpegProcess.pid : null);
    if (process.platform === 'win32' && pid) {
      try {
        exec(`taskkill /F /T /PID ${pid}`, (err) => {
          if (err && !err.message.includes('not found')) {
            console.log(`[StreamingService] taskkill pid ${pid} info:`, err.message);
          }
        });
      } catch (_) {}
    }

    try {
      ffmpegProcess.kill('SIGTERM');
      
      // Wait a bit and force kill if still running
      await new Promise(resolve => setTimeout(resolve, 1500));
      if (process.platform === 'win32' && pid) {
        try { exec(`taskkill /F /T /PID ${pid}`); } catch (_) {}
      } else if (!ffmpegProcess.killed) {
        console.log(`[StreamingService] FFmpeg didn't respond to SIGTERM, sending SIGKILL`);
        try { ffmpegProcess.kill('SIGKILL'); } catch (_) {}
      }
    } catch (killError) {
      console.error(`[StreamingService] Error killing FFmpeg process: ${killError.message}`);
    }

    // Always ensure any orphaned FFmpeg process with this stream key is killed
    if (stream && stream.stream_key) {
      try {
        await killFFmpegByStreamKey(stream.stream_key);
      } catch (_) {}
    }
    activeStreams.delete(streamId);
    streamPids.delete(streamId); // Clean up PID tracking
    
    // Clean up duration tracking
    clearDurationInfo(streamId);
    clearOriginalTiming(streamId);
    
    const tempConcatFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}.txt`);
    const tempAudioConcatFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}_audio.txt`);
    const tempMergedAudioFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}_audio_merged.m4a`);
    const tempMergedVideoFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}_video_merged.mp4`);
    const tempStreamMergedAudioFile = path.join(__dirname, '..', 'temp', `stream_${streamId}_audio_merged.m4a`);
    try {
      if (fs.existsSync(tempConcatFile)) {
        fs.unlinkSync(tempConcatFile);
        console.log(`[StreamingService] Cleaned up temporary playlist file: ${tempConcatFile}`);
      }
      if (fs.existsSync(tempAudioConcatFile)) {
        fs.unlinkSync(tempAudioConcatFile);
        console.log(`[StreamingService] Cleaned up temporary playlist audio file: ${tempAudioConcatFile}`);
      }
      if (fs.existsSync(tempMergedAudioFile)) {
        fs.unlinkSync(tempMergedAudioFile);
        console.log(`[StreamingService] Cleaned up merged playlist audio file: ${tempMergedAudioFile}`);
      }
      if (fs.existsSync(tempMergedVideoFile)) {
        fs.unlinkSync(tempMergedVideoFile);
        console.log(`[StreamingService] Cleaned up merged playlist video file: ${tempMergedVideoFile}`);
      }
      if (fs.existsSync(tempStreamMergedAudioFile)) {
        fs.unlinkSync(tempStreamMergedAudioFile);
        console.log(`[StreamingService] Cleaned up stream merged audio file: ${tempStreamMergedAudioFile}`);
      }
    } catch (cleanupError) {
      console.error(`[StreamingService] Error cleaning up temporary file: ${cleanupError.message}`);
    }
    
    if (stream) {
      // FIXED: Use correct status based on schedule type
      const newStatus = getStatusAfterStreamEnd(stream);
      await Stream.updateStatus(streamId, newStatus, stream.user_id);
      const updatedStream = await Stream.findById(streamId);
      await saveStreamHistory(updatedStream);
      
      // End YouTube broadcast so YouTube Studio / dashboard stops immediately
      await endYouTubeBroadcastForStream(stream, broadcastIdHint);

      // Handle unlist replay on end for YouTube streams
      await handleUnlistReplayOnEnd(stream);

      // Auto-cleanup template stream from Control Room
      await autoCleanupTemplateStream(updatedStream || stream, 'stopStream');
    }
    if (typeof schedulerService !== 'undefined' && schedulerService.cancelStreamTermination) {
      schedulerService.handleStreamStopped(streamId);
    }
    return { success: true, message: 'Stream stopped successfully' };
  } catch (error) {
    setTimeout(() => {
      manuallyStoppingStreams.delete(streamId);
    }, 15000);
    // Clean up duration tracking even on error
    clearDurationInfo(streamId);
    console.error(`[StreamingService] Error stopping stream ${streamId}:`, error);
    return { success: false, error: error.message };
  }
}

/**
 * Kill FFmpeg process by stream key
 * This is used when the process is not tracked in memory (e.g., after app restart)
 * @param {string} streamKey - The stream key to search for
 * @returns {Promise<boolean>} True if a process was killed
 */
async function killFFmpegByStreamKey(streamKey) {
  if (!streamKey) return false;
  
  const isWindows = process.platform === 'win32';
  
  if (isWindows) {
    // BUG FIX #4: Use Promise-based approach to correctly await all async kills
    return new Promise((resolve) => {
      exec(`wmic process where "name='ffmpeg.exe'" get processid,commandline /format:csv`, { timeout: 10000 }, async (err, stdout) => {
        if (err || !stdout) {
          resolve(false);
          return;
        }
        
        // Parse CSV output to find PIDs with matching stream key
        const lines = stdout.split('\n').filter(line => line.includes(streamKey));
        if (lines.length === 0) {
          resolve(false);
          return;
        }
        
        // Extract valid PIDs
        const pids = [];
        for (const line of lines) {
          const parts = line.split(',');
          const pid = parts[parts.length - 1]?.trim();
          if (pid && /^\d+$/.test(pid)) {
            pids.push(pid);
          }
        }
        
        if (pids.length === 0) {
          resolve(false);
          return;
        }
        
        // BUG FIX #4: Kill all PIDs in parallel and await all completions before resolving
        const killResults = await Promise.all(
          pids.map(pid => new Promise((res) => {
            exec(`taskkill /F /PID ${pid}`, (killErr) => {
              if (!killErr) {
                console.log(`[StreamingService] Killed FFmpeg process PID ${pid}`);
                res(true);
              } else {
                res(false);
              }
            });
          }))
        );
        
        resolve(killResults.some(r => r));
      });
    });
  } else {
    // On Linux/Mac, use pkill with pattern matching
    return new Promise((resolve) => {
      exec(`pkill -f "ffmpeg.*${streamKey}"`, { timeout: 5000 }, (err) => {
        // pkill returns 0 if processes were killed, 1 if no processes matched
        resolve(!err);
      });
    });
  }
}

async function syncStreamStatuses() {
  try {
    console.log('[StreamingService] Syncing stream statuses...');
    
    // First check if ANY FFmpeg is running
    const anyFFmpegRunning = await isAnyFFmpegRunning();
    console.log(`[StreamingService] Any FFmpeg running: ${anyFFmpegRunning}`);
    
    let liveStreams = [];
    try {
      liveStreams = await Stream.findAll(null, 'live');
    } catch (dbError) {
      console.error('[StreamingService] Database error finding live streams:', dbError.message);
      return; // Don't crash, just skip this sync
    }
    
    if (liveStreams.length === 0) {
      console.log('[StreamingService] No live streams in database');
    } else {
      console.log(`[StreamingService] Found ${liveStreams.length} live streams in database`);
    }
    
    for (const stream of liveStreams) {
      try {
        const isInMemory = activeStreams.has(stream.id);
        
        if (isInMemory) {
          // Stream is in memory - it's definitely running from this app instance
          console.log(`[StreamingService] Stream ${stream.id} is active in memory - status OK`);
          continue;
        }
        
        // Stream not in memory - be VERY careful before changing status
        // If ANY FFmpeg is running, check if it's this stream's key
        if (anyFFmpegRunning) {
          const isThisStreamRunning = await isFFmpegStreamingToKey(stream.stream_key);
          
          if (isThisStreamRunning) {
            // FFmpeg is running with this stream key - keep status as 'live'
            console.log(`[StreamingService] Stream ${stream.id} - FFmpeg running with this key - keeping 'live'`);
            continue;
          }
          
          // FFmpeg is running but not with this stream's key
          // Still be conservative - maybe the check failed
          // Only update if stream has been "live" for more than 30 minutes without activity
          const startTime = stream.start_time ? new Date(stream.start_time) : null;
          const now = new Date();
          const runningMinutes = startTime ? (now - startTime) / 60000 : 0;
          
          // If stream started recently (< 30 min), don't change status
          // This prevents false positives during app restarts
          if (runningMinutes < 30) {
            console.log(`[StreamingService] Stream ${stream.id} started ${runningMinutes.toFixed(0)} min ago - keeping 'live' (conservative)`);
            continue;
          }
        }
        
        // No FFmpeg running at all, or stream has been "live" for a long time
        // Safe to update status
        console.log(`[StreamingService] Stream ${stream.id}: no FFmpeg detected - updating status`);
        const newStatus = getStatusAfterStreamEnd(stream);
        await Stream.updateStatus(stream.id, newStatus);
        console.log(`[StreamingService] Updated stream ${stream.id} status to '${newStatus}'`);
        
      } catch (streamError) {
        console.error(`[StreamingService] Error syncing stream ${stream.id}:`, streamError.message);
        // On error, DON'T change status - be conservative
      }
    }
    
    const activeStreamIds = Array.from(activeStreams.keys());
    for (const streamId of activeStreamIds) {
      try {
        const stream = await Stream.findById(streamId);
        if (!stream || stream.status !== 'live') {
          console.log(`[StreamingService] Found inconsistent stream ${streamId}: active in memory but not 'live' in DB`);
          if (stream) {
            await Stream.updateStatus(streamId, 'live');
            console.log(`[StreamingService] Updated stream ${streamId} status to 'live'`);
          } else {
            console.log(`[StreamingService] Stream ${streamId} not found in DB, removing from active streams`);
            const ffmpegProcess = activeStreams.get(streamId);
            if (ffmpegProcess) {
              try {
                ffmpegProcess.kill('SIGTERM');
              } catch (killError) {
                console.error(`[StreamingService] Error killing orphaned process: ${killError.message}`);
              }
            }
            activeStreams.delete(streamId);
            streamPids.delete(streamId); // Clean up PID tracking
          }
        }
      } catch (streamError) {
        console.error(`[StreamingService] Error syncing active stream ${streamId}:`, streamError.message);
        // Continue with next stream
      }
    }
    console.log(`[StreamingService] Stream status sync completed. Active streams: ${activeStreamIds.length}`);
  } catch (error) {
    console.error('[StreamingService] Error syncing stream statuses:', error.message);
    // Don't rethrow - let the sync continue on next interval
  }
}

// Process health check runs every 30 seconds to detect dead FFmpeg processes
// This catches cases where FFmpeg dies without triggering exit event
// Status is now managed by:
// 1. startStream() - sets to 'live'
// 2. stopStream() - sets to 'offline' or 'scheduled'
// 3. FFmpeg exit event - handles normal exits
// 4. checkStreamProcessHealth() - catches zombie/dead processes
// syncStreamStatuses() can still be called manually if needed
function isStreamActive(streamId) {
  return activeStreams.has(streamId);
}
function getActiveStreams() {
  return Array.from(activeStreams.keys());
}
function getStreamLogs(streamId) {
  return streamLogs.get(streamId) || [];
}
async function saveStreamHistory(stream) {
  try {
    if (!stream.start_time) {
      console.log(`[StreamingService] Not saving history for stream ${stream.id} - no start time recorded`);
      return false;
    }
    const startTime = new Date(stream.start_time);
    const endTime = stream.end_time ? new Date(stream.end_time) : new Date();
    const durationSeconds = Math.floor((endTime - startTime) / 1000);
    if (durationSeconds < 1) {
      console.log(`[StreamingService] Not saving history for stream ${stream.id} - duration too short (${durationSeconds}s)`);
      return false;
    }
    
    // BUG FIX #5: Prevent duplicate history entries for the same stream session.
    // On reconnect, saveStreamHistory may be called multiple times with same start_time.
    // Check if an entry with the same stream_id and start_time already exists.
    const isDuplicate = await new Promise((resolve) => {
      db.get(
        `SELECT id FROM stream_history WHERE stream_id = ? AND start_time = ? LIMIT 1`,
        [stream.id, stream.start_time],
        (err, row) => resolve(!err && !!row)
      );
    });
    if (isDuplicate) {
      console.log(`[StreamingService] Skipping duplicate history for stream ${stream.id} (start_time: ${stream.start_time})`);
      return false;
    }
    const videoDetails = stream.video_id ? await Video.findById(stream.video_id) : null;
    const historyData = {
      id: uuidv4(),
      stream_id: stream.id,
      title: stream.title,
      platform: stream.platform || 'YouTube',
      platform_icon: stream.platform_icon || 'ti-brand-youtube',
      video_id: stream.video_id,
      video_title: videoDetails ? videoDetails.title : null,
      resolution: stream.resolution,
      bitrate: stream.bitrate,
      fps: stream.fps,
      start_time: stream.start_time,
      end_time: stream.end_time || new Date().toISOString(),
      duration: durationSeconds,
      use_advanced_settings: stream.use_advanced_settings ? 1 : 0,
      schedule_type: stream.schedule_type || 'once',
      user_id: stream.user_id
    };
    return new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO stream_history (
          id, stream_id, title, platform, platform_icon, video_id, video_title,
          resolution, bitrate, fps, start_time, end_time, duration, use_advanced_settings, schedule_type, user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          historyData.id, historyData.stream_id, historyData.title,
          historyData.platform, historyData.platform_icon, historyData.video_id, historyData.video_title,
          historyData.resolution, historyData.bitrate, historyData.fps,
          historyData.start_time, historyData.end_time, historyData.duration,
          historyData.use_advanced_settings, historyData.schedule_type, historyData.user_id
        ],
        function (err) {
          if (err) {
            console.error('[StreamingService] Error saving stream history:', err.message);
            return reject(err);
          }
          console.log(`[StreamingService] Stream history saved for stream ${stream.id}, duration: ${durationSeconds}s`);
          resolve(historyData);
        }
      );
    });
  } catch (error) {
    console.error('[StreamingService] Failed to save stream history:', error);
    return false;
  }
}
/**
 * Get YouTube status for a stream
 * @param {string} streamId - Stream ID
 * @returns {{lifeCycleStatus: string, displayStatus: string, lastChecked: Date} | null}
 */
function getYouTubeStatus(streamId) {
  return youtubeStatusSync.getYouTubeStatus(streamId);
}

/**
 * Check if a stream is being monitored for YouTube status
 * @param {string} streamId - Stream ID
 * @returns {boolean}
 */
function isYouTubeMonitored(streamId) {
  return youtubeStatusSync.isMonitoring(streamId);
}

/**
 * Get RTMP health monitor status for a stream
 * @param {string} streamId - Stream ID
 * @returns {Object|null}
 */
function getRTMPHealthStatus(streamId) {
  return rtmpHealthMonitor.getMonitorStatus(streamId);
}

/**
 * Check if a stream is being monitored for RTMP health
 * @param {string} streamId - Stream ID
 * @returns {boolean}
 */
function isRTMPHealthMonitored(streamId) {
  return rtmpHealthMonitor.isMonitoring(streamId);
}

// Track scheduled 2-minute auto-cleanup timers (streamId -> timeoutHandle)
const scheduledCleanups = new Map();

/**
 * Auto-cleanup stream if it was generated by a Rebroadcast Template.
 * Keeps Control Room clean from zombie streams with a 2-minute grace period.
 * During the 2 minutes, status shows 'completed' (Selesai).
 * Once 2 minutes elapse, the record vanishes automatically from Control Room.
 * Historical data is already preserved in `stream_history`.
 * Manual streams (created directly by user) are NEVER cleaned up.
 *
/**
 * Auto-cleanup finished streams from Control Room after live session ends.
 * - Recurring schedules (daily/weekly) remain intact for future broadcasts.
 * - One-time / manual broadcasts that finished live are deleted immediately from streams table
 *   so Control Room stays clean (history is already stored in stream_history).
 *
 * @param {Object} stream - Stream object
 * @param {string} source - Originating trigger ('stopStream', 'ffmpeg-exit', etc.)
 * @returns {Promise<boolean>} True if cleanup performed, false otherwise
 */
async function autoCleanupTemplateStream(stream, source = 'stop') {
  if (!stream || !stream.id) return false;

  // Never auto-cleanup streams that are actively live or scheduled for the future
  if (stream.status === 'live' || stream.status === 'scheduled') {
    return false;
  }

  const streamId = stream.id;
  const userId = stream.user_id;

  try {
    // Check if this stream is recurring (manual recurring without template_id)
    const isRecurring = (stream.schedule_type === 'daily' || stream.schedule_type === 'weekly') && (stream.recurring_enabled === 1 || stream.recurring_enabled === '1' || stream.recurring_enabled === true);

    if (isRecurring && !stream.template_id) {
      // Manual recurring stream without template should stay in Control Room / Schedule list for future live
      return false;
    }

    console.log(`[AutoCleanup] Deleting completed non-recurring stream #${streamId} ("${stream.title}") from Control Room (${source})...`);

    // Cancel any existing timer for this stream
    if (scheduledCleanups.has(streamId)) {
      clearTimeout(scheduledCleanups.get(streamId));
      scheduledCleanups.delete(streamId);
    }

    // Delete the stream record from streams table
    await Stream.delete(streamId, userId);

    // Delete associated settings if any
    const bId = stream.youtube_broadcast_id || `scheduled_stream_${streamId}`;
    db.run(
      'DELETE FROM youtube_broadcast_settings WHERE broadcast_id = ? OR broadcast_id = ?',
      [bId, `scheduled_stream_${streamId}`]
    );

    // Clean up temporary files
    const tempConcatFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}.txt`);
    const tempAudioConcatFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}_audio.txt`);
    const tempMergedAudioFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}_audio_merged.m4a`);
    const tempMergedVideoFile = path.join(__dirname, '..', 'temp', `playlist_${streamId}_video_merged.mp4`);
    const tempStreamMergedAudioFile = path.join(__dirname, '..', 'temp', `stream_${streamId}_audio_merged.m4a`);
    [tempConcatFile, tempAudioConcatFile, tempMergedAudioFile, tempMergedVideoFile, tempStreamMergedAudioFile].forEach(f => {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (e) {}
    });

    if (userId && typeof global.invalidateBroadcastsCache === 'function') {
      global.invalidateBroadcastsCache(userId);
    }

    console.log(`[AutoCleanup] ✅ Successfully deleted completed stream #${streamId} from Control Room.`);
    return true;
  } catch (err) {
    console.error(`[AutoCleanup] Error during auto-cleanup deletion for stream #${streamId}:`, err.message);
    return false;
  }
}

/**
 * Periodic background sweeper to clean up stale completed streams.
 * Ensures Control Room stays clean with zero zombie streams even after app restart.
 */
let sweeperInterval = null;
function startAutoCleanupSweeper() {
  if (sweeperInterval) return;
  sweeperInterval = setInterval(async () => {
    try {
      const fiveSecondsAgo = new Date(Date.now() - 5000).toISOString();
      const query = `
        SELECT s.* 
        FROM streams s
        WHERE s.status != 'live'
          AND s.status != 'scheduled'
          AND (
            s.status = 'completed'
            OR (s.status = 'offline' AND s.start_time IS NOT NULL)
            OR s.youtube_lifecycle_status = 'complete'
            OR (s.end_time IS NOT NULL AND s.end_time <= ?)
          )
          AND NOT (
            (s.schedule_type = 'daily' OR s.schedule_type = 'weekly')
            AND (s.recurring_enabled = 1 OR s.recurring_enabled = '1' OR s.recurring_enabled = true)
          )
      `;
      const candidates = await new Promise((resolve) => {
        db.all(query, [fiveSecondsAgo], (err, rows) => resolve(err ? [] : (rows || [])));
      });

      for (const stream of candidates) {
        if (!activeStreams.has(stream.id)) {
          console.log(`[AutoCleanup] Sweeper: Removing stale completed stream #${stream.id} ("${stream.title}") from Control Room.`);
          await Stream.delete(stream.id, stream.user_id);
          const bId = stream.youtube_broadcast_id || `scheduled_stream_${stream.id}`;
          db.run('DELETE FROM youtube_broadcast_settings WHERE broadcast_id = ? OR broadcast_id = ?', [bId, `scheduled_stream_${stream.id}`]);
          if (stream.user_id && typeof global.invalidateBroadcastsCache === 'function') {
            global.invalidateBroadcastsCache(stream.user_id);
          }
        }
      }
    } catch (err) {
      // ignore
    }
  }, 5000);
}

// Start the 5s background sweeper immediately
startAutoCleanupSweeper();
setTimeout(() => {
  cleanupAllCompletedTemplateStreams().catch(() => {});
}, 2000);

/**
 * Bulk cleanup all completed streams (manual + template) from the database.
 * Used by manual trigger or on system startup to eliminate accumulated zombie streams.
 *
 * @param {string|null} userId - User ID (optional, cleans for specific user or all)
 * @returns {Promise<{success: boolean, deletedCount: number}>}
 */
async function cleanupAllCompletedTemplateStreams(userId = null) {
  try {
    let query = `
      SELECT s.id, s.title, s.user_id, s.status, s.youtube_broadcast_id, s.template_id
      FROM streams s
      WHERE s.status != 'live'
        AND s.status != 'scheduled'
        AND (
          s.status = 'completed'
          OR (s.status = 'offline' AND s.start_time IS NOT NULL)
          OR s.youtube_lifecycle_status = 'complete'
          OR s.end_time IS NOT NULL
        )
        AND NOT (
          (s.schedule_type = 'daily' OR s.schedule_type = 'weekly')
          AND (s.recurring_enabled = 1 OR s.recurring_enabled = '1' OR s.recurring_enabled = true)
        )
    `;
    const params = [];
    if (userId) {
      query += ` AND (s.user_id = ? OR CAST(s.user_id AS TEXT) = CAST(? AS TEXT))`;
      params.push(userId, String(userId));
    }

    const candidateStreams = await new Promise((resolve, reject) => {
      db.all(query, params, (err, rows) => {
        if (err) return reject(err);
        resolve(rows || []);
      });
    });

    let deletedCount = 0;
    for (const stream of candidateStreams) {
      if (!activeStreams.has(stream.id)) {
        await Stream.delete(stream.id, stream.user_id);
        const bId = stream.youtube_broadcast_id || `scheduled_stream_${stream.id}`;
        db.run('DELETE FROM youtube_broadcast_settings WHERE broadcast_id = ? OR broadcast_id = ?', [bId, `scheduled_stream_${stream.id}`]);
        deletedCount++;
      }
    }

    if (userId && typeof global.invalidateBroadcastsCache === 'function') {
      global.invalidateBroadcastsCache(userId);
    }

    console.log(`[AutoCleanup] Cleaned up ${deletedCount} completed streams from Control Room.`);
    return { success: true, deletedCount };
  } catch (err) {
    console.error('[AutoCleanup] Error during bulk cleanup of completed streams:', err.message);
    return { success: false, error: err.message, deletedCount: 0 };
  }
}

module.exports = {
  startStream,
  stopStream,
  isStreamActive,
  isManuallyStopping,
  getActiveStreams,
  getStreamLogs,
  syncStreamStatuses,
  saveStreamHistory,
  isFFmpegStreamingToKey, // Check if FFmpeg is running for a stream key
  isAnyFFmpegRunning, // Check if any FFmpeg process is running
  // Duration tracking exports
  getDurationInfo,
  getRemainingTime,
  isStreamEndingSoon,
  isStreamDurationExceeded,
  // Unlimited stream detection
  isUnlimitedStream,
  getMaxRetryAttempts,
  // YouTube status sync exports
  getYouTubeStatus,
  isYouTubeMonitored,
  endYouTubeBroadcastForStream,
  ensureYouTubeBroadcastLive,
  ensureFreshYouTubeBroadcastForStream,
  syncYouTubeStreamKeyBeforeStart,
  // RTMP health monitor exports
  getRTMPHealthStatus,
  isRTMPHealthMonitored,
  // Template / Stream auto-cleanup exports
  autoCleanupTemplateStream,
  autoCleanupStream: autoCleanupTemplateStream,
  cleanupAllCompletedTemplateStreams,
  cleanupAllCompletedStreams: cleanupAllCompletedTemplateStreams,
  // Shutdown function for graceful cleanup
  shutdown,
  // Export for testing
  buildFFmpegArgsWithAudio,
  buildFFmpegArgsVideoOnly
};
