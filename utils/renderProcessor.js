const fs = require('fs');
const path = require('path');
const os = require('os');
const ffmpeg = require('fluent-ffmpeg');

const { getFFmpegPath, getFFprobePath } = require('./ffmpegPath');
const ffmpegPath = getFFmpegPath();
const ffprobePath = getFFprobePath();

const { buildVisualizerFilter, validateSettings: validateVisualizerSettings } = require('./visualizerEngine');

ffmpeg.setFfmpegPath(ffmpegPath);
if (ffprobePath) {
  try { ffmpeg.setFfprobePath(ffprobePath); } catch (e) {}
}
console.log('[FFmpeg] Using:', ffmpegPath);

/**
 * Format file path safely for FFmpeg concat demuxer file entries.
 * Converts Windows backslashes to forward slashes and escapes single quotes,
 * preventing 'Impossible to open: No such file or directory' errors on Windows & Linux.
 */
const formatConcatPath = (filePath) => {
  return String(filePath).replace(/\\/g, '/').replace(/'/g, "'\\''");
};

const runFfmpeg = (configure, { onProgress, estimatedDurationSec } = {}) => new Promise((resolve, reject) => {
  const cmd = configure(ffmpeg());
  let progressEmitted = false;
  let lastProgress = 0;
  let lastCommand = '';
  const stderrLines = [];
  if (typeof onProgress === 'function') {
    cmd.on('progress', (p) => {
      progressEmitted = true;
      // Ensure we always pass a valid progress object
      if (p && p.timemark) {
        onProgress(p);
      } else if (p && p.percent) {
        // Some FFmpeg versions report percent directly
        onProgress({ timemark: '00:00:00', percent: p.percent });
      }
    });
  }
  cmd.on('start', (commandLine) => {
    lastCommand = commandLine;
  });
  cmd.on('stderr', (line) => {
    // Keep a rolling buffer of the last stderr lines for diagnostics on failure
    stderrLines.push(line);
    if (stderrLines.length > 40) stderrLines.shift();
  });
  cmd.on('end', () => {
    // If no progress was emitted (stream-copy), emit completion
    if (!progressEmitted && typeof onProgress === 'function') {
      onProgress({ timemark: '99:99:99', percent: 100, _synthetic: true });
    }
    resolve();
  }).on('error', (err) => {
    // Surface the actual FFmpeg command + stderr so silent fallbacks are debuggable
    if (lastCommand) console.error('[FFmpeg] Failed command:', lastCommand);
    if (stderrLines.length) console.error('[FFmpeg] stderr tail:\n' + stderrLines.join('\n'));
    err.ffmpegCommand = lastCommand;
    err.ffmpegStderr = stderrLines.join('\n');
    reject(err);
  }).run();
});

const ffprobeAsync = (filePath) => new Promise((resolve, reject) => {
  ffmpeg.ffprobe(filePath, (err, data) => (err ? reject(err) : resolve(data)));
});

const parseTimeToSeconds = (timemark = '') => {
  const [h = 0, m = 0, s = 0] = String(timemark).split(':');
  return (parseFloat(h) * 3600) + (parseFloat(m) * 60) + parseFloat(s);
};

/**
 * Safely calculate progress percentage from FFmpeg timemark
 * Handles division by zero and NaN cases
 */
const calcProgress = (timemark, totalDuration, minPct = 5, maxPct = 99) => {
  if (!totalDuration || totalDuration <= 0) return minPct;
  const elapsed = parseTimeToSeconds(timemark);
  if (!Number.isFinite(elapsed) || elapsed <= 0) return minPct;
  const pct = Math.round((elapsed / totalDuration) * 100);
  return Math.min(maxPct, Math.max(minPct, pct));
};

/**
 * Apply audio visualizer overlay to a video+audio combination.
 * OPTIMIZED: Uses single-pass encoding with hardware-friendly settings.
 * 
 * @param {Object} params
 * @param {string} params.videoPath - Path to the video file (already looped/trimmed)
 * @param {string} params.audioPath - Path to the audio file (already looped/trimmed)
 * @param {string} params.outputPath - Final output path
 * @param {number} params.duration - Target duration in seconds
 * @param {Object} params.visualizerSettings - Visualizer configuration from frontend
 * @param {Function} params.onProgress - Progress callback (0-100)
 * @param {number} params.progressOffset - Starting progress percentage
 * @param {number} params.progressRange - Range of progress for this step
 * @returns {Promise<string>} Output path
 */
async function applyVisualizerOverlay({ videoPath, audioPath, outputPath, duration, visualizerSettings, onProgress, progressOffset = 0, progressRange = 100 }) {
  // Get video dimensions for proper sizing
  const videoMeta = await ffprobeAsync(videoPath);
  const videoStream = videoMeta.streams?.find(s => s.codec_type === 'video');
  const width = videoStream?.width || 1920;
  const height = videoStream?.height || 1080;
  const fpsStr = videoStream?.r_frame_rate || '30/1';
  let fps = 30;
  try { 
    const parts = fpsStr.split('/');
    fps = parts.length === 2 ? Math.round(parseInt(parts[0]) / parseInt(parts[1])) : parseInt(fpsStr);
  } catch(e) { fps = 30; }
  fps = Math.min(Math.max(fps || 30, 24), 30);

  console.log('[VISUALIZER] Applying visualizer overlay');
  console.log('[VISUALIZER] Type:', visualizerSettings.type);
  console.log('[VISUALIZER] Video:', width, 'x', height, '@', fps, 'fps');
  console.log('[VISUALIZER] Duration:', duration, 's');

  // Build the FFmpeg filter complex (pass fps so filters render at correct rate)
  const { filterComplex, outputMap } = buildVisualizerFilter(visualizerSettings, {
    width,
    height,
    position: visualizerSettings.position || 'bottom',
    fps
  });

  console.log('[VISUALIZER] Filter:', filterComplex);

  const outputOptions = [
    '-filter_complex', filterComplex,
    '-map', outputMap,
    '-map', '1:a',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-pix_fmt', 'yuv420p',
    '-r', String(fps),
    '-g', String(fps * 2),
    '-keyint_min', String(fps),
    '-sc_threshold', '0',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ar', '44100',
    '-ac', '2',
    '-t', String(duration),
    '-movflags', '+faststart',
    '-max_muxing_queue_size', '4096',
    '-vsync', 'cfr',
    '-y'
  ];

  await runFfmpeg((cmd) => {
    return cmd
      .input(videoPath)
      .input(audioPath)
      .outputOptions(outputOptions)
      .output(outputPath);
  }, {
    onProgress: (p) => {
      const progress = progressOffset + Math.min(progressRange - 1, Math.round((parseTimeToSeconds(p.timemark) / duration) * progressRange));
      onProgress?.(progress);
    }
  });

  // Verify output file exists and has size > 0
  if (!fs.existsSync(outputPath)) {
    throw new Error('Visualizer output file was not created');
  }
  const stat = fs.statSync(outputPath);
  if (stat.size < 1000) {
    throw new Error(`Visualizer output file too small (${stat.size} bytes), likely corrupt`);
  }

  console.log('[VISUALIZER] ✓ Output:', (stat.size / 1024 / 1024).toFixed(1), 'MB');
  return outputPath;
}

/**
 * Render video with visualizer in a SINGLE PASS.
 * Takes raw video paths and audio paths, prepares them (loop/concat if needed),
 * then renders final output with visualizer overlay applied directly.
 * This avoids the 2-pass problem where visualizer might not be applied.
 * 
 * @param {Object} params
 * @param {string[]} params.videoPaths - Array of video file paths
 * @param {string[]} params.audioPaths - Array of audio file paths  
 * @param {string} params.outputPath - Final output file path
 * @param {number} params.duration - Target duration in seconds
 * @param {Object} params.visualizerSettings - Visualizer configuration
 * @param {string} params.workDir - Temp working directory
 * @param {Function} params.onProgress - Progress callback
 * @returns {Promise<string>} Output path
 */
async function renderWithVisualizerSinglePass({ videoPaths, audioPaths, outputPath, duration, visualizerSettings, workDir, onProgress }) {
  if (!videoPaths?.length) throw new Error('Video diperlukan');
  if (!audioPaths?.length) throw new Error('Audio diperlukan untuk visualizer');

  console.log('[VIZ-RENDER] ========================================');
  console.log('[VIZ-RENDER] Single-pass visualizer render');
  console.log('[VIZ-RENDER] Videos:', videoPaths.length, '| Audios:', audioPaths.length);
  console.log('[VIZ-RENDER] Duration:', duration, 's');
  console.log('[VIZ-RENDER] Visualizer type:', visualizerSettings.type);
  console.log('[VIZ-RENDER] ========================================');

  onProgress?.(5);

  // Step 1: Prepare looped/concat video if needed
  let preparedVideoPath;
  if (videoPaths.length === 1) {
    const videoMeta = await ffprobeAsync(videoPaths[0]);
    const videoDuration = Number(videoMeta?.format?.duration || 0);
    if (videoDuration >= duration) {
      // Use directly
      preparedVideoPath = videoPaths[0];
    } else {
      // Loop video
      const loops = Math.ceil(duration / videoDuration) + 1;
      const concatFile = path.join(workDir, 'video-concat.txt');
      const lines = Array(loops).fill(`file '${formatConcatPath(videoPaths[0])}'`);
      fs.writeFileSync(concatFile, lines.join('\n'), 'utf8');
      preparedVideoPath = path.join(workDir, 'video-prepared.mp4');
      console.log('[VIZ-RENDER] Looping video', loops, 'times');
      await runFfmpeg((cmd) => cmd
        .input(concatFile)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .outputOptions(['-t', String(duration), '-c:v', 'copy', '-movflags', '+faststart'])
        .output(preparedVideoPath));
    }
  } else {
    // Multiple videos - concat
    const concatFile = path.join(workDir, 'video-concat.txt');
    const totalDur = (await Promise.all(videoPaths.map(p => ffprobeAsync(p))))
      .reduce((s, m) => s + Number(m?.format?.duration || 0), 0);
    const loops = Math.ceil(duration / totalDur) + 1;
    const lines = [];
    for (let i = 0; i < loops; i++) {
      videoPaths.forEach(p => lines.push(`file '${formatConcatPath(p)}'`));
    }
    fs.writeFileSync(concatFile, lines.join('\n'), 'utf8');
    preparedVideoPath = path.join(workDir, 'video-prepared.mp4');
    console.log('[VIZ-RENDER] Concatenating', videoPaths.length, 'videos x', loops, 'loops');
    await runFfmpeg((cmd) => cmd
      .input(concatFile)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .outputOptions(['-t', String(duration), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-movflags', '+faststart'])
      .output(preparedVideoPath));
  }

  onProgress?.(25);

  // Step 2: Prepare looped/concat audio
  let preparedAudioPath;
  if (audioPaths.length === 1) {
    const audioMeta = await ffprobeAsync(audioPaths[0]);
    const audioDuration = Number(audioMeta?.format?.duration || 0);
    if (audioDuration >= duration) {
      preparedAudioPath = audioPaths[0];
    } else {
      const loops = Math.ceil(duration / audioDuration) + 1;
      const concatFile = path.join(workDir, 'audio-concat.txt');
      const lines = Array(loops).fill(`file '${formatConcatPath(audioPaths[0])}'`);
      fs.writeFileSync(concatFile, lines.join('\n'), 'utf8');
      preparedAudioPath = path.join(workDir, 'audio-prepared.aac');
      console.log('[VIZ-RENDER] Looping audio', loops, 'times');
      await runFfmpeg((cmd) => cmd
        .input(concatFile)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .outputOptions(['-t', String(duration), '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2'])
        .output(preparedAudioPath));
    }
  } else {
    // Multiple audios
    const concatFile = path.join(workDir, 'audio-concat.txt');
    const totalDur = (await Promise.all(audioPaths.map(p => ffprobeAsync(p))))
      .reduce((s, m) => s + Number(m?.format?.duration || 0), 0);
    const loops = Math.ceil(duration / totalDur) + 1;
    const lines = [];
    for (let i = 0; i < loops; i++) {
      audioPaths.forEach(p => lines.push(`file '${formatConcatPath(p)}'`));
    }
    fs.writeFileSync(concatFile, lines.join('\n'), 'utf8');
    preparedAudioPath = path.join(workDir, 'audio-prepared.aac');
    console.log('[VIZ-RENDER] Concatenating', audioPaths.length, 'audios x', loops, 'loops');
    await runFfmpeg((cmd) => cmd
      .input(concatFile)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .outputOptions(['-t', String(duration), '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2'])
      .output(preparedAudioPath));
  }

  onProgress?.(40);

  // Step 3: Apply visualizer overlay - this is the FINAL render
  console.log('[VIZ-RENDER] Applying visualizer overlay - FINAL render');
  await applyVisualizerOverlay({
    videoPath: preparedVideoPath,
    audioPath: preparedAudioPath,
    outputPath,
    duration,
    visualizerSettings,
    onProgress: (pct) => onProgress?.(40 + Math.round((pct / 100) * 59)),
    progressOffset: 0,
    progressRange: 100
  });

  // Verify final output
  if (!fs.existsSync(outputPath)) {
    throw new Error('Visualizer render did not produce output file');
  }
  const stat = fs.statSync(outputPath);
  if (stat.size < 10000) {
    throw new Error(`Visualizer output too small (${stat.size} bytes), likely corrupt`);
  }

  console.log('[VIZ-RENDER] ✓ Final output:', (stat.size / 1024 / 1024).toFixed(1), 'MB');
  onProgress?.(99);
  return outputPath;
}

async function renderLoopVideo({ 
  videoPaths, 
  audioPaths, 
  outputPath, 
  targetDurationSeconds, 
  visualizerPreset = 'none', 
  followAudioDuration = false,
  muteVideoAudio = false,
  advancedAudio = {}, 
  watermark = null,
  overlayVideo = null,
  visualizerSettings = null,
  onProgress 
}) {
  if (!videoPaths?.length) throw new Error('Minimal 1 video diperlukan');
  
  // Ensure target output directory exists
  if (outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ozang-render-'));
  const startTime = Date.now();
  
  // Determine if visualizer should be applied
  const shouldApplyVisualizer = visualizerSettings && 
    visualizerSettings.type && 
    visualizerSettings.type !== 'none' && 
    audioPaths?.length > 0;
  
  if (shouldApplyVisualizer) {
    const validation = validateVisualizerSettings(visualizerSettings);
    if (!validation.valid) {
      console.warn('[RENDER] Visualizer settings invalid, skipping:', validation.errors);
    }
  }
  
  try {
    console.log('[RENDER] ========================================');
    console.log('[RENDER] START - Render Job');
    console.log('[RENDER] Videos:', videoPaths.length);
    console.log('[RENDER] Audios:', audioPaths?.length || 0);
    console.log('[RENDER] Target Duration:', targetDurationSeconds, 's');
    console.log('[RENDER] Mute Video Audio:', muteVideoAudio);
    console.log('[RENDER] Visualizer:', shouldApplyVisualizer ? visualizerSettings.type : 'none');
    console.log('[RENDER] Work Dir:', workDir);
    console.log('[RENDER] ========================================');
    
    // Calculate effective target duration
    let effectiveTargetDuration = targetDurationSeconds;
    
    if (followAudioDuration || effectiveTargetDuration <= 0) {
      if (audioPaths?.length > 0) {
        console.log('[RENDER] Calculating audio duration...');
        const audioDurations = await Promise.all(audioPaths.map(async (audioPath) => {
          const meta = await ffprobeAsync(audioPath);
          return Number(meta?.format?.duration || 0);
        }));
        const totalAudioDuration = audioDurations.reduce((sum, val) => sum + val, 0);
        effectiveTargetDuration = totalAudioDuration > 0 ? Math.ceil(totalAudioDuration) : effectiveTargetDuration;
        console.log('[RENDER] Audio duration:', totalAudioDuration, 's');
      } else if (videoPaths?.length > 0) {
        console.log('[RENDER] Single-file / embedded-audio mode: calculating source video duration...');
        const vidDurations = await Promise.all(videoPaths.map(async (videoPath) => {
          const meta = await ffprobeAsync(videoPath).catch(() => null);
          return Number(meta?.format?.duration || 0);
        }));
        const totalVidDur = vidDurations.reduce((sum, val) => sum + val, 0);
        effectiveTargetDuration = totalVidDur > 0 ? Math.ceil(totalVidDur) : Math.max(60, effectiveTargetDuration || 0);
        console.log('[RENDER] Source video duration:', totalVidDur, 's');
      }
    }
    
    console.log('[RENDER] Effective Duration:', effectiveTargetDuration, 's');
    
    // ========================================
    // VISUALIZER PATH: When visualizer is enabled, use single-pass render
    // This guarantees visualizer is applied to output (avoids the 2-pass issue)
    // ========================================
    if (shouldApplyVisualizer) {
      console.log('[RENDER] 🎵 VISUALIZER MODE: Single-pass render with overlay');
      try {
        await renderWithVisualizerSinglePass({
          videoPaths,
          audioPaths,
          outputPath,
          duration: effectiveTargetDuration,
          visualizerSettings,
          workDir,
          onProgress
        });
        const elapsedSeconds = Math.round((Date.now() - startTime) / 1000);
        console.log('[RENDER] ========================================');
        console.log('[RENDER] 🎵 COMPLETED IN', elapsedSeconds, 'SECONDS (VISUALIZER MODE)');
        console.log('[RENDER] ========================================');
        return outputPath;
      } catch (vizError) {
        console.error('[RENDER] ⚠️ Visualizer render failed:', vizError.message);
        console.error('[RENDER] Falling back to standard render without visualizer');
        // Fall through to standard render
      }
    }
    
    // When visualizer is enabled, we render video+audio to a temp file first,
    // then apply the visualizer overlay as a post-processing step.
    const actualOutputPath = shouldApplyVisualizer 
      ? path.join(workDir, 'pre-visualizer-output.mp4') 
      : outputPath;
    
    /**
     * Helper: Apply visualizer post-processing if enabled.
     * Uses single-pass approach: takes the pre-rendered video and applies visualizer overlay.
     * @param {string} renderedPath - Path to the rendered file (actualOutputPath or outputPath)
     * @returns {Promise<string>} Final output path
     */
    async function finalizeWithVisualizer(renderedPath) {
      if (!shouldApplyVisualizer) return renderedPath;
      
      // Determine source file
      let preVizPath;
      if (renderedPath === outputPath && fs.existsSync(outputPath)) {
        preVizPath = path.join(workDir, 'pre-viz-final.mp4');
        fs.renameSync(outputPath, preVizPath);
      } else if (fs.existsSync(actualOutputPath)) {
        preVizPath = actualOutputPath;
      } else {
        console.error('[RENDER] ⚠️ No source file found for visualizer');
        return renderedPath;
      }
      
      // Verify source file is valid
      const srcStat = fs.statSync(preVizPath);
      if (srcStat.size < 1000) {
        console.error('[RENDER] ⚠️ Source file too small, skipping visualizer');
        fs.copyFileSync(preVizPath, outputPath);
        return outputPath;
      }
      
      console.log('[RENDER] 🎵 Applying Audio Visualizer...');
      console.log('[RENDER] Source:', preVizPath, '(' + (srcStat.size / 1024 / 1024).toFixed(1) + ' MB)');
      
      // Extract audio - re-encode to AAC to ensure compatibility with filter
      const vizAudioPath = path.join(workDir, 'viz-audio.aac');
      try {
        await runFfmpeg((cmd) => {
          return cmd
            .input(preVizPath)
            .outputOptions([
              '-vn',
              '-c:a', 'aac',
              '-b:a', '192k',
              '-ar', '44100',
              '-ac', '2',
              '-t', String(effectiveTargetDuration)
            ])
            .output(vizAudioPath);
        });
      } catch (audioErr) {
        console.error('[RENDER] ⚠️ Audio extraction failed:', audioErr.message);
        fs.copyFileSync(preVizPath, outputPath);
        return outputPath;
      }
      
      // Verify audio was extracted
      if (!fs.existsSync(vizAudioPath) || fs.statSync(vizAudioPath).size < 100) {
        console.error('[RENDER] ⚠️ Audio extraction produced empty file');
        fs.copyFileSync(preVizPath, outputPath);
        return outputPath;
      }
      
      try {
        await applyVisualizerOverlay({
          videoPath: preVizPath,
          audioPath: vizAudioPath,
          outputPath: outputPath,
          duration: effectiveTargetDuration,
          visualizerSettings,
          onProgress,
          progressOffset: 0,
          progressRange: 100
        });
        console.log('[RENDER] 🎵 Visualizer applied successfully!');
      } catch (vizError) {
        console.error('[RENDER] ⚠️ Visualizer failed:', vizError.message);
        // Fallback: copy the pre-visualizer output as final
        if (fs.existsSync(preVizPath)) {
          fs.copyFileSync(preVizPath, outputPath);
          console.log('[RENDER] Using pre-visualizer output as fallback');
        }
      }
      
      return outputPath;
    }
    
    // ========================================
    // UNIFIED ULTRA-FAST SINGLE-PASS STREAM COPY PIPELINE
    // Uses 1-pass (-c:v copy -c:a copy) directly to output without intermediate temp files.
    // Falls back to 1-pass (-c:v copy -c:a aac) if audio codecs differ, and only re-encodes
    // video (libx264) if multiple videos have incompatible codecs/resolutions.
    // ========================================
    console.log('[RENDER] ⚡ ULTRA-FAST SINGLE-PASS COPY MODE');

    for (const vp of videoPaths) {
      if (!fs.existsSync(vp)) throw new Error(`Video not found: ${vp}`);
    }
    const hasAudio = Array.isArray(audioPaths) && audioPaths.length > 0;
    if (hasAudio) {
      for (const ap of audioPaths) {
        if (!fs.existsSync(ap)) throw new Error(`Audio not found: ${ap}`);
      }
    }

    onProgress?.(12);

    // Probe all video & audio durations in parallel
    const [videoMetas, audioMetas] = await Promise.all([
      Promise.all(videoPaths.map(vp => ffprobeAsync(vp).catch(() => null))),
      hasAudio ? Promise.all(audioPaths.map(ap => ffprobeAsync(ap).catch(() => null))) : Promise.resolve([])
    ]);

    const totalVideoDuration = videoMetas.reduce((sum, m) => sum + Number(m?.format?.duration || 0), 0);
    const hasAudioInSourceVideo = Boolean(videoMetas[0]?.streams?.some(s => s.codec_type === 'audio'));
    const totalAudioDuration = audioMetas.reduce((sum, m) => sum + Number(m?.format?.duration || 0), 0);

    console.log('[RENDER] Video total duration:', totalVideoDuration, 's | Audio total duration:', totalAudioDuration, 's | Target:', effectiveTargetDuration, 's');

    // Prepare video input (direct if 1 video >= target, otherwise concat list for stream copy)
    let videoInputPath = videoPaths[0];
    let videoIsConcat = false;
    if (videoPaths.length > 1 || totalVideoDuration <= 0 || (totalVideoDuration + 0.5) < effectiveTargetDuration) {
      const safeVidDur = Math.max(1, totalVideoDuration);
      const videoLoops = Math.min(5000, Math.ceil(effectiveTargetDuration / safeVidDur) + 1);
      const videoConcatFile = path.join(workDir, 'videos.txt');
      const videoLines = [];
      for (let i = 0; i < videoLoops; i++) {
        videoPaths.forEach(vPath => videoLines.push(`file '${formatConcatPath(vPath)}'`));
      }
      fs.writeFileSync(videoConcatFile, videoLines.join('\n'), 'utf8');
      videoInputPath = videoConcatFile;
      videoIsConcat = true;
    }

    // Prepare audio input if selected
    let audioInputPath = null;
    let audioIsConcat = false;
    if (hasAudio) {
      if (audioPaths.length === 1 && totalAudioDuration >= effectiveTargetDuration && totalAudioDuration > 0) {
        audioInputPath = audioPaths[0];
      } else {
        const safeAudDur = Math.max(1, totalAudioDuration);
        const audioLoops = Math.min(5000, Math.ceil(effectiveTargetDuration / safeAudDur) + 1);
        const audioConcatFile = path.join(workDir, 'audios.txt');
        const audioLines = [];
        for (let i = 0; i < audioLoops; i++) {
          audioPaths.forEach(aPath => audioLines.push(`file '${formatConcatPath(aPath)}'`));
        }
        fs.writeFileSync(audioConcatFile, audioLines.join('\n'), 'utf8');
        audioInputPath = audioConcatFile;
        audioIsConcat = true;
      }
    }

    const runSinglePass = async ({ videoCodec, audioCodec, minPct = 15, maxPct = 99 }) => {
      if (fs.existsSync(actualOutputPath)) {
        try { fs.unlinkSync(actualOutputPath); } catch (_) {}
      }
      await runFfmpeg((cmd) => {
        cmd.input(videoInputPath);
        if (videoIsConcat) cmd.inputOptions(['-f', 'concat', '-safe', '0']);

        if (hasAudio && audioInputPath) {
          cmd.input(audioInputPath);
          if (audioIsConcat) cmd.inputOptions(['-f', 'concat', '-safe', '0']);
        }

        const opts = ['-t', String(effectiveTargetDuration)];
        if (hasAudio && audioInputPath) {
          opts.push('-map', '0:v:0', '-map', '1:a:0');
        }

        if (videoCodec === 'copy') {
          opts.push('-c:v', 'copy');
        } else {
          opts.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
        }

        if (!hasAudio && (muteVideoAudio || !hasAudioInSourceVideo)) {
          opts.push('-an');
        } else if (audioCodec === 'copy') {
          opts.push('-c:a', 'copy');
        } else {
          opts.push('-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2');
        }

        opts.push('-movflags', '+faststart');
        return cmd.outputOptions(opts).output(actualOutputPath);
      }, {
        onProgress: (p) => {
          const progress = calcProgress(p.timemark, effectiveTargetDuration, minPct, maxPct);
          onProgress?.(progress);
        }
      });

      if (!fs.existsSync(actualOutputPath) || fs.statSync(actualOutputPath).size < 10000) {
        throw new Error('FFmpeg produced empty or invalid output file');
      }
    };

    onProgress?.(15);

    // Attempt 1: Pure 1-Pass Stream Copy (-c:v copy -c:a copy) — fastest possible!
    let renderedOk = false;
    try {
      console.log('[RENDER] Attempt 1: 1-Pass Stream Copy (-c:v copy -c:a copy)...');
      await runSinglePass({ videoCodec: 'copy', audioCodec: 'copy' });
      renderedOk = true;
      console.log('[RENDER] ⚡ 1-Pass Stream Copy succeeded!');
    } catch (copyErr) {
      console.warn('[RENDER] Attempt 1 (pure copy) failed:', copyErr.message);
    }

    // Attempt 2: 1-Pass Video Copy + AAC Audio (-c:v copy -c:a aac) — still zero video re-encode!
    if (!renderedOk && (hasAudio || (!muteVideoAudio && hasAudioInSourceVideo))) {
      try {
        console.log('[RENDER] Attempt 2: 1-Pass Video Copy + AAC Audio (-c:v copy -c:a aac)...');
        onProgress?.(18);
        await runSinglePass({ videoCodec: 'copy', audioCodec: 'aac', minPct: 18, maxPct: 99 });
        renderedOk = true;
        console.log('[RENDER] ⚡ 1-Pass Video Copy + AAC succeeded!');
      } catch (aacErr) {
        console.warn('[RENDER] Attempt 2 (video copy + aac) failed:', aacErr.message);
      }
    }

    // Attempt 3: Full Re-encode Fallback (only if mixed video codecs/resolutions prevent -c:v copy)
    if (!renderedOk) {
      console.log('[RENDER] Attempt 3: Re-encode fallback (libx264 + aac)...');
      onProgress?.(20);
      await runSinglePass({ videoCodec: 'libx264', audioCodec: 'aac', minPct: 20, maxPct: 99 });
      console.log('[RENDER] Re-encode fallback completed!');
    }

    const elapsedSeconds = Math.round((Date.now() - startTime) / 1000);
    console.log('[RENDER] ========================================');
    console.log('[RENDER] ⚡ COMPLETED IN', elapsedSeconds, 'SECONDS');
    console.log('[RENDER] Output:', actualOutputPath);
    console.log('[RENDER] ========================================');

    return await finalizeWithVisualizer(actualOutputPath);
    
  } catch (error) {
    console.error('[RENDER] ERROR:', error.message);
    throw error;
  } finally {
    // Cleanup
    try {
      if (fs.existsSync(workDir)) {
        fs.rmSync(workDir, { recursive: true, force: true });
      }
    } catch (err) {
      console.error('[RENDER] Cleanup error:', err.message);
    }
  }
}

// Fast loop video using pure 1-pass stream copy (no re-encoding, no +faststart double-pass rewrite)
async function loopVideoFast({ inputPath, outputPath, loopCount, onProgress }) {
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('Input video not found');
  }
  
  if (!loopCount || loopCount < 2) {
    throw new Error('Loop count must be at least 2');
  }

  if (outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  }
  
  console.log(`[LOOP] Starting ultra-fast stream copy loop: ${loopCount}x`);
  
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ozang-loop-'));
  
  try {
    // Get video duration
    const meta = await ffprobeAsync(inputPath).catch(() => null);
    const duration = Number(meta?.format?.duration || 0);
    const totalDuration = duration > 0 ? (duration * loopCount) : 0;

    onProgress?.(12);
    
    // Create concat file
    const concatFile = path.join(workDir, 'concat.txt');
    const concatContent = Array(loopCount).fill(`file '${formatConcatPath(inputPath)}'`).join('\n');
    fs.writeFileSync(concatFile, concatContent, 'utf8');
    
    // Use concat demuxer with pure stream copy (skip +faststart so FFmpeg writes in a single sequential disk pass!)
    await runFfmpeg((cmd) => {
      return cmd
        .input(concatFile)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .outputOptions([
          '-c', 'copy'
        ])
        .output(outputPath);
    }, {
      onProgress: (p) => {
        if (totalDuration > 0) {
          const progress = calcProgress(p.timemark, totalDuration, 12, 99);
          onProgress?.(progress);
        }
      }
    });
    
    console.log('[LOOP] Completed');
    return outputPath;
    
  } catch (error) {
    console.error('[LOOP] Error:', error.message);
    throw error;
  } finally {
    try {
      if (fs.existsSync(workDir)) {
        fs.rmSync(workDir, { recursive: true, force: true });
      }
    } catch (err) {
      console.error('[LOOP] Cleanup error:', err.message);
    }
  }
}

module.exports = { 
  renderLoopVideo, 
  loopVideoFast, 
  applyVisualizerOverlay,
  formatConcatPath,
  runFfmpeg,
  ffprobeAsync
};
