/**
 * YouTube Sync Client-Side JavaScript
 */

if (typeof window.refreshStudioAndControlRoom !== 'function') {
  window.refreshStudioAndControlRoom = function () {
    if (typeof window.refreshControlRoom === 'function') {
      window.refreshControlRoom();
    } else if (typeof window.loadStreams === 'function') {
      window.loadStreams();
      if (typeof window.loadLiveLimitInfo === 'function') window.loadLiveLimitInfo();
    }
    if (typeof broadcastsCache !== 'undefined' && broadcastsCache) {
      broadcastsCache.data = null;
      broadcastsCache.timestamp = null;
    }
    if (typeof refreshBroadcasts === 'function') {
      refreshBroadcasts({ silent: true });
    }
    if (typeof refreshLiveStats === 'function') {
      refreshLiveStats();
    }
    setTimeout(() => {
      if (typeof window.refreshControlRoom === 'function') {
        window.refreshControlRoom();
      } else if (typeof window.loadStreams === 'function') {
        window.loadStreams();
      }
      if (typeof refreshBroadcasts === 'function') {
        refreshBroadcasts({ silent: true });
      }
    }, 2500);
  };
}

// Toggle Connected Accounts collapsible
function toggleConnectedAccounts() {
  console.log('[Collapsible] Toggle function called');

  const accountsList = document.getElementById('connectedAccountsList');
  const chevron = document.getElementById('accountsChevron');

  console.log('[Collapsible] accountsList:', accountsList);
  console.log('[Collapsible] chevron:', chevron);

  if (!accountsList || !chevron) {
    console.error('[Collapsible] Elements not found!');
    return;
  }

  const isHidden = accountsList.style.display === 'none' || !accountsList.style.display;

  console.log('[Collapsible] Current state - isHidden:', isHidden);

  if (isHidden) {
    // Expand
    console.log('[Collapsible] Expanding...');
    accountsList.style.display = 'block';
    chevron.style.transform = 'rotate(180deg)';
  } else {
    // Collapse
    console.log('[Collapsible] Collapsing...');
    accountsList.style.display = 'none';
    chevron.style.transform = 'rotate(0deg)';
  }

  console.log('[Collapsible] Toggle complete');
}

// Toggle OAuth Section (main form) - Hidden by default
function toggleOAuthSection(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  console.log('[OAuth] Toggle function called');

  const oauthSection = document.getElementById('oauthSection');
  const chevron = document.getElementById('oauthSectionChevron');

  console.log('[OAuth] oauthSection:', oauthSection);
  console.log('[OAuth] chevron:', chevron);

  if (!oauthSection || !chevron) {
    console.error('[OAuth] Elements not found!');
    return;
  }

  const isHidden = oauthSection.classList.contains('hidden');
  console.log('[OAuth] isHidden:', isHidden);

  if (isHidden) {
    // Expand
    oauthSection.classList.remove('hidden');
    chevron.style.transform = 'rotate(90deg)';
    console.log('[OAuth] Expanded');
  } else {
    // Collapse
    oauthSection.classList.add('hidden');
    chevron.style.transform = 'rotate(0deg)';
    console.log('[OAuth] Collapsed');
  }
}

// Toggle OAuth Section (modal)
function toggleOAuthSectionModal(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  console.log('[OAuth Modal] Toggle function called');

  const oauthSection = document.getElementById('oauthSectionModal');
  const chevron = document.getElementById('oauthSectionModalChevron');

  if (!oauthSection || !chevron) {
    console.error('[OAuth Modal] Elements not found!');
    return;
  }

  const isHidden = oauthSection.classList.contains('hidden');

  if (isHidden) {
    // Expand
    oauthSection.classList.remove('hidden');
    chevron.style.transform = 'rotate(90deg)';
  } else {
    // Collapse
    oauthSection.classList.add('hidden');
    chevron.style.transform = 'rotate(0deg)';
  }
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Escape string for use in JavaScript string literals (single quotes)
function escapeJsString(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

// Get CSRF token from meta tag or form
function getCsrfToken() {
  const metaTag = document.querySelector('meta[name="csrf-token"]');
  if (metaTag) return metaTag.getAttribute('content');

  const hiddenInput = document.querySelector('input[name="_csrf"]');
  if (hiddenInput) return hiddenInput.value;

  return '';
}

// Show toast notification (compact glowing card, centered in viewport, 2 seconds duration, no icons)
function showToast(message, type = 'success') {
  // Support both (type, message) and (message, type) argument orders
  if (['success', 'error', 'info', 'warning'].includes(message) && type && !['success', 'error', 'info', 'warning'].includes(type)) {
    const temp = message;
    message = type;
    type = temp;
  }
  if (!message) return;

  // Clean any leading icons or symbols (e.g. "✓ ", "✨ ") to keep it 100% clean modern text
  let cleanMessage = typeof message === 'string' ? message.replace(/^[\s✓✔✗✕✖✨]+/, '').trim() : message;

  // Remove existing toast immediately so there is never overlap
  const existingToast = document.getElementById('globalAppToast');
  if (existingToast) {
    existingToast.remove();
  }

  // Glow styles definition (pure modern cyber/emerald glow, subtle neon borders)
  let glowStyle = 'background: rgba(6, 22, 16, 0.95); border: 1px solid rgba(16, 185, 129, 0.7); box-shadow: 0 0 25px rgba(16, 185, 129, 0.45), 0 0 50px rgba(16, 185, 129, 0.18), inset 0 0 14px rgba(16, 185, 129, 0.12); color: #ecfdf5;';

  if (type === 'error') {
    glowStyle = 'background: rgba(28, 8, 12, 0.95); border: 1px solid rgba(239, 68, 68, 0.7); box-shadow: 0 0 25px rgba(239, 68, 68, 0.45), 0 0 50px rgba(239, 68, 68, 0.18), inset 0 0 14px rgba(239, 68, 68, 0.12); color: #fef2f2;';
  } else if (type === 'warning') {
    glowStyle = 'background: rgba(28, 16, 6, 0.95); border: 1px solid rgba(245, 158, 11, 0.7); box-shadow: 0 0 25px rgba(245, 158, 11, 0.45), 0 0 50px rgba(245, 158, 11, 0.18), inset 0 0 14px rgba(245, 158, 11, 0.12); color: #fffbeb;';
  } else if (type === 'info') {
    glowStyle = 'background: rgba(8, 18, 32, 0.95); border: 1px solid rgba(59, 130, 246, 0.7); box-shadow: 0 0 25px rgba(59, 130, 246, 0.45), 0 0 50px rgba(59, 130, 246, 0.18), inset 0 0 14px rgba(59, 130, 246, 0.12); color: #eff6ff;';
  }

  const toast = document.createElement('div');
  toast.id = 'globalAppToast';
  // Murni di tengah layar (top-1/2 left-1/2), ramping dan tidak memanjang (w-[260px] sm:w-[290px])
  toast.className = 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[99999] pointer-events-none transition-all duration-250 ease-out transform scale-90 opacity-0 w-[260px] sm:w-[290px] max-w-[85vw]';

  toast.innerHTML = `
    <div style="${glowStyle}" class="backdrop-blur-xl px-5 py-3 sm:px-6 sm:py-3.5 rounded-2xl text-center text-xs sm:text-sm font-semibold tracking-wide leading-snug break-words shadow-2xl">
      ${cleanMessage}
    </div>
  `;

  document.body.appendChild(toast);

  // Trigger smooth enter animation (scale up + fade in)
  requestAnimationFrame(() => {
    toast.classList.remove('scale-90', 'opacity-0');
    toast.classList.add('scale-100', 'opacity-100');
  });

  // Disappear after exactly 2 seconds (2000ms)
  setTimeout(() => {
    toast.classList.remove('scale-100', 'opacity-100');
    toast.classList.add('scale-90', 'opacity-0');
    setTimeout(() => toast.remove(), 250);
  }, 2000);
}
window.showToast = showToast;

// Cache for broadcasts to avoid repeated API calls
let broadcastsCache = {
  data: null,
  timestamp: null,
  ttl: 60000 // 60 seconds cache for populated lists
};

// Lazy load broadcasts after page loads (for performance optimization)
async function lazyLoadBroadcasts() {
  const loadingContainer = document.getElementById('broadcastsLoadingContainer');
  const broadcastsContainer = document.getElementById('broadcastsContainer');

  // Check if we need to lazy load (loading container exists)
  if (!loadingContainer) {
    // If cache was invalidated or expired (empty list expires after 3 seconds)
    const currentMaxAge = (broadcastsCache.data && broadcastsCache.data.length > 0) ? broadcastsCache.ttl : 3000;
    if (!broadcastsCache.data || (broadcastsCache.timestamp && Date.now() - broadcastsCache.timestamp > currentMaxAge)) {
      console.log('[Performance] Broadcasts cache empty/expired on tab switch, refreshing in background...');
      try {
        const response = await fetch('/api/youtube/broadcasts?force=1', {
          headers: { 'X-CSRF-Token': getCsrfToken() }
        });
        const data = await response.json();
        if (data.success && data.broadcasts !== undefined) {
          broadcastsCache.data = data.broadcasts;
          broadcastsCache.timestamp = Date.now();
          if (broadcastsContainer) {
            broadcastsContainer.style.display = 'block';
            broadcastsContainer.classList.remove('hidden');
            if (data.broadcasts.length > 0) {
              renderBroadcastsGrouped(data.broadcasts, data.accounts || [], data.errors || []);
            } else if (typeof renderEmptyState === 'function') {
              renderEmptyState(data.errors || []);
            }
          }
        }
      } catch (err) {
        console.warn('[Performance] Background broadcast refresh error:', err);
      }
    } else {
      console.log('[Performance] Broadcasts already rendered and cache fresh, skipping lazy load');
    }
    return;
  }

  console.log('[Performance] Starting lazy load of broadcasts...');
  console.log('[Performance] User agent:', navigator.userAgent);
  console.log('[Performance] Is mobile:', /Mobile|Android|iPhone/i.test(navigator.userAgent));

  // Add timeout to prevent infinite loading
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    console.error('[Performance] Request timeout after 20 seconds');
    controller.abort();
  }, 20000); // 20 second timeout (increased)

  try {
    console.log('[Performance] Fetching broadcasts from API...');
    const response = await fetch('/api/youtube/broadcasts', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);
    console.log('[Performance] API response received, status:', response.status);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log('[Performance] API Response:', data);
    console.log('[Performance] Broadcasts count:', data.broadcasts ? data.broadcasts.length : 0);
    console.log('[Performance] Accounts count:', data.accounts ? data.accounts.length : 0);

    // Log sample broadcasts for debugging
    if (data.broadcasts && data.broadcasts.length > 0) {
      console.log('[Performance] Sample broadcasts (first 3):');
      data.broadcasts.slice(0, 3).forEach((b, i) => {
        console.log(`  ${i + 1}. ${b.title} - Status: ${b.lifeCycleStatus} - Scheduled: ${b.scheduledStartTime}`);
      });
    }

    // CRITICAL: Hide loading and show container FIRST (before any rendering)
    console.log('[Performance] Hiding loading container...');
    if (loadingContainer) {
      loadingContainer.style.display = 'none';
      loadingContainer.remove();
    }
    console.log('[Performance] Showing broadcasts container...');
    if (broadcastsContainer) {
      broadcastsContainer.style.display = 'block';
      broadcastsContainer.classList.remove('hidden');
    }

    if (data.success && data.broadcasts !== undefined) {
      console.log(`[Performance] Loaded ${data.broadcasts.length} broadcasts`);

      // Update cache
      broadcastsCache.data = data.broadcasts;
      broadcastsCache.timestamp = Date.now();

      // Then render broadcasts
      if (data.broadcasts.length > 0) {
        console.log('[Performance] Rendering broadcasts...');
        renderBroadcastsGrouped(data.broadcasts, data.accounts || [], data.errors || []);
        console.log('[Performance] Broadcasts rendered successfully');
      } else {
        console.log('[Performance] No broadcasts, showing empty state');
        renderEmptyState(data.errors || []);
      }
    } else {
      console.error('[Performance] Failed to load broadcasts:', data.error || 'Unknown error');
      renderEmptyState(data.errors || (data.error ? [{ error: data.error, message: data.message }] : []));
    }
  } catch (error) {
    clearTimeout(timeoutId);
    console.error('[Performance] Error loading broadcasts:', error);
    console.error('[Performance] Error name:', error.name);
    console.error('[Performance] Error message:', error.message);
    console.error('[Performance] Error stack:', error.stack);

    // CRITICAL: Always hide loading and show container on error
    console.log('[Performance] Error occurred, hiding loading container...');
    if (loadingContainer) {
      loadingContainer.style.display = 'none';
      loadingContainer.remove();
    }
    console.log('[Performance] Showing broadcasts container...');
    if (broadcastsContainer) {
      broadcastsContainer.style.display = 'block';
      broadcastsContainer.classList.remove('hidden');
    }

    if (error.name === 'AbortError') {
      console.error('[Performance] Request timeout - taking too long to load broadcasts');
      showTimeoutError();
    } else {
      showErrorState(error.message);
    }
  }
}

// Show error state
function showErrorState(errorMessage) {
  const container = document.getElementById('broadcastsContainer');
  if (!container) return;

  container.innerHTML = `
    <div class="bg-gray-800 rounded-lg p-10 text-center border-2 border-red-500/30">
      <div class="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl">
        ⚠️
      </div>
      <p class="text-red-400 font-medium mb-2">Failed to load broadcasts</p>
      <p class="text-gray-400 text-sm mb-4">${escapeHtml(errorMessage || 'An error occurred')}</p>
      <button onclick="window.location.reload()"
        class="bg-primary hover:bg-primary/80 text-white px-4 py-2 rounded-lg transition-colors inline-flex items-center gap-2">
        <span>🔄 Retry</span>
      </button>
    </div>
  `;
}

// Show timeout error message
function showTimeoutError() {
  const container = document.getElementById('broadcastsContainer');
  if (!container) return;

  container.innerHTML = `
    <div class="bg-gray-800 rounded-lg p-10 text-center border-2 border-yellow-500/30">
      <div class="w-16 h-16 bg-yellow-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
        <i class="ti ti-clock-exclamation text-yellow-500 text-2xl"></i>
      </div>
      <p class="text-yellow-400 font-medium mb-2">Loading took too long</p>
      <p class="text-gray-400 text-sm mb-4">The request timed out. This might be due to slow network or too many broadcasts.</p>
      <button onclick="window.location.reload()"
        class="bg-primary hover:bg-primary/80 text-white px-4 py-2 rounded-lg transition-colors inline-flex items-center gap-2">
        <i class="ti ti-refresh"></i>
        <span>Retry</span>
      </button>
    </div>
  `;
}

// Render empty state with optional reconnect alert
function renderEmptyState(accountErrors) {
  const container = document.getElementById('broadcastsContainer');
  if (!container) return;

  let errorBanner = '';
  if (accountErrors && accountErrors.length > 0) {
    const expiredAccounts = accountErrors.filter(e => e.isTokenExpired || e.error === 'TOKEN_EXPIRED');
    if (expiredAccounts.length > 0) {
      const channelNames = expiredAccounts.map(a => a.channelName || 'Akun YouTube').join(', ');
      errorBanner = `
        <div class="mb-4 p-4 bg-amber-500/15 border border-amber-500/40 rounded-xl text-left">
          <div class="flex items-center gap-2 text-amber-400 font-semibold mb-1 text-sm">
            <i class="ti ti-alert-triangle text-lg"></i>
            <span>Akun YouTube Perlu Dihubungkan Ulang</span>
          </div>
          <p class="text-xs text-gray-300 mb-3">
            Token Google untuk <strong>${escapeHtml(channelNames)}</strong> telah kedaluwarsa atau dicabut oleh Google. Silakan klik tombol di bawah untuk Reconnect.
          </p>
          <button type="button" onclick="openAddAccountModal()" class="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-md">
            <i class="ti ti-plug"></i>
            <span>Hubungkan Ulang (Reconnect)</span>
          </button>
        </div>
      `;
    }
  }

  container.innerHTML = `
    ${errorBanner}
    <div class="bg-gray-800/80 border border-gray-750/70 rounded-xl p-8 sm:p-10 text-center shadow-sm">
      <div class="w-16 h-16 bg-dark-700/90 rounded-full flex items-center justify-center mx-auto mb-4 border border-gray-700/50">
        <i class="ti ti-broadcast text-gray-400 text-2xl"></i>
      </div>
      <p class="text-gray-200 font-semibold mb-2 text-base">No scheduled broadcasts</p>
      <p class="text-gray-400 text-sm max-w-md mx-auto leading-relaxed">
        Belum ada siaran terjadwal. Siaran channel utama YouTube disinkronkan otomatis di latar belakang. Gunakan tombol <strong class="text-white">Broadcast</strong> di atas untuk membuat siaran baru.
      </p>
    </div>
  `;
}

// Render broadcasts grouped by channel
// Update Next Live / Scheduled chip in Live Stats bar
function updateNextScheduleChip(broadcasts) {
  const countEl = document.getElementById('scheduledCountNum');
  const countMobileEl = document.getElementById('scheduledCountNumMobile');
  const timeEl = document.getElementById('nextScheduleTime');
  const timeMobileEl = document.getElementById('nextScheduleTimeMobile');
  const chipEl = document.getElementById('nextScheduleChip');

  const list = Array.isArray(broadcasts) ? broadcasts : [];
  const upcoming = list.filter(b => {
    if (!b) return false;
    const status = String(b.lifeCycleStatus || b.lifecycle_status || b.status || '').toLowerCase();
    return status !== 'live' && status !== 'complete' && status !== 'completed' && status !== 'ended' && status !== 'revoked';
  });

  if (countEl) countEl.textContent = upcoming.length;
  if (countMobileEl) countMobileEl.textContent = upcoming.length;

  let nextItem = null;
  let nextMs = Infinity;
  const nowGrace = Date.now() - 5 * 60 * 1000;

  upcoming.forEach(b => {
    const raw = b.scheduledStartTime || b.schedule_time || b.scheduleTime || null;
    if (!raw) return;
    const ts = new Date(raw).getTime();
    if (!isNaN(ts) && ts >= nowGrace && ts < nextMs) {
      nextMs = ts;
      nextItem = { ts, title: b.title || 'Siaran Terjadwal' };
    }
  });

  // Fallback to earliest valid timestamp if all are slightly older
  if (!nextItem) {
    upcoming.forEach(b => {
      const raw = b.scheduledStartTime || b.schedule_time || b.scheduleTime || null;
      if (!raw) return;
      const ts = new Date(raw).getTime();
      if (!isNaN(ts) && ts < nextMs) {
        nextMs = ts;
        nextItem = { ts, title: b.title || 'Siaran Terjadwal' };
      }
    });
  }

  if (nextItem) {
    const d = new Date(nextItem.ts);
    const hhmm = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).replace('.', ':');
    const todayStr = new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });
    const itemDayStr = d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });
    const label = (todayStr === itemDayStr) ? hhmm : `${d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', timeZone: 'Asia/Jakarta' })} ${hhmm}`;

    if (timeEl) {
      timeEl.textContent = `• ${label}`;
      timeEl.classList.remove('hidden');
    }
    if (timeMobileEl) {
      timeMobileEl.textContent = label;
      timeMobileEl.classList.remove('hidden');
    }
    if (chipEl) {
      chipEl.title = `Jadwal berikutnya: ${nextItem.title} (${label} WIB)`;
    }
  } else {
    if (timeEl) {
      timeEl.textContent = '';
      timeEl.classList.add('hidden');
    }
    if (timeMobileEl) {
      timeMobileEl.textContent = '';
      timeMobileEl.classList.add('hidden');
    }
    if (chipEl) {
      chipEl.title = upcoming.length > 0 ? `${upcoming.length} siaran terjadwal` : 'Belum ada jadwal siaran';
    }
  }
}

// Track recently deleted broadcast IDs to prevent YouTube API eventual-consistency flicker
window._recentlyDeletedBroadcastIds = window._recentlyDeletedBroadcastIds || new Map();

function markBroadcastsRecentlyDeleted(ids) {
  const now = Date.now();
  (ids || []).forEach(id => {
    if (id !== undefined && id !== null) {
      window._recentlyDeletedBroadcastIds.set(String(id), now);
    }
  });
}

function filterRecentlyDeletedBroadcasts(broadcasts) {
  if (!Array.isArray(broadcasts)) return [];
  const now = Date.now();
  const TTL_MS = 15000;
  for (const [id, ts] of window._recentlyDeletedBroadcastIds.entries()) {
    if (now - ts > TTL_MS) {
      window._recentlyDeletedBroadcastIds.delete(id);
    }
  }
  if (window._recentlyDeletedBroadcastIds.size === 0) return broadcasts;
  return broadcasts.filter(b => b && !window._recentlyDeletedBroadcastIds.has(String(b.id)));
}

function renderBroadcastsGrouped(broadcasts, accounts, accountErrors) {
  broadcasts = filterRecentlyDeletedBroadcasts(broadcasts);
  console.log('[renderBroadcastsGrouped] Starting render with', broadcasts.length, 'broadcasts');
  updateNextScheduleChip(broadcasts);
  console.log('[renderBroadcastsGrouped] Accounts:', accounts);
  console.log('[renderBroadcastsGrouped] Sample broadcast:', broadcasts[0]);

  const container = document.getElementById('broadcastsContainer');
  if (!container) {
    console.error('[renderBroadcastsGrouped] Container not found!');
    return;
  }

  // Create account map for fallback
  const accountMap = {};
  if (accounts && accounts.length > 0) {
    accounts.forEach(acc => {
      accountMap[acc.id] = acc.channelName || null;
    });
  }
  console.log('[renderBroadcastsGrouped] Account map:', accountMap);

  // Group broadcasts by channel with strict broadcast ID deduplication
  const seenBroadcastIds = new Set();
  const groupedBroadcasts = {};
  broadcasts.forEach(broadcast => {
    if (!broadcast) return;
    const lifeStatus = String(broadcast.lifeCycleStatus || broadcast.lifecycle_status || broadcast.status || '').toLowerCase();
    if (lifeStatus === 'complete' || lifeStatus === 'completed' || lifeStatus === 'ended' || lifeStatus === 'revoked') {
      return;
    }
    const bId = broadcast.id || broadcast.broadcastId || broadcast.youtube_broadcast_id;
    if (bId) {
      if (seenBroadcastIds.has(bId)) {
        console.log('[renderBroadcastsGrouped] Skipping duplicate broadcast ID:', bId);
        return;
      }
      seenBroadcastIds.add(bId);
    }

    // PRIORITY: Use channelName from broadcast first, then fallback to accountMap
    let channelName = broadcast.channelName || accountMap[broadcast.accountId];

    // If still no channel name, use a descriptive fallback
    if (!channelName) {
      channelName = `YouTube Account #${broadcast.accountId}`;
      console.warn('[renderBroadcastsGrouped] No channel name found for broadcast:', broadcast.id, 'accountId:', broadcast.accountId);
    }

    if (!groupedBroadcasts[channelName]) {
      groupedBroadcasts[channelName] = {
        accountId: broadcast.accountId,
        broadcasts: []
      };
    }
    groupedBroadcasts[channelName].broadcasts.push(broadcast);
  });
  console.log('[renderBroadcastsGrouped] Grouped broadcasts:', Object.keys(groupedBroadcasts));

  // Render each channel group
  container.innerHTML = '';

  // Render error banner if any accounts have expired tokens
  if (accountErrors && accountErrors.length > 0) {
    const expiredAccounts = accountErrors.filter(e => e.isTokenExpired || e.error === 'TOKEN_EXPIRED');
    if (expiredAccounts.length > 0) {
      const channelNames = expiredAccounts.map(a => a.channelName || 'Akun YouTube').join(', ');
      const bannerDiv = document.createElement('div');
      bannerDiv.className = 'mb-4 p-4 bg-amber-500/15 border border-amber-500/40 rounded-xl text-left';
      bannerDiv.innerHTML = `
        <div class="flex items-center gap-2 text-amber-400 font-semibold mb-1 text-sm">
          <i class="ti ti-alert-triangle text-lg"></i>
          <span>Perhatian: Akun YouTube Perlu Dihubungkan Ulang</span>
        </div>
        <p class="text-xs text-gray-300 mb-3">
          Token Google untuk akun <strong>${escapeHtml(channelNames)}</strong> telah kedaluwarsa. Siaran untuk akun ini mungkin tidak dapat disinkronkan sampai Anda menghubungkan ulang akun.
        </p>
        <button type="button" onclick="openAddAccountModal()" class="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-md">
          <i class="ti ti-plug"></i>
          <span>Hubungkan Ulang (Reconnect)</span>
        </button>
      `;
      container.appendChild(bannerDiv);
    }
  }

  const channelNames = Object.keys(groupedBroadcasts);

  if (channelNames.length === 0) {
    console.warn('[renderBroadcastsGrouped] No channels to render');
    renderEmptyState(accountErrors);
    return;
  }

  channelNames.forEach((channelName, channelIndex) => {
    const group = groupedBroadcasts[channelName];
    console.log(`[renderBroadcastsGrouped] Rendering channel ${channelIndex}: ${channelName} with ${group.broadcasts.length} broadcasts`);
    try {
      const channelDiv = createChannelGroup(channelName, group, channelIndex);
      container.appendChild(channelDiv);
    } catch (error) {
      console.error(`[renderBroadcastsGrouped] Error rendering channel ${channelName}:`, error);
    }
  });

  console.log('[renderBroadcastsGrouped] Render complete');
}

// Create channel group element
function createChannelGroup(channelName, group, channelIndex) {
  try {
    const div = document.createElement('div');
    div.className = 'channel-broadcast-group bg-gray-800 rounded-lg shadow-md overflow-hidden';

    const headerHtml = `
      <div class="flex items-center justify-between px-4 py-3 bg-dark-700 cursor-pointer hover:bg-dark-600 transition-colors"
        onclick="toggleBroadcastChannel('${channelIndex}')">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 bg-red-500/20 rounded-lg flex items-center justify-center text-xl">
            📺
          </div>
          <div>
            <span class="font-medium text-white">${escapeHtml(channelName)}</span>
            <span class="ml-2 text-xs text-gray-400 channel-broadcast-count">(${group.broadcasts.length} broadcasts)</span>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <input type="checkbox" class="channel-select-all w-4 h-4 rounded border-gray-600 bg-dark-700 text-primary focus:ring-primary cursor-pointer"
            onclick="event.stopPropagation(); toggleChannelSelectAll(this, ${group.accountId})"
            title="Select all in this channel">
          <span class="text-gray-400 text-xl transition-transform" id="channelChevron_${channelIndex}" style="display: inline-block;">▼</span>
        </div>
      </div>
    `;

    const broadcastsHtml = group.broadcasts.map((broadcast, index) => {
      try {
        return createBroadcastRowHtml(broadcast, index);
      } catch (err) {
        console.error(`[createChannelGroup] Error rendering broadcast ${index}:`, err, broadcast);
        return `<div class="p-4 text-red-400">Error rendering broadcast: ${escapeHtml(broadcast.title || 'Unknown')}</div>`;
      }
    }).join('');

    // Channel groups are expanded by default so broadcasts are immediately visible
    const isExpanded = true;
    div.innerHTML = `
      ${headerHtml}
      <div id="channelBroadcasts_${channelIndex}" class="divide-y divide-gray-700/50" style="display: ${isExpanded ? 'block' : 'none'};">
        ${broadcastsHtml}
      </div>
    `;

    return div;
  } catch (error) {
    console.error('[createChannelGroup] Error:', error);
    const errorDiv = document.createElement('div');
    errorDiv.className = 'bg-red-500/20 p-4 rounded-lg';
    errorDiv.innerHTML = `<p class="text-red-400">Error rendering channel: ${escapeHtml(channelName)}</p>`;
    return errorDiv;
  }
}

// Create broadcast row HTML
function createBroadcastRowHtml(broadcast, index) {
  try {
    // Safely parse duration
    const durationHours = parseInt(broadcast.streamDurationHours) || parseInt(broadcast.stream_duration_hours) || 0;
    const durationMinutes = parseInt(broadcast.streamDurationMinutes) || parseInt(broadcast.stream_duration_minutes) || parseInt(broadcast.duration) || 0;

    // Safely stringify broadcast data
    const broadcastData = JSON.stringify({
      id: broadcast.id,
      accountId: broadcast.accountId,
      title: broadcast.title || '',
      description: broadcast.description || "",
      privacyStatus: broadcast.privacyStatus || 'private',
      streamId: broadcast.streamId || null,
      streamKey: broadcast.streamKey || "",
      categoryId: broadcast.categoryId || "22",
      tags: broadcast.tags || [],
      thumbnailPath: broadcast.thumbnailPath || null,
      pinnedThumbnail: broadcast.pinnedThumbnail || broadcast.pinned_thumbnail || null,
      streamDurationHours: durationHours,
      streamDurationMinutes: durationMinutes,
      duration: durationMinutes,
      loopVideo: broadcast.loopVideo !== false && broadcast.loop_video !== false,
      videoId: broadcast.videoId || null,
      videoTitle: broadcast.videoTitle || null,
      audioId: broadcast.audioId || null,
      audioTitle: broadcast.audioTitle || null,
      scheduleType: broadcast.scheduleType || 'once',
      recurringTime: broadcast.recurringTime || null,
      scheduleDays: broadcast.scheduleDays || null,
      recurringEnabled: broadcast.recurringEnabled || false,
      scheduledStartTime: broadcast.scheduledStartTime || null,
      titleFolderId: broadcast.titleFolderId || broadcast.title_folder_id || null,
      thumbnailFolder: broadcast.thumbnailFolder || broadcast.thumbnail_folder || null
    }).replace(/"/g, '&quot;');

    const privacyClass =
      broadcast.privacyStatus === 'public' ? 'bg-green-500/20 text-green-400' :
        broadcast.privacyStatus === 'unlisted' ? 'bg-yellow-500/20 text-yellow-400' :
          'bg-gray-500/20 text-gray-400';

    const streamKeyDisplay = broadcast.streamKey ?
      broadcast.streamKey.substring(0, 16) + '...' : '-';

    const safeTitle = escapeHtml(broadcast.title || 'Untitled');
    const safeTitleJs = escapeJsString(broadcast.title || 'Untitled');

    let scheduledTimeStr = '';
    if (broadcast.scheduledStartTime) {
      try {
        const d = new Date(broadcast.scheduledStartTime);
        if (!isNaN(d.getTime())) {
          scheduledTimeStr = d.toLocaleDateString('id-ID', {
            timeZone: 'Asia/Jakarta',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
          }) + ' WIB';
        }
      } catch (e) { }
    }

    return `
      <div class="broadcast-list-item broadcast-row hover:bg-dark-700/30 transition-colors" 
        data-broadcast-id="${broadcast.id}" data-account-id="${broadcast.accountId || ''}" data-broadcast="${broadcastData}">
        <!-- Desktop Row -->
        <div class="hidden md:flex items-center gap-2 px-4 py-2.5">
          <div class="w-8 text-center">
            <input type="checkbox" class="broadcast-checkbox w-4 h-4 rounded border-gray-600 bg-dark-700 text-primary focus:ring-primary cursor-pointer"
              data-broadcast-id="${broadcast.id}"
              data-account-id="${broadcast.accountId || ''}"
              data-broadcast="${broadcastData}"
              onchange="syncCheckboxes(this); updateSelectionCount()">
          </div>
          <div class="w-8 text-center text-xs text-gray-500">${index + 1}</div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-sm font-medium text-white truncate block" title="${safeTitle}">${safeTitle}</span>
              ${(broadcast.lifeCycleStatus === 'live' || broadcast.status === 'live') ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30 shrink-0"><i class="ti ti-broadcast text-xs"></i> Live</span>` : (broadcast.lifeCycleStatus === 'scheduled' || broadcast.status === 'scheduled' || broadcast.isScheduledPending) ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0"><i class="ti ti-clock text-xs"></i> Scheduled</span>` : (broadcast.lifeCycleStatus === 'complete' || broadcast.status === 'completed' || broadcast.status === 'complete') ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-gray-500/20 text-gray-400 border border-gray-500/30 shrink-0"><i class="ti ti-check text-xs"></i> Completed</span>` : ''}
            </div>
            ${scheduledTimeStr ? `<span class="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5"><i class="ti ti-calendar-time text-xs text-primary/70 font-loaded"></i> ${scheduledTimeStr}</span>` : ''}
          </div>
          <div class="w-20 text-center">
            <span class="px-2 py-0.5 rounded text-xs font-semibold uppercase ${privacyClass}">
              ${broadcast.privacyStatus || 'private'}
            </span>
          </div>
          <div class="w-48 flex items-center gap-1.5">
            <span class="text-[10px] font-bold text-primary bg-primary/15 px-1.5 py-0.5 rounded shrink-0" title="Stream key #${index + 1}">#${index + 1}</span>
            <span class="font-mono text-xs text-gray-400 truncate flex-1 min-w-0" title="${escapeHtml(broadcast.streamKey || '')}">
              ${streamKeyDisplay}
            </span>
            <button type="button" onclick="copyStreamKey('${escapeJsString(broadcast.streamKey || '')}', ${index + 1})"
              class="shrink-0 w-7 h-7 flex items-center justify-center text-gray-400 hover:text-primary hover:bg-primary/10 rounded transition-colors ${broadcast.streamKey ? '' : 'opacity-40 pointer-events-none'}"
              title="Copy stream key #${index + 1}">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8v-2a2 2 0 0 0 -2 -2h-8a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h2" /></svg>
            </button>
          </div>
          <div class="w-36 flex items-center justify-center gap-1.5">
            <button type="button" data-action="edit" onclick="editBroadcast('${broadcast.id}', ${broadcast.accountId || 'null'}, this)"
              class="w-8.5 h-8.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 active:bg-blue-500/40 text-blue-400 border border-blue-500/30 flex items-center justify-center transition-all duration-150 hover:scale-105 active:scale-90 touch-manipulation cursor-pointer shadow-sm select-none" title="Edit">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" /><path d="M13.5 6.5l4 4" /></svg>
            </button>
            <button type="button" data-action="template" onclick="openSaveAsTemplateModal('${broadcast.id}', ${broadcast.accountId || 'null'}, '${safeTitleJs}', '${broadcast.privacyStatus || 'unlisted'}')"
              class="w-8.5 h-8.5 rounded-lg bg-yellow-500/15 hover:bg-yellow-500/25 active:bg-yellow-500/40 text-yellow-400 border border-yellow-500/30 flex items-center justify-center transition-all duration-150 hover:scale-105 active:scale-90 touch-manipulation cursor-pointer shadow-sm select-none" title="Save as Template">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6a2 2 0 0 1 2 2v14l-5 -3l-5 3v-14a2 2 0 0 1 2 -2" /></svg>
            </button>
            <button type="button" data-action="delete" onclick="deleteBroadcast('${broadcast.id}', '${safeTitleJs}', ${broadcast.accountId || 'null'}, this)"
              class="w-8.5 h-8.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 active:bg-red-500/40 text-red-400 border border-red-500/30 flex items-center justify-center transition-all duration-150 hover:scale-105 active:scale-90 touch-manipulation cursor-pointer shadow-sm select-none" title="Hapus">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l16 0" /><path d="M10 11l0 6" /><path d="M14 11l0 6" /><path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" /><path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" /></svg>
            </button>
          </div>
        </div>
        
        <!-- Mobile Row (Slim, Neat, Balanced Left-Right) -->
        <div class="md:hidden px-3 py-2.5 flex items-center justify-between gap-2 bg-dark-800/40 hover:bg-dark-750/50 border-b border-gray-700/50 last:border-b-0 transition-colors">
          <!-- Left: Checkbox + Info Column (Title on row 1, Privacy & Date & StreamKey on row 2) -->
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <div class="flex-shrink-0 flex items-center">
              <input type="checkbox" class="broadcast-checkbox w-4 h-4 rounded border-gray-600 bg-dark-700 text-primary focus:ring-primary cursor-pointer"
                data-broadcast-id="${broadcast.id}"
                data-account-id="${broadcast.accountId || ''}"
                data-broadcast="${broadcastData}"
                onchange="syncCheckboxes(this); updateSelectionCount()">
            </div>

            <div class="flex-1 min-w-0">
              <!-- Row 1: Badge #Index + Title (Full width available on single line) -->
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-[10px] font-bold text-primary bg-primary/15 px-1 py-0.5 rounded shrink-0">#${index + 1}</span>
                <span class="text-xs sm:text-sm font-semibold text-white truncate min-w-0 flex-1 leading-snug" title="${safeTitle}">${safeTitle}</span>
                ${(broadcast.lifeCycleStatus === 'live' || broadcast.status === 'live') ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-red-500/20 text-red-400 border border-red-500/30 shrink-0"><i class="ti ti-broadcast text-[10px]"></i> Live</span>` : (broadcast.lifeCycleStatus === 'scheduled' || broadcast.status === 'scheduled' || broadcast.isScheduledPending) ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0"><i class="ti ti-clock text-[10px]"></i> Scheduled</span>` : (broadcast.lifeCycleStatus === 'complete' || broadcast.status === 'completed' || broadcast.status === 'complete') ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-gray-500/20 text-gray-400 border border-gray-500/30 shrink-0"><i class="ti ti-check text-[10px]"></i> Completed</span>` : ''}
              </div>

              <!-- Row 2: Status Badge + Date/Time + Stream Key (with copy) -->
              <div class="flex items-center gap-1.5 text-[11px] text-gray-400 mt-1 min-w-0 overflow-hidden">
                <span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide shrink-0 ${privacyClass}">
                  ${broadcast.privacyStatus || 'unlisted'}
                </span>
                ${scheduledTimeStr ? `
                  <span class="text-gray-600 shrink-0">•</span>
                  <span class="inline-flex items-center gap-1 text-[11px] text-gray-400 shrink-0 font-medium">
                    <i class="ti ti-calendar-time text-xs text-primary/80 font-loaded"></i>
                    <span>${scheduledTimeStr}</span>
                  </span>
                ` : ''}
                ${broadcast.streamKey ? `
                  <span class="text-gray-600 shrink-0">•</span>
                  <button type="button" onclick="copyStreamKey('${escapeJsString(broadcast.streamKey || '')}', ${index + 1})"
                    class="inline-flex items-center gap-1 font-mono text-[11px] text-gray-400 hover:text-primary active:text-primary/80 transition-colors truncate max-w-[110px] cursor-pointer"
                    title="Klik untuk salin: ${escapeHtml(broadcast.streamKey || '')}">
                    <i class="ti ti-key text-xs text-primary/80 shrink-0 font-loaded"></i>
                    <span class="truncate">${broadcast.streamKey.substring(0, 8)}...</span>
                  </button>
                ` : '<span class="text-gray-600 shrink-0">•</span><span class="text-gray-500 font-mono text-[10px]">-</span>'}
              </div>
            </div>
          </div>

          <!-- Right: Compact Action Buttons (Single Row, Flushed Right) -->
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" data-action="edit" onclick="editBroadcast('${broadcast.id}', ${broadcast.accountId || 'null'}, this)"
              class="w-7 h-7 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 active:bg-blue-500/40 text-blue-400 border border-blue-500/30 flex items-center justify-center transition-all duration-150 active:scale-90 touch-manipulation cursor-pointer shadow-sm select-none" title="Edit">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" /><path d="M13.5 6.5l4 4" /></svg>
            </button>
            <button type="button" data-action="template" onclick="openSaveAsTemplateModal('${broadcast.id}', ${broadcast.accountId || 'null'}, '${safeTitleJs}', '${broadcast.privacyStatus || 'unlisted'}')"
              class="w-7 h-7 rounded-lg bg-yellow-500/15 hover:bg-yellow-500/25 active:bg-yellow-500/40 text-yellow-400 border border-yellow-500/30 flex items-center justify-center transition-all duration-150 active:scale-90 touch-manipulation cursor-pointer shadow-sm select-none" title="Save as Template">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6a2 2 0 0 1 2 2v14l-5 -3l-5 3v-14a2 2 0 0 1 2 -2" /></svg>
            </button>
            <button type="button" data-action="delete" onclick="deleteBroadcast('${broadcast.id}', '${safeTitleJs}', ${broadcast.accountId || 'null'}, this)"
              class="w-7 h-7 rounded-lg bg-red-500/15 hover:bg-red-500/25 active:bg-red-500/40 text-red-400 border border-red-500/30 flex items-center justify-center transition-all duration-150 active:scale-90 touch-manipulation cursor-pointer shadow-sm select-none" title="Hapus">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l16 0" /><path d="M10 11l0 6" /><path d="M14 11l0 6" /><path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" /><path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" /></svg>
            </button>
          </div>
        </div>
      </div>
    `;
  } catch (error) {
    console.error('[createBroadcastRowHtml] Error:', error, broadcast);
    return `<div class="p-4 text-red-400">Error rendering broadcast row</div>`;
  }
}

// Manual / Auto refresh broadcasts
async function refreshBroadcasts(options = {}) {
  const silent = Boolean(options && options.silent);
  const broadcastsContainer = document.getElementById('broadcastsContainer') || document.querySelector('.space-y-4');

  if (!broadcastsContainer) {
    return;
  }

  // Show loading indicator only when not silent
  let loadingDiv = null;
  if (!silent) {
    loadingDiv = document.createElement('div');
    loadingDiv.id = 'broadcastsRefreshLoading';
    loadingDiv.className = 'fixed top-20 right-4 bg-dark-800 border border-primary/50 rounded-lg px-4 py-3 shadow-lg z-50 flex items-center gap-3';
    loadingDiv.innerHTML = `
      <i class="ti ti-loader animate-spin text-primary text-xl"></i>
      <span class="text-sm text-white">Refreshing broadcasts...</span>
    `;
    document.body.appendChild(loadingDiv);
  }

  try {
    // Clear cache
    if (typeof broadcastsCache !== 'undefined' && broadcastsCache) {
      broadcastsCache.data = null;
      broadcastsCache.timestamp = null;
    }

    const response = await fetch('/api/youtube/broadcasts?force=1', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.broadcasts !== undefined) {
      // Update cache
      if (typeof broadcastsCache !== 'undefined' && broadcastsCache) {
        broadcastsCache.data = data.broadcasts;
        broadcastsCache.timestamp = Date.now();
      }

      if (!silent) {
        showToast(`Refreshed ${data.broadcasts.length} broadcasts`);
      }

      // Ensure loading skeleton container is removed
      const loadingContainer = document.getElementById('broadcastsLoadingContainer');
      if (loadingContainer) {
        loadingContainer.style.display = 'none';
        loadingContainer.remove();
      }

      // Update in-place smoothly
      if (typeof renderBroadcastsGrouped === 'function' && broadcastsContainer) {
        broadcastsContainer.style.display = 'block';
        broadcastsContainer.classList.remove('hidden');
        if (data.broadcasts.length > 0) {
          renderBroadcastsGrouped(data.broadcasts, data.accounts || [], data.errors || []);
        } else if (typeof renderEmptyState === 'function') {
          renderEmptyState(data.errors || []);
        }
      }
    } else if (!silent) {
      showToast(data.error || 'Failed to refresh broadcasts', 'error');
    }
  } catch (error) {
    if (!silent) {
      console.error('Error refreshing broadcasts:', error);
      showToast('Failed to refresh broadcasts', 'error');
    }
  } finally {
    if (loadingDiv) loadingDiv.remove();
    const loading = document.getElementById('broadcastsRefreshLoading');
    if (loading) loading.remove();
  }
}
window.refreshBroadcasts = refreshBroadcasts;

// Setup silent automatic background sync (no manual button needed)
if (typeof window !== 'undefined' && !window._broadcastsAutoSyncInitialized) {
  window._broadcastsAutoSyncInitialized = true;
  window.addEventListener('focus', () => {
    if (document.getElementById('broadcastsContainer')) {
      refreshBroadcasts({ silent: true });
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.getElementById('broadcastsContainer')) {
      refreshBroadcasts({ silent: true });
    }
  });
  setInterval(() => {
    if (!document.hidden && document.getElementById('broadcastsContainer')) {
      refreshBroadcasts({ silent: true });
    }
  }, 30000);
}

// Toggle broadcast channel collapse
function toggleBroadcastChannel(channelIndex) {
  const broadcastsDiv = document.getElementById(`channelBroadcasts_${channelIndex}`);
  const chevron = document.getElementById(`channelChevron_${channelIndex}`);

  if (broadcastsDiv && chevron) {
    if (broadcastsDiv.style.display === 'none') {
      // EXPAND
      broadcastsDiv.style.display = 'block';
      chevron.textContent = '▼';
      chevron.style.transform = 'rotate(0deg)';
    } else {
      // COLLAPSE
      broadcastsDiv.style.display = 'none';
      chevron.textContent = '▶';
      chevron.style.transform = 'rotate(0deg)';
    }
  }
}

// Toggle select all checkboxes in a channel
function toggleChannelSelectAll(checkbox, accountId) {
  const checkboxes = document.querySelectorAll(`.broadcast-checkbox[data-account-id="${accountId}"]`);
  checkboxes.forEach(cb => {
    cb.checked = checkbox.checked;
    syncCheckboxes(cb);
  });
  updateSelectionCount();
}

// Sync checkboxes (desktop and mobile)
function syncCheckboxes(checkbox) {
  const broadcastId = checkbox.getAttribute('data-broadcast-id');
  const accountId = checkbox.getAttribute('data-account-id');

  // Find all checkboxes with same broadcast ID and account ID
  const allCheckboxes = document.querySelectorAll(
    `.broadcast-checkbox[data-broadcast-id="${broadcastId}"][data-account-id="${accountId}"]`
  );

  // Sync all checkboxes
  allCheckboxes.forEach(cb => {
    cb.checked = checkbox.checked;
  });
}

// Toggle select all / uncheck all broadcasts
function toggleSelectAllBroadcasts(checkbox) {
  const masterCb = checkbox || document.getElementById('selectAllBroadcasts');

  // Count currently checked unique broadcasts
  const checkedBoxes = document.querySelectorAll('.broadcast-checkbox:checked');

  // If ANY broadcast is checked -> UNCHECK ALL (targetState = false)
  // If NO broadcast is checked -> CHECK ALL (targetState = true)
  const targetState = (checkedBoxes.length === 0);

  // Set all broadcast checkboxes (both desktop and mobile)
  const allBroadcastCheckboxes = document.querySelectorAll('.broadcast-checkbox');
  allBroadcastCheckboxes.forEach(cb => {
    cb.checked = targetState;
  });

  // Set all channel header select-all checkboxes
  const allChannelCheckboxes = document.querySelectorAll('.channel-select-all');
  allChannelCheckboxes.forEach(cb => {
    cb.checked = targetState;
  });

  if (masterCb) {
    masterCb.checked = targetState;
    masterCb.indeterminate = false;
  }

  updateSelectionCount();
}
window.toggleSelectAllBroadcasts = toggleSelectAllBroadcasts;
window.toggleSelectAll = toggleSelectAllBroadcasts;

// Update selection count & sync master checkbox
function updateSelectionCount() {
  const checkedBoxes = document.querySelectorAll('.broadcast-checkbox:checked');
  const selectedIds = new Set();
  checkedBoxes.forEach(cb => {
    const id = cb.getAttribute('data-broadcast-id') || (cb.dataset && cb.dataset.broadcastId);
    if (id) {
      selectedIds.add(String(id));
    } else if (cb.dataset && cb.dataset.broadcast) {
      try {
        const d = JSON.parse(cb.dataset.broadcast);
        if (d && d.id) selectedIds.add(String(d.id));
      } catch (e) { }
    }
  });

  const allBoxes = document.querySelectorAll('.broadcast-checkbox');
  const allIds = new Set();
  allBoxes.forEach(cb => {
    const id = cb.getAttribute('data-broadcast-id') || (cb.dataset && cb.dataset.broadcastId);
    if (id) {
      allIds.add(String(id));
    } else if (cb.dataset && cb.dataset.broadcast) {
      try {
        const d = JSON.parse(cb.dataset.broadcast);
        if (d && d.id) allIds.add(String(d.id));
      } catch (e) { }
    }
  });

  const count = selectedIds.size;
  const total = allIds.size;

  const selectionActions = document.getElementById('selectionActions');
  const selectedCount = document.getElementById('selectedCount');

  if (count > 0) {
    if (selectionActions) {
      selectionActions.classList.remove('hidden');
      selectionActions.classList.add('flex');
    }
    if (selectedCount) selectedCount.textContent = `${count} selected`;
  } else {
    if (selectionActions) {
      selectionActions.classList.add('hidden');
      selectionActions.classList.remove('flex');
    }
  }

  // Sync master checkbox state (checked / unchecked / indeterminate)
  const masterCb = document.getElementById('selectAllBroadcasts');
  if (masterCb) {
    if (total === 0 || count === 0) {
      masterCb.checked = false;
      masterCb.indeterminate = false;
    } else if (count === total) {
      masterCb.checked = true;
      masterCb.indeterminate = false;
    } else {
      masterCb.checked = false;
      masterCb.indeterminate = true;
    }
  }
}
window.updateSelectionCount = updateSelectionCount;

// Clear selection
function clearSelection() {
  const checkboxes = document.querySelectorAll('.broadcast-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = false;
  });

  // Also clear channel select all checkboxes
  const channelCheckboxes = document.querySelectorAll('.channel-select-all');
  channelCheckboxes.forEach(cb => {
    cb.checked = false;
  });

  const selectAllCheckbox = document.getElementById('selectAllBroadcasts');
  if (selectAllCheckbox) {
    selectAllCheckbox.checked = false;
    selectAllCheckbox.indeterminate = false;
  }

  updateSelectionCount();
}
window.clearSelection = clearSelection;

// Copy stream key to clipboard
// NOTE: copyStreamKey() is defined later in this file (single source of truth).

// Render broadcasts in the UI
function renderBroadcasts(broadcasts) {
  broadcasts = filterRecentlyDeletedBroadcasts(broadcasts);
  const container = document.getElementById('broadcastsContainer');
  updateNextScheduleChip(broadcasts);
  if (!container) return;

  container.innerHTML = '';

  broadcasts.forEach(broadcast => {
    if (!broadcast) return;
    const lifeStatus = String(broadcast.lifeCycleStatus || broadcast.lifecycle_status || broadcast.status || '').toLowerCase();
    if (lifeStatus === 'complete' || lifeStatus === 'completed' || lifeStatus === 'ended' || lifeStatus === 'revoked') {
      return;
    }
    const broadcastCard = createBroadcastCard(broadcast);
    container.appendChild(broadcastCard);
  });
}

// Create broadcast card element
function createBroadcastCard(broadcast) {
  const div = document.createElement('div');
  div.className = 'broadcast-row broadcast-list-item bg-dark-700 rounded-xl p-4 border border-gray-600/30 hover:border-primary/50 transition-all';
  div.setAttribute('data-broadcast-id', broadcast.id);
  div.setAttribute('data-account-id', broadcast.accountId || '');
  try {
    const broadcastData = JSON.stringify({
      id: broadcast.id,
      accountId: broadcast.accountId,
      title: broadcast.title || '',
      description: broadcast.description || '',
      privacyStatus: broadcast.privacyStatus || 'private',
      streamId: broadcast.streamId || null,
      streamKey: broadcast.streamKey || '',
      categoryId: broadcast.categoryId || '22',
      tags: broadcast.tags || [],
      thumbnailPath: broadcast.thumbnailPath || null,
      pinnedThumbnail: broadcast.pinnedThumbnail || broadcast.pinned_thumbnail || null,
      streamDurationHours: broadcast.streamDurationHours || 0,
      streamDurationMinutes: broadcast.streamDurationMinutes || broadcast.duration || 0,
      duration: broadcast.streamDurationMinutes || broadcast.duration || 0,
      loopVideo: broadcast.loopVideo !== false && broadcast.loop_video !== false,
      videoId: broadcast.videoId || null,
      videoTitle: broadcast.videoTitle || null,
      audioId: broadcast.audioId || null,
      audioTitle: broadcast.audioTitle || null,
      scheduleType: broadcast.scheduleType || 'once',
      recurringTime: broadcast.recurringTime || null,
      scheduleDays: broadcast.scheduleDays || null,
      recurringEnabled: broadcast.recurringEnabled || false,
      scheduledStartTime: broadcast.scheduledStartTime || null
    }).replace(/"/g, '&quot;');
    div.setAttribute('data-broadcast', broadcastData);
  } catch (e) { }

  const scheduledDate = new Date(broadcast.scheduledStartTime);
  const formattedDate = !isNaN(scheduledDate.getTime()) ? (scheduledDate.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }) + ' WIB') : '--';

  const statusBadge = getStatusBadge(broadcast.lifeCycleStatus || broadcast.status);
  const privacyBadge = getPrivacyBadge(broadcast.privacyStatus);

  div.innerHTML = `
    <div class="flex items-start gap-3">
      <input type="checkbox" class="broadcast-checkbox mt-1" value="${broadcast.id}" data-account-id="${broadcast.accountId}">
      <div class="flex-1 min-w-0">
        <div class="flex items-start justify-between gap-2 mb-2">
          <div class="flex-1 min-w-0">
            <h3 class="font-semibold text-white truncate">${escapeHtml(broadcast.title)}</h3>
            <p class="text-xs text-gray-400 mt-0.5">${escapeHtml(broadcast.channelName || 'YouTube Channel')}</p>
          </div>
          <div class="flex items-center gap-1 flex-shrink-0">
            ${statusBadge}
            ${privacyBadge}
          </div>
        </div>
        
        <div class="flex items-center gap-2 text-xs text-gray-400 mb-3">
          <i class="ti ti-calendar text-sm font-loaded"></i>
          <span>${formattedDate}</span>
        </div>
        
        <div class="flex items-center gap-1 flex-wrap">
          <button onclick="editBroadcast('${broadcast.id}', ${broadcast.accountId}, this)" 
            class="px-3 py-1.5 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg text-xs transition-colors flex items-center gap-1">
            <i class="ti ti-edit text-sm font-loaded"></i>
            <span>Edit</span>
          </button>
          <button onclick="reuseBroadcast('${broadcast.id}', ${broadcast.accountId})" 
            class="px-3 py-1.5 bg-green-500/20 hover:bg-green-500/30 text-green-400 rounded-lg text-xs transition-colors flex items-center gap-1">
            <i class="ti ti-copy text-sm font-loaded"></i>
            <span>Reuse</span>
          </button>
          <button onclick="changeThumbnail('${broadcast.id}', ${broadcast.accountId || 'null'})" 
            class="px-3 py-1.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 rounded-lg text-xs transition-colors flex items-center gap-1">
            <i class="ti ti-photo text-sm font-loaded"></i>
            <span>Thumbnail</span>
          </button>
          <button onclick="addSaveAsTemplateButton('${broadcast.id}', ${broadcast.accountId}, '${escapeJsString(broadcast.title)}', '${broadcast.privacyStatus}')" 
            class="px-3 py-1.5 bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-400 rounded-lg text-xs transition-colors flex items-center gap-1">
            <i class="ti ti-bookmark text-sm font-loaded"></i>
            <span>Template</span>
          </button>
          <button onclick="deleteBroadcast('${broadcast.id}', '${escapeJsString(broadcast.title)}', ${broadcast.accountId})" 
            class="px-3 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded-lg text-xs transition-colors flex items-center gap-1">
            <i class="ti ti-trash text-sm font-loaded"></i>
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  `;

  return div;
}

// Get status badge HTML
function getStatusBadge(status) {
  const statusMap = {
    'scheduled': { color: 'amber', icon: 'ti-clock', text: 'Scheduled' },
    'ready': { color: 'green', icon: 'ti-check', text: 'Ready' },
    'live': { color: 'red', icon: 'ti-broadcast', text: 'Live' },
    'complete': { color: 'gray', icon: 'ti-check-circle', text: 'Complete' },
    'testing': { color: 'yellow', icon: 'ti-flask', text: 'Testing' }
  };

  const badge = statusMap[status] || { color: 'gray', icon: 'ti-circle', text: status || 'Unknown' };

  return `<span class="px-2 py-0.5 bg-${badge.color}-500/20 text-${badge.color}-400 text-xs rounded-full font-medium flex items-center gap-1 border border-${badge.color}-500/30">
    <i class="ti ${badge.icon} text-xs"></i>
    ${badge.text}
  </span>`;
}

// Get privacy badge HTML
function getPrivacyBadge(privacy) {
  const privacyMap = {
    'public': { color: 'blue', icon: 'ti-world', text: 'Public' },
    'unlisted': { color: 'yellow', icon: 'ti-link', text: 'Unlisted' },
    'private': { color: 'red', icon: 'ti-lock', text: 'Private' }
  };

  const badge = privacyMap[privacy] || { color: 'gray', icon: 'ti-eye-off', text: privacy };

  return `<span class="px-2 py-0.5 bg-${badge.color}-500/20 text-${badge.color}-400 text-xs rounded-full font-medium flex items-center gap-1">
    <i class="ti ${badge.icon} text-xs"></i>
    ${badge.text}
  </span>`;
}

// Restore preferred account selectors on page load
document.addEventListener('DOMContentLoaded', () => {
  // Check OAuth result from redirect
  checkOAuthResult();

  // PERFORMANCE OPTIMIZATION: Only restore account selection, don't fetch data
  // Data will be fetched lazily when modals are opened
  const accountId = restorePreferredAccount('accountSelect');
  const templateAccountId = restorePreferredAccount('templateAccountSelect');

  console.log('[Performance] Page loaded - account selections restored without API calls');
  console.log('[Performance] Streams and defaults will be fetched when create modal opens');

  // Lazy load broadcasts after a short delay to let page render first
  setTimeout(() => {
    lazyLoadBroadcasts();
  }, 100);

  // Load token refresh status (only if accounts section exists)
  setTimeout(() => {
    if (document.getElementById('tokenStatusContainer')) {
      loadTokenStatus();
    }
  }, 500);
});

// Credentials Form Handler
const credentialsForm = document.getElementById('credentialsForm');
if (credentialsForm) {
  credentialsForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const connectBtn = document.getElementById('connectBtn');
    const originalText = connectBtn.innerHTML;
    connectBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Connecting...';
    connectBtn.disabled = true;

    try {
      const formData = {
        clientId: document.getElementById('clientId').value,
        clientSecret: document.getElementById('clientSecret').value,
        refreshToken: document.getElementById('refreshToken').value
      };

      const response = await fetch('/api/youtube/credentials', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (data.success) {
        showToast('YouTube account connected successfully!');
        setTimeout(() => window.location.reload(), 1000);
      } else {
        showToast(data.error || 'Failed to connect', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast('An error occurred', 'error');
    } finally {
      connectBtn.innerHTML = originalText;
      connectBtn.disabled = false;
    }
  });
}

// Disconnect specific YouTube account
async function disconnectAccount(accountId, channelName) {
  if (!confirm(`Are you sure you want to disconnect "${channelName}"?`)) {
    return;
  }

  try {
    const response = await fetch(`/api/youtube/credentials/${accountId}`, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('YouTube account disconnected');
      setTimeout(() => window.location.reload(), 1000);
    } else {
      showToast(data.error || 'Failed to disconnect', 'error');
    }
  } catch (error) {
    console.error('Error:', error);
    showToast('An error occurred', 'error');
  }
}

// Duplicate / Salin Template
async function duplicateTemplate(templateId, templateName) {
  if (!templateId) return;

  try {
    showToast(`Menduplikasi template "${templateName}"...`, 'info');
    const response = await fetch(`/api/youtube/templates/${templateId}/duplicate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (data.success) {
      showToast(data.message || `Template "${templateName}" berhasil disalin!`, 'success');
      if (typeof window.loadTemplates === 'function') {
        window.loadTemplates();
      }
    } else {
      showToast(data.error || 'Gagal menduplikasi template', 'error');
    }
  } catch (err) {
    console.error('Error duplicating template:', err);
    showToast('Terjadi kesalahan saat menduplikasi template', 'error');
  }
}
window.duplicateTemplate = duplicateTemplate;

// Set primary account
async function setPrimaryAccount(accountId) {
  try {
    showToast('Mengatur channel utama & menyinkronkan siaran di background...', 'info');
    const response = await fetch(`/api/youtube/credentials/${accountId}/primary`, {
      method: 'PUT',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Channel utama berhasil diatur & disinkronkan!', 'success');
      if (typeof broadcastsCache !== 'undefined' && broadcastsCache) {
        broadcastsCache.data = null;
        broadcastsCache.timestamp = null;
      }
      setTimeout(() => window.location.reload(), 1000);
    } else {
      showToast(data.error || 'Failed to set primary', 'error');
    }
  } catch (error) {
    console.error('Error:', error);
    showToast('An error occurred', 'error');
  }
}

// Legacy disconnect function for backward compatibility
async function disconnectYouTube() {
  if (!confirm('Are you sure you want to disconnect your YouTube account?')) {
    return;
  }

  try {
    const response = await fetch('/api/youtube/credentials', {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('YouTube account disconnected');
      setTimeout(() => window.location.reload(), 1000);
    } else {
      showToast(data.error || 'Failed to disconnect', 'error');
    }
  } catch (error) {
    console.error('Error:', error);
    showToast('An error occurred', 'error');
  }
}

// Add Account Modal
let reconnectTargetsCache = [];
let selectedReconnectTarget = null;

function getDisconnectedTargetLabel(target) {
  const channel = target.channel_name || target.channelName || (target.account_id ? `Disconnected account #${target.account_id}` : 'Unknown Channel');
  return `${channel} — Template: ${target.name || 'Untitled'}`;
}

async function loadReconnectTargets() {
  const select = document.getElementById('reconnectTargetSelect');
  const container = document.getElementById('reconnectTargetContainer');
  if (!select || !container) return;

  try {
    const response = await fetch('/api/youtube/templates', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });
    const data = await response.json();
    if (!data.success || !Array.isArray(data.templates)) {
      reconnectTargetsCache = [];
      container.classList.add('hidden');
      return;
    }

    reconnectTargetsCache = data.templates.filter(t => t.account_valid === false);
    if (reconnectTargetsCache.length === 0) {
      container.classList.add('hidden');
      return;
    }

    select.innerHTML = '<option value="">Tidak, hanya tambah akun baru</option>';
    reconnectTargetsCache.forEach((target, idx) => {
      const option = document.createElement('option');
      option.value = String(idx);
      option.textContent = getDisconnectedTargetLabel(target);
      select.appendChild(option);
    });

    if (selectedReconnectTarget && selectedReconnectTarget.templateId) {
      const foundIndex = reconnectTargetsCache.findIndex(t => t.id === selectedReconnectTarget.templateId);
      if (foundIndex >= 0) {
        select.value = String(foundIndex);
      }
    }

    container.classList.remove('hidden');
  } catch (error) {
    reconnectTargetsCache = [];
    container.classList.add('hidden');
    console.warn('[reconnect] Failed to load disconnected targets:', error.message);
  }
}

function openAddAccountModal(reconnectTarget = null) {
  selectedReconnectTarget = reconnectTarget;
  const modal = document.getElementById('addAccountModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }
  loadReconnectTargets();
}

function openReconnectAccountModal(templateId, templateName, accountId, channelName) {
  openAddAccountModal({
    templateId,
    templateName,
    accountId,
    channelName
  });
}

function closeAddAccountModal() {
  const modal = document.getElementById('addAccountModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  const form = document.getElementById('addAccountForm');
  if (form) form.reset();
  selectedReconnectTarget = null;
}

// ==========================================
// OAuth Browser Flow Functions
// ==========================================

/**
 * Start OAuth flow from the initial connect form (no accounts yet)
 * AUTO-SAVE: Saves credentials before OAuth redirect
 */
async function startOAuthFlow() {
  const clientId = document.getElementById('clientId').value.trim();
  const clientSecret = document.getElementById('clientSecret').value.trim();

  if (!clientId || !clientSecret) {
    showToast('Please enter Client ID and Client Secret first', 'error');
    return;
  }

  // Auto-save credentials to sessionStorage before OAuth redirect
  sessionStorage.setItem('youtube_client_id', clientId);
  sessionStorage.setItem('youtube_client_secret', clientSecret);

  await initiateOAuth(clientId, clientSecret);
}

/**
 * Start OAuth flow from the Add Account modal
 * AUTO-SAVE: Saves credentials before OAuth redirect
 */
async function startOAuthFlowFromModal() {
  const clientId = document.getElementById('newClientId').value.trim();
  const clientSecret = document.getElementById('newClientSecret').value.trim();

  if (!clientId || !clientSecret) {
    showToast('Please enter Client ID and Client Secret first', 'error');
    return;
  }

  // Auto-save credentials to sessionStorage before OAuth redirect
  sessionStorage.setItem('youtube_client_id', clientId);
  sessionStorage.setItem('youtube_client_secret', clientSecret);

  await initiateOAuth(clientId, clientSecret);
}

/**
 * Reconnect existing account via OAuth (from Edit modal)
 */
async function reconnectOAuth() {
  const credentialId = document.getElementById('editAccountId').value;
  const clientId = document.getElementById('editClientId').value.trim();
  const clientSecret = document.getElementById('editClientSecret').value.trim();

  if (!clientId || !clientSecret) {
    showToast('Client ID dan Client Secret harus diisi', 'error');
    return;
  }

  await initiateOAuth(clientId, clientSecret, credentialId);
}

/**
 * Core function: Call the backend to get auth URL and redirect user to Google
 */
async function initiateOAuth(clientId, clientSecret, credentialId = null) {
  try {
    showToast('Redirecting to Google...', 'info');

    const body = { clientId, clientSecret };
    if (credentialId) {
      body.credentialId = credentialId;
    }

    const response = await fetch('/api/youtube/oauth/authorize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify(body)
    });

    const data = await response.json();

    if (data.success && data.authUrl) {
      // Redirect to Google OAuth consent screen
      window.location.href = data.authUrl;
    } else {
      showToast(data.error || 'Failed to start OAuth flow', 'error');
    }
  } catch (error) {
    console.error('[OAuth] Error:', error);
    showToast('Failed to connect to server', 'error');
  }
}

/**
 * Check URL parameters for OAuth result (called on page load)
 */
function checkOAuthResult() {
  const params = new URLSearchParams(window.location.search);

  if (params.get('oauth_success') === '1') {
    const channel = params.get('channel') || 'YouTube';
    showToast(`✅ Successfully connected: ${channel}`, 'success');
    // Clean URL
    window.history.replaceState({}, '', window.location.pathname);
  }

  if (params.get('oauth_error')) {
    const error = params.get('oauth_error');
    let message = 'OAuth connection failed';

    if (error === 'access_denied') message = 'You denied access. Please try again.';
    else if (error === 'invalid_state') message = 'Session expired. Please try again.';
    else if (error === 'session_expired') message = 'Session expired. Please login again.';
    else if (error === 'no_code') message = 'No authorization code received.';
    else message = decodeURIComponent(error);

    showToast(`❌ ${message}`, 'error');
    // Clean URL
    window.history.replaceState({}, '', window.location.pathname);
  }
}

// Quick reconnect from account list - fetches credentials then starts OAuth
async function reconnectAccountOAuth(accountId, channelName) {
  try {
    showToast(`Reconnecting ${channelName}...`, 'info');

    // Fetch current credentials for this account
    const response = await fetch(`/api/youtube/credentials/${accountId}`, {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();

    if (!data.success || !data.account) {
      showToast('Failed to load account details', 'error');
      return;
    }

    const { clientId, clientSecret } = data.account;

    if (!clientId || !clientSecret) {
      showToast('Client ID or Secret missing. Please edit the account first.', 'error');
      return;
    }

    // Start OAuth with credentialId to update existing account
    await initiateOAuth(clientId, clientSecret, accountId);
  } catch (error) {
    console.error('[Reconnect] Error:', error);
    showToast('Failed to reconnect', 'error');
  }
}

// ==========================================

// Edit Account Modal
async function openEditAccountModal(accountId, channelName) {
  document.getElementById('editAccountId').value = accountId;
  document.getElementById('editAccountChannelName').textContent = channelName || 'YouTube Channel';
  const modal = document.getElementById('editAccountModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }

  // Set token status to "checking" initially
  const tokenDot = document.getElementById('editTokenDot');
  const tokenLabel = document.getElementById('editTokenLabel');
  if (tokenDot) tokenDot.className = 'w-2 h-2 rounded-full bg-gray-400 animate-pulse';
  if (tokenLabel) tokenLabel.textContent = 'Checking token...';

  try {
    const response = await fetch(`/api/youtube/credentials/${accountId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (!data.success || !data.account) {
      showToast(data.error || 'Failed to load account credentials', 'error');
      return;
    }

    document.getElementById('editClientId').value = data.account.clientId || '';
    document.getElementById('editClientSecret').value = data.account.clientSecret || '';
    document.getElementById('editRefreshToken').value = data.account.refreshToken || '';

    // Fetch and display token status
    updateEditModalTokenStatus(accountId);
  } catch (error) {
    console.error('Error:', error);
    showToast('An error occurred while loading account', 'error');
  }
}

// Update token status indicator in edit modal
async function updateEditModalTokenStatus(accountId) {
  const tokenDot = document.getElementById('editTokenDot');
  const tokenLabel = document.getElementById('editTokenLabel');
  if (!tokenDot || !tokenLabel) return;

  try {
    const response = await fetch('/api/youtube/token-status', {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();

    if (data.success) {
      const account = data.accounts.find(a => a.id === parseInt(accountId));
      if (account) {
        switch (account.tokenStatus) {
          case 'active':
            tokenDot.className = 'w-2 h-2 rounded-full bg-green-400';
            const lastRefresh = account.lastRefreshedAt
              ? new Date(account.lastRefreshedAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
              : '';
            tokenLabel.textContent = `Token active${lastRefresh ? ' • Last: ' + lastRefresh : ''}`;
            tokenLabel.className = 'text-xs text-green-400';
            break;
          case 'expired':
            tokenDot.className = 'w-2 h-2 rounded-full bg-red-400';
            tokenLabel.textContent = 'Token expired — klik Reconnect';
            tokenLabel.className = 'text-xs text-red-400';
            break;
          default:
            tokenDot.className = 'w-2 h-2 rounded-full bg-yellow-400';
            tokenLabel.textContent = 'Token status unknown — will auto-refresh';
            tokenLabel.className = 'text-xs text-yellow-400';
        }
      } else {
        tokenDot.className = 'w-2 h-2 rounded-full bg-yellow-400';
        tokenLabel.textContent = 'Will be auto-refreshed on next cycle';
        tokenLabel.className = 'text-xs text-gray-400';
      }
    }
  } catch (e) {
    tokenDot.className = 'w-2 h-2 rounded-full bg-gray-400';
    tokenLabel.textContent = 'Auto-refresh active';
    tokenLabel.className = 'text-xs text-gray-400';
  }
}

function closeEditAccountModal() {
  const modal = document.getElementById('editAccountModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  const form = document.getElementById('editAccountForm');
  if (form) form.reset();
  document.getElementById('editAccountId').value = '';
  document.getElementById('editAccountChannelName').textContent = '';
}

const editAccountForm = document.getElementById('editAccountForm');
if (editAccountForm) {
  editAccountForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const accountId = document.getElementById('editAccountId').value;
    if (!accountId) {
      showToast('Account not found', 'error');
      return;
    }

    const editBtn = document.getElementById('editAccountBtn');
    const originalText = editBtn.innerHTML;
    editBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Updating...';
    editBtn.disabled = true;

    try {
      const formData = {
        clientId: document.getElementById('editClientId').value,
        clientSecret: document.getElementById('editClientSecret').value,
        refreshToken: document.getElementById('editRefreshToken').value
      };

      const response = await fetch(`/api/youtube/credentials/${accountId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (data.success) {
        showToast('YouTube account updated successfully!');
        closeEditAccountModal();
        setTimeout(() => window.location.reload(), 1000);
      } else {
        showToast(data.error || 'Failed to update account', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast('An error occurred', 'error');
    } finally {
      editBtn.innerHTML = originalText;
      editBtn.disabled = false;
    }
  });
}

// Add Account Form Handler
const addAccountForm = document.getElementById('addAccountForm');
if (addAccountForm) {
  addAccountForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const addBtn = document.getElementById('addAccountBtn');
    const originalText = addBtn.innerHTML;
    addBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Adding...';
    addBtn.disabled = true;

    try {
      const formData = {
        clientId: document.getElementById('newClientId').value,
        clientSecret: document.getElementById('newClientSecret').value,
        refreshToken: document.getElementById('newRefreshToken').value
      };

      const response = await fetch('/api/youtube/credentials', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (data.success) {
        const reconnectSelect = document.getElementById('reconnectTargetSelect');
        const selectedIndex = reconnectSelect ? reconnectSelect.value : '';

        if (selectedIndex !== '' && reconnectTargetsCache[Number(selectedIndex)]) {
          const target = reconnectTargetsCache[Number(selectedIndex)];
          try {
            const relinkResponse = await fetch('/api/youtube/templates/relink-account', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': getCsrfToken()
              },
              body: JSON.stringify({
                oldAccountId: target.account_id,
                newAccountId: data.id
              })
            });
            const relinkData = await relinkResponse.json();
            if (relinkData.success) {
              showToast(`Akun tersambung. ${relinkData.updatedCount || 0} template dialihkan ke channel baru.`);
            } else {
              showToast('Akun tersambung, tapi gagal update template disconnected.', 'error');
            }
          } catch (relinkErr) {
            console.warn('[reconnect] Failed to relink templates:', relinkErr.message);
            showToast('Akun tersambung, tapi gagal relink template.', 'error');
          }
        } else {
          showToast('YouTube account added successfully!');
        }

        closeAddAccountModal();
        setTimeout(() => window.location.reload(), 1000);
      } else {
        showToast(data.error || 'Failed to add account', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast('An error occurred', 'error');
    } finally {
      addBtn.innerHTML = originalText;
      addBtn.disabled = false;
    }
  });
}

let streamFetchState = {
  tokenExpired: false,
  accountId: null
};

// Fetch available stream keys for specific account
async function fetchStreams(accountId = null) {
  const select = document.getElementById('streamKeySelect');
  const loading = document.getElementById('streamKeyLoading');
  const indicator = document.getElementById('streamKeyAutoFillIndicator');

  if (!select) return;

  if (loading) loading.classList.remove('hidden');
  if (indicator) indicator.classList.add('hidden');

  try {
    let url = '/api/youtube/streams';
    if (accountId) {
      url += `?accountId=${accountId}`;
    }

    console.log('[fetchStreams] Fetching from:', url);

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    console.log('[fetchStreams] Response:', data);

    // Clear existing options except first
    select.innerHTML = '<option value="">🔑 Create new stream key</option>';

    if (data.success && data.streams && data.streams.length > 0) {
      streamFetchState = { tokenExpired: false, accountId };
      console.log('[fetchStreams] Found', data.streams.length, 'stream keys');

      // Add separator for better UX
      const separator = document.createElement('option');
      separator.disabled = true;
      separator.textContent = '─────────────────────────────';
      select.appendChild(separator);

      const reuse = document.createElement('option');
      reuse.disabled = true;
      reuse.textContent = '📋 Reuse Existing Stream Keys:';
      select.appendChild(reuse);

      data.streams.forEach((stream, index) => {
        const option = document.createElement('option');
        option.value = stream.id;
        option.dataset.streamKey = stream.streamKey || '';
        option.textContent = `${index + 1}. ${stream.title} (${stream.resolution} @ ${stream.frameRate})`;
        select.appendChild(option);
      });

      // Auto-select first existing stream key if creating a new broadcast (not editing)
      const isEditing = !!document.getElementById('createBroadcastForm')?.dataset?.editingStreamId;
      if (!isEditing && select.options.length > 3) {
        select.selectedIndex = 3;
        if (typeof onStreamKeyChange === 'function') {
          onStreamKeyChange(select.value);
        }
      }

      // Show success indicator
      if (indicator) {
        indicator.classList.remove('hidden');
        setTimeout(() => indicator.classList.add('hidden'), 3000);
      }

      // Show toast for better feedback
      showToast(`✓ Loaded ${data.streams.length} stream key${data.streams.length > 1 ? 's' : ''} from your channel`, 'success');
    } else {
      console.log('[fetchStreams] No stream keys found or error:', data.error || 'empty response');

      if (data.error && data.error.includes('TOKEN_EXPIRED')) {
        streamFetchState = { tokenExpired: true, accountId };
        showToast('Token YouTube untuk akun ini sudah expired. Silakan reconnect akun agar stream key lama tetap bisa dipakai.', 'error');
      } else {
        // No existing keys, show friendly message
        showToast('No existing stream keys found. A new one will be created.', 'info');
      }
    }
  } catch (error) {
    console.error('[fetchStreams] Error:', error);
    showToast('Failed to load stream keys. You can still create a new one.', 'error');
  } finally {
    if (loading) loading.classList.add('hidden');
  }
}

// Persist preferred account selection so users don't need to set global primary first
function savePreferredAccount(selectId, accountId) {
  if (!accountId) return;
  try {
    localStorage.setItem(`youtube:${selectId}:preferredAccountId`, String(accountId));
  } catch (err) {
    // Ignore storage failures
  }
}

function restorePreferredAccount(selectId) {
  const select = document.getElementById(selectId);
  if (!select || !select.options || select.options.length === 0) return null;

  try {
    const preferred = localStorage.getItem(`youtube:${selectId}:preferredAccountId`);
    if (!preferred) return null;

    const option = Array.from(select.options).find(o => String(o.value) === String(preferred));
    if (option) {
      select.value = option.value;
      return option.value;
    }
  } catch (err) {
    // Ignore storage failures
  }

  return null;
}

// Handle account change in create broadcast modal
function onAccountChange(accountId, force = true) {
  if (accountId) {
    savePreferredAccount('accountSelect', accountId);

    // Clear skipDefaults if user explicitly selected/changed account
    const form = document.getElementById('createBroadcastForm');
    if (force && form && !form.dataset.editingStreamId) {
      delete form.dataset.skipDefaults;
      delete form.dataset.isReusing;
      delete form.dataset.isTemplate;

      // Cleanly reset inputs and hide indicators when switching account to prevent stale cross-channel data
      const titleInput = document.getElementById('broadcastTitle');
      const descInput = document.getElementById('broadcastDescription');
      if (titleInput) titleInput.value = '';
      if (descInput) descInput.value = '';
      currentTags = [];
      if (typeof renderTags === 'function') renderTags();
      if (typeof hideAutoFillIndicators === 'function') hideAutoFillIndicators();
    }

    // Show loading feedback
    const streamKeySelect = document.getElementById('streamKeySelect');
    if (streamKeySelect) {
      streamKeySelect.innerHTML = '<option value="">⏳ Loading stream keys...</option>';
    }

    // Fetch data in parallel
    fetchStreams(accountId);
    fetchChannelDefaults(accountId, force);
  }
}
window.onAccountChange = onAccountChange;

// Handle stream key change - auto-select bound folder if exists
async function onStreamKeyChange(streamKeyId) {
  const mappingInput = document.getElementById('streamKeyFolderMapping');

  if (!streamKeyId) return;

  // First check form mapping
  let boundFolder = undefined;
  if (mappingInput) {
    try {
      const mapping = JSON.parse(mappingInput.value || '{}');
      if (mapping[streamKeyId] !== undefined) {
        boundFolder = mapping[streamKeyId];
      }
    } catch (e) {
      // Ignore parse error
    }
  }

  // If not found in form, check server database
  if (boundFolder === undefined) {
    boundFolder = await getStreamKeyFolderMappingFromServer(streamKeyId);
  }

  // If found, auto-select the bound folder
  if (boundFolder !== undefined) {
    console.log(`[onStreamKeyChange] Stream key ${streamKeyId} bound to folder: ${boundFolder || 'root'}`);
    // Pass the exact value - empty string for root, folder name for folder
    openThumbnailFolder(boundFolder);
    showToast(`Folder "${boundFolder || 'Root'}" otomatis dipilih (terikat ke stream key)`);
  }
}

// Current thumbnail folder state
let currentThumbnailFolder = null;
if (typeof window !== 'undefined') {
  window.currentThumbnailFolder = null;
}

// Fetch thumbnail folders
async function fetchThumbnailFolders() {
  const folderList = document.getElementById('thumbnailFolderList');
  if (!folderList) return;

  try {
    const response = await fetch('/api/thumbnail-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.folders) {
      folderList.innerHTML = '';

      if (data.folders.length === 0) {
        folderList.innerHTML = `
          <div class="col-span-full py-2.5 px-3 text-center text-xs text-gray-400 bg-dark-750/50 rounded-lg border border-dashed border-gray-700/60 flex items-center justify-center gap-1.5">
            <i class="ti ti-folder-off text-gray-500 text-sm"></i>
            <span>Belum ada folder thumbnail</span>
          </div>
        `;
        return;
      }

      data.folders.forEach(folder => {
        const isCurrent = currentThumbnailFolder === folder.name;
        const div = document.createElement('div');
        div.className = `folder-item flex items-center justify-between gap-2 py-2 px-2.5 text-xs sm:text-sm cursor-pointer transition-all rounded-lg border min-w-0 select-none ${isCurrent
          ? 'bg-primary/20 text-primary border-primary/40 font-semibold shadow-xs'
          : 'bg-dark-700/40 hover:bg-dark-700/80 text-gray-200 border-gray-700/60 hover:border-gray-600 hover:text-white'
          }`;
        div.dataset.folder = folder.name;
        div.onclick = () => openThumbnailFolder(folder.name);
        div.innerHTML = `
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <i class="ti ti-folder ${isCurrent ? 'text-primary' : 'text-primary/70'} shrink-0 text-sm sm:text-base"></i>
            <span class="truncate flex-1 min-w-0 font-medium ${isCurrent ? 'text-primary' : 'text-gray-200'} text-xs sm:text-sm" title="${escapeHtml(folder.name)}">${escapeHtml(folder.name)}</span>
            ${folder.count !== undefined ? `<span class="text-[10px] bg-dark-600/80 text-gray-400 px-1.5 py-0.5 rounded-full shrink-0 font-mono">${folder.count}</span>` : ''}
          </div>
          <div class="flex items-center gap-1 shrink-0 ml-1">
            <button type="button" class="w-6 h-6 rounded flex items-center justify-center text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 active:scale-95 transition-all" onclick="event.stopPropagation(); openRenameFolderModal('${escapeJsString(folder.name)}')" title="Rename folder">
              <i class="ti ti-pencil text-xs sm:text-sm"></i>
            </button>
            <button type="button" class="w-6 h-6 rounded flex items-center justify-center text-red-400 hover:text-red-300 hover:bg-red-500/10 active:scale-95 transition-all text-xs font-bold" onclick="event.stopPropagation(); deleteThumbnailFolder('${escapeJsString(folder.name)}')" title="Hapus folder">
              ✕
            </button>
          </div>
        `;
        folderList.appendChild(div);
      });
    }
  } catch (error) {
    console.error('Error fetching thumbnail folders:', error);
  }
}

// Open thumbnail folder
function openThumbnailFolder(folderName) {
  currentThumbnailFolder = folderName;
  if (typeof window !== 'undefined') {
    window.currentThumbnailFolder = folderName;
  }

  // Update hidden input
  const folderInput = document.getElementById('currentThumbnailFolder');
  if (folderInput) {
    folderInput.value = folderName || '';
  }

  // Update folder indicator
  const indicator = document.getElementById('currentFolderIndicator');
  const folderNameEl = document.getElementById('currentFolderName');
  const rootBtn = document.getElementById('thumbnailRootBtn');
  const editFolderBtn = document.getElementById('editThumbnailFolderBtn');

  if (folderName) {
    if (indicator) indicator.classList.remove('hidden');
    if (folderNameEl) {
      folderNameEl.textContent = folderName;
      folderNameEl.title = folderName;
    }
    if (editFolderBtn) editFolderBtn.disabled = false;
    if (rootBtn) {
      rootBtn.classList.remove('bg-primary/20', 'text-primary');
      rootBtn.classList.add('bg-dark-600', 'text-gray-300');
    }
  } else {
    if (indicator) indicator.classList.add('hidden');
    if (editFolderBtn) editFolderBtn.disabled = true;
    if (rootBtn) {
      rootBtn.classList.add('bg-primary/20', 'text-primary');
      rootBtn.classList.remove('bg-dark-600', 'text-gray-300');
    }
  }

  // Update folder items
  document.querySelectorAll('.folder-item').forEach(item => {
    const itemFolder = item.dataset.folder || item.querySelector('span.truncate')?.textContent;
    const folderSpan = item.querySelector('span.truncate');
    const folderIcon = item.querySelector('i.ti-folder');
    if (itemFolder === folderName) {
      item.classList.add('text-primary', 'bg-primary/20', 'border-primary/40', 'font-semibold', 'shadow-xs');
      item.classList.remove('text-white', 'text-gray-200', 'bg-dark-700/40', 'border-gray-700/60');
      if (folderSpan) {
        folderSpan.classList.add('text-primary');
        folderSpan.classList.remove('text-white', 'text-gray-200');
      }
      if (folderIcon) {
        folderIcon.classList.add('text-primary');
        folderIcon.classList.remove('text-primary/70', 'text-gray-400');
      }
    } else {
      item.classList.remove('text-primary', 'bg-primary/20', 'border-primary/40', 'font-semibold', 'shadow-xs');
      item.classList.add('text-gray-200', 'bg-dark-700/40', 'border-gray-700/60');
      if (folderSpan) {
        folderSpan.classList.remove('text-primary');
        folderSpan.classList.add('text-gray-200');
      }
      if (folderIcon) {
        folderIcon.classList.remove('text-primary');
        folderIcon.classList.add('text-primary/70');
      }
    }
  });

  // Auto-bind folder to stream key (automatic binding)
  autoBindFolderToStreamKey(folderName);

  // Fetch thumbnails for this folder
  fetchThumbnails(folderName);
}

// Auto-bind folder to stream key when folder is selected
function autoBindFolderToStreamKey(folderName) {
  const streamKeySelect = document.getElementById('streamKeySelect');
  const mappingInput = document.getElementById('streamKeyFolderMapping');

  console.log('[autoBindFolderToStreamKey] Called with folder:', folderName);
  console.log('[autoBindFolderToStreamKey] Stream key select:', streamKeySelect?.value);

  if (!streamKeySelect || !mappingInput || !streamKeySelect.value) {
    console.log('[autoBindFolderToStreamKey] Skipped - no stream key selected');
    return;
  }

  // Create or update mapping
  let mapping = {};
  try {
    mapping = JSON.parse(mappingInput.value || '{}');
  } catch (e) {
    mapping = {};
  }

  // Map current stream key to current folder (empty string for root)
  mapping[streamKeySelect.value] = folderName || '';
  mappingInput.value = JSON.stringify(mapping);

  console.log('[autoBindFolderToStreamKey] Saving mapping:', streamKeySelect.value, '->', folderName || 'root');

  // Save to database for persistence across sessions
  saveStreamKeyFolderMappingToServer(streamKeySelect.value, folderName || '');
}

// Save stream key folder mapping to server database
async function saveStreamKeyFolderMappingToServer(streamKeyId, folderName) {
  try {
    const response = await fetch('/api/stream-key-folder-mapping', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ streamKeyId, folderName })
    });

    const data = await response.json();
    if (data.success) {
      console.log(`[Server] Saved mapping: ${streamKeyId} -> ${folderName || 'root'}`);
    } else {
      console.warn('[Server] Failed to save mapping:', data.error);
    }
  } catch (e) {
    console.warn('[Server] Failed to save stream key folder mapping:', e.message);
  }
}

// Get stream key folder mapping from server database
async function getStreamKeyFolderMappingFromServer(streamKeyId) {
  try {
    const response = await fetch(`/api/stream-key-folder-mapping/${encodeURIComponent(streamKeyId)}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (data.success && data.found) {
      return data.folderName;
    }
    return undefined;
  } catch (e) {
    console.warn('[Server] Failed to get stream key folder mapping:', e.message);
    return undefined;
  }
}

// Get stream key thumbnail index from server database
async function getStreamKeyThumbnailIndexFromServer(streamKeyId) {
  try {
    const response = await fetch(`/api/stream-key-folder-mapping/${encodeURIComponent(streamKeyId)}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (data.success && data.found) {
      return {
        thumbnailIndex: data.thumbnailIndex || 0,
        folderName: data.folderName || ''
      };
    }
    return { thumbnailIndex: 0, folderName: '' };
  } catch (e) {
    console.warn('[Server] Failed to get stream key thumbnail index:', e.message);
    return { thumbnailIndex: 0, folderName: '' };
  }
}

// Get GLOBAL thumbnail index for a folder (shared across all stream keys)
async function getGlobalThumbnailIndexFromServer(folderName) {
  try {
    const globalStreamKeyId = '__GLOBAL__' + (folderName || '');
    const response = await fetch(`/api/stream-key-folder-mapping/${encodeURIComponent(globalStreamKeyId)}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (data.success && data.found) {
      return {
        thumbnailIndex: data.thumbnailIndex || 0,
        folderName: data.folderName || ''
      };
    }
    return { thumbnailIndex: 0, folderName: folderName || '' };
  } catch (e) {
    console.warn('[Server] Failed to get global thumbnail index:', e.message);
    return { thumbnailIndex: 0, folderName: folderName || '' };
  }
}

// Increment stream key thumbnail index (for reschedule)
async function incrementStreamKeyThumbnailIndex(streamKeyId, totalThumbnails = null) {
  try {
    const response = await fetch(`/api/stream-key-folder-mapping/${encodeURIComponent(streamKeyId)}/increment-thumbnail`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ totalThumbnails })
    });

    const data = await response.json();
    if (data.success) {
      console.log(`[incrementStreamKeyThumbnailIndex] Incremented: ${streamKeyId} ${data.previousIndex} -> ${data.thumbnailIndex}`);
      return {
        success: true,
        previousIndex: data.previousIndex,
        thumbnailIndex: data.thumbnailIndex,
        folderName: data.folderName || ''
      };
    }
    return { success: false };
  } catch (e) {
    console.warn('[Server] Failed to increment stream key thumbnail index:', e.message);
    return { success: false };
  }
}

// Get broadcast settings (including thumbnail folder) from server
async function getBroadcastSettingsFromServer(broadcastId, accountId = null) {
  try {
    let url = `/api/youtube/broadcast-settings/${encodeURIComponent(broadcastId)}`;
    if (accountId) {
      url += `?accountId=${accountId}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (data.success && data.found) {
      return data.settings;
    }
    return null;
  } catch (e) {
    console.warn('[Server] Failed to get broadcast settings:', e.message);
    return null;
  }
}

// Create folder modal functions
function openCreateFolderModal() {
  console.log('[DEBUG] openCreateFolderModal called - for THUMBNAIL folder');
  const modal = document.getElementById('createFolderModal');
  if (!modal) {
    console.error('createFolderModal not found');
    return;
  }
  console.log('[DEBUG] Opening createFolderModal');
  modal.classList.remove('hidden');
  const input = document.getElementById('newFolderName');
  if (input) {
    input.value = '';
    input.focus();
  }
}

// NEW: Add Thumbnail Folder Modal Functions (unique names to avoid conflict)
function openAddThumbnailFolderModal() {
  console.log('[THUMBNAIL] Opening Add Thumbnail Folder Modal');
  const modal = document.getElementById('addThumbnailFolderModal');
  if (!modal) {
    console.error('[THUMBNAIL] addThumbnailFolderModal not found!');
    showToast('Error: Modal not found', 'error');
    return;
  }
  modal.classList.remove('hidden');
  const input = document.getElementById('newThumbnailFolderName');
  if (input) {
    input.value = '';
    input.focus();
  }
}

function closeAddThumbnailFolderModal() {
  const modal = document.getElementById('addThumbnailFolderModal');
  if (modal) {
    modal.classList.add('hidden');
  }
}

// REALTIME: Re-render every thumbnail folder list present in the DOM from the server (source of truth).
// Keeps the Create Broadcast folder nav and the Thumbnail Manager modal in sync after add/delete/rename.
async function refreshThumbnailFolderLists() {
  const tasks = [];
  if (document.getElementById('thumbnailManagerFolderList')) {
    tasks.push(fetchThumbnailFoldersForManager());
  }
  if (document.getElementById('thumbnailFolderList')) {
    tasks.push(fetchThumbnailFolders());
  }
  try {
    await Promise.all(tasks);
  } catch (err) {
    console.error('[refreshThumbnailFolderLists] Error refreshing lists:', err);
  }
}

// Returns true when the dedicated Thumbnail Manager modal is currently open.
function isThumbnailManagerOpen() {
  const modal = document.getElementById('thumbnailManagerModal');
  return !!(modal && !modal.classList.contains('hidden'));
}

async function submitAddThumbnailFolder(event) {
  event.preventDefault();

  const folderName = document.getElementById('newThumbnailFolderName').value.trim();
  if (!folderName) {
    showToast('Masukkan nama folder', 'error');
    return;
  }

  const csrfToken = getCsrfToken();
  console.log('[ADD FOLDER] CSRF Token:', csrfToken ? 'present (' + csrfToken.substring(0, 10) + '...)' : 'MISSING');

  if (!csrfToken) {
    showToast('Sesi expired. Silakan refresh halaman.', 'error');
    return;
  }

  const btn = document.getElementById('addThumbnailFolderBtn2');
  const originalText = btn.innerHTML;
  btn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Membuat...';
  btn.disabled = true;

  try {
    console.log('[ADD FOLDER] Creating folder:', folderName);
    const response = await fetch('/api/thumbnail-folders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: JSON.stringify({ name: folderName })
    });

    console.log('[ADD FOLDER] Response status:', response.status);

    // Check if response is JSON
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      console.error('[ADD FOLDER] Non-JSON response:', contentType);
      const text = await response.text();
      console.error('[ADD FOLDER] Response text:', text.substring(0, 200));
      showToast('Server error. Silakan refresh halaman.', 'error');
      return;
    }

    const data = await response.json();
    console.log('[ADD FOLDER] Response:', data);

    if (data.success) {
      showToast('Folder berhasil dibuat: ' + data.folder.name, 'success');
      closeAddThumbnailFolderModal();

      // REALTIME: re-render all folder lists from the server (source of truth)
      await refreshThumbnailFolderLists();

      // Open the newly created folder in whichever view is active
      if (isThumbnailManagerOpen()) {
        openThumbnailFolderInManager(data.folder.name);
      } else {
        openThumbnailFolder(data.folder.name);
      }
    } else {
      showToast(data.error || 'Gagal membuat folder', 'error');
    }
  } catch (error) {
    console.error('[ADD FOLDER] Error creating folder:', error);
    showToast('Gagal membuat folder', 'error');
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

// REALTIME: Add newly created folder to manager UI
function addFolderToManagerRealtime(folderName, count = 0) {
  console.log('[ADD FOLDER REALTIME] Adding folder:', folderName);

  const folderList = document.getElementById('thumbnailManagerFolderList');
  const emptyState = document.getElementById('thumbnailManagerFolderEmpty');

  if (!folderList) {
    console.error('[ADD FOLDER REALTIME] Folder list not found');
    return;
  }

  // Hide empty state if visible
  if (emptyState && !emptyState.classList.contains('hidden')) {
    console.log('[ADD FOLDER REALTIME] Hiding empty state');
    emptyState.classList.add('hidden');
  }

  // Show folder list
  if (folderList.classList.contains('hidden')) {
    console.log('[ADD FOLDER REALTIME] Showing folder list');
    folderList.classList.remove('hidden');
  }

  // Create folder item
  const div = document.createElement('button');
  div.type = 'button';
  div.className = 'w-full folder-item-manager flex items-center justify-between gap-2 px-3 py-2.5 md:py-2 text-sm rounded-lg transition-colors hover:bg-dark-600 bg-primary/20 text-primary border border-primary/30';
  div.onclick = () => openThumbnailFolderInManager(folderName);

  // Create action buttons
  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'flex items-center gap-1.5 md:gap-1 shrink-0';

  // Count badge
  const countBadge = document.createElement('span');
  countBadge.className = 'text-xs bg-dark-600 px-2 py-0.5 rounded-full';
  countBadge.textContent = count;

  // Rename button
  const renameBtn = document.createElement('button');
  renameBtn.type = 'button';
  renameBtn.className = 'text-blue-400 hover:text-blue-300 px-3 py-2 hover:bg-blue-500/10 rounded transition-colors text-lg font-bold touch-manipulation';
  renameBtn.title = 'Rename';
  renameBtn.innerHTML = '✏️';
  renameBtn.onclick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    openRenameFolderModalManager(folderName);
  };

  // Delete button
  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'text-red-500 hover:text-red-400 px-3 py-2 hover:bg-red-500/10 rounded transition-colors text-lg font-bold touch-manipulation';
  deleteBtn.title = 'Delete';
  deleteBtn.innerHTML = '🗑️';
  deleteBtn.onclick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    deleteThumbnailFolderManager(folderName);
  };

  actionsDiv.appendChild(countBadge);
  actionsDiv.appendChild(renameBtn);
  actionsDiv.appendChild(deleteBtn);

  div.innerHTML = `
    <div class="flex items-center gap-2 flex-1 min-w-0">
      <i class="ti ti-folder text-gray-400 shrink-0 text-base"></i>
      <span class="truncate font-medium">${escapeHtml(folderName)}</span>
    </div>
  `;
  div.appendChild(actionsDiv);

  // Animate in with slide from top
  div.style.opacity = '0';
  div.style.transform = 'translateY(-10px)';
  div.style.transition = 'all 0.3s ease';

  folderList.appendChild(div);

  // Trigger animation
  setTimeout(() => {
    div.style.opacity = '1';
    div.style.transform = 'translateY(0)';
  }, 10);

  // Auto-open the new folder
  setTimeout(() => {
    console.log('[ADD FOLDER REALTIME] Auto-opening new folder');
    openThumbnailFolderInManager(folderName);
  }, 350);
}

function closeCreateFolderModal() {
  document.getElementById('createFolderModal').classList.add('hidden');
}

async function submitCreateFolder(event) {
  event.preventDefault();

  const folderName = document.getElementById('newFolderName').value.trim();
  if (!folderName) return;

  const btn = document.getElementById('createFolderBtn');
  const originalText = btn.innerHTML;
  btn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Creating...';
  btn.disabled = true;

  try {
    const response = await fetch('/api/thumbnail-folders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ name: folderName })
    });

    const data = await response.json();

    if (data.success) {
      showToast('Folder created successfully');
      closeCreateFolderModal();
      fetchThumbnailFolders();
      openThumbnailFolder(data.folder.name);
    } else {
      showToast(data.error || 'Failed to create folder', 'error');
    }
  } catch (error) {
    console.error('Error creating folder:', error);
    showToast('Failed to create folder', 'error');
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

// Rename folder modal functions
function openRenameFolderModal(folderName) {
  const modal = document.getElementById('renameFolderModal');
  const oldNameInput = document.getElementById('renameFolderOldName');
  const newNameInput = document.getElementById('renameFolderNewName');
  const oldNameDisplay = document.getElementById('renameFolderOldNameDisplay');
  const newNameDisplay = document.getElementById('renameFolderNewNameDisplay');
  const charCount = document.getElementById('renameFolderCharCount');

  const targetFolder = (typeof folderName === 'string' && folderName.trim())
    ? folderName.trim()
    : (currentThumbnailFolder || (typeof window !== 'undefined' ? window.currentThumbnailFolder : null) || document.getElementById('currentThumbnailFolder')?.value || '');

  if (!targetFolder) {
    if (typeof showToast === 'function') showToast('Pilih folder terlebih dahulu untuk diedit', 'warning');
    return;
  }

  if (modal && oldNameInput && newNameInput) {
    modal.classList.remove('hidden');
    oldNameInput.value = targetFolder;
    newNameInput.value = targetFolder;

    // Update preview displays
    if (oldNameDisplay) oldNameDisplay.textContent = targetFolder;
    if (newNameDisplay) newNameDisplay.textContent = targetFolder;
    if (charCount) charCount.textContent = targetFolder.length;

    newNameInput.focus();
    newNameInput.select();
  }
}

function closeRenameFolderModal() {
  const modal = document.getElementById('renameFolderModal');
  if (modal) {
    modal.classList.add('hidden');
  }
}

// Update preview box as user types
function updateRenameFolderPreview() {
  const newNameInput = document.getElementById('renameFolderNewName');
  const newNameDisplay = document.getElementById('renameFolderNewNameDisplay');
  const charCount = document.getElementById('renameFolderCharCount');

  if (newNameInput && newNameDisplay && charCount) {
    const newName = newNameInput.value.trim();
    newNameDisplay.textContent = newName || '-';
    charCount.textContent = newNameInput.value.length;

    // Change color if approaching limit
    if (newNameInput.value.length > 40) {
      charCount.classList.add('text-yellow-400');
      charCount.classList.remove('text-gray-500', 'text-red-400');
    } else if (newNameInput.value.length === 50) {
      charCount.classList.add('text-red-400');
      charCount.classList.remove('text-gray-500', 'text-yellow-400');
    } else {
      charCount.classList.add('text-gray-500');
      charCount.classList.remove('text-yellow-400', 'text-red-400');
    }
  }
}

async function submitRenameFolder(event) {
  event.preventDefault();

  const oldName = document.getElementById('renameFolderOldName').value;
  const newName = document.getElementById('renameFolderNewName').value.trim();

  if (!newName || newName === oldName) {
    closeRenameFolderModal();
    return;
  }

  const btn = document.getElementById('renameFolderBtn');
  const originalText = btn.innerHTML;
  btn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Renaming...';
  btn.disabled = true;

  try {
    const response = await fetch(`/api/thumbnail-folders/${encodeURIComponent(oldName)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ newName })
    });

    const data = await response.json();

    if (data.success) {
      showToast('Folder renamed successfully', 'success');
      closeRenameFolderModal();

      // REALTIME UPDATE in Thumbnail Manager
      const folderItems = document.querySelectorAll('.folder-item-manager');
      folderItems.forEach(item => {
        const itemName = item.querySelector('span.truncate');
        if (itemName && itemName.textContent === oldName) {
          // Animate rename
          itemName.style.transition = 'all 0.3s ease';
          itemName.style.opacity = '0';
          setTimeout(() => {
            itemName.textContent = data.folder.name;
            itemName.style.opacity = '1';
          }, 150);
        }
      });

      // Update current folder references
      if (currentThumbnailFolder === oldName) {
        currentThumbnailFolder = data.folder.name;
      }
      if (currentThumbnailFolderManager === oldName) {
        currentThumbnailFolderManager = data.folder.name;

        // Update folder info display
        const folderNameEl = document.getElementById('currentFolderNameManager');
        const folderNameMobile = document.getElementById('currentFolderNameMobile');
        if (folderNameEl) {
          folderNameEl.style.transition = 'all 0.3s ease';
          folderNameEl.style.opacity = '0';
          setTimeout(() => {
            folderNameEl.textContent = data.folder.name;
            folderNameEl.style.opacity = '1';
          }, 150);
        }
        if (folderNameMobile) {
          folderNameMobile.style.transition = 'all 0.3s ease';
          folderNameMobile.style.opacity = '0';
          setTimeout(() => {
            folderNameMobile.textContent = data.folder.name;
            folderNameMobile.style.opacity = '1';
          }, 150);
        }
      }

      // Refresh main gallery if open
      fetchThumbnailFolders();
      if (currentThumbnailFolder === data.folder.name) {
        openThumbnailFolder(data.folder.name);
      }
    } else {
      showToast(data.error || 'Failed to rename folder', 'error');
    }
  } catch (error) {
    console.error('Error renaming folder:', error);
    showToast('Failed to rename folder', 'error');
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

// Delete thumbnail folder
async function deleteThumbnailFolder(folderName) {
  if (!confirm(`Are you sure you want to delete folder "${folderName}" and all its thumbnails?`)) {
    return;
  }

  try {
    const response = await fetch(`/api/thumbnail-folders/${encodeURIComponent(folderName)}`, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Folder deleted successfully');

      // Go back to root if current folder was deleted
      if (currentThumbnailFolder === folderName) {
        openThumbnailFolder(null);
      }

      // REALTIME: re-render all folder lists from the server (keeps manager + nav in sync)
      await refreshThumbnailFolderLists();
    } else {
      showToast(data.error || 'Failed to delete folder', 'error');
    }
  } catch (error) {
    console.error('Error deleting folder:', error);
    showToast('Failed to delete folder', 'error');
  }
}

// Fetch available thumbnails from gallery (per user, supports folder)
async function fetchThumbnails(folder = null) {
  // Use provided folder or current folder
  const targetFolder = folder !== undefined ? folder : currentThumbnailFolder;

  const grid = document.getElementById('thumbnailGalleryGrid');
  const loading = document.getElementById('thumbnailGalleryLoading');
  const empty = document.getElementById('thumbnailGalleryEmpty');
  const countEl = document.getElementById('thumbnailCount');
  const uploadBtn = document.getElementById('uploadThumbnailGalleryBtn');

  if (!grid) return;

  grid.innerHTML = '';
  loading.classList.remove('hidden');
  empty.classList.add('hidden');

  // Get GLOBAL thumbnail index for "NEXT" indicator (shared across all stream keys)
  let nextThumbnailIndex = 0;
  const globalIndexData = await getGlobalThumbnailIndexFromServer(targetFolder);
  nextThumbnailIndex = globalIndexData.thumbnailIndex || 0;
  console.log('[fetchThumbnails] GLOBAL thumbnail index for folder "' + (targetFolder || 'root') + '":', nextThumbnailIndex);

  try {
    let url = '/api/thumbnails';
    if (targetFolder) {
      url += `?folder=${encodeURIComponent(targetFolder)}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Update count display
    if (countEl) {
      countEl.textContent = `(${data.count || 0})`;
    }

    // No limit on thumbnails anymore

    // Get current thumbnail mode
    const thumbnailMode = document.querySelector('input[name="thumbnailMode"]:checked')?.value || 'sequential';
    const pinnedThumbnailPath = document.getElementById('pinnedThumbnail')?.value || '';

    // Get currently selected thumbnail path for "SAVED" indicator (user's manual selection in UI)
    const selectedThumbnailPath = document.getElementById('selectedThumbnailPath')?.value || '';

    if (data.success && data.thumbnails && data.thumbnails.length > 0) {
      const totalThumbnails = data.thumbnails.length;

      // For rotation mode:
      // - nextThumbnailIndex from DB is the index that WILL BE USED next
      // - So NEXT = nextThumbnailIndex % totalThumbnails
      // - And SAVED (last used) = (nextThumbnailIndex - 1) % totalThumbnails
      const actualNextIndex = nextThumbnailIndex % totalThumbnails;
      // Calculate last used index (the one before nextThumbnailIndex)
      // If nextThumbnailIndex is 0, last used was totalThumbnails - 1
      const lastUsedIndex = nextThumbnailIndex > 0 ? (nextThumbnailIndex - 1) % totalThumbnails : -1;

      console.log('[fetchThumbnails] Rotation: nextThumbnailIndex=' + nextThumbnailIndex + ', actualNextIndex=' + actualNextIndex + ', lastUsedIndex=' + lastUsedIndex);

      data.thumbnails.forEach((thumb, index) => {
        const div = document.createElement('div');
        const isPinned = pinnedThumbnailPath === thumb.path;
        // SAVED: either user's manual selection OR last used from rotation (if no manual selection)
        const isManualSelection = selectedThumbnailPath === thumb.path;
        const isLastUsedFromRotation = !selectedThumbnailPath && lastUsedIndex >= 0 && index === lastUsedIndex;
        const isSaved = isManualSelection || isLastUsedFromRotation;
        const isNext = !isPinned && !isSaved && index === actualNextIndex;

        div.className = `thumbnail-item w-full aspect-video bg-dark-600 rounded-lg cursor-pointer overflow-hidden border-2 ${isPinned ? 'border-green-500 ring-2 ring-green-500/50' : (isSaved ? 'border-primary ring-2 ring-primary/50' : (isNext ? 'border-yellow-500 ring-2 ring-yellow-500/50' : 'border-transparent'))} hover:border-primary/70 transition-all relative group shadow-sm hover:shadow-md`;
        div.innerHTML = `
          <img src="${thumb.url}" class="w-full h-full object-cover" alt="Thumbnail" loading="lazy">
          <div class="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors"></div>
          <div class="absolute top-1 left-1 w-5 h-5 bg-dark-800/80 rounded-full flex items-center justify-center text-[10px] text-gray-300 font-medium">${index + 1}</div>
          ${isPinned ? '<div class="absolute top-1 left-7 px-1.5 py-0.5 bg-green-500/90 rounded text-[9px] text-white font-medium flex items-center gap-0.5"><i class="ti ti-pin-filled text-[8px]"></i>PIN</div>' : ''}
          ${isSaved && !isPinned ? '<div class="absolute top-1 left-7 px-1.5 py-0.5 bg-primary/90 rounded text-[9px] text-white font-medium">SAVED</div>' : ''}
          ${isNext && !isSaved && !isPinned ? '<div class="absolute top-1 left-7 px-1.5 py-0.5 bg-yellow-500/90 rounded text-[9px] text-white font-medium">NEXT</div>' : ''}
          <button type="button" onclick="event.stopPropagation(); pinThumbnail('${escapeJsString(thumb.path)}', '${escapeJsString(thumb.filename)}')" 
            class="absolute top-1 right-7 w-5 h-5 sm:w-6 sm:h-6 ${isPinned ? 'bg-green-500' : 'bg-yellow-500/90 hover:bg-yellow-500'} rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all scale-90 group-hover:scale-100"
            title="${isPinned ? 'Thumbnail di-pin' : 'Pin thumbnail ini'}">
            <i class="ti ti-pin${isPinned ? '-filled' : ''} text-white text-[10px] sm:text-xs"></i>
          </button>
          <button type="button" onclick="event.stopPropagation(); deleteThumbnail('${thumb.filename}', '${thumb.folder || ''}')" 
            class="absolute top-1 right-1 w-5 h-5 sm:w-6 sm:h-6 bg-red-500/90 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all scale-90 group-hover:scale-100"
            title="Delete thumbnail">
            <i class="ti ti-x text-white text-[10px] sm:text-xs"></i>
          </button>
          <div class="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
        `;
        div.dataset.path = thumb.path;
        div.dataset.filename = thumb.filename;
        div.dataset.folder = thumb.folder || '';
        div.dataset.index = index;
        div.onclick = () => selectGalleryThumbnail(div, thumb.url, thumb.path);
        grid.appendChild(div);
      });
    } else {
      empty.classList.remove('hidden');
    }
  } catch (error) {
    console.error('Error fetching thumbnails:', error);
    empty.classList.remove('hidden');
  } finally {
    loading.classList.add('hidden');
  }
}

// Pin thumbnail
function pinThumbnail(path, filename) {
  const pinnedInput = document.getElementById('pinnedThumbnail');
  const indicator = document.getElementById('pinnedThumbnailIndicator');
  const nameEl = document.getElementById('pinnedThumbnailName');

  // Toggle unpin if already pinned
  if (pinnedInput && pinnedInput.value === path) {
    unpinThumbnail();
    return;
  }

  if (pinnedInput) {
    pinnedInput.value = path;
  }

  const displayName = filename || (path ? path.split('/').pop() : 'Thumbnail');
  if (indicator && nameEl) {
    indicator.classList.remove('hidden');
    nameEl.textContent = displayName;
  }

  // Set thumbnail mode to pinned
  const pinnedRadio = document.querySelector('input[name="thumbnailMode"][value="pinned"]');
  if (pinnedRadio) {
    pinnedRadio.checked = true;
  }

  // Synchronize selection input & preview so preview matches pinned thumbnail
  const selectedPathInput = document.getElementById('selectedThumbnailPath');
  if (selectedPathInput) {
    selectedPathInput.value = path;
  }
  window.createSelectedThumbnailPath = path;

  const preview = document.getElementById('thumbnailPreview');
  if (preview) {
    preview.innerHTML = `<img src="${path}" class="w-full h-full object-cover">`;
    preview.classList.add('border-primary');
    preview.classList.remove('border-gray-600');
  }

  // Refresh gallery to show pin indicator
  fetchThumbnails(currentThumbnailFolder);

  showToast(`Thumbnail "${displayName}" di-pin`, 'success');
}

// Unpin thumbnail
function unpinThumbnail() {
  const pinnedInput = document.getElementById('pinnedThumbnail');
  const indicator = document.getElementById('pinnedThumbnailIndicator');

  if (pinnedInput) {
    pinnedInput.value = '';
  }

  if (indicator) {
    indicator.classList.add('hidden');
  }

  // Set thumbnail mode back to sequential
  const sequentialRadio = document.querySelector('input[name="thumbnailMode"][value="sequential"]');
  if (sequentialRadio) {
    sequentialRadio.checked = true;
  }

  // Refresh gallery to remove pin indicator
  fetchThumbnails(currentThumbnailFolder);

  showToast('Pin thumbnail dihapus', 'info');
}

// Update thumbnail mode
function updateThumbnailMode(mode) {
  const pinnedInput = document.getElementById('pinnedThumbnail');
  const indicator = document.getElementById('pinnedThumbnailIndicator');

  if (mode === 'sequential') {
    // Clear pinned thumbnail when switching to sequential
    if (pinnedInput && pinnedInput.value) {
      pinnedInput.value = '';
    }
    if (indicator) {
      indicator.classList.add('hidden');
    }
    fetchThumbnails(currentThumbnailFolder);
  } else if (mode === 'pinned') {
    // Pinned mode: if a thumbnail is already selected, pin it immediately!
    const selectedPath = document.getElementById('selectedThumbnailPath')?.value || window.createSelectedThumbnailPath;
    if (selectedPath) {
      const filename = selectedPath.split('/').pop();
      pinThumbnail(selectedPath, filename);
    } else {
      showToast('Pilih salah satu thumbnail dari galeri di bawah untuk di-pin', 'info');
    }
  }
}

// Select thumbnail from gallery
function selectGalleryThumbnail(element, url, path) {
  // If thumbnail mode is pinned, clicking a thumbnail immediately pins it!
  const currentMode = document.querySelector('input[name="thumbnailMode"]:checked')?.value || 'sequential';
  if (currentMode === 'pinned') {
    const filename = element ? (element.dataset.filename || path.split('/').pop()) : path.split('/').pop();
    pinThumbnail(path, filename);
    return;
  }

  // Get the index from element dataset
  const index = element ? parseInt(element.dataset.index || '0') : 0;

  // Store the selected thumbnail index and path for create broadcast
  window.createSelectedThumbnailIndex = index;
  window.createSelectedThumbnailPath = path;

  console.log('[selectGalleryThumbnail] Selected thumbnail index:', index, 'path:', path);

  // Remove selection from all thumbnails and update labels
  document.querySelectorAll('.thumbnail-item').forEach(item => {
    item.classList.remove('border-primary', 'border-primary/70', 'border-red-500', 'ring-2', 'ring-primary/50');
    // Keep green border for pinned thumbnail, yellow for NEXT
    if (!item.classList.contains('border-green-500') && !item.classList.contains('border-yellow-500')) {
      item.classList.add('border-transparent');
    }

    // Remove SAVED label from all items
    const savedLabel = item.querySelector('.saved-label');
    if (savedLabel) savedLabel.remove();
  });

  // Add selection to clicked thumbnail
  element.classList.remove('border-transparent', 'border-yellow-500', 'ring-yellow-500/50');
  element.classList.add('border-primary', 'ring-2', 'ring-primary/50');

  // Add SAVED label to selected thumbnail (if not pinned)
  const isPinned = element.classList.contains('border-green-500');
  if (!isPinned) {
    // Remove NEXT label if exists
    const nextLabel = element.querySelector('div[class*="bg-yellow-500"]');
    if (nextLabel && nextLabel.textContent.includes('NEXT')) {
      nextLabel.remove();
    }

    // Add SAVED label
    const numberLabel = element.querySelector('.bg-dark-800\\/80');
    if (numberLabel && !element.querySelector('.saved-label')) {
      const savedLabel = document.createElement('div');
      savedLabel.className = 'saved-label absolute top-1 left-7 px-1.5 py-0.5 bg-primary/90 rounded text-[9px] text-white font-medium';
      savedLabel.textContent = 'SAVED';
      numberLabel.parentElement.insertBefore(savedLabel, numberLabel.nextSibling);
    }
  }

  // Update preview
  const preview = document.getElementById('thumbnailPreview');
  if (preview) {
    preview.innerHTML = `<img src="${url}" class="w-full h-full object-cover">`;
    preview.classList.add('border-primary');
    preview.classList.remove('border-gray-600');
  }

  // Set hidden inputs for path and custom thumbnail flag
  const selInput = document.getElementById('selectedThumbnailPath');
  if (selInput) selInput.value = path;
  const customInput = document.getElementById('isCustomThumbnail');
  if (customInput) customInput.value = 'true';
}

// Helper to validate thumbnail image format (MIME or file extension fallback)
function isSupportedThumbnailFile(file) {
  if (!file) return false;
  const allowedMimes = ['image/jpeg', 'image/png', 'image/jpg', 'image/pjpeg', 'image/x-png', 'image/webp'];
  const ext = (file.name || '').split('.').pop().toLowerCase();
  return allowedMimes.includes(file.type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
}

// Upload thumbnail to user's gallery (supports folder)
async function uploadThumbnailToGallery(file) {
  if (!isSupportedThumbnailFile(file)) {
    showToast('Hanya file gambar JPG, PNG, atau WEBP yang diperbolehkan', 'error');
    return false;
  }
  if (file.size > 2 * 1024 * 1024) {
    showToast('Ukuran file maksimal 2MB', 'error');
    return false;
  }
  try {
    const formData = new FormData();
    formData.append('thumbnail', file);

    // Add current folder if set
    if (currentThumbnailFolder) {
      formData.append('folder', currentThumbnailFolder);
    }

    const response = await fetch('/api/thumbnails', {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken(),
        'Accept': 'application/json'
      },
      body: formData
    });

    const data = await response.json();

    if (data.success) {
      showToast('Thumbnail uploaded to gallery');
      // Refresh gallery and folders
      fetchThumbnails(currentThumbnailFolder);
      fetchThumbnailFolders();
      // Auto-select the newly uploaded thumbnail
      if (data.thumbnail) {
        document.getElementById('selectedThumbnailPath').value = data.thumbnail.path;
        document.getElementById('thumbnailPreview').innerHTML =
          `<img src="${data.thumbnail.url}" class="w-full h-full object-cover">`;
      }
      return true;
    } else {
      showToast(data.error || 'Failed to upload thumbnail', 'error');
      return false;
    }
  } catch (error) {
    console.error('Error uploading thumbnail:', error);
    showToast('Failed to upload thumbnail', 'error');
    return false;
  }
}

// Upload multiple thumbnails to user's gallery (supports folder)
async function uploadMultipleThumbnailsToGallery(files) {
  if (!files || files.length === 0) return false;

  try {
    const formData = new FormData();

    // Validate and add files
    const validFiles = [];
    for (const file of files) {
      // Validate file type
      if (!isSupportedThumbnailFile(file)) {
        showToast(`${file.name}: Hanya file JPG, PNG, atau WEBP yang diperbolehkan`, 'error');
        continue;
      }

      // Validate file size (2MB)
      if (file.size > 2 * 1024 * 1024) {
        showToast(`${file.name}: Ukuran file harus kurang dari 2MB`, 'error');
        continue;
      }

      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      return false;
    }

    // Add all valid files to formData
    for (const file of validFiles) {
      formData.append('thumbnail', file);
    }

    // Add current folder if set
    if (currentThumbnailFolder) {
      formData.append('folder', currentThumbnailFolder);
    }

    // Show uploading toast
    showToast(`Uploading ${validFiles.length} thumbnail(s)...`, 'info');

    const response = await fetch('/api/thumbnails', {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken(),
        'Accept': 'application/json'
      },
      body: formData
    });

    const data = await response.json();

    if (data.success) {
      let message = `${data.uploadedCount} thumbnail(s) uploaded`;
      if (data.skippedCount > 0) {
        message += ` (${data.skippedCount} skipped - max 20 limit)`;
      }
      showToast(message);

      // Refresh gallery and folders
      fetchThumbnails(currentThumbnailFolder);
      fetchThumbnailFolders();

      // Auto-select the first uploaded thumbnail
      if (data.thumbnail) {
        document.getElementById('selectedThumbnailPath').value = data.thumbnail.path;
        document.getElementById('thumbnailPreview').innerHTML =
          `<img src="${data.thumbnail.url}" class="w-full h-full object-cover">`;
      }
      return true;
    } else {
      showToast(data.error || 'Failed to upload thumbnails', 'error');
      return false;
    }
  } catch (error) {
    console.error('Error uploading thumbnails:', error);
    showToast('Failed to upload thumbnails', 'error');
    return false;
  }
}

// Delete thumbnail from user's gallery (supports folder)
async function deleteThumbnail(filename, folder = '') {
  if (!confirm('Are you sure you want to delete this thumbnail?')) {
    return;
  }

  try {
    let url = `/api/thumbnails/${encodeURIComponent(filename)}`;
    if (folder) {
      url += `?folder=${encodeURIComponent(folder)}`;
    }

    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Thumbnail deleted');
      // Clear selection if deleted thumbnail was selected
      const selectedPath = document.getElementById('selectedThumbnailPath').value;
      if (selectedPath && selectedPath.includes(filename)) {
        document.getElementById('selectedThumbnailPath').value = '';
        document.getElementById('thumbnailPreview').innerHTML = '<i class="ti ti-photo text-gray-500 text-2xl"></i>';
      }
      // Refresh gallery and folders
      fetchThumbnails(currentThumbnailFolder);
      fetchThumbnailFolders();
    } else {
      showToast(data.error || 'Failed to delete thumbnail', 'error');
    }
  } catch (error) {
    console.error('Error deleting thumbnail:', error);
    showToast('Failed to delete thumbnail', 'error');
  }
}

// Preview and upload thumbnail to gallery (supports multiple files)
function previewAndUploadThumbnail(input) {
  if (input.files && input.files.length > 0) {
    // Multiple files selected
    if (input.files.length > 1) {
      uploadMultipleThumbnailsToGallery(Array.from(input.files));
    } else {
      // Single file - use original logic for backward compatibility
      const file = input.files[0];

      // Validate file type
      if (!isSupportedThumbnailFile(file)) {
        showToast('Hanya file JPG, PNG, atau WEBP yang diperbolehkan', 'error');
        input.value = '';
        return;
      }

      // Validate file size (2MB)
      if (file.size > 2 * 1024 * 1024) {
        showToast('Ukuran file harus kurang dari 2MB', 'error');
        input.value = '';
        return;
      }

      // Upload to gallery
      uploadThumbnailToGallery(file);
    }

    // Clear input for next upload
    input.value = '';
  }
}

// Tags state
let currentTags = [];

// Fetch channel defaults for auto-fill
async function fetchChannelDefaults(accountId = null, force = false) {
  const tagsLoading = document.getElementById('tagsLoading');
  const titleLoading = document.getElementById('titleLoading');
  const descriptionLoading = document.getElementById('descriptionLoading');

  // Show loading indicators
  if (tagsLoading) tagsLoading.classList.remove('hidden');
  if (titleLoading) titleLoading.classList.remove('hidden');
  if (descriptionLoading) descriptionLoading.classList.remove('hidden');

  try {
    let url = '/api/youtube/channel-defaults';
    if (accountId) {
      url += `?accountId=${accountId}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Guard against race conditions: only populate if the selected account is still the requested one
    const currentAccountSelect = document.getElementById('accountSelect');
    if (accountId && currentAccountSelect && currentAccountSelect.value && String(currentAccountSelect.value) !== String(accountId)) {
      console.log(`[fetchChannelDefaults] Response for account ${accountId} ignored because active account is ${currentAccountSelect.value}`);
      return;
    }

    if (data.success && data.defaults) {
      populateFormWithDefaults(data.defaults, force);
    } else {
      hideAutoFillIndicators();
    }
  } catch (error) {
    console.error('Error fetching channel defaults:', error);
    showToast('Could not load YouTube defaults', 'info');
    // Hide auto-fill indicators on failure
    hideAutoFillIndicators();
  } finally {
    // Hide loading indicators
    if (tagsLoading) tagsLoading.classList.add('hidden');
    if (titleLoading) titleLoading.classList.add('hidden');
    if (descriptionLoading) descriptionLoading.classList.add('hidden');
  }
}
window.fetchChannelDefaults = fetchChannelDefaults;

// Hide all auto-fill indicators
function hideAutoFillIndicators() {
  const indicators = ['titleAutoFillIndicator', 'descriptionAutoFillIndicator', 'tagsAutoFillIndicator'];
  indicators.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
}

// Populate form with defaults from YouTube
function populateFormWithDefaults(defaults, force = false) {
  const form = document.getElementById('createBroadcastForm');
  // If form is explicitly in skip mode or editing existing stream, don't auto-fill
  if (form && (form.dataset.skipDefaults === 'true' || form.dataset.editingStreamId)) {
    return;
  }

  // Populate title if available
  const titleInput = document.getElementById('broadcastTitle');
  const titleIndicator = document.getElementById('titleAutoFillIndicator');
  if (titleInput) {
    if (force || !titleInput.value) {
      if (defaults.title) {
        titleInput.value = defaults.title;
        if (titleIndicator) titleIndicator.classList.remove('hidden');
      } else if (force) {
        titleInput.value = '';
        if (titleIndicator) titleIndicator.classList.add('hidden');
      }
    }
  }

  // Populate description if available
  const descInput = document.getElementById('broadcastDescription');
  const descIndicator = document.getElementById('descriptionAutoFillIndicator');
  if (descInput) {
    if (force || !descInput.value) {
      if (defaults.description) {
        descInput.value = defaults.description;
        if (descIndicator) descIndicator.classList.remove('hidden');
      } else if (force) {
        descInput.value = '';
        if (descIndicator) descIndicator.classList.add('hidden');
      }
    }
  }

  // Populate tags
  const tagsIndicator = document.getElementById('tagsAutoFillIndicator');
  if (force || currentTags.length === 0) {
    if (defaults.tags && defaults.tags.length > 0) {
      currentTags = [...defaults.tags];
      renderTags();
      if (tagsIndicator) tagsIndicator.classList.remove('hidden');
    } else if (force) {
      currentTags = [];
      renderTags();
      if (tagsIndicator) tagsIndicator.classList.add('hidden');
    }
  }

  // Populate category if available
  const categorySelect = document.getElementById('categoryId');
  if (categorySelect) {
    if (defaults.categoryId) {
      categorySelect.value = String(defaults.categoryId);
    } else if (force) {
      categorySelect.value = '22';
    }
  }

  // Populate privacy if available
  const privacySelect = document.getElementById('privacyStatus');
  if (privacySelect) {
    if (defaults.privacyStatus) {
      privacySelect.value = defaults.privacyStatus;
    } else if (force) {
      privacySelect.value = 'public';
    }
  }
}
window.populateFormWithDefaults = populateFormWithDefaults;

// Toggle tags visibility
function toggleTagsVisibility() {
  const preview = document.getElementById('tagsPreview');
  const expanded = document.getElementById('tagsExpandedContainer');
  const toggleText = document.getElementById('toggleTagsText');
  const toggleIcon = document.getElementById('toggleTagsIcon');

  if (expanded.classList.contains('hidden')) {
    expanded.classList.remove('hidden');
    preview.classList.add('hidden');
    toggleText.textContent = 'Hide';
    toggleIcon.classList.add('rotate-180');
  } else {
    expanded.classList.add('hidden');
    preview.classList.remove('hidden');
    toggleText.textContent = 'Show';
    toggleIcon.classList.remove('rotate-180');
  }
}

// Update tags preview text
function updateTagsPreview() {
  const previewText = document.getElementById('tagsPreviewText');
  const tagsCount = document.getElementById('tagsCount');

  if (previewText) {
    if (currentTags.length === 0) {
      previewText.textContent = 'No tags added';
      previewText.className = 'text-gray-500';
    } else {
      previewText.textContent = currentTags.join(', ');
      previewText.className = 'text-gray-300';
    }
  }

  if (tagsCount) {
    tagsCount.textContent = `(${currentTags.length})`;
  }
}

// Toggle Dual Stream details (kept safe as no-op)
function toggleDualStreamDetails(checked) {
  const details = document.getElementById('dualStreamDetails');
  if (!details) return;
  if (checked) {
    details.classList.remove('hidden');
  } else {
    details.classList.add('hidden');
  }
}
window.toggleDualStreamDetails = toggleDualStreamDetails;

// Render tags as chips
function renderTags() {
  const container = document.getElementById('tagsContainer');
  const input = document.getElementById('tagInput');
  const hiddenInput = document.getElementById('tagsHidden');

  if (!container || !input) return;

  // Remove existing tag chips
  container.querySelectorAll('.tag-chip').forEach(chip => chip.remove());

  // Add tag chips before the input
  currentTags.forEach(tag => {
    const chip = document.createElement('span');
    chip.className = 'tag-chip inline-flex items-center gap-1 px-2 py-0.5 bg-red-500/20 text-red-400 rounded text-xs';
    chip.innerHTML = `
      ${escapeHtml(tag)}
      <button type="button" class="hover:text-red-300" onclick="removeTag('${escapeJsString(tag)}')">
        <i class="ti ti-x text-[10px]"></i>
      </button>
    `;
    container.insertBefore(chip, input);
  });

  // Update hidden input with tags as JSON
  if (hiddenInput) {
    hiddenInput.value = JSON.stringify(currentTags);
  }

  // Update character counter if present
  const charCountEl = document.getElementById('tagsCharCount');
  if (charCountEl) {
    const totalChars = currentTags.join(',').length;
    charCountEl.textContent = `${totalChars}/500`;
    if (totalChars > 450) {
      charCountEl.className = 'text-amber-400 font-medium';
    } else {
      charCountEl.className = 'text-gray-400';
    }
  }

  // Update preview
  updateTagsPreview();
}

// Add a new tag (supports multi-tag strings split by comma or newline)
function addTag(tagText) {
  if (!tagText) return;

  // Split on comma or newline if user pasted or entered multiple
  const tagsToAdd = String(tagText)
    .split(/[\r\n,]+/)
    .map(t => t.trim())
    .filter(Boolean);

  if (tagsToAdd.length === 0) return;

  let addedCount = 0;
  for (const tag of tagsToAdd) {
    if (currentTags.includes(tag)) {
      continue;
    }
    const currentLen = currentTags.join(',').length;
    const addedLen = tag.length + (currentTags.length > 0 ? 1 : 0);
    if (currentLen + addedLen > 500) {
      showToast('Batas maksimal 500 karakter tag tercapai', 'warning');
      break;
    }
    currentTags.push(tag);
    addedCount++;
  }

  renderTags();
}

// Copy all active tags to clipboard
function copyAllTagsToClipboard() {
  if (!currentTags || currentTags.length === 0) {
    showToast('Belum ada tag untuk disalin', 'info');
    return;
  }
  const text = currentTags.join(', ');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('✓ ' + currentTags.length + ' Tag berhasil disalin!', 'success');
    }).catch(() => {
      fallbackCopyTextToClipboard(text);
    });
  } else {
    fallbackCopyTextToClipboard(text);
  }
}
window.copyAllTagsToClipboard = copyAllTagsToClipboard;

function fallbackCopyTextToClipboard(text) {
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.top = '0';
  textArea.style.left = '0';
  textArea.style.position = 'fixed';
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  try {
    document.execCommand('copy');
    showToast('✓ ' + currentTags.length + ' Tag berhasil disalin!', 'success');
  } catch (err) {
    showToast('Gagal menyalin tag ke clipboard', 'error');
  }
  document.body.removeChild(textArea);
}

// Clear all tags in Studio
function clearAllStudioTags() {
  if (currentTags.length === 0) return;
  currentTags = [];
  renderTags();
  showToast('Semua tag dibersihkan', 'info');
}
window.clearAllStudioTags = clearAllStudioTags;

// Safely load tags into studio from Array, JSON string, or comma/newline delimited string
function loadTagsIntoStudio(tagsInput) {
  if (!tagsInput) {
    currentTags = [];
    renderTags();
    return;
  }
  let tagsList = [];
  if (Array.isArray(tagsInput)) {
    tagsList = tagsInput;
  } else if (typeof tagsInput === 'string') {
    const trimmed = tagsInput.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        tagsList = Array.isArray(parsed) ? parsed : [parsed];
      } catch (e) {
        tagsList = trimmed.replace(/^\[|\]$/g, '').split(',').map(t => t.trim().replace(/^['"]|['"]$/g, ''));
      }
    } else if (trimmed.includes(',')) {
      tagsList = trimmed.split(',').map(t => t.trim());
    } else if (trimmed.includes('\n')) {
      tagsList = trimmed.split('\n').map(t => t.trim());
    } else if (trimmed.length > 0) {
      tagsList = [trimmed];
    }
  }

  currentTags = [];
  tagsList.forEach(t => {
    const clean = String(t || '').trim();
    if (clean && !currentTags.includes(clean)) {
      const currentLen = currentTags.join(',').length;
      const addedLen = clean.length + (currentTags.length > 0 ? 1 : 0);
      if (currentLen + addedLen <= 500) {
        currentTags.push(clean);
      }
    }
  });
  renderTags();
}
window.loadTagsIntoStudio = loadTagsIntoStudio;

// Remove a tag
function removeTag(tag) {
  currentTags = currentTags.filter(t => t !== tag);
  renderTags();
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Escape string for use in JavaScript string literals (single quotes)
function escapeJsString(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

// Initialize tag input handler with comma split and paste support
function initTagInput() {
  const tagInput = document.getElementById('tagInput');
  if (!tagInput) return;

  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(tagInput.value);
      tagInput.value = '';
    }
  });

  tagInput.addEventListener('paste', (e) => {
    e.preventDefault();
    const pastedText = (e.clipboardData || window.clipboardData)?.getData('text');
    if (pastedText) {
      addTag(pastedText);
      tagInput.value = '';
    }
  });

  // Also add on blur
  tagInput.addEventListener('blur', () => {
    if (tagInput.value.trim()) {
      addTag(tagInput.value);
      tagInput.value = '';
    }
  });
}

// Safe date-time formatter and parser for strict WIB (Asia/Jakarta / GMT+7)
function parseWibDateTime(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  let s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
    s += ':00+07:00';
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
    s += '+07:00';
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
window.parseWibDateTime = parseWibDateTime;

function formatDateTimeLocal(isoString) {
  if (!isoString) return '';
  let date;
  if (isoString instanceof Date) {
    date = isoString;
  } else if (typeof isoString === 'string') {
    let s = isoString.trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
      s += ':00+07:00';
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
      s += '+07:00';
    }
    date = new Date(s);
  } else {
    date = new Date(isoString);
  }
  if (isNaN(date.getTime())) return '';
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
    const parts = fmt.formatToParts(date);
    const get = (t) => (parts.find(p => p.type === t) || {}).value || '00';
    let hours = get('hour');
    if (hours === '24') hours = '00';
    return `${get('year')}-${get('month')}-${get('day')}T${hours}:${get('minute')}`;
  } catch (e) {
    const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    const pad = n => String(n).padStart(2, '0');
    return `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}T${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}`;
  }
}
window.formatDateTimeLocal = formatDateTimeLocal;

// Create Broadcast Modal
function openCreateBroadcastModal(options = {}) {
  if (typeof switchStudioTab === 'function') {
    const broadcastsPanel = document.getElementById('studio-panel-broadcasts');
    if (broadcastsPanel && broadcastsPanel.classList.contains('hidden')) {
      switchStudioTab('broadcasts');
    }
  }

  const modal = document.getElementById('createBroadcastModal');
  if (!modal) {
    console.error('createBroadcastModal element not found');
    return;
  }

  modal.classList.remove('hidden');
  modal.style.setProperty('display', 'block', 'important');

  // Refresh realtime WIB clock immediately on open
  try {
    if (typeof window.updateRealtimeClock === 'function') {
      window.updateRealtimeClock();
    } else if (typeof updateBroadcastModalClock === 'function') {
      updateBroadcastModalClock();
    }
  } catch (e) {
    console.warn('[openCreateBroadcastModal] Clock update warning:', e);
  }

  // Set minimum and default datetime strictly in real-time WIB (Asia/Jakarta)
  try {
    const form = document.getElementById('createBroadcastForm');
    const isEditing = form && !!form.dataset.editingStreamId;
    const isReusingOrTemplate = options.isReusing || options.isTemplate || (form && (form.dataset.isReusing === 'true' || form.dataset.isTemplate === 'true'));

    const nowMs = Date.now();
    const minDate = new Date(nowMs + 11 * 60 * 1000);
    const defaultDate = new Date(nowMs + 15 * 60 * 1000);
    const minDateStr = formatDateTimeLocal(minDate);
    const defaultDateStr = formatDateTimeLocal(defaultDate);

    const scheduledInput = document.getElementById('scheduledStartTime');
    if (scheduledInput) {
      scheduledInput.min = minDateStr;
      if (!isEditing && !isReusingOrTemplate) {
        scheduledInput.value = options.scheduledStartTime ? formatDateTimeLocal(options.scheduledStartTime) : defaultDateStr;
      }
    }
    const studioStart = document.getElementById('studioScheduleStartTime');
    if (studioStart) {
      studioStart.min = minDateStr;
      if (!isEditing && !isReusingOrTemplate) {
        studioStart.value = options.scheduledStartTime ? formatDateTimeLocal(options.scheduledStartTime) : (scheduledInput ? scheduledInput.value : defaultDateStr);
      }
    }
    const autoStopToggle = document.getElementById('studioEnableAutoStopToggle');
    if (autoStopToggle && !isEditing) {
      autoStopToggle.checked = false;
    }
    if (!isEditing && !isReusingOrTemplate) {
      if (typeof toggleStudioUnlimitedMode === 'function') toggleStudioUnlimitedMode(true);
    }
    if (typeof updateAutoStopBadge === 'function') updateAutoStopBadge();
    if (typeof updateStudioDurationSummary === 'function') updateStudioDurationSummary();
  } catch (e) {
    console.warn('[openCreateBroadcastModal] Date setup warning:', e);
  }

  // Reset tags safely
  try {
    currentTags = [];
    if (typeof renderTags === 'function') renderTags();
    if (typeof initTagInput === 'function') initTagInput();
  } catch (e) {
    console.warn('[openCreateBroadcastModal] Tag setup warning:', e);
  }

  // Pre-load gallery videos and audios
  try {
    if (typeof loadStudioGalleryVideos === 'function') loadStudioGalleryVideos();
    if (typeof loadStudioGalleryAudios === 'function') loadStudioGalleryAudios();
  } catch (e) {
    console.warn('[openCreateBroadcastModal] Gallery setup warning:', e);
  }

  // Get selected account ID (restore preferred account if exists)
  const accountSelect = document.getElementById('accountSelect');
  if (accountSelect && typeof restorePreferredAccount === 'function') {
    restorePreferredAccount('accountSelect');
  }
  const accountId = accountSelect ? accountSelect.value : null;

  // Reset thumbnail folder to root
  currentThumbnailFolder = null;
  if (typeof window !== 'undefined') window.currentThumbnailFolder = null;
  const folderInput = document.getElementById('currentThumbnailFolder');
  if (folderInput) folderInput.value = '';
  const indicator = document.getElementById('currentFolderIndicator');
  if (indicator) indicator.classList.add('hidden');

  // Cleanly reset title/description for fresh broadcast creation if not in edit or reuse mode
  const form = document.getElementById('createBroadcastForm');
  const isReusingOrTemplate = options.isReusing || options.isTemplate || (form && (form.dataset.isReusing === 'true' || form.dataset.isTemplate === 'true'));

  if (form && !form.dataset.editingStreamId && !isReusingOrTemplate) {
    delete form.dataset.skipDefaults;
    delete form.dataset.isReusing;
    delete form.dataset.isTemplate;
    const titleInput = document.getElementById('broadcastTitle');
    const descInput = document.getElementById('broadcastDescription');
    if (titleInput) titleInput.value = '';
    if (descInput) descInput.value = '';
    currentTags = [];
    if (typeof renderTags === 'function') renderTags();
    hideAutoFillIndicators();
    const selThumb = document.getElementById('selectedThumbnailPath');
    if (selThumb) selThumb.value = '';
    const isCustomInput = document.getElementById('isCustomThumbnail');
    if (isCustomInput) isCustomInput.value = 'false';
    const pinnedInput = document.getElementById('pinnedThumbnail');
    if (pinnedInput) pinnedInput.value = '';
    window.createSelectedThumbnailIndex = null;
    window.createSelectedThumbnailPath = null;
  }

  // Fetch streams, thumbnails, folders, and channel defaults for selected account
  try {
    if (typeof fetchStreams === 'function') fetchStreams(accountId);
    if (typeof fetchThumbnailFolders === 'function') fetchThumbnailFolders();
    if (typeof fetchThumbnails === 'function') fetchThumbnails(null);
    if (typeof loadStudioTitleFolders === 'function') loadStudioTitleFolders(options.titleFolderId || null);
    if (!isReusingOrTemplate && typeof fetchChannelDefaults === 'function') {
      fetchChannelDefaults(accountId, true);
    }
  } catch (e) {
    console.warn('[openCreateBroadcastModal] Fetch warning:', e);
  }
}
window.openCreateBroadcastModal = openCreateBroadcastModal;

// Load title folders for create & studio modals (supports hidden inputs and select dropdowns)
async function loadStudioTitleFolders(selectedFolderId = null, targetSelectId = null) {
  const elements = targetSelectId
    ? [document.getElementById(targetSelectId)].filter(Boolean)
    : [document.getElementById('broadcastTitleFolder'), document.getElementById('editBroadcastTitleFolder')].filter(Boolean);
  if (elements.length === 0) return;

  elements.forEach(el => {
    if (el.tagName === 'INPUT') {
      el.value = (selectedFolderId !== undefined && selectedFolderId !== null) ? String(selectedFolderId) : '';
    }
  });

  const selectDropdowns = elements.filter(el => el.tagName === 'SELECT');
  if (selectDropdowns.length === 0) return;

  try {
    if (!window.titleFolders) {
      const res = await fetch('/api/title-folders', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.folders)) {
        window.titleFolders = data.folders;
      } else {
        window.titleFolders = [];
      }
    }

    selectDropdowns.forEach(select => {
      select.innerHTML = '<option value="">-- Tanpa Folder / Root --</option>';
      (window.titleFolders || []).forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = `📂 ${f.name} (${f.title_count || 0} judul)`;
        select.appendChild(opt);
      });

      if (selectedFolderId) {
        select.value = String(selectedFolderId);
      } else if (!select.value) {
        select.value = '';
      }
    });
  } catch (err) {
    console.error('Error loading title folders for broadcast modal:', err);
  }
}
window.loadStudioTitleFolders = loadStudioTitleFolders;

function openThumbnailManager() {
  openCreateBroadcastModal();

  setTimeout(() => {
    const section = document.getElementById('thumbnailManagerSection');
    if (!section) return;
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    section.classList.add('thumbnail-manager-highlight');
    setTimeout(() => {
      section.classList.remove('thumbnail-manager-highlight');
    }, 2000);
  }, 200);
}

// ==========================================
// YouTube Studio - Gallery Video & Audio Selector
// ==========================================
let studioSelectedVideoData = null;
let studioSelectedAudioData = null;
window.allStudioVideos = null;
window.allStudioAudios = null;

function toggleStudioVideoSelector() {
  const dropdown = document.getElementById('studioVideoSelectorDropdown');
  if (!dropdown) return;

  if (dropdown.classList.contains('hidden')) {
    dropdown.classList.remove('hidden');
    loadStudioGalleryVideos();
    const searchInput = document.getElementById('studioVideoSearchInput');
    if (searchInput) setTimeout(() => searchInput.focus(), 10);
  } else {
    dropdown.classList.add('hidden');
  }
}

async function loadStudioGalleryVideos() {
  try {
    const container = document.getElementById('studioVideoListContainer');
    if (!container) return;

    container.innerHTML = '<div class="text-center py-4 text-gray-400 text-xs"><i class="ti ti-loader animate-spin mr-1"></i> Memuat video dari galeri...</div>';
    const res = await fetch('/api/stream/content');
    const content = await res.json();
    window.allStudioVideos = content;
    displayFilteredStudioVideos(content);

    const searchInput = document.getElementById('studioVideoSearchInput');
    if (searchInput) {
      searchInput.removeEventListener('input', handleStudioVideoSearch);
      searchInput.addEventListener('input', handleStudioVideoSearch);
    }
  } catch (err) {
    console.error('Error loading gallery videos:', err);
    const container = document.getElementById('studioVideoListContainer');
    if (container) {
      container.innerHTML = '<div class="text-center py-4 text-red-400 text-xs"><i class="ti ti-alert-circle mr-1"></i> Gagal memuat video galeri</div>';
    }
  }
}

function toggleStudioFolderGroup(groupId) {
  const el = document.getElementById(groupId);
  const icon = document.getElementById('icon-' + groupId);
  if (!el) return;
  if (el.classList.contains('hidden')) {
    el.classList.remove('hidden');
    if (icon) icon.style.transform = 'rotate(0deg)';
  } else {
    el.classList.add('hidden');
    if (icon) icon.style.transform = 'rotate(-90deg)';
  }
}

function handleStudioVideoSearch(e) {
  const query = e.target.value.toLowerCase().trim();
  if (!window.allStudioVideos) return;
  if (!query) {
    displayFilteredStudioVideos(window.allStudioVideos);
    return;
  }
  const filtered = window.allStudioVideos.filter(v =>
    (v.name && v.name.toLowerCase().includes(query)) ||
    (v.title && v.title.toLowerCase().includes(query)) ||
    (v.folder_name && v.folder_name.toLowerCase().includes(query)) ||
    (v.description && v.description.toLowerCase().includes(query))
  );
  displayFilteredStudioVideos(filtered);
}

function displayFilteredStudioVideos(videos) {
  const container = document.getElementById('studioVideoListContainer');
  if (!container) return;
  container.innerHTML = '';

  if (!videos || videos.length === 0) {
    container.innerHTML = `
      <div class="text-center py-6 text-gray-400">
        <i class="ti ti-video-off text-2xl mb-1 text-gray-500"></i>
        <p class="text-xs">Tidak ada video di galeri</p>
        <p class="text-[10px] text-gray-500 mt-0.5">Silakan upload video di menu Gallery</p>
      </div>
    `;
    return;
  }

  const createVideoBtn = (v) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'w-full flex items-center gap-3 p-2 rounded-lg hover:bg-dark-700/80 transition-colors text-left border border-transparent hover:border-gray-600/50';
    btn.onclick = () => selectStudioVideo(v);

    const isPlaylist = v.type === 'playlist';
    btn.innerHTML = `
      <div class="w-12 h-9 bg-dark-900 rounded flex-shrink-0 overflow-hidden flex items-center justify-center border border-gray-700">
        ${v.thumbnail ? `<img src="${v.thumbnail}" class="w-full h-full object-cover" onerror="this.src='/images/default-thumbnail.jpg'">` : (isPlaylist ? '<i class="ti ti-playlist text-blue-400 text-sm"></i>' : '<i class="ti ti-video text-primary text-sm"></i>')}
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-xs font-medium text-white truncate">${isPlaylist ? '<span class="text-blue-400 font-bold mr-1">[Playlist]</span>' : ''}${v.name || v.title}</p>
        <p class="text-[10px] text-gray-400">${v.resolution || 'Video'} • ${v.duration || '0:00'}</p>
      </div>
    `;
    return btn;
  };

  const playlists = [];
  const foldersMap = {};
  const rootVideos = [];

  videos.forEach(v => {
    if (v.type === 'playlist') {
      playlists.push(v);
    } else if (v.folder_name && v.folder_name.trim()) {
      const fName = v.folder_name.trim();
      if (!foldersMap[fName]) foldersMap[fName] = [];
      foldersMap[fName].push(v);
    } else {
      rootVideos.push(v);
    }
  });

  // 1. Playlists Group
  if (playlists.length > 0) {
    const plBox = document.createElement('div');
    plBox.className = 'rounded-lg border border-blue-900/60 overflow-hidden mb-2 bg-[#0f172a]';
    plBox.innerHTML = `
      <div class="flex items-center justify-between px-3 py-2 bg-blue-950/70 hover:bg-blue-900/60 cursor-pointer transition-colors" onclick="toggleStudioFolderGroup('studio-pl-group')">
        <div class="flex items-center gap-2">
          <i class="ti ti-playlist text-blue-400 text-sm"></i>
          <span class="text-xs font-bold text-blue-200">Playlists</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-blue-900 text-blue-200 font-medium">${playlists.length}</span>
        </div>
        <i class="ti ti-chevron-down text-blue-300 text-xs transition-transform" id="icon-studio-pl-group"></i>
      </div>
      <div id="studio-pl-group" class="p-1 space-y-1 bg-[#0f172a]"></div>
    `;
    const plList = plBox.querySelector('#studio-pl-group');
    playlists.forEach(p => plList.appendChild(createVideoBtn(p)));
    container.appendChild(plBox);
  }

  // 2. Folders
  const folderNames = Object.keys(foldersMap).sort();
  folderNames.forEach((fName, fIdx) => {
    const fVideos = foldersMap[fName];
    const groupId = `studio-v-folder-${fIdx}`;
    const fBox = document.createElement('div');
    fBox.className = 'rounded-lg border border-gray-700/60 overflow-hidden mb-2 bg-[#0f172a]';
    fBox.innerHTML = `
      <div class="flex items-center justify-between px-3 py-2 bg-[#1e293b] hover:bg-[#334155] cursor-pointer transition-colors" onclick="toggleStudioFolderGroup('${groupId}')">
        <div class="flex items-center gap-2">
          <i class="ti ti-folder-filled text-amber-400 text-sm"></i>
          <span class="text-xs font-bold text-white">${fName}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-300 font-medium">${fVideos.length}</span>
        </div>
        <i class="ti ti-chevron-down text-gray-400 text-xs transition-transform" id="icon-${groupId}"></i>
      </div>
      <div id="${groupId}" class="p-1 space-y-1 bg-[#0f172a]"></div>
    `;
    const fList = fBox.querySelector(`#${groupId}`);
    fVideos.forEach(v => fList.appendChild(createVideoBtn(v)));
    container.appendChild(fBox);
  });

  // 3. Root / Uncategorized Videos
  if (rootVideos.length > 0) {
    if (folderNames.length > 0 || playlists.length > 0) {
      const rBox = document.createElement('div');
      rBox.className = 'rounded-lg border border-gray-700/60 overflow-hidden mb-2 bg-[#0f172a]';
      rBox.innerHTML = `
        <div class="flex items-center justify-between px-3 py-2 bg-[#1e293b] hover:bg-[#334155] cursor-pointer transition-colors" onclick="toggleStudioFolderGroup('studio-v-root')">
          <div class="flex items-center gap-2">
            <i class="ti ti-folder text-gray-400 text-sm"></i>
            <span class="text-xs font-bold text-gray-300">File Lainnya (Di Luar Folder)</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-300 font-medium">${rootVideos.length}</span>
          </div>
          <i class="ti ti-chevron-down text-gray-400 text-xs transition-transform" id="icon-studio-v-root"></i>
        </div>
        <div id="studio-v-root" class="p-1 space-y-1 bg-[#0f172a]"></div>
      `;
      const rList = rBox.querySelector('#studio-v-root');
      rootVideos.forEach(v => rList.appendChild(createVideoBtn(v)));
      container.appendChild(rBox);
    } else {
      rootVideos.forEach(v => container.appendChild(createVideoBtn(v)));
    }
  }
}

function selectStudioVideo(video) {
  studioSelectedVideoData = video;
  const isPlaylist = video.type === 'playlist';
  const folderPrefix = video.folder_name ? `[${video.folder_name}] ` : '';
  const displayText = isPlaylist ? `[Playlist] ${video.name}` : `${folderPrefix}${video.name || video.title}`;

  const label = document.getElementById('studioSelectedVideo');
  const input = document.getElementById('studioSelectedVideoId');
  const icon = document.getElementById('studioVideoIcon');

  if (label) label.textContent = displayText;
  if (input) input.value = video.id;
  if (icon) {
    icon.className = isPlaylist ? 'ti ti-playlist text-blue-400' : 'ti ti-movie text-primary';
  }

  const dropdown = document.getElementById('studioVideoSelectorDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

function toggleStudioAudioSelector() {
  const dropdown = document.getElementById('studioAudioSelectorDropdown');
  if (!dropdown) return;

  if (dropdown.classList.contains('hidden')) {
    dropdown.classList.remove('hidden');
    loadStudioGalleryAudios();
    const searchInput = document.getElementById('studioAudioSearchInput');
    if (searchInput) setTimeout(() => searchInput.focus(), 10);
  } else {
    dropdown.classList.add('hidden');
  }
}

async function loadStudioGalleryAudios() {
  try {
    const container = document.getElementById('studioAudioListContainer');
    if (!container) return;

    container.innerHTML = '<div class="text-center py-4 text-gray-400 text-xs"><i class="ti ti-loader animate-spin mr-1"></i> Memuat audio dari galeri...</div>';
    const res = await fetch('/api/stream/audios');
    const audios = await res.json();
    window.allStudioAudios = audios;
    displayFilteredStudioAudios(audios);

    const searchInput = document.getElementById('studioAudioSearchInput');
    if (searchInput) {
      searchInput.removeEventListener('input', handleStudioAudioSearch);
      searchInput.addEventListener('input', handleStudioAudioSearch);
    }
  } catch (err) {
    console.error('Error loading gallery audios:', err);
    const container = document.getElementById('studioAudioListContainer');
    if (container) {
      container.innerHTML = '<div class="text-center py-4 text-red-400 text-xs"><i class="ti ti-alert-circle mr-1"></i> Gagal memuat audio galeri</div>';
    }
  }
}

function handleStudioAudioSearch(e) {
  const query = e.target.value.toLowerCase().trim();
  if (!window.allStudioAudios) return;
  if (!query) {
    displayFilteredStudioAudios(window.allStudioAudios);
    return;
  }
  const filtered = window.allStudioAudios.filter(a =>
    (a.title && a.title.toLowerCase().includes(query)) ||
    (a.name && a.name.toLowerCase().includes(query)) ||
    (a.folder_name && a.folder_name.toLowerCase().includes(query))
  );
  displayFilteredStudioAudios(filtered);
}

function displayFilteredStudioAudios(audios) {
  const container = document.getElementById('studioAudioListContainer');
  if (!container) return;
  container.innerHTML = '';

  if (!audios || audios.length === 0) {
    container.innerHTML = `
      <div class="text-center py-6 text-gray-400">
        <i class="ti ti-music-off text-2xl mb-1 text-gray-500"></i>
        <p class="text-xs">Tidak ada file audio di galeri</p>
        <p class="text-[10px] text-gray-500 mt-0.5">Silakan upload audio di menu Gallery</p>
      </div>
    `;
    return;
  }

  const createAudioBtn = (a) => {
    const isPlaylist = a.type === 'playlist' || a.is_playlist || a.format === 'playlist';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'w-full flex items-center gap-3 p-2 rounded-lg hover:bg-dark-700/80 transition-colors text-left border border-transparent hover:border-gray-600/50';
    btn.onclick = () => selectStudioAudio(a);
    btn.innerHTML = `
      <div class="w-8 h-8 ${isPlaylist ? 'bg-purple-950/70 border-purple-800' : 'bg-dark-900 border-gray-700'} rounded flex-shrink-0 flex items-center justify-center border">
        <i class="${isPlaylist ? 'ti ti-playlist text-purple-400' : 'ti ti-music text-primary'} text-xs"></i>
      </div>
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5">
          ${isPlaylist ? '<span class="px-1 py-0.2 rounded bg-purple-900/80 text-purple-300 text-[9px] font-semibold uppercase shrink-0">Playlist</span>' : ''}
          <p class="text-xs font-medium text-white truncate">${a.title || a.name}</p>
        </div>
        <p class="text-[10px] text-gray-400">${a.duration || (isPlaylist ? 'Playlist Gapless' : 'Audio')}</p>
      </div>
    `;
    return btn;
  };

  const audioPlaylists = [];
  const foldersMap = {};
  const rootAudios = [];

  audios.forEach(a => {
    if (a.type === 'playlist' || a.is_playlist || a.format === 'playlist') {
      audioPlaylists.push(a);
    } else if (a.folder_name && a.folder_name.trim()) {
      const fName = a.folder_name.trim();
      if (!foldersMap[fName]) foldersMap[fName] = [];
      foldersMap[fName].push(a);
    } else {
      rootAudios.push(a);
    }
  });

  // 1. Playlists Group
  if (audioPlaylists.length > 0) {
    const plBox = document.createElement('div');
    plBox.className = 'rounded-lg border border-purple-900/60 overflow-hidden mb-2 bg-[#0f172a]';
    plBox.innerHTML = `
      <div class="flex items-center justify-between px-3 py-2 bg-purple-950/70 hover:bg-purple-900/60 cursor-pointer transition-colors" onclick="toggleStudioFolderGroup('studio-audio-pl-group')">
        <div class="flex items-center gap-2">
          <i class="ti ti-playlist text-purple-400 text-sm"></i>
          <span class="text-xs font-bold text-purple-200">Playlists Audio</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-purple-900 text-purple-200 font-medium">${audioPlaylists.length}</span>
        </div>
        <i class="ti ti-chevron-down text-purple-300 text-xs transition-transform" id="icon-studio-audio-pl-group"></i>
      </div>
      <div id="studio-audio-pl-group" class="p-1 space-y-1 bg-[#0f172a]"></div>
    `;
    const plList = plBox.querySelector('#studio-audio-pl-group');
    audioPlaylists.forEach(p => plList.appendChild(createAudioBtn(p)));
    container.appendChild(plBox);
  }

  // 2. Folders
  const folderNames = Object.keys(foldersMap).sort();
  folderNames.forEach((fName, fIdx) => {
    const fAudios = foldersMap[fName];
    const groupId = `studio-a-folder-${fIdx}`;
    const fBox = document.createElement('div');
    fBox.className = 'rounded-lg border border-gray-700/60 overflow-hidden mb-2 bg-[#0f172a]';
    fBox.innerHTML = `
      <div class="flex items-center justify-between px-3 py-2 bg-[#1e293b] hover:bg-[#334155] cursor-pointer transition-colors" onclick="toggleStudioFolderGroup('${groupId}')">
        <div class="flex items-center gap-2">
          <i class="ti ti-folder-filled text-emerald-400 text-sm"></i>
          <span class="text-xs font-bold text-white">${fName}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-300 font-medium">${fAudios.length}</span>
        </div>
        <i class="ti ti-chevron-down text-gray-400 text-xs transition-transform" id="icon-${groupId}"></i>
      </div>
      <div id="${groupId}" class="p-1 space-y-1 bg-[#0f172a]"></div>
    `;
    const fList = fBox.querySelector(`#${groupId}`);
    fAudios.forEach(a => fList.appendChild(createAudioBtn(a)));
    container.appendChild(fBox);
  });

  // 3. Root / Uncategorized Audios
  if (rootAudios.length > 0) {
    if (folderNames.length > 0 || audioPlaylists.length > 0) {
      const rBox = document.createElement('div');
      rBox.className = 'rounded-lg border border-gray-700/60 overflow-hidden mb-2 bg-[#0f172a]';
      rBox.innerHTML = `
        <div class="flex items-center justify-between px-3 py-2 bg-[#1e293b] hover:bg-[#334155] cursor-pointer transition-colors" onclick="toggleStudioFolderGroup('studio-a-root')">
          <div class="flex items-center gap-2">
            <i class="ti ti-folder text-gray-400 text-sm"></i>
            <span class="text-xs font-bold text-gray-300">Audio Lainnya (Di Luar Folder)</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-gray-700 text-gray-300 font-medium">${rootAudios.length}</span>
          </div>
          <i class="ti ti-chevron-down text-gray-400 text-xs transition-transform" id="icon-studio-a-root"></i>
        </div>
        <div id="studio-a-root" class="p-1 space-y-1 bg-[#0f172a]"></div>
      `;
      const rList = rBox.querySelector('#studio-a-root');
      rootAudios.forEach(a => rList.appendChild(createAudioBtn(a)));
      container.appendChild(rBox);
    } else {
      rootAudios.forEach(a => container.appendChild(createAudioBtn(a)));
    }
  }
}

function selectStudioAudio(audio) {
  studioSelectedAudioData = audio;
  const isPlaylist = audio.type === 'playlist' || audio.is_playlist || audio.format === 'playlist';
  const folderPrefix = audio.folder_name ? `[${audio.folder_name}] ` : '';
  const displayText = isPlaylist ? `[Playlist] ${audio.title || audio.name}` : `${folderPrefix}${audio.title || audio.name}`;
  const label = document.getElementById('studioSelectedAudio');
  const input = document.getElementById('studioSelectedAudioId');
  const clearBtn = document.getElementById('studioClearAudioBtn');
  if (label) label.textContent = displayText;
  if (input) input.value = audio.id;
  if (clearBtn) clearBtn.classList.remove('hidden');

  const dropdown = document.getElementById('studioAudioSelectorDropdown');
  if (dropdown) dropdown.classList.add('hidden');
}

function clearStudioAudioSelection() {
  studioSelectedAudioData = null;
  const label = document.getElementById('studioSelectedAudio');
  const input = document.getElementById('studioSelectedAudioId');
  const clearBtn = document.getElementById('studioClearAudioBtn');
  if (label) label.textContent = 'Audio asli dari video';
  if (input) input.value = '';
  if (clearBtn) clearBtn.classList.add('hidden');
}

// Studio Schedule Type Selector
function syncStudioRecurringToScheduledStartTime() {
  const type = document.getElementById('studioScheduleType')?.value || 'once';
  if (type === 'once') return;

  const rTimeInput = document.getElementById('studioRecurringTime');
  const scheduledInput = document.getElementById('scheduledStartTime');
  if (!rTimeInput || !scheduledInput) return;
  if (!rTimeInput.value) {
    const nowMs = Date.now();
    const wibDefault = new Date(nowMs + 7 * 60 * 60 * 1000 + 30 * 60 * 1000);
    const defH = String(wibDefault.getUTCHours()).padStart(2, '0');
    const defM = String(wibDefault.getUTCMinutes()).padStart(2, '0');
    rTimeInput.value = `${defH}:${defM}`;
  }

  const [hours, minutes] = rTimeInput.value.split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return;

  // Calculate next run date based on WIB context (UTC+7)
  const now = new Date();
  const wibTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const wibHours = wibTime.getUTCHours();
  const wibMinutes = wibTime.getUTCMinutes();
  const wibDay = wibTime.getUTCDay();

  let targetDate = new Date(wibTime);
  targetDate.setUTCHours(hours, minutes, 0, 0);

  const currentMinutesTotal = wibHours * 60 + wibMinutes;
  const scheduledMinutesTotal = hours * 60 + minutes;

  if (type === 'daily') {
    // If scheduled time has passed today in WIB (with 10m buffer), move to tomorrow
    if (scheduledMinutesTotal <= currentMinutesTotal + 10) {
      targetDate.setUTCDate(targetDate.getUTCDate() + 1);
    }
  } else if (type === 'weekly') {
    if (!studioSelectedDays || studioSelectedDays.length === 0) return;
    const sortedDays = [...studioSelectedDays].sort((a, b) => a - b);
    let dayOffset = null;

    for (let i = 0; i < 7; i++) {
      const checkDay = (wibDay + i) % 7;
      if (sortedDays.includes(checkDay)) {
        if (i === 0 && scheduledMinutesTotal <= currentMinutesTotal + 10) {
          continue;
        }
        dayOffset = i;
        break;
      }
    }
    if (dayOffset === null) {
      dayOffset = (7 - wibDay + sortedDays[0]) % 7 || 7;
    }
    targetDate.setUTCDate(targetDate.getUTCDate() + dayOffset);
  }

  // Format as YYYY-MM-DDTHH:mm
  const pad = n => String(n).padStart(2, '0');
  const y = targetDate.getUTCFullYear();
  const m = pad(targetDate.getUTCMonth() + 1);
  const d = pad(targetDate.getUTCDate());
  const h = pad(targetDate.getUTCHours());
  const min = pad(targetDate.getUTCMinutes());
  const formattedVal = `${y}-${m}-${d}T${h}:${min}`;

  scheduledInput.value = formattedVal;
  const studioStart = document.getElementById('studioScheduleStartTime');
  if (studioStart) studioStart.value = formattedVal;
}

function toggleStudioUnlimitedMode(isUnlimited) {
  const customSection = document.getElementById('studioCustomDurationSection');
  const badge = document.getElementById('studioUnlimitedBadge');
  const pill = document.getElementById('studioDurationModePill');
  const hInput = document.getElementById('studioStreamDurationHours');
  const mInput = document.getElementById('studioStreamDurationMinutes');
  const loopToggle = document.getElementById('studioLoopVideoToggle');
  const unlimitedToggle = document.getElementById('studioUnlimitedToggle');

  if (unlimitedToggle && unlimitedToggle.checked !== isUnlimited) {
    unlimitedToggle.checked = isUnlimited;
  }

  if (isUnlimited) {
    if (customSection) customSection.classList.add('hidden');
    if (badge) {
      badge.textContent = 'Aktif';
      badge.className = 'text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded font-semibold';
    }
    if (pill) {
      pill.innerHTML = '<i class="ti ti-infinity text-xs"></i> 24/7 Unlimited';
      pill.className = 'text-[10px] px-2 py-0.5 rounded-full font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 shrink-0';
    }
    if (hInput) hInput.value = '';
    if (mInput) mInput.value = '';
    if (loopToggle) loopToggle.checked = true;
    const endInput = document.getElementById('studioScheduleEndTime');
    if (endInput) endInput.value = '';
  } else {
    if (customSection) customSection.classList.remove('hidden');
    if (badge) {
      badge.textContent = 'Nonaktif (Durasi)';
      badge.className = 'text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-semibold';
    }
    if (pill) {
      pill.innerHTML = '<i class="ti ti-clock text-xs"></i> Durasi Tertentu';
      pill.className = 'text-[10px] px-2 py-0.5 rounded-full font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0';
    }
  }

  updateStudioDurationSummary();
}
window.toggleStudioUnlimitedMode = toggleStudioUnlimitedMode;

function updateStudioDurationSummary() {
  const type = document.getElementById('studioScheduleType')?.value || 'once';
  const hours = parseInt(document.getElementById('studioStreamDurationHours')?.value || 0, 10) || 0;
  const minutes = parseInt(document.getElementById('studioStreamDurationMinutes')?.value || 0, 10) || 0;
  const totalMinutes = hours * 60 + minutes;
  const summaryText = document.getElementById('studioDurationSummaryText');
  const summaryIcon = document.getElementById('studioDurationSummaryIcon');
  const summaryNotice = document.getElementById('studioDurationSummaryNotice');
  const unlimitedToggle = document.getElementById('studioUnlimitedToggle');
  const isUnlimited = unlimitedToggle ? unlimitedToggle.checked : (totalMinutes === 0);
  const pill = document.getElementById('studioDurationModePill');

  if (!summaryText) return;

  if (type === 'once') {
    const eVal = document.getElementById('studioScheduleEndTime')?.value;
    if (totalMinutes > 0 && !isUnlimited) {
      let eStr = '';
      if (eVal) {
        const eDate = parseWibDateTime(eVal);
        if (eDate && !isNaN(eDate.getTime())) {
          const eFormatted = formatDateTimeLocal(eDate);
          const timeOnly = eFormatted.slice(11, 16);
          eStr = ` (selesai ${timeOnly} WIB)`;
        }
      }
      summaryText.textContent = 'Durasi: ' + (hours > 0 ? hours + 'j ' : '') + (minutes > 0 ? minutes + 'm' : '') + eStr + ' • Selesai otomatis.';
      if (summaryIcon) summaryIcon.className = 'ti ti-clock-check text-blue-400 text-xs shrink-0';
      if (summaryNotice) summaryNotice.className = 'px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[11px] text-blue-300 flex items-center gap-2 overflow-hidden';
      if (pill) {
        pill.innerHTML = `<i class="ti ti-clock text-xs"></i> ${hours > 0 ? hours + 'j ' : ''}${minutes > 0 ? minutes + 'm' : ''}`;
        pill.className = 'text-[10px] px-2 py-0.5 rounded-full font-medium bg-blue-500/15 text-blue-300 border border-blue-500/30 flex items-center gap-1 shrink-0';
      }
    } else if (!isUnlimited && totalMinutes === 0) {
      summaryText.textContent = 'Durasi kosong: Otomatis mode unlimited (24/7).';
      if (summaryIcon) summaryIcon.className = 'ti ti-info-circle text-amber-400 text-xs shrink-0';
      if (summaryNotice) summaryNotice.className = 'px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 flex items-center gap-2 overflow-hidden';
      if (pill) {
        pill.innerHTML = '<i class="ti ti-infinity text-xs"></i> Auto-Unlimited';
        pill.className = 'text-[10px] px-2 py-0.5 rounded-full font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0';
      }
    } else {
      summaryText.textContent = 'Mode Unlimited: Siaran berputar tanpa batas waktu.';
      if (summaryIcon) summaryIcon.className = 'ti ti-infinity text-emerald-400 text-xs shrink-0';
      if (summaryNotice) summaryNotice.className = 'px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-300 flex items-center gap-2 overflow-hidden';
      if (pill) {
        pill.innerHTML = '<i class="ti ti-infinity text-xs"></i> 24/7 Unlimited';
        pill.className = 'text-[10px] px-2 py-0.5 rounded-full font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 shrink-0';
      }
    }
  } else if (type === 'daily') {
    const rTime = document.getElementById('studioRecurringTime')?.value || '--:--';
    summaryText.textContent = 'Daily: Setiap ' + rTime + ' WIB' + (totalMinutes > 0 ? ' (' + (hours > 0 ? hours + 'j ' : '') + (minutes > 0 ? minutes + 'm' : '') + ')' : ' (Unlimited)') + '.';
    if (summaryIcon) summaryIcon.className = 'ti ti-calendar-repeat text-purple-400 text-xs shrink-0';
    if (summaryNotice) summaryNotice.className = 'px-3 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-300 flex items-center gap-2 overflow-hidden';
  } else if (type === 'weekly') {
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const selectedNames = (studioSelectedDays || []).slice().sort((a, b) => a - b).map(d => dayNames[d]).join(', ');
    const rTime = document.getElementById('studioRecurringTime')?.value || '--:--';
    summaryText.textContent = 'Weekly: [' + (selectedNames || 'Pilih Hari') + '] ' + rTime + ' WIB' + (totalMinutes > 0 ? ' (' + (hours > 0 ? hours + 'j ' : '') + (minutes > 0 ? minutes + 'm' : '') + ')' : ' (Unlimited)') + '.';
    if (summaryIcon) summaryIcon.className = 'ti ti-calendar-event text-purple-400 text-xs shrink-0';
    if (summaryNotice) summaryNotice.className = 'px-3 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-300 flex items-center gap-2 overflow-hidden';
  }
}
window.updateStudioDurationSummary = updateStudioDurationSummary;

function updateAutoStopBadge() {
  const toggle = document.getElementById('studioEnableAutoStopToggle');
  const badge = document.getElementById('autoStopBadge');
  if (!badge) return;

  if (toggle && toggle.checked) {
    badge.textContent = 'Auto-Stop Aktif (YouTube)';
    badge.className = 'text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded border border-amber-500/30 font-medium shrink-0';
  } else {
    badge.textContent = 'Proteksi Aktif (Anti Endlive)';
    badge.className = 'text-[9px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-500/30 font-medium shrink-0';
  }
}
window.updateAutoStopBadge = updateAutoStopBadge;

function syncEndTimeFromDuration() {
  const type = document.getElementById('studioScheduleType')?.value || 'once';
  if (type !== 'once') {
    updateStudioDurationSummary();
    return;
  }

  const startVal = document.getElementById('studioScheduleStartTime')?.value || document.getElementById('scheduledStartTime')?.value;
  const hours = parseInt(document.getElementById('studioStreamDurationHours')?.value || 0, 10) || 0;
  const minutes = parseInt(document.getElementById('studioStreamDurationMinutes')?.value || 0, 10) || 0;
  const totalMinutes = hours * 60 + minutes;
  const endInput = document.getElementById('studioScheduleEndTime');

  if (totalMinutes > 0) {
    const unlimitedToggle = document.getElementById('studioUnlimitedToggle');
    if (unlimitedToggle && unlimitedToggle.checked) {
      unlimitedToggle.checked = false;
      const customSection = document.getElementById('studioCustomDurationSection');
      if (customSection) customSection.classList.remove('hidden');
      const badge = document.getElementById('studioUnlimitedBadge');
      if (badge) {
        badge.textContent = 'Nonaktif (Durasi)';
        badge.className = 'text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-semibold';
      }
    }
  }

  if (endInput) {
    if (totalMinutes > 0 && startVal) {
      const startDate = parseWibDateTime(startVal);
      if (startDate && !isNaN(startDate.getTime())) {
        const endDate = new Date(startDate.getTime() + totalMinutes * 60 * 1000);
        endInput.value = formatDateTimeLocal(endDate);
      }
    } else if (totalMinutes === 0) {
      endInput.value = '';
    }
  }
  updateStudioDurationSummary();
}
window.syncEndTimeFromDuration = syncEndTimeFromDuration;

function syncDurationFromEndTimes() {
  const type = document.getElementById('studioScheduleType')?.value || 'once';
  if (type !== 'once') {
    updateStudioDurationSummary();
    return;
  }

  const startVal = document.getElementById('studioScheduleStartTime')?.value || document.getElementById('scheduledStartTime')?.value;
  const endVal = document.getElementById('studioScheduleEndTime')?.value;

  if (startVal && endVal) {
    const startDate = parseWibDateTime(startVal);
    const endDate = parseWibDateTime(endVal);
    if (startDate && endDate && !isNaN(startDate.getTime()) && !isNaN(endDate.getTime()) && endDate > startDate) {
      const diffMinutes = Math.round((endDate.getTime() - startDate.getTime()) / (60 * 1000));
      const hours = Math.floor(diffMinutes / 60);
      const minutes = diffMinutes % 60;
      const hInput = document.getElementById('studioStreamDurationHours');
      const mInput = document.getElementById('studioStreamDurationMinutes');
      if (hInput) hInput.value = hours > 0 ? hours : '';
      if (mInput) mInput.value = minutes > 0 ? minutes : '';
    }
  }
  updateStudioDurationSummary();
}
window.syncDurationFromEndTimes = syncDurationFromEndTimes;

function setStudioScheduleType(type) {
  const hiddenInput = document.getElementById('studioScheduleType');
  if (hiddenInput) hiddenInput.value = type;

  const onceBtn = document.getElementById('studioScheduleTypeOnce');
  const dailyBtn = document.getElementById('studioScheduleTypeDaily');
  const weeklyBtn = document.getElementById('studioScheduleTypeWeekly');

  const onceSection = document.getElementById('studioOnceScheduleSettings');
  const recurringSection = document.getElementById('studioRecurringScheduleSettings');
  const weeklyDays = document.getElementById('studioWeeklyDaysSelector');

  const baseClass = 'py-2 px-1 text-center rounded-lg border transition-all flex flex-col items-center justify-center min-h-[50px]';
  const inactiveClass = `${baseClass} border-gray-600 bg-dark-700 text-gray-300 hover:border-primary`;
  const activeClass = `${baseClass} border-primary bg-primary text-white shadow-sm`;

  // Reset button styles
  [onceBtn, dailyBtn, weeklyBtn].forEach(b => {
    if (b) {
      b.className = inactiveClass;
    }
  });

  // Sync recurring enabled toggle based on schedule type
  const studioRecurringToggle = document.getElementById('studioRecurringEnabled');
  if (studioRecurringToggle) {
    studioRecurringToggle.checked = (type === 'daily' || type === 'weekly');
  }

  if (type === 'once') {
    if (onceBtn) onceBtn.className = activeClass;
    if (onceSection) onceSection.classList.remove('hidden');
    if (recurringSection) recurringSection.classList.add('hidden');

    // Sync times for once
    const scheduledInput = document.getElementById('scheduledStartTime');
    const sStart = document.getElementById('studioScheduleStartTime');
    if (sStart && scheduledInput) {
      if (scheduledInput.value) {
        sStart.value = scheduledInput.value;
      } else if (sStart.value) {
        scheduledInput.value = sStart.value;
      }
    }
    syncEndTimeFromDuration();
  } else if (type === 'daily') {
    if (dailyBtn) dailyBtn.className = activeClass;
    if (onceSection) onceSection.classList.add('hidden');
    if (recurringSection) recurringSection.classList.remove('hidden');
    if (weeklyDays) weeklyDays.classList.add('hidden');

    // Reset once end time when switching to recurring
    const sEnd = document.getElementById('studioScheduleEndTime');
    if (sEnd) sEnd.value = '';
    syncStudioRecurringToScheduledStartTime();
  } else if (type === 'weekly') {
    if (weeklyBtn) weeklyBtn.className = activeClass;
    if (onceSection) onceSection.classList.add('hidden');
    if (recurringSection) recurringSection.classList.remove('hidden');
    if (weeklyDays) weeklyDays.classList.remove('hidden');

    // Reset once end time when switching to recurring
    const sEnd = document.getElementById('studioScheduleEndTime');
    if (sEnd) sEnd.value = '';
    syncStudioRecurringToScheduledStartTime();
  }
  updateStudioDurationSummary();
}

let studioSelectedDays = [];
function toggleStudioDay(dayIndex) {
  const idx = studioSelectedDays.indexOf(dayIndex);
  const btn = document.querySelector(`[data-studio-day="${dayIndex}"]`);

  if (idx > -1) {
    studioSelectedDays.splice(idx, 1);
    if (btn) {
      btn.classList.remove('border-primary', 'bg-primary', 'text-white');
      btn.classList.add('border-gray-600', 'bg-dark-700', 'text-gray-300');
    }
  } else {
    studioSelectedDays.push(dayIndex);
    if (btn) {
      btn.classList.remove('border-gray-600', 'bg-dark-700', 'text-gray-300');
      btn.classList.add('border-primary', 'bg-primary', 'text-white');
    }
  }

  const daysInput = document.getElementById('studioScheduleDays');
  if (daysInput) daysInput.value = JSON.stringify(studioSelectedDays);
  syncStudioRecurringToScheduledStartTime();
  updateStudioDurationSummary();
}

// Sync listeners for studio schedule inputs
(() => {
  const initScheduleSyncListeners = () => {
    const rTimeInput = document.getElementById('studioRecurringTime');
    if (rTimeInput) {
      rTimeInput.addEventListener('input', () => { syncStudioRecurringToScheduledStartTime(); updateStudioDurationSummary(); });
      rTimeInput.addEventListener('change', () => { syncStudioRecurringToScheduledStartTime(); updateStudioDurationSummary(); });
    }

    const studioStart = document.getElementById('studioScheduleStartTime');
    const scheduledInput = document.getElementById('scheduledStartTime');
    if (studioStart && scheduledInput) {
      studioStart.addEventListener('input', () => {
        const type = document.getElementById('studioScheduleType')?.value || 'once';
        if (type === 'once' && studioStart.value) scheduledInput.value = studioStart.value;
        syncEndTimeFromDuration();
      });
      studioStart.addEventListener('change', () => {
        const type = document.getElementById('studioScheduleType')?.value || 'once';
        if (type === 'once' && studioStart.value) scheduledInput.value = studioStart.value;
        syncEndTimeFromDuration();
      });
      scheduledInput.addEventListener('input', () => {
        const type = document.getElementById('studioScheduleType')?.value || 'once';
        if (type === 'once' && scheduledInput.value) studioStart.value = scheduledInput.value;
        syncEndTimeFromDuration();
      });
      scheduledInput.addEventListener('change', () => {
        const type = document.getElementById('studioScheduleType')?.value || 'once';
        if (type === 'once' && scheduledInput.value) studioStart.value = scheduledInput.value;
        syncEndTimeFromDuration();
      });
    }

    const hoursInput = document.getElementById('studioStreamDurationHours');
    const minutesInput = document.getElementById('studioStreamDurationMinutes');
    if (hoursInput) {
      hoursInput.addEventListener('input', syncEndTimeFromDuration);
      hoursInput.addEventListener('change', syncEndTimeFromDuration);
    }
    if (minutesInput) {
      minutesInput.addEventListener('input', syncEndTimeFromDuration);
      minutesInput.addEventListener('change', syncEndTimeFromDuration);
    }

    const endInput = document.getElementById('studioScheduleEndTime');
    if (endInput) {
      endInput.addEventListener('input', syncDurationFromEndTimes);
      endInput.addEventListener('change', syncDurationFromEndTimes);
    }

    const autoStopToggle = document.getElementById('studioEnableAutoStopToggle');
    if (autoStopToggle) {
      autoStopToggle.addEventListener('change', updateAutoStopBadge);
    }

    const loopToggle = document.getElementById('studioLoopVideoToggle');
    if (loopToggle) {
      loopToggle.addEventListener('change', updateStudioDurationSummary);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initScheduleSyncListeners);
  } else {
    initScheduleSyncListeners();
  }
})();

// Trigger start immediately
function submitBroadcastAndStartNow() {
  const form = document.getElementById('createBroadcastForm');
  if (!form) return;

  // Validation: Ensure a video is selected before starting live
  const videoInput = document.getElementById('studioSelectedVideoId');
  if (!videoInput || !videoInput.value) {
    if (typeof showToast === 'function') {
      showToast('Pilih video dari galeri terlebih dahulu untuk mulai live!', 'warning');
    }
    const videoBtn = document.getElementById('studioSelectedVideo')?.closest('button');
    if (videoBtn) videoBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // Set scheduledStartTime to 1 minute ahead for immediate live start (safe from YouTube past-time rejection while going live instantly)
  const defaultDate = new Date(Date.now() + 60 * 1000);
  const defaultDateStr = typeof formatDateTimeLocal === 'function' ? formatDateTimeLocal(defaultDate) : defaultDate.toISOString().slice(0, 16);

  const scheduledInput = document.getElementById('scheduledStartTime');
  if (scheduledInput) {
    scheduledInput.removeAttribute('min');
    scheduledInput.value = defaultDateStr;
  }

  const studioStart = document.getElementById('studioScheduleStartTime');
  if (studioStart) {
    studioStart.removeAttribute('min');
    studioStart.value = defaultDateStr;
  }

  form.dataset.startImmediately = 'true';
  form.requestSubmit();
}

// Open Studio Modal for Editing Existing Stream
window.openEditStudioModal = function (stream) {
  openCreateBroadcastModal();

  const form = document.getElementById('createBroadcastForm');
  if (!form) return;

  form.dataset.editingStreamId = stream.id;
  form.dataset.editingBroadcastId = stream.youtube_broadcast_id || '';

  // Update modal title
  const modalHeader = document.querySelector('#createBroadcastModal h3');
  if (modalHeader) {
    modalHeader.textContent = 'Edit Live Stream (YouTube Studio)';
  }
  const modalSubtitle = document.querySelector('#createBroadcastModal p.text-xs.text-gray-400');
  if (modalSubtitle) {
    modalSubtitle.textContent = 'Perbarui Pengaturan Siaran & Mesin Live YouTube';
  }

  // Update button texts
  const createBtn = document.getElementById('createBroadcastBtn');
  if (createBtn) {
    createBtn.innerHTML = '<i class="ti ti-check text-sm sm:text-base"></i><span>Simpan</span>';
  }
  const startNowBtn = document.getElementById('createAndStartBroadcastBtn');
  if (startNowBtn) {
    startNowBtn.innerHTML = '<i class="ti ti-player-play text-sm sm:text-base"></i><span>Simpan & Live</span>';
  }

  // Account selector
  if (stream.youtube_account_id) {
    const accountSelect = document.getElementById('accountSelect');
    if (accountSelect) {
      accountSelect.value = stream.youtube_account_id;
      if (typeof fetchStreams === 'function') fetchStreams(stream.youtube_account_id);
    }
  }

  // Title & Description
  const titleInput = document.getElementById('broadcastTitle');
  if (titleInput) titleInput.value = stream.title || '';

  const descInput = document.getElementById('broadcastDescription');
  if (descInput) descInput.value = stream.description || '';

  const startTimeInput = document.getElementById('scheduledStartTime');
  if (startTimeInput) {
    startTimeInput.value = stream.schedule_time ? formatDateTimeLocal(stream.schedule_time) : (stream.schedule_start_time ? formatDateTimeLocal(stream.schedule_start_time) : '');
  }

  // Stream Key
  if (stream.stream_key) {
    const streamKeySelect = document.getElementById('streamKeySelect');
    if (streamKeySelect) {
      let found = false;
      for (let i = 0; i < streamKeySelect.options.length; i++) {
        if (streamKeySelect.options[i].value === stream.stream_key || streamKeySelect.options[i].text.includes(stream.stream_key)) {
          streamKeySelect.selectedIndex = i;
          found = true;
          break;
        }
      }
      if (!found) {
        const opt = document.createElement('option');
        opt.value = stream.stream_key;
        opt.textContent = `🔑 Stream Key (${stream.stream_key.substring(0, 8)}...)`;
        opt.selected = true;
        streamKeySelect.appendChild(opt);
      }
    }
  }

  // Video Selector
  if (stream.video_id) {
    const isPlaylist = stream.video_type === 'playlist';
    const folderPrefix = stream.video_folder ? `[${stream.video_folder}] ` : '';
    const videoLabel = document.getElementById('studioSelectedVideo');
    const videoInput = document.getElementById('studioSelectedVideoId');
    const icon = document.getElementById('studioVideoIcon');

    if (videoLabel) videoLabel.textContent = isPlaylist ? `[Playlist] ${stream.video_title}` : `${folderPrefix}${stream.video_title || 'Video Terpilih'}`;
    if (videoInput) videoInput.value = stream.video_id;
    if (icon) icon.className = isPlaylist ? 'ti ti-playlist text-blue-400' : 'ti ti-movie text-primary';
  }

  // Audio Selector
  if (stream.audio_id) {
    const audioLabel = document.getElementById('studioSelectedAudio');
    const audioInput = document.getElementById('studioSelectedAudioId');
    const clearBtn = document.getElementById('studioClearAudioBtn');
    if (audioLabel) audioLabel.textContent = stream.audio_title || 'Audio Pengganti';
    if (audioInput) audioInput.value = stream.audio_id;
    if (clearBtn) clearBtn.classList.remove('hidden');
  } else {
    clearStudioAudioSelection();
  }

  // Duration & Loop
  const totalMin = stream.stream_duration_minutes || 0;
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  const hoursInput = document.getElementById('studioStreamDurationHours');
  const minutesInput = document.getElementById('studioStreamDurationMinutes');
  const loopToggle = document.getElementById('studioLoopVideoToggle');

  if (totalMin > 0) {
    if (typeof toggleStudioUnlimitedMode === 'function') toggleStudioUnlimitedMode(false);
    if (hoursInput) hoursInput.value = hours > 0 ? hours : '';
    if (minutesInput) minutesInput.value = minutes > 0 ? minutes : '';
  } else {
    if (typeof toggleStudioUnlimitedMode === 'function') toggleStudioUnlimitedMode(true);
    if (hoursInput) hoursInput.value = '';
    if (minutesInput) minutesInput.value = '';
  }
  if (loopToggle) loopToggle.checked = stream.loop_video !== false;

  // Schedule Type
  setStudioScheduleType(stream.schedule_type || 'once');
  if (stream.schedule_type === 'once') {
    const sStart = document.getElementById('studioScheduleStartTime');
    const sEnd = document.getElementById('studioScheduleEndTime');
    if (sStart && stream.schedule_time) sStart.value = formatDateTimeLocal(stream.schedule_time);
    if (sEnd && stream.end_time) sEnd.value = formatDateTimeLocal(stream.end_time);
  } else {
    const rTime = document.getElementById('studioRecurringTime');
    const rEnabled = document.getElementById('studioRecurringEnabled');
    if (rTime) rTime.value = stream.recurring_time || '';
    if (rEnabled) rEnabled.checked = stream.recurring_enabled !== false;

    if (stream.schedule_type === 'weekly' && stream.schedule_days) {
      try {
        studioSelectedDays = typeof stream.schedule_days === 'string' ? JSON.parse(stream.schedule_days) : stream.schedule_days;
      } catch (e) { studioSelectedDays = []; }
      document.querySelectorAll('.studio-day-btn').forEach(btn => {
        const d = parseInt(btn.getAttribute('data-studio-day'));
        if (studioSelectedDays.includes(d)) {
          btn.classList.remove('border-gray-600', 'bg-dark-700', 'text-gray-300');
          btn.classList.add('border-primary', 'bg-primary', 'text-white');
        } else {
          btn.classList.remove('border-primary', 'bg-primary', 'text-white');
          btn.classList.add('border-gray-600', 'bg-dark-700', 'text-gray-300');
        }
      });
      const daysInput = document.getElementById('studioScheduleDays');
      if (daysInput) daysInput.value = JSON.stringify(studioSelectedDays);
    } else {
      studioSelectedDays = [];
      const daysInput = document.getElementById('studioScheduleDays');
      if (daysInput) daysInput.value = '[]';
      document.querySelectorAll('.studio-day-btn').forEach(btn => {
        btn.classList.remove('border-primary', 'bg-primary', 'text-white');
        btn.classList.add('border-gray-600', 'bg-dark-700', 'text-gray-300');
      });
    }
  }

  // Dual Stream Toggle (YouTube Feature On/Off)
  const dualToggle = document.getElementById('dualStreamToggle');
  const hasDualStream = !!(stream.dual_stream && stream.dual_stream !== 0 && stream.dual_stream !== '0') || !!(stream.dualStream && stream.dualStream !== 0 && stream.dualStream !== '0');
  if (dualToggle) {
    dualToggle.checked = hasDualStream;
    dualToggle.value = hasDualStream ? 'true' : 'false';
  }

  // AI USE / Altered Content Toggle
  const alteredToggle = document.getElementById('alteredContentToggle');
  const hasAltered = !!(stream.altered_content && stream.altered_content !== 0 && stream.altered_content !== '0') || !!(stream.alteredContent && stream.alteredContent !== 0 && stream.alteredContent !== '0');
  if (alteredToggle) {
    alteredToggle.checked = hasAltered;
    alteredToggle.value = hasAltered ? 'true' : 'false';
  }

  // Enable DVR Toggle (Default OFF / false)
  const dvrToggle = document.getElementById('enableDvrToggle');
  if (dvrToggle) {
    const hasDvr = stream.enable_dvr !== undefined
      ? (stream.enable_dvr === 1 || stream.enable_dvr === true || stream.enable_dvr === '1' || stream.enable_dvr === 'true')
      : (stream.enableDvr !== undefined
        ? (stream.enableDvr === 1 || stream.enableDvr === true || stream.enableDvr === '1' || stream.enableDvr === 'true')
        : false);
    dvrToggle.checked = hasDvr;
    dvrToggle.value = hasDvr ? 'true' : 'false';
  }

  // Unlist Replay on End Toggle
  const unlistToggle = document.getElementById('unlistReplayOnEnd');
  if (unlistToggle) {
    const hasUnlist = stream.unlist_replay_on_end !== undefined
      ? (stream.unlist_replay_on_end === 1 || stream.unlist_replay_on_end === true || stream.unlist_replay_on_end === '1' || stream.unlist_replay_on_end === 'true')
      : (stream.unlistReplayOnEnd !== undefined
        ? (stream.unlistReplayOnEnd === 1 || stream.unlistReplayOnEnd === true || stream.unlistReplayOnEnd === '1' || stream.unlistReplayOnEnd === 'true')
        : true);
    unlistToggle.checked = hasUnlist;
    unlistToggle.value = hasUnlist ? 'true' : 'false';
  }

  // Tags
  if (stream.tags) {
    loadTagsIntoStudio(stream.tags);
  } else {
    currentTags = [];
    renderTags();
  }

  // Auto-Stop YouTube Protection Toggle
  const autoStopToggle = document.getElementById('studioEnableAutoStopToggle');
  if (autoStopToggle) {
    const isAutoStop = !!(stream.enable_auto_stop || stream.enableAutoStop);
    autoStopToggle.checked = isAutoStop;
  }
  if (typeof updateAutoStopBadge === 'function') updateAutoStopBadge();
  if (typeof updateStudioDurationSummary === 'function') updateStudioDurationSummary();
};

function closeCreateBroadcastModal() {
  document.querySelectorAll('#createBroadcastModal').forEach(modal => {
    modal.classList.add('hidden');
    modal.style.setProperty('display', 'none', 'important');
  });

  const form = document.getElementById('createBroadcastForm');
  if (form) {
    delete form.dataset.startImmediately;
    delete form.dataset.editingStreamId;
    delete form.dataset.editingBroadcastId;
    delete form.dataset.skipDefaults;
    delete form.dataset.isReusing;
    delete form.dataset.isTemplate;
    form.reset();
  }

  // Restore default titles
  const modalHeader = document.querySelector('#createBroadcastModal h3');
  if (modalHeader) modalHeader.textContent = 'YouTube Live';
  const modalSubtitle = document.querySelector('#createBroadcastModal p.text-xs.text-gray-400');
  if (modalSubtitle) modalSubtitle.textContent = 'Buat Broadcast Live';

  const createBtn = document.getElementById('createBroadcastBtn');
  if (createBtn) {
    createBtn.innerHTML = '<i class="ti ti-calendar-event text-sm sm:text-base"></i><span>Jadwal Live</span>';
    createBtn.disabled = false;
  }
  const startNowBtn = document.getElementById('createAndStartBroadcastBtn');
  if (startNowBtn) {
    startNowBtn.innerHTML = '<i class="ti ti-broadcast text-sm sm:text-base"></i><span>Mulai Live</span>';
    startNowBtn.disabled = false;
  }

  const thumbnailPreview = document.getElementById('thumbnailPreview');
  if (thumbnailPreview) thumbnailPreview.innerHTML = '<i class="ti ti-photo text-gray-500 text-2xl"></i>';

  const selectedThumbnailPath = document.getElementById('selectedThumbnailPath');
  if (selectedThumbnailPath) selectedThumbnailPath.value = '';

  currentThumbnailFolder = null;
  const folderInput = document.getElementById('currentThumbnailFolder');
  if (folderInput) folderInput.value = '';

  window.createSelectedThumbnailIndex = null;
  window.createSelectedThumbnailPath = null;

  const pinnedInput = document.getElementById('pinnedThumbnail');
  if (pinnedInput) pinnedInput.value = '';
  const pinnedIndicator = document.getElementById('pinnedThumbnailIndicator');
  if (pinnedIndicator) pinnedIndicator.classList.add('hidden');

  const mappingInput = document.getElementById('streamKeyFolderMapping');
  if (mappingInput) mappingInput.value = '';

  const sequentialRadio = document.querySelector('input[name="thumbnailMode"][value="sequential"]');
  if (sequentialRadio) sequentialRadio.checked = true;

  document.querySelectorAll('.thumbnail-item').forEach(item => {
    item.classList.remove('border-primary', 'border-red-500', 'border-green-500', 'ring-2', 'ring-primary/50', 'ring-green-500/50');
    item.classList.add('border-transparent');
  });

  currentTags = [];
  renderTags();
  hideAutoFillIndicators();

  // Reset Studio Media & Schedule cleanly
  clearStudioAudioSelection();
  const videoLabel = document.getElementById('studioSelectedVideo');
  const videoInput = document.getElementById('studioSelectedVideoId');
  if (videoLabel) videoLabel.textContent = 'Pilih video untuk di-stream...';
  if (videoInput) videoInput.value = '';

  // Clean reset of schedule days
  studioSelectedDays = [];
  const daysInput = document.getElementById('studioScheduleDays');
  if (daysInput) daysInput.value = '[]';
  document.querySelectorAll('.studio-day-btn').forEach(btn => {
    btn.classList.remove('border-primary', 'bg-primary', 'text-white');
    btn.classList.add('border-gray-600', 'bg-dark-700', 'text-gray-300');
  });

  const hoursInput = document.getElementById('studioStreamDurationHours');
  const minutesInput = document.getElementById('studioStreamDurationMinutes');
  if (hoursInput) hoursInput.value = '';
  if (minutesInput) minutesInput.value = '';
  const loopToggle = document.getElementById('studioLoopVideoToggle');
  if (loopToggle) loopToggle.checked = true;
  if (typeof toggleStudioUnlimitedMode === 'function') toggleStudioUnlimitedMode(true);

  const scheduledInput = document.getElementById('scheduledStartTime');
  if (scheduledInput) scheduledInput.value = '';

  const sStart = document.getElementById('studioScheduleStartTime');
  const sEnd = document.getElementById('studioScheduleEndTime');
  if (sStart) sStart.value = '';
  if (sEnd) sEnd.value = '';

  const rTime = document.getElementById('studioRecurringTime');
  const rEnabled = document.getElementById('studioRecurringEnabled');
  if (rTime) rTime.value = '';
  if (rEnabled) rEnabled.checked = true;

  // Reset Dual Stream & Altered Content
  const dualToggle = document.getElementById('dualStreamToggle');
  if (dualToggle) dualToggle.checked = false;

  const alteredToggle = document.getElementById('alteredContentToggle');
  if (alteredToggle) alteredToggle.checked = false;

  const dvrToggle = document.getElementById('enableDvrToggle');
  if (dvrToggle) {
    dvrToggle.checked = false;
    dvrToggle.value = 'false';
  }

  const autoStopToggle = document.getElementById('studioEnableAutoStopToggle');
  if (autoStopToggle) autoStopToggle.checked = false;
  if (typeof updateAutoStopBadge === 'function') updateAutoStopBadge();

  setStudioScheduleType('once');
  if (typeof updateStudioDurationSummary === 'function') updateStudioDurationSummary();
}
window.closeCreateBroadcastModal = closeCreateBroadcastModal;

// Create / Update Broadcast Form Handler
const createBroadcastForm = document.getElementById('createBroadcastForm');
if (createBroadcastForm) {
  createBroadcastForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Prevent double submission from rapid clicks or multiple events
    if (createBroadcastForm.dataset.submitting === 'true') {
      console.warn('[CreateBroadcast] Form submission already in progress, skipping duplicate');
      return;
    }
    createBroadcastForm.dataset.submitting = 'true';

    const isEditing = !!createBroadcastForm.dataset.editingStreamId;
    const editingStreamId = createBroadcastForm.dataset.editingStreamId;
    const editingBroadcastId = createBroadcastForm.dataset.editingBroadcastId;

    const createBtn = document.getElementById('createBroadcastBtn');
    const startNowBtn = document.getElementById('createAndStartBroadcastBtn');
    const isStartNow = createBroadcastForm.dataset.startImmediately === 'true';

    const activeBtn = isStartNow ? startNowBtn : createBtn;
    const otherBtn = isStartNow ? createBtn : startNowBtn;
    const originalText = activeBtn ? activeBtn.innerHTML : '';
    if (activeBtn) {
      activeBtn.innerHTML = isStartNow
        ? '<i class="ti ti-loader animate-spin mr-1"></i> Menyiapkan Siaran Live...'
        : '<i class="ti ti-loader animate-spin mr-1"></i> Menyimpan Broadcast...';
      activeBtn.disabled = true;
    }
    if (otherBtn) {
      otherBtn.disabled = true;
    }

    const scheduleType = document.getElementById('studioScheduleType')?.value || 'once';
    const recurringTime = document.getElementById('studioRecurringTime')?.value || '';

    // Validate recurring schedule fields when not starting immediately
    if (!isStartNow) {
      if (scheduleType === 'daily') {
        if (!recurringTime) {
          showToast('Silakan tentukan Jam Siaran (WIB) untuk jadwal Setiap Hari!', 'warning');
          document.getElementById('studioRecurringTime')?.focus();
          if (activeBtn) { activeBtn.innerHTML = originalText; activeBtn.disabled = false; }
          if (otherBtn) { otherBtn.disabled = false; }
          delete createBroadcastForm.dataset.startImmediately;
          delete createBroadcastForm.dataset.submitting;
          return;
        }
      } else if (scheduleType === 'weekly') {
        if (!recurringTime) {
          showToast('Silakan tentukan Jam Siaran (WIB) untuk jadwal Mingguan!', 'warning');
          document.getElementById('studioRecurringTime')?.focus();
          if (activeBtn) { activeBtn.innerHTML = originalText; activeBtn.disabled = false; }
          if (otherBtn) { otherBtn.disabled = false; }
          delete createBroadcastForm.dataset.startImmediately;
          delete createBroadcastForm.dataset.submitting;
          return;
        }
        if (!studioSelectedDays || studioSelectedDays.length === 0) {
          showToast('Silakan pilih minimal satu hari siaran untuk jadwal Mingguan!', 'warning');
          const daysSelector = document.getElementById('studioWeeklyDaysSelector');
          if (daysSelector) daysSelector.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (activeBtn) { activeBtn.innerHTML = originalText; activeBtn.disabled = false; }
          if (otherBtn) { otherBtn.disabled = false; }
          delete createBroadcastForm.dataset.startImmediately;
          delete createBroadcastForm.dataset.submitting;
          return;
        }
      }
    }

    try {
      if (isEditing && editingStreamId) {
        // UPDATE EXISTING STREAM
        let finalScheduleStartTime = document.getElementById('studioScheduleStartTime')?.value || '';
        if (scheduleType === 'once' && !finalScheduleStartTime) {
          finalScheduleStartTime = document.getElementById('scheduledStartTime')?.value || '';
        }

        const isUnlimited = document.getElementById('studioUnlimitedToggle')?.checked ?? true;
        const durationHours = isUnlimited ? '0' : (document.getElementById('studioStreamDurationHours')?.value || '0');
        const durationMinutes = isUnlimited ? '0' : (document.getElementById('studioStreamDurationMinutes')?.value || '0');
        const loopVideo = isUnlimited ? 'true' : (document.getElementById('studioLoopVideoToggle')?.checked ? 'true' : 'false');
        const scheduleEndTime = (scheduleType === 'once' && !isUnlimited) ? (document.getElementById('studioScheduleEndTime')?.value || '') : '';
        const isAutoStop = document.getElementById('studioEnableAutoStopToggle')?.checked ? 'true' : 'false';

        const updatePayload = {
          streamTitle: document.getElementById('broadcastTitle').value,
          description: document.getElementById('broadcastDescription').value,
          videoId: document.getElementById('studioSelectedVideoId')?.value || null,
          audioId: document.getElementById('studioSelectedAudioId')?.value || null,
          isUnlimited: isUnlimited ? 'true' : 'false',
          streamDurationHours: durationHours,
          streamDurationMinutes: durationMinutes,
          loopVideo: loopVideo,
          scheduleType: scheduleType,
          scheduleStartTime: finalScheduleStartTime,
          scheduleEndTime: scheduleEndTime,
          enableAutoStop: isUnlimited ? 'false' : isAutoStop,
          enable_auto_stop: !isUnlimited && isAutoStop === 'true',
          recurringTime: recurringTime,
          scheduleDays: document.getElementById('studioScheduleDays')?.value || '[]',
          recurringEnabled: document.getElementById('studioRecurringEnabled')?.checked ? 'true' : 'false',
          streamKey: document.getElementById('streamKeySelect')?.selectedOptions?.[0]?.dataset?.streamKey || document.getElementById('streamKeySelect')?.value || '',
          dual_stream: document.getElementById('dualStreamToggle')?.checked ? 1 : 0,
          dualStream: document.getElementById('dualStreamToggle')?.checked ? 1 : 0,
          altered_content: document.getElementById('alteredContentToggle')?.checked ? 1 : 0,
          alteredContent: document.getElementById('alteredContentToggle')?.checked ? 1 : 0,
          enable_dvr: document.getElementById('enableDvrToggle')?.checked ? 1 : 0,
          enableDvr: document.getElementById('enableDvrToggle')?.checked ? 1 : 0,
          unlist_replay_on_end: document.getElementById('unlistReplayOnEnd')?.checked !== false,
          unlistReplayOnEnd: document.getElementById('unlistReplayOnEnd')?.checked !== false,
          tags: currentTags.length > 0 ? JSON.stringify(currentTags) : null
        };

        const res = await fetch(`/api/streams/${editingStreamId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': getCsrfToken()
          },
          body: JSON.stringify(updatePayload)
        });

        const data = await res.json();
        if (data.success) {
          // If broadcast is linked to YouTube, also sync broadcast metadata directly
          const editingBroadcastId = form.dataset.editingBroadcastId;
          if (editingBroadcastId) {
            try {
              const accountSelect = document.getElementById('accountSelect');
              const accountId = accountSelect?.value || '';
              let bUrl = `/api/youtube/broadcasts/${editingBroadcastId}`;
              if (accountId) bUrl += `?accountId=${accountId}`;
              await fetch(bUrl, {
                method: 'PUT',
                headers: {
                  'Content-Type': 'application/json',
                  'X-CSRF-Token': getCsrfToken()
                },
                body: JSON.stringify({
                  title: updatePayload.streamTitle,
                  description: updatePayload.description,
                  scheduledStartTime: finalScheduleStartTime,
                  dualStream: updatePayload.dual_stream,
                  alteredContent: updatePayload.altered_content,
                  enableDvr: updatePayload.enable_dvr,
                  unlistReplayOnEnd: updatePayload.unlist_replay_on_end,
                  tags: currentTags
                })
              });
            } catch (syncErr) {
              console.warn('[EditStudio] Error syncing broadcast to YouTube:', syncErr);
            }
          }
          // CRITICAL: Clear broadcasts cache to force refresh from server
          broadcastsCache.data = null;
          broadcastsCache.timestamp = null;

          // If start immediately requested
          if (isStartNow) {
            try {
              await fetch(`/api/streams/${editingStreamId}/start`, {
                method: 'POST',
                headers: { 'X-CSRF-Token': getCsrfToken() }
              });
            } catch (startErr) {
              console.warn('Error starting stream immediately:', startErr);
            }
          }
          showToast('✓ Pengaturan siaran berhasil diperbarui!');
          closeCreateBroadcastModal();
          if (typeof window.refreshStudioAndControlRoom === 'function') {
            window.refreshStudioAndControlRoom();
          } else {
            if (typeof window.loadStreams === 'function') window.loadStreams();
            if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
          }
        } else {
          showToast(data.error || 'Gagal memperbarui stream', 'error');
        }
        return;
      }

      // CREATE NEW BROADCAST FLOW
      const formData = new FormData();

      const accountSelect = document.getElementById('accountSelect');
      if (accountSelect && accountSelect.value) {
        formData.append('accountId', accountSelect.value);
      }

      formData.append('title', document.getElementById('broadcastTitle').value);
      formData.append('description', document.getElementById('broadcastDescription').value);

      // Determine proper scheduledStartTime for YouTube broadcast
      if (scheduleType === 'daily' || scheduleType === 'weekly') {
        if (typeof syncStudioRecurringToScheduledStartTime === 'function') {
          syncStudioRecurringToScheduledStartTime();
        }
      }
      let topStartTime = document.getElementById('scheduledStartTime')?.value || '';
      let studioStartTime = document.getElementById('studioScheduleStartTime')?.value || '';
      if (scheduleType === 'once' && studioStartTime) {
        topStartTime = studioStartTime;
      } else if (scheduleType !== 'once' && !topStartTime && studioStartTime) {
        topStartTime = studioStartTime;
      }
      formData.append('scheduledStartTime', topStartTime);
      formData.append('privacyStatus', document.getElementById('privacyStatus').value);

      const streamKeySelectEl = document.getElementById('streamKeySelect');
      const streamId = streamKeySelectEl ? streamKeySelectEl.value : '';
      if (streamId) {
        formData.append('streamId', streamId);
        const selectedOpt = streamKeySelectEl.selectedOptions ? streamKeySelectEl.selectedOptions[0] : null;
        const streamKeyVal = selectedOpt?.dataset?.streamKey;
        if (streamKeyVal) {
          formData.append('streamKey', streamKeyVal);
        }
      }

      // Video and Audio inputs
      const videoId = document.getElementById('studioSelectedVideoId')?.value;
      const audioId = document.getElementById('studioSelectedAudioId')?.value;
      if (videoId) formData.append('videoId', videoId);
      if (audioId) formData.append('audioId', audioId);

      // Title Folder input
      const titleFolderId = document.getElementById('broadcastTitleFolder')?.value;
      if (titleFolderId) formData.append('titleFolderId', titleFolderId);

      // Duration and Schedule fields
      const isUnlimited = document.getElementById('studioUnlimitedToggle')?.checked ?? true;
      const durationHours = isUnlimited ? '0' : (document.getElementById('studioStreamDurationHours')?.value || '0');
      const durationMinutes = isUnlimited ? '0' : (document.getElementById('studioStreamDurationMinutes')?.value || '0');
      const loopVideo = isUnlimited ? 'true' : (document.getElementById('studioLoopVideoToggle')?.checked ? 'true' : 'false');
      const scheduleEndTime = (scheduleType === 'once' && !isUnlimited) ? (document.getElementById('studioScheduleEndTime')?.value || '') : '';
      const scheduleDays = document.getElementById('studioScheduleDays')?.value || '[]';
      const recurringEnabled = (scheduleType === 'daily' || scheduleType === 'weekly') && document.getElementById('studioRecurringEnabled')?.checked ? 'true' : 'false';

      formData.append('isUnlimited', isUnlimited ? 'true' : 'false');
      formData.append('streamDurationHours', durationHours);
      formData.append('streamDurationMinutes', durationMinutes);
      formData.append('loopVideo', loopVideo);
      formData.append('scheduleType', scheduleType);
      formData.append('scheduleStartTime', studioStartTime || topStartTime);
      formData.append('scheduleEndTime', scheduleEndTime);
      formData.append('recurringTime', recurringTime);
      formData.append('scheduleDays', scheduleDays);
      formData.append('recurringEnabled', recurringEnabled);
      formData.append('startImmediately', isStartNow ? 'true' : 'false');

      // Tags & Category
      if (currentTags.length > 0) {
        formData.append('tags', JSON.stringify(currentTags));
      }
      const categoryId = document.getElementById('categoryId')?.value;
      formData.append('categoryId', categoryId || '22');

      // Dual Stream (On/Off - Fitur Dual Stream YouTube)
      const isDualStream = !!document.getElementById('dualStreamToggle')?.checked;
      formData.append('dualStream', isDualStream ? 'true' : 'false');

      // AI USE / Altered Content (On/Off)
      const isAlteredContent = !!document.getElementById('alteredContentToggle')?.checked;
      formData.append('alteredContent', isAlteredContent ? 'true' : 'false');

      // Enable DVR (On/Off - Default False)
      const isEnableDvr = !!document.getElementById('enableDvrToggle')?.checked;
      formData.append('enableDvr', isEnableDvr ? 'true' : 'false');

      const isAutoStop = document.getElementById('studioEnableAutoStopToggle')?.checked ? 'true' : 'false';
      formData.append('enableAutoStart', 'true');
      formData.append('enableAutoStop', isAutoStop);
      formData.append('enable_auto_stop', isAutoStop);
      formData.append('unlistReplayOnEnd', document.getElementById('unlistReplayOnEnd')?.checked ? 'true' : 'false');

      // Thumbnail
      const thumbnailMode = document.querySelector('input[name="thumbnailMode"]:checked')?.value || 'sequential';
      const thumbnailPath = (document.getElementById('selectedThumbnailPath')?.value || window.createSelectedThumbnailPath || '').trim();
      const pinnedThumbnail = (document.getElementById('pinnedThumbnail')?.value || '').trim();

      formData.append('thumbnailMode', thumbnailMode);
      if (thumbnailMode === 'pinned' && (pinnedThumbnail || thumbnailPath)) {
        const finalPinned = pinnedThumbnail || thumbnailPath;
        formData.append('thumbnailPath', finalPinned);
        formData.append('pinnedThumbnail', finalPinned);
        formData.append('isCustomThumbnail', 'true');
        formData.append('isPinnedThumbnail', 'true');
      } else {
        if (thumbnailPath) {
          formData.append('thumbnailPath', thumbnailPath);
          formData.append('isCustomThumbnail', 'true');
        }
        if (window.createSelectedThumbnailIndex !== null && window.createSelectedThumbnailIndex !== undefined) {
          formData.append('thumbnailIndex', String(window.createSelectedThumbnailIndex));
        }
        if (pinnedThumbnail) {
          formData.append('pinnedThumbnail', pinnedThumbnail);
        }
      }
      formData.append('thumbnailFolder', currentThumbnailFolder || '');

      const response = await fetch('/api/youtube/broadcasts', {
        method: 'POST',
        headers: {
          'X-CSRF-Token': getCsrfToken()
        },
        body: formData
      });

      const data = await response.json();

      console.log('[CreateBroadcast] Response:', data);

      if (data.success) {
        console.log('[CreateBroadcast] Success! Broadcast created:', data.broadcast?.broadcastId);
        console.log('[CreateBroadcast] Clearing cache and reloading...');

        // CRITICAL: Clear broadcasts cache to force refresh from server
        broadcastsCache.data = null;
        broadcastsCache.timestamp = null;

        if (isStartNow && data.streamStartResult && !data.streamStartResult.success) {
          showToast(`Broadcast dibuat, tetapi stream gagal dimulai: ${data.streamStartResult.error || 'Terjadi kesalahan'}`, 'warning');
        } else if (isStartNow && data.streamStartResult && data.streamStartResult.startingInBackground) {
          showToast('✓ Broadcast dibuat! Siaran live & playlist audio sedang dimulai di background...', 'success');
        } else if (data.isScheduledPending) {
          showToast('✓ Jadwal live berhasil disimpan! Broadcast YouTube akan otomatis dibuat mendekati jam tayang.', 'success');
        } else {
          showToast(isStartNow ? '✓ Live streaming berhasil dimulai!' : '✓ Broadcast & Jadwal Live berhasil dibuat!');
        }
        closeCreateBroadcastModal();

        // Auto refresh Control Room & YouTube Studio in background seamlessly (no page reload)
        const isOnDashboard = window.location.pathname === '/dashboard' ||
          window.location.pathname === '/' ||
          document.getElementById('studio-panel-streams') !== null;

        if (isOnDashboard) {
          console.log('[CreateBroadcast] Auto-refreshing Control Room & Studio in background...');
          if (typeof window.refreshStudioAndControlRoom === 'function') {
            window.refreshStudioAndControlRoom();
          } else {
            if (typeof window.loadStreams === 'function') window.loadStreams();
            if (typeof window.loadLiveLimitInfo === 'function') window.loadLiveLimitInfo();
            if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
            setTimeout(() => {
              if (typeof window.loadStreams === 'function') window.loadStreams();
              if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
            }, 2500);
          }
        } else {
          setTimeout(() => {
            console.log('[CreateBroadcast] Navigating to dashboard...');
            window.location.href = '/dashboard';
          }, 800);
        }
      } else {
        console.error('[CreateBroadcast] Failed:', data.error);
        showToast(data.error || 'Gagal membuat broadcast', 'error');
      }
    } catch (error) {
      console.error('Error creating unified broadcast:', error);
      showToast('Terjadi kesalahan saat memproses broadcast', 'error');
    } finally {
      if (activeBtn) {
        activeBtn.innerHTML = originalText;
        activeBtn.disabled = false;
      }
      if (otherBtn) {
        otherBtn.disabled = false;
      }
      delete createBroadcastForm.dataset.startImmediately;
      delete createBroadcastForm.dataset.submitting;
    }
  });
}

// Tracks in-flight single deletes to prevent double-trigger on rapid taps
const _deletingBroadcastIds = new Set();

// Remove broadcast rows from the DOM and keep channel group counts in sync (no full page reload).
function removeBroadcastRowsFromDOM(broadcastIds) {
  const idSet = new Set(broadcastIds.map(String));
  const affectedGroups = new Set();

  document.querySelectorAll('.broadcast-row').forEach(row => {
    if (idSet.has(String(row.getAttribute('data-broadcast-id')))) {
      const group = row.closest('.channel-broadcast-group');
      if (group) affectedGroups.add(group);
      row.remove();
    }
  });

  // Update counts or drop empty channel groups
  affectedGroups.forEach(group => {
    const remaining = group.querySelectorAll('.broadcast-row').length;
    if (remaining === 0) {
      group.remove();
    } else {
      const countEl = group.querySelector('.channel-broadcast-count');
      if (countEl) countEl.textContent = `(${remaining} broadcasts)`;
    }
  });

  // If no channel groups remain, show the empty state
  const container = document.getElementById('broadcastsContainer');
  if (container && container.querySelectorAll('.channel-broadcast-group').length === 0) {
    if (typeof renderEmptyState === 'function') renderEmptyState();
  }
}

// Restore a set of delete buttons to their original clickable state
function _restoreDeleteButtons(buttons) {
  buttons.forEach(btn => {
    btn.disabled = false;
    if (btn.dataset._origHtml !== undefined) {
      btn.innerHTML = btn.dataset._origHtml;
      delete btn.dataset._origHtml;
    }
    btn.style.pointerEvents = '';
    btn.style.opacity = '';
  });
}

// Delete Broadcast
async function deleteBroadcast(broadcastId, title = null, accountId = null, triggerBtn = null) {
  const key = String(broadcastId);

  // Guard: ignore repeated clicks while a delete for this broadcast is in flight
  if (_deletingBroadcastIds.has(key)) return;

  // Resolve title cleanly from DOM or arguments
  const row = document.querySelector(`.broadcast-row[data-broadcast-id="${broadcastId}"]`);
  const resolvedTitle = title || row?.querySelector('.truncate, .font-medium, h3, h4')?.textContent?.trim() || 'siaran';
  const isCompleted = row?.textContent?.includes('Completed') || row?.textContent?.includes('Selesai');
  const confirmMsg = isCompleted
    ? `Bersihkan "${resolvedTitle}" dari daftar broadcast? (Video siaran tetap aman tersimpan sebagai VOD di channel YouTube Anda)`
    : `Apakah Anda yakin ingin menghapus siaran "${resolvedTitle}"?\n\nTindakan ini akan menghapus siaran dari aplikasi dan dashboard YouTube.`;

  if (!confirm(confirmMsg)) {
    return;
  }

  _deletingBroadcastIds.add(key);

  // Instant feedback: disable + spinner on this row's delete button(s)
  const delButtons = row ? Array.from(row.querySelectorAll('button[data-action="delete"], button[title="Hapus"], button[title="Delete"]')) : [];
  if (triggerBtn && !delButtons.includes(triggerBtn)) {
    delButtons.push(triggerBtn);
  }
  delButtons.forEach(btn => {
    btn.dataset._origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<svg class="w-4 h-4 animate-spin text-red-400 pointer-events-none" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>';
    btn.style.pointerEvents = 'none';
    btn.style.opacity = '0.7';
  });

  const resolvedAccountId = (accountId && accountId !== 'null' && accountId !== 'undefined')
    ? accountId
    : (row?.getAttribute('data-account-id') || null);

  try {
    let url = `/api/youtube/broadcasts/${encodeURIComponent(broadcastId)}`;
    const queryParams = [];
    if (resolvedAccountId) queryParams.push(`accountId=${encodeURIComponent(resolvedAccountId)}`);
    if (isCompleted) queryParams.push('clearOnly=true');
    if (queryParams.length > 0) url += `?${queryParams.join('&')}`;

    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Accept': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      }
    });

    let data = {};
    try { data = await response.json(); } catch (e) { /* ignore non-JSON */ }

    // Idempotent: treat success (with YouTube deleted), 200 OK, or 404 (already gone) as successful deletion
    if ((data.success && data.youtubeDeleted !== false) || response.status === 404) {
      markBroadcastsRecentlyDeleted([broadcastId]);
      showToast(isCompleted ? '✓ Broadcast dibersihkan dari daftar' : '✓ Broadcast berhasil dihapus');
      removeBroadcastRowsFromDOM([broadcastId]);
      if (typeof broadcastsCache !== 'undefined' && broadcastsCache && broadcastsCache.data) {
        broadcastsCache.data = broadcastsCache.data.filter(b => String(b.id) !== String(broadcastId));
        if (typeof updateNextScheduleChip === 'function') updateNextScheduleChip(broadcastsCache.data);
      }
      if (typeof window.loadStreams === 'function') window.loadStreams();
      if (typeof window.loadLiveLimitInfo === 'function') window.loadLiveLimitInfo();
    } else {
      showToast(data.error || 'Failed to delete broadcast', 'error');
      _restoreDeleteButtons(delButtons);
    }
  } catch (error) {
    console.error('Error deleting broadcast:', error);
    showToast('An error occurred while deleting broadcast', 'error');
    _restoreDeleteButtons(delButtons);
  } finally {
    _deletingBroadcastIds.delete(key);
  }
}

// Play / Start live broadcast directly from YouTube Studio UI
async function playBroadcastFromStudio(broadcastId, streamId, accountId, triggerBtn = null) {
  let targetStreamId = streamId;

  // If streamId was not rendered or is empty, lookup matching stream from database
  if (!targetStreamId || targetStreamId === 'undefined' || targetStreamId === 'null') {
    try {
      const res = await fetch('/api/streams');
      const data = await res.json();
      if (Array.isArray(data)) {
        const found = data.find(s => s.youtube_broadcast_id === broadcastId);
        if (found) targetStreamId = found.id;
      }
    } catch (_) { }
  }

  // If still missing local streamId, open edit broadcast so user can configure & connect it
  if (!targetStreamId) {
    if (typeof showToast === 'function') {
      showToast('Siaran belum terhubung ke engine live. Membuka form pengaturan...', 'info');
    }
    editBroadcast(broadcastId, accountId, triggerBtn);
    return;
  }

  // Check if stream already has a video attached
  try {
    const streamRes = await fetch(`/api/streams/${targetStreamId}`);
    if (streamRes.ok) {
      const streamData = await streamRes.json();
      if (!streamData.video_id) {
        if (typeof showToast === 'function') {
          showToast('Silakan pilih video dari galeri terlebih dahulu untuk memulai live!', 'warning');
        }
        editBroadcast(broadcastId, accountId, triggerBtn);
        return;
      }
    }
  } catch (_) { }

  if (!confirm('Mulai siaran langsung untuk broadcast ini sekarang?')) {
    return;
  }

  const origHtml = triggerBtn ? triggerBtn.innerHTML : '';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.innerHTML = '<svg class="w-3.5 h-3.5 animate-spin text-emerald-400 pointer-events-none" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>';
  }

  try {
    const startRes = await fetch(`/api/streams/${targetStreamId}/start`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      }
    });
    const result = await startRes.json();
    if (result.success) {
      if (typeof showToast === 'function') {
        showToast('✓ Live streaming berhasil dimulai!');
      }
      if (typeof loadBroadcasts === 'function') {
        loadBroadcasts(true);
      }
      if (typeof window.loadStreams === 'function') {
        window.loadStreams();
      }
    } else {
      if (result.error && (result.error.toLowerCase().includes('no video') || result.error.toLowerCase().includes('video'))) {
        if (typeof showToast === 'function') {
          showToast('Silakan pilih video dari galeri terlebih dahulu!', 'warning');
        }
        editBroadcast(broadcastId, accountId, triggerBtn);
      } else {
        if (typeof showToast === 'function') {
          showToast(result.error || 'Gagal memulai live', 'error');
        }
      }
    }
  } catch (err) {
    console.error('[PlayBroadcast] Error:', err);
    if (typeof showToast === 'function') {
      showToast('Koneksi error saat memulai live', 'error');
    }
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = origHtml;
    }
  }
}
window.playBroadcastFromStudio = playBroadcastFromStudio;

// Edit Broadcast (Instant 0ms response, NO button loading spinner, identical to duplicate broadcast modal)
async function editBroadcast(broadcastId, accountId, triggerBtn = null) {
  // 1. Instant resolution from clicked triggerBtn or DOM row or cache
  let broadcast = null;
  const row = (triggerBtn && triggerBtn.closest)
    ? triggerBtn.closest('.broadcast-row, .broadcast-list-item, [data-broadcast-id]')
    : document.querySelector(`.broadcast-row[data-broadcast-id="${broadcastId}"], [data-broadcast-id="${broadcastId}"]`);

  if (row) {
    const raw = row.getAttribute('data-broadcast') || row.querySelector('input.broadcast-checkbox')?.getAttribute('data-broadcast');
    if (raw) {
      try {
        broadcast = typeof raw === 'object' ? raw : JSON.parse(raw);
      } catch (e) {
        try {
          const decoded = raw.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
          broadcast = JSON.parse(decoded);
        } catch (e2) { }
      }
    }
  }

  // 2. Check in-memory broadcastsCache
  if (!broadcast && typeof broadcastsCache !== 'undefined' && broadcastsCache?.data) {
    broadcast = broadcastsCache.data.find(b => String(b.id) === String(broadcastId));
  }

  // 3. Extract directly from visible DOM elements in row if data-broadcast is missing
  if (!broadcast && row) {
    const titleEl = row.querySelector('.broadcast-title') || row.querySelector('h3') || row.querySelector('span.text-sm.font-semibold, span.text-sm.font-medium, span.text-white.truncate');
    const streamKeyEl = row.querySelector('.font-mono');
    const privacyEl = row.querySelector('.uppercase');
    broadcast = {
      id: broadcastId,
      accountId: accountId || row.getAttribute('data-account-id') || '',
      title: titleEl ? (titleEl.getAttribute('title') || titleEl.textContent.trim()) : '',
      streamKey: streamKeyEl ? (streamKeyEl.getAttribute('title') || streamKeyEl.textContent.trim().replace(/\.\.\.$/, '')) : '',
      privacyStatus: privacyEl ? privacyEl.textContent.trim().toLowerCase() : 'unlisted',
      description: '',
      streamId: null,
      categoryId: '22'
    };
  }

  // 4. Local fallback object so modal opens immediately in 0ms (NO spinner on button!)
  if (!broadcast) {
    broadcast = {
      id: broadcastId,
      accountId: accountId || '',
      title: '',
      description: '',
      privacyStatus: 'unlisted',
      streamId: null,
      categoryId: '22'
    };
  }

  broadcast.accountId = accountId || broadcast.accountId || '';

  // 5. Open modal INSTANTLY (0ms response - NO button loading spinner!)
  openEditBroadcastModal(broadcast);

  // 6. If broadcast details were sparse, silently enrich in background without blocking
  if (!broadcast.title && accountId) {
    fetch(`/api/youtube/broadcasts?accountId=${accountId}`, {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    })
      .then(res => res.json())
      .then(data => {
        if (data.success && data.broadcasts) {
          const fullB = data.broadcasts.find(item => String(item.id) === String(broadcastId));
          if (fullB) {
            const titleField = document.getElementById('editBroadcastTitle');
            if (titleField && !titleField.value) titleField.value = fullB.title || '';
            const descField = document.getElementById('editBroadcastDescription');
            if (descField && !descField.value) descField.value = fullB.description || '';
            const privField = document.getElementById('editPrivacyStatus');
            if (privField) privField.value = fullB.privacyStatus || 'unlisted';
            const catField = document.getElementById('editCategoryId');
            if (catField && fullB.categoryId) catField.value = fullB.categoryId;
          }
        }
      })
      .catch(e => console.warn('[editBroadcast] Silent enrichment error:', e));
  }
}
window.editBroadcast = editBroadcast;

// Open Edit Broadcast Modal (Opens IMMEDIATELY in 0ms, loads thumbnail folders in background)
async function openEditBroadcastModal(broadcast) {
  // Show modal immediately so user experiences instant 0ms response
  const modal = document.getElementById('editBroadcastModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.setProperty('display', 'block', 'important');
  }

  const idEl = document.getElementById('editBroadcastId');
  if (idEl) idEl.value = broadcast.id || '';

  const broadcastAccountEl = document.getElementById('editBroadcastAccountId') || document.getElementById('editAccountId');
  if (broadcastAccountEl) broadcastAccountEl.value = broadcast.accountId || '';

  const titleEl = document.getElementById('editBroadcastTitle');
  if (titleEl) titleEl.value = broadcast.title || '';

  const descEl = document.getElementById('editBroadcastDescription');
  if (descEl) descEl.value = broadcast.description || '';

  const privEl = document.getElementById('editPrivacyStatus');
  if (privEl) privEl.value = broadcast.privacyStatus || 'unlisted';

  // Set category - preserve existing value
  const categorySelect = document.getElementById('editCategoryId');
  if (categorySelect) {
    categorySelect.value = broadcast.categoryId || '22';
  }

  // Load and select title folder
  try {
    loadStudioTitleFolders(broadcast.titleFolderId || broadcast.title_folder_id || null, 'editBroadcastTitleFolder');
  } catch (tfErr) { }

  // Store stream key ID for thumbnail rotation
  window.editBroadcastStreamId = broadcast.streamId || null;
  console.log('[openEditBroadcastModal] Stream ID:', window.editBroadcastStreamId);

  // Format datetime for input (strictly in WIB)
  const dateEl = document.getElementById('editScheduledStartTime');
  if (dateEl) {
    if (broadcast.scheduledStartTime) {
      try {
        dateEl.value = typeof formatDateTimeLocal === 'function'
          ? formatDateTimeLocal(broadcast.scheduledStartTime)
          : '';
      } catch (e) {
        dateEl.value = '';
      }
    } else {
      dateEl.value = '';
    }
  }

  // Initial thumbnail mode and pinned thumbnail from broadcast data
  const initialPinned = broadcast.pinnedThumbnail || broadcast.pinned_thumbnail || '';
  const pinnedInput = document.getElementById('editPinnedThumbnail');
  if (pinnedInput) pinnedInput.value = initialPinned;

  const pinnedIndicator = document.getElementById('editPinnedThumbnailIndicator');
  if (initialPinned) {
    if (pinnedIndicator) pinnedIndicator.classList.remove('hidden');
    const pinnedRadio = document.querySelector('input[name="editThumbnailMode"][value="pinned"]');
    if (pinnedRadio) pinnedRadio.checked = true;
  } else {
    if (pinnedIndicator) pinnedIndicator.classList.add('hidden');
    const sequentialRadio = document.querySelector('input[name="editThumbnailMode"][value="sequential"]');
    if (sequentialRadio) sequentialRadio.checked = true;
  }

  // Reset stream key folder mapping
  const mappingInput = document.getElementById('editStreamKeyFolderMapping');
  if (mappingInput) mappingInput.value = '';

  // Set thumbnail preview if broadcast has thumbnail
  const preview = document.getElementById('editThumbnailPreview');
  if (preview) {
    const indicator = document.getElementById('editPinnedThumbnailIndicator');
    if (broadcast.thumbnailUrl) {
      preview.innerHTML = `<img src="${broadcast.thumbnailUrl}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<i class=\\'ti ti-photo text-gray-500 text-2xl font-loaded\\'></i>'">`;
    } else {
      preview.innerHTML = '<i class="ti ti-photo text-gray-500 text-2xl font-loaded"></i>';
    }
    if (indicator) {
      indicator.classList.add('hidden');
      preview.appendChild(indicator);
    }
  }

  // Clear any previously selected thumbnail file
  window.editThumbnailFile = null;
  window.editThumbnailFromHistory = false;
  const fileInput = document.getElementById('editThumbnailFile');
  if (fileInput) fileInput.value = '';

  // Load thumbnail folders & settings asynchronously in background without delaying modal display
  (async () => {
    try {
      if (typeof loadEditThumbnailFolders === 'function') {
        await loadEditThumbnailFolders();
      }

      const broadcastId = broadcast.id;
      const accountId = broadcast.accountId;
      let boundFolder = '';
      let savedThumbnailIndex = 0;
      let savedThumbnailPath = null;

      if (broadcastId && typeof getBroadcastSettingsFromServer === 'function') {
        const settings = await getBroadcastSettingsFromServer(broadcastId, accountId);
        if (settings) {
          if (settings.thumbnailFolder !== null && settings.thumbnailFolder !== undefined) {
            boundFolder = settings.thumbnailFolder;
          }
          savedThumbnailIndex = settings.thumbnailIndex || 0;
          savedThumbnailPath = settings.thumbnailPath || null;

          const pThumb = settings.pinnedThumbnail || settings.pinned_thumbnail || null;
          if (pThumb) {
            const pInput = document.getElementById('editPinnedThumbnail');
            if (pInput) pInput.value = pThumb;
            const pInd = document.getElementById('editPinnedThumbnailIndicator');
            if (pInd) pInd.classList.remove('hidden');
            const pRadio = document.querySelector('input[name="editThumbnailMode"][value="pinned"]');
            if (pRadio) pRadio.checked = true;
            savedThumbnailPath = pThumb;
            console.log(`[openEditBroadcastModal] Restored pinned thumbnail: ${pThumb}`);
          }
          console.log(`[openEditBroadcastModal] Using folder from broadcast settings: "${boundFolder || '(root)'}"`);
        }
      }

      window.editSavedThumbnailIndex = savedThumbnailIndex;
      window.editSavedThumbnailPath = savedThumbnailPath;

      const folderSelect = document.getElementById('editThumbnailFolderSelect');
      if (folderSelect) {
        folderSelect.value = boundFolder || '';
      }

      if (typeof loadEditThumbnailFolderWithSelection === 'function') {
        await loadEditThumbnailFolderWithSelection(boundFolder === '' ? null : boundFolder, savedThumbnailIndex, savedThumbnailPath);
      } else if (typeof loadEditThumbnailFolder === 'function') {
        loadEditThumbnailFolder(boundFolder);
      }
    } catch (err) {
      console.warn('[openEditBroadcastModal] Background thumbnail load error:', err);
    }
  })();
}
window.openEditBroadcastModal = openEditBroadcastModal;

function closeEditBroadcastModal() {
  const modal = document.getElementById('editBroadcastModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.removeProperty('display');
  }
  const form = document.getElementById('editBroadcastForm');
  if (form) form.reset();

  const preview = document.getElementById('editThumbnailPreview');
  if (preview) {
    preview.innerHTML = '<i class="ti ti-photo text-gray-500 text-2xl font-loaded"></i>';
  }
  window.editThumbnailFile = null;
  window.editSelectedThumbnailIndex = 0;
  window.editSelectedThumbnailPath = null;
  window.editSavedThumbnailIndex = 0;
  window.editSavedThumbnailPath = null;
  window.editBroadcastStreamId = null;

  const fileInput = document.getElementById('editThumbnailFile');
  if (fileInput) fileInput.value = '';

  const categorySelect = document.getElementById('editCategoryId');
  if (categorySelect) categorySelect.value = '22';
}
window.closeEditBroadcastModal = closeEditBroadcastModal;

// Edit Broadcast Form Handler - includes thumbnail upload and category
const editBroadcastForm = document.getElementById('editBroadcastForm');
if (editBroadcastForm) {
  editBroadcastForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const updateBtn = document.getElementById('updateBroadcastBtn');
    const originalText = updateBtn.innerHTML;
    updateBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Updating...';
    updateBtn.disabled = true;

    try {
      const broadcastId = document.getElementById('editBroadcastId').value;
      const accountId = document.getElementById('editBroadcastAccountId')?.value || document.getElementById('editAccountId')?.value;

      console.log('[EditBroadcast-Original] Starting update for broadcast:', broadcastId, 'account:', accountId);

      // Upload thumbnail first if selected
      if (window.editThumbnailFile) {
        console.log('[EditBroadcast-Original] Uploading thumbnail:', window.editThumbnailFile.name);
        const thumbnailSuccess = await uploadEditThumbnail(broadcastId, accountId);
        if (!thumbnailSuccess) {
          showToast('Thumbnail upload failed', 'error');
        } else {
          showToast('Thumbnail uploaded!', 'success');
        }
      }

      // Get category value
      const categorySelect = document.getElementById('editCategoryId');
      const categoryId = categorySelect ? categorySelect.value : '22';

      console.log('[EditBroadcast-Original] Category:', categoryId);

      // Get thumbnail folder - prefer currentEditThumbnailFolder, fallback to dropdown value
      const folderSelect = document.getElementById('editThumbnailFolderSelect');
      let thumbnailFolderValue = currentEditThumbnailFolder;
      if (thumbnailFolderValue === null && folderSelect) {
        thumbnailFolderValue = folderSelect.value;
      }

      console.log('[EditBroadcast-Original] Thumbnail folder:', thumbnailFolderValue === '' ? '(root)' : thumbnailFolderValue);

      // Get selected thumbnail index and path
      const thumbnailIndex = window.editSelectedThumbnailIndex || 0;
      const thumbnailPath = window.editSelectedThumbnailPath || null;

      // Get stream ID for thumbnail rotation
      const streamId = window.editBroadcastStreamId || null;

      console.log('[EditBroadcast-Original] Thumbnail index:', thumbnailIndex, 'path:', thumbnailPath, 'streamId:', streamId);

      const updateData = {
        title: document.getElementById('editBroadcastTitle').value,
        description: document.getElementById('editBroadcastDescription').value,
        scheduledStartTime: document.getElementById('editScheduledStartTime').value,
        privacyStatus: document.getElementById('editPrivacyStatus').value,
        categoryId: categoryId,
        // Include thumbnail folder so it's saved when editing
        thumbnailFolder: thumbnailFolderValue !== null ? thumbnailFolderValue : '',
        // Include thumbnail index and path for consistency
        thumbnailIndex: thumbnailIndex,
        thumbnailPath: thumbnailPath,
        // Include stream ID for thumbnail rotation tracking
        streamId: streamId
      };

      console.log('[EditBroadcast-Original] Update data:', JSON.stringify(updateData));

      let url = `/api/youtube/broadcasts/${broadcastId}`;
      if (accountId) {
        url += `?accountId=${accountId}`;
      }

      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(updateData)
      });

      const data = await response.json();
      console.log('[EditBroadcast-Original] Response:', data);

      if (data.success) {
        showToast('Broadcast updated successfully!');
        closeEditBroadcastModal();
        if (typeof window.refreshStudioAndControlRoom === 'function') {
          window.refreshStudioAndControlRoom();
        } else {
          if (typeof window.loadStreams === 'function') window.loadStreams();
          if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
        }
      } else {
        showToast(data.error || 'Failed to update broadcast', 'error');
      }
    } catch (error) {
      console.error('[EditBroadcast-Original] Error:', error);
      showToast('An error occurred: ' + error.message, 'error');
    } finally {
      updateBtn.innerHTML = originalText;
      updateBtn.disabled = false;
      window.editThumbnailFile = null;
    }
  });
}

// Reuse Broadcast - opens create modal with pre-filled data and handles thumbnail rotation
async function reuseBroadcast(broadcastId, accountId) {
  const form = document.getElementById('createBroadcastForm');
  if (form) {
    form.dataset.skipDefaults = 'true';
    form.dataset.isReusing = 'true';
  }
  // Open create modal
  openCreateBroadcastModal({ isReusing: true });

  // Fetch broadcast details and pre-fill
  try {
    const response = await fetch(`/api/youtube/broadcasts?accountId=${accountId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.broadcasts) {
      const broadcast = data.broadcasts.find(b => b.id === broadcastId);
      if (broadcast) {
        // Pre-fill form with broadcast data
        document.getElementById('broadcastTitle').value = broadcast.title || '';
        document.getElementById('broadcastDescription').value = broadcast.description || '';
        document.getElementById('privacyStatus').value = broadcast.privacyStatus || 'unlisted';

        // Select the account
        const accountSelect = document.getElementById('accountSelect');
        if (accountSelect) {
          accountSelect.value = accountId;
          // Trigger account change to load stream keys without overwriting reuse data
          onAccountChange(accountId, false);
        }

        // Clear scheduled time - user must set new time
        document.getElementById('scheduledStartTime').value = '';

        // Handle stream key and thumbnail rotation
        if (broadcast.streamId) {
          console.log('[reuseBroadcast] Stream ID found:', broadcast.streamId);

          // Wait for stream keys to load, then select the stream key
          setTimeout(async () => {
            const streamKeySelect = document.getElementById('streamKeySelect');
            if (streamKeySelect) {
              streamKeySelect.value = broadcast.streamId;

              // Trigger stream key change to load thumbnail folder and index
              await onStreamKeyChange(broadcast.streamId);

              console.log('[reuseBroadcast] Stream key selected, thumbnail rotation will be handled automatically');
            }
          }, 1000); // Wait for stream keys to load
        }

        // Set thumbnail mode to rotation (sequential)
        const rotationRadio = document.querySelector('input[name="thumbnailMode"][value="sequential"]');
        if (rotationRadio) {
          rotationRadio.checked = true;
          updateThumbnailMode('sequential');
        }

        showToast('Broadcast settings copied. Thumbnail will rotate automatically.', 'info');
      }
    }
  } catch (error) {
    console.error('Error fetching broadcast for reuse:', error);
  }
}

// Copy Stream Key
// Copy Stream Key (with optional number for clearer feedback)
function copyStreamKey(streamKey, keyNumber) {
  if (!streamKey) {
    showToast('No stream key available', 'error');
    return;
  }

  const label = keyNumber ? `Stream key #${keyNumber} copied` : 'Stream key copied to clipboard';

  const fallbackCopy = () => {
    const textarea = document.createElement('textarea');
    textarea.value = streamKey;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(textarea);
    showToast(label);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(streamKey).then(() => showToast(label)).catch(fallbackCopy);
  } else {
    fallbackCopy();
  }
}

// Change Thumbnail Modal
function changeThumbnail(broadcastId, accountId = null) {
  document.getElementById('changeThumbnailBroadcastId').value = broadcastId;
  const accInput = document.getElementById('changeThumbnailAccountId');
  if (accInput) accInput.value = (accountId && accountId !== 'null') ? accountId : '';
  document.getElementById('changeThumbnailModal').classList.remove('hidden');
}

function closeChangeThumbnailModal() {
  document.getElementById('changeThumbnailModal').classList.add('hidden');
  document.getElementById('changeThumbnailForm').reset();
  document.getElementById('newThumbnailPreview').innerHTML = '<i class="ti ti-photo text-gray-500 text-3xl"></i>';
}

// Preview new thumbnail
function previewNewThumbnail(input) {
  if (input.files && input.files[0]) {
    const file = input.files[0];

    // Validate file type
    if (!isSupportedThumbnailFile(file)) {
      showToast('Hanya file JPG, PNG, atau WEBP yang diperbolehkan', 'error');
      input.value = '';
      return;
    }

    // Validate file size (2MB)
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran file harus kurang dari 2MB', 'error');
      input.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      document.getElementById('newThumbnailPreview').innerHTML =
        `<img src="${e.target.result}" class="w-full h-full object-cover">`;
    };
    reader.readAsDataURL(file);
  }
}

// Change Thumbnail Form Handler
const changeThumbnailForm = document.getElementById('changeThumbnailForm');
if (changeThumbnailForm) {
  changeThumbnailForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const uploadBtn = document.getElementById('uploadThumbnailBtn');
    const originalText = uploadBtn.innerHTML;
    uploadBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Uploading...';
    uploadBtn.disabled = true;

    try {
      const broadcastId = document.getElementById('changeThumbnailBroadcastId').value;
      const accountId = document.getElementById('changeThumbnailAccountId')?.value;
      const formData = new FormData();
      formData.append('thumbnail', document.getElementById('newThumbnailFile').files[0]);
      if (accountId) {
        formData.append('accountId', accountId);
      }

      const response = await fetch(`/api/youtube/broadcasts/${broadcastId}/thumbnail`, {
        method: 'POST',
        headers: {
          'X-CSRF-Token': getCsrfToken(),
          'Accept': 'application/json'
        },
        body: formData
      });

      const data = await response.json();

      if (data.success) {
        showToast('Thumbnail updated successfully!');
        closeChangeThumbnailModal();
        setTimeout(() => window.location.reload(), 1000);
      } else {
        showToast(data.error || 'Failed to update thumbnail', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast('An error occurred', 'error');
    } finally {
      uploadBtn.innerHTML = originalText;
      uploadBtn.disabled = false;
    }
  });
}

// Close modals on overlay click
document.querySelectorAll('.modal-overlay').forEach(modal => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      if (modal.id === 'recreateSlotEditModal' && typeof closeRecreateSlotEditModal === 'function') {
        closeRecreateSlotEditModal();
      } else {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
      }
    }
  });
});

// Close modals on Escape key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const slotEditModal = document.getElementById('recreateSlotEditModal');
    if (slotEditModal && !slotEditModal.classList.contains('hidden') && slotEditModal.style.display !== 'none' && typeof closeRecreateSlotEditModal === 'function') {
      closeRecreateSlotEditModal();
      return;
    }
    document.querySelectorAll('.modal-overlay').forEach(modal => {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    });
  }
});

// ==========================================
// Template Management Functions
// ==========================================

// Template Library Modal
function openTemplateLibraryModal() {
  const modal = document.getElementById('templateLibraryModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }
  loadTemplates();
}

function closeTemplateLibraryModal() {
  const modal = document.getElementById('templateLibraryModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

// Load templates from API
window.allTemplatesCache = [];

async function loadTemplates() {
  const loading = document.getElementById('templateListLoading');
  const empty = document.getElementById('templateListEmpty');
  const content = document.getElementById('templateListContent');

  loading.classList.remove('hidden');
  empty.classList.add('hidden');
  content.classList.add('hidden');

  try {
    const response = await fetch('/api/youtube/templates', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && Array.isArray(data.templates) && data.templates.length > 0) {
      window.allTemplatesCache = data.templates;
      populateTemplateChannelFilter(data.templates);
      filterTemplatesBySelectedChannel();
    } else {
      window.allTemplatesCache = [];
      populateTemplateChannelFilter([]);
      empty.classList.remove('hidden');
    }
  } catch (error) {
    console.error('Error loading templates:', error);
    showToast('Failed to load templates', 'error');
    empty.classList.remove('hidden');
  } finally {
    loading.classList.add('hidden');
  }
}

function populateTemplateChannelFilter(templates) {
  const select = document.getElementById('templateChannelFilterSelect');
  if (!select) return;

  const currentVal = select.value || 'all';
  const channels = new Map();
  templates.forEach(t => {
    if (t.account_id) {
      const name = t.channel_name || t.channelName || `Account #${t.account_id}`;
      channels.set(String(t.account_id), name);
    }
  });

  select.innerHTML = '<option value="all">Semua Channel</option>';
  channels.forEach((name, id) => {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = name;
    select.appendChild(opt);
  });

  if (channels.has(currentVal)) {
    select.value = currentVal;
  } else {
    select.value = 'all';
  }
}

function filterTemplatesByChannel(channelId) {
  filterTemplatesBySelectedChannel(channelId);
}
window.filterTemplatesByChannel = filterTemplatesByChannel;

function filterTemplatesBySelectedChannel(forcedChannelId) {
  const select = document.getElementById('templateChannelFilterSelect');
  const selectedChannel = forcedChannelId !== undefined ? forcedChannelId : (select ? select.value : 'all');
  const templates = window.allTemplatesCache || [];
  const empty = document.getElementById('templateListEmpty');
  const content = document.getElementById('templateListContent');

  let filtered = templates;
  if (selectedChannel && selectedChannel !== 'all') {
    filtered = templates.filter(t => String(t.account_id) === String(selectedChannel));
  }

  if (filtered.length > 0) {
    renderTemplateList(filtered);
    content.classList.remove('hidden');
    empty.classList.add('hidden');
  } else {
    if (content) content.innerHTML = '';
    if (content) content.classList.add('hidden');
    if (empty) empty.classList.remove('hidden');
  }
}
window.filterTemplatesBySelectedChannel = filterTemplatesBySelectedChannel;

// Render template list
function renderTemplateList(templates) {
  const content = document.getElementById('templateListContent');
  if (!content) return;
  content.innerHTML = '';
  content.className = 'space-y-2 sm:space-y-2.5';

  templates.forEach((template, index) => {
    const isMulti = template.isMultiBroadcast && template.broadcasts && template.broadcasts.length > 1;
    const broadcastCount = isMulti ? template.broadcasts.length : 1;
    const hasRecurring = Boolean(template.recurring_enabled);
    const hasPinnedThumbnail = template.pinned_thumbnail !== null && template.pinned_thumbnail !== undefined && template.pinned_thumbnail !== '';
    const accountInvalid = template.account_valid === false;
    const channelLabel = template.channel_name
      || template.channelName
      || (template.account_id ? `Disconnected account #${template.account_id}` : 'Unknown Channel');

    let patternText = '';
    if (hasRecurring) {
      patternText = formatRecurringPattern(template.recurring_pattern, template.recurring_days, template.recurring_time);
    }

    // Thumbnail badge - show mode info (only for pinned)
    let thumbnailBadge = '';
    if (hasPinnedThumbnail) {
      thumbnailBadge = `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border border-green-500/30 flex-shrink-0 whitespace-nowrap shadow-2xs" title="Pinned thumbnail"><i class="ti ti-pin text-xs"></i> <span>Pin</span></span>`;
    }

    // Channel display with warning if account is invalid
    const channelDisplay = accountInvalid
      ? `<span class="text-xs text-orange-400 flex items-center gap-1.5 font-medium truncate" title="YouTube account disconnected. Select a new account when re-creating.">
          <i class="ti ti-alert-triangle text-xs flex-shrink-0"></i>
          <span class="truncate">${escapeHtml(channelLabel)}</span>
        </span>`
      : `<span class="text-xs text-[#f87171] flex items-center gap-1.5 font-medium truncate">
          <i class="ti ti-brand-youtube text-sm flex-shrink-0"></i>
          <span class="truncate">${escapeHtml(channelLabel)}</span>
        </span>`;

    const totalMins = template.stream_duration_minutes || ((template.duration_hours || 0) * 60 + (template.duration_minutes || 0));
    let durStr = '';
    if (totalMins > 0) {
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      durStr = h > 0 ? (m > 0 ? `${h}j ${m}m` : `${h} jam`) : `${m} mnt`;
    }

    const div = document.createElement('div');
    div.className = `template-list-item bg-[#0a0f1d] hover:bg-[#0d1424] border border-[#1e293b] hover:border-[#334155] rounded-2xl p-3 sm:p-3.5 transition-all shadow-md flex flex-col gap-2.5 ${accountInvalid ? 'border-orange-500/40' : ''}`;
    div.innerHTML = `
      <!-- Baris 1: Index + Nama Template (Kiri), Durasi + Auto Badge (Kanan) -->
      <div class="flex items-center justify-between gap-2.5 w-full">
        <!-- Sisi Kiri: Index Box + Nama Template -->
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <span class="w-7 h-7 rounded-xl bg-[#1e153a] border border-[#482d77] text-[#a78bfa] font-bold text-xs sm:text-sm flex items-center justify-center flex-shrink-0 shadow-2xs">
            ${index + 1}
          </span>
          <h4 ondblclick="startInlineTemplateRename('${escapeJsString(template.id)}', this)"
            onclick="handleTemplateTitleTap(event, '${escapeJsString(template.id)}', this)"
            class="font-bold text-white hover:text-primary text-sm sm:text-base tracking-tight truncate min-w-0 leading-tight cursor-pointer transition-colors select-none"
            title="${escapeHtml(template.name)} (Klik 2x untuk rename)">
            ${escapeHtml(template.name)}
          </h4>
        </div>

        <!-- Sisi Kanan: Durasi + Auto Badge -->
        <div class="flex items-center gap-2 flex-shrink-0">
          ${durStr ? `
            <span class="text-xs text-gray-300 font-mono font-medium flex items-center gap-1" title="Total Durasi: ${durStr}">
              <i class="ti ti-clock text-xs text-gray-400"></i>
              <span>${durStr}</span>
            </span>
          ` : ''}

          ${hasRecurring ? `
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#0d2a22] text-[#34d399] border border-[#1b5e48] shadow-2xs" title="Jadwal otomatis aktif">
              <span class="w-1.5 h-1.5 rounded-full bg-[#34d399]"></span>
              <span>Auto</span>
            </span>
          ` : ''}
        </div>
      </div>

      <!-- Baris 2: Badges (Broadcasts Count, Shuffle, Recurring Pattern, Pin) -->
      <div class="flex items-center gap-2 flex-wrap min-w-0">
        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#1e153a] text-[#c084fc] border border-[#482d77] flex-shrink-0 whitespace-nowrap shadow-2xs">
          <i class="ti ti-broadcast text-xs"></i>
          <span>${broadcastCount} broadcast${broadcastCount > 1 ? 's' : ''}</span>
        </span>

        ${Boolean(template.shuffle_daily) ? `
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#1e153a] text-[#c084fc] border border-[#482d77] flex-shrink-0 whitespace-nowrap shadow-2xs" title="Daily Shuffle aktif: Urutan siaran & durasi diacak otomatis setiap hari">
            <i class="ti ti-arrows-shuffle text-xs"></i>
            <span>Shuffle</span>
          </span>
        ` : ''}

        ${hasRecurring && patternText ? `
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#0d2a22] text-[#34d399] border border-[#1b5e48] flex-shrink-0 whitespace-nowrap shadow-2xs truncate max-w-[200px] sm:max-w-none" title="${escapeHtml(patternText)}">
            <i class="ti ti-repeat text-xs"></i>
            <span class="truncate">${escapeHtml(patternText)}</span>
          </span>
        ` : ''}

        ${thumbnailBadge}
      </div>

      <!-- Baris 3: Action Buttons Bar (Cancel Recurring, Rebroadcast, Duplicate, Delete) -->
      <div class="flex items-center gap-2 w-full">
        ${hasRecurring ? `
          <button onclick="removeTemplateRecurringSchedule('${template.id}', '${escapeJsString(template.name)}')"
            class="h-10 sm:h-11 w-12 sm:w-14 rounded-2xl bg-[#2a1b0e] hover:bg-[#3d2714] text-[#f59e0b] border border-[#6b3c12] flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95 flex-shrink-0"
            title="Hapus / Nonaktifkan penjadwalan otomatis untuk template ini">
            <i class="ti ti-calendar-off text-base sm:text-lg"></i>
          </button>
        ` : ''}

        <button onclick="recreateFromTemplate('${template.id}')"
          class="h-10 sm:h-11 flex-1 rounded-2xl bg-[#36131c] hover:bg-[#4a1824] text-[#f87171] hover:text-white border border-[#7f1d2d] flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-xs active:scale-95 min-w-0"
          title="Jadwalkan ulang broadcast dari template ini">
          <i class="ti ti-broadcast text-base sm:text-lg"></i>
          <span>Rebroadcast</span>
        </button>

        <button onclick="duplicateTemplate('${template.id}', '${escapeJsString(template.name)}')"
          class="h-10 sm:h-11 w-12 sm:w-14 rounded-2xl bg-[#162033] hover:bg-blue-500/20 text-[#94a3b8] hover:text-blue-400 border border-[#2b3a54] hover:border-blue-500/40 flex items-center justify-center transition-all cursor-pointer flex-shrink-0 shadow-xs active:scale-95"
          title="Duplikasi Template (Salin isi menjadi template baru)">
          <i class="ti ti-copy text-base sm:text-lg"></i>
        </button>

        <button onclick="deleteTemplate('${template.id}', '${escapeJsString(template.name)}')"
          class="h-10 sm:h-11 w-12 sm:w-14 rounded-2xl bg-[#162033] hover:bg-red-500/20 text-[#94a3b8] hover:text-red-400 border border-[#2b3a54] hover:border-red-500/40 flex items-center justify-center transition-all cursor-pointer flex-shrink-0 active:scale-95"
          title="Hapus Template">
          <i class="ti ti-trash text-base sm:text-lg"></i>
        </button>
      </div>

      <!-- Garis Pemisah Halus -->
      <div class="w-full border-t border-gray-800/80 my-0.5"></div>

      <!-- Baris 4: Sub-bar Konten Video di Kiri, Channel di Kanan -->
      <div class="bg-[#080d1a]/90 rounded-2xl px-3 py-2 border border-gray-800/80 flex items-center justify-between gap-2 text-xs w-full min-w-0">
        <!-- Sisi Kiri: Video Title -->
        <div class="flex items-center gap-1.5 min-w-0 flex-1 truncate text-gray-300">
          <i class="ti ti-video text-gray-400 text-xs sm:text-sm flex-shrink-0"></i>
          <span class="truncate text-xs font-medium text-gray-300 min-w-0" title="${escapeHtml(template.title)}">
            ${escapeHtml(template.title)}
          </span>
        </div>

        <!-- Vertical Divider -->
        <div class="h-3.5 w-px bg-gray-700/80 flex-shrink-0"></div>

        <!-- Sisi Kanan: Channel Name -->
        <div class="flex items-center gap-1 flex-shrink-0 max-w-[140px] sm:max-w-[220px] truncate">
          ${channelDisplay}
        </div>
      </div>
    `;
    content.appendChild(div);
  });
}

// Handle 2x tap on mobile touch screens for inline template rename
function handleTemplateTitleTap(event, templateId, el) {
  if (!el || el.dataset.renaming === '1') return;
  const now = Date.now();
  const lastTap = el._lastTapTime || 0;
  el._lastTapTime = now;
  if (now - lastTap > 0 && now - lastTap <= 380) {
    event.preventDefault();
    el._lastTapTime = 0;
    startInlineTemplateRename(templateId, el);
  }
}
window.handleTemplateTitleTap = handleTemplateTitleTap;

// Inline double-click / double-tap rename for template card title
function startInlineTemplateRename(templateId, h4El) {
  if (!h4El || h4El.dataset.renaming === '1') return;

  const cachedTmpl = Array.isArray(window.broadcastTemplates)
    ? window.broadcastTemplates.find(t => String(t.id) === String(templateId))
    : null;
  const originalName = (cachedTmpl && cachedTmpl.name) ? cachedTmpl.name : h4El.textContent.trim();

  h4El.dataset.renaming = '1';
  h4El.classList.remove('truncate');

  const input = document.createElement('input');
  input.type = 'text';
  input.value = originalName;
  input.maxLength = 120;
  input.className = 'w-full bg-dark-900 text-white px-2.5 py-1 border border-primary rounded-lg text-sm sm:text-base font-bold focus:outline-none focus:ring-2 focus:ring-primary/30';
  input.onclick = (e) => e.stopPropagation();

  h4El.innerHTML = '';
  h4El.appendChild(input);
  input.focus();
  input.select();

  let finished = false;
  const restoreDisplay = (displayName) => {
    h4El.dataset.renaming = '0';
    h4El.classList.add('truncate');
    h4El.textContent = displayName;
    h4El.title = `${displayName} (Klik 2x untuk rename)`;
  };

  const commitRename = async () => {
    if (finished) return;
    finished = true;
    const newName = input.value.trim();
    if (!newName || newName === originalName) {
      restoreDisplay(originalName);
      return;
    }

    input.disabled = true;
    try {
      const resp = await fetch(`/api/youtube/templates/${encodeURIComponent(templateId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify({ name: newName })
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Gagal mengganti nama template');
      }
      if (cachedTmpl) cachedTmpl.name = newName;
      restoreDisplay(newName);
      if (typeof showToast === 'function') {
        showToast(`✓ Nama template diubah menjadi "${newName}"`, 'success');
      }
    } catch (err) {
      console.error('[TemplateRename] Error:', err);
      restoreDisplay(originalName);
      if (typeof showToast === 'function') {
        showToast(err.message || 'Gagal mengganti nama template', 'error');
      }
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (finished) return;
      finished = true;
      restoreDisplay(originalName);
    }
  });
  input.addEventListener('blur', () => {
    commitRename();
  });
}
window.startInlineTemplateRename = startInlineTemplateRename;

// Create Template Modal
function openCreateTemplateModal() {
  closeTemplateLibraryModal();
  const modal = document.getElementById('createTemplateModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }

  // Restore preferred account so template flow is independent from global primary account
  const restoredAccountId = restorePreferredAccount('templateAccountSelect');

  // Load stream keys for the selected account
  const accountId = restoredAccountId || document.getElementById('templateAccountSelect').value;
  if (accountId) {
    fetchTemplateStreamKeys(accountId);
  }

  // Load thumbnail folders for template modal
  loadTemplateThumbnailFolders();

  // Load title folders for template modal
  loadTemplateTitleFolders();

  // Load video and audio media options for template modal
  loadTemplateMediaOptions();
}

// Load thumbnail folders for template modal
async function loadTemplateThumbnailFolders(selectedFolder = null) {
  const select = document.getElementById('templateThumbnailFolder');
  if (!select) return;

  try {
    const response = await fetch('/api/thumbnail-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Clear and rebuild options
    select.innerHTML = '<option value="">-- Pilih Folder Thumbnail --</option>';

    // Add root folder option
    const rootOption = document.createElement('option');
    rootOption.value = '__ROOT__';
    rootOption.textContent = '📁 Root (Folder Utama)';
    select.appendChild(rootOption);

    if (data.success && data.folders && data.folders.length > 0) {
      data.folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.name;
        option.textContent = `📂 ${folder.name} (${folder.count || 0} thumbnails)`;
        select.appendChild(option);
      });
    }

    // Pre-select folder if provided
    if (selectedFolder !== null) {
      if (selectedFolder === '' || selectedFolder === '__ROOT__') {
        select.value = '__ROOT__';
      } else {
        select.value = selectedFolder;
      }
      // Show preview
      onTemplateThumbnailFolderChange(select.value);
    }

    console.log('[loadTemplateThumbnailFolders] Loaded', data.folders?.length || 0, 'folders, selected:', selectedFolder);
  } catch (error) {
    console.error('Error loading thumbnail folders:', error);
    select.innerHTML = '<option value="">Error loading folders</option>';
  }
}

// Load title folders for template modal
async function loadTemplateTitleFolders(selectedFolderId = null) {
  const select = document.getElementById('templateTitleFolder');
  if (!select) return;

  try {
    const response = await fetch('/api/title-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Clear and rebuild options
    select.innerHTML = '<option value="">-- Semua Judul (Tanpa Filter Folder) --</option>';

    if (data.success && data.folders && data.folders.length > 0) {
      data.folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.id;
        option.textContent = `📂 ${folder.name} (${folder.title_count || 0} judul)`;
        select.appendChild(option);
      });
    }

    // Pre-select folder if provided
    if (selectedFolderId) {
      select.value = selectedFolderId;
    }

    console.log('[loadTemplateTitleFolders] Loaded', data.folders?.length || 0, 'folders, selected:', selectedFolderId);
  } catch (error) {
    console.error('Error loading title folders:', error);
    select.innerHTML = '<option value="">Error loading folders</option>';
  }
}

// Load video and audio media options for create template modal
async function loadTemplateMediaOptions() {
  const videoSelect = document.getElementById('templateVideoId');
  const audioSelect = document.getElementById('templateAudioId');

  if (videoSelect) {
    videoSelect.innerHTML = '<option value="">-- Memuat galeri video... --</option>';
    try {
      const res = await fetch('/api/videos', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const videos = data.videos || (Array.isArray(data) ? data : []);
      videoSelect.innerHTML = '<option value="">-- Pilih Video dari Galeri (Opsional) --</option>';
      videos.forEach(v => {
        const durSec = parseInt(v.duration, 10) || 0;
        const durText = durSec > 0 ? ` (${Math.floor(durSec / 60)}m ${durSec % 60}s)` : '';
        const opt = document.createElement('option');
        opt.value = v.id;
        opt.textContent = (v.title || v.filename || `Video #${v.id}`) + durText;
        opt.dataset.durationSeconds = durSec;
        videoSelect.appendChild(opt);
      });

      videoSelect.onchange = function () {
        const chosen = videoSelect.selectedOptions ? videoSelect.selectedOptions[0] : null;
        const durSec = chosen ? parseInt(chosen.dataset.durationSeconds, 10) : 0;
        if (durSec > 0) {
          const hInput = document.getElementById('templateDurationHours');
          const mInput = document.getElementById('templateDurationMinutes');
          if (hInput && mInput && parseInt(hInput.value, 10) === 0 && parseInt(mInput.value, 10) === 0) {
            hInput.value = Math.floor(durSec / 3600);
            mInput.value = Math.ceil((durSec % 3600) / 60);
          }
        }
      };
    } catch (e) {
      console.warn('Failed to load videos for template:', e);
      videoSelect.innerHTML = '<option value="">-- Pilih Video dari Galeri (Opsional) --</option>';
    }
  }

  if (audioSelect) {
    try {
      const res = await fetch('/api/audios', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const audios = data.audios || (Array.isArray(data) ? data : []);
      audioSelect.innerHTML = '<option value="">-- Suara Video Asli (Default) --</option>';
      audios.forEach(a => {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = a.title || a.filename || `Audio #${a.id}`;
        audioSelect.appendChild(opt);
      });
    } catch (e) {
      console.warn('Failed to load audios for template:', e);
    }
  }
}

// Load video and audio media options for edit template modal
async function loadEditTemplateMediaOptions(selectedVideoId = null, selectedAudioId = null) {
  const videoSelect = document.getElementById('editTemplateVideoId');
  const audioSelect = document.getElementById('editTemplateAudioId');

  if (videoSelect) {
    videoSelect.innerHTML = '<option value="">-- Memuat galeri video... --</option>';
    try {
      const res = await fetch('/api/videos', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const videos = data.videos || (Array.isArray(data) ? data : []);
      videoSelect.innerHTML = '<option value="">-- Pilih Video dari Galeri (Opsional) --</option>';
      videos.forEach(v => {
        const durSec = parseInt(v.duration, 10) || 0;
        const durText = durSec > 0 ? ` (${Math.floor(durSec / 60)}m ${durSec % 60}s)` : '';
        const opt = document.createElement('option');
        opt.value = v.id;
        opt.textContent = (v.title || v.filename || `Video #${v.id}`) + durText;
        if (selectedVideoId && String(v.id) === String(selectedVideoId)) {
          opt.selected = true;
        }
        videoSelect.appendChild(opt);
      });

      videoSelect.onchange = function () {
        const chosen = videoSelect.selectedOptions ? videoSelect.selectedOptions[0] : null;
        const durSec = chosen ? parseInt(chosen.dataset.durationSeconds, 10) : 0;
        if (durSec > 0) {
          const hInput = document.getElementById('editTemplateDurationHours');
          const mInput = document.getElementById('editTemplateDurationMinutes');
          if (hInput && mInput && parseInt(hInput.value, 10) === 0 && parseInt(mInput.value, 10) === 0) {
            hInput.value = Math.floor(durSec / 3600);
            mInput.value = Math.ceil((durSec % 3600) / 60);
          }
        }
      };
    } catch (e) {
      console.warn('Failed to load videos for edit template:', e);
      videoSelect.innerHTML = '<option value="">-- Pilih Video dari Galeri (Opsional) --</option>';
    }
  }

  if (audioSelect) {
    try {
      const res = await fetch('/api/audios', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const audios = data.audios || (Array.isArray(data) ? data : []);
      audioSelect.innerHTML = '<option value="">-- Suara Video Asli (Default) --</option>';
      audios.forEach(a => {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = a.title || a.filename || `Audio #${a.id}`;
        if (selectedAudioId && String(a.id) === String(selectedAudioId)) {
          opt.selected = true;
        }
        audioSelect.appendChild(opt);
      });
    } catch (e) {
      console.warn('Failed to load audios for edit template:', e);
    }
  }
}

// Global helper to autofill template duration from selected video in galleries
function autoFillTemplateDurationFromVideo(videoSelectId, hoursInputId, minsInputId) {
  const videoSelect = document.getElementById(videoSelectId);
  const hoursInput = document.getElementById(hoursInputId);
  const minsInput = document.getElementById(minsInputId);
  if (!videoSelect || !hoursInput || !minsInput) return;

  const selectedOpt = videoSelect.selectedOptions ? videoSelect.selectedOptions[0] : null;
  let durSec = selectedOpt ? parseInt(selectedOpt.dataset.durationSeconds, 10) : 0;

  if (!durSec && videoSelect.value && Array.isArray(window.allStudioVideos)) {
    const v = window.allStudioVideos.find(x => String(x.id) === String(videoSelect.value));
    if (v && v.duration) durSec = parseInt(v.duration, 10);
  }

  if (durSec > 0) {
    const totalMins = Math.ceil(durSec / 60);
    hoursInput.value = Math.floor(totalMins / 60);
    minsInput.value = totalMins % 60;
    if (typeof showToast === 'function') {
      showToast(`Durasi disesuaikan dengan video: ${hoursInput.value} jam ${minsInput.value} menit`, 'success');
    }
  } else {
    if (typeof showToast === 'function') {
      showToast('Pilih video yang valid terlebih dahulu dari galeri.', 'warning');
    }
  }
}
window.autoFillTemplateDurationFromVideo = autoFillTemplateDurationFromVideo;

// Handle thumbnail folder change in template modal
async function onTemplateThumbnailFolderChange(folderValue) {
  const previewContainer = document.getElementById('templateThumbnailFolderPreview');
  const imagesContainer = document.getElementById('templateThumbnailFolderImages');

  if (!previewContainer || !imagesContainer) return;

  if (!folderValue) {
    previewContainer.classList.add('hidden');
    return;
  }

  // Convert __ROOT__ to empty string for API
  const folder = folderValue === '__ROOT__' ? '' : folderValue;

  try {
    let url = '/api/thumbnails';
    if (folder) {
      url += `?folder=${encodeURIComponent(folder)}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.thumbnails && data.thumbnails.length > 0) {
      previewContainer.classList.remove('hidden');
      imagesContainer.innerHTML = data.thumbnails.slice(0, 5).map((thumb, i) => `
        <div class="w-12 h-8 flex-shrink-0 rounded overflow-hidden border border-gray-600 relative">
          <img src="${thumb.url}" class="w-full h-full object-cover" alt="Thumb ${i + 1}">
          <span class="absolute bottom-0 right-0 bg-black/70 text-[8px] text-white px-0.5">${i + 1}</span>
        </div>
      `).join('') + (data.thumbnails.length > 5 ? `<span class="text-xs text-gray-500 self-center">+${data.thumbnails.length - 5} more</span>` : '');
    } else {
      previewContainer.classList.remove('hidden');
      imagesContainer.innerHTML = '<span class="text-xs text-yellow-400">⚠️ Folder kosong - tidak ada thumbnail</span>';
    }
  } catch (error) {
    console.error('Error loading folder preview:', error);
    previewContainer.classList.add('hidden');
  }
}

// Fetch stream keys for template modal
async function fetchTemplateStreamKeys(accountId) {
  const select = document.getElementById('templateStreamKeySelect');
  const loading = document.getElementById('templateStreamKeyLoading');

  if (!select) return;

  if (loading) loading.classList.remove('hidden');

  try {
    const response = await fetch(`/api/youtube/streams?accountId=${accountId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Clear existing options except first
    select.innerHTML = '<option value="">-- Select Stream Key (Optional) --</option>';

    if (data.success && data.streams && data.streams.length > 0) {
      data.streams.forEach(stream => {
        const option = document.createElement('option');
        option.value = stream.id;
        option.dataset.streamKey = stream.streamKey || '';
        option.textContent = `${stream.title} (${stream.resolution} @ ${stream.frameRate})`;
        select.appendChild(option);
      });
    }
  } catch (error) {
    console.error('Error fetching stream keys:', error);
  } finally {
    if (loading) loading.classList.add('hidden');
  }
}

// Handle account change in template modal
function onTemplateAccountChange(accountId) {
  if (accountId) {
    savePreferredAccount('templateAccountSelect', accountId);
    fetchTemplateStreamKeys(accountId);
  }
}

function closeCreateTemplateModal() {
  const modal = document.getElementById('createTemplateModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  document.getElementById('createTemplateForm').reset();
  // Reset recurring fields
  resetRecurringFields();
  // Reset edit mode
  delete document.getElementById('createTemplateForm').dataset.editId;
  document.getElementById('createTemplateBtn').innerHTML = '<i class="ti ti-template"></i><span>Create Template</span>';
  document.querySelector('#createTemplateModal h3').textContent = 'Create New Template';
}

// Create Template Form Handler
const createTemplateForm = document.getElementById('createTemplateForm');
if (createTemplateForm) {
  createTemplateForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Validate recurring config
    if (!validateRecurringConfig()) {
      return;
    }

    // Validate thumbnail folder is selected
    const thumbnailFolderSelect = document.getElementById('templateThumbnailFolder');
    const thumbnailFolderValue = thumbnailFolderSelect ? thumbnailFolderSelect.value : null;

    if (!thumbnailFolderValue) {
      showToast('Pilih folder thumbnail terlebih dahulu!', 'error');
      if (thumbnailFolderSelect) thumbnailFolderSelect.focus();
      return;
    }

    const createBtn = document.getElementById('createTemplateBtn');
    const originalText = createBtn.innerHTML;
    createBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Creating...';
    createBtn.disabled = true;

    try {
      // Get recurring data
      const recurringData = getRecurringDataFromForm();

      // Convert __ROOT__ to empty string for backend
      // Empty string means root folder (thumbnails without subfolder)
      const thumbnailFolder = thumbnailFolderValue === '__ROOT__' ? '' : thumbnailFolderValue;

      // Get title folder ID
      const titleFolderSelect = document.getElementById('templateTitleFolder');
      const titleFolderId = titleFolderSelect ? (titleFolderSelect.value || null) : null;

      const templateStreamSelect = document.getElementById('templateStreamKeySelect');
      const templateChosenStreamId = templateStreamSelect ? (templateStreamSelect.value || null) : null;
      const templateChosenOpt = templateStreamSelect?.selectedOptions ? templateStreamSelect.selectedOptions[0] : null;
      const templateChosenStreamKey = templateChosenOpt?.dataset?.streamKey || null;

      let durHours = parseInt(document.getElementById('templateDurationHours')?.value, 10) || 0;
      let durMins = parseInt(document.getElementById('templateDurationMinutes')?.value, 10) || 0;
      let totalDurMins = (durHours * 60) + durMins;
      const videoId = document.getElementById('templateVideoId')?.value || null;

      // Fallback durasi dari video jika durasi belum diisi (0 0)
      if (totalDurMins === 0 && videoId) {
        const vidOpt = document.getElementById('templateVideoId')?.selectedOptions?.[0];
        const vidDurSec = vidOpt ? parseInt(vidOpt.dataset.durationSeconds, 10) : 0;
        if (vidDurSec > 0) {
          totalDurMins = Math.ceil(vidDurSec / 60);
          durHours = Math.floor(totalDurMins / 60);
          durMins = totalDurMins % 60;
        } else if (Array.isArray(window.allStudioVideos)) {
          const foundV = window.allStudioVideos.find(v => String(v.id) === String(videoId));
          if (foundV && foundV.duration > 0) {
            totalDurMins = Math.ceil(foundV.duration / 60);
            durHours = Math.floor(totalDurMins / 60);
            durMins = totalDurMins % 60;
          }
        }
      }

      const audioId = document.getElementById('templateAudioId')?.value || null;
      const loopVideo = document.getElementById('templateLoopVideo')?.checked !== false;
      const dualStream = !!document.getElementById('templateDualStream')?.checked;
      const alteredContent = !!document.getElementById('templateAlteredContent')?.checked;

      const templateData = {
        name: document.getElementById('templateName').value,
        accountId: document.getElementById('templateAccountSelect').value,
        title: document.getElementById('templateTitle').value,
        description: document.getElementById('templateDescription').value,
        privacyStatus: document.getElementById('templatePrivacyStatus').value,
        categoryId: document.getElementById('templateCategoryId').value || '22',
        streamId: templateChosenStreamId,
        streamKey: templateChosenStreamKey,
        videoId: videoId,
        audioId: audioId,
        durationHours: durHours,
        durationMinutes: durMins,
        streamDurationMinutes: totalDurMins,
        loopVideo: loopVideo,
        dualStream: dualStream,
        alteredContent: alteredContent,
        // IMPORTANT: Use the selected folder from the dropdown, NOT currentThumbnailFolder
        thumbnailFolder: thumbnailFolder,
        pinnedThumbnail: document.getElementById('templatePinnedThumbnail')?.value || document.getElementById('pinnedThumbnail')?.value || null,
        // Title folder for rotation
        titleFolderId: titleFolderId,
        // Include recurring data
        recurringEnabled: recurringData.recurring_enabled,
        recurringPattern: recurringData.recurring_pattern,
        recurringTime: recurringData.recurring_time,
        recurringDays: recurringData.recurring_days
      };

      console.log('[createTemplate] Sending template data:', templateData);
      console.log('[createTemplate] thumbnailFolder value:', thumbnailFolder, '(from select:', thumbnailFolderValue, ')');
      console.log('[createTemplate] titleFolderId value:', titleFolderId);

      // Check if editing
      const editId = createTemplateForm.dataset.editId;
      const url = editId ? `/api/youtube/templates/${editId}` : '/api/youtube/templates';
      const method = editId ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(templateData)
      });

      const data = await response.json();

      console.log('[createTemplate] Response:', data);

      if (data.success) {
        showToast(editId ? 'Template updated successfully!' : 'Template created successfully!');
        closeCreateTemplateModal();
        openTemplateLibraryModal();
      } else {
        showToast(data.error || 'Failed to create template', 'error');
      }
    } catch (error) {
      console.error('[createTemplate] Error:', error);
      showToast('An error occurred', 'error');
    } finally {
      createBtn.innerHTML = originalText;
      createBtn.disabled = false;
    }
  });
}

function toggleSaveTemplateScheduleFields(type) {
  const timeContainer = document.getElementById('saveTemplateRecurringTimeContainer');
  const daysContainer = document.getElementById('saveTemplateRecurringDaysContainer');
  if (timeContainer) {
    if (type === 'daily' || type === 'weekly') {
      timeContainer.classList.remove('hidden');
    } else {
      timeContainer.classList.add('hidden');
    }
  }
  if (daysContainer) {
    if (type === 'weekly') {
      daysContainer.classList.remove('hidden');
    } else {
      daysContainer.classList.add('hidden');
    }
  }
}
window.toggleSaveTemplateScheduleFields = toggleSaveTemplateScheduleFields;

// Load title folders for Save as Template Modal
async function loadSaveTemplateTitleFolders(selectedFolderId = null) {
  const select = document.getElementById('saveTemplateTitleFolder');
  if (!select) return;
  try {
    const response = await fetch('/api/title-folders', {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();
    select.innerHTML = '<option value="">-- Semua Judul (Tanpa Filter Folder) --</option>';
    if (data.success && Array.isArray(data.folders)) {
      window.titleFolders = data.folders;
      data.folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.id;
        option.textContent = `📂 ${folder.name} (${folder.title_count || 0} judul)`;
        select.appendChild(option);
      });
    }
    if (selectedFolderId) {
      select.value = selectedFolderId;
    }
  } catch (error) {
    console.error('Error loading title folders for save template:', error);
  }
}

// Helper: Realtime duration summary updater for Save as Template Modal
function updateSaveTemplateDurationSummary() {
  const durHInput = document.getElementById('saveTemplateDurationHours');
  const durMInput = document.getElementById('saveTemplateDurationMinutes');
  const prevDurEl = document.getElementById('previewDuration');
  if (!prevDurEl) return;
  const h = parseInt(durHInput?.value, 10) || 0;
  const m = parseInt(durMInput?.value, 10) || 0;
  const total = (h * 60) + m;
  if (total > 0) {
    prevDurEl.textContent = `${h > 0 ? h + ' Jam ' : ''}${m > 0 ? m + ' Menit' : (h === 0 ? '0 Menit' : '')}`.trim();
    prevDurEl.className = 'text-emerald-400 font-medium';
  } else {
    prevDurEl.textContent = '0 Jam 0 Menit (⚠️ Tak terbatas / Unlimited)';
    prevDurEl.className = 'text-red-400 font-medium';
  }
}
window.updateSaveTemplateDurationSummary = updateSaveTemplateDurationSummary;

// Helper: Auto-fill video file duration for Save as Template Modal
function autoFillSaveTemplateVideoDuration() {
  const totalMins = window._lastSaveTemplateVideoDurationMins || 0;
  if (totalMins > 0) {
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    const durHInput = document.getElementById('saveTemplateDurationHours');
    const durMInput = document.getElementById('saveTemplateDurationMinutes');
    if (durHInput) durHInput.value = h;
    if (durMInput) durMInput.value = m;
    updateSaveTemplateDurationSummary();
    if (typeof showToast === 'function') {
      showToast(`Durasi otomatis diisi dari file video: ${h} jam ${m} menit`, 'info');
    }
  }
}
window.autoFillSaveTemplateVideoDuration = autoFillSaveTemplateVideoDuration;

// Save as Template Modal
function openSaveAsTemplateModal(broadcastId, accountId, title, privacyStatus) {
  const modal = document.getElementById('saveAsTemplateModal');
  if (!modal) return;
  const row = document.querySelector(`.broadcast-row[data-broadcast-id="${broadcastId}"]`);
  const resolvedTitle = title || row?.querySelector('.truncate')?.textContent?.trim() || '-';
  document.getElementById('saveTemplateBroadcastId').value = broadcastId;
  document.getElementById('saveTemplateAccountId').value = accountId;
  document.getElementById('previewTitle').textContent = resolvedTitle;
  document.getElementById('previewPrivacy').textContent = privacyStatus || '-';

  // Read existing data from row data-broadcast
  let bData = {};
  if (row && row.dataset && row.dataset.broadcast) {
    try {
      bData = JSON.parse(row.dataset.broadcast);
    } catch (e) { }
  }

  // Load title folders and preselect if broadcast has folder
  loadSaveTemplateTitleFolders(bData.titleFolderId || bData.title_folder_id || null);

  // Populate streamKey & media info
  const streamKeyInput = document.getElementById('saveTemplateStreamKey');
  if (streamKeyInput) {
    streamKeyInput.value = bData.streamKey || '';
  }

  const streamIdInput = document.getElementById('saveTemplateStreamId');
  if (streamIdInput) {
    streamIdInput.value = bData.streamId || '';
  }

  const videoIdInput = document.getElementById('saveTemplateVideoId');
  if (videoIdInput) {
    videoIdInput.value = bData.videoId || '';
  }

  const audioIdInput = document.getElementById('saveTemplateAudioId');
  if (audioIdInput) {
    audioIdInput.value = bData.audioId || '';
  }

  // Video title and duration lookup from allStudioVideos
  let vTitle = bData.videoTitle || '';
  let videoDurationSecs = 0;
  if (bData.videoId && Array.isArray(window.allStudioVideos)) {
    const foundVid = window.allStudioVideos.find(v => String(v.id) === String(bData.videoId));
    if (foundVid) {
      if (!vTitle) vTitle = foundVid.title || foundVid.name;
      if (foundVid.duration) {
        videoDurationSecs = Math.round(Number(foundVid.duration));
      }
    }
  }
  const videoTitleEl = document.getElementById('saveTemplateVideoTitle');
  if (videoTitleEl) {
    videoTitleEl.textContent = vTitle || (bData.videoId ? `Video #${bData.videoId}` : 'Tidak ada video dipilih');
    videoTitleEl.title = videoTitleEl.textContent;
  }

  // Audio title lookup
  let aTitle = bData.audioTitle || '';
  if (!aTitle && bData.audioId && Array.isArray(window.allStudioAudios)) {
    const foundAud = window.allStudioAudios.find(a => String(a.id) === String(bData.audioId));
    if (foundAud) aTitle = foundAud.title || foundAud.name;
  }
  const audioTitleEl = document.getElementById('saveTemplateAudioTitle');
  if (audioTitleEl) {
    audioTitleEl.textContent = aTitle || (bData.audioId ? `Audio #${bData.audioId}` : 'Audio bawaan video / default');
    audioTitleEl.title = audioTitleEl.textContent;
  }

  // Calculate duration accurately from broadcast data
  let durMins = parseInt(bData.streamDurationMinutes) || parseInt(bData.duration) || 0;
  let durHours = parseInt(bData.streamDurationHours) || Math.floor(durMins / 60);
  let remMins = durMins % 60;

  // If broadcast duration is 0, but a video file with duration exists, prefill with video duration!
  if (durMins === 0 && videoDurationSecs > 0) {
    durMins = Math.max(1, Math.round(videoDurationSecs / 60));
    durHours = Math.floor(durMins / 60);
    remMins = durMins % 60;
  }

  // Populate duration inputs
  const durHInput = document.getElementById('saveTemplateDurationHours');
  const durMInput = document.getElementById('saveTemplateDurationMinutes');
  const loopVideoCheckbox = document.getElementById('saveTemplateLoopVideo');
  if (durHInput) durHInput.value = durHours;
  if (durMInput) durMInput.value = remMins;
  if (loopVideoCheckbox) loopVideoCheckbox.checked = bData.loopVideo !== false && bData.loop_video !== false;

  // Video duration badge & autofill helper button
  const vHint = document.getElementById('saveTemplateVideoDurationHint');
  const vVal = document.getElementById('saveTemplateVideoDurationVal');
  const autoBtn = document.getElementById('saveTemplateAutoFillVideoDurBtn');
  if (videoDurationSecs > 0) {
    const vHours = Math.floor(videoDurationSecs / 3600);
    const vMinutes = Math.floor((videoDurationSecs % 3600) / 60);
    const vSecs = videoDurationSecs % 60;
    const vFormatted = vHours > 0
      ? `${vHours}:${String(vMinutes).padStart(2, '0')}:${String(vSecs).padStart(2, '0')}`
      : `${vMinutes}:${String(vSecs).padStart(2, '0')}`;
    if (vVal) vVal.textContent = vFormatted;
    if (vHint) vHint.classList.remove('hidden');
    if (autoBtn) autoBtn.classList.remove('hidden');
    window._lastSaveTemplateVideoDurationMins = Math.max(1, Math.round(videoDurationSecs / 60));
  } else {
    if (vHint) vHint.classList.add('hidden');
    if (autoBtn) autoBtn.classList.add('hidden');
    window._lastSaveTemplateVideoDurationMins = 0;
  }

  // Update summary preview
  updateSaveTemplateDurationSummary();

  // Schedule setup
  const schedSelect = document.getElementById('saveTemplateScheduleType');
  const initialSchedType = (bData.scheduleType === 'daily' || bData.scheduleType === 'weekly') ? bData.scheduleType : 'once';
  if (schedSelect) {
    schedSelect.value = initialSchedType;
  }

  // Jam Siaran
  const timeInput = document.getElementById('saveTemplateRecurringTime');
  if (timeInput) {
    if (bData.recurringTime) {
      timeInput.value = bData.recurringTime;
    } else if (bData.scheduledStartTime) {
      try {
        const d = new Date(bData.scheduledStartTime);
        if (!isNaN(d.getTime())) {
          const h = String(d.getHours()).padStart(2, '0');
          const m = String(d.getMinutes()).padStart(2, '0');
          timeInput.value = `${h}:${m}`;
        }
      } catch (e) { }
    } else {
      timeInput.value = '13:00';
    }
  }

  // Hari Siaran
  const daysCheckboxes = document.querySelectorAll('input[name="saveTemplateDays"]');
  let activeDays = bData.scheduleDays;
  if (typeof activeDays === 'string') {
    try { activeDays = JSON.parse(activeDays); } catch (e) { activeDays = [activeDays]; }
  }
  if (!Array.isArray(activeDays) || activeDays.length === 0) {
    activeDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  }
  const activeDaysLower = activeDays.map(d => String(d).toLowerCase());
  daysCheckboxes.forEach(cb => {
    cb.checked = activeDaysLower.includes(cb.value.toLowerCase());
  });

  toggleSaveTemplateScheduleFields(initialSchedType);

  modal.classList.remove('hidden');
  modal.style.display = 'block';
}

function closeSaveAsTemplateModal() {
  const modal = document.getElementById('saveAsTemplateModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  const form = document.getElementById('saveAsTemplateForm');
  if (form) form.reset();
}

// Save as Template Form Handler
const saveAsTemplateForm = document.getElementById('saveAsTemplateForm');
if (saveAsTemplateForm) {
  saveAsTemplateForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const saveBtn = document.getElementById('saveTemplateBtn');
    const originalText = saveBtn.innerHTML;
    saveBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Menyimpan...';
    saveBtn.disabled = true;

    try {
      const broadcastId = document.getElementById('saveTemplateBroadcastId').value;
      const accountId = document.getElementById('saveTemplateAccountId').value;
      const name = document.getElementById('saveTemplateName').value;

      console.log('[saveAsTemplate] Fetching broadcast details for:', broadcastId);

      // Fallback: check DOM row dataset
      const rowEl = document.querySelector(`.broadcast-row[data-broadcast-id="${broadcastId}"]`);
      let rowData = {};
      if (rowEl && rowEl.dataset && rowEl.dataset.broadcast) {
        try {
          rowData = JSON.parse(rowEl.dataset.broadcast);
        } catch (e) { }
      }

      // Fetch broadcast details first
      let broadcast = null;
      try {
        const broadcastResponse = await fetch(`/api/youtube/broadcasts?accountId=${accountId}`, {
          headers: {
            'X-CSRF-Token': getCsrfToken()
          }
        });
        const broadcastData = await broadcastResponse.json();
        if (broadcastData.success && Array.isArray(broadcastData.broadcasts)) {
          broadcast = broadcastData.broadcasts.find(b => b.id === broadcastId);
        }
      } catch (fetchErr) {
        console.warn('[saveAsTemplate] Error querying broadcast list from API:', fetchErr.message);
      }

      // Fallback: If not found in API response, use rowData from DOM
      if (!broadcast) {
        console.log('[saveAsTemplate] Broadcast not in API response, falling back to rowData from table row');
        broadcast = {
          id: broadcastId,
          title: document.getElementById('previewTitle')?.textContent?.trim() || rowData.title || '',
          description: rowData.description || '',
          privacyStatus: document.getElementById('previewPrivacy')?.textContent?.trim()?.toLowerCase() || rowData.privacyStatus || 'unlisted',
          streamId: rowData.streamId || null,
          streamKey: rowData.streamKey || '',
          thumbnailPath: rowData.thumbnailPath || null,
          thumbnailFolder: rowData.thumbnailFolder || null,
          tags: rowData.tags || null,
          videoId: rowData.videoId || null,
          audioId: rowData.audioId || null,
          duration: rowData.duration || rowData.streamDurationMinutes || 0,
          loopVideo: rowData.loopVideo !== false
        };
      }

      console.log('[saveAsTemplate] Found broadcast:', {
        id: broadcast.id,
        title: broadcast.title,
        streamId: broadcast.streamId,
        streamKey: broadcast.streamKey ? '***' : 'none',
        thumbnailPath: broadcast.thumbnailPath
      });

      // Gather form inputs
      const streamKeyInput = document.getElementById('saveTemplateStreamKey');
      const resolvedStreamKey = streamKeyInput ? streamKeyInput.value.trim() : (broadcast.streamKey || rowData.streamKey || '');

      const schedTypeInput = document.getElementById('saveTemplateScheduleType');
      const chosenSchedType = schedTypeInput ? schedTypeInput.value : (broadcast.scheduleType || rowData.scheduleType || 'once');
      const isRecurring = (chosenSchedType === 'daily' || chosenSchedType === 'weekly');

      let chosenRecurringTime = null;
      if (isRecurring) {
        chosenRecurringTime = document.getElementById('saveTemplateRecurringTime')?.value || '13:00';
      }

      let chosenDays = null;
      if (chosenSchedType === 'weekly') {
        chosenDays = Array.from(document.querySelectorAll('input[name="saveTemplateDays"]:checked'))
          .map(cb => cb.value.toLowerCase());
        if (chosenDays.length === 0) {
          chosenDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
        }
      }

      const videoIdInput = document.getElementById('saveTemplateVideoId');
      const chosenVideoId = (videoIdInput && videoIdInput.value) ? videoIdInput.value : (broadcast.videoId || rowData.videoId || broadcast.video_id || null);

      const audioIdInput = document.getElementById('saveTemplateAudioId');
      const chosenAudioId = (audioIdInput && audioIdInput.value) ? audioIdInput.value : (broadcast.audioId || rowData.audioId || broadcast.audio_id || null);

      const titleFolderInput = document.getElementById('saveTemplateTitleFolder');
      const chosenTitleFolderId = (titleFolderInput && titleFolderInput.value) ? titleFolderInput.value : (broadcast.titleFolderId || broadcast.title_folder_id || rowData.titleFolderId || rowData.title_folder_id || null);

      // Parse user-specified duration from modal inputs (STRICT & PRECISE)
      const inputHoursEl = document.getElementById('saveTemplateDurationHours');
      const inputMinutesEl = document.getElementById('saveTemplateDurationMinutes');
      const inputLoopEl = document.getElementById('saveTemplateLoopVideo');

      let durHours = inputHoursEl ? (parseInt(inputHoursEl.value, 10) || 0) : 0;
      let remMins = inputMinutesEl ? (parseInt(inputMinutesEl.value, 10) || 0) : 0;
      let durMins = (durHours * 60) + remMins;

      // Fallback 1: check broadcast or row data if input was left 0
      if (durMins === 0) {
        durMins = parseInt(broadcast.streamDurationMinutes) || parseInt(broadcast.stream_duration_minutes) || parseInt(broadcast.duration) || 0;
        if (durMins === 0 && rowData) {
          durMins = parseInt(rowData.streamDurationMinutes) || parseInt(rowData.duration) || 0;
          durHours = parseInt(rowData.streamDurationHours) || Math.floor(durMins / 60);
          remMins = durMins % 60;
        } else if (durMins > 0) {
          durHours = parseInt(broadcast.streamDurationHours) || Math.floor(durMins / 60);
          remMins = durMins % 60;
        }
      }

      // Fallback 2: check video duration from gallery if still 0
      if (durMins === 0 && chosenVideoId && Array.isArray(window.allStudioVideos)) {
        const foundVid = window.allStudioVideos.find(v => String(v.id) === String(chosenVideoId));
        if (foundVid && foundVid.duration) {
          const vSecs = Math.round(Number(foundVid.duration));
          if (vSecs > 0) {
            durMins = Math.max(1, Math.round(vSecs / 60));
            durHours = Math.floor(durMins / 60);
            remMins = durMins % 60;
            console.log(`[saveAsTemplate] Auto-saved duration from video file: ${durHours}h ${remMins}m (${durMins} mins)`);
          }
        }
      }

      const loopVideoVal = inputLoopEl ? inputLoopEl.checked : (broadcast.loopVideo !== false && broadcast.loop_video !== false);

      // Keep streamId and streamKey intact so the stream key can be reused without creating new stream
      const rawStreamId = broadcast.streamId || rowData.streamId || null;
      const validStreamId = rawStreamId ? rawStreamId.trim() : null;

      // Create template from broadcast - include ALL data for reuse and automatic live streaming
      const templateData = {
        name: name,
        accountId: accountId,
        broadcastId: broadcast.id,
        title: broadcast.title,
        description: broadcast.description || '',
        privacyStatus: broadcast.privacyStatus || 'unlisted',
        titleFolderId: chosenTitleFolderId || null,
        tags: broadcast.tags || null,
        thumbnailPath: broadcast.thumbnailPath || rowData.thumbnailPath || null,
        pinnedThumbnail: broadcast.pinnedThumbnail || broadcast.thumbnailPath || rowData.thumbnailPath || null,
        thumbnailFolder: (broadcast.thumbnailFolder !== undefined && broadcast.thumbnailFolder !== null) ? broadcast.thumbnailFolder : (rowData.thumbnailFolder !== undefined ? rowData.thumbnailFolder : (currentThumbnailFolder || null)),
        streamId: validStreamId,
        streamKey: resolvedStreamKey || null,  // Save stream key for reuse
        durationHours: durHours,
        durationMinutes: remMins,
        streamDurationMinutes: durMins,
        loopVideo: loopVideoVal,
        videoId: chosenVideoId,
        audioId: chosenAudioId,
        scheduleType: chosenSchedType,
        recurringEnabled: isRecurring,
        recurringPattern: isRecurring ? (chosenSchedType === 'weekly' ? 'weekly' : 'daily') : null,
        recurringTime: chosenRecurringTime,
        recurringDays: chosenDays
      };

      console.log('[saveAsTemplate] Sending templateData:', {
        ...templateData,
        streamKey: templateData.streamKey ? '***' : 'none',
        recurringTime: templateData.recurringTime,
        recurringDays: templateData.recurringDays
      });

      const response = await fetch('/api/youtube/templates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(templateData)
      });

      const data = await response.json();

      if (data.success) {
        console.log('[saveAsTemplate] Template saved successfully with stream_id:', data.template?.stream_id, 'recurring_enabled:', data.template?.recurring_enabled);
        showToast('Template saved successfully!');
        closeSaveAsTemplateModal();
      } else {
        showToast(data.error || 'Failed to save template', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast(error.message || 'An error occurred', 'error');
    } finally {
      saveBtn.innerHTML = originalText;
      saveBtn.disabled = false;
    }
  });
}

// Delete Template
async function deleteTemplate(templateId, templateName) {
  if (!confirm(`Are you sure you want to delete template "${templateName}"?`)) {
    return;
  }

  try {
    const response = await fetch(`/api/youtube/templates/${templateId}`, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Template deleted');
      loadTemplates();
    } else {
      showToast(data.error || 'Failed to delete template', 'error');
    }
  } catch (error) {
    console.error('Error:', error);
    showToast('An error occurred', 'error');
  }
}

// Edit Template - Opens simplified modal for recurring schedule only
async function editTemplate(templateId) {
  try {
    const response = await fetch(`/api/youtube/templates/${templateId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.template) {
      closeTemplateLibraryModal();
      openEditTemplateModal(data.template);
    } else {
      showToast(data.error || 'Failed to load template', 'error');
    }
  } catch (error) {
    console.error('Error:', error);
    showToast('An error occurred', 'error');
  }
}

// Open Edit Template Modal (Recurring Schedule Only)
// ============================================
// SCHEDULE BERTINGKAT & EDIT TEMPLATE LOGIC
// ============================================

window.editRecurringTimesList = [];
window.editingFromRecreateModal = false;

// Render chips for multi-time slots in edit template modal
function renderEditRecurringTimeChips() {
  const container = document.getElementById('editRecurringTimeChips');
  const hiddenInput = document.getElementById('editRecurringTime');
  if (!container) return;

  if (!Array.isArray(window.editRecurringTimesList) || window.editRecurringTimesList.length === 0) {
    container.innerHTML = '<span class="text-xs text-gray-500 italic">Belum ada jam yang ditambahkan</span>';
    if (hiddenInput) hiddenInput.value = '';
    return;
  }

  container.innerHTML = window.editRecurringTimesList.map(time => `
    <span class="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/20 text-primary border border-primary/40 rounded-lg text-xs font-mono font-medium">
      <i class="ti ti-clock text-[10px]"></i>
      ${escapeHtml(time)}
      <button type="button" onclick="removeEditRecurringTimeSlot('${escapeJsString(time)}')"
        class="w-4 h-4 rounded-full flex items-center justify-center hover:bg-red-500/20 hover:text-red-400 transition-colors ml-1 text-sm font-bold"
        title="Hapus jam ini">
        &times;
      </button>
    </span>
  `).join('');

  if (hiddenInput) {
    hiddenInput.value = window.editRecurringTimesList.join(', ');
  }
}

// Add a time slot to schedule bertingkat
function addEditRecurringTimeSlot() {
  const input = document.getElementById('editRecurringTimeInput');
  if (!input || !input.value) {
    showToast('Pilih jam terlebih dahulu', 'warning');
    return;
  }
  const val = input.value.trim();
  if (!/^[0-2]?[0-9]:[0-5][0-9]$/.test(val)) {
    showToast('Format jam tidak valid', 'error');
    return;
  }
  if (!Array.isArray(window.editRecurringTimesList)) {
    window.editRecurringTimesList = [];
  }
  if (!window.editRecurringTimesList.includes(val)) {
    window.editRecurringTimesList.push(val);
    window.editRecurringTimesList.sort((a, b) => {
      const [h1, m1] = a.split(':').map(Number);
      const [h2, m2] = b.split(':').map(Number);
      return (h1 * 60 + m1) - (h2 * 60 + m2);
    });
    renderEditRecurringTimeChips();
    input.value = '';
    showToast(`Jam ${val} ditambahkan`);
  } else {
    showToast(`Jam ${val} sudah ada di daftar`, 'warning');
  }
}

// Remove a time slot from schedule bertingkat
function removeEditRecurringTimeSlot(time) {
  if (!Array.isArray(window.editRecurringTimesList)) return;
  window.editRecurringTimesList = window.editRecurringTimesList.filter(t => t !== time);
  renderEditRecurringTimeChips();
}

// Open Edit Template Modal (Full Broadcast Editor)
async function openEditTemplateModal(template) {
  window.currentEditTemplate = template;

  const idInput = document.getElementById('editTemplateId');
  if (idInput) idInput.value = template.id;

  const nameInput = document.getElementById('editTemplateNameInput');
  if (nameInput) nameInput.value = template.name || '';

  const titleInput = document.getElementById('editTemplateTitle');
  if (titleInput) titleInput.value = template.title || '';

  const descInput = document.getElementById('editTemplateDescription');
  if (descInput) {
    descInput.value = (template.description && !template.description.startsWith('[')) ? template.description : '';
  }

  const privacySelect = document.getElementById('editTemplatePrivacy');
  if (privacySelect) privacySelect.value = template.privacy_status || 'unlisted';

  // Multi-broadcast note
  const multiNote = document.getElementById('editTemplateMultiTitleNote');
  if (multiNote) {
    if (template.isMultiBroadcast || (template.description && template.description.startsWith('['))) {
      multiNote.classList.remove('hidden');
    } else {
      multiNote.classList.add('hidden');
    }
  }

  // Populate duration fields in edit modal
  const editDurHoursInput = document.getElementById('editTemplateDurationHours');
  const editDurMinsInput = document.getElementById('editTemplateDurationMinutes');
  const editLoopCheckbox = document.getElementById('editTemplateLoopVideo');
  const editTotalMins = parseInt(template.stream_duration_minutes) || parseInt(template.duration) || ((parseInt(template.duration_hours) || 0) * 60 + (parseInt(template.duration_minutes) || 0));
  const editHours = parseInt(template.duration_hours) || Math.floor(editTotalMins / 60);
  const editMins = parseInt(template.duration_minutes) || (editTotalMins % 60);

  if (editDurHoursInput) editDurHoursInput.value = editHours || 0;
  if (editDurMinsInput) editDurMinsInput.value = editMins || 0;
  if (editLoopCheckbox) editLoopCheckbox.checked = template.loop_video !== false;

  const editDualStream = document.getElementById('editTemplateDualStream');
  if (editDualStream) editDualStream.checked = !!template.dual_stream;

  const editAlteredContent = document.getElementById('editTemplateAlteredContent');
  if (editAlteredContent) editAlteredContent.checked = !!template.altered_content;

  // Load and preselect video & audio in edit modal
  loadEditTemplateMediaOptions(template.video_id || null, template.audio_id || null);

  // Populate Accounts dropdown
  const accountSelect = document.getElementById('editTemplateAccountSelect');
  if (accountSelect) {
    accountSelect.innerHTML = '<option value="">Memuat channel...</option>';
    try {
      const res = await fetch('/api/youtube/accounts', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const d = await res.json();
      const accounts = (d.success && Array.isArray(d.accounts) && d.accounts.length > 0)
        ? d.accounts
        : (template.available_accounts || []);
      if (accounts.length > 0) {
        accountSelect.innerHTML = accounts.map(acc =>
          `<option value="${acc.id}" ${String(acc.id) === String(template.account_id) ? 'selected' : ''}>${escapeHtml(acc.channelName || 'YouTube Channel')}${acc.isPrimary ? ' (Primary)' : ''}</option>`
        ).join('');
      } else {
        accountSelect.innerHTML = `<option value="${template.account_id}" selected>${escapeHtml(template.channel_name || 'Current Channel')}</option>`;
      }
    } catch (e) {
      accountSelect.innerHTML = `<option value="${template.account_id}" selected>${escapeHtml(template.channel_name || 'Current Channel')}</option>`;
    }
  }

  // Load title folders and pre-select current folder
  loadEditTemplateTitleFolders(template.title_folder_id || null);

  // Load thumbnail folders and pre-select current folder
  loadEditTemplateThumbnailFolders(template.thumbnail_folder !== undefined ? template.thumbnail_folder : null);

  // Set recurring enabled
  const recurringEnabled = document.getElementById('editRecurringEnabled');
  if (recurringEnabled) recurringEnabled.checked = template.recurring_enabled || false;

  // Show/hide recurring fields
  const container = document.getElementById('editRecurringFieldsContainer');
  if (container) {
    if (template.recurring_enabled) {
      container.classList.remove('hidden');
    } else {
      container.classList.add('hidden');
    }
  }

  // Reset pattern radios and set current
  document.querySelectorAll('input[name="editRecurringPattern"]').forEach(radio => radio.checked = false);
  const pattern = template.recurring_pattern || 'daily';
  const patternRadio = document.querySelector(`input[name="editRecurringPattern"][value="${pattern}"]`);
  if (patternRadio) patternRadio.checked = true;

  // Set multi-time slots for schedule bertingkat
  window.editRecurringTimesList = [];
  if (template.recurring_time) {
    const rawTimes = template.recurring_time.split(/[\s,]+/).filter(Boolean);
    window.editRecurringTimesList = rawTimes.filter(t => /^[0-2]?[0-9]:[0-5][0-9]$/.test(t));
  }
  renderEditRecurringTimeChips();

  // Reset and set days for weekly
  document.querySelectorAll('input[name="editRecurringDays"]').forEach(cb => cb.checked = false);
  if (template.recurring_days && Array.isArray(template.recurring_days)) {
    template.recurring_days.forEach(day => {
      const checkbox = document.querySelector(`input[name="editRecurringDays"][value="${day.toLowerCase()}"]`);
      if (checkbox) checkbox.checked = true;
    });
  }

  // Show/hide days container based on pattern
  const daysContainer = document.getElementById('editRecurringDaysContainer');
  if (daysContainer) {
    if (pattern === 'weekly') {
      daysContainer.classList.remove('hidden');
    } else {
      daysContainer.classList.add('hidden');
    }
  }

  // Hide error message
  const daysError = document.getElementById('editRecurringDaysError');
  if (daysError) daysError.classList.add('hidden');

  const modal = document.getElementById('editTemplateModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }
}

function closeEditTemplateModal() {
  const modal = document.getElementById('editTemplateModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  const form = document.getElementById('editTemplateForm');
  if (form) form.reset();
  window.currentEditTemplate = null;
  window.editRecurringTimesList = [];
}

// Trigger editing full broadcast from inside recreate modal
function editCurrentRecreateTemplate() {
  const template = window.currentRecreateTemplate;
  if (!template) return;
  window.editingFromRecreateModal = true;
  closeRecreateFromTemplateModal();
  openEditTemplateModal(template);
}

// Load title folders for edit template modal
async function loadEditTemplateTitleFolders(selectedFolderId = null) {
  const select = document.getElementById('editTemplateTitleFolder');
  if (!select) return;

  try {
    const response = await fetch('/api/title-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Clear and rebuild options
    select.innerHTML = '<option value="">-- Semua Judul (Tanpa Filter Folder) --</option>';

    if (data.success && data.folders && data.folders.length > 0) {
      data.folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.id;
        option.textContent = `📂 ${folder.name} (${folder.title_count || 0} judul)`;
        select.appendChild(option);
      });
    }

    // Pre-select folder if provided
    if (selectedFolderId) {
      select.value = selectedFolderId;
    }

    console.log('[loadEditTemplateTitleFolders] Loaded folders, selected:', selectedFolderId);
  } catch (error) {
    console.error('Error loading title folders:', error);
    select.innerHTML = '<option value="">Error loading folders</option>';
  }
}

// Load thumbnail folders for edit template modal
async function loadEditTemplateThumbnailFolders(selectedFolder = null) {
  const select = document.getElementById('editTemplateThumbnailFolder');
  if (!select) return;

  try {
    const response = await fetch('/api/thumbnail-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Clear and rebuild options
    select.innerHTML = '<option value="">-- Tidak ada folder (NULL) --</option>';

    // Add root folder option
    const rootOption = document.createElement('option');
    rootOption.value = '__ROOT__';
    rootOption.textContent = '📁 Root (Folder Utama)';
    select.appendChild(rootOption);

    if (data.success && data.folders && data.folders.length > 0) {
      data.folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.name;
        option.textContent = `📂 ${folder.name} (${folder.count || 0} thumbnails)`;
        select.appendChild(option);
      });
    }

    // Pre-select folder if provided
    if (selectedFolder !== null && selectedFolder !== undefined) {
      if (selectedFolder === '') {
        select.value = '__ROOT__';
      } else {
        select.value = selectedFolder;
      }
      // Show preview
      onEditTemplateThumbnailFolderChange(select.value);
    }

    console.log('[loadEditTemplateThumbnailFolders] Loaded folders, selected:', selectedFolder);
  } catch (error) {
    console.error('Error loading thumbnail folders:', error);
    select.innerHTML = '<option value="">Error loading folders</option>';
  }
}

// Handle thumbnail folder change in edit template modal
async function onEditTemplateThumbnailFolderChange(folderValue) {
  const previewContainer = document.getElementById('editTemplateThumbnailFolderPreview');
  const imagesContainer = document.getElementById('editTemplateThumbnailFolderImages');

  if (!previewContainer || !imagesContainer) return;

  if (!folderValue) {
    previewContainer.classList.add('hidden');
    return;
  }

  // Convert __ROOT__ to empty string for API
  const folder = folderValue === '__ROOT__' ? '' : folderValue;

  try {
    let url = '/api/thumbnails';
    if (folder) {
      url += `?folder=${encodeURIComponent(folder)}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.thumbnails && data.thumbnails.length > 0) {
      previewContainer.classList.remove('hidden');
      imagesContainer.innerHTML = data.thumbnails.slice(0, 5).map((thumb, i) => `
        <div class="w-12 h-8 flex-shrink-0 rounded overflow-hidden border border-gray-600 relative">
          <img src="${thumb.url}" class="w-full h-full object-cover" alt="Thumb ${i + 1}">
          <span class="absolute bottom-0 right-0 bg-black/70 text-[8px] text-white px-0.5">${i + 1}</span>
        </div>
      `).join('') + (data.thumbnails.length > 5 ? `<span class="text-xs text-gray-500 self-center">+${data.thumbnails.length - 5} more</span>` : '');
    } else {
      previewContainer.classList.remove('hidden');
      imagesContainer.innerHTML = '<span class="text-xs text-yellow-400">⚠️ Folder kosong - tidak ada thumbnail</span>';
    }
  } catch (error) {
    console.error('Error loading folder preview:', error);
    previewContainer.classList.add('hidden');
  }
}

// Toggle recurring fields in edit modal
function toggleEditRecurringFields() {
  const enabled = document.getElementById('editRecurringEnabled').checked;
  const container = document.getElementById('editRecurringFieldsContainer');

  if (enabled) {
    container.classList.remove('hidden');
  } else {
    container.classList.add('hidden');
  }
}

// Toggle days selection in edit modal
function toggleEditDaysSelection() {
  const pattern = document.querySelector('input[name="editRecurringPattern"]:checked')?.value;
  const daysContainer = document.getElementById('editRecurringDaysContainer');

  if (pattern === 'weekly') {
    daysContainer.classList.remove('hidden');
  } else {
    daysContainer.classList.add('hidden');
  }
}

// Edit Template Form Handler (Full Broadcast)
const editTemplateForm = document.getElementById('editTemplateForm');
if (editTemplateForm) {
  editTemplateForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const updateBtn = document.getElementById('updateTemplateBtn');
    const originalText = updateBtn.innerHTML;
    updateBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Menyimpan...';
    updateBtn.disabled = true;

    try {
      const templateId = document.getElementById('editTemplateId').value;
      const recurringEnabled = document.getElementById('editRecurringEnabled').checked;

      const updateData = {
        recurringEnabled: recurringEnabled
      };

      // Full broadcast fields
      const nameInput = document.getElementById('editTemplateNameInput');
      if (nameInput && nameInput.value.trim()) updateData.name = nameInput.value.trim();

      const accountSelect = document.getElementById('editTemplateAccountSelect');
      if (accountSelect && accountSelect.value) updateData.accountId = parseInt(accountSelect.value);

      const titleInput = document.getElementById('editTemplateTitle');
      if (titleInput && titleInput.value.trim()) updateData.title = titleInput.value.trim();

      const descInput = document.getElementById('editTemplateDescription');
      if (descInput) updateData.description = descInput.value;

      const privacySelect = document.getElementById('editTemplatePrivacy');
      if (privacySelect && privacySelect.value) updateData.privacyStatus = privacySelect.value;

      // Get title folder ID
      const titleFolderSelect = document.getElementById('editTemplateTitleFolder');
      const titleFolderId = titleFolderSelect ? (titleFolderSelect.value || null) : null;
      updateData.titleFolderId = titleFolderId;

      // Get thumbnail folder
      const thumbnailFolderSelect = document.getElementById('editTemplateThumbnailFolder');
      if (thumbnailFolderSelect) {
        const rawFolder = thumbnailFolderSelect.value;
        updateData.thumbnailFolder = rawFolder === '__ROOT__' ? '' : (rawFolder || null);
      }

      // Duration fields
      let durHoursVal = parseInt(document.getElementById('editTemplateDurationHours')?.value, 10) || 0;
      let durMinsVal = parseInt(document.getElementById('editTemplateDurationMinutes')?.value, 10) || 0;
      let editTotalDurMins = (durHoursVal * 60) + durMinsVal;
      const loopVideoVal = document.getElementById('editTemplateLoopVideo')?.checked !== false;

      const editVideoSelect = document.getElementById('editTemplateVideoId');
      const editVideoIdVal = editVideoSelect ? (editVideoSelect.value || null) : null;

      // Fallback durasi dari video jika durasi bernilai 0 0
      if (editTotalDurMins === 0 && editVideoIdVal) {
        const vidOpt = editVideoSelect?.selectedOptions?.[0];
        const vidDurSec = vidOpt ? parseInt(vidOpt.dataset.durationSeconds, 10) : 0;
        if (vidDurSec > 0) {
          editTotalDurMins = Math.ceil(vidDurSec / 60);
          durHoursVal = Math.floor(editTotalDurMins / 60);
          durMinsVal = editTotalDurMins % 60;
        } else if (Array.isArray(window.allStudioVideos)) {
          const foundV = window.allStudioVideos.find(v => String(v.id) === String(editVideoIdVal));
          if (foundV && foundV.duration > 0) {
            editTotalDurMins = Math.ceil(foundV.duration / 60);
            durHoursVal = Math.floor(editTotalDurMins / 60);
            durMinsVal = editTotalDurMins % 60;
          }
        }
      }

      updateData.durationHours = durHoursVal;
      updateData.durationMinutes = durMinsVal;
      updateData.streamDurationMinutes = editTotalDurMins;
      updateData.loopVideo = loopVideoVal;
      updateData.videoId = editVideoIdVal;

      const editAudioSelect = document.getElementById('editTemplateAudioId');
      if (editAudioSelect) updateData.audioId = editAudioSelect.value || null;

      const editDualStream = document.getElementById('editTemplateDualStream');
      if (editDualStream) updateData.dualStream = editDualStream.checked;

      const editAlteredContent = document.getElementById('editTemplateAlteredContent');
      if (editAlteredContent) updateData.alteredContent = editAlteredContent.checked;

      console.log('[editTemplate] Updating full template:', updateData);

      if (recurringEnabled) {
        const pattern = document.querySelector('input[name="editRecurringPattern"]:checked')?.value;
        let timesString = '';
        if (Array.isArray(window.editRecurringTimesList) && window.editRecurringTimesList.length > 0) {
          timesString = window.editRecurringTimesList.join(', ');
        } else {
          timesString = document.getElementById('editRecurringTime')?.value || '';
        }

        if (!pattern) {
          showToast('Pilih pola perulangan (Daily atau Weekly)', 'error');
          return;
        }
        if (!timesString) {
          showToast('Tambahkan minimal 1 jam untuk jadwal live', 'error');
          return;
        }

        updateData.recurringPattern = pattern;
        updateData.recurringTime = timesString;

        if (pattern === 'weekly') {
          const days = Array.from(document.querySelectorAll('input[name="editRecurringDays"]:checked'))
            .map(cb => cb.value);

          if (days.length === 0) {
            document.getElementById('editRecurringDaysError').classList.remove('hidden');
            showToast('Pilih minimal 1 hari untuk jadwal mingguan', 'error');
            return;
          }

          updateData.recurringDays = days;
        } else {
          updateData.recurringDays = null;
        }
      } else {
        updateData.recurringPattern = null;
        updateData.recurringTime = null;
        updateData.recurringDays = null;
      }

      const response = await fetch(`/api/youtube/templates/${templateId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(updateData)
      });

      const data = await response.json();

      if (data.success) {
        showToast('Template & Broadcast berhasil diperbarui!');
        closeEditTemplateModal();
        if (window.editingFromRecreateModal) {
          window.editingFromRecreateModal = false;
          // Re-open recreate modal with updated data
          recreateFromTemplate(templateId);
        } else {
          loadTemplates();
        }
      } else {
        showToast(data.error || 'Gagal memperbarui template', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast('Terjadi kesalahan saat menyimpan', 'error');
    } finally {
      updateBtn.innerHTML = originalText;
      updateBtn.disabled = false;
    }
  });
}

// Create Broadcast from Template
async function createFromTemplate(templateId) {
  try {
    const response = await fetch(`/api/youtube/templates/${templateId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.template) {
      closeTemplateLibraryModal();
      const form = document.getElementById('createBroadcastForm');
      if (form) {
        form.dataset.skipDefaults = 'true';
        form.dataset.isTemplate = 'true';
      }
      openCreateBroadcastModal({ isTemplate: true });

      // Pre-fill form with template data
      const template = data.template;
      const accountSelect = document.getElementById('accountSelect');
      const hasTemplateAccount = accountSelect && Array.from(accountSelect.options || []).some(opt => String(opt.value) === String(template.account_id));

      if (accountSelect) {
        if (hasTemplateAccount) {
          accountSelect.value = template.account_id;
        } else if (template.available_accounts && template.available_accounts.length > 0) {
          const fallback = template.available_accounts.find(acc => acc.isPrimary) || template.available_accounts[0];
          accountSelect.value = fallback.id;
          showToast('Channel template tidak tersedia, otomatis pakai channel terhubung.', 'info');
        }

        if (accountSelect.value) {
          onAccountChange(accountSelect.value, false);
        }
      }

      document.getElementById('broadcastTitle').value = template.title;
      document.getElementById('broadcastDescription').value = template.description || '';
      document.getElementById('privacyStatus').value = template.privacy_status || 'unlisted';
      // Note: Category field removed from UI

      // Set tags if available
      if (template.tags) {
        loadTagsIntoStudio(template.tags);
      }

      // Set Dual Stream (Live Vertikal / Portrait) if template has it
      if (template.dual_stream !== undefined && template.dual_stream !== null) {
        const dualToggle = document.getElementById('dualStreamToggle');
        const hasDual = !!(template.dual_stream && template.dual_stream !== 0 && template.dual_stream !== '0');
        if (dualToggle) {
          dualToggle.checked = hasDual;
        }
      }

      // Set AI USE if template has it
      if (template.altered_content !== undefined && template.altered_content !== null) {
        const alteredToggle = document.getElementById('alteredContentToggle');
        if (alteredToggle) {
          alteredToggle.checked = !!(template.altered_content && template.altered_content !== 0 && template.altered_content !== '0');
        }
      }

      // Set Enable DVR if template has it
      if (template.enable_dvr !== undefined && template.enable_dvr !== null) {
        const dvrToggle = document.getElementById('enableDvrToggle');
        if (dvrToggle) {
          const hasDvr = !!(template.enable_dvr && template.enable_dvr !== 0 && template.enable_dvr !== '0');
          dvrToggle.checked = hasDvr;
          dvrToggle.value = hasDvr ? 'true' : 'false';
        }
      }

      // Prefill Duration and Loop Settings from template (Anti-0 0 / Unlimited)
      const templateTotalMins = parseInt(template.stream_duration_minutes, 10) ||
        (((parseInt(template.duration_hours, 10) || 0) * 60) + (parseInt(template.duration_minutes, 10) || 0));
      const templateHours = parseInt(template.duration_hours, 10) || Math.floor(templateTotalMins / 60);
      const templateMins = parseInt(template.duration_minutes, 10) || (templateTotalMins % 60);
      const templateLoop = template.loop_video !== false && template.loop_video !== 0 && template.loop_video !== '0';

      const unlimToggle = document.getElementById('studioUnlimitedToggle');
      const durHoursInput = document.getElementById('studioStreamDurationHours');
      const durMinsInput = document.getElementById('studioStreamDurationMinutes');
      const loopToggle = document.getElementById('studioLoopVideoToggle');

      if (templateTotalMins > 0) {
        if (unlimToggle) {
          unlimToggle.checked = false;
          if (typeof toggleStudioUnlimitedMode === 'function') {
            toggleStudioUnlimitedMode(false);
          }
        }
        if (durHoursInput) durHoursInput.value = templateHours;
        if (durMinsInput) durMinsInput.value = templateMins;
      } else {
        if (unlimToggle) {
          unlimToggle.checked = true;
          if (typeof toggleStudioUnlimitedMode === 'function') {
            toggleStudioUnlimitedMode(true);
          }
        }
      }
      if (loopToggle) loopToggle.checked = templateLoop;

      // Prefill Video from template
      if (template.video_id) {
        if (Array.isArray(window.allStudioVideos) && window.allStudioVideos.length > 0) {
          const matchedVid = window.allStudioVideos.find(v => String(v.id) === String(template.video_id));
          if (matchedVid && typeof selectStudioVideo === 'function') {
            selectStudioVideo(matchedVid);
          } else {
            const hiddenVid = document.getElementById('studioSelectedVideoId');
            if (hiddenVid) hiddenVid.value = template.video_id;
            const lbl = document.getElementById('studioSelectedVideo');
            if (lbl) lbl.textContent = template.video_title || `Video #${template.video_id}`;
          }
        } else {
          const hiddenVid = document.getElementById('studioSelectedVideoId');
          if (hiddenVid) hiddenVid.value = template.video_id;
          const lbl = document.getElementById('studioSelectedVideo');
          if (lbl) lbl.textContent = template.video_title || `Video #${template.video_id}`;
        }
      }

      // Prefill Audio from template
      if (template.audio_id) {
        if (Array.isArray(window.allStudioAudios) && window.allStudioAudios.length > 0) {
          const matchedAud = window.allStudioAudios.find(a => String(a.id) === String(template.audio_id));
          if (matchedAud && typeof selectStudioAudio === 'function') {
            selectStudioAudio(matchedAud);
          } else {
            const hiddenAud = document.getElementById('studioSelectedAudioId');
            if (hiddenAud) hiddenAud.value = template.audio_id;
            const lbl = document.getElementById('studioSelectedAudio');
            if (lbl) lbl.textContent = template.audio_title || `Audio #${template.audio_id}`;
          }
        } else {
          const hiddenAud = document.getElementById('studioSelectedAudioId');
          if (hiddenAud) hiddenAud.value = template.audio_id;
          const lbl = document.getElementById('studioSelectedAudio');
          if (lbl) lbl.textContent = template.audio_title || `Audio #${template.audio_id}`;
        }
      }

      // Prefill Thumbnail settings from template
      const templatePinned = template.pinned_thumbnail || template.pinnedThumbnail || null;
      if (templatePinned) {
        const pinRadio = document.querySelector('input[name="thumbnailMode"][value="pinned"]');
        if (pinRadio) pinRadio.checked = true;
        const pinnedInput = document.getElementById('pinnedThumbnail');
        if (pinnedInput) pinnedInput.value = templatePinned;
        const selPathInput = document.getElementById('selectedThumbnailPath');
        if (selPathInput) selPathInput.value = templatePinned;
        window.createSelectedThumbnailPath = templatePinned;
        const indicator = document.getElementById('pinnedThumbnailIndicator');
        const nameEl = document.getElementById('pinnedThumbnailName');
        if (indicator && nameEl) {
          indicator.classList.remove('hidden');
          nameEl.textContent = templatePinned.split('/').pop();
        }
        const preview = document.getElementById('thumbnailPreview');
        if (preview) {
          preview.innerHTML = `<img src="${templatePinned}" class="w-full h-full object-cover">`;
          preview.classList.add('border-primary');
          preview.classList.remove('border-gray-600');
        }
      } else if (template.thumbnail_folder !== undefined && template.thumbnail_folder !== null) {
        const seqRadio = document.querySelector('input[name="thumbnailMode"][value="sequential"]');
        if (seqRadio) seqRadio.checked = true;
        if (typeof openThumbnailFolder === 'function') {
          openThumbnailFolder(template.thumbnail_folder === '' ? null : template.thumbnail_folder);
        }
      }

      showToast('Template YouTube berhasil dimuat dengan semua durasi dan media!', 'info');
    } else {
      showToast(data.error || 'Gagal memuat template YouTube', 'error');
    }
  } catch (error) {
    console.error('Error:', error);
    showToast('Terjadi kesalahan saat memuat template', 'error');
  }
}

// Add Save as Template button to broadcast actions
function addSaveAsTemplateButton(broadcastId, accountId, title, privacyStatus) {
  openSaveAsTemplateModal(broadcastId, accountId, title, privacyStatus);
}

// ==========================================
// Multi-Select Broadcast Functions
// ==========================================

// Get selected broadcasts
function getSelectedBroadcasts() {
  const checkboxes = document.querySelectorAll('.broadcast-checkbox:checked');
  const broadcasts = [];
  const seenIds = new Set();

  checkboxes.forEach(cb => {
    try {
      const data = JSON.parse(cb.dataset.broadcast);
      // Avoid duplicates (desktop + mobile checkboxes)
      if (!seenIds.has(data.id)) {
        seenIds.add(data.id);
        broadcasts.push(data);
      }
    } catch (e) {
      console.error('Error parsing broadcast data:', e);
    }
  });
  return broadcasts;
}

// Sync checkboxes between desktop and mobile views
function syncCheckboxes(checkbox) {
  const broadcastId = checkbox.dataset.broadcastId;
  if (!broadcastId) return;

  // Find all checkboxes with the same broadcast ID and sync their state
  const allCheckboxes = document.querySelectorAll(`.broadcast-checkbox[data-broadcast-id="${broadcastId}"]`);
  allCheckboxes.forEach(cb => {
    if (cb !== checkbox) {
      cb.checked = checkbox.checked;
    }
  });
}

// Second updateSelectionCount and toggleSelectAll redirect to unified implementation
function updateSelectionCount() {
  const checkedBoxes = document.querySelectorAll('.broadcast-checkbox:checked');
  const selectedIds = new Set();
  checkedBoxes.forEach(cb => {
    const id = cb.getAttribute('data-broadcast-id') || (cb.dataset && cb.dataset.broadcastId);
    if (id) {
      selectedIds.add(String(id));
    } else if (cb.dataset && cb.dataset.broadcast) {
      try {
        const d = JSON.parse(cb.dataset.broadcast);
        if (d && d.id) selectedIds.add(String(d.id));
      } catch (e) { }
    }
  });

  const allBoxes = document.querySelectorAll('.broadcast-checkbox');
  const allIds = new Set();
  allBoxes.forEach(cb => {
    const id = cb.getAttribute('data-broadcast-id') || (cb.dataset && cb.dataset.broadcastId);
    if (id) {
      allIds.add(String(id));
    } else if (cb.dataset && cb.dataset.broadcast) {
      try {
        const d = JSON.parse(cb.dataset.broadcast);
        if (d && d.id) allIds.add(String(d.id));
      } catch (e) { }
    }
  });

  const count = selectedIds.size;
  const total = allIds.size;

  const selectionActions = document.getElementById('selectionActions');
  const selectedCount = document.getElementById('selectedCount');

  if (count > 0) {
    if (selectionActions) {
      selectionActions.classList.remove('hidden');
      selectionActions.classList.add('flex');
    }
    if (selectedCount) selectedCount.textContent = `${count} selected`;
  } else {
    if (selectionActions) {
      selectionActions.classList.add('hidden');
      selectionActions.classList.remove('flex');
    }
  }

  const masterCb = document.getElementById('selectAllBroadcasts');
  if (masterCb) {
    if (total === 0 || count === 0) {
      masterCb.checked = false;
      masterCb.indeterminate = false;
    } else if (count === total) {
      masterCb.checked = true;
      masterCb.indeterminate = false;
    } else {
      masterCb.checked = false;
      masterCb.indeterminate = true;
    }
  }
}
window.updateSelectionCount = updateSelectionCount;

function toggleSelectAll(checkbox) {
  toggleSelectAllBroadcasts(checkbox);
}
window.toggleSelectAll = toggleSelectAll;

// Save selected broadcasts as template
function saveSelectedAsTemplate() {
  const selected = getSelectedBroadcasts();

  if (selected.length === 0) {
    showToast('Please select at least one broadcast', 'error');
    return;
  }

  // Open multi-save template modal
  openMultiSaveTemplateModal(selected);
}

// Delete selected broadcasts
// Guard against concurrent bulk delete runs
let _bulkDeleting = false;

// Delete selected broadcasts (bulk / per-channel grouping)
async function deleteSelectedBroadcasts() {
  if (_bulkDeleting) return;

  const selected = getSelectedBroadcasts();

  if (selected.length === 0) {
    showToast('Please select at least one broadcast', 'error');
    return;
  }

  if (!confirm(`Apakah Anda yakin ingin menghapus ${selected.length} siaran terpilih?\n\nSemua siaran ini akan dihapus dari aplikasi dan dashboard YouTube.`)) {
    return;
  }

  _bulkDeleting = true;

  const total = selected.length;
  let completed = 0;
  let successCount = 0;
  let failCount = 0;
  const deletedIds = [];

  // Disable the bulk delete button + show live progress
  const bulkBtn = document.querySelector('[onclick*="deleteSelectedBroadcasts"]');
  const bulkBtnHtml = bulkBtn ? bulkBtn.innerHTML : null;
  if (bulkBtn) {
    bulkBtn.disabled = true;
    bulkBtn.style.pointerEvents = 'none';
    bulkBtn.style.opacity = '0.6';
  }
  const updateProgress = () => {
    if (bulkBtn) bulkBtn.innerHTML = `<i class="ti ti-loader animate-spin"></i> ${completed}/${total}`;
  };
  updateProgress();

  // Use sequential delete for <=10 items (or concurrency 2 for large batches) to prevent YouTube API rate-limit / token refresh races
  const CONCURRENCY = selected.length <= 10 ? 1 : 2;
  let cursor = 0;

  async function worker() {
    while (cursor < selected.length) {
      const broadcast = selected[cursor++];
      try {
        const lifeStatus = String(broadcast.lifeCycleStatus || broadcast.lifecycle_status || broadcast.status || '').toLowerCase();
        const isCompleted = lifeStatus === 'complete' || lifeStatus === 'completed' || lifeStatus === 'ended';

        let url = `/api/youtube/broadcasts/${encodeURIComponent(broadcast.id)}`;
        const qp = [];
        if (broadcast.accountId) qp.push(`accountId=${encodeURIComponent(broadcast.accountId)}`);
        if (isCompleted) qp.push('clearOnly=true');
        if (qp.length > 0) url += `?${qp.join('&')}`;

        const response = await fetch(url, {
          method: 'DELETE',
          headers: {
            'Accept': 'application/json',
            'X-CSRF-Token': getCsrfToken()
          }
        });

        let data = {};
        try { data = await response.json(); } catch (e) { /* ignore non-JSON */ }

        // Idempotent: 404 means it's already gone → count as success
        if ((data.success && data.youtubeDeleted !== false) || response.status === 404) {
          successCount++;
          deletedIds.push(broadcast.id);
        } else {
          console.warn('[BulkDelete] Failed to delete broadcast:', broadcast.id, data.error || response.status);
          failCount++;
        }
      } catch (error) {
        console.error('Error deleting broadcast:', error);
        failCount++;
      } finally {
        completed++;
        updateProgress();
      }
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(CONCURRENCY, selected.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  // Remove only genuinely deleted rows from the DOM and cache
  if (deletedIds.length > 0) {
    markBroadcastsRecentlyDeleted(deletedIds);
    removeBroadcastRowsFromDOM(deletedIds);
    if (typeof broadcastsCache !== 'undefined' && broadcastsCache && broadcastsCache.data) {
      const delSet = new Set(deletedIds.map(String));
      broadcastsCache.data = broadcastsCache.data.filter(b => !delSet.has(String(b.id)));
      if (typeof updateNextScheduleChip === 'function') updateNextScheduleChip(broadcastsCache.data);
    }
    if (typeof window.loadStreams === 'function') window.loadStreams();
    if (typeof window.loadLiveLimitInfo === 'function') window.loadLiveLimitInfo();
  }

  // Reset selection state
  if (typeof clearSelection === 'function') clearSelection();
  if (typeof updateSelectionCount === 'function') updateSelectionCount();

  // Restore the bulk button
  if (bulkBtn) {
    bulkBtn.disabled = false;
    bulkBtn.style.pointerEvents = '';
    bulkBtn.style.opacity = '';
    if (bulkBtnHtml !== null) bulkBtn.innerHTML = bulkBtnHtml;
  }

  if (failCount === 0) {
    showToast(`Successfully deleted ${successCount} broadcast(s)`);
  } else {
    showToast(`Deleted ${successCount}/${total}. ${failCount} failed.`, 'error');
  }

  _bulkDeleting = false;
}

// Multi-Save Template Modal
async function openMultiSaveTemplateModal(broadcasts) {
  // Store broadcasts data
  window.selectedBroadcastsForTemplate = broadcasts;

  // Collect folder for each broadcast
  const broadcastFolders = {};
  const streamKeyFolderMapping = {};
  const broadcastsWithoutFolder = [];

  console.log('[openMultiSaveTemplateModal] Processing', broadcasts.length, 'broadcasts');
  console.log('[openMultiSaveTemplateModal] Current UI folder:', currentThumbnailFolder);
  console.log('[openMultiSaveTemplateModal] Broadcasts data:', broadcasts.map(b => ({
    id: b.id,
    title: b.title,
    streamId: b.streamId,
    streamKey: b.streamKey
  })));

  for (const b of broadcasts) {
    console.log(`\n[openMultiSaveTemplateModal] === Checking broadcast: ${b.title} ===`);
    console.log(`[openMultiSaveTemplateModal] Broadcast ID: ${b.id}, Stream ID: ${b.streamId}`);

    // Try to get folder from broadcast settings first
    const settings = await getBroadcastSettingsFromServer(b.id, b.accountId);
    console.log(`[openMultiSaveTemplateModal] Broadcast settings:`, settings);

    if (settings && settings.thumbnailFolder !== null && settings.thumbnailFolder !== undefined) {
      broadcastFolders[b.id] = settings.thumbnailFolder;
      if (b.streamId) {
        streamKeyFolderMapping[b.streamId] = settings.thumbnailFolder;
      }
      console.log(`[openMultiSaveTemplateModal] ✓ Got folder from settings: "${settings.thumbnailFolder || 'root'}"`);
    } else {
      // Fallback 1: try stream key folder mapping from database
      let foundFolder = false;
      if (b.streamId) {
        console.log(`[openMultiSaveTemplateModal] Trying stream key mapping for: ${b.streamId}`);
        const folder = await getStreamKeyFolderMappingFromServer(b.streamId);
        console.log(`[openMultiSaveTemplateModal] Stream key mapping result:`, folder);

        if (folder !== null && folder !== undefined) {
          broadcastFolders[b.id] = folder;
          streamKeyFolderMapping[b.streamId] = folder;
          foundFolder = true;
          console.log(`[openMultiSaveTemplateModal] ✓ Got folder from stream key mapping: "${folder || 'root'}"`);
        }
      }

      // Fallback 2: use current UI folder selection
      if (!foundFolder && currentThumbnailFolder !== null) {
        broadcastFolders[b.id] = currentThumbnailFolder;
        if (b.streamId) {
          streamKeyFolderMapping[b.streamId] = currentThumbnailFolder;
        }
        console.log(`[openMultiSaveTemplateModal] ✓ Using current UI folder: "${currentThumbnailFolder || 'root'}"`);
      } else if (!foundFolder) {
        broadcastsWithoutFolder.push(b.title);
        console.log(`[openMultiSaveTemplateModal] ✗ No folder found for this broadcast`);
      }
    }
  }

  // Store mapping for form submission
  window.multiTemplateBroadcastFolders = broadcastFolders;
  window.multiTemplateStreamKeyFolderMapping = streamKeyFolderMapping;

  console.log('\n[openMultiSaveTemplateModal] === FINAL RESULTS ===');
  console.log('[openMultiSaveTemplateModal] Broadcast folders:', broadcastFolders);
  console.log('[openMultiSaveTemplateModal] Stream key folder mapping:', streamKeyFolderMapping);

  // Update preview - show broadcasts with their folders
  const previewEl = document.getElementById('multiTemplatePreview');
  if (previewEl) {
    let html = broadcasts.map((b, i) => {
      const folder = broadcastFolders[b.id];
      const hasFolder = folder !== null && folder !== undefined;
      const folderDisplay = hasFolder ? (folder === '' ? '📁 Root' : `📂 ${folder}`) : '⚠️ Belum diset';
      const folderClass = hasFolder ? 'text-green-400' : 'text-yellow-400';

      return `
        <div class="flex items-center gap-2 text-xs py-1 border-b border-gray-600/50 last:border-0">
          <span class="text-gray-500 w-4">${i + 1}.</span>
          <span class="text-white truncate flex-1">${escapeHtml(b.title)}</span>
          <span class="${folderClass} text-[10px] flex-shrink-0">${folderDisplay}</span>
        </div>
      `;
    }).join('');

    previewEl.innerHTML = html;
  }

  // Show warning if some broadcasts don't have folder
  const warningEl = document.getElementById('multiTemplateFolderWarning');
  const warningTextEl = document.getElementById('multiTemplateFolderWarningText');
  if (broadcastsWithoutFolder.length > 0 && warningEl && warningTextEl) {
    warningTextEl.textContent = `${broadcastsWithoutFolder.length} broadcast belum punya folder. Folder akan diset ke NULL.`;
    warningEl.classList.remove('hidden');
  } else if (warningEl) {
    warningEl.classList.add('hidden');
  }

  const modal = document.getElementById('multiSaveTemplateModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }
}

function closeMultiSaveTemplateModal() {
  const modal = document.getElementById('multiSaveTemplateModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  document.getElementById('multiSaveTemplateForm').reset();
  window.selectedBroadcastsForTemplate = null;
  window.multiTemplateBroadcastFolders = null;
  window.multiTemplateStreamKeyFolderMapping = null;
  // Hide warning
  const warningEl = document.getElementById('multiTemplateFolderWarning');
  if (warningEl) warningEl.classList.add('hidden');
}

// Multi-Save Template Form Handler
const multiSaveTemplateForm = document.getElementById('multiSaveTemplateForm');
if (multiSaveTemplateForm) {
  multiSaveTemplateForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const saveBtn = document.getElementById('multiSaveTemplateBtn');
    const originalText = saveBtn.innerHTML;
    saveBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Saving...';
    saveBtn.disabled = true;

    try {
      const broadcasts = window.selectedBroadcastsForTemplate;
      const templateName = document.getElementById('multiTemplateName').value;
      const broadcastFolders = window.multiTemplateBroadcastFolders || {};
      const streamKeyFolderMapping = window.multiTemplateStreamKeyFolderMapping || {};

      if (!broadcasts || broadcasts.length === 0) {
        throw new Error('No broadcasts selected');
      }

      // Determine default folder (use first broadcast's folder or null)
      let defaultFolder = null;
      if (broadcasts[0] && broadcastFolders[broadcasts[0].id] !== undefined) {
        defaultFolder = broadcastFolders[broadcasts[0].id];
      }

      console.log('[multiSaveTemplate] Broadcast folders:', broadcastFolders);
      console.log('[multiSaveTemplate] Stream key folder mapping:', streamKeyFolderMapping);
      console.log('[multiSaveTemplate] Default folder:', defaultFolder);

      // Create template with all broadcast data
      const firstB = broadcasts[0] || {};
      const firstMins = parseInt(firstB.streamDurationMinutes) || parseInt(firstB.stream_duration_minutes) || parseInt(firstB.duration) || 0;
      const firstHours = parseInt(firstB.streamDurationHours) || parseInt(firstB.stream_duration_hours) || Math.floor(firstMins / 60);
      const firstRemMins = firstMins % 60;

      const templateData = {
        name: templateName,
        accountId: broadcasts[0].accountId,
        thumbnailFolder: defaultFolder,
        titleFolderId: firstB.titleFolderId || firstB.title_folder_id || null,
        streamKeyFolderMapping: Object.keys(streamKeyFolderMapping).length > 0 ? streamKeyFolderMapping : null,
        durationHours: firstHours,
        durationMinutes: firstRemMins,
        streamDurationMinutes: firstMins,
        loopVideo: firstB.loopVideo !== false && firstB.loop_video !== false,
        videoId: firstB.videoId || firstB.video_id || null,
        audioId: firstB.audioId || firstB.audio_id || null,
        scheduleType: firstB.scheduleType || firstB.schedule_type || 'once',
        broadcasts: broadcasts.map(b => {
          const bMins = parseInt(b.streamDurationMinutes) || parseInt(b.stream_duration_minutes) || parseInt(b.duration) || 0;
          const bHours = parseInt(b.streamDurationHours) || parseInt(b.stream_duration_hours) || Math.floor(bMins / 60);
          const bRemMins = bMins % 60;
          return {
            broadcastId: b.id,
            accountId: b.accountId || b.account_id || broadcasts[0].accountId,
            channelName: b.channelName || null,
            title: b.title,
            description: b.description || '',
            privacyStatus: b.privacyStatus || 'unlisted',
            streamId: b.streamId || null,
            streamKey: b.streamKey || '',
            categoryId: b.categoryId || '22',
            tags: b.tags || [],
            thumbnailPath: b.thumbnailPath || null,
            pinnedThumbnail: b.pinnedThumbnail || null,
            thumbnailFolder: broadcastFolders[b.id] !== undefined ? broadcastFolders[b.id] : defaultFolder,
            durationHours: bHours,
            durationMinutes: bRemMins,
            streamDurationMinutes: bMins,
            loopVideo: b.loopVideo !== false && b.loop_video !== false,
            videoId: b.videoId || b.video_id || null,
            audioId: b.audioId || b.audio_id || null,
            titleFolderId: b.titleFolderId || b.title_folder_id || null,
            scheduleType: b.scheduleType || b.schedule_type || 'once'
          };
        })
      };

      console.log('[multiSaveTemplate] Saving template:', {
        name: templateData.name,
        broadcastCount: templateData.broadcasts.length,
        broadcasts: templateData.broadcasts.map(b => ({ title: b.title, thumbnailFolder: b.thumbnailFolder }))
      });

      const response = await fetch('/api/youtube/templates/multi', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(templateData)
      });

      const data = await response.json();

      if (data.success) {
        showToast(`Template "${templateName}" saved with ${broadcasts.length} broadcast(s)!`);
        closeMultiSaveTemplateModal();
        clearSelection();
      } else {
        showToast(data.error || 'Failed to save template', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showToast(error.message || 'An error occurred', 'error');
    } finally {
      saveBtn.innerHTML = originalText;
      saveBtn.disabled = false;
    }
  });
}

// Re-create broadcasts from template
async function recreateFromTemplate(templateId) {
  try {
    const response = await fetch(`/api/youtube/templates/${templateId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.template) {
      closeTemplateLibraryModal();

      // Pre-load studio videos so each slot can resolve its own video duration
      if (!Array.isArray(window.allStudioVideos) || window.allStudioVideos.length === 0) {
        try {
          const resV = await fetch('/api/stream/content', {
            headers: { 'X-CSRF-Token': getCsrfToken() }
          });
          const vData = await resV.json();
          window.allStudioVideos = Array.isArray(vData) ? vData : [];
        } catch (_) { }
      }

      // Always use re-create modal (single or multi) so account fallback + stream reuse logic is consistent
      openRecreateFromTemplateModal(data.template);
    } else {
      showToast(data.error || 'Failed to load template', 'error');
    }
  } catch (error) {
    console.error('Error in recreateFromTemplate:', error);
    showToast('Terjadi kesalahan saat memuat template siaran', 'error');
  }
}
window.recreateFromTemplate = recreateFromTemplate;

// Get set of stream IDs for an account, used to safely reuse stream key during re-create
async function fetchStreamIdsForAccount(accountId) {
  if (!accountId) return null;

  try {
    const response = await fetch(`/api/youtube/streams?accountId=${accountId}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    if (!data.success || !Array.isArray(data.streams)) {
      console.warn('[recreate] Failed to fetch streams for account:', accountId, data.error || 'unknown error');
      return null;
    }

    const validIds = new Set();
    data.streams.forEach(s => {
      if (s.id) validIds.add(String(s.id).trim());
      if (s.streamKey) validIds.add(String(s.streamKey).trim());
    });
    return validIds;
  } catch (error) {
    console.warn('[recreate] Error fetching account streams:', error.message);
    return null;
  }
}

/**
 * Format a Date or date string to WIB "YYYY-MM-DDTHH:mm"
 */
function formatLocalDateTime(d) {
  return formatDateTimeLocal(d);
}
window.formatLocalDateTime = formatLocalDateTime;

/**
 * Dapatkan komponen waktu WIB (UTC+7) terlepas dari timezone komputer / browser pengguna
 */
function getBrowserWIBParts(date = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      weekday: 'short', hour12: false
    });
    const parts = fmt.formatToParts(date);
    const get = (t) => (parts.find(p => p.type === t) || {}).value;
    const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    let hours = parseInt(get('hour'), 10);
    if (hours === 24) hours = 0;
    return {
      year: parseInt(get('year'), 10),
      month: parseInt(get('month'), 10),
      day: parseInt(get('day'), 10),
      hours: hours,
      minutes: parseInt(get('minute'), 10),
      dayOfWeek: dayMap[get('weekday')] ?? 0
    };
  } catch (e) {
    const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return {
      year: wib.getUTCFullYear(),
      month: wib.getUTCMonth() + 1,
      day: wib.getUTCDate(),
      hours: wib.getUTCHours(),
      minutes: wib.getUTCMinutes(),
      dayOfWeek: wib.getUTCDay()
    };
  }
}
window.getBrowserWIBParts = getBrowserWIBParts;

/**
 * Calculate upcoming future date-time for a time slot
 * Ensures scheduled start time is never in the past for YouTube API
 * PRESERVES exact WIB hours and minutes without browser timezone shifting
 */
function calculateUpcomingDateTimeForSlot(timeStr, pattern = 'daily', days = null) {
  const [h, m] = (timeStr || '13:00').split(':').map(Number);
  const pad = n => String(n).padStart(2, '0');
  const now = new Date();
  const minFutureMs = 12 * 60 * 1000;
  const wibNow = getBrowserWIBParts(now);

  if (pattern === 'weekly' && Array.isArray(days) && days.length > 0) {
    const dayMap = { sunday: 0, minggu: 0, monday: 1, senin: 1, tuesday: 2, selasa: 2, wednesday: 3, rabu: 3, thursday: 4, kamis: 4, friday: 5, jumat: 5, saturday: 6, sabtu: 6 };
    const targetDayIndices = days.map(d => dayMap[String(d).toLowerCase()]).filter(x => x !== undefined);

    if (targetDayIndices.length > 0) {
      for (let offset = 0; offset <= 14; offset++) {
        const candidateUtc = new Date(Date.UTC(wibNow.year, wibNow.month - 1, wibNow.day + offset, h - 7, m, 0, 0));
        const candidateParts = getBrowserWIBParts(candidateUtc);
        if (targetDayIndices.includes(candidateParts.dayOfWeek)) {
          if (candidateUtc.getTime() > now.getTime() + minFutureMs) {
            return `${candidateParts.year}-${pad(candidateParts.month)}-${pad(candidateParts.day)}T${pad(h)}:${pad(m)}`;
          }
        }
      }
    }
  }

  // Daily or fallback: try today first
  const todayUtc = new Date(Date.UTC(wibNow.year, wibNow.month - 1, wibNow.day, h - 7, m, 0, 0));
  if (todayUtc.getTime() > now.getTime() + minFutureMs) {
    return `${wibNow.year}-${pad(wibNow.month)}-${pad(wibNow.day)}T${pad(h)}:${pad(m)}`;
  }

  // For 'none' or 'once' pattern: time has passed today, schedule 12 minutes from NOW today!
  if (pattern === 'none' || pattern === 'once') {
    const safeNowUtc = new Date(now.getTime() + minFutureMs);
    const safeParts = getBrowserWIBParts(safeNowUtc);
    return `${safeParts.year}-${pad(safeParts.month)}-${pad(safeParts.day)}T${pad(safeParts.hours)}:${pad(safeParts.minutes)}`;
  }

  // For recurring daily: schedule for tomorrow preserving exact hour & minute
  const tomUtc = new Date(Date.UTC(wibNow.year, wibNow.month - 1, wibNow.day + 1, h - 7, m, 0, 0));
  const tomParts = getBrowserWIBParts(tomUtc);
  return `${tomParts.year}-${pad(tomParts.month)}-${pad(tomParts.day)}T${pad(h)}:${pad(m)}`;
}
window.calculateUpcomingDateTimeForSlot = calculateUpcomingDateTimeForSlot;

// Safely parse studio media duration (seconds, float, "MM:SS", or "HH:MM:SS") to integer seconds
function parseStudioMediaDuration(durationVal) {
  if (!durationVal) return 0;
  if (typeof durationVal === 'number') return Math.max(0, Math.round(durationVal));
  const str = String(durationVal).trim();
  if (/^\d+(\.\d+)?$/.test(str)) return Math.max(0, Math.round(parseFloat(str)));
  if (str.includes(':')) {
    const parts = str.split(':').map(p => parseInt(p, 10));
    if (parts.every(p => !isNaN(p))) {
      if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
      if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
    }
  }
  return 0;
}
window.parseStudioMediaDuration = parseStudioMediaDuration;

// Open Re-create from Template Modal
function openRecreateFromTemplateModal(template) {
  window.currentRecreateTemplate = template;

  const templateNameEl = document.getElementById('recreateTemplateName');
  if (templateNameEl) {
    templateNameEl.textContent = template.name || 'Template';
  }

  // Set account name badge (purely informative, no dropdown)
  const accountNameEl = document.getElementById('recreateTemplateAccountName');
  if (accountNameEl) {
    accountNameEl.textContent = template.channel_name || template.channelName || (template.account_id ? `Account #${template.account_id}` : 'YouTube Channel');
  }

  // Set title badge
  const titleBadge = document.getElementById('recreateTemplateTitle');
  if (titleBadge) {
    titleBadge.textContent = template.title || '-';
  }

  // Pre-fetch title folders for name resolving & dropdowns if not loaded
  if (!window.titleFolders) {
    fetch('/api/title-folders', { headers: { 'X-CSRF-Token': getCsrfToken() } })
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.folders)) {
          window.titleFolders = data.folders;
          renderRecreateSlotList();
        }
      }).catch(() => { });
  }

  const createBtn = document.getElementById('recreateBtn');
  if (createBtn) {
    createBtn.disabled = false;
    createBtn.classList.remove('opacity-50', 'cursor-not-allowed');
  }

  // Initialize broadcast groups (Opsi B: Pengelompokan Berjenjang per Broadcast)
  window.recreateBroadcastGroups = [];
  window.recreateSlots = [];
  window.recreateNextTitles = [];
  window.recreateNextThumbnails = [];

  const totalTemplateMins = parseInt(template.stream_duration_minutes, 10) ||
    (((parseInt(template.duration_hours, 10) || 0) * 60) + (parseInt(template.duration_minutes, 10) || 0)) || 0;
  const tHours = parseInt(template.duration_hours, 10) || Math.floor(totalTemplateMins / 60) || 0;
  const tMins = parseInt(template.duration_minutes, 10) || (totalTemplateMins % 60) || 0;

  // Helper to extract clean text description (if stored as stringified JSON in multi-broadcast)
  const extractCleanDescription = (descInput, itemIndex = 0) => {
    if (!descInput) return '';
    if (typeof descInput === 'string' && descInput.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(descInput);
        if (Array.isArray(parsed) && parsed[itemIndex]) {
          return parsed[itemIndex].description || '';
        }
      } catch (_) { }
    }
    return typeof descInput === 'string' ? descInput : '';
  };

  // Parse recurring times if available and deduplicate (safely handle Array, JSON string, or text)
  let recurringTimes = [];
  if (template.recurring_time) {
    let rawTimes = [];
    if (Array.isArray(template.recurring_time)) {
      rawTimes = template.recurring_time.map(t => String(t).trim());
    } else if (typeof template.recurring_time === 'string') {
      try {
        if (template.recurring_time.trim().startsWith('[')) {
          const parsed = JSON.parse(template.recurring_time);
          if (Array.isArray(parsed)) rawTimes = parsed.map(t => String(t).trim());
        }
      } catch (_) { }
      if (rawTimes.length === 0) {
        rawTimes = template.recurring_time.split(/[\s,]+/);
      }
    }
    recurringTimes = Array.from(new Set(rawTimes.filter(t => /^[0-2]?[0-9]:[0-5][0-9]$/.test(t))));
  }

  const parseSlotTime = (timeStr, fallbackMinutes = 15) => {
    if (timeStr && /^[0-2]?[0-9]:[0-5][0-9]$/.test(timeStr)) {
      return calculateUpcomingDateTimeForSlot(timeStr, 'daily');
    }
    return formatLocalDateTime(new Date(Date.now() + fallbackMinutes * 60 * 1000));
  };

  if (Array.isArray(template.broadcasts) && template.broadcasts.length > 0) {
    // Multi-broadcast template: initialize each broadcast as an independent group
    template.broadcasts.forEach((b, i) => {
      const scheduledTimeStr = recurringTimes[i]
        ? parseSlotTime(recurringTimes[i], 15 + i * 30)
        : parseSlotTime(null, 15 + i * 30);
      const timeOnlyStr = recurringTimes[i] || (scheduledTimeStr && scheduledTimeStr.includes('T') ? scheduledTimeStr.split('T')[1].slice(0, 5) : '13:00');

      const bDesc = b.description !== undefined ? b.description : extractCleanDescription(template.description, i);
      const bPrivacy = b.privacyStatus || b.privacy_status || template.privacy_status || template.privacyStatus || 'unlisted';
      const bTitleFolderId = (b.titleFolderId !== undefined ? b.titleFolderId : (b.title_folder_id !== undefined ? b.title_folder_id : (template.title_folder_id || null)));
      const bThumbFolder = b.thumbnailFolder !== undefined ? b.thumbnailFolder : template.thumbnail_folder;
      const bPinnedThumb = b.pinnedThumbnail || template.pinned_thumbnail || null;

      // Calculate slot duration with smart resolution: slot own duration -> slot video duration -> fallback
      let bTotalMins = parseInt(b.streamDurationMinutes, 10) || (((parseInt(b.durationHours, 10) || 0) * 60) + (parseInt(b.durationMinutes, 10) || 0));
      let bHours = parseInt(b.durationHours, 10) || Math.floor(bTotalMins / 60);
      let bMins = parseInt(b.durationMinutes, 10) || (bTotalMins % 60);

      const slotVideoId = b.videoId || b.video_id || template.video_id || null;
      if (bTotalMins === 0 && slotVideoId && Array.isArray(window.allStudioVideos)) {
        const matchedVid = window.allStudioVideos.find(v => String(v.id) === String(slotVideoId));
        if (matchedVid && matchedVid.duration) {
          const vSecs = parseStudioMediaDuration(matchedVid.duration);
          if (vSecs > 0) {
            bTotalMins = Math.max(1, Math.round(vSecs / 60));
            bHours = Math.floor(bTotalMins / 60);
            bMins = bTotalMins % 60;
          }
        }
      }

      // Only fall back to parent template duration if this is the first slot (i === 0) and has 0 mins
      if (bTotalMins === 0 && totalTemplateMins > 0 && i === 0) {
        bTotalMins = totalTemplateMins;
        bHours = tHours;
        bMins = tMins;
      }

      window.recreateBroadcastGroups.push({
        accountId: b.accountId || b.account_id || template.account_id,
        channelName: b.channelName || b.channel_name || template.channel_name || null,
        title: b.title || template.title,
        originalTitle: b.title || template.title,
        streamId: b.streamId || template.stream_id || null,
        streamKey: b.streamKey || template.stream_key || '',
        thumbnailFolder: bThumbFolder,
        pinnedThumbnail: bPinnedThumb,
        thumbnailPath: b.thumbnailPath || template.thumbnail_path || null,
        durationHours: bHours,
        durationMinutes: bMins,
        streamDurationMinutes: bTotalMins,
        loopVideo: b.loopVideo !== undefined ? (b.loopVideo !== false && b.loopVideo !== 0 && b.loopVideo !== '0') : (template.loop_video !== false),
        videoId: slotVideoId,
        videoName: b.videoName || b.videoTitle || template.video_title || template.video_name || null,
        audioId: b.audioId || b.audio_id || template.audio_id || null,
        audioName: b.audioName || b.audioTitle || template.audio_title || template.audio_name || null,
        description: bDesc,
        privacyStatus: bPrivacy,
        titleFolderId: bTitleFolderId,
        selectedGapMinutes: b.selectedGapMinutes !== undefined ? (parseInt(b.selectedGapMinutes, 10) || 0) : 15,
        useTitleRotation: true,
        customTitle: false,
        times: [
          {
            scheduleTime: scheduledTimeStr,
            timeOnly: timeOnlyStr,
            durationHours: bHours,
            durationMinutes: bMins,
            streamDurationMinutes: bTotalMins
          }
        ]
      });
    });
  } else {
    // Single broadcast template:
    // IMPORTANT: If recurring is NOT active on template, strictly create ONLY 1 slot!
    // Never auto-expand leftover comma-separated times if user is scheduling once.
    // Single broadcast template: initialize groupTimes
    let groupTimes = [];
    if (template.recurring_enabled && recurringTimes.length > 0) {
      groupTimes = recurringTimes.map(t => ({
        scheduleTime: parseSlotTime(t, 15),
        timeOnly: t,
        durationHours: finalSingleHours,
        durationMinutes: finalSingleMins,
        streamDurationMinutes: finalSingleTotalMins
      })).sort((a, b) => new Date(a.scheduleTime) - new Date(b.scheduleTime));
    } else if (recurringTimes.length > 1) {
      groupTimes = recurringTimes.map((t, idx) => ({
        scheduleTime: parseSlotTime(t, 15 + idx * 30),
        timeOnly: t,
        durationHours: finalSingleHours,
        durationMinutes: finalSingleMins,
        streamDurationMinutes: finalSingleTotalMins
      })).sort((a, b) => new Date(a.scheduleTime) - new Date(b.scheduleTime));
    } else {
      const initialTimeStr = recurringTimes.length > 0 ? recurringTimes[0] : (template.recurring_time ? template.recurring_time.split(/[\s,]+/)[0] : null);
      const initialSched = parseSlotTime(initialTimeStr, 15);
      const initialTimeOnly = initialTimeStr || (initialSched && initialSched.includes('T') ? initialSched.split('T')[1].slice(0, 5) : '13:00');
      groupTimes = [
        {
          scheduleTime: initialSched,
          timeOnly: initialTimeOnly,
          durationHours: finalSingleHours,
          durationMinutes: finalSingleMins,
          streamDurationMinutes: finalSingleTotalMins
        }
      ];
    }

    const singleDesc = extractCleanDescription(template.description, 0);
    const singlePrivacy = template.privacy_status || template.privacyStatus || 'unlisted';
    const singleTitleFolderId = template.title_folder_id || null;

    const sThumbFolder = template.thumbnail_folder !== undefined ? template.thumbnail_folder : null;
    const sPinnedThumb = template.pinned_thumbnail || null;

    let finalSingleTotalMins = totalTemplateMins;
    let finalSingleHours = tHours;
    let finalSingleMins = tMins;
    if (finalSingleTotalMins === 0 && template.video_id && Array.isArray(window.allStudioVideos)) {
      const matchedVid = window.allStudioVideos.find(v => String(v.id) === String(template.video_id));
      if (matchedVid && matchedVid.duration) {
        const vSecs = parseStudioMediaDuration(matchedVid.duration);
        if (vSecs > 0) {
          finalSingleTotalMins = Math.max(1, Math.round(vSecs / 60));
          finalSingleHours = Math.floor(finalSingleTotalMins / 60);
          finalSingleMins = finalSingleTotalMins % 60;
        }
      }
    }

    window.recreateBroadcastGroups.push({
      title: template.title,
      originalTitle: template.title,
      streamId: template.stream_id || null,
      streamKey: template.stream_key || '',
      thumbnailFolder: sThumbFolder,
      pinnedThumbnail: sPinnedThumb,
      thumbnailPath: template.thumbnail_path || null,
      durationHours: finalSingleHours,
      durationMinutes: finalSingleMins,
      streamDurationMinutes: finalSingleTotalMins,
      loopVideo: template.loop_video !== false && template.loop_video !== 0 && template.loop_video !== '0',
      videoId: template.video_id || null,
      videoName: template.video_title || template.video_name || null,
      audioId: template.audio_id || null,
      audioName: template.audio_title || template.audio_name || null,
      description: singleDesc,
      privacyStatus: singlePrivacy,
      titleFolderId: singleTitleFolderId,
      useTitleRotation: true,
      customTitle: false,
      times: groupTimes
    });
  }

  // Open modal FIRST so it's guaranteed visible even before async operations
  const modal = document.getElementById('recreateFromTemplateModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }

  // Preload studio media async for instant name displays and quick picking
  try {
    preloadStudioMediaForRecreate();
  } catch (err) {
    console.warn('[recreate] preloadStudioMediaForRecreate error:', err);
  }

  // Render slots list
  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();

  // Load title rotation settings and check if enabled
  try {
    loadRecreateTitleRotationPreview();
  } catch (err) {
    console.warn('[recreate] loadRecreateTitleRotationPreview error:', err);
  }

  // Load thumbnail rotation preview
  try {
    loadRecreateThumbnailRotationPreview();
  } catch (err) {
    console.warn('[recreate] loadRecreateThumbnailRotationPreview error:', err);
  }

  // Load recurring settings from template
  try {
    loadRecreateRecurringSettings(template);
  } catch (err) {
    console.warn('[recreate] loadRecreateRecurringSettings error:', err);
  }

  // Update active schedule alert banner in modal (simple compact bar matching Image 2)
  const scheduleAlert = document.getElementById('recreateActiveScheduleAlert');
  const scheduleDesc = document.getElementById('recreateActiveScheduleDesc');
  const scheduleChannelName = document.getElementById('recreateScheduleChannelName');
  const scheduleTimeDisplay = document.getElementById('recreateScheduleTimeDisplay');
  const channelInfoBar = document.getElementById('recreateChannelInfoBar');

  if (scheduleAlert) {
    if (template.recurring_enabled) {
      // 1. Channel name at top-left
      const chName = template.channel_name || template.channelName || (template.account_id ? `Account #${template.account_id}` : 'YouTube Channel');
      if (scheduleChannelName) {
        scheduleChannelName.textContent = chName;
      }

      // 2. Schedule times & days
      let timeText = template.recurring_time || '13:00';
      if (template.recurring_pattern === 'weekly' && template.recurring_days) {
        const daysArr = Array.isArray(template.recurring_days) ? template.recurring_days : [template.recurring_days];
        const dayMap = { monday: 'Sen', tuesday: 'Sel', wednesday: 'Rab', thursday: 'Kam', friday: 'Jum', saturday: 'Sab', sunday: 'Min' };
        const shortDays = daysArr.map(d => dayMap[d.toLowerCase()] || d).join(', ');
        timeText = `${timeText} (${shortDays})`;
      }
      if (template.shuffle_daily) {
        timeText = `${timeText} • 🔀 Shuffle`;
      }
      if (scheduleTimeDisplay) {
        scheduleTimeDisplay.textContent = timeText;
      }

      // Backward compatibility element
      if (scheduleDesc) {
        scheduleDesc.textContent = `${chName} • ${timeText}`;
      }

      scheduleAlert.classList.remove('hidden');
      if (channelInfoBar) channelInfoBar.classList.add('hidden');
    } else {
      scheduleAlert.classList.add('hidden');
      if (channelInfoBar) channelInfoBar.classList.remove('hidden');
    }
  }
}
window.openRecreateFromTemplateModal = openRecreateFromTemplateModal;

// Synchronize flattened slots from groups for backwards compatibility
function syncRecreateSlotsFromGroups() {
  window.recreateSlots = [];
  if (Array.isArray(window.recreateBroadcastGroups)) {
    window.recreateBroadcastGroups.forEach((group, gIdx) => {
      (group.times || []).forEach((t, tIdx) => {
        window.recreateSlots.push({
          groupIndex: gIdx,
          timeIndex: tIdx,
          title: t.title !== undefined ? t.title : group.title,
          originalTitle: group.originalTitle,
          streamId: t.streamId !== undefined ? t.streamId : group.streamId,
          streamKey: t.streamKey !== undefined ? t.streamKey : group.streamKey,
          thumbnailFolder: t.thumbnailFolder !== undefined ? t.thumbnailFolder : group.thumbnailFolder,
          pinnedThumbnail: t.pinnedThumbnail || group.pinnedThumbnail,
          thumbnailPath: t.thumbnailPath || group.thumbnailPath,
          customTitle: t.customTitle !== undefined ? t.customTitle : group.customTitle,
          useTitleRotation: t.useTitleRotation !== undefined ? t.useTitleRotation : group.useTitleRotation,
          durationHours: t.durationHours !== undefined ? t.durationHours : group.durationHours,
          durationMinutes: t.durationMinutes !== undefined ? t.durationMinutes : group.durationMinutes,
          streamDurationMinutes: t.streamDurationMinutes !== undefined ? t.streamDurationMinutes : group.streamDurationMinutes,
          loopVideo: t.loopVideo !== undefined ? t.loopVideo : group.loopVideo,
          videoId: t.videoId || group.videoId,
          videoName: t.videoName || group.videoName,
          audioId: t.audioId || group.audioId,
          audioName: t.audioName || group.audioName,
          description: t.description !== undefined ? t.description : group.description,
          privacyStatus: t.privacyStatus || group.privacyStatus,
          titleFolderId: t.titleFolderId !== undefined ? t.titleFolderId : group.titleFolderId,
          scheduleTime: t.scheduleTime,
          timeOnly: t.timeOnly
        });
      });
    });
  }
}
window.syncRecreateSlotsFromGroups = syncRecreateSlotsFromGroups;

// Render the multi-slot schedule list for the recreate modal

/**
 * Format string datetime (YYYY-MM-DDTHH:mm)
 * Menjadi tampilan tanggal singkat (D/M/YY) dan jam terlihat jelas (HH.mm)
 * Contoh: 2026-09-12T09:00 -> { dateStr: '12/9/26', timeStr: '09.00' }
 */
function formatShortDateTimeDisplay(dtStr) {
  if (!dtStr) {
    const now = new Date();
    return {
      dateStr: `${now.getDate()}/${now.getMonth() + 1}/${String(now.getFullYear()).slice(-2)}`,
      timeStr: `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`
    };
  }

  // Parse YYYY-MM-DDTHH:mm string directly to prevent timezone skew
  if (typeof dtStr === 'string' && dtStr.includes('T')) {
    const [dPart, tPart] = dtStr.split('T');
    const dParts = dPart ? dPart.split('-') : [];
    if (dParts.length === 3 && dParts[0] && dParts[1] && dParts[2]) {
      const year = dParts[0].slice(-2);
      const month = parseInt(dParts[1], 10);
      const day = parseInt(dParts[2], 10);
      const cleanTime = (tPart || '00:00').slice(0, 5).replace(':', '.');
      if (!isNaN(day) && !isNaN(month)) {
        return {
          dateStr: `${day}/${month}/${year}`,
          timeStr: cleanTime
        };
      }
    }
  }

  const d = new Date(dtStr);
  if (!isNaN(d.getTime())) {
    const day = d.getDate();
    const month = d.getMonth() + 1;
    const year = String(d.getFullYear()).slice(-2);
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return {
      dateStr: `${day}/${month}/${year}`,
      timeStr: `${hours}.${minutes}`
    };
  }

  return { dateStr: '--/--/--', timeStr: '--.--' };
}
window.formatShortDateTimeDisplay = formatShortDateTimeDisplay;

/**
 * Format string datetime (YYYY-MM-DDTHH:mm) ke format tanggal Indonesia lengkap (e.g. 24 November 2026)
 */
function formatIndonesianFullDate(dtStr) {
  if (!dtStr) return 'Tanggal belum diatur';
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  try {
    if (typeof dtStr === 'string' && dtStr.includes('T')) {
      const [dPart] = dtStr.split('T');
      const parts = dPart.split('-');
      if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        if (!isNaN(d) && !isNaN(m) && months[m]) {
          return `${d} ${months[m]} ${y}`;
        }
      }
    }
    const d = new Date(dtStr);
    if (!isNaN(d.getTime())) {
      return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
    }
  } catch (_) { }
  return String(dtStr).slice(0, 10);
}
window.formatIndonesianFullDate = formatIndonesianFullDate;

/**
 * Format durasi menit ke label ramah pengguna (e.g. 4 jam, 4 menit, 1 jam 30 mnt)
 */
function formatDurationLabel(durMins) {
  const mTotal = parseInt(durMins, 10) || 0;
  if (mTotal <= 0) return '0 menit';
  const h = Math.floor(mTotal / 60);
  const m = mTotal % 60;
  if (h > 0 && m > 0) return `${h} jam ${m} mnt`;
  if (h > 0) return `${h} jam`;
  return `${m} menit`;
}
window.formatDurationLabel = formatDurationLabel;

/**
 * Toggle mode inline edit pada card jadwal
 */
function toggleEditSlotCard(groupIndex, timeIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (group._editingTimeIndex === timeIndex) {
    group._editingTimeIndex = null;
  } else {
    group._editingTimeIndex = timeIndex;
  }
  renderRecreateSlotList();
}
window.toggleEditSlotCard = toggleEditSlotCard;

// Render the multi-slot schedule list for the recreate modal (Grouped per Broadcast)
function renderRecreateSlotList() {
  const listEl = document.getElementById('recreateBroadcastList');
  if (!listEl || !window.recreateBroadcastGroups) return;

  const template = window.currentRecreateTemplate || {};

  syncRecreateSlotsFromGroups();

  const totalBroadcasts = window.recreateBroadcastGroups.length;
  const totalSlots = window.recreateSlots.length;

  const bCountBadge = document.getElementById('recreateBroadcastCountBadge');
  if (bCountBadge) {
    bCountBadge.textContent = `${totalBroadcasts} Siaran`;
  }

  const broadcastHeaderContainer = document.getElementById('recreateBroadcastHeaderContainer');
  if (broadcastHeaderContainer) {
    broadcastHeaderContainer.style.display = 'flex';
  }

  const slotCountBadge = document.getElementById('recreateSlotCountBadge');
  if (slotCountBadge) {
    slotCountBadge.textContent = `${totalSlots} Jadwal`;
  }

  const createBtnText = document.getElementById('recreateBtnText');
  if (createBtnText) {
    createBtnText.textContent = totalSlots > 1
      ? `Buat ${totalSlots} Siaran Terjadwal`
      : 'Buat Siaran Terjadwal';
  }

  const minDate = new Date(Date.now() + 10 * 60 * 1000);
  const minDateStr = formatLocalDateTime(minDate);

  // Check recurring mode: 'daily' | 'weekly' | 'none'
  const patternInput = document.getElementById('recreateRecurringPatternInput');
  const currentMode = patternInput ? patternInput.value : 'none';
  const isRecurring = (currentMode === 'daily' || currentMode === 'weekly');
  const badgeText = currentMode === 'daily' ? 'Harian' : (currentMode === 'weekly' ? 'Mingguan' : 'Sekali');
  const badgeIcon = currentMode === 'daily' ? 'ti-calendar' : (currentMode === 'weekly' ? 'ti-calendar-event' : 'ti-clock');

  let globalSlotOffset = 0;

  listEl.innerHTML = window.recreateBroadcastGroups.map((group, groupIndex) => {
    const canDeleteGroup = window.recreateBroadcastGroups.length > 1;
    const deleteGroupBtn = canDeleteGroup
      ? `<button type="button" onclick="removeRecreateBroadcastGroup(${groupIndex})"
           class="h-8 w-8 flex items-center justify-center text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg border border-gray-600/70 hover:border-red-500/50 transition-colors flex-shrink-0 active:scale-95"
           title="Hapus siaran #${groupIndex + 1} dari daftar template">
           <i class="ti ti-trash text-xs"></i>
         </button>`
      : '';

    const originalTitle = group.originalTitle || group.title || '';
    const activeDurMins = (group.times && group.times.length > 0)
      ? getSlotDurationMinutes(groupIndex, group.times.length - 1)
      : getGroupStreamDurationMinutes(groupIndex);
    const groupGapMins = group.selectedGapMinutes !== undefined ? parseInt(group.selectedGapMinutes, 10) : 15;

    const timesHtml = (group.times || []).map((t, timeIndex) => {
      const slotGlobalIdx = globalSlotOffset + timeIndex;
      const canDeleteTime = (group.times || []).length > 1;
      const deleteTimeBtn = canDeleteTime
        ? `<button type="button" onclick="removeTimeFromGroup(${groupIndex}, ${timeIndex})"
             class="h-8 px-3.5 bg-[#381624] hover:bg-[#4d1f32] text-rose-300 hover:text-white border border-rose-500/35 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
             title="Hapus jadwal ini">
             <i class="ti ti-trash text-xs"></i>
             <span>Hapus</span>
           </button>`
        : '';

      const isEditingCard = Boolean(group._editingTimeIndex === timeIndex);

      // Calculate slot duration & start/end ms for this slot
      const slotDurMins = getSlotDurationMinutes(groupIndex, timeIndex);
      const slotDurH = t.durationHours !== undefined ? (parseInt(t.durationHours, 10) || 0) : Math.floor(slotDurMins / 60);
      const slotDurM = t.durationMinutes !== undefined ? (parseInt(t.durationMinutes, 10) || 0) : (slotDurMins % 60);

      let slotStartMs = 0;
      if (t.scheduleTime) {
        const p = new Date(t.scheduleTime);
        if (!isNaN(p.getTime())) slotStartMs = p.getTime();
      }
      if (!slotStartMs && t.timeOnly) {
        const sched = calculateUpcomingDateTimeForSlot(t.timeOnly, isRecurring ? 'daily' : 'none');
        const p = new Date(sched);
        if (!isNaN(p.getTime())) slotStartMs = p.getTime();
      }

      let gapBadgeHtml = '';
      let estRangeStr = '';
      let isColliding = false;
      let overlapMins = 0;

      if (slotStartMs > 0) {
        const slotEndMs = slotStartMs + slotDurMins * 60 * 1000;
        const startFormatted = formatShortDateTimeDisplay(formatLocalDateTime(new Date(slotStartMs)));
        const endFormatted = formatShortDateTimeDisplay(formatLocalDateTime(new Date(slotEndMs)));
        estRangeStr = `${startFormatted.timeStr} - ${endFormatted.timeStr}`;

        if (timeIndex > 0 && group.times[timeIndex - 1]) {
          const prevT = group.times[timeIndex - 1];
          const prevSlotDurMins = getSlotDurationMinutes(groupIndex, timeIndex - 1);
          let prevStartMs = 0;
          if (prevT.scheduleTime) {
            const p = new Date(prevT.scheduleTime);
            if (!isNaN(p.getTime())) prevStartMs = p.getTime();
          }
          if (!prevStartMs && prevT.timeOnly) {
            const sched = calculateUpcomingDateTimeForSlot(prevT.timeOnly, isRecurring ? 'daily' : 'none');
            const p = new Date(sched);
            if (!isNaN(p.getTime())) prevStartMs = p.getTime();
          }

          if (prevStartMs > 0) {
            const prevEndMs = prevStartMs + prevSlotDurMins * 60 * 1000;
            const diffMs = slotStartMs - prevEndMs;
            const diffMins = Math.round(diffMs / 60000);

            if (diffMs < 0) {
              isColliding = true;
              overlapMins = Math.abs(diffMins);
              gapBadgeHtml = `
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-rose-300 bg-rose-500/20 border border-rose-500/40 animate-pulse whitespace-nowrap"
                      title="Siaran ini tabrakan ${overlapMins} menit!">
                  <i class="ti ti-alert-triangle text-xs text-rose-400"></i>
                  <span>Bentrok (-${overlapMins}m)</span>
                </span>
                <button type="button" onclick="autoFixSlotCollision(${groupIndex}, ${timeIndex})"
                  class="h-6 px-2 bg-rose-500/30 hover:bg-rose-500/45 text-rose-200 border border-rose-500/50 rounded-lg text-xs font-bold transition-all flex items-center gap-1 active:scale-95 shadow-2xs cursor-pointer"
                  title="Sesuaikan jam ini otomatis agar tidak tabrakan">
                  <i class="ti ti-wand text-xs"></i>
                  <span>Perbaiki</span>
                </button>
              `;
            } else {
              const gHour = Math.floor(diffMins / 60);
              const gRemMin = diffMins % 60;
              const gapText = gHour > 0 ? (gRemMin > 0 ? `${gHour}j ${gRemMin}m` : `${gHour} jam`) : `${diffMins}m`;
              gapBadgeHtml = `
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 whitespace-nowrap"
                      title="Jeda aman ${gapText} setelah Siaran #${timeIndex} selesai">
                  <i class="ti ti-check text-xs"></i>
                  <span>Jeda ${gapText}</span>
                </span>
              `;
            }
          }
        }
      }

      // Display values
      let timeOnlyVal = t.timeOnly || '13:00';
      if (!timeOnlyVal && t.scheduleTime && t.scheduleTime.includes('T')) {
        timeOnlyVal = t.scheduleTime.split('T')[1].slice(0, 5);
      }
      const fullDateStr = isRecurring ? 'Setiap Hari' : formatIndonesianFullDate(t.scheduleTime);
      const repeatText = isRecurring ? (currentMode === 'weekly' ? 'Mingguan' : 'Harian') : 'Sekali';
      const slotDurText = formatDurationLabel(slotDurMins);
      const slotNumStr = String(timeIndex + 1).padStart(2, '0');

      // Title & Title Rotation resolution for this exact slot
      const isSlotRotated = Boolean(
        t.useTitleRotation !== false &&
        !t.customTitle &&
        group.useTitleRotation !== false &&
        !group.customTitle &&
        Array.isArray(window.recreateNextTitles) &&
        window.recreateNextTitles[slotGlobalIdx] &&
        window.recreateNextTitles[slotGlobalIdx].title
      );
      const slotRotatedTitle = isSlotRotated ? window.recreateNextTitles[slotGlobalIdx].title : null;
      const isSlotCustom = Boolean(t.customTitle && t.title);
      const currentSlotTitle = isSlotCustom
        ? t.title
        : (slotRotatedTitle || t.title || (timeIndex === 0 ? group.title : null) || originalTitle);

      // Title folder resolution
      const resolvedFolderId = (t.titleFolderId !== undefined && t.titleFolderId !== null && t.titleFolderId !== '__KEEP__')
        ? t.titleFolderId
        : ((group.titleFolderId !== undefined && group.titleFolderId !== null && group.titleFolderId !== '__KEEP__')
          ? group.titleFolderId
          : (template.title_folder_id || null));
      let folderName = '';
      if (resolvedFolderId && Array.isArray(window.titleFolders)) {
        const f = window.titleFolders.find(x => String(x.id) === String(resolvedFolderId));
        if (f) folderName = f.name;
      }
      if (!folderName && template.title_folder_name) folderName = template.title_folder_name;
      const titleFolderBadgeHtml = folderName ? `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-purple-300 bg-purple-500/15 border border-purple-500/30 shadow-xs"
              title="Folder Rotasi Judul: ${escapeHtml(folderName)}">
          <i class="ti ti-folder text-xs text-purple-400"></i>
          <span class="truncate max-w-[130px] sm:max-w-[180px]">${escapeHtml(folderName)}</span>
        </span>` : `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-purple-300 bg-purple-500/15 border border-purple-500/30 shadow-xs">
          <i class="ti ti-folder text-xs text-purple-400"></i>
          <span>Rotasi Judul</span>
        </span>`;

      // Thumbnail resolution for this slot
      const rotatedThumb = (Array.isArray(window.recreateNextThumbnails) && window.recreateNextThumbnails[slotGlobalIdx])
        ? window.recreateNextThumbnails[slotGlobalIdx]
        : null;
      const resolvedThumbFolder = (t.thumbnailFolder !== undefined && t.thumbnailFolder !== null && t.thumbnailFolder !== '__KEEP__')
        ? (t.thumbnailFolder === '__ROOT__' ? '' : t.thumbnailFolder)
        : ((group.thumbnailFolder !== undefined && group.thumbnailFolder !== null && group.thumbnailFolder !== '__KEEP__')
          ? (group.thumbnailFolder === '__ROOT__' ? '' : group.thumbnailFolder)
          : (template.thumbnail_folder !== undefined ? template.thumbnail_folder : null));

      let thumbnailBadgeHtml = '';
      const pinnedPath = t.pinnedThumbnail || group.pinnedThumbnail;
      if (pinnedPath) {
        let pinName = 'Dipin';
        if (typeof pinnedPath === 'string') {
          const base = pinnedPath.split(/[\/\\]/).pop();
          if (base) pinName = base;
        } else if (t.thumbnailPath || group.thumbnailPath) {
          const base = (t.thumbnailPath || group.thumbnailPath).split(/[\/\\]/).pop();
          if (base) pinName = base;
        }
        thumbnailBadgeHtml = `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-amber-300 bg-amber-500/15 border border-amber-500/30 shadow-xs"
                title="Thumbnail Dipin (Tetap pada pilihan, tidak rotasi): ${escapeHtml(pinName)}">
            <i class="ti ti-pin text-xs text-amber-400"></i>
            <span class="truncate max-w-[130px] sm:max-w-[180px]">Dipin: ${escapeHtml(pinName)}</span>
          </span>`;
      } else if (rotatedThumb && rotatedThumb.filename) {
        const folderLabel = resolvedThumbFolder || 'Root';
        thumbnailBadgeHtml = `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-blue-300 bg-blue-500/15 border border-blue-500/30 shadow-xs"
                title="Rotasi Thumbnail: ${escapeHtml(rotatedThumb.filename)} (Folder: ${escapeHtml(folderLabel)})">
            <i class="ti ti-photo text-xs text-blue-400"></i>
            <span class="truncate max-w-[130px] sm:max-w-[180px]">${escapeHtml(folderLabel)}: ${escapeHtml(rotatedThumb.filename)}</span>
          </span>`;
      } else if (resolvedThumbFolder !== null && resolvedThumbFolder !== undefined) {
        const folderLabel = resolvedThumbFolder || 'Root';
        thumbnailBadgeHtml = `
          <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-blue-300 bg-blue-500/15 border border-blue-500/30 shadow-xs"
                title="Folder Thumbnail: ${escapeHtml(folderLabel)}">
            <i class="ti ti-photo text-xs text-blue-400"></i>
            <span>${escapeHtml(folderLabel)}</span>
          </span>`;
      }

      // Video & Audio badges
      const vidName = t.videoName || group.videoName || template.video_title || template.video_name || (t.videoId ? `Video #${t.videoId}` : (group.videoId ? `Video #${group.videoId}` : ''));
      const videoBadgeHtml = vidName ? `
        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 shadow-xs truncate max-w-[150px]" title="Video: ${escapeHtml(vidName)}">
          <i class="ti ti-video text-xs text-indigo-400"></i>
          <span class="truncate">${escapeHtml(vidName)}</span>
        </span>` : '';

      const audName = t.audioName || group.audioName || template.audio_name || (t.audioId ? `Audio #${t.audioId}` : (group.audioId ? `Audio #${group.audioId}` : ''));
      const audioBadgeHtml = audName ? `
        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs text-teal-300 bg-teal-500/15 border border-teal-500/30 shadow-xs truncate max-w-[150px]" title="Audio: ${escapeHtml(audName)}">
          <i class="ti ti-music text-xs text-teal-400"></i>
          <span class="truncate">${escapeHtml(audName)}</span>
        </span>` : '';

      const durationBadgeHtml = `
        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs text-amber-300 bg-amber-500/15 border border-amber-500/30 shadow-xs" title="Durasi Siaran: ${slotDurText}">
          <i class="ti ti-clock text-xs text-amber-400"></i>
          <span>${slotDurText}</span>
        </span>`;

      // Title header display
      let titleDisplayMain = '';
      if (isSlotCustom) {
        titleDisplayMain = `
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2">${escapeHtml(currentSlotTitle)}</span>
            <span class="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.2 rounded font-normal flex-shrink-0">Kustom</span>
          </div>`;
      } else if (isSlotRotated) {
        titleDisplayMain = `
          <div class="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2 flex items-center gap-1.5" title="Judul dari Rotasi Judul">
            <i class="ti ti-rotate-clockwise text-xs text-primary flex-shrink-0"></i>
            <span>${escapeHtml(currentSlotTitle)}</span>
          </div>`;
      } else {
        titleDisplayMain = `
          <div class="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2" title="${escapeHtml(currentSlotTitle)}">
            ${escapeHtml(currentSlotTitle)}
          </div>`;
      }

      // Complete Full Broadcast Card Layout for each schedule slot
      return `
        <div class="bg-[#131a31] border border-[#243053] rounded-2xl p-3.5 sm:p-4 shadow-md space-y-3.5 transition-all hover:border-[#354675] w-full">
          <!-- Hidden inputs for backend submission -->
          ${isRecurring ? `
            <input type="hidden" id="group_${groupIndex}_time_${timeIndex}" name="groupTime_${groupIndex}[]" value="${timeOnlyVal}">
          ` : `
            <input type="hidden" id="group_${groupIndex}_datetime_${timeIndex}" name="groupDateTime_${groupIndex}[]" value="${t.scheduleTime || ''}">
          `}

          <!-- Line 1: [ 01 ] + Judul & Asli + [ ••• ] Menu & Hapus (Mockup Matching) -->
          <div class="flex items-start gap-3 w-full">
            <div class="w-12 h-12 rounded-xl bg-[#523b7a] border border-purple-400/30 flex items-center justify-center text-white font-bold text-xl flex-shrink-0 shadow-inner mt-0.5">
              ${slotNumStr}
            </div>
            <div class="min-w-0 flex-1">
              ${titleDisplayMain}
              <div class="text-xs text-gray-400 truncate mt-0.5" title="Asli: ${escapeHtml(originalTitle)}">
                Asli: <span class="text-gray-400">${escapeHtml(originalTitle)}</span>
              </div>
            </div>
            <div class="flex items-center gap-1 flex-shrink-0 ml-1">
              <button type="button" onclick="openRecreateGroupFullEditor(${groupIndex}, ${timeIndex})"
                class="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                title="Edit Full Jadwal #${timeIndex + 1}">
                <i class="ti ti-dots text-lg"></i>
              </button>
              ${deleteTimeBtn}
            </div>
          </div>

          <!-- Line 2: Badges Row (Folder, Thumbnail, Video, Audio, Durasi, Bentrok) -->
          <div class="flex items-center gap-2 flex-wrap pt-0.5">
            ${isColliding ? gapBadgeHtml : `
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Aktif</span>
              </span>
              ${gapBadgeHtml}
            `}
            ${titleFolderBadgeHtml}
            ${thumbnailBadgeHtml}
            ${videoBadgeHtml}
            ${audioBadgeHtml}
            ${durationBadgeHtml}
          </div>

          <!-- Line 3: Tombol Aksi (Edit Full dan Edit Judul Ukuran Sama Rata) -->
          <div class="grid grid-cols-2 gap-2.5 w-full pt-1">
            <button type="button" onclick="openRecreateGroupFullEditor(${groupIndex}, ${timeIndex})"
              class="h-11 sm:h-12 bg-[#204373] hover:bg-[#28528c] text-blue-200 border border-blue-400/30 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98] shadow-sm cursor-pointer"
              title="Edit Full Jadwal #${timeIndex + 1}: Judul, Rotasi, Thumbnail, Stream Key, Media & Durasi">
              <i class="ti ti-pencil text-sm text-blue-200"></i>
              <span>Edit Full</span>
            </button>
            <button type="button" onclick="editRecreateSlotTitle(${groupIndex}, ${timeIndex})"
              class="h-11 sm:h-12 bg-[#2a344d] hover:bg-[#344161] text-gray-200 border border-gray-600/40 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.98] shadow-sm cursor-pointer"
              title="Edit judul jadwal #${timeIndex + 1}">
              <i class="ti ti-typography text-sm text-gray-200"></i>
              <span>Edit Judul</span>
            </button>
          </div>

          <!-- Inline Title Editor (if active for this slot) -->
          ${t._isEditingTitle ? `
            <div class="p-3 bg-[#182138] rounded-xl border border-primary/50 space-y-2 mt-2">
              <label class="text-[11px] font-semibold text-gray-300 flex items-center gap-1.5">
                <i class="ti ti-typography text-xs text-primary"></i> Edit Judul Jadwal #${timeIndex + 1}:
              </label>
              <input type="text" id="slotTitleInput_${groupIndex}_${timeIndex}"
                value="${escapeHtml(currentSlotTitle)}"
                placeholder="Ketik judul kustom untuk jadwal ini..."
                class="w-full h-9 px-3 bg-[#0f1424] border border-gray-600 focus:border-primary rounded-xl text-xs font-semibold text-white transition-colors"
                onkeydown="if(event.key==='Enter'){event.preventDefault();saveRecreateSlotTitle(${groupIndex}, ${timeIndex});}else if(event.key==='Escape'){cancelEditRecreateSlotTitle(${groupIndex}, ${timeIndex});}">
              
              <div class="flex items-center justify-between pt-1">
                <label class="inline-flex items-center gap-1.5 text-[11px] text-gray-400 cursor-pointer">
                  <input type="checkbox" id="slotTitleRotToggle_${groupIndex}_${timeIndex}"
                    class="rounded border-gray-600 text-primary focus:ring-0 w-3.5 h-3.5 bg-dark-700"
                    ${t.useTitleRotation !== false && !t.customTitle ? 'checked' : ''}>
                  <span>Gunakan rotasi otomatis</span>
                </label>
                <div class="flex items-center gap-2">
                  <button type="button" onclick="cancelEditRecreateSlotTitle(${groupIndex}, ${timeIndex})"
                    class="h-7 px-2.5 text-xs text-gray-400 hover:text-white bg-transparent hover:bg-white/5 rounded-lg transition-colors cursor-pointer">
                    Batal
                  </button>
                  <button type="button" onclick="saveRecreateSlotTitle(${groupIndex}, ${timeIndex})"
                    class="h-7 px-3 bg-primary hover:bg-primary-focus text-white rounded-lg text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1 shadow-sm">
                    <i class="ti ti-check text-xs"></i>
                    <span>Simpan</span>
                  </button>
                </div>
              </div>
            </div>
          ` : ''}

          <!-- Form Edit Waktu & Durasi (if inline edit is active) -->
          ${isEditingCard ? `
            <div class="bg-[#182138] border border-primary/50 rounded-xl p-3 space-y-3 mt-2">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <label class="text-[11px] text-gray-400 font-semibold flex items-center gap-1">
                    <i class="ti ti-calendar-time text-xs text-primary"></i> Waktu Mulai:
                  </label>
                  ${isRecurring ? `
                    <input type="time" id="group_${groupIndex}_time_${timeIndex}" name="groupTime_${groupIndex}[]" required value="${timeOnlyVal}"
                      onchange="updateGroupSlotTime(${groupIndex}, ${timeIndex}, this.value, true)"
                      class="w-full h-9 px-3 bg-[#0f1424] hover:bg-[#151c33] border border-gray-600 focus:border-primary rounded-xl text-xs font-bold text-white text-center [color-scheme:dark] transition-colors">
                  ` : `
                    <input type="datetime-local" id="group_${groupIndex}_datetime_${timeIndex}" name="groupDateTime_${groupIndex}[]" required min="${minDateStr}" value="${t.scheduleTime || ''}"
                      onchange="handleRecreateDateTimeChange(${groupIndex}, ${timeIndex}, this)"
                      class="w-full h-9 px-3 bg-[#0f1424] hover:bg-[#151c33] border border-gray-600 focus:border-primary rounded-xl text-xs font-bold text-white [color-scheme:dark] transition-colors">
                  `}
                </div>

                <div class="space-y-1">
                  <label class="text-[11px] text-gray-400 font-semibold flex items-center gap-1">
                    <i class="ti ti-clock text-xs text-amber-400"></i> Durasi Siaran:
                  </label>
                  <div class="flex items-center gap-1.5 h-9 bg-[#0f1424] px-3 rounded-xl border border-gray-600">
                    <input type="number" min="0" max="24" value="${slotDurH}"
                      onchange="updateGroupSlotDuration(${groupIndex}, ${timeIndex}, this.value, null)"
                      class="w-10 h-7 text-center bg-dark-700 hover:bg-dark-600 border border-gray-500 focus:border-primary rounded-lg text-xs font-bold text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none">
                    <span class="text-xs text-gray-400 font-medium">jam</span>
                    <input type="number" min="0" max="59" value="${slotDurM}"
                      onchange="updateGroupSlotDuration(${groupIndex}, ${timeIndex}, null, this.value)"
                      class="w-10 h-7 text-center bg-dark-700 hover:bg-dark-600 border border-gray-500 focus:border-primary rounded-lg text-xs font-bold text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none">
                    <span class="text-xs text-gray-400 font-medium">mnt</span>
                  </div>
                </div>
              </div>

              <!-- Footer Edit Mode -->
              <div class="flex items-center justify-between pt-2 border-t border-[#243053]/60">
                <span class="text-xs text-gray-400 font-mono">Estimasi: <strong class="text-white">${estRangeStr}</strong></span>
                <button type="button" onclick="toggleEditSlotCard(${groupIndex}, ${timeIndex})"
                  class="h-8 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 cursor-pointer">
                  <i class="ti ti-check text-xs"></i>
                  <span>Selesai</span>
                </button>
              </div>
            </div>
          ` : `
            <!-- 3-Column Info Grid: Pengulangan | Durasi | Waktu Mulai (Mockup Matching) -->
            <div class="grid grid-cols-3 divide-x divide-[#243053] py-2 border-y border-[#243053]/80">
              <!-- Col 1: Pengulangan -->
              <div class="px-2 sm:px-3 py-1 space-y-1">
                <div class="flex items-center gap-1.5 text-gray-400 text-xs">
                  <i class="ti ti-repeat text-sm text-gray-400"></i>
                  <span class="text-[11px]">Pengulangan</span>
                </div>
                <div class="text-sm sm:text-base font-bold text-white capitalize">
                  ${repeatText}
                </div>
              </div>

              <!-- Col 2: Durasi -->
              <div class="px-2 sm:px-3 py-1 space-y-1 cursor-pointer hover:bg-white/5 rounded-lg transition-colors" title="Klik untuk edit durasi" onclick="toggleEditSlotCard(${groupIndex}, ${timeIndex})">
                <div class="flex items-center gap-1.5 text-gray-400 text-xs">
                  <i class="ti ti-clock text-sm text-gray-400"></i>
                  <span class="text-[11px]">Durasi</span>
                </div>
                <div class="text-sm sm:text-base font-bold text-white">
                  ${slotDurText}
                </div>
              </div>

              <!-- Col 3: Waktu Mulai -->
              <div class="px-2 sm:px-3 py-1 space-y-1 cursor-pointer hover:bg-white/5 rounded-lg transition-colors" title="Klik untuk edit waktu mulai" onclick="toggleEditSlotCard(${groupIndex}, ${timeIndex})">
                <div class="flex items-center gap-1.5 text-gray-400 text-xs">
                  <i class="ti ti-calendar-time text-sm text-gray-400"></i>
                  <span class="text-[11px]">Waktu mulai</span>
                </div>
                <div class="text-sm sm:text-base font-bold text-white tracking-wider">
                  ${timeOnlyVal}
                </div>
              </div>
            </div>

            <!-- Card Footer: Tanggal + Tombol Edit Waktu & Hapus (Mockup Matching) -->
            <div class="flex items-center justify-between pt-0.5 flex-wrap gap-2">
              <div class="flex items-center gap-2 text-xs text-gray-300 font-medium">
                <i class="ti ti-calendar text-gray-400 text-sm flex-shrink-0"></i>
                <span class="truncate">${fullDateStr}</span>
              </div>
              <div class="flex items-center gap-2 flex-shrink-0">
                <button type="button" onclick="toggleEditSlotCard(${groupIndex}, ${timeIndex})"
                  class="h-8 px-3.5 bg-[#1a2645] hover:bg-[#23335c] text-blue-300 hover:text-white border border-blue-500/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                  title="Edit waktu dan durasi jadwal ini">
                  <i class="ti ti-pencil text-xs"></i>
                  <span>Edit Waktu</span>
                </button>
                ${deleteTimeBtn}
              </div>
            </div>
          `}
        </div>
      `;
    }).join('');

    globalSlotOffset += (group.times || []).length;

    return `
      <div id="groupCard_${groupIndex}" class="space-y-3">
        ${canDeleteGroup ? `
          <div class="flex items-center justify-between text-xs text-gray-400 font-semibold px-1">
            <span class="flex items-center gap-1.5 text-gray-300">
              <i class="ti ti-broadcast text-primary"></i> Siaran #${groupIndex + 1}
            </span>
            ${deleteGroupBtn}
          </div>
        ` : ''}

        <!-- Sub-kontainer Jam Tayang Bertingkat (Mockup Matching) -->
        <div class="bg-[#0d1222]/95 rounded-2xl p-3.5 sm:p-4 border border-[#1f2845] space-y-4 shadow-xl">
          <!-- 1. Header Jam Tayang Siaran + Tombol Tambah Jam -->
          <div class="flex items-center justify-between gap-3 pb-3 border-b border-[#1f2845]">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center text-primary shadow-inner flex-shrink-0">
                <i class="ti ti-clock text-xl"></i>
              </div>
              <div class="min-w-0">
                <h4 class="text-base sm:text-lg font-bold text-white tracking-tight leading-tight truncate">Jam Tayang Siaran</h4>
                <p class="text-xs text-gray-400 mt-0.5 truncate">Kelola jadwal penayangan otomatis</p>
              </div>
            </div>
            <button type="button" onclick="addCustomTimeToGroup(${groupIndex})"
              class="h-9 px-3.5 sm:px-4 bg-primary hover:bg-primary-focus active:scale-95 text-white rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 shadow-md shadow-primary/25 cursor-pointer flex-shrink-0"
              title="Tambah jadwal baru (dihitung otomatis dari durasi + jeda)">
              <i class="ti ti-plus text-sm"></i>
              <span>Tambah Jam</span>
            </button>
          </div>

          <!-- 2. Sub-header: Daftar Jadwal & Badge Jumlah -->
          <div class="flex items-center justify-between text-xs pt-0.5">
            <div class="flex items-center gap-2 font-bold text-sm text-white">
              <i class="ti ti-stack-2 text-base text-gray-400"></i>
              <span>Daftar Jadwal</span>
            </div>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span>${(group.times || []).length} Jadwal</span>
            </span>
          </div>

          <!-- 3. List Schedule Cards (Each is complete full layout!) -->
          <div class="space-y-3">
            ${timesHtml}
          </div>

          <!-- 4. Section: Jadwal Cerdas Otomatis (Mockup Matching) -->
          <div class="bg-[#131a31] rounded-2xl p-3.5 sm:p-4 border border-[#243053] space-y-3.5 shadow-md">
            <!-- Header Jadwal Cerdas Otomatis -->
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-start gap-2.5">
                <i class="ti ti-bolt text-amber-400 text-lg flex-shrink-0 mt-0.5"></i>
                <div>
                  <span class="text-sm sm:text-base font-bold text-white block leading-tight">Jadwal Cerdas Otomatis</span>
                  <span class="text-xs text-gray-400 block mt-0.5">Atur jeda antar penayangan</span>
                </div>
              </div>
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300 flex-shrink-0">
                <i class="ti ti-bolt text-xs"></i>
                <span>Otomatis</span>
              </span>
            </div>

            <!-- Two Cards: Durasi & Jeda -->
            <div class="grid grid-cols-2 gap-2.5 sm:gap-3">
              <!-- Card 1: Durasi -->
              <div class="bg-[#182138] rounded-xl p-3 border border-[#243053] flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-[#243053]/70 flex items-center justify-center text-gray-300 flex-shrink-0">
                  <i class="ti ti-clock text-lg"></i>
                </div>
                <div class="min-w-0 flex-1">
                  <span class="text-[11px] text-gray-400 font-medium block leading-tight">Durasi Siaran</span>
                  <span class="text-xs sm:text-sm font-bold text-white block truncate mt-0.5">${formatDurationLabel(activeDurMins)}</span>
                  <span class="text-[10px] text-gray-400 block truncate mt-0.5">+ Jeda ${groupGapMins}m (Siklus ${formatDurationLabel(activeDurMins + groupGapMins)})</span>
                </div>
              </div>

              <!-- Card 2: Jeda -->
              <div class="bg-[#182138] rounded-xl p-3 border border-[#243053] hover:border-primary/50 flex items-center gap-3 relative cursor-pointer transition-colors shadow-2xs">
                <div class="w-9 h-9 rounded-lg bg-[#243053]/70 flex items-center justify-center text-gray-300 flex-shrink-0 pointer-events-none">
                  <i class="ti ti-player-pause text-lg"></i>
                </div>
                <div class="min-w-0 flex-1 pointer-events-none">
                  <span class="text-[11px] text-gray-400 font-medium block leading-tight">Jeda Antar Siaran</span>
                  <span class="text-xs sm:text-sm font-bold text-white block truncate mt-0.5">${groupGapMins} Menit ${groupGapMins === 15 ? '(Ideal)' : ''}</span>
                  <span class="text-[10px] text-emerald-400 block truncate mt-0.5">Anti-tabrakan otomatis</span>
                </div>
                <i class="ti ti-chevron-down text-gray-400 text-sm ml-auto pointer-events-none flex-shrink-0"></i>

                <!-- Invisible select over the entire card -->
                <select id="groupGap_${groupIndex}" onchange="updateGroupGapMinutes(${groupIndex}, this.value)"
                  class="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 [color-scheme:dark]">
                  <option value="5" ${groupGapMins === 5 ? 'selected' : ''}>5 Menit</option>
                  <option value="10" ${groupGapMins === 10 ? 'selected' : ''}>10 Menit</option>
                  <option value="15" ${groupGapMins === 15 ? 'selected' : ''}>15 Menit (Ideal)</option>
                  <option value="30" ${groupGapMins === 30 ? 'selected' : ''}>30 Menit</option>
                  <option value="60" ${groupGapMins === 60 ? 'selected' : ''}>60 Menit</option>
                </select>
              </div>
            </div>

            <!-- Tombol Cepat Frekuensi Tayang -->
            <div class="grid grid-cols-5 gap-1.5 pt-0.5">
              <button type="button" onclick="generateSmartChainedTimes(${groupIndex}, 2)"
                class="h-7.5 px-1 rounded-xl bg-[#182138] hover:bg-primary/20 border border-[#243053] hover:border-primary/50 text-gray-300 hover:text-primary text-[11px] font-semibold transition-all active:scale-95 flex items-center justify-center ${((group.times || []).length === 2) ? 'border-primary bg-primary/15 text-primary font-bold' : ''}"
                title="Jadwalkan tayang 2x sehari">
                <span>Tayang 2x</span>
              </button>
              <button type="button" onclick="generateSmartChainedTimes(${groupIndex}, 3)"
                class="h-7.5 px-1 rounded-xl bg-[#182138] hover:bg-primary/20 border border-[#243053] hover:border-primary/50 text-gray-300 hover:text-primary text-[11px] font-semibold transition-all active:scale-95 flex items-center justify-center ${((group.times || []).length === 3) ? 'border-primary bg-primary/15 text-primary font-bold' : ''}"
                title="Jadwalkan tayang 3x sehari">
                <span>Tayang 3x</span>
              </button>
              <button type="button" onclick="generateSmartChainedTimes(${groupIndex}, 4)"
                class="h-7.5 px-1 rounded-xl bg-[#182138] hover:bg-primary/20 border border-[#243053] hover:border-primary/50 text-gray-300 hover:text-primary text-[11px] font-semibold transition-all active:scale-95 flex items-center justify-center ${((group.times || []).length === 4) ? 'border-primary bg-primary/15 text-primary font-bold' : ''}"
                title="Jadwalkan tayang 4x sehari">
                <span>Tayang 4x</span>
              </button>
              <button type="button" onclick="generateSmartChainedTimes(${groupIndex}, 5)"
                class="h-7.5 px-1 rounded-xl bg-[#182138] hover:bg-primary/20 border border-[#243053] hover:border-primary/50 text-gray-300 hover:text-primary text-[11px] font-semibold transition-all active:scale-95 flex items-center justify-center ${((group.times || []).length === 5) ? 'border-primary bg-primary/15 text-primary font-bold' : ''}"
                title="Jadwalkan tayang 5x sehari">
                <span>Tayang 5x</span>
              </button>
              <button type="button" onclick="promptCustomChainedTimes(${groupIndex})"
                class="h-7.5 px-1 rounded-xl bg-[#182138] hover:bg-blue-500/20 border border-[#243053] hover:border-blue-500/50 text-gray-300 hover:text-blue-400 text-[11px] font-semibold transition-all active:scale-95 flex items-center justify-center"
                title="Tentukan frekuensi tayang kustom">
                <span>Custom</span>
              </button>
            </div>

            <!-- Big Golden Button: Rapikan Jeda (Matching Mockup) -->
            <button type="button" onclick="autoAlignAllGroupTimes(${groupIndex})"
              class="w-full h-11 bg-gradient-to-r from-[#7a4e17] via-[#a36821] to-[#7a4e17] hover:from-[#8e5a1b] hover:to-[#b87525] text-[#fff4df] hover:text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-amber-950/40 border border-[#b87d2f]/50 transition-all active:scale-[0.99] cursor-pointer"
              title="Hitung dan rapikan semua jeda siaran otomatis agar 100% anti-tabrakan">
              <i class="ti ti-wand text-base"></i>
              <span>Rapikan Jeda</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// Helper to get total stream duration in minutes for a group
function getGroupStreamDurationMinutes(groupIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return 60;
  const group = window.recreateBroadcastGroups[groupIndex];

  let durH = parseInt(group.durationHours, 10) || 0;
  let durM = parseInt(group.durationMinutes, 10) || 0;
  let durTotal = group.streamDurationMinutes !== undefined ? parseInt(group.streamDurationMinutes, 10) : ((durH * 60) + durM);

  if (durTotal <= 0 && group.videoId && Array.isArray(window.allStudioVideos)) {
    const matchedVid = window.allStudioVideos.find(v => String(v.id) === String(group.videoId));
    if (matchedVid && matchedVid.duration) {
      const vSecs = parseStudioMediaDuration(matchedVid.duration);
      if (vSecs > 0) {
        durTotal = Math.max(1, Math.round(vSecs / 60));
      }
    }
  }

  if (durTotal <= 0 && window.currentRecreateTemplate) {
    const t = window.currentRecreateTemplate;
    durTotal = parseInt(t.stream_duration_minutes, 10) || (((parseInt(t.duration_hours, 10) || 0) * 60) + (parseInt(t.duration_minutes, 10) || 0)) || 0;
    if (durTotal <= 0 && t.video_id && Array.isArray(window.allStudioVideos)) {
      const matchedVid = window.allStudioVideos.find(v => String(v.id) === String(t.video_id));
      if (matchedVid && matchedVid.duration) {
        const vSecs = parseStudioMediaDuration(matchedVid.duration);
        if (vSecs > 0) {
          durTotal = Math.max(1, Math.round(vSecs / 60));
        }
      }
    }
  }

  return durTotal > 0 ? durTotal : 60;
}
window.getGroupStreamDurationMinutes = getGroupStreamDurationMinutes;

// Helper to get specific duration in minutes for a slot
function getSlotDurationMinutes(groupIndex, timeIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return 60;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (group.times && group.times[timeIndex]) {
    const t = group.times[timeIndex];
    if (t.streamDurationMinutes !== undefined && t.streamDurationMinutes !== null && !isNaN(t.streamDurationMinutes) && Number(t.streamDurationMinutes) > 0) {
      return parseInt(t.streamDurationMinutes, 10);
    }
    if (t.durationHours !== undefined || t.durationMinutes !== undefined) {
      const h = parseInt(t.durationHours, 10) || 0;
      const m = parseInt(t.durationMinutes, 10) || 0;
      const total = (h * 60) + m;
      if (total > 0) return total;
    }
  }
  return getGroupStreamDurationMinutes(groupIndex);
}
window.getSlotDurationMinutes = getSlotDurationMinutes;

// Automatically adjust all subsequent slot times in a group AND subsequent streamkey groups based on duration + gap
function autoAdjustSubsequentSlotsFrom(groupIndex, fromIndex = 0) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;

  const patternInput = document.getElementById('recreateRecurringPatternInput');
  const patternVal = patternInput ? patternInput.value : 'none';
  const isRecurring = (patternVal === 'daily' || patternVal === 'weekly');

  let selectedWeeklyDays = [];
  if (patternVal === 'weekly') {
    const checkedDays = Array.from(document.querySelectorAll('input[name="recreateWeeklyDays"]:checked')).map(cb => cb.value);
    if (checkedDays.length > 0) selectedWeeklyDays = checkedDays;
  }

  const resolveSlotStartMs = (slot) => {
    if (!slot) return Date.now() + 15 * 60 * 1000;
    if (slot.scheduleTime) {
      const p = new Date(slot.scheduleTime);
      if (!isNaN(p.getTime())) return p.getTime();
    }
    if (slot.timeOnly) {
      const sched = calculateUpcomingDateTimeForSlot(slot.timeOnly, patternVal, selectedWeeklyDays);
      const p = new Date(sched);
      if (!isNaN(p.getTime())) return p.getTime();
    }
    return Date.now() + 15 * 60 * 1000;
  };

  const applySlotStartMs = (slot, startMs) => {
    const nextDate = new Date(startMs);
    const dtStr = formatLocalDateTime(nextDate);
    const timeOnlyStr = dtStr.includes('T') ? dtStr.split('T')[1].slice(0, 5) : '13:00';
    slot.timeOnly = timeOnlyStr;
    slot.scheduleTime = isRecurring
      ? calculateUpcomingDateTimeForSlot(timeOnlyStr, patternVal, selectedWeeklyDays)
      : dtStr;
  };

  for (let g = groupIndex; g < window.recreateBroadcastGroups.length; g++) {
    const grp = window.recreateBroadcastGroups[g];
    if (!Array.isArray(grp.times) || grp.times.length === 0) continue;

    const gapMins = grp.selectedGapMinutes !== undefined ? parseInt(grp.selectedGapMinutes, 10) : 15;

    // If this is a subsequent group (different streamkey / broadcast), anchor its slot #0 to the end of the previous group + gap
    if (g > groupIndex) {
      const prevGrp = window.recreateBroadcastGroups[g - 1];
      if (prevGrp && Array.isArray(prevGrp.times) && prevGrp.times.length > 0) {
        const prevLastIdx = prevGrp.times.length - 1;
        const prevLastSlot = prevGrp.times[prevLastIdx];
        const prevLastDurMins = getSlotDurationMinutes(g - 1, prevLastIdx);
        const prevGapMins = prevGrp.selectedGapMinutes !== undefined ? parseInt(prevGrp.selectedGapMinutes, 10) : 15;
        const prevLastStartMs = resolveSlotStartMs(prevLastSlot);
        const nextGroupStartMs = prevLastStartMs + (prevLastDurMins + prevGapMins) * 60 * 1000;
        applySlotStartMs(grp.times[0], nextGroupStartMs);
      }
    }

    const startIdx = (g === groupIndex) ? Math.max(0, fromIndex) : 0;
    for (let k = startIdx + 1; k < grp.times.length; k++) {
      const priorSlot = grp.times[k - 1];
      const priorDurMins = getSlotDurationMinutes(g, k - 1);
      const priorStartMs = resolveSlotStartMs(priorSlot);
      const nextStartMs = priorStartMs + (priorDurMins + gapMins) * 60 * 1000;
      applySlotStartMs(grp.times[k], nextStartMs);
    }
  }
}
window.autoAdjustSubsequentSlotsFrom = autoAdjustSubsequentSlotsFrom;

// Update individual slot duration and auto-adjust subsequent slots
function updateGroupSlotDuration(groupIndex, timeIndex, newHours, newMinutes) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!group.times || !group.times[timeIndex]) return;

  const t = group.times[timeIndex];
  const currentTotal = getSlotDurationMinutes(groupIndex, timeIndex);
  let curH = Math.floor(currentTotal / 60);
  let curM = currentTotal % 60;

  if (newHours !== null && newHours !== undefined && newHours !== '') {
    curH = Math.max(0, Math.min(24, parseInt(newHours, 10) || 0));
  }
  if (newMinutes !== null && newMinutes !== undefined && newMinutes !== '') {
    curM = Math.max(0, Math.min(59, parseInt(newMinutes, 10) || 0));
  }

  // Minimum duration: 5 minutes if both 0
  if (curH === 0 && curM === 0) {
    curM = 5;
    showToast('Durasi minimal siaran adalah 5 menit', 'warning');
  }

  const newTotalM = (curH * 60) + curM;
  t.durationHours = curH;
  t.durationMinutes = curM;
  t.streamDurationMinutes = newTotalM;

  if (timeIndex === 0 || group.times.length === 1) {
    group.durationHours = curH;
    group.durationMinutes = curM;
    group.streamDurationMinutes = newTotalM;
  }

  // Auto adjust all subsequent slots (both in this group and subsequent streamkey groups)
  autoAdjustSubsequentSlotsFrom(groupIndex, timeIndex);

  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();
  scheduleAutoSaveRecreateTemplate();

  const durLabel = curH > 0 ? (curM > 0 ? `${curH}j ${curM}m` : `${curH} jam`) : `${curM} mnt`;
  showToast(`Durasi Jam #${timeIndex + 1} diatur ke ${durLabel}. Jam tayang setelahnya otomatis disesuaikan!`, 'success');
}
window.updateGroupSlotDuration = updateGroupSlotDuration;

// Update selected gap minutes for group
function updateGroupGapMinutes(groupIndex, gapValue) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups[groupIndex]) {
    const parsedGap = parseInt(gapValue, 10);
    const gap = !isNaN(parsedGap) ? Math.max(0, parsedGap) : 15;
    window.recreateBroadcastGroups[groupIndex].selectedGapMinutes = gap;
    autoAdjustSubsequentSlotsFrom(groupIndex, 0);
    syncRecreateSlotsFromGroups();
    renderRecreateSlotList();
    scheduleAutoSaveRecreateTemplate();
  }
}
window.updateGroupGapMinutes = updateGroupGapMinutes;

// Generate smart chained times based on duration and gap
function generateSmartChainedTimes(groupIndex, count = 3) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  const targetCount = Math.max(1, Math.min(10, Number(count) || 3));

  const durMins = getGroupStreamDurationMinutes(groupIndex);
  const durH = Math.floor(durMins / 60);
  const durM = durMins % 60;
  const gapMins = group.selectedGapMinutes !== undefined ? parseInt(group.selectedGapMinutes, 10) : 15;
  const stepMinutes = durMins + gapMins;

  const patternInput = document.getElementById('recreateRecurringPatternInput');
  const patternVal = patternInput ? patternInput.value : 'none';
  const isRecurring = (patternVal === 'daily' || patternVal === 'weekly');

  let selectedWeeklyDays = [];
  if (patternVal === 'weekly') {
    const checkedDays = Array.from(document.querySelectorAll('input[name="recreateWeeklyDays"]:checked')).map(cb => cb.value);
    if (checkedDays.length > 0) selectedWeeklyDays = checkedDays;
  }

  // Preserve starting time from first slot if available
  let baseDate;
  if (group.times && group.times.length > 0 && group.times[0]) {
    const firstT = group.times[0];
    if (firstT.scheduleTime) {
      const p = new Date(firstT.scheduleTime);
      if (!isNaN(p.getTime())) baseDate = p;
    }
    if (!baseDate && firstT.timeOnly) {
      const sched = calculateUpcomingDateTimeForSlot(firstT.timeOnly, patternVal, selectedWeeklyDays);
      const p = new Date(sched);
      if (!isNaN(p.getTime())) baseDate = p;
    }
  }

  if (!baseDate || isNaN(baseDate.getTime()) || baseDate.getTime() < Date.now() + 10 * 60 * 1000) {
    baseDate = new Date(Date.now() + 15 * 60 * 1000);
  }

  const newTimes = [];
  let curDate = new Date(baseDate.getTime());

  for (let i = 0; i < targetCount; i++) {
    const dtStr = formatLocalDateTime(curDate);
    const timeOnlyStr = dtStr.includes('T') ? dtStr.split('T')[1].slice(0, 5) : '13:00';

    const baseSlotData = {
      scheduleTime: isRecurring ? calculateUpcomingDateTimeForSlot(timeOnlyStr, patternVal, selectedWeeklyDays) : dtStr,
      timeOnly: timeOnlyStr,
      durationHours: durH,
      durationMinutes: durM,
      streamDurationMinutes: durMins,
      pinnedThumbnail: group.pinnedThumbnail || null,
      thumbnailPath: group.thumbnailPath || null,
      thumbnailFolder: group.thumbnailFolder,
      titleFolderId: group.titleFolderId,
      useTitleRotation: group.useTitleRotation !== false,
      videoId: group.videoId,
      videoName: group.videoName,
      audioId: group.audioId,
      audioName: group.audioName,
      loopVideo: group.loopVideo,
      streamKey: group.streamKey,
      streamId: group.streamId,
      privacyStatus: group.privacyStatus,
      description: group.description
    };
    newTimes.push(baseSlotData);

    curDate = new Date(curDate.getTime() + stepMinutes * 60 * 1000);
  }

  group.times = newTimes;

  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();
  if (typeof loadRecreateTitleRotationPreview === 'function') {
    loadRecreateTitleRotationPreview();
  }
  if (typeof loadRecreateThumbnailRotationPreview === 'function') {
    loadRecreateThumbnailRotationPreview();
  }

  const durLabel = durH > 0 ? (durM > 0 ? `${durH}j ${durM}m` : `${durH} jam`) : `${durM} mnt`;
  showToast(`Berhasil mengatur tayang ${targetCount}x sehari (Durasi: ${durLabel} + Jeda: ${gapMins}m)`, 'success');
}
window.generateSmartChainedTimes = generateSmartChainedTimes;

// Add custom time slot (Smart Chained: Duration + Gap)
function addCustomTimeToGroup(groupIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!Array.isArray(group.times)) {
    group.times = [];
  }

  const lastIdx = group.times.length > 0 ? (group.times.length - 1) : 0;
  const lastT = group.times.length > 0 ? group.times[lastIdx] : {};
  const durMins = group.times.length > 0
    ? getSlotDurationMinutes(groupIndex, lastIdx)
    : getGroupStreamDurationMinutes(groupIndex);
  const durH = Math.floor(durMins / 60);
  const durM = durMins % 60;
  const gapMins = group.selectedGapMinutes !== undefined ? parseInt(group.selectedGapMinutes, 10) : 15;
  const stepMinutes = durMins + gapMins;

  const patternInput = document.getElementById('recreateRecurringPatternInput');
  const patternVal = patternInput ? patternInput.value : 'none';
  const isRecurring = (patternVal === 'daily' || patternVal === 'weekly');

  let selectedWeeklyDays = [];
  if (patternVal === 'weekly') {
    const checkedDays = Array.from(document.querySelectorAll('input[name="recreateWeeklyDays"]:checked')).map(cb => cb.value);
    if (checkedDays.length > 0) selectedWeeklyDays = checkedDays;
  }

  let nextDate;
  if (group.times.length > 0 && lastT && lastT.scheduleTime) {
    const parsed = new Date(lastT.scheduleTime);
    if (!isNaN(parsed.getTime())) {
      nextDate = new Date(parsed.getTime() + (durMins + gapMins) * 60 * 1000);
    }
  }

  if (!nextDate || isNaN(nextDate.getTime()) || nextDate.getTime() < Date.now() + 10 * 60 * 1000) {
    nextDate = new Date(Date.now() + stepMinutes * 60 * 1000);
  }

  const dtStr = formatLocalDateTime(nextDate);
  const timeOnlyStr = dtStr.includes('T') ? dtStr.split('T')[1].slice(0, 5) : '13:00';

  let schedTime = dtStr;
  if (isRecurring) {
    schedTime = calculateUpcomingDateTimeForSlot(timeOnlyStr, patternVal, selectedWeeklyDays);
  }

  // Inherit all media, rotation, folder, and stream key configurations from preceding slot
  group.times.push({
    scheduleTime: schedTime,
    timeOnly: timeOnlyStr,
    durationHours: durH,
    durationMinutes: durM,
    streamDurationMinutes: durMins,
    titleFolderId: lastT.titleFolderId !== undefined ? lastT.titleFolderId : group.titleFolderId,
    useTitleRotation: lastT.useTitleRotation !== undefined ? lastT.useTitleRotation : (group.useTitleRotation !== false),
    thumbnailFolder: lastT.thumbnailFolder !== undefined ? lastT.thumbnailFolder : group.thumbnailFolder,
    pinnedThumbnail: lastT.pinnedThumbnail !== undefined ? lastT.pinnedThumbnail : (group.pinnedThumbnail || null),
    thumbnailPath: lastT.thumbnailPath !== undefined ? lastT.thumbnailPath : (group.thumbnailPath || null),
    videoId: lastT.videoId || group.videoId,
    videoName: lastT.videoName || group.videoName,
    audioId: lastT.audioId || group.audioId,
    audioName: lastT.audioName || group.audioName,
    loopVideo: lastT.loopVideo !== undefined ? lastT.loopVideo : group.loopVideo,
    streamKey: lastT.streamKey || group.streamKey,
    streamId: lastT.streamId || group.streamId,
    privacyStatus: lastT.privacyStatus || group.privacyStatus,
    description: lastT.description !== undefined ? lastT.description : group.description
  });
  group.times.sort((a, b) => new Date(a.scheduleTime) - new Date(b.scheduleTime));

  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();
  if (typeof loadRecreateTitleRotationPreview === 'function') {
    loadRecreateTitleRotationPreview();
  }
  if (typeof loadRecreateThumbnailRotationPreview === 'function') {
    loadRecreateThumbnailRotationPreview();
  }
  showToast(`Jadwal baru jam ${timeOnlyStr} ditambahkan (Durasi ${formatDurationLabel(durMins)} + Jeda ${gapMins}m)`, 'success');
}
window.addCustomTimeToGroup = addCustomTimeToGroup;

// Prompt user for custom frequency count (e.g. 6x, 7x, 8x)
function promptCustomChainedTimes(groupIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const currentCount = (window.recreateBroadcastGroups[groupIndex].times || []).length || 3;
  const input = prompt('Masukkan berapa kali siaran ini ingin ditayangkan dalam sehari (misal: 2 - 12):', currentCount);
  if (input !== null) {
    const count = parseInt(input, 10);
    if (!isNaN(count) && count >= 1 && count <= 12) {
      generateSmartChainedTimes(groupIndex, count);
    } else {
      showToast('Masukkan jumlah tayang antara 1 sampai 12', 'warning');
    }
  }
}
window.promptCustomChainedTimes = promptCustomChainedTimes;

// Automatically fix collision between this slot and the previous slot
function autoFixSlotCollision(groupIndex, timeIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!group.times || !group.times[timeIndex] || timeIndex <= 0) return;

  autoAdjustSubsequentSlotsFrom(groupIndex, timeIndex - 1);

  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();
  const gapMins = group.selectedGapMinutes !== undefined ? parseInt(group.selectedGapMinutes, 10) : 15;
  showToast(`Jam Siaran #${timeIndex + 1} dan jadwal setelahnya berhasil disesuaikan (Jeda aman ${gapMins}m)`, 'success');
}
window.autoFixSlotCollision = autoFixSlotCollision;

// Automatically align all slots in a group so none collide
function autoAlignAllGroupTimes(groupIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!Array.isArray(group.times) || group.times.length <= 1) {
    showToast('Hanya ada 1 jadwal siaran, tidak ada tabrakan', 'info');
    return;
  }

  autoAdjustSubsequentSlotsFrom(groupIndex, 0);

  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();
  const gapMins = group.selectedGapMinutes !== undefined ? parseInt(group.selectedGapMinutes, 10) : 15;
  showToast(`Semua jam siaran berhasil dirapikan berurutan dengan jeda aman ${gapMins} menit!`, 'success');
}
window.autoAlignAllGroupTimes = autoAlignAllGroupTimes;

// Backward-compatibility alias
function addQuickTimeToGroup(groupIndex, hoursToAdd = 2) {
  addCustomTimeToGroup(groupIndex);
}
window.addQuickTimeToGroup = addQuickTimeToGroup;

// Remove time from group
function removeTimeFromGroup(groupIndex, timeIndex) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!group.times || group.times.length <= 1) {
    showToast('Minimal harus ada 1 jadwal untuk siaran ini', 'warning');
    return;
  }
  group.times.splice(timeIndex, 1);
  syncRecreateSlotsFromGroups();
  renderRecreateSlotList();
  if (typeof loadRecreateTitleRotationPreview === 'function') {
    loadRecreateTitleRotationPreview();
  }
  if (typeof loadRecreateThumbnailRotationPreview === 'function') {
    loadRecreateThumbnailRotationPreview();
  }
}
window.removeTimeFromGroup = removeTimeFromGroup;

// Remove entire broadcast group
function removeRecreateBroadcastGroup(groupIndex) {
  if (!window.recreateBroadcastGroups || window.recreateBroadcastGroups.length <= 1) {
    showToast('Minimal harus ada 1 siaran dalam template', 'error');
    return;
  }
  window.recreateBroadcastGroups.splice(groupIndex, 1);
  renderRecreateSlotList();
  showToast('Siaran dihapus dari daftar');
}
window.removeRecreateBroadcastGroup = removeRecreateBroadcastGroup;

// Update group slot time with smart collision auto-cascade
function updateGroupSlotTime(groupIndex, timeIndex, value, isTimeOnly = false) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups[groupIndex]) {
    const group = window.recreateBroadcastGroups[groupIndex];
    if (group.times && group.times[timeIndex]) {
      const patternInput = document.getElementById('recreateRecurringPatternInput');
      const pattern = patternInput ? patternInput.value : 'daily';
      const isRecurring = (pattern === 'daily' || pattern === 'weekly');
      let selectedWeeklyDays = [];
      if (pattern === 'weekly') {
        const checkedDays = Array.from(document.querySelectorAll('input[name="recreateWeeklyDays"]:checked')).map(cb => cb.value);
        if (checkedDays.length > 0) selectedWeeklyDays = checkedDays;
      }

      if (isTimeOnly) {
        group.times[timeIndex].timeOnly = value;
        group.times[timeIndex].scheduleTime = calculateUpcomingDateTimeForSlot(value, pattern, selectedWeeklyDays);
      } else {
        group.times[timeIndex].scheduleTime = value;
        if (value && value.includes('T')) {
          group.times[timeIndex].timeOnly = value.split('T')[1].slice(0, 5);
        }
      }

      // Auto-adjust all subsequent slots from this slot forward!
      autoAdjustSubsequentSlotsFrom(groupIndex, timeIndex);

      syncRecreateSlotsFromGroups();
      renderRecreateSlotList();
      scheduleAutoSaveRecreateTemplate();
    }
  }
}
window.updateGroupSlotTime = updateGroupSlotTime;

// Open native date-time picker when pill is clicked
function openRecreateDateTimePicker(container) {
  if (!container) return;
  const input = container.querySelector('input[type="datetime-local"]');
  if (!input) return;
  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker();
      return;
    } catch (e) { }
  }
}
window.openRecreateDateTimePicker = openRecreateDateTimePicker;

// Handle real-time change for compact date-time pill
function handleRecreateDateTimeChange(groupIndex, timeIndex, inputEl) {
  const val = inputEl.value;
  updateGroupSlotTime(groupIndex, timeIndex, val, false);
  const container = inputEl.closest('.recreate-datetime-pill');
  if (container) {
    const compact = formatShortDateTimeDisplay(val);
    const dateSpan = container.querySelector('.recreate-date-text');
    const timeSpan = container.querySelector('.recreate-time-text');
    if (dateSpan) dateSpan.textContent = compact.dateStr;
    if (timeSpan) timeSpan.textContent = compact.timeStr;
  }
}
window.handleRecreateDateTimeChange = handleRecreateDateTimeChange;

// Edit group title functions
function editRecreateGroupTitle(groupIndex) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups[groupIndex]) {
    window.recreateBroadcastGroups[groupIndex]._isEditingTitle = true;
    renderRecreateSlotList();
    setTimeout(() => {
      const input = document.getElementById(`groupTitleInput_${groupIndex}`);
      if (input) {
        input.focus();
        input.select();
      }
    }, 50);
  }
}
window.editRecreateGroupTitle = editRecreateGroupTitle;

function saveRecreateGroupTitle(groupIndex) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups[groupIndex]) {
    const input = document.getElementById(`groupTitleInput_${groupIndex}`);
    if (input && input.value.trim()) {
      window.recreateBroadcastGroups[groupIndex].title = input.value.trim();
      window.recreateBroadcastGroups[groupIndex].customTitle = true;
      showToast('Judul siaran berhasil diperbarui');
    }
    delete window.recreateBroadcastGroups[groupIndex]._isEditingTitle;
    renderRecreateSlotList();
  }
}
window.saveRecreateGroupTitle = saveRecreateGroupTitle;

function cancelEditRecreateGroupTitle(groupIndex) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups[groupIndex]) {
    delete window.recreateBroadcastGroups[groupIndex]._isEditingTitle;
    renderRecreateSlotList();
  }
}
window.cancelEditRecreateGroupTitle = cancelEditRecreateGroupTitle;

// Edit slot title functions (with per-slot support)
function editRecreateSlotTitle(groupIndex, timeIndex) {
  if (timeIndex === undefined) {
    syncRecreateSlotsFromGroups();
    const slot = window.recreateSlots[groupIndex];
    if (slot) editRecreateSlotTitle(slot.groupIndex, slot.timeIndex);
    return;
  }
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!group.times || !group.times[timeIndex]) return;

  group.times[timeIndex]._isEditingTitle = true;
  renderRecreateSlotList();
  setTimeout(() => {
    const input = document.getElementById(`slotTitleInput_${groupIndex}_${timeIndex}`);
    if (input) {
      input.focus();
      input.select();
    }
  }, 50);
}
window.editRecreateSlotTitle = editRecreateSlotTitle;

function saveRecreateSlotTitle(groupIndex, timeIndex) {
  if (timeIndex === undefined) {
    syncRecreateSlotsFromGroups();
    const slot = window.recreateSlots[groupIndex];
    if (slot) saveRecreateSlotTitle(slot.groupIndex, slot.timeIndex);
    return;
  }
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (!group.times || !group.times[timeIndex]) return;
  const slot = group.times[timeIndex];

  const input = document.getElementById(`slotTitleInput_${groupIndex}_${timeIndex}`);
  const rotToggle = document.getElementById(`slotTitleRotToggle_${groupIndex}_${timeIndex}`);
  const useRotation = rotToggle ? rotToggle.checked : false;

  if (input && input.value.trim()) {
    slot.title = input.value.trim();
    slot.useTitleRotation = useRotation;
    slot.customTitle = !useRotation;
    if (timeIndex === 0) {
      group.title = slot.title;
      group.useTitleRotation = slot.useTitleRotation;
      group.customTitle = slot.customTitle;
    }
    showToast(`Judul Jadwal #${timeIndex + 1} berhasil diperbarui`);
  }
  delete slot._isEditingTitle;
  renderRecreateSlotList();
}
window.saveRecreateSlotTitle = saveRecreateSlotTitle;

function cancelEditRecreateSlotTitle(groupIndex, timeIndex) {
  if (timeIndex === undefined) {
    syncRecreateSlotsFromGroups();
    const slot = window.recreateSlots[groupIndex];
    if (slot) cancelEditRecreateSlotTitle(slot.groupIndex, slot.timeIndex);
    return;
  }
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  if (group.times && group.times[timeIndex]) {
    delete group.times[timeIndex]._isEditingTitle;
  }
  renderRecreateSlotList();
}
window.cancelEditRecreateSlotTitle = cancelEditRecreateSlotTitle;

// ==========================================
// Recreate Modal: Per-Broadcast Full Slot Editor
// ==========================================
let recreateCachedThumbnailFolders = null;
let recreateCachedStreams = null;

async function preloadStudioMediaForRecreate() {
  try {
    if (!Array.isArray(window.allStudioVideos) || window.allStudioVideos.length === 0) {
      const resV = await fetch('/api/stream/content', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const dataV = await resV.json();
      window.allStudioVideos = Array.isArray(dataV) ? dataV : [];
    }
    if (!Array.isArray(window.allStudioAudios) || window.allStudioAudios.length === 0) {
      const resA = await fetch('/api/stream/audios', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const dataA = await resA.json();
      window.allStudioAudios = Array.isArray(dataA) ? dataA : [];
    }
    // Re-render to resolve video and audio names if list is already open
    if (window.recreateBroadcastGroups && window.recreateBroadcastGroups.length > 0) {
      renderRecreateSlotList();
    }
  } catch (e) {
    console.warn('[recreate] Preloading media warning:', e);
  }
}
window.preloadStudioMediaForRecreate = preloadStudioMediaForRecreate;

function getStudioVideoName(videoId) {
  if (!videoId) return null;
  if (Array.isArray(window.allStudioVideos)) {
    const v = window.allStudioVideos.find(x => String(x.id) === String(videoId));
    if (v) return (v.folder_name ? `[${v.folder_name}] ` : '') + (v.name || v.title);
  }
  return `Video #${videoId}`;
}
window.getStudioVideoName = getStudioVideoName;

function getStudioAudioName(audioId) {
  if (!audioId) return null;
  if (Array.isArray(window.allStudioAudios)) {
    const a = window.allStudioAudios.find(x => String(x.id) === String(audioId));
    if (a) {
      if (a.type === 'playlist' || a.format === 'playlist' || a.is_playlist) {
        const cleanName = a.name || (a.title ? a.title.replace(/^\[Playlist\]\s*/i, '') : '');
        return `[Playlist] ${cleanName}`;
      }
      const fPrefix = (a.folder_name && a.folder_name !== 'Playlists') ? `[${a.folder_name}] ` : '';
      return `${fPrefix}${a.title || a.name}`;
    }
  }
  return `Audio #${audioId}`;
}
window.getStudioAudioName = getStudioAudioName;

// Load title folders for recreate slot editor modal
async function loadRecreateSlotTitleFolders(selectedFolderId = null) {
  const select = document.getElementById('recreateSlotEditTitleFolderSelect');
  if (!select) return;

  try {
    if (!window.titleFolders) {
      const res = await fetch('/api/title-folders', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.folders)) {
        window.titleFolders = data.folders;
      } else {
        window.titleFolders = [];
      }
    }

    select.innerHTML = `
      <option value="__KEEP__">-- Gunakan Default Template --</option>
      <option value="">-- Semua Judul (Tanpa Filter Folder) --</option>
    `;

    (window.titleFolders || []).forEach(f => {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = `📂 ${f.name} (${f.title_count || 0} judul)`;
      select.appendChild(opt);
    });

    if (selectedFolderId === null || selectedFolderId === undefined || selectedFolderId === '__KEEP__') {
      select.value = '__KEEP__';
    } else if (selectedFolderId === '') {
      select.value = '';
    } else {
      select.value = String(selectedFolderId);
    }
  } catch (err) {
    console.error('Error loading title folders for recreate slot:', err);
  }
}
window.loadRecreateSlotTitleFolders = loadRecreateSlotTitleFolders;

async function openRecreateGroupFullEditor(groupIndex, timeIndex = 0) {
  if (!window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) return;
  const group = window.recreateBroadcastGroups[groupIndex];
  const template = window.currentRecreateTemplate || {};
  const tIdx = typeof timeIndex === 'number' ? timeIndex : 0;
  const timeSlot = (group.times && group.times[tIdx]) ? group.times[tIdx] : {};

  const modal = document.getElementById('recreateSlotEditModal');
  if (!modal) return;

  const idxInput = document.getElementById('recreateSlotEditGroupIndex');
  if (idxInput) idxInput.value = groupIndex;

  const tIdxInput = document.getElementById('recreateSlotEditTimeIndex');
  if (tIdxInput) tIdxInput.value = tIdx;

  const headerTitle = document.getElementById('recreateSlotEditHeaderTitle');
  if (headerTitle) {
    const totalTimes = (group.times || []).length;
    headerTitle.textContent = totalTimes > 1
      ? `Edit Full Jadwal #${tIdx + 1} (Siaran #${groupIndex + 1})`
      : `Edit Full Siaran #${groupIndex + 1}`;
  }

  // 1. Judul & Title Rotation
  const titleInput = document.getElementById('recreateSlotEditTitleInput');
  if (titleInput) {
    const isRot = (timeSlot.useTitleRotation !== false && !timeSlot.customTitle && group.useTitleRotation !== false && !group.customTitle);
    let effectiveTitle = timeSlot.title;
    if (!effectiveTitle) {
      if (isRot && window.recreateNextTitles && window.recreateNextTitles[tIdx]) {
        effectiveTitle = window.recreateNextTitles[tIdx].title;
      } else {
        effectiveTitle = (tIdx === 0 ? group.title : null) || group.originalTitle || template.title || '';
      }
    }
    titleInput.value = effectiveTitle;
  }

  const rotToggle = document.getElementById('recreateSlotEditRotationToggle');
  if (rotToggle) {
    const isRot = (timeSlot.useTitleRotation !== false && !timeSlot.customTitle && group.useTitleRotation !== false && !group.customTitle);
    rotToggle.checked = isRot;
  }

  // 1b. Folder Tujuan Judul (Title Folder)
  const activeTitleFolder = timeSlot.titleFolderId !== undefined
    ? timeSlot.titleFolderId
    : (group.titleFolderId !== undefined ? group.titleFolderId : (template.title_folder_id || '__KEEP__'));
  loadRecreateSlotTitleFolders(activeTitleFolder);

  // 2. Status Privasi & Deskripsi Siaran
  const privSelect = document.getElementById('recreateSlotEditPrivacySelect');
  if (privSelect) {
    privSelect.value = timeSlot.privacyStatus || group.privacyStatus || template.privacy_status || template.privacyStatus || 'unlisted';
  }

  const descInput = document.getElementById('recreateSlotEditDescriptionInput');
  if (descInput) {
    descInput.value = timeSlot.description !== undefined ? timeSlot.description : (group.description !== undefined ? group.description : (template.description || ''));
  }

  // 5. Durasi Jam & Menit & Loop
  const durHInput = document.getElementById('recreateSlotEditDurationHours');
  const durMInput = document.getElementById('recreateSlotEditDurationMinutes');
  const loopToggle = document.getElementById('recreateSlotEditLoopToggle');

  let h = timeSlot.durationHours !== undefined
    ? parseInt(timeSlot.durationHours, 10)
    : (group.durationHours !== undefined ? parseInt(group.durationHours, 10) : 0);
  let m = timeSlot.durationMinutes !== undefined
    ? parseInt(timeSlot.durationMinutes, 10)
    : (group.durationMinutes !== undefined ? parseInt(group.durationMinutes, 10) : 0);
  let totalM = timeSlot.streamDurationMinutes !== undefined
    ? parseInt(timeSlot.streamDurationMinutes, 10)
    : (group.streamDurationMinutes !== undefined ? parseInt(group.streamDurationMinutes, 10) : ((h * 60) + m));

  // If slot duration is 0 and it has a video, resolve from video
  const activeVidId = timeSlot.videoId || group.videoId;
  if (totalM === 0 && activeVidId && Array.isArray(window.allStudioVideos)) {
    const matchedV = window.allStudioVideos.find(v => String(v.id) === String(activeVidId));
    if (matchedV && matchedV.duration) {
      const vSecs = parseStudioMediaDuration(matchedV.duration);
      if (vSecs > 0) {
        totalM = Math.max(1, Math.round(vSecs / 60));
        h = Math.floor(totalM / 60);
        m = totalM % 60;
      }
    }
  } else if (totalM > 0 && h === 0 && m === 0) {
    h = Math.floor(totalM / 60);
    m = totalM % 60;
  }

  // Only fall back to template duration if this is slot #0 and it still has 0 mins
  if (totalM === 0 && groupIndex === 0 && tIdx === 0) {
    const parentTotal = parseInt(template.stream_duration_minutes, 10) || (((parseInt(template.duration_hours, 10) || 0) * 60) + (parseInt(template.duration_minutes, 10) || 0));
    if (parentTotal > 0) {
      totalM = parentTotal;
      h = Math.floor(parentTotal / 60);
      m = parentTotal % 60;
    }
  }
  const isLoop = timeSlot.loopVideo !== undefined
    ? (timeSlot.loopVideo !== false && timeSlot.loopVideo !== 0 && timeSlot.loopVideo !== '0')
    : (group.loopVideo !== undefined ? (group.loopVideo !== false && group.loopVideo !== 0 && group.loopVideo !== '0') : (template.loop_video !== false));

  if (durHInput) durHInput.value = isNaN(h) ? 0 : h;
  if (durMInput) durMInput.value = isNaN(m) ? 0 : m;
  if (loopToggle) loopToggle.checked = isLoop;
  updateRecreateSlotDurationSummary();

  // 3. Custom Stream Key Input
  const customKeyInput = document.getElementById('recreateSlotEditCustomStreamKey');
  if (customKeyInput) {
    customKeyInput.value = timeSlot.streamKey || group.streamKey || template.stream_key || '';
  }

  // Show modal immediately
  modal.classList.remove('hidden');
  modal.style.display = 'block';

  // Pinned Thumbnail toggle init
  const pinToggle = document.getElementById('recreateSlotEditPinnedToggle');
  const pinIndicator = document.getElementById('recreateSlotEditPinnedIndicator');
  const isPinned = Boolean(timeSlot.pinnedThumbnail || (timeIndex === 0 && group.pinnedThumbnail));
  if (pinToggle) {
    pinToggle.checked = isPinned;
  }
  if (pinIndicator) {
    if (isPinned) {
      pinIndicator.classList.remove('hidden');
    } else {
      pinIndicator.classList.add('hidden');
    }
  }

  // Load dropdown options async
  const activeThumbFolder = timeSlot.thumbnailFolder !== undefined ? timeSlot.thumbnailFolder : group.thumbnailFolder;
  loadRecreateSlotThumbnailFolders(activeThumbFolder !== undefined ? activeThumbFolder : template.thumbnail_folder);
  loadRecreateSlotStreams(group.accountId || template.account_id, timeSlot.streamId || group.streamId || template.stream_id, timeSlot.streamKey || group.streamKey || template.stream_key);
  loadRecreateSlotVideos(timeSlot.videoId || group.videoId || template.video_id);
  loadRecreateSlotAudios(timeSlot.audioId || group.audioId || template.audio_id);
}
window.openRecreateGroupFullEditor = openRecreateGroupFullEditor;

function toggleRecreateSlotEditPinned(isPinned) {
  const pinIndicator = document.getElementById('recreateSlotEditPinnedIndicator');
  if (pinIndicator) {
    if (isPinned) {
      pinIndicator.classList.remove('hidden');
    } else {
      pinIndicator.classList.add('hidden');
    }
  }
}
window.toggleRecreateSlotEditPinned = toggleRecreateSlotEditPinned;

let _isSavingRecreateFullEdit = false;

function closeRecreateSlotEditModal(shouldAutoSave = true) {
  if (shouldAutoSave && !_isSavingRecreateFullEdit) {
    saveRecreateSlotFullEdit();
  }
  const modal = document.getElementById('recreateSlotEditModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}
window.closeRecreateSlotEditModal = closeRecreateSlotEditModal;

function updateRecreateSlotDurationSummary() {
  const hInput = document.getElementById('recreateSlotEditDurationHours');
  const mInput = document.getElementById('recreateSlotEditDurationMinutes');
  const loopToggle = document.getElementById('recreateSlotEditLoopToggle');
  const summaryEl = document.getElementById('recreateSlotDurationSummaryText');
  if (!summaryEl) return;

  const h = parseInt(hInput?.value, 10) || 0;
  const m = parseInt(mInput?.value, 10) || 0;
  const isLoop = loopToggle ? loopToggle.checked : true;
  const total = (h * 60) + m;

  if (total === 0) {
    summaryEl.textContent = 'Mode Unlimited: Siaran berjalan tanpa batas (loop terus hingga dihentikan manual).';
  } else {
    const durParts = [];
    if (h > 0) durParts.push(`${h} Jam`);
    if (m > 0) durParts.push(`${m} Menit`);
    summaryEl.textContent = `Durasi Siaran: ${durParts.join(' ')} (Total ${total} Menit) • Loop Video: ${isLoop ? 'Aktif' : 'Mati'}`;
  }
}
window.updateRecreateSlotDurationSummary = updateRecreateSlotDurationSummary;

function handleRecreateSlotVideoChange(videoId) {
  if (!videoId) return;
  let matched = null;
  if (Array.isArray(window.allStudioVideos)) {
    matched = window.allStudioVideos.find(v => String(v.id) === String(videoId));
  }

  let vSecs = 0;
  if (matched && matched.duration) {
    vSecs = parseStudioMediaDuration(matched.duration);
  } else {
    const select = document.getElementById('recreateSlotEditVideoSelect');
    const opt = select?.selectedOptions ? select.selectedOptions[0] : null;
    if (opt?.dataset?.duration) {
      vSecs = parseStudioMediaDuration(opt.dataset.duration);
    }
  }

  if (vSecs > 0) {
    const totalM = Math.max(1, Math.round(vSecs / 60));
    const h = Math.floor(totalM / 60);
    const m = totalM % 60;
    const hInput = document.getElementById('recreateSlotEditDurationHours');
    const mInput = document.getElementById('recreateSlotEditDurationMinutes');
    if (hInput && mInput) {
      hInput.value = h;
      mInput.value = m;
      updateRecreateSlotDurationSummary();
      showToast(`Durasi disesuaikan dengan video: ${h > 0 ? `${h}j ${m}m` : `${m} menit`}`, 'info');
    }
  }
}
window.handleRecreateSlotVideoChange = handleRecreateSlotVideoChange;

function toggleRecreateSlotRotation(checked) {
  // Real-time rotation toggle indicator
}
window.toggleRecreateSlotRotation = toggleRecreateSlotRotation;

function handleRecreateSlotStreamKeySelect(val) {
  const select = document.getElementById('recreateSlotEditStreamKeySelect');
  const customKeyInput = document.getElementById('recreateSlotEditCustomStreamKey');
  if (!select || !customKeyInput) return;

  if (val === '__MANUAL__') {
    customKeyInput.focus();
    return;
  }
  if (!val) {
    customKeyInput.value = '';
    return;
  }

  const selectedOpt = select.options[select.selectedIndex];
  if (selectedOpt && selectedOpt.dataset.streamKey) {
    customKeyInput.value = selectedOpt.dataset.streamKey;
  }
}
window.handleRecreateSlotStreamKeySelect = handleRecreateSlotStreamKeySelect;

async function loadRecreateSlotThumbnailFolders(selectedFolder) {
  const select = document.getElementById('recreateSlotEditThumbnailFolderSelect');
  if (!select) return;

  try {
    if (!recreateCachedThumbnailFolders) {
      const res = await fetch('/api/thumbnail-folders', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.folders)) {
        recreateCachedThumbnailFolders = data.folders;
      } else {
        recreateCachedThumbnailFolders = [];
      }
    }

    select.innerHTML = `
      <option value="__KEEP__">-- Gunakan Default Template --</option>
      <option value="__ROOT__">📁 Root (Folder Utama)</option>
    `;

    recreateCachedThumbnailFolders.forEach(f => {
      const opt = document.createElement('option');
      opt.value = f.name;
      opt.textContent = `📂 ${f.name} (${f.count || 0} thumbnails)`;
      select.appendChild(opt);
    });

    if (selectedFolder === '' || selectedFolder === '__ROOT__') {
      select.value = '__ROOT__';
    } else if (selectedFolder && selectedFolder !== '__KEEP__') {
      select.value = selectedFolder;
    } else {
      select.value = '__KEEP__';
    }
  } catch (err) {
    console.error('Error loading thumbnail folders for recreate slot:', err);
  }
}

async function loadRecreateSlotStreams(accountId, selectedStreamId, currentStreamKey) {
  const select = document.getElementById('recreateSlotEditStreamKeySelect');
  if (!select) return;

  try {
    select.innerHTML = `
      <option value="">🔑 Buat Stream Key Baru Otomatis</option>
      <option value="__MANUAL__">✏️ Ketik Stream Key Manual...</option>
    `;

    if (!accountId) return;

    let streams = recreateCachedStreams;
    if (!streams) {
      const res = await fetch(`/api/youtube/streams?accountId=${accountId}`, {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.streams)) {
        streams = data.streams;
        recreateCachedStreams = streams;
      }
    }

    if (Array.isArray(streams) && streams.length > 0) {
      const optGroup = document.createElement('optgroup');
      optGroup.label = 'Stream Keys Akun YouTube';
      streams.forEach((s, idx) => {
        const opt = document.createElement('option');
        opt.value = s.id;
        const keyVal = s.streamKey || s.cdn?.ingestionInfo?.streamName || '';
        opt.dataset.streamKey = keyVal;
        opt.textContent = `${idx + 1}. ${s.title || 'Stream'} (${s.resolution || 'Auto'} @ ${s.frameRate || ''})`;
        optGroup.appendChild(opt);
      });
      select.appendChild(optGroup);
    }

    if (selectedStreamId) {
      select.value = selectedStreamId;
    } else if (currentStreamKey) {
      let matched = false;
      for (let i = 0; i < select.options.length; i++) {
        if (select.options[i].dataset?.streamKey === currentStreamKey) {
          select.selectedIndex = i;
          matched = true;
          break;
        }
      }
      if (!matched && currentStreamKey) {
        select.value = '__MANUAL__';
      }
    }
  } catch (err) {
    console.error('Error loading streams for recreate slot:', err);
  }
}

async function loadRecreateSlotVideos(selectedVideoId) {
  const select = document.getElementById('recreateSlotEditVideoSelect');
  if (!select) return;

  try {
    if (!Array.isArray(window.allStudioVideos) || window.allStudioVideos.length === 0) {
      select.innerHTML = '<option value="">-- Memuat video dari galeri... --</option>';
      try {
        const res = await fetch('/api/stream/content', {
          headers: { 'X-CSRF-Token': getCsrfToken() }
        });
        const content = await res.json();
        window.allStudioVideos = Array.isArray(content) ? content : [];
      } catch (err) {
        console.error('Error fetching stream content:', err);
      }
    }

    // Fallback: If still empty, try /api/videos
    if (!Array.isArray(window.allStudioVideos) || window.allStudioVideos.length === 0) {
      try {
        const resV = await fetch('/api/videos', {
          headers: { 'X-CSRF-Token': getCsrfToken() }
        });
        const dataV = await resV.json();
        if (dataV && Array.isArray(dataV.videos)) {
          window.allStudioVideos = dataV.videos.map(v => ({
            id: v.id,
            name: v.title || v.filename,
            title: v.title || v.filename,
            duration: v.duration ? `${Math.floor(v.duration / 60)}:${String(Math.floor(v.duration % 60)).padStart(2, '0')}` : '0:00',
            resolution: v.resolution || 'Auto',
            folder_name: v.folder_name || null,
            type: 'video'
          }));
        }
      } catch (err) {
        console.warn('Failed fallback to /api/videos:', err);
      }
    }

    select.innerHTML = '<option value="">-- Tetap Gunakan Video Template --</option>';

    if (Array.isArray(window.allStudioVideos) && window.allStudioVideos.length > 0) {
      const playlists = [];
      const foldersMap = {};
      const rootVideos = [];

      window.allStudioVideos.forEach(v => {
        if (v.type === 'playlist') playlists.push(v);
        else if (v.folder_name && v.folder_name.trim()) {
          const f = v.folder_name.trim();
          if (!foldersMap[f]) foldersMap[f] = [];
          foldersMap[f].push(v);
        } else {
          rootVideos.push(v);
        }
      });

      if (playlists.length > 0) {
        const plGroup = document.createElement('optgroup');
        plGroup.label = 'Playlists';
        playlists.forEach(pl => {
          const opt = document.createElement('option');
          opt.value = pl.id;
          opt.dataset.duration = pl.duration || '';
          opt.textContent = `📋 [Playlist] ${pl.name} (${pl.duration || ''})`;
          plGroup.appendChild(opt);
        });
        select.appendChild(plGroup);
      }

      Object.keys(foldersMap).sort().forEach(folder => {
        const grp = document.createElement('optgroup');
        grp.label = `📁 Folder: ${folder}`;
        foldersMap[folder].forEach(v => {
          const opt = document.createElement('option');
          opt.value = v.id;
          opt.dataset.duration = v.duration || '';
          opt.textContent = `🎬 ${v.name || v.title} (${v.resolution || ''} • ${v.duration || ''})`;
          grp.appendChild(opt);
        });
        select.appendChild(grp);
      });

      if (rootVideos.length > 0) {
        const rGrp = document.createElement('optgroup');
        rGrp.label = 'Root Videos';
        rootVideos.forEach(v => {
          const opt = document.createElement('option');
          opt.value = v.id;
          opt.dataset.duration = v.duration || '';
          opt.textContent = `🎬 ${v.name || v.title} (${v.resolution || ''} • ${v.duration || ''})`;
          rGrp.appendChild(opt);
        });
        select.appendChild(rGrp);
      }
    }

    if (selectedVideoId !== undefined && selectedVideoId !== null && selectedVideoId !== '') {
      let foundMatch = false;
      for (let i = 0; i < select.options.length; i++) {
        if (String(select.options[i].value) === String(selectedVideoId)) {
          select.selectedIndex = i;
          foundMatch = true;
          break;
        }
      }
      if (!foundMatch && selectedVideoId) {
        const fbOpt = document.createElement('option');
        fbOpt.value = selectedVideoId;
        fbOpt.textContent = `🎬 Video #${selectedVideoId}`;
        fbOpt.selected = true;
        select.appendChild(fbOpt);
      }
    } else {
      select.value = '';
    }
  } catch (err) {
    console.error('Error loading videos for recreate slot:', err);
  }
}
window.loadRecreateSlotVideos = loadRecreateSlotVideos;

async function loadRecreateSlotAudios(selectedAudioId) {
  const select = document.getElementById('recreateSlotEditAudioSelect');
  if (!select) return;

  try {
    if (!Array.isArray(window.allStudioAudios) || window.allStudioAudios.length === 0) {
      select.innerHTML = '<option value="">-- Memuat audio... --</option>';
      try {
        const res = await fetch('/api/stream/audios', {
          headers: { 'X-CSRF-Token': getCsrfToken() }
        });
        const audios = await res.json();
        window.allStudioAudios = Array.isArray(audios) ? audios : [];
      } catch (err) {
        console.error('Error fetching audios:', err);
      }
    }

    // Fallback: If still empty, try /api/audios
    if (!Array.isArray(window.allStudioAudios) || window.allStudioAudios.length === 0) {
      try {
        const resA = await fetch('/api/audios', {
          headers: { 'X-CSRF-Token': getCsrfToken() }
        });
        const dataA = await resA.json();
        if (dataA && Array.isArray(dataA.audios)) {
          window.allStudioAudios = dataA.audios.map(a => ({
            id: a.id,
            title: a.title || a.name || a.filename,
            name: a.title || a.name || a.filename,
            format: a.format || 'audio',
            folder_name: a.folder_name || null
          }));
        }
      } catch (err) {
        console.warn('Failed fallback to /api/audios:', err);
      }
    }

    select.innerHTML = '<option value="">Audio Asli dari Video (Default)</option>';

    if (Array.isArray(window.allStudioAudios) && window.allStudioAudios.length > 0) {
      const audioPlaylists = [];
      const singleAudios = [];

      window.allStudioAudios.forEach(a => {
        if (a.type === 'playlist' || a.format === 'playlist' || a.is_playlist) {
          audioPlaylists.push(a);
        } else {
          singleAudios.push(a);
        }
      });

      if (audioPlaylists.length > 0) {
        const plGrp = document.createElement('optgroup');
        plGrp.label = 'Audio Playlists';
        audioPlaylists.forEach(pl => {
          const opt = document.createElement('option');
          opt.value = pl.id;
          const cleanName = pl.name || (pl.title ? pl.title.replace(/^\[Playlist\]\s*/i, '') : '');
          opt.textContent = `📋 [Playlist] ${cleanName} (${pl.duration || ''})`;
          plGrp.appendChild(opt);
        });
        select.appendChild(plGrp);
      }

      if (singleAudios.length > 0) {
        const audioGrp = document.createElement('optgroup');
        audioGrp.label = 'Audio Galeri';
        singleAudios.forEach(a => {
          const opt = document.createElement('option');
          opt.value = a.id;
          const fPrefix = (a.folder_name && a.folder_name !== 'Playlists') ? `[${a.folder_name}] ` : '';
          opt.textContent = `🎵 ${fPrefix}${a.title || a.name}`;
          audioGrp.appendChild(opt);
        });
        select.appendChild(audioGrp);
      }
    }

    if (selectedAudioId !== undefined && selectedAudioId !== null && selectedAudioId !== '') {
      let foundMatch = false;
      for (let i = 0; i < select.options.length; i++) {
        if (String(select.options[i].value) === String(selectedAudioId)) {
          select.selectedIndex = i;
          foundMatch = true;
          break;
        }
      }
      if (!foundMatch && selectedAudioId) {
        const fbOpt = document.createElement('option');
        fbOpt.value = selectedAudioId;
        fbOpt.textContent = `🎵 Audio #${selectedAudioId}`;
        fbOpt.selected = true;
        select.appendChild(fbOpt);
      }
    } else {
      select.value = '';
    }
  } catch (err) {
    console.error('Error loading audios for recreate slot:', err);
  }
}
window.loadRecreateSlotAudios = loadRecreateSlotAudios;

function saveRecreateSlotFullEdit() {
  if (_isSavingRecreateFullEdit) return;
  _isSavingRecreateFullEdit = true;

  try {
    const idxStr = document.getElementById('recreateSlotEditGroupIndex')?.value;
    const groupIndex = parseInt(idxStr, 10);
    if (isNaN(groupIndex) || !window.recreateBroadcastGroups || !window.recreateBroadcastGroups[groupIndex]) {
      return;
    }

    const tIdxStr = document.getElementById('recreateSlotEditTimeIndex')?.value;
    const timeIndex = tIdxStr ? (parseInt(tIdxStr, 10) || 0) : 0;

    const group = window.recreateBroadcastGroups[groupIndex];
    const timeSlot = (group.times && group.times[timeIndex]) ? group.times[timeIndex] : null;

    // 1. Judul & Title Rotation
    const titleInput = document.getElementById('recreateSlotEditTitleInput');
    const rotToggle = document.getElementById('recreateSlotEditRotationToggle');
    const newTitle = titleInput ? titleInput.value.trim() : '';
    const useRotation = rotToggle ? rotToggle.checked : true;

    if (timeSlot) {
      timeSlot.title = newTitle || group.originalTitle || group.title;
      timeSlot.useTitleRotation = useRotation;
      timeSlot.customTitle = (!useRotation && newTitle !== '' && newTitle !== group.originalTitle);
    }
    if (timeIndex === 0) {
      group.title = newTitle || group.originalTitle;
      group.useTitleRotation = useRotation;
      group.customTitle = (!useRotation && newTitle !== '' && newTitle !== group.originalTitle);
    }

    // 1b. Folder Tujuan Judul (Title Folder)
    const titleFolderSelect = document.getElementById('recreateSlotEditTitleFolderSelect');
    if (titleFolderSelect) {
      const tfVal = titleFolderSelect.value;
      let finalFolder = null;
      if (tfVal === '__KEEP__') {
        const template = window.currentRecreateTemplate || {};
        finalFolder = template.title_folder_id || null;
      } else {
        finalFolder = tfVal || null;
      }

      // Bind folder to this slot AND group defaults so all subsequent slots bind to this folder!
      if (timeSlot) timeSlot.titleFolderId = finalFolder;
      group.titleFolderId = finalFolder;
      (group.times || []).forEach(t => {
        if (!t.customTitle) {
          t.titleFolderId = finalFolder;
        }
      });
    }

    // 2. Status Privasi & Deskripsi Siaran
    const privSelect = document.getElementById('recreateSlotEditPrivacySelect');
    const descInput = document.getElementById('recreateSlotEditDescriptionInput');
    const privVal = privSelect ? (privSelect.value || 'unlisted') : 'unlisted';
    const descVal = descInput ? descInput.value : '';

    if (timeSlot) {
      timeSlot.privacyStatus = privVal;
      timeSlot.description = descVal;
    }
    if (timeIndex === 0) {
      group.privacyStatus = privVal;
      group.description = descVal;
    }

    // 3. Thumbnail Folder
    const thumbSelect = document.getElementById('recreateSlotEditThumbnailFolderSelect');
    if (thumbSelect) {
      const tVal = thumbSelect.value;
      let finalThumb = undefined;
      if (tVal === '__ROOT__') {
        finalThumb = '';
      } else if (tVal && tVal !== '__KEEP__') {
        finalThumb = tVal;
      }
      if (finalThumb !== undefined) {
        if (timeSlot) timeSlot.thumbnailFolder = finalThumb;
        if (timeIndex === 0) group.thumbnailFolder = finalThumb;
      }
    }

    // 3b. Pinned Thumbnail setting
    const pinToggle = document.getElementById('recreateSlotEditPinnedToggle');
    if (pinToggle) {
      if (pinToggle.checked) {
        const existingPin = timeSlot.pinnedThumbnail || timeSlot.thumbnailPath || (timeIndex === 0 ? group.pinnedThumbnail || group.thumbnailPath : null) || template.pinned_thumbnail || template.thumbnail_path || true;
        if (timeSlot) timeSlot.pinnedThumbnail = existingPin;
        if (timeIndex === 0) group.pinnedThumbnail = existingPin;
      } else {
        if (timeSlot) timeSlot.pinnedThumbnail = null;
        if (timeIndex === 0) group.pinnedThumbnail = null;
      }
    }

    // 4. Stream Key
    const streamSelect = document.getElementById('recreateSlotEditStreamKeySelect');
    const customKeyInput = document.getElementById('recreateSlotEditCustomStreamKey');
    const streamVal = streamSelect ? streamSelect.value : '';
    const customKey = customKeyInput ? customKeyInput.value.trim() : '';

    let finalStreamId = null;
    let finalStreamKey = customKey;
    if (streamVal === '__MANUAL__') {
      finalStreamId = null;
      finalStreamKey = customKey;
    } else if (streamVal) {
      finalStreamId = streamVal;
      const selectedOpt = streamSelect.options[streamSelect.selectedIndex];
      finalStreamKey = customKey || selectedOpt?.dataset?.streamKey || '';
    }

    if (timeSlot) {
      timeSlot.streamId = finalStreamId;
      timeSlot.streamKey = finalStreamKey;
    }
    if (timeIndex === 0) {
      group.streamId = finalStreamId;
      group.streamKey = finalStreamKey;
    }

    // 5. Media Video & Audio
    const videoSelect = document.getElementById('recreateSlotEditVideoSelect');
    if (videoSelect) {
      const vVal = videoSelect.value;
      if (vVal) {
        const vOpt = videoSelect.options[videoSelect.selectedIndex];
        const vName = vOpt ? vOpt.text.replace(/^[🎬📋\s]+/, '') : `Video #${vVal}`;
        if (timeSlot) {
          timeSlot.videoId = vVal;
          timeSlot.videoName = vName;
        }
        if (timeIndex === 0) {
          group.videoId = vVal;
          group.videoName = vName;
        }
      } else {
        if (timeSlot) {
          timeSlot.videoId = null;
          timeSlot.videoName = null;
        }
        if (timeIndex === 0) {
          group.videoId = null;
          group.videoName = null;
        }
      }
    }

    const audioSelect = document.getElementById('recreateSlotEditAudioSelect');
    if (audioSelect) {
      const aVal = audioSelect.value;
      if (aVal) {
        const aOpt = audioSelect.options[audioSelect.selectedIndex];
        const aName = aOpt ? aOpt.text.replace(/^[🎵\s]+/, '') : `Audio #${aVal}`;
        if (timeSlot) {
          timeSlot.audioId = aVal;
          timeSlot.audioName = aName;
        }
        if (timeIndex === 0) {
          group.audioId = aVal;
          group.audioName = aName;
        }
      } else {
        if (timeSlot) {
          timeSlot.audioId = null;
          timeSlot.audioName = null;
        }
        if (timeIndex === 0) {
          group.audioId = null;
          group.audioName = null;
        }
      }
    }

    // 6. Durasi Lengkap & Loop Video
    const durHInput = document.getElementById('recreateSlotEditDurationHours');
    const durMInput = document.getElementById('recreateSlotEditDurationMinutes');
    const loopToggle = document.getElementById('recreateSlotEditLoopToggle');

    let h = parseInt(durHInput?.value, 10) || 0;
    let m = parseInt(durMInput?.value, 10) || 0;
    let totalM = (h * 60) + m;
    const isLoop = loopToggle ? loopToggle.checked : true;

    if (totalM === 0 && (timeSlot?.videoId || group.videoId) && Array.isArray(window.allStudioVideos)) {
      const vidIdToMatch = timeSlot?.videoId || group.videoId;
      const matchedV = window.allStudioVideos.find(v => String(v.id) === String(vidIdToMatch));
      if (matchedV && matchedV.duration) {
        const vSecs = parseStudioMediaDuration(matchedV.duration);
        if (vSecs > 0) {
          totalM = Math.max(1, Math.round(vSecs / 60));
          h = Math.floor(totalM / 60);
          m = totalM % 60;
        }
      }
    }

    if (timeSlot) {
      timeSlot.durationHours = h;
      timeSlot.durationMinutes = m;
      timeSlot.streamDurationMinutes = totalM;
      timeSlot.loopVideo = isLoop;
    }
    if (timeIndex === 0) {
      group.durationHours = h;
      group.durationMinutes = m;
      group.streamDurationMinutes = totalM;
      group.loopVideo = isLoop;
    }

    // Adjust subsequent slots start time if duration changed (same group & subsequent streamkey groups)
    autoAdjustSubsequentSlotsFrom(groupIndex, timeIndex);

    syncRecreateSlotsFromGroups();
    renderRecreateSlotList();
    scheduleAutoSaveRecreateTemplate();
    if (typeof loadRecreateTitleRotationPreview === 'function') {
      loadRecreateTitleRotationPreview();
    }
    if (typeof loadRecreateThumbnailRotationPreview === 'function') {
      loadRecreateThumbnailRotationPreview();
    }

    showToast(`Pengaturan Jadwal #${timeIndex + 1} berhasil disimpan!`);
  } finally {
    _isSavingRecreateFullEdit = false;
  }
}
window.saveRecreateSlotFullEdit = saveRecreateSlotFullEdit;

// Compatibility aliases
function updateRecreateSlotTime(index, value, isTimeOnly = false) {
  syncRecreateSlotsFromGroups();
  const slot = window.recreateSlots[index];
  if (slot) {
    updateGroupSlotTime(slot.groupIndex, slot.timeIndex, value, isTimeOnly);
  }
}
function addRecreateSlot(hoursToAdd = 2) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups.length > 0) {
    addQuickTimeToGroup(window.recreateBroadcastGroups.length - 1, hoursToAdd);
  }
}
function addRecreateQuickSlot() {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups.length > 0) {
    addQuickTimeToGroup(0, 2);
  }
}
function addRecreatePresetSlot(timeStr) {
  if (window.recreateBroadcastGroups && window.recreateBroadcastGroups.length > 0) {
    addQuickTimeToGroup(0, 2);
  }
}
function removeRecreateSlot(index) {
  syncRecreateSlotsFromGroups();
  const slot = window.recreateSlots[index];
  if (slot) {
    removeTimeFromGroup(slot.groupIndex, slot.timeIndex);
  }
}
function removeRecreateBroadcast(index) {
  removeRecreateSlot(index);
}

window.addRecreateSlot = addRecreateSlot;
window.addRecreatePresetSlot = addRecreatePresetSlot;
window.addRecreateQuickSlot = addRecreateQuickSlot;
window.removeRecreateSlot = removeRecreateSlot;
window.removeRecreateBroadcast = removeRecreateBroadcast;

let _recreateAutoSaveTimer = null;
window._recreateTemplateDirty = false;

function scheduleAutoSaveRecreateTemplate() {
  window._recreateTemplateDirty = true;
  if (_recreateAutoSaveTimer) clearTimeout(_recreateAutoSaveTimer);
  _recreateAutoSaveTimer = setTimeout(() => {
    _recreateAutoSaveTimer = null;
    persistRecreateTemplateSettings(false);
  }, 450);
}
window.scheduleAutoSaveRecreateTemplate = scheduleAutoSaveRecreateTemplate;

async function persistRecreateTemplateSettings(useKeepalive = false) {
  if (_recreateAutoSaveTimer) {
    clearTimeout(_recreateAutoSaveTimer);
    _recreateAutoSaveTimer = null;
  }
  const template = window.currentRecreateTemplate;
  const groups = window.recreateBroadcastGroups;
  if (!template || !template.id || !Array.isArray(groups) || groups.length === 0) {
    window._recreateTemplateDirty = false;
    return false;
  }

  window._recreateTemplateDirty = false;

  const firstGroup = groups[0];
  const firstSlot = (firstGroup.times && firstGroup.times[0]) ? firstGroup.times[0] : firstGroup;
  const topTotalMins = parseInt(firstSlot.streamDurationMinutes, 10)
    || (((parseInt(firstSlot.durationHours, 10) || 0) * 60) + (parseInt(firstSlot.durationMinutes, 10) || 0))
    || parseInt(firstGroup.streamDurationMinutes, 10)
    || (((parseInt(firstGroup.durationHours, 10) || 0) * 60) + (parseInt(firstGroup.durationMinutes, 10) || 0))
    || 0;
  const topH = Math.floor(topTotalMins / 60);
  const topM = topTotalMins % 60;

  const updateBody = {
    durationHours: topH,
    durationMinutes: topM,
    streamDurationMinutes: topTotalMins
  };

  const isMulti = Boolean(template.isMultiBroadcast || groups.length > 1 || (typeof template.description === 'string' && template.description.trim().startsWith('[')));
  if (isMulti) {
    const updatedBroadcasts = groups.map((grp) => {
      const slot0 = (grp.times && grp.times[0]) ? grp.times[0] : grp;
      const gTotalMins = parseInt(slot0.streamDurationMinutes, 10)
        || (((parseInt(slot0.durationHours, 10) || 0) * 60) + (parseInt(slot0.durationMinutes, 10) || 0))
        || parseInt(grp.streamDurationMinutes, 10)
        || (((parseInt(grp.durationHours, 10) || 0) * 60) + (parseInt(grp.durationMinutes, 10) || 0))
        || 0;
      const gH = Math.floor(gTotalMins / 60);
      const gM = gTotalMins % 60;
      return {
        accountId: grp.accountId || template.account_id || null,
        channelName: grp.channelName || template.channel_name || null,
        title: grp.title || template.title,
        originalTitle: grp.originalTitle || template.title,
        description: grp.description || '',
        titleFolderId: grp.titleFolderId !== undefined ? grp.titleFolderId : (template.title_folder_id || null),
        streamId: grp.streamId !== undefined ? grp.streamId : template.stream_id,
        streamKey: grp.streamKey !== undefined ? grp.streamKey : (template.stream_key || ''),
        thumbnailFolder: grp.thumbnailFolder !== undefined ? grp.thumbnailFolder : template.thumbnail_folder,
        pinnedThumbnail: grp.pinnedThumbnail || null,
        durationHours: gH,
        durationMinutes: gM,
        streamDurationMinutes: gTotalMins,
        selectedGapMinutes: grp.selectedGapMinutes !== undefined ? (parseInt(grp.selectedGapMinutes, 10) || 0) : 15,
        loopVideo: grp.loopVideo !== false,
        videoId: grp.videoId || template.video_id || null,
        videoName: grp.videoName || null,
        audioId: grp.audioId || template.audio_id || null,
        audioName: grp.audioName || null,
        privacyStatus: grp.privacyStatus || template.privacy_status || 'unlisted'
      };
    });
    updateBody.description = JSON.stringify(updatedBroadcasts);
  } else {
    updateBody.videoId = firstGroup.videoId !== undefined ? firstGroup.videoId : template.video_id;
    updateBody.audioId = firstGroup.audioId !== undefined ? firstGroup.audioId : template.audio_id;
    updateBody.streamId = firstGroup.streamId !== undefined ? firstGroup.streamId : template.stream_id;
    updateBody.streamKey = firstGroup.streamKey !== undefined ? firstGroup.streamKey : template.stream_key;
    updateBody.thumbnailFolder = firstGroup.thumbnailFolder !== undefined ? firstGroup.thumbnailFolder : template.thumbnail_folder;
    updateBody.pinnedThumbnail = firstGroup.pinnedThumbnail || null;
    updateBody.loopVideo = firstGroup.loopVideo !== false;
  }

  // Keep recurring_time synced if template already has recurring enabled
  if (template.recurring_enabled) {
    const allTimes = [];
    groups.forEach(g => {
      (g.times || []).forEach(t => {
        const to = t.timeOnly || (t.scheduleTime && t.scheduleTime.includes('T') ? t.scheduleTime.split('T')[1].slice(0, 5) : '');
        if (to) allTimes.push(to);
      });
    });
    if (allTimes.length > 0) {
      updateBody.recurringTime = allTimes.join(',');
    }
  }

  // Update in-memory template cache immediately
  template.duration_hours = topH;
  template.duration_minutes = topM;
  template.stream_duration_minutes = topTotalMins;
  if (updateBody.description) template.description = updateBody.description;
  if (updateBody.recurringTime) template.recurring_time = updateBody.recurringTime;

  try {
    await fetch(`/api/youtube/templates/${template.id}`, {
      method: 'PUT',
      keepalive: Boolean(useKeepalive),
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify(updateBody)
    });
    return true;
  } catch (err) {
    console.warn('[recreate] Auto-save template failed:', err);
    return false;
  }
}
window.persistRecreateTemplateSettings = persistRecreateTemplateSettings;

// Auto-save pending template duration/schedule edits if user closes/reloads tab
window.addEventListener('pagehide', () => {
  if (window._recreateTemplateDirty && window.currentRecreateTemplate && window.currentRecreateTemplate.id) {
    persistRecreateTemplateSettings(true);
  }
});
window.addEventListener('beforeunload', () => {
  if (window._recreateTemplateDirty && window.currentRecreateTemplate && window.currentRecreateTemplate.id) {
    persistRecreateTemplateSettings(true);
  }
});

function closeRecreateFromTemplateModal() {
  const wasDirty = Boolean(window._recreateTemplateDirty || _recreateAutoSaveTimer);
  if (wasDirty && window.currentRecreateTemplate && window.currentRecreateTemplate.id) {
    persistRecreateTemplateSettings(true).then((saved) => {
      if (saved && typeof loadBroadcastTemplates === 'function') {
        loadBroadcastTemplates();
      }
    });
  }

  const modal = document.getElementById('recreateFromTemplateModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  window.currentRecreateTemplate = null;
  window.recreateBroadcastGroups = [];
  window.recreateSlots = [];
  window.recreateUseTitleRotation = false;

  // Reset title rotation checkbox
  const checkbox = document.getElementById('recreateUseTitleRotation');
  if (checkbox) checkbox.checked = false;

  const preview = document.getElementById('recreateTitleRotationPreview');
  if (preview) preview.classList.add('hidden');

  // Reset recurring schedule mode to 'none'
  setRecreateRecurringMode('none');
}
window.closeRecreateFromTemplateModal = closeRecreateFromTemplateModal;

/**
 * Toggle recurring mode in recreate modal: 'none' | 'daily' | 'weekly'
 */
function setRecreateRecurringMode(mode) {
  const input = document.getElementById('recreateRecurringPatternInput');
  if (input) input.value = mode;

  const btnNone = document.getElementById('recreateRecBtnNone');
  const btnDaily = document.getElementById('recreateRecBtnDaily');
  const btnWeekly = document.getElementById('recreateRecBtnWeekly');
  const daysContainer = document.getElementById('recreateRecurringDaysContainer');

  const activeClasses = ['bg-primary', 'text-white', 'border-primary', 'shadow-sm'];
  const inactiveClasses = ['bg-dark-600', 'text-gray-300', 'border-gray-600'];

  const setBtnStyle = (btn, isActive) => {
    if (!btn) return;
    if (isActive) {
      btn.classList.add(...activeClasses);
      btn.classList.remove(...inactiveClasses);
    } else {
      btn.classList.remove(...activeClasses);
      btn.classList.add(...inactiveClasses);
    }
  };

  setBtnStyle(btnNone, mode === 'none');
  setBtnStyle(btnDaily, mode === 'daily');
  setBtnStyle(btnWeekly, mode === 'weekly');

  if (daysContainer) {
    if (mode === 'weekly') {
      daysContainer.classList.remove('hidden');
    } else {
      daysContainer.classList.add('hidden');
    }
  }

  const shuffleContainer = document.getElementById('recreateShuffleContainer');
  if (shuffleContainer) {
    if (mode === 'daily' || mode === 'weekly') {
      shuffleContainer.classList.remove('hidden');
    } else {
      shuffleContainer.classList.add('hidden');
    }
  }

  const recreateActionGrid = document.getElementById('recreateActionGrid');
  const recreateSaveRecurringOnlyBtn = document.getElementById('recreateSaveRecurringOnlyBtn');
  const btnText = document.getElementById('recreateBtnText');
  const actionHelper = document.getElementById('recreateActionHelperSpan');

  if (mode === 'daily' || mode === 'weekly') {
    if (recreateSaveRecurringOnlyBtn) recreateSaveRecurringOnlyBtn.classList.remove('hidden');
    if (recreateActionGrid) recreateActionGrid.className = 'grid grid-cols-2 gap-2 sm:gap-2.5 w-full';
    if (btnText) btnText.textContent = 'Buat Siaran Sekarang';
    if (actionHelper) actionHelper.textContent = 'Pilih: simpan jadwal di server atau buat siaran langsung di YouTube sekarang.';
  } else {
    if (recreateSaveRecurringOnlyBtn) recreateSaveRecurringOnlyBtn.classList.add('hidden');
    if (recreateActionGrid) recreateActionGrid.className = 'grid grid-cols-1 w-full';
    if (btnText) btnText.textContent = 'Buat Siaran Terjadwal';
    if (actionHelper) actionHelper.textContent = 'Siaran akan langsung didaftarkan ke YouTube Studio.';
  }

  // When switching to 'Sekali Saja', ensure each slot has a valid upcoming datetime
  if (mode === 'none' && Array.isArray(window.recreateBroadcastGroups)) {
    window.recreateBroadcastGroups.forEach(grp => {
      (grp.times || []).forEach(t => {
        const timeVal = t.timeOnly || (t.scheduleTime && t.scheduleTime.includes('T') ? t.scheduleTime.split('T')[1].slice(0, 5) : '09:00');
        if (!t.scheduleTime || new Date(t.scheduleTime).getTime() < Date.now() + 12 * 60 * 1000) {
          t.scheduleTime = calculateUpcomingDateTimeForSlot(timeVal, 'none');
        }
        t.timeOnly = t.scheduleTime.split('T')[1].slice(0, 5);
      });
    });
  }

  // Instantly re-render slot list so time/datetime inputs switch dynamically
  renderRecreateSlotList();
}
window.setRecreateRecurringMode = setRecreateRecurringMode;

/**
 * Opsi 2: Simpan & Aktifkan Jadwal Otomatis Saja
 * Tidak membuat siaran di YouTube sekarang.
 * Sistem background scheduler akan membuat siaran di YouTube otomatis saat jam tayang tiba.
 */
async function handleRecreateSaveRecurringOnly() {
  const template = window.currentRecreateTemplate;
  if (!template || !template.id) {
    showToast('Template tidak valid', 'error');
    return;
  }

  const patternInput = document.getElementById('recreateRecurringPatternInput');
  const patternVal = patternInput ? patternInput.value : 'none';
  if (patternVal !== 'daily' && patternVal !== 'weekly') {
    showToast('Silakan pilih mode Harian atau Mingguan terlebih dahulu', 'warning');
    return;
  }

  const saveBtn = document.getElementById('recreateSaveRecurringOnlyBtn');
  const originalHtml = saveBtn ? saveBtn.innerHTML : '';
  if (saveBtn) {
    saveBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Menyimpan Jadwal...';
    saveBtn.disabled = true;
  }

  try {
    // Collect time list from groups/slots
    const groups = window.recreateBroadcastGroups || [];
    const timeSet = new Set();

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const times = groups[gIdx].times || [];
      for (let tIdx = 0; tIdx < times.length; tIdx++) {
        const timeInput = document.getElementById(`group_${gIdx}_time_${tIdx}`);
        let timeVal = (timeInput && timeInput.value) ? timeInput.value : (times[tIdx].timeOnly || '');
        if (!timeVal && times[tIdx].scheduleTime && times[tIdx].scheduleTime.includes('T')) {
          timeVal = times[tIdx].scheduleTime.split('T')[1].slice(0, 5);
        }
        if (timeVal && /^[0-2]?[0-9]:[0-5][0-9]$/.test(timeVal)) {
          timeSet.add(timeVal);
        }
      }
    }

    const timeList = Array.from(timeSet).sort();
    const recurringTimeStr = timeList.length > 0 ? timeList.join(', ') : (template.recurring_time || '13:00');

    let recurringDays = null;
    if (patternVal === 'weekly') {
      const selectedDays = Array.from(document.querySelectorAll('input[name="recreateRecurringDays"]:checked'))
        .map(cb => cb.value.toLowerCase());
      recurringDays = selectedDays.length > 0 ? selectedDays : ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    }

    // 1. Update recurring configuration
    const shuffleDailyVal = document.getElementById('recreateShuffleDailyInput')?.checked ? 1 : 0;
    const res = await fetch(`/api/youtube/templates/${template.id}/recurring`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        recurring_enabled: true,
        recurring_pattern: patternVal,
        recurring_time: recurringTimeStr,
        recurring_days: recurringDays,
        shuffle_daily: shuffleDailyVal
      })
    });

    const data = await res.json();
    if (!data.success) {
      throw new Error(data.error || 'Gagal menyimpan jadwal berulang');
    }

    // 2. Also update template broadcast slots if any slot settings were modified in the modal
    if (groups.length > 0) {
      if (template.isMultiBroadcast) {
        const updatedBroadcasts = groups.map((grp) => ({
          title: grp.title || template.title,
          originalTitle: grp.originalTitle || template.title,
          description: grp.description || '',
          titleFolderId: grp.titleFolderId !== undefined ? grp.titleFolderId : (template.title_folder_id || null),
          streamId: grp.streamId !== undefined ? grp.streamId : template.stream_id,
          streamKey: grp.streamKey !== undefined ? grp.streamKey : (template.stream_key || ''),
          thumbnailFolder: grp.thumbnailFolder !== undefined ? grp.thumbnailFolder : template.thumbnail_folder,
          pinnedThumbnail: grp.pinnedThumbnail || null,
          durationHours: grp.durationHours !== undefined ? grp.durationHours : 0,
          durationMinutes: grp.durationMinutes !== undefined ? grp.durationMinutes : 0,
          streamDurationMinutes: grp.streamDurationMinutes || (((grp.durationHours || 0) * 60) + (grp.durationMinutes || 0)),
          loopVideo: grp.loopVideo !== false,
          videoId: grp.videoId || template.video_id || null,
          videoName: grp.videoName || null,
          audioId: grp.audioId || template.audio_id || null,
          audioName: grp.audioName || null,
          privacyStatus: grp.privacyStatus || template.privacy_status || 'unlisted'
        }));

        try {
          const updateBody = {
            description: JSON.stringify(updatedBroadcasts)
          };
          if (window.recreateFinalNextIndex !== undefined && window.recreateFinalNextIndex !== null) {
            updateBody.titleIndex = window.recreateFinalNextIndex;
          }
          await fetch(`/api/youtube/templates/${template.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': getCsrfToken()
            },
            body: JSON.stringify(updateBody)
          });
        } catch (slotUpdateErr) {
          console.warn('[recreate] Non-fatal error updating slot description:', slotUpdateErr);
        }
      } else {
        const grp = groups[0];
        try {
          const updateBody = {
            title: grp.title || template.title,
            video_id: grp.videoId !== undefined ? grp.videoId : template.video_id,
            audio_id: grp.audioId !== undefined ? grp.audioId : template.audio_id,
            stream_id: grp.streamId !== undefined ? grp.streamId : template.stream_id,
            stream_key: grp.streamKey !== undefined ? grp.streamKey : template.stream_key,
            thumbnail_folder: grp.thumbnailFolder !== undefined ? grp.thumbnailFolder : template.thumbnail_folder,
            pinned_thumbnail: grp.pinnedThumbnail || null,
            duration_hours: grp.durationHours !== undefined ? grp.durationHours : template.duration_hours,
            duration_minutes: grp.durationMinutes !== undefined ? grp.durationMinutes : template.duration_minutes,
            stream_duration_minutes: grp.streamDurationMinutes || (((grp.durationHours || 0) * 60) + (grp.durationMinutes || 0)),
            loop_video: grp.loopVideo !== false
          };
          if (window.recreateFinalNextIndex !== undefined && window.recreateFinalNextIndex !== null) {
            updateBody.titleIndex = window.recreateFinalNextIndex;
          }
          await fetch(`/api/youtube/templates/${template.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': getCsrfToken()
            },
            body: JSON.stringify(updateBody)
          });
        } catch (singleUpdateErr) {
          console.warn('[recreate] Non-fatal error updating single template:', singleUpdateErr);
        }
      }
    } else if (template.id && window.recreateFinalNextIndex !== undefined && window.recreateFinalNextIndex !== null) {
      try {
        await fetch(`/api/youtube/templates/${template.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': getCsrfToken()
          },
          body: JSON.stringify({
            titleIndex: window.recreateFinalNextIndex
          })
        });
      } catch (tmplErr) {
        console.warn('[recreate] Non-fatal error updating template titleIndex:', tmplErr);
      }
    }

    closeRecreateFromTemplateModal();
    showToast(`Jadwal otomatis ${patternVal === 'weekly' ? 'Mingguan' : 'Harian'} berhasil diaktifkan! Siaran YouTube baru akan dibuat otomatis oleh server saat jam tayang tiba.`, 'success');

    // Refresh studio/templates
    if (typeof window.refreshStudioAndControlRoom === 'function') {
      window.refreshStudioAndControlRoom();
    } else {
      if (typeof window.loadTemplates === 'function') window.loadTemplates();
      if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
    }
  } catch (err) {
    console.error('[recreate] Error saving recurring only:', err);
    showToast(err.message || 'Gagal mengaktifkan jadwal otomatis', 'error');
  } finally {
    if (saveBtn) {
      saveBtn.innerHTML = originalHtml;
      saveBtn.disabled = false;
    }
  }
}
window.handleRecreateSaveRecurringOnly = handleRecreateSaveRecurringOnly;

/**
 * Hapus / Nonaktifkan penjadwalan otomatis langsung dari modal Rebroadcast
 */
async function cancelRecreateAutoSchedule() {
  const template = window.currentRecreateTemplate;
  if (!template || !template.id) return;

  if (!confirm(`Hapus dan nonaktifkan penjadwalan otomatis untuk template "${template.name || 'ini'}"?\n\nSiaran tidak akan lagi dibuat otomatis di latar belakang.`)) {
    return;
  }

  try {
    const res = await fetch(`/api/youtube/templates/${template.id}/recurring`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        recurring_enabled: false
      })
    });
    const data = await res.json();
    if (data.success) {
      template.recurring_enabled = false;
      template.recurring_pattern = null;
      template.recurring_time = null;
      template.recurring_days = null;

      const alertEl = document.getElementById('recreateActiveScheduleAlert');
      if (alertEl) alertEl.classList.add('hidden');
      const channelBar = document.getElementById('recreateChannelInfoBar');
      if (channelBar) channelBar.classList.remove('hidden');

      setRecreateRecurringMode('none');
      showToast('Penjadwalan otomatis berhasil dinonaktifkan!', 'success');

      if (typeof window.refreshStudioAndControlRoom === 'function') {
        window.refreshStudioAndControlRoom();
      } else if (typeof window.loadTemplates === 'function') {
        window.loadTemplates();
      }
    } else {
      showToast(data.error || 'Gagal menonaktifkan jadwal', 'error');
    }
  } catch (err) {
    showToast('Gagal menonaktifkan jadwal', 'error');
  }
}
window.cancelRecreateAutoSchedule = cancelRecreateAutoSchedule;

/**
 * Hapus / Nonaktifkan penjadwalan otomatis dari kartu daftar template
 */
async function removeTemplateRecurringSchedule(templateId, templateName) {
  if (!confirm(`Hapus dan nonaktifkan penjadwalan otomatis untuk template "${templateName}"?\n\nSiaran tidak akan lagi dibuat otomatis di latar belakang.`)) {
    return;
  }

  try {
    const res = await fetch(`/api/youtube/templates/${templateId}/recurring`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        recurring_enabled: false
      })
    });

    const data = await res.json();
    if (data.success) {
      showToast(`Penjadwalan otomatis untuk "${templateName}" berhasil dihapus!`, 'success');
      if (typeof window.refreshStudioAndControlRoom === 'function') {
        window.refreshStudioAndControlRoom();
      } else if (typeof window.loadTemplates === 'function') {
        window.loadTemplates();
      }
    } else {
      showToast(data.error || 'Gagal menonaktifkan jadwal otomatis', 'error');
    }
  } catch (err) {
    console.error('Error removing recurring schedule:', err);
    showToast('Gagal menonaktifkan jadwal otomatis', 'error');
  }
}
window.removeTemplateRecurringSchedule = removeTemplateRecurringSchedule;

/**
 * Compatibility aliases for recurring toggles
 */
function toggleRecreateRecurring(enabled) {
  setRecreateRecurringMode(enabled ? 'daily' : 'none');
}

function toggleRecreateRecurringDays(pattern) {
  setRecreateRecurringMode(pattern || 'daily');
}

/**
 * Load recurring settings from template into recreate modal
 */
function loadRecreateRecurringSettings(template) {
  if (!template) {
    setRecreateRecurringMode('none');
    return;
  }
  const isRecurring = Boolean(template.recurring_enabled);
  const pattern = (template.recurring_pattern === 'weekly') ? 'weekly' : 'daily';

  if (isRecurring) {
    setRecreateRecurringMode(pattern);
  } else {
    setRecreateRecurringMode('none');
  }

  let days = [];
  if (Array.isArray(template.recurring_days)) {
    days = template.recurring_days.map(d => String(d).toLowerCase());
  } else if (typeof template.recurring_days === 'string' && template.recurring_days) {
    try {
      const parsed = JSON.parse(template.recurring_days);
      if (Array.isArray(parsed)) days = parsed.map(d => String(d).toLowerCase());
    } catch (_) {
      days = template.recurring_days.split(/[\s,]+/).map(d => d.toLowerCase());
    }
  }
  if (days.length === 0) {
    days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  }

  const dayCheckboxes = document.querySelectorAll('input[name="recreateRecurringDays"]');
  dayCheckboxes.forEach(cb => {
    cb.checked = days.includes(cb.value.toLowerCase());
  });

  const shuffleInput = document.getElementById('recreateShuffleDailyInput');
  if (shuffleInput) {
    shuffleInput.checked = Boolean(template.shuffle_daily);
  }
}
window.loadRecreateRecurringSettings = loadRecreateRecurringSettings;

/**
 * Toggle title rotation for recreate
 */
async function toggleRecreateTitleRotation(enabled) {
  window.recreateUseTitleRotation = enabled;

  const preview = document.getElementById('recreateTitleRotationPreview');
  if (enabled) {
    if (preview) preview.classList.remove('hidden');
    await loadRecreateTitleRotationPreview();

    // Update broadcast list to show rotated titles
    updateRecreateBroadcastTitles();
  } else {
    if (preview) preview.classList.add('hidden');

    // Reset to original titles
    resetRecreateBroadcastTitles();
  }
}

/**
 * Load title rotation preview for recreate modal
 */
async function loadRecreateTitleRotationPreview() {
  const template = window.currentRecreateTemplate;
  if (!template) return;

  try {
    // Get user title rotation settings
    let userSettings = { enabled: false, folderId: null, currentIndex: 0 };
    try {
      const settingsResponse = await fetch('/api/title-rotation/settings', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const data = await settingsResponse.json();
      if (data && data.success) {
        userSettings = data;
      }
    } catch (e) {
      console.warn('[recreate] Could not load user title rotation settings:', e);
    }
    window.recreateTitleRotationSettings = userSettings;

    // Check if user has title rotation enabled globally
    if (userSettings.enabled) {
      window.recreateUseTitleRotation = true;
      const checkbox = document.getElementById('recreateUseTitleRotation');
      if (checkbox && !checkbox.checked) {
        checkbox.checked = true;
      }
      const preview = document.getElementById('recreateTitleRotationPreview');
      if (preview) preview.classList.remove('hidden');
    }

    // Default template folder and start index
    const defaultFolderId = (template.title_folder_id !== undefined && template.title_folder_id !== null && template.title_folder_id !== '')
      ? template.title_folder_id
      : (userSettings.folderId || null);

    const defaultStartIndex = (template.title_folder_id && template.title_index !== undefined && template.title_index !== null)
      ? template.title_index
      : (userSettings.currentIndex || 0);

    // Collect all existing titles from template to allow smart continuation
    const templateTitles = [];
    if (Array.isArray(template.broadcasts)) {
      template.broadcasts.forEach(b => {
        if (b.title) templateTitles.push(b.title);
        if (b.originalTitle && b.originalTitle !== b.title) templateTitles.push(b.originalTitle);
      });
    }
    if (template.title && !templateTitles.includes(template.title)) {
      templateTitles.push(template.title);
    }

    // Sync slots to get accurate count and per-group/slot titleFolderId
    syncRecreateSlotsFromGroups();
    const slots = (window.recreateSlots && window.recreateSlots.length > 0)
      ? window.recreateSlots
      : [{ title: template.title, titleFolderId: defaultFolderId }];

    // Group slot indices by folderId so each folder gets a continuous, distinct sequence of titles
    const folderSlotsMap = new Map();
    slots.forEach((slot, sIdx) => {
      const fId = (slot.titleFolderId !== undefined && slot.titleFolderId !== null && slot.titleFolderId !== '')
        ? slot.titleFolderId
        : defaultFolderId;
      const key = fId || '__NONE__';
      if (!folderSlotsMap.has(key)) {
        folderSlotsMap.set(key, { folderId: fId, indices: [] });
      }
      folderSlotsMap.get(key).indices.push(sIdx);
    });

    const resultTitles = new Array(slots.length).fill(null);
    let primaryFinalNextIndex = defaultStartIndex;

    for (const entry of folderSlotsMap.values()) {
      const fId = entry.folderId;
      const indices = entry.indices;
      const count = indices.length;
      const sIndex = (fId === template.title_folder_id && template.title_index !== undefined && template.title_index !== null)
        ? template.title_index
        : ((fId === userSettings.folderId) ? (userSettings.currentIndex || 0) : 0);

      const seqTitles = await getNextTitlesForRecreate(sIndex, fId, count, templateTitles);
      indices.forEach((sIdx, seqIdx) => {
        resultTitles[sIdx] = seqTitles[seqIdx] || null;
      });

      if (!template.title_folder_id || fId === template.title_folder_id) {
        primaryFinalNextIndex = window.recreateFinalNextIndex;
      }
    }

    window.recreateNextTitles = resultTitles;
    window.recreateFinalNextIndex = primaryFinalNextIndex;

    const titleEl = document.getElementById('recreateNextTitle');
    if (window.recreateNextTitles.length > 0 && window.recreateNextTitles[0]) {
      if (titleEl) {
        titleEl.textContent = window.recreateNextTitles[0].title;
        titleEl.title = window.recreateNextTitles[0].title;
      }
    } else {
      if (titleEl) titleEl.textContent = 'Tidak ada judul dalam folder rotasi';
    }

    // Refresh slot cards so rotated titles are immediately visible!
    renderRecreateSlotList();
  } catch (error) {
    console.error('Error loading title rotation preview:', error);
  }
}

/**
 * Get next titles for all slots in recreate with sequential continuation
 */
async function getNextTitlesForRecreate(startIndex, folderId, count = 1, templateTitles = []) {
  try {
    const res = await fetch('/api/title-rotation/sequence', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        folderId,
        startIndex,
        count,
        templateTitles,
        ignorePinned: true
      })
    });
    const data = await res.json();
    const seq = data.sequence || data.titles;
    if (data.success && Array.isArray(seq)) {
      window.recreateFinalNextIndex = data.finalNextIndex !== undefined ? data.finalNextIndex : data.nextIndex;
      return seq;
    }
  } catch (err) {
    console.warn('[recreate] /api/title-rotation/sequence failed, falling back to sequential GET:', err);
  }

  // Fallback sequential GET
  const titles = [];
  let currentIndex = startIndex;

  for (let i = 0; i < count; i++) {
    try {
      let url = `/api/title-rotation/next?currentIndex=${currentIndex}&ignorePinned=true`;
      if (folderId) {
        url += `&folderId=${encodeURIComponent(folderId)}`;
      }

      const response = await fetch(url, {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });
      const data = await response.json();

      if (data.success && data.title) {
        titles.push({
          id: data.title.id,
          title: data.title.title,
          currentIndex: currentIndex,
          nextIndex: data.nextIndex
        });
        currentIndex = data.nextIndex;
      } else {
        titles.push(null);
      }
    } catch (error) {
      titles.push(null);
    }
  }

  // Store final nextIndex
  window.recreateFinalNextIndex = currentIndex;
  return titles;
}

/**
 * Update broadcast list with rotated titles
 */
function updateRecreateBroadcastTitles() {
  renderRecreateSlotList();
}

/**
 * Reset broadcast list to original titles
 */
function resetRecreateBroadcastTitles() {
  renderRecreateSlotList();
}

/**
 * Load thumbnail rotation preview for recreate modal
 */
async function loadRecreateThumbnailRotationPreview() {
  const template = window.currentRecreateTemplate;
  if (!template) return;

  try {
    const defaultFolder = (template.thumbnail_folder !== undefined && template.thumbnail_folder !== null && template.thumbnail_folder !== '__KEEP__')
      ? (template.thumbnail_folder === '__ROOT__' ? '' : template.thumbnail_folder)
      : '';
    const defaultStartIndex = (template.thumbnail_index !== undefined && template.thumbnail_index !== null)
      ? template.thumbnail_index
      : 0;

    // Collect all existing thumbnails from template broadcasts to allow smart continuation
    const templateThumbnails = [];
    if (Array.isArray(template.broadcasts)) {
      template.broadcasts.forEach(b => {
        if (b.thumbnailPath) templateThumbnails.push(b.thumbnailPath);
        if (b.thumbnail) templateThumbnails.push(b.thumbnail);
        if (b.pinnedThumbnail) templateThumbnails.push(b.pinnedThumbnail);
      });
    }
    if (template.thumbnail_path && !templateThumbnails.includes(template.thumbnail_path)) {
      templateThumbnails.push(template.thumbnail_path);
    }
    if (template.pinned_thumbnail && !templateThumbnails.includes(template.pinned_thumbnail)) {
      templateThumbnails.push(template.pinned_thumbnail);
    }

    // Sync slots to get accurate count and per-group/slot thumbnailFolder
    syncRecreateSlotsFromGroups();
    const slots = (window.recreateSlots && window.recreateSlots.length > 0)
      ? window.recreateSlots
      : [{ thumbnailFolder: defaultFolder, pinnedThumbnail: template.pinned_thumbnail }];

    // Group slot indices by thumbnailFolder so each folder gets a continuous, distinct sequence of thumbnails
    const folderSlotsMap = new Map();
    slots.forEach((slot, sIdx) => {
      // If slot has pinned thumbnail, it won't rotate
      if (slot.pinnedThumbnail) return;

      const fFolder = (slot.thumbnailFolder !== undefined && slot.thumbnailFolder !== null && slot.thumbnailFolder !== '__KEEP__')
        ? (slot.thumbnailFolder === '__ROOT__' ? '' : slot.thumbnailFolder)
        : defaultFolder;

      // Only rotate if folder is defined (or empty string for root folder)
      if (fFolder === null || fFolder === undefined) return;

      const key = fFolder;
      if (!folderSlotsMap.has(key)) {
        folderSlotsMap.set(key, { folderName: fFolder, indices: [] });
      }
      folderSlotsMap.get(key).indices.push(sIdx);
    });

    const resultThumbnails = new Array(slots.length).fill(null);
    let primaryFinalNextThumbIndex = defaultStartIndex;

    for (const entry of folderSlotsMap.values()) {
      const fFolder = entry.folderName;
      const indices = entry.indices;
      const count = indices.length;
      const sIndex = ((fFolder === template.thumbnail_folder || (fFolder === '' && !template.thumbnail_folder)) && template.thumbnail_index !== undefined && template.thumbnail_index !== null)
        ? template.thumbnail_index
        : 0;

      const seqThumbs = await getNextThumbnailsForRecreate(sIndex, fFolder, count, templateThumbnails);
      indices.forEach((sIdx, seqIdx) => {
        resultThumbnails[sIdx] = seqThumbs[seqIdx] || null;
      });

      if (template.thumbnail_folder === undefined || fFolder === template.thumbnail_folder || (fFolder === '' && !template.thumbnail_folder)) {
        primaryFinalNextThumbIndex = window.recreateFinalNextThumbnailIndex;
      }
    }

    window.recreateNextThumbnails = resultThumbnails;
    window.recreateFinalNextThumbnailIndex = primaryFinalNextThumbIndex;

    // Refresh slot cards so rotated thumbnail badges are immediately visible!
    renderRecreateSlotList();
  } catch (error) {
    console.error('Error loading thumbnail rotation preview:', error);
  }
}
window.loadRecreateThumbnailRotationPreview = loadRecreateThumbnailRotationPreview;

/**
 * Get next thumbnails for slots in recreate with sequential continuation
 */
async function getNextThumbnailsForRecreate(startIndex, folderName, count = 1, templateThumbnails = []) {
  try {
    const res = await fetch('/api/thumbnail-rotation/sequence', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        folderName,
        startIndex,
        count,
        templateThumbnails,
        ignorePinned: true
      })
    });
    const data = await res.json();
    const thumbs = Array.isArray(data.sequence) ? data.sequence : (Array.isArray(data.thumbnails) ? data.thumbnails : []);
    if (data.success && thumbs.length > 0) {
      window.recreateFinalNextThumbnailIndex = data.finalNextIndex !== undefined ? data.finalNextIndex : data.nextIndex;
      return thumbs;
    }
  } catch (err) {
    console.warn('[recreate] /api/thumbnail-rotation/sequence failed:', err);
  }

  return new Array(count).fill(null);
}
window.getNextThumbnailsForRecreate = getNextThumbnailsForRecreate;

// Re-create Form Handler
const recreateFromTemplateForm = document.getElementById('recreateFromTemplateForm');
if (recreateFromTemplateForm) {
  recreateFromTemplateForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (window._isRecreatingBroadcast) {
      console.warn('[recreate] Already creating broadcast, ignoring duplicate submit');
      return;
    }
    window._isRecreatingBroadcast = true;

    const createBtn = document.getElementById('recreateBtn');
    const originalText = createBtn.innerHTML;
    createBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Creating...';
    createBtn.disabled = true;

    try {
      const template = window.currentRecreateTemplate;
      const patternInput = document.getElementById('recreateRecurringPatternInput');
      const patternVal = patternInput ? patternInput.value : 'none';
      const isRecurring = (patternVal === 'daily' || patternVal === 'weekly');

      // Collect selected recurring days if weekly
      let selectedWeeklyDays = [];
      if (patternVal === 'weekly') {
        selectedWeeklyDays = Array.from(document.querySelectorAll('input[name="recreateRecurringDays"]:checked'))
          .map(cb => cb.value.toLowerCase());
        if (selectedWeeklyDays.length === 0) {
          selectedWeeklyDays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
        }
      }

      // Collect broadcasts to create from window.recreateBroadcastGroups
      const broadcastsToCreate = [];
      const groups = (window.recreateBroadcastGroups && window.recreateBroadcastGroups.length > 0)
        ? window.recreateBroadcastGroups
        : [];

      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const grp = groups[gIdx];
        const times = grp.times || [];

        for (let tIdx = 0; tIdx < times.length; tIdx++) {
          const t = times[tIdx];
          let finalSched = '';

          if (isRecurring) {
            const timeInput = document.getElementById(`group_${gIdx}_time_${tIdx}`);
            let timeVal = (timeInput && timeInput.value) ? timeInput.value : (t.timeOnly || '');
            if (!timeVal && t.scheduleTime && t.scheduleTime.includes('T')) {
              timeVal = t.scheduleTime.split('T')[1].slice(0, 5);
            }
            if (!timeVal) timeVal = '13:00';

            t.timeOnly = timeVal;
            // Calculate valid upcoming start time for YouTube API
            finalSched = calculateUpcomingDateTimeForSlot(timeVal, patternVal, selectedWeeklyDays);
            t.scheduleTime = finalSched;
          } else {
            const dtInput = document.getElementById(`group_${gIdx}_datetime_${tIdx}`);
            finalSched = (dtInput && dtInput.value) ? dtInput.value : t.scheduleTime;
            // Auto-adjust past or near-past start times for 'once' so YouTube doesn't reject
            if (!finalSched || new Date(finalSched).getTime() < Date.now() + 10 * 60 * 1000) {
              const timeVal = t.timeOnly || (finalSched && finalSched.includes('T') ? finalSched.split('T')[1].slice(0, 5) : '13:00');
              finalSched = calculateUpcomingDateTimeForSlot(timeVal, 'none');
            }
            t.scheduleTime = finalSched;
          }

          if (finalSched) {
            const slotPinned = (t.pinnedThumbnail !== undefined)
              ? t.pinnedThumbnail
              : (grp.pinnedThumbnail !== undefined ? grp.pinnedThumbnail : (template.pinned_thumbnail || null));
            const slotThumbFolder = (t.thumbnailFolder !== undefined && t.thumbnailFolder !== null && t.thumbnailFolder !== '__KEEP__')
              ? (t.thumbnailFolder === '__ROOT__' ? '' : t.thumbnailFolder)
              : (grp.thumbnailFolder !== undefined ? (grp.thumbnailFolder === '__ROOT__' ? '' : grp.thumbnailFolder) : template.thumbnail_folder);
            const slotThumbPath = t.thumbnailPath || grp.thumbnailPath || template.thumbnail_path || null;

            broadcastsToCreate.push({
              accountId: grp.accountId || template.account_id,
              channelName: grp.channelName || template.channel_name || null,
              title: t.title !== undefined ? t.title : (grp.title || template.title),
              originalTitle: grp.originalTitle || template.title,
              customTitle: t.customTitle !== undefined ? t.customTitle : grp.customTitle,
              useTitleRotation: t.useTitleRotation !== undefined ? t.useTitleRotation : grp.useTitleRotation,
              streamId: t.streamId !== undefined ? t.streamId : (grp.streamId !== undefined ? grp.streamId : template.stream_id),
              streamKey: t.streamKey !== undefined ? t.streamKey : (grp.streamKey !== undefined ? grp.streamKey : (template.stream_key || '')),
              thumbnailFolder: slotThumbFolder,
              pinnedThumbnail: slotPinned,
              thumbnailPath: slotThumbPath,
              durationHours: t.durationHours !== undefined ? t.durationHours : grp.durationHours,
              durationMinutes: t.durationMinutes !== undefined ? t.durationMinutes : grp.durationMinutes,
              streamDurationMinutes: t.streamDurationMinutes !== undefined ? t.streamDurationMinutes : grp.streamDurationMinutes,
              loopVideo: t.loopVideo !== undefined ? t.loopVideo : grp.loopVideo,
              videoId: t.videoId || grp.videoId || template.video_id || null,
              audioId: t.audioId || grp.audioId || template.audio_id || null,
              scheduleTime: finalSched,
              timeOnly: t.timeOnly,
              description: t.description !== undefined ? t.description : (grp.description !== undefined ? grp.description : (template.description || '')),
              privacyStatus: t.privacyStatus || grp.privacyStatus || template.privacy_status || 'unlisted',
              titleFolderId: t.titleFolderId !== undefined ? t.titleFolderId : (grp.titleFolderId !== undefined ? grp.titleFolderId : (template.title_folder_id || null)),
              tags: grp.tags || template.tags,
              groupIndex: gIdx,
              timeIndex: tIdx
            });
          }
        }
      }

      const slots = broadcastsToCreate;
      const schedules = broadcastsToCreate.map(b => b.scheduleTime);

      const hasRotatedTitles = Boolean(window.recreateNextTitles && window.recreateNextTitles.length > 0);

      console.log('[recreate] Template stream_key_folder_mapping:', template.stream_key_folder_mapping);
      console.log('[recreate] Slots count:', slots.length, 'Schedules count:', schedules.length);
      console.log('[recreate] Has rotated titles available:', hasRotatedTitles);

      // Validate collision before submit to prevent YouTube stream key errors
      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const grp = groups[gIdx];
        const times = grp.times || [];
        for (let tIdx = 1; tIdx < times.length; tIdx++) {
          const prevSlot = times[tIdx - 1];
          const curSlot = times[tIdx];
          const prevDurMins = getSlotDurationMinutes(gIdx, tIdx - 1);
          const prevStart = new Date(prevSlot.scheduleTime).getTime();
          const curStart = new Date(curSlot.scheduleTime).getTime();
          if (!isNaN(prevStart) && !isNaN(curStart) && curStart < prevStart + prevDurMins * 60 * 1000) {
            showToast(`Siaran #${gIdx + 1} memiliki jam yang bertabrakan (Jam ${tIdx + 1} bentrok dengan Jam ${tIdx}). Silakan klik "Rapikan Jeda" atau "Perbaiki".`, 'error');
            createBtn.innerHTML = originalText;
            createBtn.disabled = false;
            window._isRecreatingBroadcast = false;
            return;
          }
        }
      }

      if (schedules.length === 0 || schedules.length !== slots.length) {
        showToast('Mohon tentukan waktu siaran untuk semua slot jadwal', 'error');
        createBtn.innerHTML = originalText;
        createBtn.disabled = false;
        window._isRecreatingBroadcast = false;
        return;
      }

      // Account ID: directly use saved template account ID
      const accountId = template.account_id;
      if (!accountId) {
        showToast('Akun YouTube pada template tidak valid', 'error');
        return;
      }
      console.log('[recreate] Using saved template account ID:', accountId);

      // Fetch account stream IDs once, so we only reuse template streamId when still available
      const reusableStreamIds = await fetchStreamIdsForAccount(accountId);

      // Create broadcasts one by one for each slot
      const results = { total: slots.length, success: 0, failed: 0, errors: [] };
      const usedTitleIds = []; // Track used title IDs for incrementing use count

      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const schedule = schedules[i];
        const slotAccountId = slot.accountId || accountId;

        // Determine title - use rotated title if enabled (unless manually edited or rotation disabled for this slot)
        let finalTitle = slot.title || template.title;
        if (!slot.customTitle && slot.useTitleRotation !== false && hasRotatedTitles && window.recreateNextTitles[i]) {
          finalTitle = window.recreateNextTitles[i].title;
          usedTitleIds.push(window.recreateNextTitles[i].id);
          console.log(`[recreate] Slot ${i + 1} using rotated title: "${finalTitle}"`);
        }

        try {
          const formData = new FormData();
          formData.append('accountId', slotAccountId);
          formData.append('title', finalTitle);
          formData.append('description', slot.description !== undefined ? slot.description : (template.description || ''));
          formData.append('scheduledStartTime', schedule);
          formData.append('privacyStatus', slot.privacyStatus || template.privacy_status || 'unlisted');
          if (template.id) {
            formData.append('templateId', template.id);
          }
          formData.append('slotIndex', String(i));
          formData.append('originalTitle', slot.originalTitle || slot.title || '');
          const finalTitleFolderId = slot.titleFolderId !== undefined ? slot.titleFolderId : (template.title_folder_id || null);
          if (finalTitleFolderId) {
            formData.append('titleFolderId', finalTitleFolderId);
          }

          // IMPORTANT: Always enable auto-start when re-creating from template
          formData.append('enableAutoStart', 'true');
          formData.append('enableAutoStop', 'false');
          formData.append('unlistReplayOnEnd', 'true');

          // Durasi dan Loop Video diwariskan 100% otomatis dari slot/template
          let durationHours = slot.durationHours !== undefined ? parseInt(slot.durationHours, 10) : parseInt(template.duration_hours, 10);
          let durationMinutes = slot.durationMinutes !== undefined ? parseInt(slot.durationMinutes, 10) : parseInt(template.duration_minutes, 10);
          let totalSlotMinutes = parseInt(slot.streamDurationMinutes, 10) || parseInt(template.stream_duration_minutes, 10) || 0;

          if (totalSlotMinutes === 0 && (!isNaN(durationHours) || !isNaN(durationMinutes))) {
            totalSlotMinutes = ((parseInt(durationHours, 10) || 0) * 60) + (parseInt(durationMinutes, 10) || 0);
          }

          if ((isNaN(durationHours) || isNaN(durationMinutes)) && totalSlotMinutes > 0) {
            durationHours = Math.floor(totalSlotMinutes / 60);
            durationMinutes = totalSlotMinutes % 60;
          }

          const isLoop = (slot.loopVideo !== undefined)
            ? (slot.loopVideo !== false && slot.loopVideo !== 0 && slot.loopVideo !== '0')
            : (template.loop_video !== false && template.loop_video !== 0 && template.loop_video !== '0');

          formData.append('streamDurationHours', String(durationHours || 0));
          formData.append('streamDurationMinutes', String(durationMinutes || 0));
          formData.append('streamTotalMinutes', String(totalSlotMinutes || 0));
          formData.append('loopVideo', isLoop ? 'true' : 'false');

          // Pass streamKey directly so it is accurately preserved
          const inheritedStreamKey = slot.streamKey !== undefined ? slot.streamKey : (template.stream_key || '');
          if (inheritedStreamKey) {
            formData.append('streamKey', inheritedStreamKey);
          }

          const slotScheduleType = (patternVal === 'daily' || patternVal === 'weekly') ? patternVal : 'once';
          formData.append('scheduleType', slotScheduleType);

          if (slotScheduleType === 'daily' || slotScheduleType === 'weekly') {
            formData.append('recurringEnabled', 'true');
            formData.append('recurringPattern', slotScheduleType);
            let slotRecTime = slot.timeOnly;
            if (!slotRecTime && slot.scheduleTime && slot.scheduleTime.includes('T')) {
              slotRecTime = slot.scheduleTime.split('T')[1].slice(0, 5);
            }
            if (!slotRecTime && template.recurring_time) {
              const parsedT = String(template.recurring_time).split(/[\s,]+/).filter(t => /^[0-2]?[0-9]:[0-5][0-9]$/.test(t));
              slotRecTime = parsedT[i] || parsedT[0] || '13:00';
            }
            formData.append('recurringTime', slotRecTime || '13:00');
            if (slotScheduleType === 'weekly') {
              formData.append('scheduleDays', JSON.stringify(selectedWeeklyDays));
            }
          } else {
            formData.append('recurringEnabled', 'false');
          }

          const videoId = slot.videoId || template.video_id;
          if (videoId) {
            formData.append('videoId', String(videoId));
          }
          const audioId = slot.audioId || template.audio_id;
          if (audioId) {
            formData.append('audioId', String(audioId));
          }

          const tags = slot.tags || template.tags;
          if (tags && tags.length > 0) {
            formData.append('tags', typeof tags === 'string' ? tags : JSON.stringify(tags));
          }

          // Stream ID / Stream Key reuse: pass both candidateStreamId and candidateStreamKey
          const candidateStreamId = slot.streamId !== undefined ? slot.streamId : template.stream_id;
          const candidateStreamKey = slot.streamKey !== undefined ? slot.streamKey : (template.stream_key || '');

          if (candidateStreamId) {
            formData.append('streamId', candidateStreamId);
          }
          if (candidateStreamKey) {
            formData.append('streamKey', candidateStreamKey);
          }
          console.log('[recreate] Reusing stream credentials:', { streamId: candidateStreamId, streamKey: candidateStreamKey ? '***' : 'none' });

          // Determine thumbnail folder - priority:
          // 1. Slot-specific thumbnailFolder (jika diubah di Edit Full)
          // 2. Stream key folder mapping
          // 3. Template thumbnail_folder
          // 4. Default to root folder ('') for rotation
          let thumbnailFolder = '';

          if (slot.thumbnailFolder !== null && slot.thumbnailFolder !== undefined && slot.thumbnailFolder !== '__KEEP__') {
            thumbnailFolder = (slot.thumbnailFolder === '__ROOT__' ? '' : slot.thumbnailFolder);
          } else if (candidateStreamId && template.stream_key_folder_mapping && template.stream_key_folder_mapping[candidateStreamId] !== undefined) {
            thumbnailFolder = template.stream_key_folder_mapping[candidateStreamId];
          } else if (template.thumbnail_folder !== null && template.thumbnail_folder !== undefined) {
            thumbnailFolder = template.thumbnail_folder;
          }

          formData.append('thumbnailFolder', thumbnailFolder);

          const slotRotatedThumb = (window.recreateNextThumbnails && window.recreateNextThumbnails[i]) ? window.recreateNextThumbnails[i] : null;

          if (slot.pinnedThumbnail) {
            const actualPin = (typeof slot.pinnedThumbnail === 'string') ? slot.pinnedThumbnail : (slot.thumbnailPath || template.thumbnail_path);
            formData.append('thumbnailMode', 'pinned');
            formData.append('pinnedThumbnail', actualPin || '');
            if (actualPin) {
              formData.append('thumbnailPath', actualPin);
              formData.append('isCustomThumbnail', 'true');
            }
            console.log('[recreate] Forwarding custom/pinned thumbnail:', actualPin);
          } else if (slotRotatedThumb && slotRotatedThumb.path) {
            formData.append('thumbnailMode', 'rotation');
            formData.append('thumbnailIndex', String(slotRotatedThumb.currentIndex));
            formData.append('thumbnailPath', slotRotatedThumb.path);
            formData.append('isCustomThumbnail', 'true');
            console.log(`[recreate] Slot ${i + 1} using rotated thumbnail #${slotRotatedThumb.currentIndex + 1}: ${slotRotatedThumb.filename}`);
          } else if (slot.thumbnailPath && !thumbnailFolder) {
            formData.append('thumbnailPath', slot.thumbnailPath);
            console.log('[recreate] Forwarding fallback thumbnailPath:', slot.thumbnailPath);
          }

          const response = await fetch('/api/youtube/broadcasts', {
            method: 'POST',
            headers: {
              'X-CSRF-Token': getCsrfToken()
            },
            body: formData
          });

          const data = await response.json();

          if (data.success) {
            results.success++;
          } else {
            results.failed++;
            results.errors.push({ title: finalTitle, error: data.error });
          }
        } catch (err) {
          results.failed++;
          results.errors.push({ title: finalTitle, error: err.message });
        }
      }

      // If title rotation was used and broadcasts were created successfully, update use counts and rotation index
      if (results.success > 0 && usedTitleIds.length > 0) {
        try {
          // Increment use count for each used title
          for (const titleId of usedTitleIds) {
            await fetch(`/api/title-suggestions/${titleId}/use`, {
              method: 'POST',
              headers: { 'X-CSRF-Token': getCsrfToken() }
            });
          }

          // Update rotation index to the next position after all used titles (isolated per folder)
          const newRotationIndex = window.recreateFinalNextIndex || 0;
          const rotationFolderId = (window.recreateTitleRotationSettings && window.recreateTitleRotationSettings.folderId)
            || (template && template.title_folder_id)
            || null;

          await fetch('/api/title-rotation/update-index', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': getCsrfToken()
            },
            body: JSON.stringify({ newIndex: newRotationIndex, folderId: rotationFolderId })
          });

          console.log('[recreate] Updated user title rotation index to:', newRotationIndex);

          // Channel isolation: also update template title_index
          if (template && template.id) {
            try {
              const tmplUpdateBody = { titleIndex: newRotationIndex };
              if (!template.title_folder_id && window.recreateTitleRotationSettings && window.recreateTitleRotationSettings.folderId) {
                tmplUpdateBody.titleFolderId = window.recreateTitleRotationSettings.folderId;
              }
              await fetch(`/api/youtube/templates/${template.id}`, {
                method: 'PUT',
                headers: {
                  'Content-Type': 'application/json',
                  'X-CSRF-Token': getCsrfToken()
                },
                body: JSON.stringify(tmplUpdateBody)
              });
              console.log('[recreate] Updated template title_index to:', newRotationIndex);
            } catch (tmplErr) {
              console.warn('[recreate] Failed to update template title_index:', tmplErr);
            }
          }
        } catch (err) {
          console.error('[recreate] Failed to update title rotation:', err);
        }
      }

      // If thumbnail rotation was used and broadcasts were created successfully, update template thumbnail_index
      if (results.success > 0 && window.recreateFinalNextThumbnailIndex !== undefined) {
        try {
          const newThumbIndex = window.recreateFinalNextThumbnailIndex;
          if (template && template.id) {
            await fetch(`/api/youtube/templates/${template.id}`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': getCsrfToken()
              },
              body: JSON.stringify({ thumbnailIndex: newThumbIndex })
            });
            console.log('[recreate] Updated template thumbnail_index to:', newThumbIndex);
          }
        } catch (thumbRotErr) {
          console.warn('[recreate] Failed to update template thumbnail_index:', thumbRotErr);
        }
      }

      // If account was changed and broadcasts were created successfully, update template
      if (results.success > 0 && accountId !== template.account_id) {
        try {
          await fetch(`/api/youtube/templates/${template.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': getCsrfToken()
            },
            body: JSON.stringify({ accountId: accountId })
          });
          console.log('[recreate] Updated template with new account ID:', accountId);
        } catch (err) {
          console.error('[recreate] Failed to update template account:', err);
        }
      }

      // Save / Update recurring schedule for this template
      if (template && template.id) {
        const patternInput = document.getElementById('recreateRecurringPatternInput');
        const patternVal = patternInput ? patternInput.value : 'none';
        const isRecurring = (patternVal === 'daily' || patternVal === 'weekly');
        const pattern = isRecurring ? patternVal : 'daily';

        // Extract HH:MM times from slots or schedules
        const timeList = Array.from(new Set(
          slots.map(s => {
            if (s.timeOnly) return s.timeOnly;
            if (s.scheduleTime && s.scheduleTime.includes('T')) {
              return s.scheduleTime.split('T')[1].slice(0, 5);
            }
            return null;
          }).concat(schedules.map(sch => {
            const parts = sch.split('T');
            return parts.length > 1 ? parts[1].slice(0, 5) : null;
          })).filter(t => t && /^[0-2]?[0-9]:[0-5][0-9]$/.test(t))
        )).sort();

        const recurringTimeStr = timeList.length > 0 ? timeList.join(', ') : '13:00';

        let recurringDays = null;
        if (pattern === 'weekly') {
          const selectedDays = Array.from(document.querySelectorAll('input[name="recreateRecurringDays"]:checked'))
            .map(cb => cb.value.toLowerCase());
          recurringDays = selectedDays.length > 0 ? selectedDays : ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
        }

        try {
          const shuffleDailyVal = document.getElementById('recreateShuffleDailyInput')?.checked ? 1 : 0;
          await fetch(`/api/youtube/templates/${template.id}/recurring`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': getCsrfToken()
            },
            body: JSON.stringify({
              recurring_enabled: isRecurring,
              recurring_pattern: pattern,
              recurring_time: recurringTimeStr,
              recurring_days: recurringDays,
              shuffle_daily: shuffleDailyVal
            })
          });
          console.log('[recreate] Updated recurring configuration for template:', template.id, {
            recurring_enabled: isRecurring,
            recurring_pattern: pattern,
            recurring_time: recurringTimeStr,
            recurring_days: recurringDays
          });
        } catch (recErr) {
          console.error('[recreate] Error saving recurring configuration:', recErr);
        }
      }

      closeRecreateFromTemplateModal();

      // Show results
      if (results.failed === 0) {
        showToast(`Berhasil menjadwalkan ${results.success} siaran dari template!`);
      } else {
        const errorDetails = results.errors.map(e => e.error).filter(Boolean);
        const uniqueErrors = Array.from(new Set(errorDetails));
        const detailedMsg = uniqueErrors.length > 0 ? `: ${uniqueErrors.join(' | ')}` : '';
        showToast(`Gagal menjadwalkan siaran (${results.failed}/${results.total} gagal)${detailedMsg}`, 'error');
        console.error('Failed broadcasts:', results.errors);
      }

      if (typeof window.refreshStudioAndControlRoom === 'function') {
        window.refreshStudioAndControlRoom();
      } else {
        if (typeof window.loadStreams === 'function') window.loadStreams();
        if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
      }

    } catch (error) {
      console.error('Error:', error);
      showToast('An error occurred', 'error');
    } finally {
      window._isRecreatingBroadcast = false;
      createBtn.innerHTML = originalText;
      createBtn.disabled = false;
    }
  });
}

// ============================================
// RECURRING SCHEDULE MANAGEMENT
// ============================================

// Toggle recurring fields visibility
function toggleRecurringFields() {
  const enabled = document.getElementById('templateRecurringEnabled').checked;
  const container = document.getElementById('recurringFieldsContainer');

  if (enabled) {
    container.classList.remove('hidden');
    // Set default pattern to daily if none selected
    const dailyRadio = document.querySelector('input[name="recurringPattern"][value="daily"]');
    if (dailyRadio && !document.querySelector('input[name="recurringPattern"]:checked')) {
      dailyRadio.checked = true;
    }
  } else {
    container.classList.add('hidden');
  }
}

// Toggle days selection visibility based on pattern
function toggleDaysSelection() {
  const pattern = document.querySelector('input[name="recurringPattern"]:checked')?.value;
  const daysContainer = document.getElementById('recurringDaysContainer');

  if (pattern === 'weekly') {
    daysContainer.classList.remove('hidden');
  } else {
    daysContainer.classList.add('hidden');
    // Clear days selection when switching to daily
    document.querySelectorAll('input[name="recurringDays"]').forEach(cb => cb.checked = false);
  }
}

// Get recurring data from form
function getRecurringDataFromForm() {
  const enabled = document.getElementById('templateRecurringEnabled').checked;

  if (!enabled) {
    return {
      recurring_enabled: false,
      recurring_pattern: null,
      recurring_time: null,
      recurring_days: null
    };
  }

  const pattern = document.querySelector('input[name="recurringPattern"]:checked')?.value;
  const time = document.getElementById('templateRecurringTime').value;
  const days = pattern === 'weekly'
    ? Array.from(document.querySelectorAll('input[name="recurringDays"]:checked')).map(cb => cb.value)
    : null;

  return {
    recurring_enabled: true,
    recurring_pattern: pattern,
    recurring_time: time,
    recurring_days: days
  };
}

// Validate recurring configuration
function validateRecurringConfig() {
  const enabled = document.getElementById('templateRecurringEnabled').checked;

  if (!enabled) return true;

  const pattern = document.querySelector('input[name="recurringPattern"]:checked')?.value;
  const time = document.getElementById('templateRecurringTime').value;

  if (!pattern) {
    showToast('Please select a recurring pattern', 'error');
    return false;
  }

  if (!time) {
    showToast('Please set a recurring time', 'error');
    return false;
  }

  if (pattern === 'weekly') {
    const days = document.querySelectorAll('input[name="recurringDays"]:checked');
    if (days.length === 0) {
      document.getElementById('recurringDaysError').classList.remove('hidden');
      showToast('Please select at least one day for weekly schedule', 'error');
      return false;
    }
    document.getElementById('recurringDaysError').classList.add('hidden');
  }

  return true;
}

// Populate recurring fields in form (for editing)
function populateRecurringFields(template) {
  const enabledCheckbox = document.getElementById('templateRecurringEnabled');

  if (template.recurring_enabled) {
    enabledCheckbox.checked = true;
    toggleRecurringFields();

    // Set pattern
    const patternRadio = document.querySelector(`input[name="recurringPattern"][value="${template.recurring_pattern}"]`);
    if (patternRadio) {
      patternRadio.checked = true;
      toggleDaysSelection();
    }

    // Set time
    if (template.recurring_time) {
      document.getElementById('templateRecurringTime').value = template.recurring_time;
    }

    // Set days for weekly
    if (template.recurring_pattern === 'weekly' && template.recurring_days) {
      const days = Array.isArray(template.recurring_days) ? template.recurring_days : [];
      days.forEach(day => {
        const checkbox = document.querySelector(`input[name="recurringDays"][value="${day}"]`);
        if (checkbox) checkbox.checked = true;
      });
    }
  } else {
    enabledCheckbox.checked = false;
    toggleRecurringFields();
  }
}

// Reset recurring fields
function resetRecurringFields() {
  document.getElementById('templateRecurringEnabled').checked = false;
  document.getElementById('recurringFieldsContainer').classList.add('hidden');
  document.getElementById('recurringDaysContainer').classList.add('hidden');
  document.getElementById('templateRecurringTime').value = '';
  document.querySelectorAll('input[name="recurringPattern"]').forEach(r => r.checked = false);
  document.querySelectorAll('input[name="recurringDays"]').forEach(cb => cb.checked = false);
  document.getElementById('recurringDaysError').classList.add('hidden');
}

// Run template schedule now (manual trigger)
async function runTemplateNow(templateId, templateName) {
  if (!confirm(`Run schedule for "${templateName}" now?\n\nThis will create broadcast(s) immediately.`)) {
    return;
  }

  try {
    showToast('Running schedule...', 'info');

    const response = await fetch(`/api/youtube/templates/${templateId}/run-now`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Broadcast(s) created successfully!');
      setTimeout(() => { window.location.href = '/dashboard?tab=broadcasts'; }, 1500);
    } else {
      showToast(data.error || 'Failed to run schedule', 'error');
    }
  } catch (error) {
    console.error('Error running template:', error);
    showToast('Failed to run schedule: ' + error.message, 'error');
  }
}

// Toggle recurring for a template (quick toggle from list)
async function toggleTemplateRecurring(templateId, currentEnabled) {
  try {
    const response = await fetch(`/api/youtube/templates/${templateId}/recurring/toggle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ enabled: !currentEnabled })
    });

    const data = await response.json();

    if (data.success) {
      showToast(data.recurring_enabled ? 'Recurring enabled' : 'Recurring disabled');
      loadTemplates(); // Refresh list
    } else {
      showToast(data.error || 'Failed to toggle recurring', 'error');
    }
  } catch (error) {
    console.error('Error toggling recurring:', error);
    showToast('Failed to toggle recurring', 'error');
  }
}

// Format next run time for display
function formatNextRun(nextRunAt) {
  if (!nextRunAt) return 'Not scheduled';

  const date = new Date(nextRunAt);
  const now = new Date();
  const diffMs = date - now;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs < 0) return 'Overdue';
  if (diffHours < 24) {
    return `Today at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  if (diffDays === 1) {
    return `Tomorrow at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) +
    ` at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

// Format recurring pattern for display
function formatRecurringPattern(pattern, days, time) {
  if (pattern === 'daily') {
    return `Daily at ${time}`;
  }
  if (pattern === 'weekly' && days && days.length > 0) {
    const dayNames = {
      monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu',
      friday: 'Fri', saturday: 'Sat', sunday: 'Sun'
    };
    const dayList = days.map(d => dayNames[d] || d).join(', ');
    return `Weekly (${dayList}) at ${time}`;
  }
  return 'Unknown pattern';
}

// ============================================
// Template Export/Import Functions
// ============================================

// Store parsed import data
let importBackupData = null;

/**
 * Export templates to JSON file
 */
async function exportTemplates() {
  try {
    showToast('Exporting templates...', 'info');

    // Trigger download via API
    const response = await fetch('/api/youtube/templates/export', {
      method: 'GET',
      credentials: 'same-origin'
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Export failed');
    }

    // Get filename from Content-Disposition header or generate one
    const contentDisposition = response.headers.get('Content-Disposition');
    let filename = 'templates-backup.json';
    if (contentDisposition) {
      const match = contentDisposition.match(/filename="(.+)"/);
      if (match) filename = match[1];
    }

    // Create blob and download
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);

    showToast('Templates exported successfully', 'success');
  } catch (error) {
    console.error('Error exporting templates:', error);
    showToast(error.message || 'Failed to export templates', 'error');
  }
}

/**
 * Open import template modal
 */
function openImportTemplateModal() {
  // Reset state
  importBackupData = null;
  document.getElementById('importTemplateFile').value = '';
  document.getElementById('importFileName').classList.add('hidden');
  document.getElementById('importPreview').classList.add('hidden');
  document.getElementById('importError').classList.add('hidden');
  document.getElementById('importOptions').classList.add('hidden');
  document.getElementById('confirmImportBtn').disabled = true;
  document.getElementById('skipDuplicates').checked = true;

  const modal = document.getElementById('importTemplateModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }
}

/**
 * Close import template modal
 */
function closeImportTemplateModal() {
  const modal = document.getElementById('importTemplateModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  importBackupData = null;
}

/**
 * Preview import file and validate
 */
function previewImportFile(input) {
  const file = input.files[0];
  if (!file) return;

  // Show filename
  document.getElementById('importFileName').textContent = file.name;
  document.getElementById('importFileName').classList.remove('hidden');

  // Hide previous states
  document.getElementById('importPreview').classList.add('hidden');
  document.getElementById('importError').classList.add('hidden');
  document.getElementById('importOptions').classList.add('hidden');
  document.getElementById('confirmImportBtn').disabled = true;

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = JSON.parse(e.target.result);

      // Validate format
      if (!data.metadata || !Array.isArray(data.templates)) {
        showImportError('Invalid backup format: missing metadata or templates array');
        return;
      }

      // Store data for import
      importBackupData = data;

      // Show preview
      document.getElementById('importTemplateCount').textContent = data.templates.length;
      document.getElementById('importExportDate').textContent = data.metadata.exportDate
        ? new Date(data.metadata.exportDate).toLocaleString()
        : 'Unknown';

      document.getElementById('importPreview').classList.remove('hidden');
      document.getElementById('importOptions').classList.remove('hidden');
      document.getElementById('confirmImportBtn').disabled = false;

    } catch (parseError) {
      showImportError('Invalid JSON file: ' + parseError.message);
    }
  };

  reader.onerror = function () {
    showImportError('Failed to read file');
  };

  reader.readAsText(file);
}

/**
 * Show import error message
 */
function showImportError(message) {
  document.getElementById('importErrorMessage').textContent = message;
  document.getElementById('importError').classList.remove('hidden');
  document.getElementById('confirmImportBtn').disabled = true;
  importBackupData = null;
}

/**
 * Confirm and execute import
 */
async function confirmImportTemplates() {
  if (!importBackupData) {
    showToast('No valid file selected', 'error');
    return;
  }

  const confirmBtn = document.getElementById('confirmImportBtn');
  const originalText = confirmBtn.innerHTML;

  try {
    // Show loading state
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Importing...';

    const skipDuplicates = document.getElementById('skipDuplicates').checked;

    // Create form data
    const formData = new FormData();
    const blob = new Blob([JSON.stringify(importBackupData)], { type: 'application/json' });
    formData.append('file', blob, 'import.json');
    formData.append('skipDuplicates', skipDuplicates);

    const response = await fetch('/api/youtube/templates/import', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Import failed');
    }

    // Close import modal
    closeImportTemplateModal();

    // Show results
    showImportResults(result.results);

    // Refresh template list
    loadTemplates();

  } catch (error) {
    console.error('Error importing templates:', error);
    showToast(error.message || 'Failed to import templates', 'error');
  } finally {
    confirmBtn.disabled = false;
    confirmBtn.innerHTML = originalText;
  }
}

/**
 * Show import results modal
 */
function showImportResults(results) {
  document.getElementById('importedCount').textContent = results.imported || 0;
  document.getElementById('skippedCount').textContent = results.skipped || 0;

  const errorsList = document.getElementById('importErrorsList');
  const errorsContent = document.getElementById('importErrorsContent');

  if (results.errors && results.errors.length > 0) {
    errorsContent.innerHTML = results.errors.map(err =>
      `<p class="text-yellow-400">${escapeHtml(err)}</p>`
    ).join('');
    errorsList.classList.remove('hidden');
  } else {
    errorsList.classList.add('hidden');
  }

  const modal = document.getElementById('importResultModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }

  // Show toast based on results
  if (results.imported > 0) {
    showToast(`Successfully imported ${results.imported} template(s)`, 'success');
  } else if (results.skipped > 0) {
    showToast('No templates imported (all skipped)', 'warning');
  }
}

/**
 * Close import result modal
 */
function closeImportResultModal() {
  document.getElementById('importResultModal').classList.add('hidden');
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ============================================
// Thumbnail Upload for Edit Broadcast
// ============================================

// Global variable to store selected thumbnail file for edit modal
// This MUST be declared at global scope so it persists across function calls
window.editThumbnailFile = null;

/**
 * Preview thumbnail before upload in edit modal
 * Called when user selects a file via the file input
 */
function previewEditThumbnail(input) {
  console.log('[previewEditThumbnail] Called, input:', input);
  console.log('[previewEditThumbnail] Files:', input.files);

  const file = input.files[0];
  if (!file) {
    console.log('[previewEditThumbnail] No file selected');
    return;
  }

  console.log('[previewEditThumbnail] File selected:', file.name, file.type, file.size);

  // Validate file type
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg'];
  if (!allowedTypes.includes(file.type)) {
    showToast('Only JPG and PNG files are allowed', 'error');
    input.value = '';
    return;
  }

  // Validate file size (max 2MB)
  if (file.size > 2 * 1024 * 1024) {
    showToast('File too large. Maximum size is 2MB', 'error');
    input.value = '';
    return;
  }

  // Store file in global variable
  window.editThumbnailFile = file;
  console.log('[previewEditThumbnail] File stored in window.editThumbnailFile:', window.editThumbnailFile.name);

  // Show preview
  const reader = new FileReader();
  reader.onload = function (e) {
    const preview = document.getElementById('editThumbnailPreview');
    if (preview) {
      preview.innerHTML = `<img src="${e.target.result}" class="w-full h-full object-cover">`;
      console.log('[previewEditThumbnail] Preview updated');
    }
  };
  reader.readAsDataURL(file);

  showToast('Thumbnail selected. Click "Update Broadcast" to save.', 'info');
}

/**
 * Upload thumbnail for broadcast to YouTube AND save to local gallery
 * @param {string} broadcastId - The broadcast/video ID
 * @param {string} accountId - The YouTube account ID
 * @returns {Promise<boolean>} - True if successful, false otherwise
 */
async function uploadEditThumbnail(broadcastId, accountId) {
  console.log('[uploadEditThumbnail] Called with broadcastId:', broadcastId, 'accountId:', accountId);
  console.log('[uploadEditThumbnail] window.editThumbnailFile:', window.editThumbnailFile);

  if (!window.editThumbnailFile) {
    console.log('[uploadEditThumbnail] No file to upload, returning true');
    return true; // No file to upload
  }

  try {
    console.log('[uploadEditThumbnail] Creating FormData...');
    const formData = new FormData();
    formData.append('thumbnail', window.editThumbnailFile);
    formData.append('accountId', accountId);

    console.log('[uploadEditThumbnail] Sending request to /api/youtube/broadcasts/' + broadcastId + '/thumbnail');

    const response = await fetch(`/api/youtube/broadcasts/${broadcastId}/thumbnail`, {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken(),
        'Accept': 'application/json'
      },
      body: formData
    });

    console.log('[uploadEditThumbnail] Response status:', response.status);

    const data = await response.json();
    console.log('[uploadEditThumbnail] Response data:', data);

    if (!data.success) {
      console.error('[uploadEditThumbnail] Upload failed:', data.error);
      return false;
    }

    // Save to local gallery for history (only if not already from history)
    if (!window.editThumbnailFromHistory) {
      console.log('[uploadEditThumbnail] Saving to local gallery...');
      await saveToThumbnailHistory(window.editThumbnailFile);
    } else {
      console.log('[uploadEditThumbnail] Thumbnail from history, skipping gallery save');
    }

    console.log('[uploadEditThumbnail] Upload successful!');
    return true;
  } catch (error) {
    console.error('[uploadEditThumbnail] Error:', error);
    return false;
  }
}

/**
 * Save thumbnail to local gallery for history
 */
async function saveToThumbnailHistory(file) {
  try {
    const formData = new FormData();
    formData.append('thumbnail', file);

    const response = await fetch('/api/thumbnails', {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      },
      body: formData
    });

    const data = await response.json();
    if (data.success) {
      console.log('[saveToThumbnailHistory] Saved to gallery');
      // Refresh history
      loadEditThumbnailHistory();
    }
  } catch (error) {
    console.error('[saveToThumbnailHistory] Error:', error);
  }
}

// Current edit thumbnail folder state
let currentEditThumbnailFolder = null;

/**
 * Load thumbnail folders for edit modal dropdown
 * Returns the first folder name if available
 */
async function loadEditThumbnailFolders() {
  const select = document.getElementById('editThumbnailFolderSelect');
  if (!select) return null;

  try {
    const response = await fetch('/api/thumbnail-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Clear dropdown - NO ROOT option
    select.innerHTML = '';

    if (data.success && data.folders && data.folders.length > 0) {
      // Add all folders
      data.folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.name;
        option.textContent = folder.name;
        select.appendChild(option);
      });

      // Return first folder name as default
      return data.folders[0].name;
    }

    return null;
  } catch (error) {
    console.error('[loadEditThumbnailFolders] Error:', error);
    return null;
  }
}

/**
 * Load thumbnails for edit modal from selected folder
 */
async function loadEditThumbnailFolder(folderName = null) {
  // Use the exact value passed - don't convert empty string to null
  // Empty string means root folder, null means no folder selected
  currentEditThumbnailFolder = folderName !== null && folderName !== undefined ? folderName : null;

  console.log('[loadEditThumbnailFolder] Setting currentEditThumbnailFolder to:', currentEditThumbnailFolder === '' ? '(root)' : currentEditThumbnailFolder);

  // Auto-bind folder to stream key (automatic binding)
  autoBindEditFolderToStreamKey(folderName);

  const gallery = document.getElementById('editThumbnailGallery');
  const loading = document.getElementById('editThumbnailGalleryLoading');
  const empty = document.getElementById('editThumbnailGalleryEmpty');
  const countEl = document.getElementById('editThumbnailCount');

  if (!gallery) return;

  gallery.innerHTML = '';
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');

  // Get stream key thumbnail index for "NEXT" indicator
  // First try editStreamKeySelect, then fallback to window.editBroadcastStreamId
  const streamKeySelect = document.getElementById('editStreamKeySelect');
  let streamKeyId = streamKeySelect ? streamKeySelect.value : null;
  if (!streamKeyId && window.editBroadcastStreamId) {
    streamKeyId = window.editBroadcastStreamId;
    console.log('[loadEditThumbnailFolder] Using stream ID from broadcast:', streamKeyId);
  }

  // Get GLOBAL thumbnail index for this folder (shared across all stream keys)
  let nextThumbnailIndex = 0;
  const globalIndexData = await getGlobalThumbnailIndexFromServer(folderName);
  nextThumbnailIndex = globalIndexData.thumbnailIndex || 0;
  console.log('[loadEditThumbnailFolder] GLOBAL thumbnail index for folder "' + (folderName || 'root') + '":', nextThumbnailIndex);

  // If no global index found, try to get from broadcast settings
  // This handles cases where stream_key_folder_mapping doesn't exist yet
  if (nextThumbnailIndex === 0 && window.editSavedThumbnailIndex !== undefined && window.editSavedThumbnailIndex !== null) {
    // NEXT should be after SAVED, so add 1 to saved index
    nextThumbnailIndex = window.editSavedThumbnailIndex + 1;
    console.log('[loadEditThumbnailFolder] Using saved thumbnail index + 1:', nextThumbnailIndex);
  }

  try {
    let url = '/api/thumbnails';
    if (folderName) {
      url += `?folder=${encodeURIComponent(folderName)}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Update count
    if (countEl) {
      countEl.textContent = `(${data.count || 0})`;
    }

    if (data.success && data.thumbnails && data.thumbnails.length > 0) {
      const pinnedPath = document.getElementById('editPinnedThumbnail')?.value || '';
      const totalThumbnails = data.thumbnails.length;

      // Calculate actual next index (wrap around if needed)
      const actualNextIndex = nextThumbnailIndex % totalThumbnails;

      // Get saved thumbnail info
      const savedIndex = window.editSavedThumbnailIndex || 0;
      const savedPath = window.editSavedThumbnailPath || null;

      data.thumbnails.forEach((thumb, index) => {
        const isPinned = pinnedPath && thumb.path === pinnedPath;
        // Check if this is the saved thumbnail (by path or by index)
        const isSaved = (savedPath && thumb.path === savedPath) || (!savedPath && index === savedIndex);
        // Check if this is the NEXT thumbnail to be used
        const isNext = !isPinned && index === actualNextIndex;

        const div = document.createElement('div');
        div.className = `edit-thumbnail-item aspect-video bg-dark-700 rounded cursor-pointer overflow-hidden border-2 ${isPinned ? 'border-green-500 ring-2 ring-green-500/50' : (isSaved ? 'border-primary ring-2 ring-primary/50' : (isNext ? 'border-yellow-500 ring-2 ring-yellow-500/50' : 'border-transparent'))} hover:border-primary transition-colors relative group`;
        div.dataset.path = thumb.path;
        div.dataset.url = thumb.url;
        div.dataset.index = index;
        div.innerHTML = `
          <img src="${thumb.url}" class="w-full h-full object-cover" alt="Thumbnail">
          <div class="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors"></div>
          <div class="absolute top-0.5 left-0.5 w-4 h-4 bg-dark-800/80 rounded-full flex items-center justify-center text-[9px] text-gray-300 font-medium">${index + 1}</div>
          ${isPinned ? '<div class="absolute top-0.5 left-5 px-1 py-0.5 bg-green-500/90 rounded text-[8px] text-white font-medium flex items-center gap-0.5"><i class="ti ti-pin-filled text-[7px]"></i>PIN</div>' : ''}
          ${isSaved && !isPinned ? '<div class="absolute top-0.5 left-5 px-1 py-0.5 bg-primary/90 rounded text-[8px] text-white font-medium">SAVED</div>' : ''}
          ${isNext && !isSaved && !isPinned ? '<div class="absolute top-0.5 left-5 px-1 py-0.5 bg-yellow-500/90 rounded text-[8px] text-white font-medium">NEXT</div>' : ''}
          <button type="button" onclick="event.stopPropagation(); pinEditThumbnail('${escapeJsString(thumb.path)}')" 
            class="absolute top-0.5 right-5 w-4 h-4 ${isPinned ? 'bg-green-500' : 'bg-yellow-500/90 hover:bg-yellow-500'} rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
            title="${isPinned ? 'Thumbnail di-pin' : 'Pin thumbnail ini'}">
            <i class="ti ti-pin${isPinned ? '-filled' : ''} text-white text-[8px]"></i>
          </button>
          <button type="button" onclick="event.stopPropagation(); deleteEditThumbnail('${escapeJsString(thumb.filename)}', '${escapeJsString(thumb.folder || '')}')" 
            class="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500/90 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
            title="Delete thumbnail">
            <i class="ti ti-x text-white text-[8px]"></i>
          </button>
        `;
        div.onclick = () => selectEditThumbnailFromGallery(thumb.url, thumb.path, div);
        gallery.appendChild(div);
      });

      if (empty) empty.classList.add('hidden');
    } else {
      if (empty) empty.classList.remove('hidden');
    }
  } catch (error) {
    console.error('[loadEditThumbnailFolder] Error:', error);
    if (empty) empty.classList.remove('hidden');
  } finally {
    if (loading) loading.classList.add('hidden');
  }
}

/**
 * Load thumbnails for edit modal and auto-select saved thumbnail
 * @param {string} folderName - Folder name (null for root)
 * @param {number} savedIndex - Saved thumbnail index (0-based)
 * @param {string} savedPath - Saved thumbnail path
 */
async function loadEditThumbnailFolderWithSelection(folderName = null, savedIndex = 0, savedPath = null) {
  // Use the exact value passed - don't convert empty string to null
  currentEditThumbnailFolder = folderName !== null && folderName !== undefined ? folderName : null;

  console.log('[loadEditThumbnailFolderWithSelection] Loading folder:', currentEditThumbnailFolder === '' ? '(root)' : currentEditThumbnailFolder, 'savedIndex:', savedIndex, 'savedPath:', savedPath);

  // Auto-bind folder to stream key (automatic binding)
  autoBindEditFolderToStreamKey(folderName);

  const gallery = document.getElementById('editThumbnailGallery');
  const loading = document.getElementById('editThumbnailGalleryLoading');
  const empty = document.getElementById('editThumbnailGalleryEmpty');
  const countEl = document.getElementById('editThumbnailCount');

  if (!gallery) return;

  gallery.innerHTML = '';
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');

  // Get stream key thumbnail index for "NEXT" indicator
  // First try editStreamKeySelect, then fallback to window.editBroadcastStreamId
  const streamKeySelect = document.getElementById('editStreamKeySelect');
  let streamKeyId = streamKeySelect ? streamKeySelect.value : null;
  if (!streamKeyId && window.editBroadcastStreamId) {
    streamKeyId = window.editBroadcastStreamId;
    console.log('[loadEditThumbnailFolderWithSelection] Using stream ID from broadcast:', streamKeyId);
  }

  // Get GLOBAL thumbnail index for this folder (shared across all stream keys)
  let nextThumbnailIndex = 0;
  const globalIndexData = await getGlobalThumbnailIndexFromServer(folderName);
  nextThumbnailIndex = globalIndexData.thumbnailIndex || 0;
  console.log('[loadEditThumbnailFolderWithSelection] GLOBAL thumbnail index for folder "' + (folderName || 'root') + '":', nextThumbnailIndex);

  // If no global index found, NEXT should be after SAVED
  // savedIndex is the index of the currently saved thumbnail (0-based)
  if (nextThumbnailIndex === 0 && savedIndex > 0) {
    // NEXT should be after SAVED, so add 1 to saved index
    nextThumbnailIndex = savedIndex + 1;
    console.log('[loadEditThumbnailFolderWithSelection] Using saved index + 1 for NEXT:', nextThumbnailIndex);
  }

  try {
    let url = '/api/thumbnails';
    if (folderName) {
      url += `?folder=${encodeURIComponent(folderName)}`;
    }

    const response = await fetch(url, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    // Update count
    if (countEl) {
      countEl.textContent = `(${data.count || 0})`;
    }

    if (data.success && data.thumbnails && data.thumbnails.length > 0) {
      const pinnedPath = document.getElementById('editPinnedThumbnail')?.value || '';
      const totalThumbnails = data.thumbnails.length;

      // Calculate actual next index (wrap around if needed)
      const actualNextIndex = nextThumbnailIndex % totalThumbnails;

      // Find the saved thumbnail - first try by path, then by index
      let selectedElement = null;
      let selectedThumb = null;

      data.thumbnails.forEach((thumb, index) => {
        const isPinned = pinnedPath && thumb.path === pinnedPath;
        // Check if this is the saved thumbnail (by path or by index)
        const isSaved = (savedPath && thumb.path === savedPath) || (!savedPath && index === savedIndex);
        // Check if this is the NEXT thumbnail to be used
        const isNext = !isPinned && index === actualNextIndex;

        const div = document.createElement('div');
        div.className = `edit-thumbnail-item aspect-video bg-dark-700 rounded cursor-pointer overflow-hidden border-2 ${isPinned ? 'border-green-500 ring-2 ring-green-500/50' : (isSaved ? 'border-primary ring-2 ring-primary/50' : (isNext ? 'border-yellow-500 ring-2 ring-yellow-500/50' : 'border-transparent'))} hover:border-primary transition-colors relative group`;
        div.dataset.path = thumb.path;
        div.dataset.url = thumb.url;
        div.dataset.index = index;
        div.innerHTML = `
          <img src="${thumb.url}" class="w-full h-full object-cover" alt="Thumbnail">
          <div class="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors"></div>
          <div class="absolute top-0.5 left-0.5 w-4 h-4 bg-dark-800/80 rounded-full flex items-center justify-center text-[9px] text-gray-300 font-medium">${index + 1}</div>
          ${isPinned ? '<div class="absolute top-0.5 left-5 px-1 py-0.5 bg-green-500/90 rounded text-[8px] text-white font-medium flex items-center gap-0.5"><i class="ti ti-pin-filled text-[7px]"></i>PIN</div>' : ''}
          ${isSaved && !isPinned ? '<div class="absolute top-0.5 left-5 px-1 py-0.5 bg-primary/90 rounded text-[8px] text-white font-medium">SAVED</div>' : ''}
          ${isNext && !isSaved && !isPinned ? '<div class="absolute top-0.5 left-5 px-1 py-0.5 bg-yellow-500/90 rounded text-[8px] text-white font-medium">NEXT</div>' : ''}
          <button type="button" onclick="event.stopPropagation(); pinEditThumbnail('${escapeJsString(thumb.path)}')" 
            class="absolute top-0.5 right-5 w-4 h-4 ${isPinned ? 'bg-green-500' : 'bg-yellow-500/90 hover:bg-yellow-500'} rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
            title="${isPinned ? 'Thumbnail di-pin' : 'Pin thumbnail ini'}">
            <i class="ti ti-pin${isPinned ? '-filled' : ''} text-white text-[8px]"></i>
          </button>
          <button type="button" onclick="event.stopPropagation(); deleteEditThumbnail('${escapeJsString(thumb.filename)}', '${escapeJsString(thumb.folder || '')}')" 
            class="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500/90 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
            title="Delete thumbnail">
            <i class="ti ti-x text-white text-[8px]"></i>
          </button>
        `;
        div.onclick = () => selectEditThumbnailFromGalleryWithIndex(thumb.url, thumb.path, div, index);
        gallery.appendChild(div);

        // Track the saved thumbnail element
        if (isSaved && !selectedElement) {
          selectedElement = div;
          selectedThumb = thumb;
        }
      });

      // Auto-select the saved thumbnail and update preview
      if (selectedElement && selectedThumb) {
        console.log('[loadEditThumbnailFolderWithSelection] Auto-selecting saved thumbnail:', selectedThumb.path, 'index:', savedIndex);

        // Update preview with saved thumbnail
        const preview = document.getElementById('editThumbnailPreview');
        if (preview) {
          preview.innerHTML = `<img src="${selectedThumb.url}" class="w-full h-full object-cover">`;
        }

        // Store the selected thumbnail index
        window.editSelectedThumbnailIndex = savedIndex;
        window.editSelectedThumbnailPath = selectedThumb.path;

        // Scroll to the selected thumbnail
        selectedElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }

      if (empty) empty.classList.add('hidden');
    } else {
      if (empty) empty.classList.remove('hidden');
    }
  } catch (error) {
    console.error('[loadEditThumbnailFolderWithSelection] Error:', error);
    if (empty) empty.classList.remove('hidden');
  } finally {
    if (loading) loading.classList.add('hidden');
  }
}

/**
 * Select thumbnail from gallery in edit modal and track index
 */
function selectEditThumbnailFromGalleryWithIndex(url, path, element, index) {
  // Store the selected thumbnail index and path
  window.editSelectedThumbnailIndex = index;
  window.editSelectedThumbnailPath = path;

  console.log('[selectEditThumbnailFromGalleryWithIndex] Selected thumbnail index:', index, 'path:', path);

  // Call the original function
  selectEditThumbnailFromGallery(url, path, element);
}

/**
 * Auto-bind folder to stream key for edit modal when folder is selected
 */
function autoBindEditFolderToStreamKey(folderName) {
  const streamKeySelect = document.getElementById('editStreamKeySelect');
  const mappingInput = document.getElementById('editStreamKeyFolderMapping');

  if (!streamKeySelect || !mappingInput || !streamKeySelect.value) return;

  // Create or update mapping
  let mapping = {};
  try {
    mapping = JSON.parse(mappingInput.value || '{}');
  } catch (e) {
    mapping = {};
  }

  // Map current stream key to current folder (empty string for root)
  mapping[streamKeySelect.value] = folderName || '';
  mappingInput.value = JSON.stringify(mapping);

  // Save to server database for persistence across sessions
  saveStreamKeyFolderMappingToServer(streamKeySelect.value, folderName || '');
}

/**
 * Select thumbnail from gallery in edit modal
 */
function selectEditThumbnailFromGallery(url, path, element) {
  // Check if pinned mode is active
  const pinnedMode = document.querySelector('input[name="editThumbnailMode"][value="pinned"]');
  const isPinnedMode = pinnedMode && pinnedMode.checked;

  // Get the index from element dataset
  const index = element ? parseInt(element.dataset.index || '0') : 0;

  // Store the selected thumbnail index and path
  window.editSelectedThumbnailIndex = index;
  window.editSelectedThumbnailPath = path;

  console.log('[selectEditThumbnailFromGallery] Selected thumbnail index:', index, 'path:', path);

  // Update preview
  const preview = document.getElementById('editThumbnailPreview');
  if (preview) {
    const indicator = document.getElementById('editPinnedThumbnailIndicator');
    preview.innerHTML = `<img src="${url}" class="w-full h-full object-cover">`;
    // Re-add indicator if it exists
    if (indicator) {
      preview.appendChild(indicator);
    }
  }

  // Highlight selected
  document.querySelectorAll('.edit-thumbnail-item').forEach(item => {
    item.classList.remove('border-primary', 'border-green-500', 'ring-2', 'ring-primary/50');
    item.classList.add('border-transparent');
  });
  if (element) {
    element.classList.remove('border-transparent');
    if (isPinnedMode) {
      element.classList.add('border-green-500', 'ring-2', 'ring-green-500/50');
      // Pin the thumbnail
      pinEditThumbnail(path);
    } else {
      element.classList.add('border-primary', 'ring-2', 'ring-primary/50');
    }
  }

  // Load the image as file for upload
  fetch(url)
    .then(res => res.blob())
    .then(blob => {
      const file = new File([blob], 'thumbnail.jpg', { type: blob.type });
      window.editThumbnailFile = file;
      window.editThumbnailFromHistory = true; // Mark as from gallery, no need to save again
      showToast('Thumbnail dipilih', 'info');
    })
    .catch(err => {
      console.error('Error loading thumbnail:', err);
      showToast('Gagal memuat thumbnail', 'error');
    });
}

/**
 * Update edit thumbnail mode (sequential/pinned)
 */
function updateEditThumbnailMode(mode) {
  const pinnedInput = document.getElementById('editPinnedThumbnail');
  const indicator = document.getElementById('editPinnedThumbnailIndicator');

  if (mode === 'sequential') {
    // Clear pinned thumbnail when switching to sequential
    if (pinnedInput && pinnedInput.value) {
      pinnedInput.value = '';
    }
    if (indicator) {
      indicator.classList.add('hidden');
    }
    loadEditThumbnailFolder(currentEditThumbnailFolder);
  } else if (mode === 'pinned') {
    // Pinned mode: if a thumbnail was already selected, pin it immediately!
    const targetPath = window.editSavedThumbnailPath || window.editSelectedThumbnailPath;
    if (targetPath) {
      pinEditThumbnail(targetPath);
    } else {
      showToast('Pilih thumbnail di sebelah kanan untuk di-pin', 'info');
    }
  }
}

/**
 * Handle edit stream key change - auto-select bound folder if exists
 */
async function onEditStreamKeyChange(streamKeyId) {
  const mappingInput = document.getElementById('editStreamKeyFolderMapping');
  const folderSelect = document.getElementById('editThumbnailFolderSelect');

  if (!folderSelect) return;

  // First check form mapping
  let boundFolder = undefined;
  if (mappingInput) {
    try {
      const mapping = JSON.parse(mappingInput.value || '{}');
      if (mapping[streamKeyId] !== undefined) {
        boundFolder = mapping[streamKeyId];
      }
    } catch (e) {
      // Ignore parse error
    }
  }

  // If not found in form, check server database
  if (boundFolder === undefined) {
    boundFolder = await getStreamKeyFolderMappingFromServer(streamKeyId);
  }

  // If found, auto-select the bound folder and reload thumbnails with NEXT indicator
  if (boundFolder !== undefined) {
    console.log(`[onEditStreamKeyChange] Stream key ${streamKeyId} bound to folder: ${boundFolder || 'root'}`);
    folderSelect.value = boundFolder;
    // Pass the exact value - empty string for root, folder name for folder
    // Use loadEditThumbnailFolderWithSelection to show NEXT indicator
    const savedIndex = window.editSavedThumbnailIndex || 0;
    const savedPath = window.editSavedThumbnailPath || null;
    await loadEditThumbnailFolderWithSelection(boundFolder, savedIndex, savedPath);
    showToast(`Folder "${boundFolder || 'Root'}" otomatis dipilih`);
  } else {
    // No bound folder, but still reload to update NEXT indicator for new stream key
    const savedIndex = window.editSavedThumbnailIndex || 0;
    const savedPath = window.editSavedThumbnailPath || null;
    await loadEditThumbnailFolderWithSelection(currentEditThumbnailFolder, savedIndex, savedPath);
  }
}

/**
 * Pin thumbnail in edit modal
 */
function pinEditThumbnail(path) {
  const pinnedInput = document.getElementById('editPinnedThumbnail');
  const indicator = document.getElementById('editPinnedThumbnailIndicator');
  const modeRadio = document.querySelector('input[name="editThumbnailMode"][value="pinned"]');

  // Toggle off if already pinned
  if (pinnedInput && pinnedInput.value === path) {
    unpinEditThumbnail();
    return;
  }

  if (pinnedInput) {
    pinnedInput.value = path;
  }

  if (indicator) {
    indicator.classList.remove('hidden');
  }

  if (modeRadio) {
    modeRadio.checked = true;
  }

  window.editSavedThumbnailPath = path;
  window.editSelectedThumbnailPath = path;

  // Update preview image
  const preview = document.getElementById('editThumbnailPreview');
  if (preview) {
    preview.innerHTML = `<img src="${path}" class="w-full h-full object-cover">`;
    if (indicator) {
      preview.appendChild(indicator);
    }
  }

  // Pre-load image as File for upload
  fetch(path)
    .then(res => res.blob())
    .then(blob => {
      window.editThumbnailFile = new File([blob], 'pinned_thumbnail.jpg', { type: blob.type });
      window.editThumbnailFromHistory = true;
    })
    .catch(err => console.warn('[pinEditThumbnail] Fetch blob error:', err));

  // Refresh gallery to show pinned state with proper styling
  loadEditThumbnailFolder(currentEditThumbnailFolder);

  showToast('Thumbnail di-pin', 'success');
}

/**
 * Unpin thumbnail in edit modal
 */
function unpinEditThumbnail() {
  const pinnedInput = document.getElementById('editPinnedThumbnail');
  const indicator = document.getElementById('editPinnedThumbnailIndicator');
  const modeRadio = document.querySelector('input[name="editThumbnailMode"][value="sequential"]');

  if (pinnedInput) {
    pinnedInput.value = '';
  }

  if (indicator) {
    indicator.classList.add('hidden');
  }

  if (modeRadio) {
    modeRadio.checked = true;
  }

  // Update gallery to remove pinned state
  document.querySelectorAll('.edit-thumbnail-item').forEach(item => {
    item.classList.remove('border-green-500');
  });

  loadEditThumbnailFolder(currentEditThumbnailFolder);

  showToast('Pin thumbnail dihapus');
}

/**
 * Delete thumbnail from edit modal gallery
 */
async function deleteEditThumbnail(filename, folder) {
  if (!confirm(`Delete thumbnail "${filename}"?`)) {
    return;
  }

  try {
    let url = `/api/thumbnails/${encodeURIComponent(filename)}`;
    if (folder) {
      url += `?folder=${encodeURIComponent(folder)}`;
    }

    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Thumbnail deleted');
      // Refresh gallery
      loadEditThumbnailFolder(currentEditThumbnailFolder);
    } else {
      showToast(data.error || 'Failed to delete thumbnail', 'error');
    }
  } catch (error) {
    console.error('[deleteEditThumbnail] Error:', error);
    showToast('Failed to delete thumbnail', 'error');
  }
}

/**
 * Load thumbnail history for edit modal (max 10) - DEPRECATED, kept for backward compatibility
 */
async function loadEditThumbnailHistory() {
  // Now redirects to folder-based loading
  await loadEditThumbnailFolders();
  await loadEditThumbnailFolder(null); // Load root folder
}

// ============================================
// Title Manager Functions
// ============================================

let titleSuggestions = [];
let titleFolders = [];
let titleManagerContext = 'edit'; // 'edit' or 'create'
let selectedTitleFolderId = null;
let selectedFolderColor = '#8B5CF6';
let titleAutoRotationEnabled = false;
let titleRotationFolderId = null;

/**
 * Open Title Manager Modal
 */
async function openTitleManagerModal(context = 'edit') {
  titleManagerContext = context;
  const modal = document.getElementById('titleManagerModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.style.display = 'block';
  }

  // Load folders first, then rotation settings (which depends on folders)
  await loadTitleFolders();
  await loadTitleRotationSettings();
  loadTitleSuggestions();
  updateTitleManagerTargetIndicator();
}

/**
 * Close Title Manager Modal
 */
function closeTitleManagerModal() {
  const modal = document.getElementById('titleManagerModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}

// ============================================
// Title Auto Rotation Functions
// ============================================

/**
 * Load title rotation settings from server
 */
async function loadTitleRotationSettings(explicitFolderId) {
  try {
    let url = '/api/title-rotation/settings';
    if (explicitFolderId !== undefined) {
      url += `?folderId=${encodeURIComponent(explicitFolderId || 'all')}`;
    }
    const response = await fetch(url, {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();

    if (data.success) {
      titleAutoRotationEnabled = data.enabled || false;
      titleRotationFolderId = data.folderId || null;
      window.currentTitleRotationIndex = data.currentIndex || 0;

      // Sync folder list cache if per-folder
      if (titleRotationFolderId) {
        const f = titleFolders.find(folder => folder.id === titleRotationFolderId);
        if (f) {
          f.rotation_enabled = titleAutoRotationEnabled ? 1 : 0;
          f.current_index = window.currentTitleRotationIndex;
        }
      }

      // Update UI
      const toggle = document.getElementById('titleAutoRotationEnabled');
      if (toggle) toggle.checked = titleAutoRotationEnabled;

      const folderSection = document.getElementById('titleRotationFolderSection');
      const statusSection = document.getElementById('titleRotationStatus');

      if (titleAutoRotationEnabled) {
        if (folderSection) folderSection.classList.remove('hidden');
        if (statusSection) statusSection.classList.remove('hidden');

        // Populate folder dropdown
        populateTitleRotationFolderDropdown();

        // Load next title preview
        loadNextRotationTitle();
      } else {
        if (folderSection) folderSection.classList.add('hidden');
        if (statusSection) statusSection.classList.add('hidden');
      }

      // Re-render title list to show current rotation position
      if (titleSuggestions.length > 0) {
        renderTitleManagerList();
      }
    }
  } catch (error) {
    console.error('Error loading title rotation settings:', error);
  }
}

/**
 * Toggle title auto rotation
 */
async function toggleTitleAutoRotation(enabled) {
  titleAutoRotationEnabled = enabled;

  const folderSection = document.getElementById('titleRotationFolderSection');
  const statusSection = document.getElementById('titleRotationStatus');

  if (enabled) {
    if (folderSection) folderSection.classList.remove('hidden');
    if (statusSection) statusSection.classList.remove('hidden');
    populateTitleRotationFolderDropdown();
    loadNextRotationTitle();

    // Auto-expand title list when rotation is enabled
    if (!titleListVisible) {
      toggleTitleList();
    }
  } else {
    if (folderSection) folderSection.classList.add('hidden');
    if (statusSection) statusSection.classList.add('hidden');
  }

  // Re-render title list to show/hide rotation indicator
  if (titleSuggestions.length > 0) {
    renderTitleManagerList();
  }

  // Update cached folder state and re-render folder list badge
  if (titleRotationFolderId) {
    const f = titleFolders.find(folder => folder.id === titleRotationFolderId);
    if (f) f.rotation_enabled = enabled ? 1 : 0;
    renderTitleFolderList();
  }

  // Save to server
  try {
    await fetch('/api/title-rotation/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        enabled: enabled,
        folderId: titleRotationFolderId
      })
    });

    showToast(enabled ? 'Auto rotation diaktifkan' : 'Auto rotation dinonaktifkan');
  } catch (error) {
    console.error('Error saving title rotation settings:', error);
    showToast('Gagal menyimpan pengaturan', 'error');
  }
}

/**
 * Update indicator of currently active target folder in Title Manager
 */
function updateTitleManagerTargetIndicator() {
  const indicator = document.getElementById('titleTargetIndicator');
  if (!indicator) return;
  if (selectedTitleFolderId === 'unassigned') {
    indicator.textContent = '📂 Tanpa Folder';
  } else if (selectedTitleFolderId) {
    const f = titleFolders.find(folder => folder.id === selectedTitleFolderId);
    indicator.textContent = f ? `📁 ${f.name}` : '📁 Folder Terpilih';
  } else {
    indicator.textContent = '🌐 Semua Judul';
  }
}

/**
 * Populate title rotation folder dropdown
 */
function populateTitleRotationFolderDropdown() {
  const select = document.getElementById('titleRotationFolderSelect');
  if (!select) return;

  // Clear dropdown
  select.innerHTML = '';

  // Option for rotating across all titles
  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = '🌐 Semua Judul (Semua Folder)';
  if (!titleRotationFolderId) {
    allOption.selected = true;
  }
  select.appendChild(allOption);

  // Add folders
  titleFolders.forEach(folder => {
    const option = document.createElement('option');
    option.value = folder.id;
    option.textContent = `📂 ${folder.name} (${folder.title_count || 0} judul)`;
    if (folder.id === titleRotationFolderId) {
      option.selected = true;
    }
    select.appendChild(option);
  });
}

/**
 * Save title rotation settings to server
 */
async function saveTitleRotationSettings() {
  try {
    await fetch('/api/title-rotation/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        enabled: titleAutoRotationEnabled,
        folderId: titleRotationFolderId
      })
    });
  } catch (error) {
    console.error('Error saving title rotation settings:', error);
  }
}

/**
 * Handle title rotation folder change
 */
async function onTitleRotationFolderChange(folderId) {
  titleRotationFolderId = folderId || null;

  // Also sync selectedTitleFolderId so the list shows the rotation folder
  selectedTitleFolderId = folderId || null;

  // Save selected folderId without overwriting target folder's saved rotation_enabled
  try {
    await fetch('/api/title-rotation/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ folderId: titleRotationFolderId })
    });
  } catch (error) {
    console.error('Error saving title rotation folder:', error);
  }

  // Load isolated rotation state (enabled + currentIndex) for the chosen folder
  await loadTitleRotationSettings(titleRotationFolderId || 'all');

  // Update folder list UI to show selected folder
  renderTitleFolderList();

  // Reload titles for this folder
  await loadTitleSuggestions();

  // Reload next title preview
  loadNextRotationTitle();
}

/**
 * Load next rotation title preview
 */
async function loadNextRotationTitle() {
  try {
    let url = '/api/title-rotation/next';
    if (titleRotationFolderId) {
      url += `?folderId=${encodeURIComponent(titleRotationFolderId)}`;
    }

    const response = await fetch(url, {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();

    const titleEl = document.getElementById('nextRotationTitle');
    const positionEl = document.getElementById('rotationPosition');

    if (data.success && data.title) {
      if (titleEl) {
        if (data.isPinned) {
          titleEl.innerHTML = `<span class="text-green-400">📌 ${escapeHtml(data.title.title)}</span>`;
          titleEl.title = `Pinned: ${data.title.title}`;
        } else {
          titleEl.textContent = data.title.title;
          titleEl.title = data.title.title; // Full title on hover
        }
      }
      if (positionEl) {
        if (data.isPinned) {
          positionEl.innerHTML = '<span class="text-green-400">Pinned</span>';
        } else {
          positionEl.textContent = `${data.currentPosition}/${data.totalCount}`;
        }
      }
    } else {
      if (titleEl) titleEl.textContent = 'Tidak ada judul';
      if (positionEl) positionEl.textContent = '0/0';
    }
  } catch (error) {
    console.error('Error loading next rotation title:', error);
  }
}

// ============================================
// Title Folder Functions
// ============================================

/**
 * Load title folders
 */
async function loadTitleFolders() {
  try {
    const response = await fetch('/api/title-folders', {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();
    if (data.success) {
      titleFolders = data.folders || [];
      renderTitleFolderList();

      // Also update rotation folder dropdown if visible
      if (titleAutoRotationEnabled) {
        populateTitleRotationFolderDropdown();
      }
    }
  } catch (error) {
    console.error('Error loading folders:', error);
  }
}

/**
 * Render folder list with active states and 'Semua Judul' / 'Tanpa Folder' options
 */
function renderTitleFolderList() {
  const container = document.getElementById('titleFolderList');
  if (!container) return;

  const isAllSelected = !selectedTitleFolderId || selectedTitleFolderId === 'all';
  const isUnassignedSelected = selectedTitleFolderId === 'unassigned';

  let html = `
    <div class="flex items-center justify-between py-1 px-2 rounded cursor-pointer transition-all ${isAllSelected ? 'bg-primary/20 border border-primary/40 text-primary font-medium' : 'text-gray-300 hover:bg-dark-700/50'}" onclick="selectTitleFolder(null)">
      <div class="flex items-center gap-2 flex-1 min-w-0">
        <span>🌐</span>
        <span class="text-xs truncate">Semua Judul</span>
      </div>
      ${isAllSelected ? '<span class="text-[10px] text-primary bg-primary/20 px-1.5 py-0.5 rounded font-medium">Aktif</span>' : ''}
    </div>
  `;

  titleFolders.forEach(f => {
    const isSelected = selectedTitleFolderId === f.id;
    const rotOn = f.rotation_enabled !== 0;
    const totalCount = f.title_count || 0;
    const pos = totalCount > 0 ? ((f.current_index || 0) % totalCount) + 1 : 0;
    const rotBadge = `<span class="text-[10px] px-1.5 py-0.5 rounded font-medium ${rotOn ? 'bg-green-500/20 text-green-400' : 'bg-gray-700/60 text-gray-400'}" title="Status rotasi folder ini">${rotOn ? `ON · ${pos}/${totalCount}` : 'OFF'}</span>`;
    html += `
      <div class="flex items-center justify-between py-1 px-2 rounded mt-1 transition-all ${isSelected ? 'bg-primary/20 border border-primary/40 text-white font-medium' : 'text-gray-300 hover:bg-dark-700/50'}">
        <div class="flex items-center gap-2 flex-1 min-w-0 cursor-pointer" onclick="selectTitleFolder('${escapeJsString(f.id)}')">
          <span style="color: ${f.color}">📁</span>
          <span class="text-xs truncate">${escapeHtml(f.name)}</span>
          <span class="text-[10px] text-gray-400">(${totalCount})</span>
        </div>
        <div class="flex items-center gap-1">
          ${rotBadge}
          ${isSelected ? '<span class="text-[10px] text-primary bg-primary/20 px-1.5 py-0.5 rounded font-medium">Aktif</span>' : ''}
          <button type="button" onclick="event.stopPropagation();openEditFolderModal('${escapeJsString(f.id)}','${escapeJsString(f.name)}','${f.color}')"
            class="px-1.5 py-0.5 text-xs text-yellow-400 hover:bg-yellow-500/20 rounded" title="Edit folder">✎</button>
          <button type="button" onclick="event.stopPropagation();deleteTitleFolder('${escapeJsString(f.id)}')"
            class="px-1.5 py-0.5 text-xs text-red-400 hover:bg-red-500/20 rounded" title="Hapus folder">✕</button>
        </div>
      </div>
    `;
  });

  html += `
    <div class="flex items-center justify-between py-1 px-2 rounded mt-1 cursor-pointer transition-all ${isUnassignedSelected ? 'bg-primary/20 border border-primary/40 text-primary font-medium' : 'text-gray-400 hover:bg-dark-700/50'}" onclick="selectTitleFolder('unassigned')">
      <div class="flex items-center gap-2 flex-1 min-w-0">
        <span>📂</span>
        <span class="text-xs truncate">Tanpa Folder</span>
      </div>
      ${isUnassignedSelected ? '<span class="text-[10px] text-primary bg-primary/20 px-1.5 py-0.5 rounded font-medium">Aktif</span>' : ''}
    </div>
  `;

  container.innerHTML = html;
  updateTitleManagerTargetIndicator();
}

/**
 * Select folder filter
 */
async function selectTitleFolder(folderId) {
  selectedTitleFolderId = (folderId && folderId !== 'all') ? folderId : null;

  // Bind rotation folder strictly to the selected folder (or null for Semua Judul / Tanpa Folder)
  if (selectedTitleFolderId && selectedTitleFolderId !== 'unassigned') {
    titleRotationFolderId = selectedTitleFolderId;
  } else {
    titleRotationFolderId = null;
  }

  const rotationSelect = document.getElementById('titleRotationFolderSelect');
  if (rotationSelect) {
    rotationSelect.value = titleRotationFolderId || '';
  }

  // Persist selected folderId without overwriting that folder's saved rotation_enabled
  try {
    await fetch('/api/title-rotation/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ folderId: titleRotationFolderId })
    });
  } catch (e) {
    console.warn('Error syncing rotation folder selection:', e);
  }

  await loadTitleRotationSettings(titleRotationFolderId || 'all');
  renderTitleFolderList();
  await loadTitleSuggestions();
  loadNextRotationTitle();
}

/**
 * Open create title folder modal
 */
function openCreateTitleFolderModal() {
  console.log('[TITLE FOLDER] openCreateTitleFolderModal called');

  const modal = document.getElementById('titleFolderModal');
  if (!modal) {
    console.error('[TITLE FOLDER] Modal titleFolderModal not found!');
    showToast('Error: Modal tidak ditemukan', 'error');
    return;
  }

  const titleEl = document.getElementById('folderModalTitle');
  const idEl = document.getElementById('editFolderId');
  const nameEl = document.getElementById('folderNameInput');

  if (!titleEl || !idEl || !nameEl) {
    console.error('[TITLE FOLDER] Missing elements:', { titleEl: !!titleEl, idEl: !!idEl, nameEl: !!nameEl });
    showToast('Error: Element tidak ditemukan', 'error');
    return;
  }

  titleEl.textContent = 'Buat Folder Baru';
  idEl.value = '';
  nameEl.value = '';
  selectFolderColor('#8B5CF6');

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  modal.style.display = 'flex';

  setTimeout(() => {
    nameEl.focus();
  }, 100);
}

function openEditFolderModal(id, name, color) {
  const modal = document.getElementById('titleFolderModal');
  if (!modal) return;

  document.getElementById('folderModalTitle').textContent = 'Edit Folder';
  document.getElementById('editFolderId').value = id;
  document.getElementById('folderNameInput').value = name;
  selectFolderColor(color);

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  modal.style.display = 'flex';

  setTimeout(() => {
    document.getElementById('folderNameInput').focus();
  }, 100);
}

function closeFolderModal() {
  const modal = document.getElementById('titleFolderModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    modal.style.display = 'none';
  }
}

/**
 * Select folder color
 */
function selectFolderColor(color) {
  selectedFolderColor = color;
  document.querySelectorAll('.folder-color-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.color === color);
    btn.classList.toggle('ring-2', btn.dataset.color === color);
    btn.classList.toggle('ring-white', btn.dataset.color === color);
  });
}

/**
 * Save folder (create or update)
 */
async function saveFolder() {
  console.log('[TITLE FOLDER] saveFolder called');

  const id = document.getElementById('editFolderId').value;
  const name = document.getElementById('folderNameInput').value.trim();
  const csrfToken = getCsrfToken();

  console.log('[TITLE FOLDER] Saving folder:', { id, name, color: selectedFolderColor });
  console.log('[TITLE FOLDER] CSRF Token:', csrfToken ? 'present (' + csrfToken.substring(0, 10) + '...)' : 'MISSING');

  if (!name) {
    showToast('Masukkan nama folder', 'error');
    return;
  }

  if (!csrfToken) {
    showToast('Session expired. Please refresh the page.', 'error');
    return;
  }

  try {
    const url = id ? `/api/title-folders/${id}` : '/api/title-folders';
    const method = id ? 'PUT' : 'POST';

    console.log('[TITLE FOLDER] Sending request to:', url, 'method:', method);

    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: JSON.stringify({ name, color: selectedFolderColor })
    });

    console.log('[TITLE FOLDER] Response status:', response.status);

    // Check if response is JSON
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      console.error('[TITLE FOLDER] Non-JSON response:', contentType);
      const text = await response.text();
      console.error('[TITLE FOLDER] Response text:', text.substring(0, 200));
      showToast('Server error. Please refresh the page and try again.', 'error');
      return;
    }

    const data = await response.json();
    console.log('[TITLE FOLDER] Response:', data);

    if (data.success) {
      showToast(id ? 'Folder diupdate' : 'Folder dibuat');
      closeFolderModal();
      if (!id && data.folder?.id) {
        selectedTitleFolderId = data.folder.id;
        if (titleAutoRotationEnabled) {
          titleRotationFolderId = data.folder.id;
          const rotationSelect = document.getElementById('titleRotationFolderSelect');
          if (rotationSelect) rotationSelect.value = data.folder.id;
          saveTitleRotationSettings();
        }
      }
      await loadTitleFolders();
      loadTitleSuggestions();
      updateTitleManagerTargetIndicator();
    } else {
      showToast(data.error || 'Gagal menyimpan folder', 'error');
    }
  } catch (error) {
    console.error('[TITLE FOLDER] Error saving folder:', error);
    showToast('Gagal menyimpan folder', 'error');
  }
}

/**
 * Delete title folder
 */
async function deleteTitleFolder(id) {
  if (!confirm('Hapus folder ini? Judul di dalamnya tidak akan dihapus.')) return;

  try {
    const response = await fetch(`/api/title-folders/${id}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });

    const data = await response.json();
    if (data.success) {
      showToast('Folder dihapus');
      if (selectedTitleFolderId === id) {
        selectedTitleFolderId = null;
      }
      loadTitleFolders();
      loadTitleSuggestions();
    } else {
      showToast(data.error || 'Gagal menghapus folder', 'error');
    }
  } catch (error) {
    console.error('Error deleting folder:', error);
    showToast('Gagal menghapus folder', 'error');
  }
}

/**
 * Move title to folder
 */
async function moveTitleToFolder(titleId, folderId) {
  try {
    const response = await fetch(`/api/title-suggestions/${titleId}/move`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ folderId })
    });

    const data = await response.json();
    if (data.success) {
      showToast('Judul dipindahkan');
      loadTitleFolders();
      loadTitleSuggestions();
    } else {
      showToast(data.error || 'Gagal memindahkan judul', 'error');
    }
  } catch (error) {
    console.error('Error moving title:', error);
    showToast('Gagal memindahkan judul', 'error');
  }
}

/**
 * Load title suggestions from API
 */
async function loadTitleSuggestions() {
  const listEl = document.getElementById('titleManagerList');
  listEl.innerHTML = '<div class="text-center py-3 text-gray-500 text-sm"><i class="ti ti-loader animate-spin"></i></div>';

  try {
    let url = '/api/title-suggestions';
    if (selectedTitleFolderId) {
      url += `?folderId=${encodeURIComponent(selectedTitleFolderId)}`;
    }

    const response = await fetch(url, {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });

    const data = await response.json();

    if (data.success) {
      titleSuggestions = data.titles || [];
      document.getElementById('titleCount').textContent = `(${titleSuggestions.length})`;
      renderTitleManagerList();
    } else {
      listEl.innerHTML = '<div class="text-center py-3 text-red-400 text-sm">Gagal memuat</div>';
    }
  } catch (error) {
    console.error('Error loading titles:', error);
    listEl.innerHTML = '<div class="text-center py-3 text-red-400 text-sm">Gagal memuat</div>';
  }
}

let titleListVisible = true;

/**
 * Toggle title list visibility
 */
function toggleTitleList() {
  titleListVisible = !titleListVisible;
  const listEl = document.getElementById('titleManagerList');
  const icon = document.getElementById('titleToggleIcon');

  if (titleListVisible) {
    listEl.classList.remove('hidden');
    icon.textContent = '▼';
  } else {
    listEl.classList.add('hidden');
    icon.textContent = '▶';
  }
}

/**
 * Render title manager list
 */
function renderTitleManagerList() {
  const listEl = document.getElementById('titleManagerList');

  if (titleSuggestions.length === 0) {
    listEl.innerHTML = `<div class="text-center py-3 text-gray-500 text-sm">Belum ada judul</div>`;
    return;
  }

  // Get current rotation index to highlight (wrap around if needed)
  const currentRotationIndex = (window.currentTitleRotationIndex || 0) % titleSuggestions.length;

  listEl.innerHTML = titleSuggestions.map((title, index) => {
    const isPinned = title.is_pinned === 1;
    const folder = titleFolders.find(f => f.id === title.folder_id);
    const isCurrentRotation = titleAutoRotationEnabled && index === currentRotationIndex && !isPinned;
    const isNextIndicator = titleAutoRotationEnabled && isCurrentRotation;

    return `
    <div class="flex items-center gap-2 py-1.5 border-b border-gray-700/30 last:border-0 ${isCurrentRotation ? 'bg-primary/10 rounded px-1 -mx-1' : ''}">
      <button type="button" onclick="setTitleRotationStart(${index})" 
        class="text-xs ${isCurrentRotation ? 'text-primary font-bold' : (isPinned ? 'text-green-400' : 'text-gray-600')} w-5 text-center hover:text-primary cursor-pointer" 
        title="${titleAutoRotationEnabled ? 'Klik untuk set sebagai posisi awal rotasi' : 'Aktifkan Auto Rotation untuk mengatur posisi'}">
        ${isPinned ? '📌' : index + 1}
      </button>
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1">
          <button type="button" onclick="selectTitle('${escapeJsString(title.id)}', '${escapeJsString(title.title)}')"
            class="text-left text-sm ${isCurrentRotation ? 'text-primary font-medium' : 'text-gray-200'} hover:text-primary truncate">
            ${escapeHtml(title.title)}
          </button>
          ${isNextIndicator ? '<span class="px-1.5 py-0.5 bg-primary/20 text-primary text-[9px] rounded font-medium flex-shrink-0">NEXT</span>' : ''}
        </div>
        ${folder ? `<span class="text-xs" style="color: ${folder.color}">${escapeHtml(folder.name)}</span>` : ''}
      </div>
      <span class="text-xs text-gray-600">${title.use_count || 0}x</span>
      <button type="button" onclick="showTitleMoveMenu(event, '${escapeJsString(title.id)}')" class="px-1.5 py-0.5 text-xs text-blue-400 hover:bg-blue-500/20 rounded" title="Pindah ke folder">📁</button>
      <button type="button" onclick="toggleTitlePin('${escapeJsString(title.id)}', ${isPinned ? 'false' : 'true'})" class="px-1.5 py-0.5 text-xs ${isPinned ? 'text-green-400' : 'text-gray-500'} hover:bg-green-500/20 rounded" title="${isPinned ? 'Lepas pin' : 'Pin judul ini'}">${isPinned ? '📌' : '📍'}</button>
      <button type="button" onclick="deleteTitleSuggestion('${escapeJsString(title.id)}')" class="px-1.5 py-0.5 text-xs text-red-400 hover:bg-red-500/20 rounded" title="Hapus">✕</button>
    </div>
  `;
  }).join('');
}

/**
 * Set title rotation start position
 */
async function setTitleRotationStart(index) {
  try {
    const activeFolderId = titleRotationFolderId || (selectedTitleFolderId && selectedTitleFolderId !== 'unassigned' ? selectedTitleFolderId : null);

    // Save the new rotation index (per-folder if a folder is selected)
    await fetch('/api/title-rotation/update-index', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ newIndex: index, folderId: activeFolderId })
    });

    // Update local state
    window.currentTitleRotationIndex = index;
    if (activeFolderId) {
      const f = titleFolders.find(folder => folder.id === activeFolderId);
      if (f) f.current_index = index;
      renderTitleFolderList();
    }

    // Re-render list to show new position
    renderTitleManagerList();

    // Update rotation preview
    loadNextRotationTitle();

    showToast(`Rotasi dimulai dari posisi ${index + 1}`);
  } catch (error) {
    console.error('Error setting rotation start:', error);
    showToast('Gagal mengatur posisi awal', 'error');
  }
}

/**
 * Reset title rotation to position 1
 */
async function resetTitleRotation() {
  await setTitleRotationStart(0);
}

/**
 * Show move menu at cursor position
 */
function showTitleMoveMenu(event, titleId) {
  event.stopPropagation();

  // Remove existing menu
  const existingMenu = document.getElementById('titleMoveDropdown');
  if (existingMenu) existingMenu.remove();

  const title = titleSuggestions.find(t => t.id === titleId);

  const menu = document.createElement('div');
  menu.id = 'titleMoveDropdown';
  menu.className = 'fixed bg-dark-700 border border-gray-600 rounded-lg shadow-xl z-[100] py-1 min-w-[120px]';
  menu.style.left = `${event.clientX}px`;
  menu.style.top = `${event.clientY}px`;

  let menuHtml = `
    <button onclick="moveTitleToFolder('${titleId}', null);closeTitleDropdown()" 
      class="w-full text-left px-3 py-1.5 text-xs hover:bg-dark-600 ${!title?.folder_id ? 'text-primary' : 'text-gray-300'}">
      <i class="ti ti-list mr-1"></i> Tanpa Folder
    </button>
  `;

  titleFolders.forEach(f => {
    menuHtml += `
      <button onclick="moveTitleToFolder('${titleId}', '${f.id}');closeTitleDropdown()" 
        class="w-full text-left px-3 py-1.5 text-xs hover:bg-dark-600 ${title?.folder_id === f.id ? 'text-primary' : 'text-gray-300'}">
        <i class="ti ti-folder mr-1" style="color: ${f.color}"></i> ${escapeHtml(f.name)}
      </button>
    `;
  });

  menu.innerHTML = menuHtml;
  document.body.appendChild(menu);

  // Close on click outside
  setTimeout(() => {
    document.addEventListener('click', closeTitleDropdown, { once: true });
  }, 10);
}

function closeTitleDropdown() {
  const menu = document.getElementById('titleMoveDropdown');
  if (menu) menu.remove();
}

/**
 * Add new title suggestion
 */
async function addNewTitle() {
  const input = document.getElementById('newTitleInput');
  if (!input) {
    showToast('Error: Input tidak ditemukan', 'error');
    return;
  }

  const title = input.value.trim();
  const csrfToken = getCsrfToken();

  let targetFolderId = (selectedTitleFolderId && selectedTitleFolderId !== 'unassigned') ? selectedTitleFolderId : null;
  if (!targetFolderId && titleAutoRotationEnabled && titleRotationFolderId) {
    targetFolderId = titleRotationFolderId;
  }

  if (!title) {
    showToast('Masukkan judul', 'error');
    return;
  }

  if (!csrfToken) {
    showToast('Session expired. Please refresh the page.', 'error');
    return;
  }

  try {
    const response = await fetch('/api/title-suggestions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken
      },
      body: JSON.stringify({
        title,
        folderId: targetFolderId || null
      })
    });

    const data = await response.json();
    if (data.success) {
      input.value = '';
      showToast('Judul ditambahkan');
      await loadTitleFolders();
      loadTitleSuggestions();
      if (titleAutoRotationEnabled) loadNextRotationTitle();
    } else {
      showToast(data.error || 'Gagal menambahkan judul', 'error');
    }
  } catch (error) {
    console.error('[ADD TITLE] Error adding title:', error);
    showToast('Gagal menambahkan judul', 'error');
  }
}

/**
 * Resolve target folder for title actions.
 */
function getTitleManagerTargetFolderId() {
  if (selectedTitleFolderId === 'unassigned') return null;
  if (selectedTitleFolderId && selectedTitleFolderId !== 'all') return selectedTitleFolderId;
  if (titleAutoRotationEnabled && titleRotationFolderId) return titleRotationFolderId;
  return null;
}

/**
 * Resolve the active stream key/channel from the modal that opened Title Manager.
 */
function getTitleManagerStreamKeyId() {
  if (titleManagerContext === 'edit') {
    const editStreamKeySelect = document.getElementById('editStreamKeySelect');
    return editStreamKeySelect?.value || window.editBroadcastStreamId || null;
  }

  const streamKeySelect = document.getElementById('streamKeySelect');
  return streamKeySelect?.value || null;
}

/**
 * Open .txt picker for bulk title import.
 */
function openTitleTxtImportPicker() {
  const input = document.getElementById('titleTxtImportInput');
  if (!input) {
    showToast('Input import tidak ditemukan', 'error');
    return;
  }

  input.value = '';
  input.click();
}

/**
 * Import title suggestions from a .txt file. Each non-empty line becomes one title.
 */
function importTitleTxtFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const maxFileSize = 512 * 1024;
  if (file.size > maxFileSize) {
    showToast('File terlalu besar. Maksimal 512 KB.', 'error');
    event.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = async () => {
    const rawText = String(reader.result || '').replace(/^\uFEFF/, '');
    const titles = rawText
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);

    if (titles.length === 0) {
      showToast('File .txt tidak berisi judul', 'error');
      event.target.value = '';
      return;
    }

    if (titles.length > 1000) {
      showToast('Maksimal 1000 judul per import', 'error');
      event.target.value = '';
      return;
    }

    const targetFolderId = getTitleManagerTargetFolderId();

    try {
      const response = await fetch('/api/title-suggestions/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify({
          titles,
          folderId: targetFolderId
        })
      });

      const data = await response.json();

      if (data.success) {
        showToast(`Import selesai: ${data.imported || 0} judul berhasil dimasukkan (${data.skipped || 0} dilewati)`);
        await loadTitleFolders();
        loadTitleSuggestions();
        if (titleAutoRotationEnabled) loadNextRotationTitle();
      } else {
        showToast(data.error || 'Gagal import judul', 'error');
      }
    } catch (error) {
      console.error('Error importing titles:', error);
      showToast('Gagal import judul', 'error');
    } finally {
      event.target.value = '';
    }
  };

  reader.onerror = () => {
    showToast('Gagal membaca file .txt', 'error');
    event.target.value = '';
  };

  reader.readAsText(file);
}

/**
 * Delete every title in the currently selected folder, unassigned, or all scope.
 */
async function deleteAllTitlesInCurrentScope() {
  if (titleSuggestions.length === 0) {
    showToast('Tidak ada judul untuk dihapus', 'info');
    return;
  }

  let scope = 'all';
  let folderId = null;
  let targetLabel = 'semua judul';

  if (selectedTitleFolderId === 'unassigned') {
    scope = 'unassigned';
    folderId = 'unassigned';
    targetLabel = 'judul tanpa folder';
  } else if (selectedTitleFolderId) {
    scope = 'folder';
    folderId = selectedTitleFolderId;
    const selectedFolder = titleFolders.find(f => f.id === selectedTitleFolderId);
    targetLabel = selectedFolder ? `judul di folder "${selectedFolder.name}"` : 'judul di folder ini';
  }

  const count = titleSuggestions.length;
  if (!confirm(`Hapus semua ${count} ${targetLabel}? Tindakan ini tidak bisa dibatalkan.`)) {
    return;
  }

  try {
    const response = await fetch('/api/title-suggestions/bulk-delete', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({
        scope,
        folderId,
        deleteAll: scope === 'all'
      })
    });

    const data = await response.json();

    if (data.success) {
      showToast(`${data.deleted || 0} judul berhasil dihapus`);
      await loadTitleFolders();
      loadTitleSuggestions();
      if (titleAutoRotationEnabled) loadNextRotationTitle();
    } else {
      showToast(data.error || 'Gagal menghapus judul', 'error');
    }
  } catch (error) {
    console.error('Error deleting titles by scope:', error);
    showToast('Gagal menghapus judul', 'error');
  }
}

/**
 * Toggle pin status for a title
 */
async function toggleTitlePin(id, shouldPin) {
  try {
    const response = await fetch(`/api/title-suggestions/${id}/pin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ isPinned: shouldPin })
    });

    const data = await response.json();

    if (data.success) {
      showToast(shouldPin ? 'Judul di-pin' : 'Pin dilepas');
      loadTitleSuggestions();
    } else {
      showToast(data.error || 'Gagal mengubah status pin', 'error');
    }
  } catch (error) {
    console.error('Error toggling pin:', error);
    showToast('Gagal mengubah status pin', 'error');
  }
}

/**
 * Select title from manager
 */
async function selectTitle(id, title) {
  // Set title in the appropriate input
  const inputId = titleManagerContext === 'edit' ? 'editBroadcastTitle' : 'broadcastTitle';
  const input = document.getElementById(inputId);
  if (input) {
    input.value = title;
  }

  // Sync selected title folder if available
  try {
    const item = (typeof titleSuggestions !== 'undefined' && Array.isArray(titleSuggestions)) ? titleSuggestions.find(t => String(t.id) === String(id)) : null;
    const folderId = (item && item.folder_id) ? item.folder_id : (typeof currentTitleFolderId !== 'undefined' ? currentTitleFolderId : '');
    const folderSelect = titleManagerContext === 'edit' ? document.getElementById('editBroadcastTitleFolder') : document.getElementById('broadcastTitleFolder');
    if (folderSelect && folderId !== undefined && folderId !== null) {
      folderSelect.value = String(folderId);
    }
  } catch (tfErr) { }

  // Increment use count
  try {
    await fetch(`/api/title-suggestions/${id}/use`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
  } catch (error) {
    console.error('Error incrementing use count:', error);
  }

  // If auto rotation is enabled, move NEXT indicator to the next title (isolated per folder)
  if (titleAutoRotationEnabled) {
    // Find the index of the selected title
    const selectedIndex = titleSuggestions.findIndex(t => t.id === id);

    if (selectedIndex !== -1) {
      // Calculate next index (wrap around to 0 if at end)
      const nextIndex = (selectedIndex + 1) % titleSuggestions.length;
      const selectedItem = titleSuggestions[selectedIndex];
      const activeFolderId = titleRotationFolderId || (selectedItem && selectedItem.folder_id) || (selectedTitleFolderId && selectedTitleFolderId !== 'unassigned' ? selectedTitleFolderId : null);

      // Update rotation index to next position
      try {
        await fetch('/api/title-rotation/update-index', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': getCsrfToken()
          },
          body: JSON.stringify({ newIndex: nextIndex, folderId: activeFolderId })
        });

        // Update local state
        window.currentTitleRotationIndex = nextIndex;
        if (activeFolderId) {
          const f = titleFolders.find(folder => folder.id === activeFolderId);
          if (f) f.current_index = nextIndex;
          renderTitleFolderList();
        }

        // Update rotation preview
        loadNextRotationTitle();
      } catch (error) {
        console.error('Error updating rotation index:', error);
      }
    }
  }

  closeTitleManagerModal();
  showToast('Judul dipilih');
}

/**
 * Delete title suggestion
 */
async function deleteTitleSuggestion(id) {
  if (!confirm('Hapus judul ini?')) return;

  try {
    const response = await fetch(`/api/title-suggestions/${id}`, {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });

    const data = await response.json();

    if (data.success) {
      showToast('Judul dihapus');
      loadTitleSuggestions();
    } else {
      showToast(data.error || 'Gagal menghapus judul', 'error');
    }
  } catch (error) {
    console.error('Error deleting title:', error);
    showToast('Gagal menghapus judul', 'error');
  }
}

/**
 * Search title suggestions (for autocomplete)
 */
let titleSearchTimeout = null;

async function searchTitleSuggestions(keyword, context = 'edit') {
  clearTimeout(titleSearchTimeout);

  const dropdownId = context === 'edit' ? 'editTitleSuggestions' : 'titleSuggestions';
  const dropdown = document.getElementById(dropdownId);

  if (!keyword || keyword.length < 2) {
    dropdown.classList.add('hidden');
    return;
  }

  titleSearchTimeout = setTimeout(async () => {
    try {
      const response = await fetch(`/api/title-suggestions/search?q=${encodeURIComponent(keyword)}`, {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });

      const data = await response.json();

      if (data.success && data.titles.length > 0) {
        dropdown.innerHTML = data.titles.map(t => `
          <button type="button" onclick="selectTitleFromDropdown('${escapeHtml(t.id)}', '${escapeHtml(t.title.replace(/'/g, "\\'"))}', '${context}')"
            class="w-full text-left px-3 py-2 text-sm text-white hover:bg-dark-600 transition-colors truncate">
            ${escapeHtml(t.title)}
          </button>
        `).join('');
        dropdown.classList.remove('hidden');
      } else {
        dropdown.classList.add('hidden');
      }
    } catch (error) {
      console.error('Error searching titles:', error);
    }
  }, 300);
}

/**
 * Show title suggestions dropdown
 */
function showTitleSuggestions(context = 'edit') {
  // Load popular titles when focusing
  loadPopularTitles(context);
}

/**
 * Load popular titles for dropdown
 */
async function loadPopularTitles(context = 'edit') {
  const dropdownId = context === 'edit' ? 'editTitleSuggestions' : 'titleSuggestions';
  const dropdown = document.getElementById(dropdownId);

  try {
    const response = await fetch('/api/title-suggestions/popular?limit=5', {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });

    const data = await response.json();

    if (data.success && data.titles.length > 0) {
      dropdown.innerHTML = `
        <div class="px-3 py-1 text-xs text-gray-500 border-b border-gray-600">Popular Titles</div>
        ${data.titles.map(t => `
          <button type="button" onclick="selectTitleFromDropdown('${escapeHtml(t.id)}', '${escapeHtml(t.title.replace(/'/g, "\\'"))}', '${context}')"
            class="w-full text-left px-3 py-2 text-sm text-white hover:bg-dark-600 transition-colors truncate">
            ${escapeHtml(t.title)}
          </button>
        `).join('')}
      `;
      dropdown.classList.remove('hidden');
    }
  } catch (error) {
    console.error('Error loading popular titles:', error);
  }
}

/**
 * Toggle title dropdown
 */
function toggleTitleDropdown(context = 'edit') {
  const dropdownId = context === 'edit' ? 'editTitleSuggestions' : 'titleSuggestions';
  const dropdown = document.getElementById(dropdownId);

  if (dropdown.classList.contains('hidden')) {
    loadPopularTitles(context);
  } else {
    dropdown.classList.add('hidden');
  }
}

/**
 * Select title from dropdown
 */
async function selectTitleFromDropdown(id, title, context = 'edit') {
  const inputId = context === 'edit' ? 'editBroadcastTitle' : 'broadcastTitle';
  const dropdownId = context === 'edit' ? 'editTitleSuggestions' : 'titleSuggestions';

  document.getElementById(inputId).value = title;
  document.getElementById(dropdownId).classList.add('hidden');

  // Sync selected title folder if available
  try {
    const item = (typeof titleSuggestions !== 'undefined' && Array.isArray(titleSuggestions)) ? titleSuggestions.find(t => String(t.id) === String(id)) : null;
    if (item && item.folder_id !== undefined) {
      const folderSelect = context === 'edit' ? document.getElementById('editBroadcastTitleFolder') : document.getElementById('broadcastTitleFolder');
      if (folderSelect) {
        folderSelect.value = item.folder_id || '';
      }
    }
  } catch (tfErr) { }

  // Increment use count
  try {
    await fetch(`/api/title-suggestions/${id}/use`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
  } catch (error) {
    console.error('Error incrementing use count:', error);
  }

  // If auto rotation is enabled, move NEXT indicator to the next title (isolated per folder)
  if (titleAutoRotationEnabled) {
    // Find the index of the selected title
    const selectedIndex = titleSuggestions.findIndex(t => t.id === id);

    if (selectedIndex !== -1) {
      // Calculate next index (wrap around to 0 if at end)
      const nextIndex = (selectedIndex + 1) % titleSuggestions.length;
      const selectedItem = titleSuggestions[selectedIndex];
      const activeFolderId = titleRotationFolderId || (selectedItem && selectedItem.folder_id) || (selectedTitleFolderId && selectedTitleFolderId !== 'unassigned' ? selectedTitleFolderId : null);

      // Update rotation index to next position
      try {
        await fetch('/api/title-rotation/update-index', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': getCsrfToken()
          },
          body: JSON.stringify({ newIndex: nextIndex, folderId: activeFolderId })
        });

        // Update local state
        window.currentTitleRotationIndex = nextIndex;
        if (activeFolderId) {
          const f = titleFolders.find(folder => folder.id === activeFolderId);
          if (f) f.current_index = nextIndex;
          renderTitleFolderList();
        }

        // Update rotation preview
        loadNextRotationTitle();
      } catch (error) {
        console.error('Error updating rotation index:', error);
      }
    }
  }
}

// Hide title dropdown when clicking outside
document.addEventListener('click', function (e) {
  const editDropdown = document.getElementById('editTitleSuggestions');
  const createDropdown = document.getElementById('titleSuggestions');

  if (editDropdown && !e.target.closest('#editBroadcastTitle') && !e.target.closest('#editTitleSuggestions')) {
    editDropdown.classList.add('hidden');
  }
  if (createDropdown && !e.target.closest('#broadcastTitle') && !e.target.closest('#titleSuggestions')) {
    createDropdown.classList.add('hidden');
  }
});

// Update Edit Broadcast Form Handler to include thumbnail upload and category
const originalEditBroadcastForm = document.getElementById('editBroadcastForm');
if (originalEditBroadcastForm) {
  // Remove existing listeners by replacing with clone, then add new listener
  const newForm = originalEditBroadcastForm.cloneNode(true);
  originalEditBroadcastForm.parentNode.replaceChild(newForm, originalEditBroadcastForm);

  newForm.addEventListener('submit', async function (e) {
    e.preventDefault();

    const updateBtn = document.getElementById('updateBroadcastBtn');
    if (!updateBtn) return;

    const originalText = updateBtn.innerHTML;
    updateBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> Updating...';
    updateBtn.disabled = true;

    try {
      const broadcastId = document.getElementById('editBroadcastId').value;
      const accountId = document.getElementById('editBroadcastAccountId')?.value || document.getElementById('editAccountId')?.value;

      // Get thumbnail folder from dropdown
      const folderSelect = document.getElementById('editThumbnailFolderSelect');
      const thumbnailFolder = folderSelect ? folderSelect.value : null;

      console.log('[EditBroadcast] Starting update for broadcast:', broadcastId, 'account:', accountId);
      console.log('[EditBroadcast] Thumbnail folder:', thumbnailFolder);
      console.log('[EditBroadcast] Thumbnail file:', window.editThumbnailFile ? window.editThumbnailFile.name : 'none');

      // Upload thumbnail first if selected
      if (window.editThumbnailFile) {
        console.log('[EditBroadcast] Uploading thumbnail...');
        const thumbnailSuccess = await uploadEditThumbnail(broadcastId, accountId);
        if (!thumbnailSuccess) {
          showToast('Thumbnail upload failed', 'error');
        } else {
          showToast('Thumbnail uploaded successfully!', 'success');
        }
      } else {
        console.log('[EditBroadcast] No thumbnail to upload');
      }

      // Get category value
      const categorySelect = document.getElementById('editCategoryId');
      const categoryId = categorySelect ? categorySelect.value : '22';

      // Get stream key value - first try select, then fallback to stored broadcast stream ID
      const streamKeySelect = document.getElementById('editStreamKeySelect');
      let streamId = streamKeySelect ? streamKeySelect.value : null;
      if (!streamId && window.editBroadcastStreamId) {
        streamId = window.editBroadcastStreamId;
        console.log('[EditBroadcast] Using stream ID from broadcast:', streamId);
      }

      console.log('[EditBroadcast] Category:', categoryId);
      console.log('[EditBroadcast] Stream ID:', streamId);

      const editThumbnailMode = document.querySelector('input[name="editThumbnailMode"]:checked')?.value || 'sequential';
      const editPinnedThumb = document.getElementById('editPinnedThumbnail')?.value || null;
      const finalPinned = editThumbnailMode === 'pinned' ? editPinnedThumb : null;

      const updateData = {
        title: document.getElementById('editBroadcastTitle').value,
        description: document.getElementById('editBroadcastDescription').value,
        scheduledStartTime: document.getElementById('editScheduledStartTime').value,
        privacyStatus: document.getElementById('editPrivacyStatus').value,
        categoryId: categoryId,
        thumbnailFolder: thumbnailFolder, // Include thumbnail folder in update
        thumbnailPath: finalPinned || window.editSavedThumbnailPath || null,
        pinnedThumbnail: finalPinned,
        titleFolderId: document.getElementById('editBroadcastTitleFolder')?.value || null
      };

      console.log('[EditBroadcast] Update data:', updateData);

      let url = `/api/youtube/broadcasts/${broadcastId}`;
      if (accountId) {
        url += `?accountId=${accountId}`;
      }

      const response = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getCsrfToken()
        },
        body: JSON.stringify(updateData)
      });

      const data = await response.json();
      console.log('[EditBroadcast] Response:', data);

      // Also save stream key folder mapping if stream key is selected
      if (streamId && thumbnailFolder !== null) {
        console.log('[EditBroadcast] Saving stream key folder mapping:', streamId, '->', thumbnailFolder);
        await saveStreamKeyFolderMappingToServer(streamId, thumbnailFolder || '');
      }

      if (data.success) {
        // NOTE: Don't increment thumbnail index on edit/reschedule
        // Thumbnail index should only increment when creating NEW broadcasts
        // The same broadcast keeps the same thumbnail
        console.log('[EditBroadcast] Broadcast updated successfully');

        showToast('Broadcast updated successfully!');
        closeEditBroadcastModal();
        setTimeout(() => window.location.reload(), 1500);
      } else {
        showToast(data.error || 'Failed to update broadcast', 'error');
      }
    } catch (error) {
      console.error('[EditBroadcast] Error:', error);
      showToast('An error occurred: ' + error.message, 'error');
    } finally {
      updateBtn.innerHTML = originalText;
      updateBtn.disabled = false;
      window.editThumbnailFile = null;
    }
  });
}

// Expose closeEditBroadcastModal and openEditBroadcastModal globally
window.closeEditBroadcastModal = closeEditBroadcastModal;
window.openEditBroadcastModal = openEditBroadcastModal;


/**
 * Save current title from input to Title Manager
 */
async function saveCurrentTitleToManager(context = 'edit') {
  const inputId = context === 'edit' ? 'editBroadcastTitle' : 'broadcastTitle';
  const input = document.getElementById(inputId);
  const title = input ? input.value.trim() : '';

  if (!title) {
    showToast('Please enter a title first', 'error');
    return;
  }

  try {
    const response = await fetch('/api/title-suggestions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify({ title, category: 'general' })
    });

    const data = await response.json();

    if (data.success) {
      showToast('Title saved to manager');
    } else {
      showToast(data.error || 'Failed to save title', 'error');
    }
  } catch (error) {
    console.error('Error saving title:', error);
    showToast('Failed to save title', 'error');
  }
}

// ============================================
// THUMBNAIL MANAGER MODAL (STANDALONE)
// ============================================

let currentThumbnailFolderManager = null;

// Open Thumbnail Manager Modal
function openThumbnailManagerModal() {
  const modal = document.getElementById('thumbnailManagerModal');
  if (!modal) {
    console.error('[ThumbnailManager] Modal not found');
    return;
  }

  console.log('[ThumbnailManager] Opening modal');
  modal.classList.remove('hidden');
  modal.style.display = 'block';

  // Load folders and open first folder (or Root if no folders exist)
  fetchThumbnailFoldersForManager().then(() => {
    const firstFolder = document.querySelector('.folder-item-manager');
    if (firstFolder) {
      const folderName = firstFolder.dataset.folder !== undefined
        ? firstFolder.dataset.folder
        : (firstFolder.querySelector('span.truncate')?.textContent || '');
      openThumbnailFolderInManager(folderName);
    } else {
      openThumbnailFolderInManager('');
    }
  });
}

function closeThumbnailManagerModal() {
  const modal = document.getElementById('thumbnailManagerModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
  currentThumbnailFolderManager = null;
}

// Fetch thumbnail folders for manager
async function fetchThumbnailFoldersForManager() {
  const folderList = document.getElementById('thumbnailManagerFolderList');
  const emptyState = document.getElementById('thumbnailManagerFolderEmpty');
  if (!folderList) return;

  try {
    const response = await fetch('/api/thumbnail-folders', {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (data.success && data.folders) {
      folderList.innerHTML = '';
      const folderCountBadge = document.getElementById('thumbnailManagerFolderCountBadge');
      if (folderCountBadge) {
        folderCountBadge.textContent = `${data.folders.length} ${data.folders.length === 1 ? 'folder' : 'folders'}`;
      }

      // Show/hide empty state
      if (data.folders.length === 0) {
        if (emptyState) emptyState.classList.remove('hidden');
        folderList.classList.add('hidden');
      } else {
        if (emptyState) emptyState.classList.add('hidden');
        folderList.classList.remove('hidden');

        data.folders.forEach(folder => {
          const div = document.createElement('div');
          div.setAttribute('role', 'button');
          div.tabIndex = 0;
          div.dataset.folder = folder.name;
          div.title = folder.name;
          const isActive = currentThumbnailFolderManager === folder.name;
          div.className = `w-full folder-item-manager flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm rounded-xl transition-all cursor-pointer select-none ${isActive
            ? 'bg-primary/20 text-primary border border-primary/40 shadow-sm'
            : 'bg-dark-800/70 hover:bg-dark-600/80 text-white border border-gray-700/70'
            }`;
          div.onclick = () => openThumbnailFolderInManager(folder.name);
          div.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openThumbnailFolderInManager(folder.name);
            }
          };

          // Create action buttons container
          const actionsDiv = document.createElement('div');
          actionsDiv.className = 'flex items-center gap-1 shrink-0';

          // Count badge
          const countBadge = document.createElement('span');
          countBadge.className = 'text-[11px] font-semibold bg-dark-700/90 border border-gray-600/60 text-gray-200 px-2 py-0.5 rounded-full min-w-[24px] text-center';
          countBadge.textContent = folder.count || 0;

          // Rename button
          const renameBtn = document.createElement('button');
          renameBtn.type = 'button';
          renameBtn.className = 'w-7 h-7 flex items-center justify-center text-blue-400 hover:text-blue-300 hover:bg-blue-500/15 rounded-lg transition-colors touch-manipulation';
          renameBtn.title = 'Rename folder';
          renameBtn.innerHTML = '<i class="ti ti-edit text-sm"></i>';
          renameBtn.onclick = (e) => {
            e.stopPropagation();
            e.preventDefault();
            openRenameFolderModalManager(folder.name);
          };

          // Delete button
          const deleteBtn = document.createElement('button');
          deleteBtn.type = 'button';
          deleteBtn.className = 'w-7 h-7 flex items-center justify-center text-red-400 hover:text-red-300 hover:bg-red-500/15 rounded-lg transition-colors touch-manipulation';
          deleteBtn.title = 'Delete folder';
          deleteBtn.innerHTML = '<i class="ti ti-trash text-sm"></i>';
          deleteBtn.onclick = (e) => {
            e.stopPropagation();
            e.preventDefault();
            deleteThumbnailFolderManager(folder.name);
          };

          actionsDiv.appendChild(countBadge);
          actionsDiv.appendChild(renameBtn);
          actionsDiv.appendChild(deleteBtn);

          div.innerHTML = `
            <div class="flex items-center gap-2.5 flex-1 min-w-0">
              <i class="ti ti-folder${isActive ? '-open text-primary' : ' text-gray-400'} shrink-0 text-base"></i>
              <span class="font-medium text-xs sm:text-sm leading-snug break-words line-clamp-2">${escapeHtml(folder.name)}</span>
            </div>
          `;
          div.appendChild(actionsDiv);

          folderList.appendChild(div);
        });
      }
    }
  } catch (error) {
    console.error('[ThumbnailManager] Error fetching folders:', error);
  }
}

// Show empty folder state (no folders exist)
function showEmptyFolderState() {
  const gallery = document.getElementById('thumbnailManagerGallery');
  const loading = document.getElementById('thumbnailManagerLoading');
  const empty = document.getElementById('thumbnailManagerEmpty');
  const countEl = document.getElementById('thumbnailManagerCount');
  const folderCountEl = document.getElementById('currentFolderThumbnailCount');
  const folderCountMobile = document.getElementById('currentFolderThumbnailCountMobile');
  const folderNameEl = document.getElementById('currentFolderNameManager');
  const folderNameMobile = document.getElementById('currentFolderNameMobile');

  if (loading) loading.classList.add('hidden');
  if (gallery) {
    gallery.innerHTML = '';
    gallery.classList.add('hidden');
  }
  if (empty) {
    empty.classList.remove('hidden');
  }
  if (countEl) countEl.textContent = '0 items';
  if (folderCountEl) folderCountEl.textContent = '0';
  if (folderCountMobile) folderCountMobile.textContent = '0';
  if (folderNameEl) folderNameEl.textContent = '-';
  if (folderNameMobile) folderNameMobile.textContent = '-';

  currentThumbnailFolderManager = null;
}

// Open thumbnail folder in manager (empty string = Root / All thumbnails)
function openThumbnailFolderInManager(folderName) {
  const normalizedFolder = (folderName === null || folderName === undefined) ? '' : String(folderName);
  currentThumbnailFolderManager = normalizedFolder;
  const displayFolderName = normalizedFolder || 'All thumbnails (Root)';

  console.log('[ThumbnailManager] Opening folder:', displayFolderName);

  // Update folder info (Desktop)
  const folderNameEl = document.getElementById('currentFolderNameManager');

  // Update mobile breadcrumb
  const folderNameMobile = document.getElementById('currentFolderNameMobile');

  if (folderNameEl) folderNameEl.textContent = displayFolderName;
  if (folderNameMobile) folderNameMobile.textContent = displayFolderName;

  // Update folder items
  document.querySelectorAll('.folder-item-manager').forEach(item => {
    const itemFolder = item.dataset.folder !== undefined
      ? item.dataset.folder
      : (item.querySelector('span.truncate')?.textContent || '');
    const folderIcon = item.querySelector('i.ti');
    if (normalizedFolder && itemFolder === normalizedFolder) {
      item.classList.add('bg-primary/20', 'text-primary', 'border-primary/40', 'shadow-sm');
      item.classList.remove('bg-dark-800/70', 'hover:bg-dark-600/80', 'text-white', 'border-gray-700/70');
      if (folderIcon) {
        folderIcon.classList.remove('ti-folder', 'text-gray-400');
        folderIcon.classList.add('ti-folder-open', 'text-primary');
      }
    } else {
      item.classList.remove('bg-primary/20', 'text-primary', 'border-primary/40', 'shadow-sm');
      item.classList.add('bg-dark-800/70', 'hover:bg-dark-600/80', 'text-white', 'border-gray-700/70');
      if (folderIcon) {
        folderIcon.classList.remove('ti-folder-open', 'text-primary');
        folderIcon.classList.add('ti-folder', 'text-gray-400');
      }
    }
  });

  // Fetch thumbnails for this folder (or Root)
  fetchThumbnailsForManager(normalizedFolder);
}

// Fetch thumbnails for manager
async function fetchThumbnailsForManager(folderName) {
  const gallery = document.getElementById('thumbnailManagerGallery');
  const loading = document.getElementById('thumbnailManagerLoading');
  const empty = document.getElementById('thumbnailManagerEmpty');
  const countEl = document.getElementById('thumbnailManagerCount');
  const folderCountEl = document.getElementById('currentFolderThumbnailCount');
  const folderCountMobile = document.getElementById('currentFolderThumbnailCountMobile');

  if (!gallery) return;

  // Show loading
  if (loading) loading.classList.remove('hidden');
  if (empty) empty.classList.add('hidden');
  gallery.classList.add('hidden');
  gallery.innerHTML = '';

  try {
    const folder = folderName || '';
    const response = await fetch(`/api/thumbnails?folder=${encodeURIComponent(folder)}`, {
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();

    if (loading) loading.classList.add('hidden');

    if (data.success && data.thumbnails && data.thumbnails.length > 0) {
      const thumbnails = data.thumbnails;

      // Update counts (desktop and mobile)
      if (countEl) countEl.textContent = `${thumbnails.length} ${thumbnails.length === 1 ? 'item' : 'items'}`;
      if (folderCountEl) folderCountEl.textContent = thumbnails.length;
      if (folderCountMobile) folderCountMobile.textContent = thumbnails.length;

      // Render thumbnails
      gallery.classList.remove('hidden');
      gallery.innerHTML = '';
      thumbnails.forEach((thumb, index) => {
        const div = document.createElement('div');
        div.className = 'relative group aspect-video bg-dark-600 rounded-xl overflow-hidden border-2 border-transparent hover:border-primary transition-all cursor-pointer shadow-lg hover:shadow-xl';

        // Create image
        const img = document.createElement('img');
        img.src = thumb.url;
        img.alt = thumb.filename;
        img.className = 'w-full h-full object-cover';

        // Create overlay with buttons
        const overlay = document.createElement('div');
        overlay.className = 'absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3';

        // View button
        const viewBtn = document.createElement('button');
        viewBtn.className = 'w-12 h-12 bg-blue-500 hover:bg-blue-600 active:bg-blue-700 rounded-lg flex items-center justify-center text-white transition-colors shadow-lg touch-manipulation';
        viewBtn.title = 'View';
        viewBtn.innerHTML = '<i class="ti ti-eye text-xl"></i>';
        viewBtn.onclick = (e) => {
          e.stopPropagation();
          e.preventDefault();
          viewThumbnailInManager(thumb.url, thumb.filename);
        };

        // Delete button
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'w-12 h-12 bg-red-500 hover:bg-red-600 active:bg-red-700 rounded-lg flex items-center justify-center text-white transition-colors shadow-lg touch-manipulation';
        deleteBtn.title = 'Delete';
        deleteBtn.innerHTML = '<i class="ti ti-trash text-xl"></i>';
        deleteBtn.onclick = (e) => {
          e.stopPropagation();
          e.preventDefault();
          deleteThumbnailInManager(thumb.filename, folder);
        };

        overlay.appendChild(viewBtn);
        overlay.appendChild(deleteBtn);

        // Create filename label
        const label = document.createElement('div');
        label.className = 'absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-2.5 pointer-events-none';
        label.innerHTML = `<p class="text-xs md:text-sm text-white truncate font-medium">${escapeHtml(thumb.filename)}</p>`;

        div.appendChild(img);
        div.appendChild(overlay);
        div.appendChild(label);
        gallery.appendChild(div);
      });

      if (empty) empty.classList.add('hidden');
    } else {
      // Show empty state
      gallery.classList.add('hidden');
      if (countEl) countEl.textContent = '0 items';
      if (folderCountEl) folderCountEl.textContent = '0';
      if (folderCountMobile) folderCountMobile.textContent = '0';
      if (empty) empty.classList.remove('hidden');
    }
  } catch (error) {
    console.error('[ThumbnailManager] Error fetching thumbnails:', error);
    if (loading) loading.classList.add('hidden');
    if (empty) empty.classList.remove('hidden');
  }
}

// Handle thumbnail upload in manager - REALTIME UPDATE
async function handleThumbnailManagerUpload(event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;

  let folder = currentThumbnailFolderManager || '';
  if (!folder) {
    const activeFolder = document.querySelector('.folder-item-manager.bg-primary\\/20');
    if (activeFolder) {
      folder = activeFolder.dataset.folder !== undefined
        ? activeFolder.dataset.folder
        : (activeFolder.querySelector('span.truncate')?.textContent?.trim() || '');
      if (folder) currentThumbnailFolderManager = folder;
    }
  }

  // Validate all files
  const validFiles = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (!isSupportedThumbnailFile(f)) {
      showToast(`${f.name}: Hanya file JPG, PNG, atau WEBP yang diperbolehkan`, 'error');
      continue;
    }
    if (f.size > 2 * 1024 * 1024) {
      showToast(`${f.name}: Ukuran file melebihi 2MB`, 'error');
      continue;
    }
    validFiles.push(f);
  }

  if (validFiles.length === 0) {
    event.target.value = '';
    return;
  }

  // Show loading toast
  showToast(`Uploading ${validFiles.length} thumbnail(s)...`, 'info');

  const formData = new FormData();
  for (let i = 0; i < validFiles.length; i++) {
    formData.append('thumbnail', validFiles[i]);
  }
  formData.append('folder', folder);

  try {
    const response = await fetch('/api/thumbnails', {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken(),
        'Accept': 'application/json'
      },
      body: formData
    });

    const data = await response.json();

    if (data.success) {
      showToast(`${data.uploadedCount || files.length} thumbnail(s) uploaded!`, 'success');

      // REALTIME: Add thumbnails to gallery immediately
      const gallery = document.getElementById('thumbnailManagerGallery');
      const empty = document.getElementById('thumbnailManagerEmpty');

      if (empty) empty.classList.add('hidden');
      if (gallery) gallery.classList.remove('hidden');

      if (data.thumbnails && data.thumbnails.length > 0) {
        data.thumbnails.forEach((thumb, index) => {
          const div = document.createElement('div');
          div.className = 'relative group aspect-video bg-dark-600 rounded-xl overflow-hidden border-2 border-transparent hover:border-primary transition-all cursor-pointer shadow-lg hover:shadow-xl';
          div.style.opacity = '0';
          div.style.transform = 'scale(0.8)';

          // Create image
          const img = document.createElement('img');
          img.src = thumb.url;
          img.alt = thumb.filename;
          img.className = 'w-full h-full object-cover';

          // Create overlay with buttons
          const overlay = document.createElement('div');
          overlay.className = 'absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3';

          // View button
          const viewBtn = document.createElement('button');
          viewBtn.className = 'w-12 h-12 bg-blue-500 hover:bg-blue-600 active:bg-blue-700 rounded-lg flex items-center justify-center text-white transition-colors shadow-lg touch-manipulation';
          viewBtn.title = 'View';
          viewBtn.innerHTML = '<i class="ti ti-eye text-xl"></i>';
          viewBtn.onclick = (e) => {
            e.stopPropagation();
            e.preventDefault();
            viewThumbnailInManager(thumb.url, thumb.filename);
          };

          // Delete button
          const deleteBtn = document.createElement('button');
          deleteBtn.className = 'w-12 h-12 bg-red-500 hover:bg-red-600 active:bg-red-700 rounded-lg flex items-center justify-center text-white transition-colors shadow-lg touch-manipulation';
          deleteBtn.title = 'Delete';
          deleteBtn.innerHTML = '<i class="ti ti-trash text-xl"></i>';
          deleteBtn.onclick = (e) => {
            e.stopPropagation();
            e.preventDefault();
            deleteThumbnailInManager(thumb.filename, folder);
          };

          overlay.appendChild(viewBtn);
          overlay.appendChild(deleteBtn);

          // Create filename label
          const label = document.createElement('div');
          label.className = 'absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-2.5 pointer-events-none';
          label.innerHTML = `<p class="text-xs md:text-sm text-white truncate font-medium">${escapeHtml(thumb.filename)}</p>`;

          div.appendChild(img);
          div.appendChild(overlay);
          div.appendChild(label);
          gallery.appendChild(div);

          // Animate in
          setTimeout(() => {
            div.style.transition = 'all 0.3s ease';
            div.style.opacity = '1';
            div.style.transform = 'scale(1)';
          }, index * 50);
        });

        // Update counts
        const countEl = document.getElementById('thumbnailManagerCount');
        const folderCountEl = document.getElementById('currentFolderThumbnailCount');
        const folderCountMobile = document.getElementById('currentFolderThumbnailCountMobile');

        const totalCount = gallery.querySelectorAll(':scope > div').length;
        if (countEl) countEl.textContent = `${totalCount} ${totalCount === 1 ? 'item' : 'items'}`;
        if (folderCountEl) folderCountEl.textContent = totalCount;
        if (folderCountMobile) folderCountMobile.textContent = totalCount;

        // Update folder badge with actual count
        if (folder) {
          updateFolderCountBadgeRealtime(folder, totalCount);
        }
      } else {
        // Fallback: refresh from server so uploaded thumbnails always appear in Thumbnail Library
        await fetchThumbnailsForManager(folder);
      }
    } else {
      showToast(data.error || 'Failed to upload thumbnails', 'error');
    }
  } catch (error) {
    console.error('[ThumbnailManager] Upload error:', error);
    showToast('An error occurred while uploading', 'error');
  } finally {
    // Reset file input
    event.target.value = '';
  }
}

// View thumbnail in manager
function viewThumbnailInManager(url, filename) {
  // Create a simple lightbox
  const lightbox = document.createElement('div');
  lightbox.className = 'fixed inset-0 bg-black/90 z-[100] flex items-center justify-center p-4';
  lightbox.onclick = () => lightbox.remove();
  lightbox.innerHTML = `
    <div class="max-w-4xl max-h-full">
      <img src="${url}" alt="${filename}" class="max-w-full max-h-[90vh] object-contain rounded-lg">
      <p class="text-white text-center mt-4">${filename}</p>
    </div>
  `;
  document.body.appendChild(lightbox);
}

// Delete thumbnail in manager - REALTIME UPDATE (FIXED)
async function deleteThumbnailInManager(filename, folder) {
  console.log('[DELETE] Attempting to delete:', filename, 'from folder:', folder);

  if (!confirm(`Delete thumbnail "${filename}"?`)) return;

  // REALTIME: Langsung hapus dari UI dulu untuk instant feedback
  const thumbnailCards = document.querySelectorAll('#thumbnailManagerGallery > div');
  let deletedCard = null;

  thumbnailCards.forEach(card => {
    const img = card.querySelector('img');
    console.log('[DELETE] Checking card, img.alt:', img?.alt, 'vs filename:', filename);
    if (img && img.alt === filename) {
      deletedCard = card;
      console.log('[DELETE] Found card to delete!');
      // Animate out
      card.style.transition = 'all 0.3s ease';
      card.style.opacity = '0';
      card.style.transform = 'scale(0.8)';
    }
  });

  if (!deletedCard) {
    console.error('[DELETE] Card not found for filename:', filename);
    showToast('Thumbnail card not found in UI', 'error');
    return;
  }

  try {
    // Use the correct endpoint format: DELETE /api/thumbnails/:filename?folder=...
    let url = `/api/thumbnails/${encodeURIComponent(filename)}`;
    if (folder) {
      url += `?folder=${encodeURIComponent(folder)}`;
    }

    console.log('[DELETE] API URL:', url);

    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    console.log('[DELETE] API Response:', data);

    if (data.success) {
      // REALTIME: Remove dari DOM setelah animasi
      setTimeout(() => {
        if (deletedCard) {
          deletedCard.remove();
          console.log('[DELETE] Card removed from DOM');
        }

        // Update counts
        const countEl = document.getElementById('thumbnailManagerCount');
        const folderCountEl = document.getElementById('currentFolderThumbnailCount');
        const folderCountMobile = document.getElementById('currentFolderThumbnailCountMobile');

        const remaining = document.querySelectorAll('#thumbnailManagerGallery > div').length;
        console.log('[DELETE] Remaining thumbnails:', remaining);

        if (countEl) countEl.textContent = `${remaining} ${remaining === 1 ? 'item' : 'items'}`;
        if (folderCountEl) folderCountEl.textContent = remaining;
        if (folderCountMobile) folderCountMobile.textContent = remaining;

        // Show empty state if no thumbnails left
        if (remaining === 0) {
          const gallery = document.getElementById('thumbnailManagerGallery');
          const empty = document.getElementById('thumbnailManagerEmpty');
          if (gallery) gallery.classList.add('hidden');
          if (empty) empty.classList.remove('hidden');
        }

        // Update folder count badge with actual count
        updateFolderCountBadgeRealtime(folder, remaining);
      }, 300);

      showToast('Thumbnail deleted', 'success');
    } else {
      // Rollback UI if failed
      console.error('[DELETE] API Error:', data.error);
      if (deletedCard) {
        deletedCard.style.opacity = '1';
        deletedCard.style.transform = 'scale(1)';
      }
      showToast(data.error || 'Failed to delete thumbnail', 'error');
    }
  } catch (error) {
    console.error('[DELETE] Exception:', error);
    // Rollback UI
    if (deletedCard) {
      deletedCard.style.opacity = '1';
      deletedCard.style.transform = 'scale(1)';
    }
    showToast('An error occurred', 'error');
  }
}

// Update folder count badge with actual count (FIXED)
function updateFolderCountBadgeRealtime(folderName, actualCount) {
  if (!folderName) return;

  console.log('[BADGE] Updating folder:', folderName, 'to count:', actualCount);

  const folderItems = document.querySelectorAll('.folder-item-manager');
  folderItems.forEach(item => {
    const itemName = item.querySelector('span.truncate')?.textContent;
    if (itemName === folderName) {
      const badge = item.querySelector('span.text-xs.bg-dark-600');
      if (badge) {
        console.log('[BADGE] Found badge, updating to:', actualCount);
        badge.textContent = actualCount;

        // Animate badge
        badge.style.transition = 'all 0.3s ease';
        badge.style.transform = 'scale(1.3)';
        setTimeout(() => {
          badge.style.transform = 'scale(1)';
        }, 300);
      } else {
        console.log('[BADGE] Badge not found in folder item');
      }
    }
  });
}

// Rename folder in manager (separate from main thumbnail gallery)
function openRenameFolderModalManager(folderName) {
  console.log('[RENAME] Opening modal for folder:', folderName);
  openRenameFolderModal(folderName);
}

// Delete thumbnail folder in manager - REALTIME UPDATE (FIXED WITH LOGGING)
async function deleteThumbnailFolderManager(folderName) {
  console.log('[DELETE FOLDER] Attempting to delete:', folderName);

  if (!confirm(`Yakin ingin menghapus folder "${folderName}" dan semua thumbnailnya?`)) {
    console.log('[DELETE FOLDER] User cancelled');
    return;
  }

  // Find the delete button and give instant feedback
  const folderItems = document.querySelectorAll('.folder-item-manager');
  let deletedItem = null;
  let deleteButton = null;

  console.log('[DELETE FOLDER] Found', folderItems.length, 'folder items');

  folderItems.forEach(item => {
    const itemName = item.querySelector('span.truncate')?.textContent;
    console.log('[DELETE FOLDER] Checking item:', itemName);
    if (itemName === folderName) {
      deletedItem = item;
      // Find delete button in this item
      deleteButton = item.querySelector('button[title="Delete"]');
      console.log('[DELETE FOLDER] Found folder to delete!');
    }
  });

  if (!deletedItem) {
    console.error('[DELETE FOLDER] Folder item not found in DOM:', folderName);
    showToast('Folder tidak ditemukan', 'error');
    return;
  }

  // INSTANT FEEDBACK: Disable button and change appearance
  if (deleteButton) {
    console.log('[DELETE FOLDER] Disabling delete button');
    deleteButton.disabled = true;
    deleteButton.innerHTML = '<i class="ti ti-loader animate-spin text-sm"></i>';
    deleteButton.style.opacity = '0.5';
    deleteButton.style.pointerEvents = 'none';
  }

  // REALTIME: Animate out for instant feedback
  deletedItem.style.transition = 'all 0.3s ease';
  deletedItem.style.opacity = '0';
  deletedItem.style.transform = 'translateX(-20px)';

  try {
    const url = `/api/thumbnail-folders/${encodeURIComponent(folderName)}`;
    console.log('[DELETE FOLDER] API URL:', url);

    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      }
    });

    const data = await response.json();
    console.log('[DELETE FOLDER] API Response:', data);

    if (data.success) {
      showToast('Folder berhasil dihapus', 'success');

      // REALTIME: after the fade-out animation, re-render all lists from the server (source of truth)
      setTimeout(async () => {
        await refreshThumbnailFolderLists();

        // Decide what to show next based on remaining folders
        const remainingFolders = document.querySelectorAll('.folder-item-manager').length;
        if (remainingFolders === 0) {
          const folderList = document.getElementById('thumbnailManagerFolderList');
          const emptyState = document.getElementById('thumbnailManagerFolderEmpty');
          if (folderList) folderList.classList.add('hidden');
          if (emptyState) emptyState.classList.remove('hidden');
          showEmptyFolderState();
        } else {
          // Open first remaining folder
          const firstFolder = document.querySelector('.folder-item-manager');
          const firstFolderName = firstFolder?.querySelector('span.truncate')?.textContent;
          if (firstFolderName) {
            openThumbnailFolderInManager(firstFolderName);
          }
        }
      }, 300);
    } else {
      // Rollback UI if failed
      console.error('[DELETE FOLDER] API Error:', data.error);
      if (deletedItem) {
        deletedItem.style.opacity = '1';
        deletedItem.style.transform = 'translateX(0)';
      }
      if (deleteButton) {
        deleteButton.disabled = false;
        deleteButton.innerHTML = '🗑️';
        deleteButton.style.opacity = '1';
        deleteButton.style.pointerEvents = 'auto';
      }
      showToast(data.error || 'Gagal menghapus folder', 'error');
    }
  } catch (error) {
    console.error('[DELETE FOLDER] Exception:', error);
    // Rollback UI
    if (deletedItem) {
      deletedItem.style.opacity = '1';
      deletedItem.style.transform = 'translateX(0)';
    }
    if (deleteButton) {
      deleteButton.disabled = false;
      deleteButton.innerHTML = '🗑️';
      deleteButton.style.opacity = '1';
      deleteButton.style.pointerEvents = 'auto';
    }
    showToast('Gagal menghapus folder', 'error');
  }
}


// ==========================================
// YouTube Token Auto-Refresh Functions
// ==========================================

/**
 * Load and display token refresh status for all connected accounts
 */
async function loadTokenStatus() {
  const container = document.getElementById('tokenStatusContainer');
  if (!container) return;

  try {
    const response = await fetch('/api/youtube/token-status', {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });
    const data = await response.json();

    if (!data.success) {
      container.innerHTML = '<p class="text-red-400 text-xs">Failed to load token status</p>';
      return;
    }

    if (data.accounts.length === 0) {
      container.innerHTML = '<p class="text-gray-400 text-xs">No accounts connected</p>';
      return;
    }

    let html = '';
    data.accounts.forEach((account, index) => {
      const statusColor = getTokenStatusColor(account.tokenStatus);
      const statusIcon = getTokenStatusIcon(account.tokenStatus);
      const lastRefresh = account.lastRefreshedAt
        ? new Date(account.lastRefreshedAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
        : 'Belum pernah';

      const borderClass = index < data.accounts.length - 1 ? 'border-b border-gray-700/30' : '';

      html += `
        <div class="flex items-center justify-between py-2.5 ${borderClass}">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <div class="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 ${statusColor.bg}">
              <i class="ti ${statusIcon} ${statusColor.text} text-xs"></i>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="text-xs font-medium text-white truncate">${escapeHtml(account.channelName || 'YouTube Channel')}</span>
                <span class="px-1.5 py-0.5 rounded text-[9px] font-medium ${statusColor.badge}">
                  ${getTokenStatusLabel(account.tokenStatus)}
                </span>
              </div>
              <span class="text-[10px] text-gray-500">Last refresh: ${lastRefresh}</span>
              ${account.lastRefreshError ? `<p class="text-[10px] text-red-400/80 truncate">${escapeHtml(account.lastRefreshError)}</p>` : ''}
            </div>
          </div>
          <button onclick="forceRefreshToken(${account.id}, '${escapeJsString(account.channelName)}')"
            class="w-7 h-7 flex items-center justify-center text-gray-500 hover:text-green-400 hover:bg-green-500/10 rounded-md transition-colors flex-shrink-0"
            title="Force Refresh" id="refreshBtn_${account.id}">
            <i class="ti ti-refresh text-sm"></i>
          </button>
        </div>
      `;
    });

    // Scheduler info footer
    const schedulerDot = data.schedulerRunning ?
      '<span class="w-1.5 h-1.5 rounded-full bg-green-400 inline-block"></span>' :
      '<span class="w-1.5 h-1.5 rounded-full bg-red-400 inline-block"></span>';

    const lastRun = data.lastRunTime
      ? new Date(data.lastRunTime).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
      : '-';

    html += `
      <div class="flex items-center justify-between pt-2.5 mt-1 border-t border-gray-700/40">
        <div class="flex items-center gap-3 text-[10px] text-gray-500">
          <span class="flex items-center gap-1">${schedulerDot} Scheduler ${data.schedulerRunning ? 'active' : 'stopped'}</span>
          <span>Every ${data.checkIntervalHours}h</span>
          <span>Last: ${lastRun}</span>
        </div>
        <button onclick="forceRefreshAllTokens()"
          class="text-[10px] text-green-400/80 hover:text-green-400 transition-colors flex items-center gap-1">
          <i class="ti ti-refresh text-xs"></i>
          Refresh All
        </button>
      </div>
    `;

    container.innerHTML = html;
  } catch (error) {
    console.error('[TokenStatus] Error:', error);
    container.innerHTML = '<p class="text-red-400 text-xs">Error loading token status</p>';
  }
}

/**
 * Force refresh token for a specific account
 */
async function forceRefreshToken(accountId, channelName) {
  const btn = document.getElementById(`refreshBtn_${accountId}`);
  if (btn) {
    btn.innerHTML = '<i class="ti ti-loader animate-spin text-sm"></i>';
    btn.disabled = true;
    btn.classList.add('opacity-50');
  }

  try {
    const response = await fetch(`/api/youtube/token-refresh/${accountId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      }
    });
    const data = await response.json();

    if (data.success) {
      showToast(`Token ${channelName || 'account'} berhasil di-refresh!`, 'success');
    } else {
      showToast(`Gagal refresh token: ${data.error || 'Unknown error'}`, 'error');
    }
  } catch (error) {
    console.error('[TokenRefresh] Error:', error);
    showToast('Gagal refresh token', 'error');
  } finally {
    if (btn) {
      btn.innerHTML = '<i class="ti ti-refresh text-sm"></i>';
      btn.disabled = false;
      btn.classList.remove('opacity-50');
    }
    // Reload status
    loadTokenStatus();
  }
}

/**
 * Force refresh all tokens
 */
async function forceRefreshAllTokens() {
  // Find the refresh all button and show loading state
  const allBtns = document.querySelectorAll('[onclick="forceRefreshAllTokens()"]');
  allBtns.forEach(btn => {
    btn.disabled = true;
    btn.classList.add('opacity-50');
    btn.innerHTML = '<i class="ti ti-loader animate-spin text-xs"></i> Refreshing...';
  });

  try {
    const response = await fetch('/api/youtube/token-refresh-all', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      }
    });
    const data = await response.json();

    if (data.success) {
      const r = data.results;
      showToast(`Done! ${r.refreshed} refreshed, ${r.skipped} skipped, ${r.failed} failed`,
        r.failed > 0 ? 'error' : 'success');
    } else {
      showToast('Failed to refresh tokens', 'error');
    }
  } catch (error) {
    console.error('[TokenRefreshAll] Error:', error);
    showToast('Error refreshing tokens', 'error');
  } finally {
    loadTokenStatus();
  }
}

// Helper functions for token status display
function getTokenStatusColor(status) {
  switch (status) {
    case 'active':
      return { bg: 'bg-green-500/15', text: 'text-green-400', badge: 'bg-green-500/15 text-green-400' };
    case 'expired':
      return { bg: 'bg-red-500/15', text: 'text-red-400', badge: 'bg-red-500/15 text-red-400' };
    case 'error':
      return { bg: 'bg-orange-500/15', text: 'text-orange-400', badge: 'bg-orange-500/15 text-orange-400' };
    default:
      return { bg: 'bg-gray-500/15', text: 'text-gray-400', badge: 'bg-gray-500/15 text-gray-400' };
  }
}

function getTokenStatusIcon(status) {
  switch (status) {
    case 'active': return 'ti-circle-check';
    case 'expired': return 'ti-circle-x';
    case 'error': return 'ti-alert-triangle';
    default: return 'ti-circle-dot';
  }
}

function getTokenStatusLabel(status) {
  switch (status) {
    case 'active': return 'Active';
    case 'expired': return 'Expired - Reconnect Required';
    case 'error': return 'Error';
    default: return 'Unknown';
  }
}

// Toggle Token Status collapsible section
function toggleTokenStatus() {
  const content = document.getElementById('tokenStatusContent');
  const chevron = document.getElementById('tokenChevron');

  if (!content || !chevron) return;

  const isHidden = content.style.display === 'none';

  if (isHidden) {
    content.style.display = 'block';
    chevron.style.transform = 'rotate(90deg)';
    chevron.classList.remove('ti-chevron-right');
    chevron.classList.add('ti-chevron-down');
    // Load status when expanded
    loadTokenStatus();
  } else {
    content.style.display = 'none';
    chevron.style.transform = 'rotate(0deg)';
    chevron.classList.remove('ti-chevron-down');
    chevron.classList.add('ti-chevron-right');
  }
}

// Allow keyboard activation for collapsible headers
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    const el = document.activeElement;
    if (el && el.getAttribute('role') === 'button' && (el.id === 'tokenStatusHeader' || el.id === 'connectedAccountsHeader')) {
      e.preventDefault();
      el.click();
    }
  }
});


// ============================================
// Quick Reconnect Feature
// ============================================

/**
 * Reconnect all expired accounts in sequence
 * Provides one-click reconnect for better UX
 */
async function reconnectAllExpired() {
  const btn = event?.target?.closest('button');
  if (!btn) return;

  const originalHTML = btn.innerHTML;

  try {
    btn.disabled = true;
    btn.innerHTML = '<i class="ti ti-loader animate-spin"></i> <span class="ml-2">Memuat...</span>';

    // Get list of expired accounts
    const response = await fetch('/api/youtube/expired-accounts', {
      headers: { 'X-CSRF-Token': getCsrfToken() }
    });

    if (!response.ok) {
      throw new Error('Failed to get expired accounts');
    }

    const { expiredAccounts } = await response.json();

    if (expiredAccounts.length === 0) {
      showToast('✅ Semua akun sudah active!', 'success');
      btn.disabled = false;
      btn.innerHTML = originalHTML;
      return;
    }

    console.log(`[Quick Reconnect] Found ${expiredAccounts.length} expired accounts:`, expiredAccounts);

    showToast(`🔄 Reconnecting ${expiredAccounts.length} akun...`, 'info');

    let successCount = 0;
    let failCount = 0;

    // Reconnect each account using OAuth flow
    for (let i = 0; i < expiredAccounts.length; i++) {
      const account = expiredAccounts[i];

      try {
        btn.innerHTML = `<i class="ti ti-loader animate-spin"></i> <span class="ml-2">Reconnecting ${i + 1}/${expiredAccounts.length}...</span>`;

        console.log(`[Quick Reconnect] Reconnecting account ${account.id}: ${account.channelName}`);

        // Use existing OAuth reconnect function
        await reconnectAccountOAuth(account.id, account.channelName);

        successCount++;
        console.log(`[Quick Reconnect] ✓ Account ${account.id} reconnected successfully`);

        // Wait 2 seconds between reconnects to avoid overwhelming the server
        if (i < expiredAccounts.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      } catch (err) {
        console.error(`[Quick Reconnect] Failed to reconnect ${account.channelName}:`, err);
        failCount++;
      }
    }

    // Show result
    if (successCount > 0) {
      showToast(`✅ ${successCount} akun berhasil reconnect!`, 'success');
      console.log(`[Quick Reconnect] Complete: ${successCount} success, ${failCount} failed`);

      // Reload page after 1.5 seconds to refresh status
      setTimeout(() => {
        location.reload();
      }, 1500);
    } else {
      showToast(`❌ Gagal reconnect akun. Silakan coba manual.`, 'error');
      btn.disabled = false;
      btn.innerHTML = originalHTML;
    }

  } catch (error) {
    console.error('[Quick Reconnect] Error:', error);
    showToast('Error: ' + error.message, 'error');
    btn.disabled = false;
    btn.innerHTML = originalHTML;
  }
}

/**
 * Dismiss expired token alert banner and show minimized badge
 * Badge remains visible and can be clicked to expand alert again
 */
function dismissExpiredAlertWithBadge() {
  const alert = document.getElementById('expiredTokenAlert');
  const badge = document.getElementById('expiredTokenBadge');

  if (!alert) return;

  // Animate fade out alert
  alert.style.transition = 'opacity 0.3s, transform 0.3s';
  alert.style.opacity = '0';
  alert.style.transform = 'translateY(-10px)';

  setTimeout(() => {
    alert.style.display = 'none';
    alert.style.opacity = '1';
    alert.style.transform = 'translateY(0)';

    // Show badge with fade in animation
    if (badge) {
      badge.classList.remove('hidden');
      badge.style.opacity = '0';
      badge.style.transition = 'opacity 0.3s';

      setTimeout(() => {
        badge.style.opacity = '1';
      }, 10);
    }
  }, 300);

  console.log('[Quick Reconnect] Alert dismissed, badge indicator shown');
}

/**
 * Show expired token alert from badge
 * Expands the full alert and hides the badge
 */
function showExpiredAlert() {
  const alert = document.getElementById('expiredTokenAlert');
  const badge = document.getElementById('expiredTokenBadge');

  if (!alert) return;

  // Hide badge with fade out
  if (badge) {
    badge.style.transition = 'opacity 0.3s';
    badge.style.opacity = '0';

    setTimeout(() => {
      badge.classList.add('hidden');
      badge.style.opacity = '1';
    }, 300);
  }

  // Show alert with fade in
  alert.style.display = 'block';
  alert.style.opacity = '0';
  alert.style.transition = 'opacity 0.3s, transform 0.3s';
  alert.style.transform = 'translateY(-10px)';

  setTimeout(() => {
    alert.style.opacity = '1';
    alert.style.transform = 'translateY(0)';
  }, 10);

  console.log('[Quick Reconnect] Alert expanded from badge');
}

/**
 * Auto-detect expired tokens on page load
 * Show alert banner if expired accounts exist
 */
function checkExpiredTokensOnLoad() {
  // Check token status after 2 seconds (let page load first)
  setTimeout(async () => {
    try {
      const response = await fetch('/api/youtube/token-status', {
        headers: { 'X-CSRF-Token': getCsrfToken() }
      });

      if (!response.ok) {
        console.warn('[Quick Reconnect] Failed to check token status');
        return;
      }

      const status = await response.json();
      const expired = status.accounts?.filter(a =>
        a.tokenStatus === 'expired' || a.tokenStatus === 'error'
      ) || [];

      if (expired.length > 0) {
        console.warn(`[Quick Reconnect] ⚠️ ${expired.length} akun expired:`, expired);
        // Alert banner will be shown from EJS template

        // If alert banner exists but was hidden, show it
        const alert = document.getElementById('expiredTokenAlert');
        if (alert && alert.style.display === 'none') {
          alert.style.display = 'block';
        }
      } else {
        console.log('[Quick Reconnect] All accounts are active ✓');
      }
    } catch (err) {
      console.error('[Quick Reconnect] Error checking token status:', err);
    }
  }, 2000);
}

// Run check on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', checkExpiredTokensOnLoad);
} else {
  checkExpiredTokensOnLoad();
}

console.log('[Quick Reconnect] Feature loaded ✓');


// ============================================
// JSON Credentials Auto-Fill Feature
// ============================================

/**
 * Extract credentials from Google OAuth JSON
 * Supports both "web" and "installed" client types
 */
function extractCredentialsFromJson(jsonText) {
  try {
    const data = JSON.parse(jsonText);

    // Support multiple formats:
    // 1. Direct web/installed format: { "web": { "client_id": "...", "client_secret": "..." } }
    // 2. Wrapper format: { "installed": { ... } }
    // 3. Already extracted: { "client_id": "...", "client_secret": "..." }

    let clientId = '';
    let clientSecret = '';

    if (data.web) {
      clientId = data.web.client_id || '';
      clientSecret = data.web.client_secret || '';
    } else if (data.installed) {
      clientId = data.installed.client_id || '';
      clientSecret = data.installed.client_secret || '';
    } else if (data.client_id && data.client_secret) {
      clientId = data.client_id;
      clientSecret = data.client_secret;
    }

    return { clientId, clientSecret };
  } catch (error) {
    console.error('[JSON Parse] Error:', error);
    return { clientId: '', clientSecret: '' };
  }
}

/**
 * Auto-fill credentials from JSON into form fields
 */
function autoFillCredentials(clientId, clientSecret, formType = 'main') {
  if (!clientId && !clientSecret) {
    if (typeof showToast === 'function') {
      showToast('No valid credentials found in JSON', 'error');
    }
    return false;
  }

  // Auto-detect modal vs main if needed
  let isModal = (formType === 'modal');
  if (!isModal) {
    const addAccountModal = document.getElementById('addAccountModal');
    const isModalOpen = addAccountModal && !addAccountModal.classList.contains('hidden') && addAccountModal.style.display !== 'none';
    if (isModalOpen || (!document.getElementById('clientId') && document.getElementById('newClientId'))) {
      isModal = true;
    }
  }

  let clientIdField, clientSecretField;

  if (isModal) {
    clientIdField = document.getElementById('newClientId') || document.getElementById('clientId');
    clientSecretField = document.getElementById('newClientSecret') || document.getElementById('clientSecret');
  } else {
    clientIdField = document.getElementById('clientId') || document.getElementById('newClientId');
    clientSecretField = document.getElementById('clientSecret') || document.getElementById('newClientSecret');
  }

  if (clientIdField && clientId) {
    clientIdField.value = clientId;
    try {
      clientIdField.dispatchEvent(new Event('input', { bubbles: true }));
      clientIdField.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { }
  }

  if (clientSecretField && clientSecret) {
    clientSecretField.value = clientSecret;
    try {
      clientSecretField.dispatchEvent(new Event('input', { bubbles: true }));
      clientSecretField.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { }
  }

  // Visual feedback
  if (clientIdField) clientIdField.classList.add('border-green-500');
  if (clientSecretField) clientSecretField.classList.add('border-green-500');

  setTimeout(() => {
    if (clientIdField) clientIdField.classList.remove('border-green-500');
    if (clientSecretField) clientSecretField.classList.remove('border-green-500');
  }, 2000);

  // Show success badge
  const badgeId = isModal ? 'modalJsonSuccessBadge' : 'jsonSuccessBadge';
  const badge = document.getElementById(badgeId) || document.getElementById('modalJsonSuccessBadge') || document.getElementById('jsonSuccessBadge');
  if (badge) {
    badge.classList.remove('hidden');
    setTimeout(() => badge.classList.add('hidden'), 5000);
  }

  // Show extracted card
  showExtractedCredentialsCard(clientId, clientSecret, isModal);

  if (typeof showToast === 'function') {
    showToast('✅ Credentials auto-filled from JSON!', 'success');
  }
  return true;
}

/**
 * Show extracted credentials preview card
 */
function showExtractedCredentialsCard(clientId, clientSecret, isModal = false) {
  const cardId = isModal ? 'modalJsonExtractedCard' : 'jsonExtractedCard';
  let card = document.getElementById(cardId);
  if (!card) {
    card = isModal ? document.getElementById('jsonExtractedCard') : document.getElementById('modalJsonExtractedCard');
  }
  if (!card) return;

  const maskedSecret = clientSecret ? (clientSecret.length > 10 ? clientSecret.substring(0, 10) + '...' : clientSecret) : '';

  card.innerHTML = `
    <div class="flex items-start gap-2">
      <i class="ti ti-circle-check text-green-400 text-lg mt-0.5"></i>
      <div class="flex-1 min-w-0">
        <p class="text-xs font-semibold text-green-300 mb-1.5">✓ JSON berhasil diproses!</p>
        <div class="space-y-1 text-[11px]">
          <div class="flex items-center gap-2">
            <span class="text-gray-400 w-16">Client ID:</span>
            <code class="text-white bg-dark-700 px-1.5 py-0.5 rounded font-mono truncate flex-1">${clientId}</code>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-gray-400 w-16">Secret:</span>
            <code class="text-white bg-dark-700 px-1.5 py-0.5 rounded font-mono">${maskedSecret}</code>
          </div>
        </div>
      </div>
    </div>
  `;
  card.classList.remove('hidden');
}

/**
 * Handle JSON file upload via button
 */
function handleJsonFileUpload(event, isModal = null) {
  const file = event.target && event.target.files && event.target.files[0];
  if (!file) return;

  if (!file.name.endsWith('.json')) {
    if (typeof showToast === 'function') showToast('Please upload a .json file', 'error');
    try { event.target.value = ''; } catch (e) { }
    return;
  }

  // Determine if upload is within modal
  if (isModal === null) {
    const addAccountModal = document.getElementById('addAccountModal');
    const isModalVisible = addAccountModal && !addAccountModal.classList.contains('hidden') && addAccountModal.style.display !== 'none';
    const isInsideModal = event.target && event.target.closest && event.target.closest('#addAccountModal');
    isModal = Boolean(isInsideModal || isModalVisible || (!document.getElementById('clientId') && document.getElementById('newClientId')));
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const jsonText = e.target.result;
    const { clientId, clientSecret } = extractCredentialsFromJson(jsonText);

    if (clientId && clientSecret) {
      autoFillCredentials(clientId, clientSecret, isModal ? 'modal' : 'main');
    } else {
      if (typeof showToast === 'function') {
        showToast('Invalid JSON format. Please upload client_secret.json from Google Cloud Console', 'error');
      }
    }
    try { event.target.value = ''; } catch (err) { }
  };

  reader.onerror = () => {
    if (typeof showToast === 'function') showToast('Failed to read file', 'error');
    try { event.target.value = ''; } catch (err) { }
  };

  reader.readAsText(file);
}

/**
 * Handle drag over event
 */
function handleJsonDragOver(event, isModal = null) {
  event.preventDefault();
  event.stopPropagation();
  const zoneId = (isModal || (event.currentTarget && event.currentTarget.id === 'modalJsonDropZone')) ? 'modalJsonDropZone' : 'jsonDropZone';
  const dropZone = (event.currentTarget && event.currentTarget.id ? event.currentTarget : document.getElementById(zoneId)) || document.getElementById('jsonDropZone') || document.getElementById('modalJsonDropZone');
  if (dropZone) {
    dropZone.classList.add('border-red-500', 'bg-red-500/10');
  }
}

/**
 * Handle drag leave event
 */
function handleJsonDragLeave(event, isModal = null) {
  event.preventDefault();
  event.stopPropagation();
  const zoneId = (isModal || (event.currentTarget && event.currentTarget.id === 'modalJsonDropZone')) ? 'modalJsonDropZone' : 'jsonDropZone';
  const dropZone = (event.currentTarget && event.currentTarget.id ? event.currentTarget : document.getElementById(zoneId)) || document.getElementById('jsonDropZone') || document.getElementById('modalJsonDropZone');
  if (dropZone) {
    dropZone.classList.remove('border-red-500', 'bg-red-500/10');
  }
}

/**
 * Handle file drop event
 */
function handleJsonDrop(event, isModal = null) {
  event.preventDefault();
  event.stopPropagation();

  if (isModal === null) {
    const addAccountModal = document.getElementById('addAccountModal');
    const isModalVisible = addAccountModal && !addAccountModal.classList.contains('hidden') && addAccountModal.style.display !== 'none';
    const isInsideModal = event.target && event.target.closest && event.target.closest('#addAccountModal');
    isModal = Boolean(isInsideModal || isModalVisible || (event.currentTarget && event.currentTarget.id === 'modalJsonDropZone'));
  }

  const zoneId = isModal ? 'modalJsonDropZone' : 'jsonDropZone';
  const dropZone = (event.currentTarget && event.currentTarget.id ? event.currentTarget : document.getElementById(zoneId)) || document.getElementById('jsonDropZone') || document.getElementById('modalJsonDropZone');
  if (dropZone) {
    dropZone.classList.remove('border-red-500', 'bg-red-500/10');
  }

  const files = event.dataTransfer ? event.dataTransfer.files : [];
  if (!files || files.length === 0) return;

  const file = files[0];
  if (!file.name.endsWith('.json')) {
    if (typeof showToast === 'function') showToast('Please drop a .json file', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const jsonText = e.target.result;
    const { clientId, clientSecret } = extractCredentialsFromJson(jsonText);

    if (clientId && clientSecret) {
      autoFillCredentials(clientId, clientSecret, isModal ? 'modal' : 'main');
    } else {
      if (typeof showToast === 'function') {
        showToast('Invalid JSON format. Please use client_secret.json from Google Cloud Console', 'error');
      }
    }
  };

  reader.onerror = () => {
    if (typeof showToast === 'function') showToast('Failed to read file', 'error');
  };

  reader.readAsText(file);
}

/**
 * Setup paste event listeners for JSON auto-fill
 */
function setupJsonPasteListeners() {
  // Main form fields
  const mainClientId = document.getElementById('clientId');
  const mainClientSecret = document.getElementById('clientSecret');

  // Modal form fields
  const modalClientId = document.getElementById('newClientId');
  const modalClientSecret = document.getElementById('newClientSecret');

  // Add paste listeners
  [mainClientId, mainClientSecret].forEach(field => {
    if (field) {
      field.addEventListener('paste', (e) => {
        setTimeout(() => {
          const pastedText = field.value;
          if (pastedText.includes('{') && pastedText.includes('client_id')) {
            const { clientId, clientSecret } = extractCredentialsFromJson(pastedText);
            if (clientId && clientSecret) {
              autoFillCredentials(clientId, clientSecret, 'main');
            }
          }
        }, 10);
      });
    }
  });

  [modalClientId, modalClientSecret].forEach(field => {
    if (field) {
      field.addEventListener('paste', (e) => {
        setTimeout(() => {
          const pastedText = field.value;
          if (pastedText.includes('{') && pastedText.includes('client_id')) {
            const { clientId, clientSecret } = extractCredentialsFromJson(pastedText);
            if (clientId && clientSecret) {
              autoFillCredentials(clientId, clientSecret, 'modal');
            }
          }
        }, 10);
      });
    }
  });
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  console.log('[JSON Auto-Fill] Setting up paste listeners...');
  setupJsonPasteListeners();
});

// ==========================================
// Auto-Pilot Campaign Studio Handlers
// ==========================================

async function openAutoPilotCampaignModal() {
  console.log('[AutoPilot] Opening Auto-Pilot Campaign Studio modal...');
  const modal = document.getElementById('autoPilotCampaignModal');
  if (!modal) {
    console.error('[AutoPilot] Modal element #autoPilotCampaignModal not found in DOM');
    showToast('Auto-Pilot Studio modal tidak ditemukan di halaman. Harap refresh halaman.', 'error');
    return;
  }

  // Force show modal using both class removal and inline style display for 100% reliability
  modal.classList.remove('hidden');
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';

  // Populate accounts & form options safely
  try {
    await populateAutoPilotAccounts();
    await Promise.allSettled([
      loadAutoPilotVideos('single'),
      loadAutoPilotAudios('original'),
      loadAutoPilotTitleFolders(),
      loadAutoPilotThumbnailFolders()
    ]);
  } catch (err) {
    console.error('[AutoPilot] Modal init error:', err);
  }
}

function closeAutoPilotCampaignModal() {
  const modal = document.getElementById('autoPilotCampaignModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
    document.body.style.overflow = '';
  }
}

async function populateAutoPilotAccounts() {
  const select = document.getElementById('autoPilotAccountId');
  if (!select) return;

  try {
    const res = await fetch('/api/youtube/accounts', { headers: { 'X-CSRF-Token': getCsrfToken() } });
    const data = await res.json();
    const accounts = data.accounts || [];

    if (Array.isArray(accounts) && accounts.length > 0) {
      select.innerHTML = accounts.map(a => `<option value="${a.id}">${escapeHtml(a.channelName || 'YouTube Channel #' + a.id)}</option>`).join('');
    } else {
      select.innerHTML = '<option value="">-- Belum Ada Akun Terhubung (Connect Akun Dulu) --</option>';
    }
  } catch (err) {
    console.error('[AutoPilot] Error fetching accounts:', err);
  }
}

async function loadAutoPilotVideos(videoType) {
  const select = document.getElementById('autoPilotVideoSelect');
  if (!select) return;
  select.innerHTML = '<option value="">Loading video list...</option>';

  try {
    if (videoType === 'single') {
      const res = await fetch('/api/videos', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const videos = data.videos || data || [];
      if (Array.isArray(videos) && videos.length > 0) {
        select.innerHTML = videos.map(v => `<option value="${v.id}">${v.title || v.filename || 'Video #' + v.id}</option>`).join('');
      } else {
        select.innerHTML = '<option value="">-- Tidak ada video di galeri --</option>';
      }
    } else if (videoType === 'playlist') {
      const res = await fetch('/api/playlists', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const playlists = data.playlists || data || [];
      if (Array.isArray(playlists) && playlists.length > 0) {
        select.innerHTML = playlists.map(p => `<option value="${p.id}">${p.name || 'Playlist #' + p.id}</option>`).join('');
      } else {
        select.innerHTML = '<option value="">-- Tidak ada playlist video --</option>';
      }
    } else if (videoType === 'folder') {
      const res = await fetch('/api/videos/folders', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const folders = data.folders || data || [];
      if (Array.isArray(folders) && folders.length > 0) {
        select.innerHTML = folders.map(f => `<option value="${f.id}">${f.name || 'Folder #' + f.id}</option>`).join('');
      } else {
        select.innerHTML = '<option value="all">Semua Video Galeri (All)</option>';
      }
    }
  } catch (err) {
    console.error('[AutoPilot] Error loading videos:', err);
    select.innerHTML = '<option value="">Failed to load videos</option>';
  }
}

function onAutoPilotVideoTypeChange(videoType) {
  loadAutoPilotVideos(videoType);
}

async function loadAutoPilotAudios(audioType) {
  const container = document.getElementById('autoPilotAudioSelectContainer');
  const select = document.getElementById('autoPilotAudioSelect');
  if (!container || !select) return;

  if (audioType === 'original') {
    container.classList.add('hidden');
    select.removeAttribute('required');
    return;
  }

  container.classList.remove('hidden');
  select.setAttribute('required', 'true');
  select.innerHTML = '<option value="">Loading audio list...</option>';

  try {
    if (audioType === 'single_audio') {
      const res = await fetch('/api/audios', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const audios = data.audios || data || [];
      if (Array.isArray(audios) && audios.length > 0) {
        select.innerHTML = audios.map(a => `<option value="${a.id}">${a.title || a.filename || 'Audio #' + a.id}</option>`).join('');
      } else {
        select.innerHTML = '<option value="">-- Tidak ada audio di galeri --</option>';
      }
    } else if (audioType === 'audio_playlist') {
      const res = await fetch('/api/playlists', { headers: { 'X-CSRF-Token': getCsrfToken() } });
      const data = await res.json();
      const playlists = data.playlists || data || [];
      if (Array.isArray(playlists) && playlists.length > 0) {
        select.innerHTML = playlists.map(p => `<option value="${p.id}">${p.name || 'Audio Playlist #' + p.id}</option>`).join('');
      } else {
        select.innerHTML = '<option value="">-- Tidak ada playlist audio --</option>';
      }
    }
  } catch (err) {
    console.error('[AutoPilot] Error loading audio:', err);
    select.innerHTML = '<option value="">Failed to load audio</option>';
  }
}

function onAutoPilotAudioTypeChange(audioType) {
  loadAutoPilotAudios(audioType);
}

async function loadAutoPilotTitleFolders() {
  const select = document.getElementById('autoPilotTitleFolderId');
  if (!select) return;
  select.innerHTML = '<option value="">Loading title folders...</option>';

  try {
    const res = await fetch('/api/title-folders', { headers: { 'X-CSRF-Token': getCsrfToken() } });
    const data = await res.json();
    const folders = data.folders || data || [];
    if (Array.isArray(folders) && folders.length > 0) {
      select.innerHTML = folders.map(f => `<option value="${f.id}">${f.folderName || f.name || 'Folder #' + f.id}</option>`).join('');
    } else {
      select.innerHTML = '<option value="">-- Buat Folder Judul Terlebih Dahulu --</option>';
    }
  } catch (err) {
    console.error('[AutoPilot] Error loading title folders:', err);
    select.innerHTML = '<option value="">Failed to load title folders</option>';
  }
}

async function loadAutoPilotThumbnailFolders() {
  const select = document.getElementById('autoPilotThumbnailFolderId');
  if (!select) return;
  select.innerHTML = '<option value="">Loading thumbnail folders...</option>';

  try {
    const res = await fetch('/api/thumbnail-folders', { headers: { 'X-CSRF-Token': getCsrfToken() } });
    const data = await res.json();
    const folders = data.folders || data || [];
    if (Array.isArray(folders) && folders.length > 0) {
      select.innerHTML = folders.map(f => `<option value="${f.id}">${f.name || f.folderName || 'Folder #' + f.id}</option>`).join('');
    } else {
      select.innerHTML = '<option value="">-- Buat Folder Thumbnail Terlebih Dahulu --</option>';
    }
  } catch (err) {
    console.error('[AutoPilot] Error loading thumbnail folders:', err);
    select.innerHTML = '<option value="">Failed to load thumbnail folders</option>';
  }
}

function onAutoPilotScheduleTypeChange(type) {
  const timeContainer = document.getElementById('autoPilotTimeContainer');
  const durationContainer = document.getElementById('autoPilotDurationContainer');
  if (!timeContainer || !durationContainer) return;

  if (type === '247') {
    timeContainer.classList.add('hidden');
    durationContainer.classList.add('hidden');
  } else {
    timeContainer.classList.remove('hidden');
    durationContainer.classList.remove('hidden');
  }
}

async function submitAutoPilotCampaign(event) {
  if (event) event.preventDefault();

  const btn = document.getElementById('submitAutoPilotBtn');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="ti ti-loader animate-spin text-lg"></i> <span>Memproses Kampanye Auto-Pilot...</span>';
  }

  try {
    const form = document.getElementById('autoPilotCampaignForm');
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());

    const response = await fetch('/api/autopilot/create-campaign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': getCsrfToken()
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (data.success) {
      closeAutoPilotCampaignModal();
      showToast('🚀 Kampanye Auto-Pilot 24/7 Berhasil Dibuat & Berjalan!', 'success');
      setTimeout(() => window.location.reload(), 1500);
    } else {
      showToast(data.error || 'Gagal membuat kampanye Auto-Pilot.', 'error');
    }
  } catch (err) {
    console.error('[AutoPilot] Submit error:', err);
    showToast('Terjadi kesalahan saat memproses Auto-Pilot.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
}

// ==========================================
// YouTube API Guide Modal Functions
// ==========================================
function openYouTubeGuideModal() {
  const modal = document.getElementById('youtubeGuideModal');
  if (!modal) {
    console.error('[YouTube Guide] Modal #youtubeGuideModal not found');
    return;
  }
  modal.classList.remove('hidden');
  modal.style.display = 'block';
  document.body.style.overflow = 'hidden';
  switchGuideTab('setup');
}

function closeYouTubeGuideModal() {
  const modal = document.getElementById('youtubeGuideModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.style.display = 'none';
  document.body.style.overflow = '';
}

function switchGuideTab(tabName) {
  const tabs = ['setup', 'production', 'quota'];
  tabs.forEach(t => {
    const btn = document.getElementById(`guide-tab-btn-${t}`);
    const panel = document.getElementById(`guide-panel-${t}`);
    if (btn) {
      if (t === tabName) {
        btn.className = "guide-tab-btn py-2 sm:py-2.5 px-1 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 transition-all duration-150 cursor-pointer touch-manipulation active:scale-95 bg-blue-600 text-white shadow-md shadow-blue-500/25";
      } else {
        btn.className = "guide-tab-btn py-2 sm:py-2.5 px-1 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 transition-all duration-150 cursor-pointer touch-manipulation active:scale-95 text-gray-400 hover:text-gray-200 hover:bg-dark-700/50";
      }
    }
    if (panel) {
      if (t === tabName) {
        panel.classList.remove('hidden');
      } else {
        panel.classList.add('hidden');
      }
    }
  });
}

function copyGuideRedirectUri() {
  const uriEl = document.getElementById('guideRedirectUriText');
  const text = uriEl ? uriEl.innerText.trim() : (window.location.origin + '/api/youtube/oauth/callback');

  const showCopiedFeedback = () => {
    const icon = document.getElementById('copyUriIcon');
    const label = document.getElementById('copyUriText');
    if (icon) icon.className = 'ti ti-check text-xs';
    if (label) label.textContent = 'Copied!';
    if (typeof showToast === 'function') {
      showToast('Redirect URI berhasil disalin ke clipboard!', 'success');
    }
    setTimeout(() => {
      if (icon) icon.className = 'ti ti-copy text-xs';
      if (label) label.textContent = 'Copy';
    }, 2000);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(showCopiedFeedback)
      .catch(() => fallbackCopyGuideText(text, showCopiedFeedback));
  } else {
    fallbackCopyGuideText(text, showCopiedFeedback);
  }
}

function fallbackCopyGuideText(text, callback) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    document.execCommand('copy');
    if (callback) callback();
  } catch (err) {
    if (typeof showToast === 'function') {
      showToast('Gagal menyalin: ' + err.message, 'error');
    }
  }
  document.body.removeChild(textarea);
}

// Global exposure
window.openYouTubeGuideModal = openYouTubeGuideModal;
window.closeYouTubeGuideModal = closeYouTubeGuideModal;
window.switchGuideTab = switchGuideTab;
window.copyGuideRedirectUri = copyGuideRedirectUri;


// ==========================================
// Duplicate Broadcast Functions
// ==========================================

async function openDuplicateBroadcastModal(broadcastId, accountId = null, triggerBtn = null) {
  const modal = document.getElementById('duplicateBroadcastModal');
  if (!modal) {
    console.error('duplicateBroadcastModal not found');
    return;
  }

  // 1. Instant resolution from DOM row first (0ms delay!)
  let broadcast = null;
  const row = (triggerBtn && triggerBtn.closest)
    ? triggerBtn.closest('.broadcast-row, .broadcast-list-item, [data-broadcast-id]')
    : document.querySelector(`.broadcast-row[data-broadcast-id="${broadcastId}"], [data-broadcast-id="${broadcastId}"]`);

  if (row) {
    const raw = row.getAttribute('data-broadcast') || row.querySelector('input.broadcast-checkbox')?.getAttribute('data-broadcast');
    if (raw) {
      try {
        broadcast = typeof raw === 'object' ? raw : JSON.parse(raw);
      } catch (e) {
        try {
          const decoded = raw.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
          broadcast = JSON.parse(decoded);
        } catch (e2) { }
      }
    }
  }

  // 2. Find broadcast data in memory/cache
  if (!broadcast && typeof broadcastsCache !== 'undefined' && broadcastsCache?.data) {
    broadcast = broadcastsCache.data.find(b => String(b.id) === String(broadcastId));
  }

  // 3. Fallback to extracting from row DOM elements
  if (!broadcast && row) {
    const titleEl = row.querySelector('.broadcast-title') || row.querySelector('h3') || row.querySelector('span.text-sm.font-semibold, span.text-sm.font-medium, span.text-white.truncate');
    const streamKeyEl = row.querySelector('.font-mono');
    const privacyEl = row.querySelector('.uppercase');
    broadcast = {
      id: broadcastId,
      accountId: accountId || row.getAttribute('data-account-id') || '',
      title: titleEl ? (titleEl.getAttribute('title') || titleEl.textContent.trim()) : '',
      streamKey: streamKeyEl ? (streamKeyEl.getAttribute('title') || streamKeyEl.textContent.trim().replace(/\.\.\.$/, '')) : '',
      privacyStatus: privacyEl ? privacyEl.textContent.trim().toLowerCase() : 'unlisted',
      description: '',
      streamId: null,
      categoryId: '22'
    };
  }

  // 4. If still not found, minimal fallback
  if (!broadcast) {
    broadcast = {
      id: broadcastId,
      accountId: accountId || '',
      title: 'Broadcast ' + broadcastId,
      privacyStatus: 'unlisted',
      categoryId: '22'
    };
  }

  const resolvedAccountId = accountId || broadcast.accountId || '';

  // Populate modal fields
  const srcIdEl = document.getElementById('duplicateSourceBroadcastId');
  if (srcIdEl) srcIdEl.value = broadcast.id;

  const accIdEl = document.getElementById('duplicateAccountId');
  if (accIdEl) accIdEl.value = resolvedAccountId;

  const titleEl = document.getElementById('duplicateTitle');
  if (titleEl) titleEl.value = (broadcast.title || '') + ' (Copy)';

  const descEl = document.getElementById('duplicateDescription');
  if (descEl) descEl.value = broadcast.description || '';

  const privEl = document.getElementById('duplicatePrivacyStatus');
  if (privEl) privEl.value = broadcast.privacyStatus || 'unlisted';

  const streamIdEl = document.getElementById('duplicateStreamId');
  if (streamIdEl) streamIdEl.value = broadcast.streamId || '';

  const catIdEl = document.getElementById('duplicateCategoryId');
  if (catIdEl) catIdEl.value = broadcast.categoryId || '22';

  const tagsEl = document.getElementById('duplicateTags');
  if (tagsEl) tagsEl.value = JSON.stringify(broadcast.tags || []);

  const thumbEl = document.getElementById('duplicateThumbnailPath');
  if (thumbEl) thumbEl.value = broadcast.thumbnailPath || '';

  const channelNameEl = document.getElementById('duplicateChannelName');
  if (channelNameEl) channelNameEl.textContent = broadcast.channelName || ('Channel #' + resolvedAccountId);

  const streamKeyDisplay = document.getElementById('duplicateStreamKeyDisplay');
  if (streamKeyDisplay) {
    streamKeyDisplay.textContent = broadcast.streamKey ? (broadcast.streamKey.substring(0, 16) + '...') : (broadcast.streamId || 'Auto / Default');
  }

  // Set minimum time and default start time (+1 hour)
  const minDate = new Date(Date.now() + 11 * 60 * 1000);
  const defaultDate = new Date(Date.now() + 60 * 60 * 1000);
  const startTimeInput = document.getElementById('duplicateScheduledStartTime');
  if (startTimeInput) {
    startTimeInput.min = typeof formatDateTimeLocal === 'function' ? formatDateTimeLocal(minDate) : minDate.toISOString().slice(0, 16);
    startTimeInput.value = typeof formatDateTimeLocal === 'function' ? formatDateTimeLocal(defaultDate) : defaultDate.toISOString().slice(0, 16);
  }

  modal.classList.remove('hidden');
  modal.style.setProperty('display', 'block', 'important');
}
window.openDuplicateBroadcastModal = openDuplicateBroadcastModal;

function closeDuplicateBroadcastModal() {
  const modal = document.getElementById('duplicateBroadcastModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
}
window.closeDuplicateBroadcastModal = closeDuplicateBroadcastModal;

function setDuplicateStartTimeOffset(minutes) {
  const targetDate = new Date(Date.now() + minutes * 60 * 1000);
  const startTimeInput = document.getElementById('duplicateScheduledStartTime');
  if (startTimeInput) {
    startTimeInput.value = typeof formatDateTimeLocal === 'function' ? formatDateTimeLocal(targetDate) : targetDate.toISOString().slice(0, 16);
  }
}
window.setDuplicateStartTimeOffset = setDuplicateStartTimeOffset;

async function submitDuplicateBroadcast(event) {
  event.preventDefault();
  const submitBtn = document.getElementById('duplicateSubmitBtn');
  const origBtnContent = submitBtn ? submitBtn.innerHTML : '';

  const title = document.getElementById('duplicateTitle').value.trim();
  const scheduledStartTime = document.getElementById('duplicateScheduledStartTime').value;
  const privacyStatus = document.getElementById('duplicatePrivacyStatus').value;
  const description = document.getElementById('duplicateDescription').value;
  const accountId = document.getElementById('duplicateAccountId').value;
  const streamId = document.getElementById('duplicateStreamId').value;
  const categoryId = document.getElementById('duplicateCategoryId').value;
  const tags = document.getElementById('duplicateTags').value;
  const thumbnailPath = document.getElementById('duplicateThumbnailPath').value;

  if (!title) {
    showToast('Judul siaran wajib diisi', 'error');
    return;
  }
  if (!scheduledStartTime) {
    showToast('Waktu mulai siaran wajib diisi', 'error');
    return;
  }

  // Validate scheduled start time (at least 10 minutes in future)
  const scheduledDate = new Date(scheduledStartTime);
  if (isNaN(scheduledDate.getTime()) || scheduledDate < new Date(Date.now() + 10 * 60 * 1000)) {
    showToast('Waktu mulai harus minimal 10 menit ke depan dari sekarang', 'error');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="ti ti-loader animate-spin"></i> <span>Menduplikasi...</span>';
  }

  try {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('scheduledStartTime', new Date(scheduledStartTime).toISOString());
    formData.append('privacyStatus', privacyStatus);
    formData.append('description', description);
    if (accountId) formData.append('accountId', accountId);
    if (streamId) formData.append('streamId', streamId);
    if (categoryId) formData.append('categoryId', categoryId);
    if (tags) formData.append('tags', tags);
    if (thumbnailPath) formData.append('thumbnailPath', thumbnailPath);
    formData.append('enableAutoStart', 'true');
    formData.append('enableAutoStop', 'false');

    const response = await fetch('/api/youtube/broadcasts', {
      method: 'POST',
      headers: {
        'X-CSRF-Token': getCsrfToken()
      },
      body: formData
    });

    const data = await response.json();

    if (data.success) {
      showToast('Siaran berhasil diduplikat!', 'success');
      closeDuplicateBroadcastModal();

      // Clear cache and refresh list in background
      if (typeof window.refreshStudioAndControlRoom === 'function') {
        window.refreshStudioAndControlRoom();
      } else {
        if (typeof broadcastsCache !== 'undefined' && broadcastsCache) {
          broadcastsCache.data = null;
          broadcastsCache.timestamp = null;
        }
        if (typeof window.loadStreams === 'function') window.loadStreams();
        if (typeof refreshBroadcasts === 'function') refreshBroadcasts({ silent: true });
      }
    } else {
      showToast(data.error || 'Gagal menduplikat siaran', 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnContent;
      }
    }
  } catch (error) {
    console.error('Error duplicating broadcast:', error);
    showToast('Terjadi kesalahan saat menduplikat siaran', 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origBtnContent;
    }
  }
}
window.submitDuplicateBroadcast = submitDuplicateBroadcast;

// Realtime Clock Helper for Broadcast Modal (WIB & Date toggle - matching Control Room)
let broadcastModalShowDate = false;

function updateBroadcastModalClock() {
  const el = document.getElementById('broadcastClockText');
  const icon = document.getElementById('broadcastClockIcon');
  if (!el) return;

  const now = new Date();
  const options = { timeZone: 'Asia/Jakarta' };

  const isDate = typeof window.broadcastShowDate !== 'undefined' ? window.broadcastShowDate : broadcastModalShowDate;

  if (isDate) {
    const day = String(now.toLocaleString('id-ID', { ...options, day: '2-digit' })).padStart(2, '0');
    const month = String(now.toLocaleString('id-ID', { ...options, month: '2-digit' })).padStart(2, '0');
    const year = now.toLocaleString('id-ID', { ...options, year: 'numeric' });
    el.textContent = `${day}/${month}/${year}`;
    if (icon) icon.className = 'ti ti-calendar text-primary text-base sm:text-lg font-loaded';
  } else {
    const timeStr = now.toLocaleTimeString('id-ID', {
      ...options,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    el.textContent = timeStr + ' WIB';
    if (icon) icon.className = 'ti ti-clock text-primary text-base sm:text-lg font-loaded';
  }
}

function toggleBroadcastClock(event) {
  if (event && event.stopPropagation) event.stopPropagation();
  if (typeof window.updateRealtimeClock === 'function') {
    window.broadcastShowDate = !window.broadcastShowDate;
    window.updateRealtimeClock();
    return;
  }
  broadcastModalShowDate = !broadcastModalShowDate;
  updateBroadcastModalClock();
}

if (!window.toggleBroadcastClock) {
  window.toggleBroadcastClock = toggleBroadcastClock;
}
window.updateBroadcastModalClock = updateBroadcastModalClock;

if (!window._broadcastClockInterval) {
  window._broadcastClockInterval = setInterval(() => {
    if (typeof window.updateRealtimeClock !== 'function') {
      updateBroadcastModalClock();
    }
  }, 1000);
}
