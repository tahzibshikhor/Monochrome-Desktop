/* Monochrome Desktop Renderer */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [5, 4, 3, 1, 0, 0, 0, 1, 2, 2],
  Vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  Acoustic: [2, 1, 1, 0, 1, 1, 2, 2, 2, 1],
  Electronic: [4, 3, 1, 0, -1, 1, 2, 3, 4, 4],
  Rock: [4, 3, 1, -1, -1, 0, 2, 3, 3, 3],
};

const VIZ_PRESETS = ['LCD Pixels', 'Particles', 'Unknown Pleasures', 'Radial Bars', 'Wave'];

const state = {
  library: { liked: [], albums: [], artists: [], history: [], searches: [], quality: 'LOSSLESS', autoplay: true },
  playlists: { playlists: [], pinned: [], folders: [] },
  home: { songs: { items: [] }, albums: { items: [] }, artists: { items: [] }, genres: [], explore: {} },
  downloads: { items: [], settings: {}, totalBytes: 0, completed: 0, pending: 0, failed: 0 },
  account: { signedIn: false, user: null, profile: null },
  syncStatus: { syncing: false, lastSynced: 0, error: null },
  apiRoot: '',
  isDefaultApiRoot: true,

  // Navigation
  historyStack: [],
  historyIndex: -1,
  homeTab: 'home',
  selectedGenre: 0,
  editorsPicks: null,
  libraryTab: 'liked',
  searchQuery: '',
  searchResults: null,
  searchLoading: false,
  searchError: null,

  // Playback
  queue: [],
  queueIndex: -1,
  shuffle: false,
  repeat: 'off', // off | all | one
  currentStream: null,
  lyrics: null,
  lyricsLoading: false,
  showTranslation: false,
  showRomanized: false,
  translating: false,
  romanizing: false,
  drawerOpen: false,
  drawerTab: 'queue',

  // Focus Mode & Visualizer
  focusOpen: false,
  focusLyrics: false,
  focusClean: false,
  vizEnabled: false,
  vizPresetIdx: 0,
  vizAutoCycle: false,
  vizColors: [[255, 255, 255], [210, 210, 230], [160, 170, 200]],

  // EQ & Analyser
  eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPreset: 'Flat',
  audioCtx: null,
  eqFilters: [],
  analyser: null,
  connect: { connected: false, devices: [], active: null, activeName: null, remote: null, remoteAtMs: 0 },
  connectEnabled: (() => { try { return localStorage.getItem('mono.connectEnabled') !== '0'; } catch { return true; } })(),
  connectDeviceName: (() => { try { return localStorage.getItem('mono.connectDeviceName') || 'Monochrome Desktop'; } catch { return 'Monochrome Desktop'; } })(),
  connectDeviceId: (() => {
    try {
      let id = localStorage.getItem('mono.connectDeviceId');
      if (!id) { id = 'desk-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('mono.connectDeviceId', id); }
      return id;
    } catch { return 'desk-' + Date.now().toString(36); }
  })(),
};

const audio = $('#audio-el');
const preloadAudio = $('#audio-preload');
let preloaded = null; // { trackId, quality, stream, srcUrl, lyrics }
let preloadInFlight = null; // trackId currently preloading
let nextShuffledIndex = null;
let lastPlaybackSaveAt = 0;
let pendingRestorePosition = 0;
let restoredNeedsStreamLoad = false;

function saveVolumeState(pct, muted = audio.muted) {
  try {
    localStorage.setItem('mono.volume', String(Math.max(0, Math.min(100, Math.round(pct)))));
    localStorage.setItem('mono.muted', muted ? '1' : '0');
  } catch {}
}

function savePlaybackState(force = false) {
  const now = Date.now();
  if (!force && now - lastPlaybackSaveAt < 2000) return;
  lastPlaybackSaveAt = now;
  try {
    const tr = currentTrack();
    if (!tr || !state.queue.length) return;
    const pos = restoredNeedsStreamLoad
      ? Number(pendingRestorePosition || 0)
      : Number(audio.currentTime || 0);
    const dur = isFinite(audio.duration) && audio.duration > 0
      ? Number(audio.duration)
      : Number(tr.duration || (tr.durationMs ? tr.durationMs / 1000 : 0) || 0);
    // Keep up to 100 tracks centered around queueIndex
    let start = 0;
    let q = state.queue;
    let idx = state.queueIndex;
    if (q.length > 100) {
      start = Math.max(0, Math.min(idx - 25, q.length - 100));
      q = q.slice(start, start + 100);
      idx = idx - start;
    }
    const payload = {
      queue: q,
      queueIndex: idx,
      position: Math.max(0, pos),
      duration: Math.max(0, dur),
      shuffle: Boolean(state.shuffle),
      repeat: state.repeat || 'off',
      savedAt: now,
    };
    localStorage.setItem('mono.playbackState', JSON.stringify(payload));
  } catch {}
}

function restorePlaybackState() {
  try {
    const raw = localStorage.getItem('mono.playbackState');
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || !Array.isArray(saved.queue) || !saved.queue.length) return;
    const idx = Math.max(0, Math.min(Number(saved.queueIndex || 0), saved.queue.length - 1));
    const tr = saved.queue[idx];
    if (!tr || !tr.id) return;

    state.queue = saved.queue;
    state.queueIndex = idx;
    state.shuffle = Boolean(saved.shuffle);
    state.repeat = ['off', 'all', 'one'].includes(saved.repeat) ? saved.repeat : 'off';
    pendingRestorePosition = Math.max(0, Number(saved.position || 0));
    restoredNeedsStreamLoad = true;

    const btnShuf = $('#btn-shuffle');
    const fShuf = $('#focus-shuffle');
    if (btnShuf) btnShuf.classList.toggle('active', state.shuffle);
    if (fShuf) fShuf.classList.toggle('active', state.shuffle);
    const btnRep = $('#btn-repeat');
    const fRep = $('#focus-repeat');
    if (btnRep) {
      btnRep.classList.toggle('active', state.repeat !== 'off');
      btnRep.title = `Repeat: ${state.repeat}`;
    }
    if (fRep) fRep.classList.toggle('active', state.repeat !== 'off');

    updatePlayerUI();
    updateFocusUI();

    const dur = Number(saved.duration || tr.duration || (tr.durationMs ? tr.durationMs / 1000 : 0) || 0);
    const pos = Math.min(dur > 0 ? dur : pendingRestorePosition, pendingRestorePosition);
    const curStr = fmtTime(pos);
    const durStr = fmtTime(dur);
    if ($('#time-current')) $('#time-current').textContent = curStr;
    if ($('#focus-time-cur')) $('#focus-time-cur').textContent = curStr;
    if ($('#time-duration')) $('#time-duration').textContent = durStr;
    if ($('#focus-time-dur')) $('#focus-time-dur').textContent = durStr;
    if (dur > 0) {
      syncSeekSliders(Math.round((pos / dur) * 1000));
    }
  } catch {}
}
let seeking = false;
let toastTimer = null;
let rafLyricsId = null;
let rafVizId = null;
let vizCycleTimer = null;
let vizParticles = [];
let searchSeq = 0;
let searchDebounceTimer = null;

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function fmtMs(ms) { return fmtTime((ms || 0) / 1000); }

function fmtBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0, n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function renderArtistLinksHtml(artists) {
  if (!artists || !artists.length) return 'Unknown artist';
  return artists
    .map((a) => `<a href="#" class="meta-link np-artist-link" data-artist-id="${esc(a.id)}">${esc(a.name)}</a>`)
    .join(', ');
}

function bindNowPlayingLinks(root) {
  $$('.np-artist-link', root).forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      if (!a.dataset.artistId) return;
      if (state.focusOpen) closeFocusMode();
      navigate({ name: 'artist', id: a.dataset.artistId });
    };
  });
  $$('.np-album-link', root).forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      if (!a.dataset.albumId) return;
      if (state.focusOpen) closeFocusMode();
      navigate({ name: 'album', id: a.dataset.albumId });
    };
  });
}

function artistNames(artists) {
  if (!artists || !artists.length) return 'Unknown artist';
  return artists.map((a) => a.name).join(', ');
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function isTrackLiked(id) { return (state.library.liked || []).some((x) => x.track && x.track.id === id); }
function isAlbumSaved(id) { return (state.library.albums || []).some((x) => x.album && x.album.id === id); }
function isArtistSaved(id) { return (state.library.artists || []).some((x) => x.artist && x.artist.id === id); }
function currentTrack() { return state.queue[state.queueIndex] || null; }

/* ==================== Slider White-Fill Helper ==================== */
function setSliderFill(el, pct) {
  if (!el) return;
  const clamped = Math.max(0, Math.min(100, pct));
  el.style.setProperty('--val', clamped + '%');
}

function syncSeekSliders(val1000) {
  const pct = (val1000 / 1000) * 100;
  const s1 = $('#seek-bar');
  const s2 = $('#focus-seek-bar');
  if (s1) { s1.value = val1000; setSliderFill(s1, pct); }
  if (s2) { s2.value = val1000; setSliderFill(s2, pct); }
}

function syncVolumeSliders(volPct) {
  const v1 = $('#volume-bar');
  const v2 = $('#focus-volume-bar');
  const displayPct = audio.muted ? 0 : volPct;
  if (v1) { v1.value = volPct; setSliderFill(v1, displayPct); }
  if (v2) { v2.value = volPct; setSliderFill(v2, displayPct); }
  $('#btn-mute').classList.toggle('active', audio.muted);
  $('#focus-mute').classList.toggle('active', audio.muted);
}

/* ==================== Web Audio EQ + Analyser ==================== */
function ensureAudioGraph() {
  if (state.audioCtx) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createMediaElementSource(audio);
    let node = src;
    state.eqFilters = EQ_FREQS.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = freq;
      f.Q.value = 1.2;
      f.gain.value = state.eqGains[idx] || 0;
      node.connect(f);
      node = f;
      return f;
    });
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    node.connect(analyser);
    analyser.connect(ctx.destination);
    state.analyser = analyser;
    state.audioCtx = ctx;
  } catch (e) {
    console.warn('Web Audio init skipped:', e);
  }
}

function applyEqBand(idx, db) {
  state.eqGains[idx] = db;
  if (state.eqFilters[idx]) state.eqFilters[idx].gain.value = db;
}

/* ==================== Playback Engine ==================== */
function resetPreload() {
  preloaded = null;
  preloadInFlight = null;
  nextShuffledIndex = null;
  if (preloadAudio) {
    preloadAudio.pause();
    preloadAudio.removeAttribute('src');
    preloadAudio.load();
  }
}

function getNextTrackCandidate() {
  if (!state.queue.length || state.repeat === 'one') return null;
  if (state.shuffle && state.queue.length > 1) {
    if (nextShuffledIndex === null || nextShuffledIndex === state.queueIndex || nextShuffledIndex >= state.queue.length) {
      let next = state.queueIndex;
      while (next === state.queueIndex) next = Math.floor(Math.random() * state.queue.length);
      nextShuffledIndex = next;
    }
    return state.queue[nextShuffledIndex] || null;
  }
  if (state.queueIndex + 1 < state.queue.length) return state.queue[state.queueIndex + 1];
  if (state.repeat === 'all') return state.queue[0];
  return null;
}

async function preloadNextTrack(nextTrack) {
  if (!nextTrack) return;
  const quality = (state.library.quality || 'LOSSLESS').toLowerCase();
  if ((preloaded && preloaded.trackId === nextTrack.id && preloaded.quality === quality) || preloadInFlight === nextTrack.id) {
    return;
  }
  preloadInFlight = nextTrack.id;
  try {
    const stream = await window.mono.call('streams.resolve', { trackId: nextTrack.id, quality });
    if (preloadInFlight !== nextTrack.id) return;
    let srcUrl = stream.url;
    if (stream.localPath) {
      srcUrl = 'mono-local://file/?path=' + encodeURIComponent(stream.localPath);
    }
    preloaded = { trackId: nextTrack.id, quality, stream, srcUrl, lyrics: null };
    if (preloadAudio) {
      preloadAudio.muted = true;
      preloadAudio.src = srcUrl;
      preloadAudio.load();
    }
    // Also warm lyrics in the background
    window.mono.call('lyrics.get', { track: nextTrack }).then((lyr) => {
      if (preloaded && preloaded.trackId === nextTrack.id) preloaded.lyrics = lyr;
    }).catch(() => {});
  } catch {
    // Ignore preload errors; normal loadCurrentTrack will retry on track change
  } finally {
    if (preloadInFlight === nextTrack.id) preloadInFlight = null;
  }
}

function maybePreloadNext() {
  if (!isFinite(audio.duration) || audio.duration <= 10) return;
  const remaining = audio.duration - audio.currentTime;
  if (remaining > 20 || remaining <= 0.2) return;
  const nextTrack = getNextTrackCandidate();
  if (nextTrack) preloadNextTrack(nextTrack);
}

async function playTrackList(tracks, startIndex = 0) {
  if (!tracks || !tracks.length) return;
  resetPreload();
  state.queue = tracks.slice();
  state.queueIndex = Math.max(0, Math.min(startIndex, tracks.length - 1));
  await loadCurrentTrack(true);
}

async function loadCurrentTrack(autoplay = true, startAtSec = 0) {
  const track = currentTrack();
  if (!track) return;

  const quality = (state.library.quality || 'LOSSLESS').toLowerCase();
  const hit = preloaded && preloaded.trackId === track.id && preloaded.quality === quality ? preloaded : null;
  resetPreload();
  restoredNeedsStreamLoad = false;
  savePlaybackState(true);

  updatePlayerUI();
  updateFocusUI();
  renderDrawerIfOpen();

  // Fetch lyrics in parallel (or use preloaded lyrics immediately)
  const applyLyrics = async (res) => {
    if (currentTrack()?.id !== track.id) return;
    state.lyrics = res;
    state.lyricsLoading = false;
    refreshLyricsViews();
    if (state.showTranslation && !lyricsHasTranslation(res)) {
      state.translating = true;
      refreshLyricsViews();
      try {
        const tr = await window.mono.call('lyrics.translate', { track });
        if (currentTrack()?.id === track.id && tr) state.lyrics = tr;
      } catch {}
      state.translating = false;
      if (currentTrack()?.id === track.id) refreshLyricsViews();
    }
    if (state.showRomanized && !lyricsHasRomanized(state.lyrics)) {
      state.romanizing = true;
      refreshLyricsViews();
      try {
        const rm = await window.mono.call('lyrics.romanize', { track });
        if (currentTrack()?.id === track.id && rm) state.lyrics = rm;
      } catch {}
      state.romanizing = false;
      if (currentTrack()?.id === track.id) refreshLyricsViews();
    }
  };

  if (hit && hit.lyrics) {
    state.lyrics = hit.lyrics;
    state.lyricsLoading = false;
    refreshLyricsViews();
    applyLyrics(hit.lyrics);
  } else {
    state.lyrics = null;
    state.lyricsLoading = true;
    if (state.drawerOpen && state.drawerTab === 'lyrics') renderDrawer();
    if (state.focusOpen && state.focusLyrics) renderFocusLyrics();
    window.mono.call('lyrics.get', { track }).then(applyLyrics).catch(() => {
      state.lyricsLoading = false;
      refreshLyricsViews();
    });
  }

  try {
    const stream = hit ? hit.stream : await window.mono.call('streams.resolve', { trackId: track.id, quality });
    if (currentTrack()?.id !== track.id) return;
    state.currentStream = stream;

    const label = stream.label || (stream.lossless ? 'FLAC' : 'HIGH');
    const badge = $('#quality-badge');
    badge.textContent = label;
    badge.classList.remove('hidden');
    const fBadge = $('#focus-quality');
    fBadge.textContent = label;
    fBadge.classList.remove('hidden');

    let srcUrl = hit ? hit.srcUrl : stream.url;
    if (!hit && stream.localPath) {
      srcUrl = 'mono-local://file/?path=' + encodeURIComponent(stream.localPath);
    }

    ensureAudioGraph();
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }

    audio.src = srcUrl;
    audio.load();
    if (startAtSec > 0) {
      const seekToSaved = () => {
        if (isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = Math.min(startAtSec, Math.max(0, audio.duration - 0.5));
        }
        audio.removeEventListener('loadedmetadata', seekToSaved);
      };
      if (audio.readyState >= 1) seekToSaved();
      else audio.addEventListener('loadedmetadata', seekToSaved);
    }
    if (autoplay) {
      await audio.play();
      window.mono.call('library.record_play', { track }).catch(() => {});
      window.mono.call('streams.report', { trackId: track.id, ok: true }).catch(() => {});
    }
    updateMediaSession(track);
  } catch (err) {
    toast(`Playback failed: ${err.message || err}`);
    window.mono.call('streams.report', { trackId: track.id, ok: false }).catch(() => {});
  }
}

async function playNext(fromEnded = false) {
  if (!state.queue.length) return;
  if (fromEnded && state.repeat === 'one') {
    audio.currentTime = 0;
    audio.play().catch(() => {});
    return;
  }
  if (state.shuffle && state.queue.length > 1) {
    let next = nextShuffledIndex;
    if (next === null || next === state.queueIndex || next >= state.queue.length) {
      next = state.queueIndex;
      while (next === state.queueIndex) next = Math.floor(Math.random() * state.queue.length);
    }
    nextShuffledIndex = null;
    state.queueIndex = next;
    await loadCurrentTrack(true);
    return;
  }
  if (state.queueIndex + 1 < state.queue.length) {
    state.queueIndex++;
    await loadCurrentTrack(true);
  } else if (state.repeat === 'all') {
    state.queueIndex = 0;
    await loadCurrentTrack(true);
  } else if (fromEnded && state.library.autoplay) {
    const seed = currentTrack();
    if (seed) {
      try {
        const more = await window.mono.call('radio.batch', {
          seeds: [seed],
          queueIds: state.queue.map((t) => t.id),
          limit: 12,
        });
        if (more && more.length) {
          state.queue.push(...more);
          state.queueIndex++;
          await loadCurrentTrack(true);
        }
      } catch {}
    }
  }
}

async function playPrev() {
  if (!state.queue.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  if (state.queueIndex > 0) {
    state.queueIndex--;
    await loadCurrentTrack(true);
  } else if (state.repeat === 'all') {
    state.queueIndex = state.queue.length - 1;
    await loadCurrentTrack(true);
  }
}

function togglePlay() {
  if (!currentTrack()) return;
  if (restoredNeedsStreamLoad || !audio.src) {
    const pos = pendingRestorePosition;
    pendingRestorePosition = 0;
    restoredNeedsStreamLoad = false;
    loadCurrentTrack(true, pos);
    return;
  }
  if (audio.paused) {
    if (state.audioCtx && state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
    audio.play().catch(() => {});
  } else {
    audio.pause();
  }
}

function updateMediaSession(track) {
  if (!('mediaSession' in navigator) || !track) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: artistNames(track.artists),
    album: track.albumTitle || '',
    artwork: track.artwork ? [{ src: track.artwork, sizes: '512x512', type: 'image/jpeg' }] : [],
  });
  navigator.mediaSession.setActionHandler('play', () => audio.play().catch(() => {}));
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
  navigator.mediaSession.setActionHandler('nexttrack', () => playNext(false));
}

function updatePlayStateIcons(isPlaying) {
  $('#icon-play').classList.toggle('hidden', isPlaying);
  $('#icon-pause').classList.toggle('hidden', !isPlaying);
  $('#focus-icon-play').classList.toggle('hidden', isPlaying);
  $('#focus-icon-pause').classList.toggle('hidden', !isPlaying);
  $('#focus-vinyl').classList.toggle('spinning', isPlaying);
  const t = currentTrack();
  window.mono.updateTrayState?.({
    title: t?.title || 'Not Playing',
    artist: t ? (t.artists || []).map((a) => a.name).join(', ') : '',
    playing: Boolean(isPlaying),
  });
}


function isTrackDownloaded(trackId) {
  if (!trackId) return false;
  return (state.downloads.items || []).some((it) => it.track?.id === trackId && (it.state === 'completed' || it.state === 'done'));
}

function updateCurrentDownloadButtons() {
  const t = currentTrack();
  const done = t ? isTrackDownloaded(t.id) : false;
  ['#btn-player-dl', '#btn-focus-dl'].forEach((sel) => {
    const btn = $(sel);
    if (!btn) return;
    btn.disabled = !t;
    btn.classList.toggle('active', done);
    btn.title = !t ? 'Download track' : done ? 'Downloaded' : `Download "${t.title}"`;
  });
}

function triggerCurrentTrackDownload() {
  const t = currentTrack();
  if (!t) return;
  if (isTrackDownloaded(t.id)) {
    toast(`"${t.title}" is already downloaded`);
    return;
  }
  window.mono.call('downloads.download', { tracks: [t] });
  toast(`Downloading "${t.title}"`);
}

function updatePlayerUI() {
  const t = currentTrack();
  const art = $('#player-art');
  const ph = $('#player-art-placeholder');
  const likeBtn = $('#btn-like');

  if (!t) {
    $('#player-title').textContent = 'Not Playing';
    $('#player-artist').textContent = 'Select a track to start listening';
    art.classList.add('hidden');
    ph.classList.remove('hidden');
    likeBtn.disabled = true;
    extractDynamicPalette('');
    window.mono.updateTrayState?.({ title: 'Not Playing', artist: '', playing: false });
    updateCurrentDownloadButtons();
    return;
  }

  const pTitle = $('#player-title');
  pTitle.innerHTML = t.albumId
    ? `<a href="#" class="meta-link np-album-link" data-album-id="${esc(t.albumId)}" title="Go to album">${esc(t.title)}</a>`
    : esc(t.title);
  const pArtist = $('#player-artist');
  pArtist.innerHTML = renderArtistLinksHtml(t.artists);
  bindNowPlayingLinks($('.player-meta'));
  if (t.artwork) {
    art.src = t.artwork;
    art.classList.remove('hidden');
    ph.classList.add('hidden');
    extractDynamicPalette(t.artwork);
  } else {
    art.classList.add('hidden');
    ph.classList.remove('hidden');
    extractDynamicPalette('');
  }
  window.mono.updateTrayState?.({
    title: t.title || 'Not Playing',
    artist: (t.artists || []).map((a) => a.name).join(', '),
    playing: Boolean(state.playing),
  });

  likeBtn.disabled = false;
  const liked = isTrackLiked(t.id);
  likeBtn.classList.toggle('active', liked);
  updateCurrentDownloadButtons();
  likeBtn.querySelector('svg').setAttribute('fill', liked ? 'currentColor' : 'none');

  $$('.track-row').forEach((row) => {
    row.classList.toggle('playing', row.dataset.trackId === t.id);
  });
}

/* ==================== Focus Mode & Visualizer ==================== */

function rgbStr(c, a = 1) {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function renderFocusBackdropAndColors(url) {
  const bgCanvas = $('#focus-bg-canvas');
  const bgFallback = $('#focus-bg');
  if (!bgCanvas) return;
  const ctx = bgCanvas.getContext('2d');
  if (!url) {
    ctx.fillStyle = '#0d0d0d';
    ctx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
    bgFallback.style.background = '#0d0d0d';
    state.vizColors = [[255, 255, 255], [210, 210, 230], [160, 170, 200]];
    return;
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      // 1. Render ultra-smooth 128x128 ambient blurred backdrop (zero GPU tile seams!)
      const w = bgCanvas.width, h = bgCanvas.height;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      ctx.filter = 'blur(18px) saturate(1.45) brightness(0.46)';
      ctx.drawImage(img, -24, -24, w + 48, h + 48);
      ctx.restore();

      // 2. Sample 24x24 grid to extract 3 vibrant colors for the visualizer
      const sample = document.createElement('canvas');
      sample.width = 24; sample.height = 24;
      const sctx = sample.getContext('2d');
      sctx.drawImage(img, 0, 0, 24, 24);
      const data = sctx.getImageData(0, 0, 24, 24).data;

      const buckets = [];
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        if (lum < 0.12 || lum > 0.92) continue;
        // Boost brightness slightly so visualizer pops nicely over dark backdrop
        const boost = lum < 0.45 ? 1.45 : 1.15;
        const br = Math.min(255, Math.round(r * boost + 18));
        const bg = Math.min(255, Math.round(g * boost + 18));
        const bb = Math.min(255, Math.round(b * boost + 18));
        buckets.push({ c: [br, bg, bb], score: sat * 2.2 + lum });
      }
      buckets.sort((a, b) => b.score - a.score);
      const picked = [];
      for (const b of buckets) {
        if (picked.every((p) => Math.hypot(p[0] - b.c[0], p[1] - b.c[1], p[2] - b.c[2]) > 55)) {
          picked.push(b.c);
          if (picked.length === 3) break;
        }
      }
      while (picked.length < 3) {
        picked.push(picked[0] ? [Math.min(255, picked[0][0] + 40), Math.min(255, picked[0][1] + 40), Math.min(255, picked[0][2] + 40)] : [255, 255, 255]);
      }
      state.vizColors = picked;
    } catch {
      // Fallback if CORS blocks pixel reads
      bgFallback.style.background = `radial-gradient(circle at 30% 30%, #2a2a2a, #0a0a0a)`;
    }
  };
  img.src = url;
}

let focusCloseTimer = null;
function openFocusMode() {
  if (!currentTrack()) return;
  clearTimeout(focusCloseTimer);
  state.focusOpen = true;
  const ov = $('#focus-overlay');
  ov.classList.remove('hidden');
  void ov.offsetWidth;
  requestAnimationFrame(() => ov.classList.add('is-open'));
  updateFocusUI();
  if (state.focusLyrics) renderFocusLyrics();
  if (state.vizEnabled) startVisualizer();
  startLyricsLoop();
}

function closeFocusMode() {
  state.focusOpen = false;
  const ov = $('#focus-overlay');
  ov.classList.remove('is-open');
  $('#focus-viz-menu').classList.add('hidden');
  stopVisualizer();
  clearTimeout(focusCloseTimer);
  focusCloseTimer = setTimeout(() => {
    if (!state.focusOpen) ov.classList.add('hidden');
  }, 290);
}

function updateFocusUI() {
  const t = currentTrack();
  if (!t) return;
  $('#focus-title').innerHTML = t.albumId
    ? `<a href="#" class="meta-link np-album-link" data-album-id="${esc(t.albumId)}" title="Go to album">${esc(t.title)}</a>`
    : esc(t.title);
  $('#focus-album').innerHTML = t.albumTitle && t.albumId
    ? `<a href="#" class="meta-link np-album-link" data-album-id="${esc(t.albumId)}">${esc(t.albumTitle)}</a>`
    : esc(t.albumTitle || '');
  $('#focus-artist').innerHTML = renderArtistLinksHtml(t.artists);
  bindNowPlayingLinks($('.focus-meta'));
  if (t.artwork) {
    if ($('#focus-art').dataset.lastSrc !== t.artwork) {
      $('#focus-art').dataset.lastSrc = t.artwork;
      $('#focus-art').src = t.artwork;
      renderFocusBackdropAndColors(t.artwork);
    }
  } else {
    $('#focus-art').dataset.lastSrc = '';
    $('#focus-art').removeAttribute('src');
    renderFocusBackdropAndColors(null);
  }
  const liked = isTrackLiked(t.id);
  const fLike = $('#focus-like');
  fLike.classList.toggle('active', liked);
  fLike.querySelector('svg').setAttribute('fill', liked ? 'currentColor' : 'none');
  $('#focus-shuffle').classList.toggle('active', state.shuffle);
  $('#focus-repeat').classList.toggle('active', state.repeat !== 'off');
  $('#focus-lyrics-btn').classList.toggle('active', state.focusLyrics);
  $('#focus-lyrics-col').classList.toggle('hidden', !state.focusLyrics);
  $('#focus-viz-btn').classList.toggle('active', state.vizEnabled);
}

function renderVizMenu() {
  $('#viz-toggle-check').textContent = state.vizEnabled ? '✓' : '';
  $('#viz-autocycle-check').textContent = state.vizAutoCycle ? '✓' : '';
  const list = $('#viz-preset-list');
  list.innerHTML = VIZ_PRESETS.map(
    (name, idx) => `
    <button class="viz-menu-item viz-preset-opt" data-idx="${idx}">
      <span>${esc(name)}</span>
      <span class="viz-check">${idx === state.vizPresetIdx ? '✓' : ''}</span>
    </button>`
  ).join('');
  $$('.viz-preset-opt', list).forEach((b) => {
    b.onclick = () => {
      state.vizPresetIdx = Number(b.dataset.idx);
      if (!state.vizEnabled) {
        state.vizEnabled = true;
        startVisualizer();
      }
      renderVizMenu();
      updateFocusUI();
    };
  });
}

function startVisualizer() {
  const canvas = $('#focus-viz-canvas');
  canvas.classList.remove('hidden');
  stopVisualizer(false);
  const ctx = canvas.getContext('2d');
  const freqData = new Uint8Array(state.analyser ? state.analyser.frequencyBinCount : 128);
  const timeData = new Uint8Array(state.analyser ? state.analyser.frequencyBinCount : 128);
  vizParticles = Array.from({ length: 56 }, (_, i) => {
    const big = i < 20;
    const speed = big ? 0.00032 : 0.00075;
    return {
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * speed,
      vy: (Math.random() - 0.5) * speed,
      r: big ? 14 + Math.random() * 24 : 2 + Math.random() * 2.5,
      big,
    };
  });

  let frame = 0;
  function draw() {
    if (!state.focusOpen || !state.vizEnabled) return;
    if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    frame++;

    if (state.analyser && !audio.paused) {
      state.analyser.getByteFrequencyData(freqData);
      state.analyser.getByteTimeDomainData(timeData);
    } else {
      // Subtle ambient idle motion when paused or CORS-restricted
      for (let i = 0; i < freqData.length; i++) {
        freqData[i] = audio.paused ? 12 : Math.floor(40 + 35 * Math.sin(frame * 0.05 + i * 0.25));
        timeData[i] = 128 + (audio.paused ? 0 : Math.floor(18 * Math.sin(frame * 0.08 + i * 0.2)));
      }
    }

    const [c0, c1, c2] = state.vizColors;
    const preset = VIZ_PRESETS[state.vizPresetIdx];
    if (preset === 'LCD Pixels') {
      const cols = 48, rows = 24;
      const cw = w / cols, ch = h / rows;
      for (let c = 0; c < cols; c++) {
        const val = freqData[Math.floor((c / cols) * 64)] / 255;
        const lit = Math.floor(val * rows);
        const colColor = c < cols / 3 ? c0 : c < (cols * 2) / 3 ? c1 : c2;
        for (let r = 0; r < lit; r++) {
          ctx.fillStyle = rgbStr(colColor, 0.14 + (r / rows) * 0.42);
          ctx.fillRect(c * cw + 3, h - (r + 1) * ch + 3, cw - 6, ch - 6);
        }
      }
    } else if (preset === 'Particles') {
      const bass = (freqData[1] + freqData[2] + freqData[3]) / (3 * 255);
      vizParticles.forEach((p, idx) => {
        const mult = p.big ? (1 + bass * 1.1) : (1 + bass * 2.0);
        p.x = (p.x + p.vx * mult + 1) % 1;
        p.y = (p.y + p.vy * mult + 1) % 1;
        const px = p.x * w, py = p.y * h;
        const col = state.vizColors[idx % 3];
        if (p.big) {
          const rad = p.r * (1 + bass * 0.55);
          const grad = ctx.createRadialGradient(px, py, 0, px, py, rad);
          grad.addColorStop(0, rgbStr(col, 0.26 + bass * 0.22));
          grad.addColorStop(0.45, rgbStr(col, 0.12 + bass * 0.1));
          grad.addColorStop(1, rgbStr(col, 0));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, p.r * (1 + bass * 0.9), 0, Math.PI * 2);
          ctx.fillStyle = rgbStr(col, 0.28 + bass * 0.42);
          ctx.fill();
        }
      });
    } else if (preset === 'Unknown Pleasures') {
      const lines = 22;
      ctx.lineWidth = 1.6;
      for (let l = 0; l < lines; l++) {
        const col = state.vizColors[Math.floor((l / lines) * 3) % 3];
        ctx.strokeStyle = rgbStr(col, 0.45);
        const yBase = h * 0.22 + (l / lines) * (h * 0.62);
        ctx.beginPath();
        for (let i = 0; i < 64; i++) {
          const x = w * 0.14 + (i / 63) * (w * 0.72);
          const env = Math.sin((i / 63) * Math.PI);
          const amp = (freqData[(i + l * 2) % 64] / 255) * 44 * env * env;
          const y = yBase - amp;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (preset === 'Radial Bars') {
      const cRect = canvas.getBoundingClientRect();
      const vRect = $('#focus-vinyl').getBoundingClientRect();
      const cx = vRect.width ? (vRect.left - cRect.left) + vRect.width / 2 : w / 2;
      const cy = vRect.height ? (vRect.top - cRect.top) + vRect.height / 2 : h * 0.42;
      const baseR = vRect.width ? vRect.width / 2 + 10 : 150;
      const bars = 72;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < bars; i++) {
        const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const len = Math.max(3, (freqData[i % 64] / 255) * 74);
        const t = i / bars;
        const col = t < 0.33 ? c0 : t < 0.66 ? c1 : c2;
        ctx.strokeStyle = rgbStr(col, 0.72);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * baseR, cy + Math.sin(a) * baseR);
        ctx.lineTo(cx + Math.cos(a) * (baseR + len), cy + Math.sin(a) * (baseR + len));
        ctx.stroke();
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, rgbStr(c0, 0.75));
      grad.addColorStop(0.5, rgbStr(c1, 0.75));
      grad.addColorStop(1, rgbStr(c2, 0.75));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < timeData.length; i++) {
        const x = (i / (timeData.length - 1)) * w;
        const y = h / 2 + ((timeData[i] - 128) / 128) * (h * 0.22);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    rafVizId = requestAnimationFrame(draw);
  }
  rafVizId = requestAnimationFrame(draw);
}

function stopVisualizer(hideCanvas = true) {
  if (rafVizId) { cancelAnimationFrame(rafVizId); rafVizId = null; }
  if (hideCanvas) $('#focus-viz-canvas').classList.add('hidden');
}

function updateVizAutoCycle() {
  clearInterval(vizCycleTimer);
  if (state.vizAutoCycle) {
    vizCycleTimer = setInterval(() => {
      if (state.focusOpen && state.vizEnabled) {
        state.vizPresetIdx = (state.vizPresetIdx + 1) % VIZ_PRESETS.length;
        renderVizMenu();
      }
    }, 15000);
  }
}

/* ==================== Word-by-Word Lyrics Rendering & 60fps Sync ==================== */
function lyricsHasTranslation(l) {
  return !!((l?.synced && l.synced.some((x) => x.translation)) || (l?.plainLines && l.plainLines.some((x) => x.translation)));
}

function lyricsHasRomanized(l) {
  return !!((l?.synced && l.synced.some((x) => x.romanized)) || (l?.plainLines && l.plainLines.some((x) => x.romanized)));
}

function refreshLyricsViews() {
  if (state.drawerOpen && state.drawerTab === 'lyrics') renderDrawer();
  if (state.focusOpen && state.focusLyrics) renderFocusLyrics();
  else updateFocusLyricsToolbar();
}

async function toggleLyricsTranslation() {
  const t = currentTrack();
  if (!t || state.translating) return;
  if (state.showTranslation) {
    state.showTranslation = false;
    refreshLyricsViews();
    return;
  }
  state.showTranslation = true;
  if (!lyricsHasTranslation(state.lyrics)) {
    state.translating = true;
    refreshLyricsViews();
    try {
      const res = await window.mono.call('lyrics.translate', { track: t });
      if (currentTrack()?.id === t.id && res) state.lyrics = res;
      if (!lyricsHasTranslation(state.lyrics)) {
        state.showTranslation = false;
        toast('No translation available for this track');
      }
    } catch {
      state.showTranslation = false;
      toast('Translation failed');
    } finally {
      state.translating = false;
    }
  }
  refreshLyricsViews();
}

async function toggleLyricsRomanization() {
  const t = currentTrack();
  if (!t || state.romanizing) return;
  if (state.showRomanized) {
    state.showRomanized = false;
    refreshLyricsViews();
    return;
  }
  state.showRomanized = true;
  if (!lyricsHasRomanized(state.lyrics)) {
    state.romanizing = true;
    refreshLyricsViews();
    try {
      const res = await window.mono.call('lyrics.romanize', { track: t });
      if (currentTrack()?.id === t.id && res) state.lyrics = res;
      if (!lyricsHasRomanized(state.lyrics)) {
        state.showRomanized = false;
        toast('No romanization available for this track');
      }
    } catch {
      state.showRomanized = false;
      toast('Romanization failed');
    } finally {
      state.romanizing = false;
    }
  }
  refreshLyricsViews();
}

function buildLyricsHtml(l, showToolbar = true) {
  if (!l || (l.instrumental && !l.synced && !l.plain)) {
    return `<div class="empty-state">${l?.instrumental ? 'Instrumental track' : 'No lyrics found for this track.'}</div>`;
  }
  const toolbar = showToolbar
    ? `<div class="lyrics-toolbar drawer-lyrics-toolbar">
         <button id="btn-lyr-trans" class="btn lyrics-tool-btn ${state.showTranslation ? 'active' : ''}">${state.translating ? 'Translating...' : 'Translate'}</button>
         <button id="btn-lyr-rom" class="btn lyrics-tool-btn ${state.showRomanized ? 'active' : ''}">${state.romanizing ? 'Romanizing...' : 'Romanize'}</button>
       </div>`
    : '';

  if (l.synced && l.synced.length) {
    const makeInterlude = (startMs, endMs) =>
      `<div class="lyrics-interlude" data-start-ms="${startMs}" data-end-ms="${endMs}">
        <span class="interlude-dot"></span>
        <span class="interlude-dot"></span>
        <span class="interlude-dot"></span>
      </div>`;

    const parts = [];
    if (l.synced[0].timeMs >= 3500) {
      parts.push(makeInterlude(0, l.synced[0].timeMs));
    }
    l.synced.forEach((line, idx) => {
      if (idx > 0) {
        const prev = l.synced[idx - 1];
        const prevEnd = prev.endMs && prev.endMs > prev.timeMs ? prev.endMs : prev.timeMs + 2500;
        const gap = line.timeMs - prevEnd;
        if (gap >= 4000) {
          parts.push(makeInterlude(prevEnd, line.timeMs));
        }
      }
      const hasWords = Array.isArray(line.words) && line.words.length > 0;
      let mainHtml = '';
      if (hasWords) {
        const needsSpaces = !line.words.some((w) => /\s/.test(w.text)) && /\s/.test(line.text || '');
        mainHtml =
          '<div class="lyrics-words">' +
          line.words
            .map(
              (w, wi) =>
                `<span class="lyric-word" data-start-ms="${w.startMs}" data-end-ms="${w.endMs}">${esc(w.text)}${needsSpaces && wi < line.words.length - 1 ? ' ' : ''}</span>`
            )
            .join('') +
          '</div>';
      } else {
        mainHtml = `<div>${esc(line.text)}</div>`;
      }

      const bgHtml =
        Array.isArray(line.background) && line.background.length
          ? '<div class="lyrics-bg-vocals lyrics-words">' +
            line.background
              .map((w) => `<span class="lyric-word" data-start-ms="${w.startMs}" data-end-ms="${w.endMs}">${esc(w.text)}</span>`)
              .join('') +
            '</div>'
          : '';

      parts.push(`
        <div class="lyrics-line ${hasWords ? 'has-words' : 'line-only'} ${line.alignEnd ? 'align-end' : ''}" data-time-ms="${line.timeMs}" data-end-ms="${line.endMs || 0}" data-idx="${idx}">
          ${mainHtml}
          ${bgHtml}
          ${state.showRomanized && line.romanized ? `<div class="lyrics-sub lyrics-rom">${esc(line.romanized)}</div>` : ''}
          ${state.showTranslation && line.translation ? `<div class="lyrics-sub lyrics-trans">${esc(line.translation)}</div>` : ''}
        </div>`);
    });
    return toolbar + parts.join('');
  }

  if (l.plainLines && l.plainLines.length) {
    const plainHtml = l.plainLines
      .map(
        (line) => `
        <div class="lyrics-line line-only active" style="cursor:default;opacity:0.9;">
          <div>${esc(line.text)}</div>
          ${state.showRomanized && line.romanized ? `<div class="lyrics-sub lyrics-rom">${esc(line.romanized)}</div>` : ''}
          ${state.showTranslation && line.translation ? `<div class="lyrics-sub lyrics-trans">${esc(line.translation)}</div>` : ''}
        </div>`
      )
      .join('');
    return toolbar + plainHtml;
  }

  return toolbar + `<pre style="white-space:pre-wrap;font-family:inherit;font-size:15px;line-height:1.7;color:#ddd;">${esc(l.plain || '')}</pre>`;
}

function bindLyricsInteractions(container) {
  $$('.lyrics-interlude', container).forEach((el) => {
    el.onclick = () => {
      audio.currentTime = Number(el.dataset.startMs) / 1000;
      syncLyricsInContainer(container);
    };
  });
  $$('.lyrics-line', container).forEach((el) => {
    if (el.dataset.timeMs === undefined) return;
    el.onclick = () => {
      audio.currentTime = Number(el.dataset.timeMs) / 1000;
      syncLyricsInContainer(container);
    };
  });
  const trBtn = $('#btn-lyr-trans', container);
  if (trBtn) trBtn.onclick = () => toggleLyricsTranslation();
  const romBtn = $('#btn-lyr-rom', container);
  if (romBtn) romBtn.onclick = () => toggleLyricsRomanization();
}

function updateFocusLyricsToolbar() {
  const l = state.lyrics;
  const hasLyrics = !!(l && (l.synced?.length || l.plain || l.plainLines?.length));
  const bar = $('#focus-lyrics-toolbar');
  if (bar) bar.classList.toggle('hidden', !hasLyrics);
  const tBtn = $('#focus-lyr-trans');
  const rBtn = $('#focus-lyr-rom');
  if (tBtn) {
    tBtn.classList.toggle('active', state.showTranslation);
    tBtn.textContent = state.translating ? 'Translating...' : 'Translate';
  }
  if (rBtn) {
    rBtn.classList.toggle('active', state.showRomanized);
    rBtn.textContent = state.romanizing ? 'Romanizing...' : 'Romanize';
  }
  const dRom = $('#drawer-lyr-rom');
  const dTrans = $('#drawer-lyr-trans');
  const showDrawerLyrIcons = state.drawerTab === 'lyrics' && hasLyrics;
  if (dRom) {
    dRom.classList.toggle('hidden', !showDrawerLyrIcons);
    dRom.classList.toggle('active', state.showRomanized);
    dRom.classList.toggle('loading', state.romanizing);
  }
  if (dTrans) {
    dTrans.classList.toggle('hidden', !showDrawerLyrIcons);
    dTrans.classList.toggle('active', state.showTranslation);
    dTrans.classList.toggle('loading', state.translating);
  }
}

function renderFocusLyrics() {
  const box = $('#focus-lyrics-scroll');
  updateFocusLyricsToolbar();
  if (!currentTrack()) {
    box.innerHTML = '<div class="empty-state">Play a song to view lyrics</div>';
    return;
  }
  if (state.lyricsLoading) {
    box.innerHTML = '<div class="empty-state">Fetching lyrics...</div>';
    return;
  }
  box.innerHTML = buildLyricsHtml(state.lyrics, false);
  bindLyricsInteractions(box);
  syncLyricsInContainer(box);
}

function syncLyricsInContainer(container) {
  if (!container || !state.lyrics?.synced?.length) return;
  const ms = audio.currentTime * 1000;
  const lines = state.lyrics.synced;

  // 1. Check if we are currently inside an instrumental interlude
  let inInterlude = false;
  $$('.lyrics-interlude', container).forEach((el) => {
    const startMs = Number(el.dataset.startMs);
    const endMs = Number(el.dataset.endMs);
    const isAct = ms >= startMs && ms < endMs;
    const isPast = ms >= endMs;
    if (isAct) inInterlude = true;
    if (isAct && !el.classList.contains('active')) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    el.classList.toggle('active', isAct);
    el.classList.toggle('past', isPast);

    const prog = endMs > startMs ? Math.max(0, Math.min(1, (ms - startMs) / (endMs - startMs))) : 0;
    const dots = $$('.interlude-dot', el);
    dots.forEach((d, di) => {
      if (!isAct) {
        d.style.opacity = '0.2';
        d.style.transform = 'scale(0.95)';
        d.style.boxShadow = 'none';
        return;
      }
      // Each dot progresses smoothly: dim (0.2) -> slightly bright (0.55) -> full bright (1.0)
      const local = Math.max(0, Math.min(1, (prog - di / dots.length) * dots.length));
      let op = 0.2;
      let sc = 0.95;
      let glow = 'none';
      if (local > 0.65) {
        op = 1;
        sc = 1.15;
        glow = '0 0 8px rgba(255, 255, 255, 0.55)';
      } else if (local > 0.12) {
        const t = (local - 0.12) / 0.53;
        op = 0.45 + t * 0.45;
        sc = 1.02 + t * 0.08;
      }
      d.style.opacity = op.toFixed(2);
      d.style.transform = `scale(${sc.toFixed(2)})`;
      d.style.boxShadow = glow;
    });
  });

  // 2. Highlight active lyric line ONLY when not inside an instrumental interlude
  let activeIdx = -1;
  if (!inInterlude) {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs <= ms) activeIdx = i;
      else break;
    }
  }

  const lineEls = $$('.lyrics-line', container);
  lineEls.forEach((el, i) => {
    const isAct = !inInterlude && i === activeIdx;
    const isPast = inInterlude ? lines[i].timeMs <= ms : i < activeIdx;
    if (isAct && !el.classList.contains('active')) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    el.classList.toggle('active', isAct);
    el.classList.toggle('past', isPast);

    // Focal blur based on distance from the active line
    el.classList.remove('focal-0', 'focal-1', 'focal-2', 'focal-far', 'interlude-dim');
    if (inInterlude) {
      el.classList.add('interlude-dim');
    } else if (activeIdx >= 0) {
      const dist = Math.abs(i - activeIdx);
      if (dist === 0) el.classList.add('focal-0');
      else if (dist === 1) el.classList.add('focal-1');
      else if (dist === 2) el.classList.add('focal-2');
      else el.classList.add('focal-far');
    } else {
      el.classList.add('focal-1');
    }

    if (el.classList.contains('has-words')) {
      const words = $$('.lyric-word', el);
      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const wEl = words[wIdx];
        if (!isAct) {
          wEl.classList.remove('active', 'sung');
          continue;
        }
        const s = Number(wEl.dataset.startMs);
        let e = Number(wEl.dataset.endMs);
        if (e <= s) {
          e = wIdx + 1 < words.length ? Number(words[wIdx + 1].dataset.startMs) : s + 350;
        }
        const isWordActive = ms >= s && ms < e;
        const isWordSung = ms >= e;
        wEl.classList.toggle('active', isWordActive);
        wEl.classList.toggle('sung', isWordSung);
      }
    }
  });
}

function startLyricsLoop() {
  if (rafLyricsId) return;
  function tick() {
    const drawerVis = state.drawerOpen && state.drawerTab === 'lyrics';
    const focusVis = state.focusOpen && state.focusLyrics;
    if (!drawerVis && !focusVis) {
      rafLyricsId = null;
      return;
    }
    if (drawerVis) syncLyricsInContainer($('#drawer-content'));
    if (focusVis) syncLyricsInContainer($('#focus-lyrics-scroll'));
    rafLyricsId = requestAnimationFrame(tick);
  }
  rafLyricsId = requestAnimationFrame(tick);
}

/* ==================== Navigation ==================== */
function navigate(route, push = true) {
  if (push) {
    state.historyStack = state.historyStack.slice(0, state.historyIndex + 1);
    state.historyStack.push(route);
    state.historyIndex = state.historyStack.length - 1;
  }
  updateNavHistoryButtons();
  updateSidebarActive(route);
  const vc = $('#view-container');
  vc.classList.remove('anim-in');
  renderRoute(route);
  void vc.offsetWidth;
  vc.classList.add('anim-in');
}

function currentRoute() { return state.historyStack[state.historyIndex] || { name: 'home' }; }

function updateNavHistoryButtons() {
  $('#btn-back').disabled = state.historyIndex <= 0;
  $('#btn-forward').disabled = state.historyIndex >= state.historyStack.length - 1;
}

function updateSidebarActive(route) {
  $$('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === route.name));
  $$('.playlist-nav-item').forEach((btn) => btn.classList.toggle('active', route.name === 'playlist' && btn.dataset.playlistId === route.id));
}

function renderSidebarPlaylists() {
  const box = $('#sidebar-playlists');
  const list = state.playlists.playlists || [];
  if (!list.length) {
    box.innerHTML = '<div style="padding:8px 10px;font-size:12px;color:#555;">No playlists yet</div>';
    return;
  }
  const r = currentRoute();
  box.innerHTML = list
    .map(
      (pl) => `
      <button class="playlist-nav-item ${r.name === 'playlist' && r.id === pl.id ? 'active' : ''}" data-playlist-id="${esc(pl.id)}">
        <span>${esc(pl.name)}</span>
        <small style="color:#666">${(pl.tracks || []).length}</small>
      </button>`
    )
    .join('');
  $$('.playlist-nav-item', box).forEach((btn) => {
    btn.onclick = () => navigate({ name: 'playlist', id: btn.dataset.playlistId });
  });
}

function updateBadges() {
  const pending = state.downloads.pending || 0;
  const dlBadge = $('#sidebar-dl-badge');
  if (pending > 0) {
    dlBadge.textContent = pending;
    dlBadge.classList.remove('hidden');
  } else {
    dlBadge.classList.add('hidden');
  }
  updateProfileUI();
}

function getAccountMeta() {
  const signedIn = !!(state.account.signedIn && state.account.user);
  const p = state.account.profile || {};
  const u = state.account.user || {};
  const avatarUrl = p.avatar_url || p.avatarUrl || u.image || '';
  const displayName = p.display_name || p.displayName || u.name || '';
  const email = u.email || '';
  const initial = (displayName || email || '').trim().charAt(0).toUpperCase();
  return { signedIn, avatarUrl, displayName, email, initial };
}

function updateProfileUI() {
  const { signedIn, avatarUrl, displayName, email, initial } = getAccountMeta();
  const applyAvatar = (imgEl, fbEl, iconSize) => {
    if (!imgEl || !fbEl) return;
    const setFallback = () => {
      imgEl.classList.add('hidden');
      fbEl.classList.remove('hidden');
      if (signedIn && initial) {
        fbEl.textContent = initial;
      } else {
        fbEl.innerHTML = `<svg viewBox="0 0 24 24" width="${iconSize}" height="${iconSize}" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>`;
      }
    };
    if (signedIn && avatarUrl) {
      imgEl.onerror = setFallback;
      if (imgEl.src !== avatarUrl) imgEl.src = avatarUrl;
      imgEl.classList.remove('hidden');
      fbEl.classList.add('hidden');
    } else {
      imgEl.removeAttribute('src');
      setFallback();
    }
  };
  applyAvatar($('#profile-btn-img'), $('#profile-btn-fallback'), 16);
  applyAvatar($('#profile-menu-img'), $('#profile-menu-fallback'), 24);

  const nameEl = $('#profile-menu-name');
  const emailEl = $('#profile-menu-email');
  if (nameEl) {
    if (signedIn && displayName && displayName !== email) {
      nameEl.textContent = displayName;
      nameEl.classList.remove('hidden');
    } else {
      nameEl.textContent = '';
      nameEl.classList.add('hidden');
    }
  }
  if (emailEl) {
    emailEl.textContent = signedIn ? (email || 'Signed In') : 'Guest Mode';
  }
}

function closeProfileMenu() {
  const menu = $('#profile-menu');
  const btn = $('#profile-btn');
  if (menu) menu.classList.add('hidden');
  if (btn) {
    btn.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  }
}

/* ==================== Shared Components ==================== */
function renderTrackRows(tracks) {
  const curId = currentTrack()?.id;
  return `
    <div class="track-list">
      ${tracks
        .map((t, idx) => {
          const liked = isTrackLiked(t.id);
          return `
          <div class="track-row ${curId === t.id ? 'playing' : ''}" data-track-id="${esc(t.id)}" data-idx="${idx}">
            <div class="track-num">${curId === t.id ? '▶' : idx + 1}</div>
            <img class="track-thumb" src="${esc(t.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
            <div class="track-info">
              <div class="track-title-line">
                <span>${esc(t.title)}</span>
                ${t.explicit ? '<span class="explicit-tag">E</span>' : ''}
              </div>
              <div class="track-sub">
                ${(t.artists || [])
                  .map((a) => `<a href="#" class="artist-link" data-artist-id="${esc(a.id)}">${esc(a.name)}</a>`)
                  .join(', ') || 'Unknown artist'}
                ${t.albumTitle ? ` · <a href="#" class="album-link" data-album-id="${esc(t.albumId || '')}">${esc(t.albumTitle)}</a>` : ''}
              </div>
            </div>
            <div class="track-actions">
              <button class="icon-btn-sm act-like" data-idx="${idx}" title="${liked ? 'Unlike' : 'Like'}">${liked ? '♥' : '♡'}</button>
              <button class="icon-btn-sm act-queue" data-idx="${idx}" title="Add to queue">+</button>
              <button class="icon-btn-sm act-pl" data-idx="${idx}" title="Add to playlist">≡</button>
              <button class="icon-btn-sm act-dl" data-idx="${idx}" title="Download">↓</button>
            </div>
            <div class="track-dur">${fmtMs(t.durationMs)}</div>
          </div>`;
        })
        .join('')}
    </div>`;
}

function bindTrackListEvents(container, tracks) {
  $$('.track-row', container).forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('button') || e.target.closest('a')) return;
      playTrackList(tracks, Number(row.dataset.idx));
    };
  });
  $$('.artist-link', container).forEach((a) => {
    a.onclick = (e) => { e.preventDefault(); if (a.dataset.artistId) navigate({ name: 'artist', id: a.dataset.artistId }); };
  });
  $$('.album-link', container).forEach((a) => {
    a.onclick = (e) => { e.preventDefault(); if (a.dataset.albumId) navigate({ name: 'album', id: a.dataset.albumId }); };
  });
  $$('.act-like', container).forEach((btn) => {
    btn.onclick = () => {
      const t = tracks[Number(btn.dataset.idx)];
      window.mono.call('library.toggle_like', { track: t }).then(() => {
        toast(isTrackLiked(t.id) ? 'Removed from Liked Songs' : 'Added to Liked Songs');
      });
    };
  });
  $$('.act-queue', container).forEach((btn) => {
    btn.onclick = () => {
      const t = tracks[Number(btn.dataset.idx)];
      state.queue.push(t);
      toast(`Queued "${t.title}"`);
      renderDrawerIfOpen();
    };
  });
  $$('.act-pl', container).forEach((btn) => {
    btn.onclick = () => openAddToPlaylistModal(tracks[Number(btn.dataset.idx)]);
  });
  $$('.act-dl', container).forEach((btn) => {
    btn.onclick = () => {
      const t = tracks[Number(btn.dataset.idx)];
      window.mono.call('downloads.download', { tracks: [t] });
      toast(`Downloading "${t.title}"`);
    };
  });
}

function renderAlbumCards(albums) {
  return `
    <div class="card-grid">
      ${albums
        .map(
          (al) => `
          <div class="media-card album-card" data-album-id="${esc(al.id)}">
            <img class="card-art" src="${esc(al.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
            <div class="card-title">${esc(al.title)}</div>
            <div class="card-subtitle">${esc(artistNames(al.artists))}${al.releaseDate ? ' · ' + esc(al.releaseDate.slice(0, 4)) : ''}</div>
          </div>`
        )
        .join('')}
    </div>`;
}

function renderArtistCards(artists) {
  return `
    <div class="card-grid">
      ${artists
        .map(
          (ar) => `
          <div class="media-card artist-card" data-artist-id="${esc(ar.id)}">
            <img class="card-art round" src="${esc(ar.avatar || '')}" alt="" onerror="this.style.visibility='hidden'" />
            <div class="card-title">${esc(ar.name)}</div>
            <div class="card-subtitle">Artist</div>
          </div>`
        )
        .join('')}
    </div>`;
}

function bindCardEvents(container) {
  $$('.album-card', container).forEach((c) => { c.onclick = () => navigate({ name: 'album', id: c.dataset.albumId }); });
  $$('.artist-card', container).forEach((c) => { c.onclick = () => navigate({ name: 'artist', id: c.dataset.artistId }); });
}

/* ==================== Views ==================== */
function renderRoute(route) {
  const root = $('#view-container');
  switch (route.name) {
    case 'home': return renderHome(root);
    case 'search': return renderSearch(root);
    case 'library': return renderLibrary(root);
    case 'downloads': return renderDownloads(root);
    case 'recent': return renderRecent(root);
    case 'settings': return renderSettings(root);
    case 'album': return renderAlbum(root, route.id);
    case 'artist': return renderArtist(root, route.id);
    case 'playlist': return renderPlaylist(root, route.id);
    default: return renderHome(root);
  }
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function getRecentPreviews(maxSongs = 6, maxAlbums = 6, maxArtists = 6) {
  const histSorted = (state.library.history || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0));
  const seenTracks = new Set();
  const recentSongs = [];
  const seenAlbums = new Set();
  const recentAlbums = [];
  const seenArtists = new Set();
  const recentArtists = [];

  for (const item of histSorted) {
    const tr = item?.track;
    if (!tr) continue;
    if (tr.id && !seenTracks.has(tr.id) && recentSongs.length < maxSongs) {
      seenTracks.add(tr.id);
      recentSongs.push(tr);
    }
    if (tr.albumId && tr.albumTitle && !seenAlbums.has(tr.albumId) && recentAlbums.length < maxAlbums) {
      seenAlbums.add(tr.albumId);
      recentAlbums.push({
        id: tr.albumId,
        title: tr.albumTitle,
        artists: tr.artists || [],
        artwork: tr.artwork || null,
        releaseDate: null,
      });
    }
    if (Array.isArray(tr.artists)) {
      for (const a of tr.artists) {
        if (a?.id && a?.name && !seenArtists.has(a.id) && recentArtists.length < maxArtists) {
          seenArtists.add(a.id);
          recentArtists.push({ id: a.id, name: a.name, avatar: tr.artwork || null });
        }
      }
    }
  }
  return { recentSongs, recentAlbums, recentArtists };
}

function renderHome(root) {
  const tabs = [
    { id: 'home', label: 'Home' },
    { id: 'explore', label: 'Explore' },
    { id: 'picks', label: "Editor's picks" },
  ];

  let bodyHtml = '';
  if (state.homeTab === 'home') {
    const songs = state.home.songs?.items || [];
    const albums = state.home.albums?.items || [];
    const artists = state.home.artists?.items || [];
    const { recentSongs, recentAlbums, recentArtists } = getRecentPreviews(6, 6, 6);
    root._homeRecentSongs = recentSongs;

    const jumpBackParts = [];
    if (recentSongs.length) {
      jumpBackParts.push(`
        <div class="section">
          <div class="section-header">
            <button type="button" class="section-title-link" data-jump-recent="songs"><span>Recent songs</span><span class="title-chevron"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span></button>
          </div>
          <div id="home-recent-tracks">${renderTrackRows(recentSongs)}</div>
        </div>`);
    }
    if (recentAlbums.length) {
      jumpBackParts.push(`
        <div class="section">
          <div class="section-header">
            <button type="button" class="section-title-link" data-jump-recent="albums"><span>Recent albums</span><span class="title-chevron"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span></button>
          </div>
          ${renderAlbumCards(recentAlbums)}
        </div>`);
    }
    if (recentArtists.length) {
      jumpBackParts.push(`
        <div class="section">
          <div class="section-header">
            <button type="button" class="section-title-link" data-jump-recent="artists"><span>Recent artists</span><span class="title-chevron"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span></button>
          </div>
          ${renderArtistCards(recentArtists)}
        </div>`);
    }
    const jumpBackHtml = jumpBackParts.length
      ? `<div class="section">
          <div class="section-header" style="margin-bottom:8px;">
            <h2 class="section-title">Jump back in</h2>
          </div>
          ${jumpBackParts.join('')}
        </div>`
      : '';

    bodyHtml = `
      ${jumpBackHtml}
      <div class="section">
        <div class="section-header">
          <h2 class="section-title">Recommended songs</h2>
          <button id="btn-ref-songs" class="btn">Refresh</button>
        </div>
        <div id="home-songs-slot">
          ${songs.length ? renderTrackRows(songs.slice(0, 12)) : `<div class="empty-state">${state.home.songs?.loading ? 'Loading recommendations...' : 'Start playing or searching to build your home feed.'}</div>`}
        </div>
      </div>
      <div class="section">
        <div class="section-header">
          <h2 class="section-title">Recommended albums</h2>
          <button id="btn-ref-albums" class="btn">Refresh</button>
        </div>
        ${albums.length ? renderAlbumCards(albums.slice(0, 12)) : `<div class="empty-state">${state.home.albums?.loading ? 'Loading albums...' : 'No album recommendations yet.'}</div>`}
      </div>
      <div class="section">
        <div class="section-header">
          <h2 class="section-title">Recommended artists</h2>
          <button id="btn-ref-artists" class="btn">Refresh</button>
        </div>
        ${artists.length ? renderArtistCards(artists.slice(0, 12)) : `<div class="empty-state">${state.home.artists?.loading ? 'Loading artists...' : 'No artist recommendations yet.'}</div>`}
      </div>`;
  } else if (state.homeTab === 'explore') {
    const genres = [{ id: 0, name: 'All' }, ...(state.home.genres || [])];
    const feed = state.home.explore?.[String(state.selectedGenre)] || {};
    const newAlbums = feed.newAlbums?.items || [];
    const tracks = feed.tracks?.items || [];
    bodyHtml = `
      <div class="pill-row">
        ${genres.map((g) => `<button class="pill genre-pill ${state.selectedGenre === g.id ? 'active' : ''}" data-genre="${g.id}">${esc(g.name)}</button>`).join('')}
      </div>
      <div class="section">
        <div class="section-header"><h2 class="section-title">New Releases</h2></div>
        ${newAlbums.length ? renderAlbumCards(newAlbums) : '<div class="empty-state">Loading new releases...</div>'}
      </div>
      <div class="section">
        <div class="section-header"><h2 class="section-title">Trending Tracks</h2></div>
        <div id="explore-tracks-slot">${tracks.length ? renderTrackRows(tracks) : '<div class="empty-state">Loading tracks...</div>'}</div>
      </div>`;
  } else {
    const picks = state.editorsPicks;
    bodyHtml = `
      <div class="section">
        <div class="section-header"><h2 class="section-title">Editor's picks</h2></div>
        ${
          picks === null
            ? '<div class="empty-state">Loading editor\'s picks...</div>'
            : picks.length
            ? `<div class="card-grid">${picks
                .map(
                  (p) => `
                  <div class="media-card pick-card" data-kind="${esc(p.kind)}" data-id="${esc(p.id)}">
                    <img class="card-art" src="${esc(p.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
                    <div class="card-title">${esc(p.title)}</div>
                    <div class="card-subtitle">${esc(p.subtitle)}</div>
                  </div>`
                )
                .join('')}</div>`
            : '<div class="empty-state">No picks available right now.</div>'
        }
      </div>`;
  }

  root.innerHTML = `
    <h1 class="page-title">${greeting()}</h1>
    <div class="pill-row">
      ${tabs.map((t) => `<button class="pill home-tab ${state.homeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
    </div>
    ${bodyHtml}`;

  $$('.home-tab', root).forEach((btn) => {
    btn.onclick = () => {
      state.homeTab = btn.dataset.tab;
      if (state.homeTab === 'explore') {
        window.mono.call('home.ensure_genres', {});
        window.mono.call('home.ensure_explore', { genre: state.selectedGenre, force: false });
      } else if (state.homeTab === 'picks' && state.editorsPicks === null) {
        window.mono.call('catalog.editors_picks', {}).then((res) => {
          state.editorsPicks = res || [];
          if (currentRoute().name === 'home') renderHome(root);
        }).catch(() => {
          state.editorsPicks = [];
          if (currentRoute().name === 'home') renderHome(root);
        });
      }
      renderHome(root);
    };
  });

  if (state.homeTab === 'home') {
    $$('[data-jump-recent]', root).forEach((btn) => {
      btn.onclick = () => {
        currentRecentTab = btn.dataset.jumpRecent || 'songs';
        navigate({ name: 'recent' });
      };
    });
    if (root._homeRecentSongs?.length && $('#home-recent-tracks', root)) {
      bindTrackListEvents($('#home-recent-tracks', root), root._homeRecentSongs);
    }
    const songs = (state.home.songs?.items || []).slice(0, 12);
    if (songs.length) bindTrackListEvents($('#home-songs-slot', root), songs);
    $('#btn-ref-songs', root).onclick = () => window.mono.call('home.refresh_songs', {});
    $('#btn-ref-albums', root).onclick = () => window.mono.call('home.refresh_albums', {});
    $('#btn-ref-artists', root).onclick = () => window.mono.call('home.refresh_artists', {});
    bindCardEvents(root);
  } else if (state.homeTab === 'explore') {
    $$('.genre-pill', root).forEach((btn) => {
      btn.onclick = () => {
        state.selectedGenre = Number(btn.dataset.genre);
        window.mono.call('home.ensure_explore', { genre: state.selectedGenre, force: false });
        renderHome(root);
      };
    });
    const feed = state.home.explore?.[String(state.selectedGenre)] || {};
    if (feed.tracks?.items?.length) bindTrackListEvents($('#explore-tracks-slot', root), feed.tracks.items);
    bindCardEvents(root);
  } else {
    $$('.pick-card', root).forEach((c) => {
      c.onclick = () => {
        if (c.dataset.kind === 'album') navigate({ name: 'album', id: c.dataset.id });
        else if (c.dataset.kind === 'artist') navigate({ name: 'artist', id: c.dataset.id });
      };
    });
  }
}

function updateSearchClearBtn() {
  const inp = $('#global-search-input');
  const btn = $('#btn-clear-search');
  if (inp && btn) btn.classList.toggle('hidden', !inp.value.length);
}

const searchCache = new Map();

async function runSearch(query, recordHistory = true, force = false) {
  const q = String(query || '').trim();
  const key = q.toLowerCase();
  updateSearchClearBtn();

  if (!q) {
    searchSeq++;
    state.searchQuery = '';
    state.searchResults = null;
    state.searchError = null;
    state.searchLoading = false;
    if (currentRoute().name === 'search') renderSearch($('#view-container'));
    return;
  }

  // If the exact same query is already in flight, don't cancel or restart it
  if (!force && state.searchLoading && state.searchQuery.toLowerCase() === key) {
    if (recordHistory) {
      window.mono.call('library.record_search', { query: q }).catch(() => {});
    }
    if (currentRoute().name !== 'search') navigate({ name: 'search' });
    return;
  }

  // Serve instant cached results if recent (within 5 min) and not forced
  const cached = !force && searchCache.get(key);
  if (cached && Date.now() - cached.at < 300000) {
    searchSeq++;
    state.searchQuery = q;
    state.searchResults = cached.data;
    state.searchError = null;
    state.searchLoading = false;
    if (recordHistory) {
      window.mono.call('library.record_search', { query: q }).catch(() => {});
    }
    if (currentRoute().name !== 'search') navigate({ name: 'search' });
    else renderSearch($('#view-container'));
    return;
  }

  const seq = ++searchSeq;
  state.searchQuery = q;
  state.searchResults = null;
  state.searchError = null;
  state.searchLoading = true;
  if (currentRoute().name !== 'search') navigate({ name: 'search' });
  else renderSearch($('#view-container'));

  try {
    if (recordHistory) {
      window.mono.call('library.record_search', { query: q }).catch(() => {});
    }
    const res = await Promise.race([
      window.mono.call('catalog.search', { query: q }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Search timed out. Please try again.')), 12000)
      ),
    ]);
    if (seq !== searchSeq) return;
    if (res && (res.tracks?.length || res.albums?.length || res.artists?.length)) {
      searchCache.set(key, { data: res, at: Date.now() });
      if (searchCache.size > 40) {
        const oldest = searchCache.keys().next().value;
        searchCache.delete(oldest);
      }
    }
    state.searchResults = res;
    state.searchLoading = false;
    if (currentRoute().name === 'search') renderSearch($('#view-container'));
  } catch (err) {
    if (seq !== searchSeq) return;
    state.searchLoading = false;
    state.searchError = err?.message || String(err);
    toast(`Search error: ${state.searchError}`);
    if (currentRoute().name === 'search') renderSearch($('#view-container'));
  }
}

function renderSearch(root) {
  const recents = state.library.searches || [];
  let content = '';
  if (state.searchLoading) {
    content = `<div class="empty-state">Searching for "${esc(state.searchQuery)}"...</div>`;
  } else if (state.searchError) {
    content = `<div class="empty-state"><h3>Search failed</h3><p>${esc(state.searchError)}</p><button id="btn-retry-search" class="btn btn-primary" style="margin-top:12px;">Retry</button></div>`;
  } else if (state.searchResults) {
    const r = state.searchResults;
    content = `
      ${r.tracks?.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Songs</h2></div><div id="search-tracks">${renderTrackRows(r.tracks)}</div></div>` : ''}
      ${r.albums?.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Albums</h2></div>${renderAlbumCards(r.albums)}</div>` : ''}
      ${r.artists?.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Artists</h2></div>${renderArtistCards(r.artists)}</div>` : ''}
      ${!r.tracks?.length && !r.albums?.length && !r.artists?.length ? '<div class="empty-state"><h3>No results</h3><p>Try a different song, album, or artist name.</p></div>' : ''}`;
  } else {
    const { recentSongs, recentAlbums, recentArtists } = getRecentPreviews(6, 6, 6);

    const parts = [];
    if (recents.length) {
      parts.push(`<div class="section">
        <div class="section-header">
          <h2 class="section-title">Recent searches</h2>
          <button id="btn-clear-searches" class="btn">Clear</button>
        </div>
        <div class="pill-row">
          ${recents.map((q) => `<button class="pill recent-q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
        </div>
      </div>`);
    }
    if (recentSongs.length) {
      parts.push(`<div class="section">
        <div class="section-header"><h2 class="section-title">Recent songs</h2></div>
        <div id="search-recent-tracks">${renderTrackRows(recentSongs)}</div>
      </div>`);
    }
    if (recentAlbums.length) {
      parts.push(`<div class="section">
        <div class="section-header"><h2 class="section-title">Recent albums</h2></div>
        ${renderAlbumCards(recentAlbums)}
      </div>`);
    }
    if (recentArtists.length) {
      parts.push(`<div class="section">
        <div class="section-header"><h2 class="section-title">Recent artists</h2></div>
        ${renderArtistCards(recentArtists)}
      </div>`);
    }

    content = parts.length
      ? `<div class="search-section-grid">${parts.join('')}</div>`
      : '<div class="empty-state"><h3>Search Monochrome</h3><p>Type in the search bar above and press Enter to find lossless music, albums, and artists.</p></div>';
    root._searchRecentSongs = recentSongs;
  }

  root.innerHTML = `<h1 class="page-title">Search</h1>${content}`;
  if (state.searchResults?.tracks?.length) bindTrackListEvents($('#search-tracks', root), state.searchResults.tracks);
  if (root._searchRecentSongs?.length && $('#search-recent-tracks', root)) {
    bindTrackListEvents($('#search-recent-tracks', root), root._searchRecentSongs);
  }
  bindCardEvents(root);
  $$('.recent-q', root).forEach((b) => {
    b.onclick = () => {
      $('#global-search-input').value = b.dataset.q;
      updateSearchClearBtn();
      runSearch(b.dataset.q, true);
    };
  });
  const clr = $('#btn-clear-searches', root);
  if (clr) clr.onclick = () => window.mono.call('library.clear_searches', {});
  const retry = $('#btn-retry-search', root);
  if (retry) retry.onclick = () => runSearch(state.searchQuery || $('#global-search-input').value, false, true);
}

function fmtPlayedAt(ms) {
  if (!ms) return '';
  const diff = Date.now() - ms;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  const d = new Date(ms);
  const now = new Date();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${timeStr}`;
  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
}

function renderRecent(root) {
  const entries = [...(state.library.history || [])]
    .filter((x) => x && x.track)
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  const tracks = entries.map((x) => x.track);
  const { recentAlbums, recentArtists } = getRecentPreviews(1, 100, 100);
  const curId = currentTrack()?.id;
  const tab = currentRecentTab || 'songs';

  const listHtml = entries.length
    ? `<div id="recent-tracks" class="track-list">
        ${entries
          .map((item, idx) => {
            const t = item.track;
            const liked = isTrackLiked(t.id);
            return `
            <div class="track-row ${curId === t.id ? 'playing' : ''}" data-track-id="${esc(t.id)}" data-idx="${idx}">
              <div class="track-num">${curId === t.id ? '▶' : idx + 1}</div>
              <img class="track-thumb" src="${esc(t.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
              <div class="track-info">
                <div class="track-title-line">
                  <span>${esc(t.title)}</span>
                  ${t.explicit ? '<span class="explicit-tag">E</span>' : ''}
                </div>
                <div class="track-sub">
                  ${(t.artists || [])
                    .map((a) => `<a href="#" class="artist-link" data-artist-id="${esc(a.id)}">${esc(a.name)}</a>`)
                    .join(', ') || 'Unknown artist'}${t.albumTitle ? ` · <a href="#" class="album-link" data-album-id="${esc(t.albumId || '')}">${esc(t.albumTitle)}</a>` : ''}
                </div>
              </div>
              <div class="track-actions">
                <span class="track-played-at" title="${item.at ? esc(new Date(item.at).toLocaleString()) : ''}">${esc(fmtPlayedAt(item.at))}</span>
                <button class="icon-btn-sm act-like ${liked ? 'liked' : ''}" title="${liked ? 'Unlike' : 'Like'}">${liked ? '♥' : '♡'}</button>
                <button class="icon-btn-sm act-pl" title="Add to playlist">+</button>
                <button class="icon-btn-sm act-queue" title="Add to queue">≡</button>
                <button class="icon-btn-sm act-dl" title="Download">↓</button>
                <span class="track-dur">${fmtTime(t.duration)}</span>
              </div>
            </div>`;
          })
          .join('')}
      </div>`
    : '<div class="empty-state"><h3>No recently played songs</h3><p>Songs you play will appear here, sorted by most recent.</p></div>';

  const subtitleCount = tab === 'albums'
    ? `${recentAlbums.length} ${recentAlbums.length === 1 ? 'album' : 'albums'}`
    : tab === 'artists'
      ? `${recentArtists.length} ${recentArtists.length === 1 ? 'artist' : 'artists'}`
      : `${entries.length} ${entries.length === 1 ? 'song' : 'songs'}`;

  const bodyHtml = tab === 'albums'
    ? (recentAlbums.length ? renderAlbumCards(recentAlbums) : '<div class="empty-state"><h3>No recent albums</h3><p>Albums from tracks you play will appear here.</p></div>')
    : tab === 'artists'
      ? (recentArtists.length ? renderArtistCards(recentArtists) : '<div class="empty-state"><h3>No recent artists</h3><p>Artists from tracks you play will appear here.</p></div>')
      : listHtml;

  root.innerHTML = `
    <div class="section-header" style="margin-bottom:14px;">
      <div>
        <h1 class="page-title" style="margin-bottom:4px;">Recent</h1>
        <div style="font-size:13px;color:var(--text-muted);">${subtitleCount} · Sorted by most recent</div>
      </div>
      ${
        entries.length
          ? `<div style="display:flex;gap:8px;">
               ${tab === 'songs' ? '<button id="btn-recent-play-all" class="btn btn-primary">Play All</button>' : ''}
               <button id="btn-recent-clear" class="btn">Clear History</button>
             </div>`
          : ''
      }
    </div>
    <div class="recent-tabs">
      <button type="button" class="recent-tab-btn ${tab === 'songs' ? 'active' : ''}" data-recent-tab="songs">Recent songs</button>
      <button type="button" class="recent-tab-btn ${tab === 'albums' ? 'active' : ''}" data-recent-tab="albums">Recent albums</button>
      <button type="button" class="recent-tab-btn ${tab === 'artists' ? 'active' : ''}" data-recent-tab="artists">Recent artists</button>
    </div>
    ${bodyHtml}`;

  $$('[data-recent-tab]', root).forEach((btn) => {
    btn.onclick = () => {
      currentRecentTab = btn.dataset.recentTab;
      renderRecent(root);
    };
  });

  if (tab === 'songs' && tracks.length) {
    bindTrackListEvents($('#recent-tracks', root), tracks);
    const playAll = $('#btn-recent-play-all', root);
    if (playAll) playAll.onclick = () => playTrackList(tracks, 0);
  }
  const clrBtn = $('#btn-recent-clear', root);
  if (clrBtn) clrBtn.onclick = () => window.mono.call('library.clear_history', {});
}

async function renderAlbum(root, id) {
  root.innerHTML = '<div class="empty-state">Loading album...</div>';
  try {
    const page = await window.mono.call('catalog.album', { id });
    const al = page.album;
    const saved = isAlbumSaved(al.id);
    root.innerHTML = `
      <div class="detail-header">
        <img class="detail-cover" src="${esc(al.artwork || '')}" alt="" />
        <div class="detail-meta">
          <div class="detail-kicker">${esc(al.type || 'Album')}</div>
          <div class="detail-title">${esc(al.title)}</div>
          <div class="detail-sub">
            ${(al.artists || []).map((a) => `<a href="#" class="artist-link" data-artist-id="${esc(a.id)}" style="color:#fff">${esc(a.name)}</a>`).join(', ')}
            ${al.releaseDate ? ' · ' + esc(al.releaseDate.slice(0, 4)) : ''}
            · ${page.tracks.length} tracks
          </div>
          <div class="detail-actions">
            <button id="btn-album-play" class="btn btn-primary">▶ Play</button>
            <button id="btn-album-shuffle" class="btn">Shuffle</button>
            <button id="btn-album-save" class="btn">${saved ? 'Saved ✓' : 'Save Album'}</button>
            <button id="btn-album-dl" class="btn">Download</button>
          </div>
        </div>
      </div>
      <div id="album-tracks">${renderTrackRows(page.tracks)}</div>
      ${page.copyright ? `<div style="margin-top:20px;font-size:12px;color:#666;">${esc(page.copyright)}</div>` : ''}`;

    bindTrackListEvents($('#album-tracks', root), page.tracks);
    $$('.detail-header .artist-link', root).forEach((a) => {
      a.onclick = (e) => { e.preventDefault(); navigate({ name: 'artist', id: a.dataset.artistId }); };
    });
    $('#btn-album-play', root).onclick = () => playTrackList(page.tracks, 0);
    $('#btn-album-shuffle', root).onclick = () => {
      state.shuffle = true;
      $('#btn-shuffle').classList.add('active');
      playTrackList(page.tracks, Math.floor(Math.random() * page.tracks.length));
    };
    $('#btn-album-save', root).onclick = async () => { await window.mono.call('library.toggle_album', { album: al }); renderAlbum(root, id); };
    $('#btn-album-dl', root).onclick = () => { window.mono.call('downloads.download', { tracks: page.tracks }); toast(`Downloading ${page.tracks.length} tracks`); };
  } catch (err) {
    root.innerHTML = `<div class="empty-state"><h3>Couldn't load album</h3><p>${esc(err.message || err)}</p></div>`;
  }
}

async function renderArtist(root, id) {
  root.innerHTML = '<div class="empty-state">Loading artist...</div>';
  try {
    const page = await window.mono.call('catalog.artist', { id });
    const ar = page.artist;
    const saved = isArtistSaved(ar.id);
    root.innerHTML = `
      <div class="detail-header">
        <img class="detail-cover round" src="${esc(ar.avatar || page.banner || '')}" alt="" />
        <div class="detail-meta">
          <div class="detail-kicker">Artist</div>
          <div class="detail-title">${esc(ar.name)}</div>
          <div class="detail-actions">
            ${page.topTracks.length ? '<button id="btn-artist-play" class="btn btn-primary">▶ Play Top Tracks</button>' : ''}
            <button id="btn-artist-save" class="btn">${saved ? 'Following ✓' : 'Follow'}</button>
          </div>
        </div>
      </div>
      ${page.topTracks.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Top Tracks</h2></div><div id="artist-top">${renderTrackRows(page.topTracks.slice(0, 10))}</div></div>` : ''}
      ${page.albums.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Albums</h2></div>${renderAlbumCards(page.albums)}</div>` : ''}
      ${page.singles.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Singles & EPs</h2></div>${renderAlbumCards(page.singles)}</div>` : ''}
      ${page.compilations.length ? `<div class="section"><div class="section-header"><h2 class="section-title">Compilations</h2></div>${renderAlbumCards(page.compilations)}</div>` : ''}`;

    if (page.topTracks.length) {
      bindTrackListEvents($('#artist-top', root), page.topTracks.slice(0, 10));
      $('#btn-artist-play', root).onclick = () => playTrackList(page.topTracks, 0);
    }
    bindCardEvents(root);
    $('#btn-artist-save', root).onclick = async () => { await window.mono.call('library.toggle_artist', { artist: ar }); renderArtist(root, id); };
  } catch (err) {
    root.innerHTML = `<div class="empty-state"><h3>Couldn't load artist</h3><p>${esc(err.message || err)}</p></div>`;
  }
}

function renderLibrary(root) {
  const tabs = [
    { id: 'liked', label: `Liked Songs (${(state.library.liked || []).length})` },
    { id: 'albums', label: `Albums (${(state.library.albums || []).length})` },
    { id: 'artists', label: `Artists (${(state.library.artists || []).length})` },
    { id: 'history', label: `History (${(state.library.history || []).length})` },
  ];

  let body = '';
  if (state.libraryTab === 'liked') {
    const tracks = (state.library.liked || []).map((x) => x.track);
    body = tracks.length
      ? `<div style="margin-bottom:14px;display:flex;gap:8px;"><button id="btn-play-liked" class="btn btn-primary">▶ Play All</button></div><div id="lib-tracks">${renderTrackRows(tracks)}</div>`
      : '<div class="empty-state"><h3>No liked songs yet</h3><p>Click the heart icon on any track to save it here.</p></div>';
  } else if (state.libraryTab === 'albums') {
    const albums = (state.library.albums || []).map((x) => x.album);
    body = albums.length ? renderAlbumCards(albums) : '<div class="empty-state"><h3>No saved albums</h3></div>';
  } else if (state.libraryTab === 'artists') {
    const artists = (state.library.artists || []).map((x) => x.artist);
    body = artists.length ? renderArtistCards(artists) : '<div class="empty-state"><h3>No followed artists</h3></div>';
  } else {
    const tracks = (state.library.history || []).map((x) => x.track);
    body = tracks.length
      ? `<div style="margin-bottom:14px;"><button id="btn-clear-hist" class="btn">Clear History</button></div><div id="lib-tracks">${renderTrackRows(tracks)}</div>`
      : '<div class="empty-state"><h3>No listening history yet</h3></div>';
  }

  root.innerHTML = `
    <h1 class="page-title">Library</h1>
    <div class="pill-row">
      ${tabs.map((t) => `<button class="pill lib-tab ${state.libraryTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
    </div>
    ${body}`;

  $$('.lib-tab', root).forEach((b) => { b.onclick = () => { state.libraryTab = b.dataset.tab; renderLibrary(root); }; });
  if (state.libraryTab === 'liked') {
    const tracks = (state.library.liked || []).map((x) => x.track);
    if (tracks.length) { bindTrackListEvents($('#lib-tracks', root), tracks); $('#btn-play-liked', root).onclick = () => playTrackList(tracks, 0); }
  } else if (state.libraryTab === 'history') {
    const tracks = (state.library.history || []).map((x) => x.track);
    if (tracks.length) { bindTrackListEvents($('#lib-tracks', root), tracks); $('#btn-clear-hist', root).onclick = () => window.mono.call('library.clear_history', {}); }
  } else {
    bindCardEvents(root);
  }
}

function renderPlaylist(root, id) {
  const pl = (state.playlists.playlists || []).find((p) => p.id === id);
  if (!pl) { root.innerHTML = '<div class="empty-state"><h3>Playlist not found</h3></div>'; return; }
  const tracks = (pl.tracks || []).map((st) => st.track);
  root.innerHTML = `
    <div class="detail-header">
      <img class="detail-cover" src="${esc(pl.cover || tracks[0]?.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
      <div class="detail-meta">
        <div class="detail-kicker">Playlist</div>
        <div class="detail-title">${esc(pl.name)}</div>
        <div class="detail-sub">${esc(pl.description || '')}${pl.description ? ' · ' : ''}${tracks.length} tracks</div>
        <div class="detail-actions">
          ${tracks.length ? '<button id="btn-pl-play" class="btn btn-primary">▶ Play</button>' : ''}
          ${tracks.length ? '<button id="btn-pl-dl" class="btn">Download All</button>' : ''}
          <button id="btn-pl-del" class="btn btn-danger">Delete Playlist</button>
        </div>
      </div>
    </div>
    <div id="pl-tracks">
      ${tracks.length ? renderTrackRows(tracks) : '<div class="empty-state"><h3>This playlist is empty</h3><p>Click the ≡ button on any track to add it here.</p></div>'}
    </div>`;

  if (tracks.length) {
    bindTrackListEvents($('#pl-tracks', root), tracks);
    $('#btn-pl-play', root).onclick = () => playTrackList(tracks, 0);
    $('#btn-pl-dl', root).onclick = () => { window.mono.call('downloads.download', { tracks }); toast(`Downloading ${tracks.length} tracks`); };
  }
  $('#btn-pl-del', root).onclick = async () => { await window.mono.call('playlists.delete', { id: pl.id }); toast(`Deleted "${pl.name}"`); navigate({ name: 'home' }); };
}

function renderDownloads(root) {
  const items = state.downloads.items || [];
  const completedTracks = items.filter((i) => i.state === 'completed').map((i) => i.track);

  root.innerHTML = `
    <div class="section-header">
      <h1 class="page-title" style="margin-bottom:0">Downloads</h1>
      <div style="display:flex;gap:8px;">
        ${completedTracks.length ? '<button id="btn-dl-play" class="btn btn-primary">▶ Play Offline</button>' : ''}
        ${state.downloads.failed > 0 ? '<button id="btn-dl-retry" class="btn">Retry Failed</button>' : ''}
        ${items.length ? '<button id="btn-dl-clear" class="btn btn-danger">Clear All</button>' : ''}
      </div>
    </div>
    <div style="color:#9a9a9a;font-size:13px;margin-bottom:20px;">
      ${state.downloads.completed} completed · ${state.downloads.pending} active · ${state.downloads.failed} failed · ${fmtBytes(state.downloads.totalBytes)} used
    </div>
    ${
      items.length
        ? `<div class="track-list">${items
            .map(
              (it, idx) => `
              <div class="track-row" data-dl-idx="${idx}">
                <div class="track-num">${it.state === 'completed' ? '✓' : it.state === 'failed' ? '!' : '↓'}</div>
                <img class="track-thumb" src="${esc(it.track.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
                <div class="track-info">
                  <div class="track-title-line">${esc(it.track.title)}</div>
                  <div class="track-sub">${esc(artistNames(it.track.artists))} · ${esc(it.state)}${it.total ? ` (${Math.round((it.bytes / it.total) * 100)}%)` : ''}${it.error ? ` — ${esc(it.error)}` : ''}</div>
                </div>
                <div class="track-actions" style="opacity:1">
                  <button class="icon-btn-sm dl-rm" data-id="${esc(it.track.id)}" title="Remove">×</button>
                </div>
                <div class="track-dur">${fmtBytes(it.bytes || it.total)}</div>
              </div>`
            )
            .join('')}</div>`
        : '<div class="empty-state"><h3>No downloads yet</h3><p>Click ↓ on any song or album to download for offline listening.</p></div>'
    }`;

  if (completedTracks.length) $('#btn-dl-play', root).onclick = () => playTrackList(completedTracks, 0);
  const retry = $('#btn-dl-retry', root);
  if (retry) retry.onclick = () => window.mono.call('downloads.retry_failed', {});
  const clear = $('#btn-dl-clear', root);
  if (clear) clear.onclick = () => window.mono.call('downloads.remove_all', {});
  $$('.dl-rm', root).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); window.mono.call('downloads.remove', { trackIds: [b.dataset.id] }); }; });
  $$('.track-row', root).forEach((r) => {
    r.onclick = () => { const it = items[Number(r.dataset.dlIdx)]; if (it && it.state === 'completed') playTrackList([it.track], 0); };
  });
}

/* ==================== v0.2.31 Theme / Tray / Updates ==================== */

const BUILTIN_THEMES = [
  { id: 'monochrome', name: 'Black', light: false, bg: '#000000', surface: '#0c0c0c', surface2: '#151515', surface3: '#202020', border: '#222222', text: '#f5f5f5', muted: '#9a9a9a', dim: '#666666', accent: '#ffffff', onAccent: '#000000', danger: '#ff4d4d' },
  { id: 'dark', name: 'Dark', light: false, bg: '#0a0a0a', surface: '#141414', surface2: '#1f1f1f', surface3: '#2a2a2a', border: '#2a2a2a', text: '#ededed', muted: '#a0a0a0', dim: '#6e6e6e', accent: '#3b82f6', onAccent: '#ffffff', danger: '#ff6b6b' },
  { id: 'white', name: 'White', light: true, bg: '#f5f5f5', surface: '#ebebeb', surface2: '#e2e2e2', surface3: '#d6d6d6', border: '#cccccc', text: '#1a1a1a', muted: '#555555', dim: '#777777', accent: '#1a1a1a', onAccent: '#ffffff', danger: '#dc2626' },
  { id: 'ocean', name: 'Ocean', light: false, bg: '#0c1821', surface: '#132230', surface2: '#1b2838', surface3: '#1e3a52', border: '#1e3a52', text: '#e0f4ff', muted: '#94c5e0', dim: '#5e8aa8', accent: '#06b6d4', onAccent: '#042029', danger: '#fb7185' },
  { id: 'purple', name: 'Purple', light: false, bg: '#0f0514', surface: '#180923', surface2: '#1e0a2e', surface3: '#2d1545', border: '#2d1545', text: '#f3e8ff', muted: '#c4b5fd', dim: '#8b72b5', accent: '#a855f7', onAccent: '#13041d', danger: '#fb7185' },
  { id: 'forest', name: 'Forest', light: false, bg: '#0a1409', surface: '#122012', surface2: '#1a2e1a', surface3: '#2d4a2d', border: '#2d4a2d', text: '#e8f5e9', muted: '#86efac', dim: '#579c6c', accent: '#22c55e', onAccent: '#05200e', danger: '#f87171' },
  { id: 'mocha', name: 'Mocha', light: false, bg: '#1e1e2e', surface: '#242536', surface2: '#313244', surface3: '#45475a', border: '#313244', text: '#cdd6f4', muted: '#a6adc8', dim: '#7f849c', accent: '#89b4fa', onAccent: '#11111b', danger: '#f38ba8' },
  { id: 'machiatto', name: 'Macchiato', light: false, bg: '#24273a', surface: '#2b2f44', surface2: '#363a4f', surface3: '#494d64', border: '#363a4f', text: '#cad3f5', muted: '#a5adcb', dim: '#8087a2', accent: '#8aadf4', onAccent: '#181926', danger: '#ed8796' },
  { id: 'frappe', name: 'Frappé', light: false, bg: '#303446', surface: '#373b50', surface2: '#414559', surface3: '#51576d', border: '#414559', text: '#c6d0f5', muted: '#a5adce', dim: '#838ba7', accent: '#8caaee', onAccent: '#232634', danger: '#e78284' },
  { id: 'latte', name: 'Latte', light: true, bg: '#eff1f5', surface: '#e6e9ef', surface2: '#ccd0da', surface3: '#bcc0cc', border: '#ccd0da', text: '#4c4f69', muted: '#6c6f85', dim: '#8c8fa1', accent: '#1e66f5', onAccent: '#ffffff', danger: '#d20f39' },
];

const ACCENT_PRESETS = [
  { id: 'red', name: 'Red', hex: '#ef4444' },
  { id: 'orange', name: 'Orange', hex: '#f97316' },
  { id: 'amber', name: 'Amber', hex: '#f5b70b' },
  { id: 'lime', name: 'Lime', hex: '#84cc16' },
  { id: 'green', name: 'Green', hex: '#22c55e' },
  { id: 'teal', name: 'Teal', hex: '#14b8a6' },
  { id: 'sky', name: 'Sky', hex: '#38bdf8' },
  { id: 'blue', name: 'Blue', hex: '#3b82f6' },
  { id: 'violet', name: 'Violet', hex: '#8b5cf6' },
  { id: 'pink', name: 'Pink', hex: '#ec4899' },
];

function defaultCustomTheme() {
  return {
    bg: '#0b0c10',
    surface: '#12141b',
    surface2: '#1b1e28',
    border: '#262a36',
    text: '#f5f6f8',
    muted: '#9ca3af',
    accent: '#22c55e',
    danger: '#ef4444',
  };
}

function loadAppearanceState() {
  const fallback = {
    mode: 'dynamic', // 'dynamic' | 'builtin' | 'custom'
    presetId: 'monochrome',
    accentHex: '',
    custom: defaultCustomTheme(),
    customCss: '',
    customCssEnabled: false,
  };
  try {
    const raw = localStorage.getItem('mono.appearance');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      ...fallback,
      ...parsed,
      custom: { ...defaultCustomTheme(), ...(parsed.custom || {}) },
    };
  } catch {
    return fallback;
  }
}

const appearanceState = loadAppearanceState();
let lastDynamicCoverUrl = '';
let lastDynamicPalette = null;

function saveAppearanceState() {
  try { localStorage.setItem('mono.appearance', JSON.stringify(appearanceState)); } catch {}
}

function isValidHex(h) {
  return typeof h === 'string' && /^#[0-9a-fA-F]{6}$/.test(h.trim());
}

function hexToRgb(h) {
  const c = (h || '#000000').replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function mixHex(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t);
}

function contrastTextFor(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#000000' : '#ffffff';
}

function setThemeVars(vars) {
  const root = document.documentElement;
  root.style.setProperty('--bg', vars.bg);
  root.style.setProperty('--surface-1', vars.surface);
  root.style.setProperty('--surface-2', vars.surface2);
  root.style.setProperty('--surface-3', vars.surface3 || mixHex(vars.surface2, vars.text, 0.08));
  root.style.setProperty('--border', vars.border);
  root.style.setProperty('--text', vars.text);
  root.style.setProperty('--text-muted', vars.muted);
  root.style.setProperty('--text-dim', vars.dim || mixHex(vars.muted, vars.bg, 0.4));
  root.style.setProperty('--accent', vars.accent);
  root.style.setProperty('--accent-text', vars.onAccent || contrastTextFor(vars.accent));
  root.style.setProperty('--danger', vars.danger || '#ff4d4d');
}

function applyCustomCss() {
  const el = document.getElementById('user-custom-css');
  if (!el) return;
  el.textContent = appearanceState.customCssEnabled ? (appearanceState.customCss || '') : '';
}

function applyAppearance() {
  if (appearanceState.mode === 'dynamic') {
    const base = BUILTIN_THEMES[0];
    setThemeVars(lastDynamicPalette || base);
  } else if (appearanceState.mode === 'builtin') {
    const preset = BUILTIN_THEMES.find((t) => t.id === appearanceState.presetId) || BUILTIN_THEMES[0];
    const accent = isValidHex(appearanceState.accentHex) ? appearanceState.accentHex : preset.accent;
    setThemeVars({ ...preset, accent, onAccent: contrastTextFor(accent) });
  } else {
    const c = appearanceState.custom;
    setThemeVars({
      ...c,
      surface3: mixHex(c.surface2, c.text, 0.08),
      dim: mixHex(c.muted, c.bg, 0.42),
      onAccent: contrastTextFor(c.accent),
    });
  }
  applyCustomCss();
}

function extractDynamicPalette(coverUrl) {
  if (!coverUrl) {
    lastDynamicCoverUrl = '';
    lastDynamicPalette = null;
    if (appearanceState.mode === 'dynamic') applyAppearance();
    return;
  }
  if (coverUrl === lastDynamicCoverUrl) return;
  lastDynamicCoverUrl = coverUrl;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      const size = 24;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;

      let bestR = 255, bestG = 255, bestB = 255, bestScore = -1;
      let sumR = 0, sumG = 0, sumB = 0, count = 0;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 180) continue;
        sumR += r; sumG += g; sumB += b; count++;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        const val = max / 255;
        const score = sat * 2.2 + (val > 0.25 && val < 0.92 ? 0.8 : 0.1);
        if (score > bestScore) {
          bestScore = score;
          bestR = r; bestG = g; bestB = b;
        }
      }
      if (count === 0) return;
      const avgHex = rgbToHex(sumR / count, sumG / count, sumB / count);
      let accent = rgbToHex(bestR, bestG, bestB);
      // Boost overly dark accent so buttons/text stay readable on dark base
      const accRgb = hexToRgb(accent);
      const accLum = (0.299 * accRgb.r + 0.587 * accRgb.g + 0.114 * accRgb.b) / 255;
      if (accLum < 0.35) accent = mixHex(accent, '#ffffff', 0.45);
      if (bestScore < 0.45) accent = '#ffffff';

      lastDynamicPalette = {
        bg: mixHex('#050507', avgHex, 0.08),
        surface: mixHex('#0d0d10', avgHex, 0.11),
        surface2: mixHex('#17171c', avgHex, 0.14),
        surface3: mixHex('#23232a', avgHex, 0.16),
        border: mixHex('#25252d', avgHex, 0.18),
        text: '#f5f5f7',
        muted: mixHex('#a3a3ad', avgHex, 0.12),
        dim: '#6c6c78',
        accent,
        onAccent: contrastTextFor(accent),
        danger: '#ff5c5c',
      };
      if (appearanceState.mode === 'dynamic' && lastDynamicCoverUrl === coverUrl) {
        applyAppearance();
      }
    } catch {
      lastDynamicPalette = null;
      if (appearanceState.mode === 'dynamic') applyAppearance();
    }
  };
  img.onerror = () => {
    lastDynamicPalette = null;
    if (appearanceState.mode === 'dynamic') applyAppearance();
  };
  img.src = coverUrl;
}

function encodeMT1(custom) {
  const spec = {
    v: 1,
    name: 'Desktop Custom',
    author: 'Monochrome Desktop',
    scheme: contrastTextFor(custom.bg) === '#000000' ? 'light' : 'dark',
    colors: {
      background: custom.bg,
      surface: custom.surface,
      surface2: custom.surface2,
      surface3: mixHex(custom.surface2, custom.text, 0.08),
      border: custom.border,
      text: custom.text,
      muted: custom.muted,
      accent: custom.accent,
      onAccent: contrastTextFor(custom.accent),
      danger: custom.danger,
    },
  };
  const json = JSON.stringify(spec);
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `MT1.${b64}`;
}

function decodeMT1(raw) {
  const cleaned = String(raw || '').trim();
  const match = cleaned.match(/MT1\.[A-Za-z0-9_-]+/);
  if (!match) throw new Error('Invalid code (must start with MT1.)');
  let b64 = match[0].slice(4).replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const spec = JSON.parse(decodeURIComponent(escape(atob(b64))));
  const c = spec?.colors || {};
  const d = defaultCustomTheme();
  return {
    bg: isValidHex(c.background) ? c.background : d.bg,
    surface: isValidHex(c.surface) ? c.surface : d.surface,
    surface2: isValidHex(c.surface2) ? c.surface2 : d.surface2,
    border: isValidHex(c.border) ? c.border : d.border,
    text: isValidHex(c.text) ? c.text : d.text,
    muted: isValidHex(c.muted) ? c.muted : d.muted,
    accent: isValidHex(c.accent) ? c.accent : d.accent,
    danger: isValidHex(c.danger) ? c.danger : d.danger,
  };
}

function loadCloseBehavior() {
  try {
    const v = localStorage.getItem('mono.closeBehavior');
    if (v === 'ask' || v === 'tray' || v === 'quit') return v;
  } catch {}
  return 'ask';
}

let closeBehaviorMode = loadCloseBehavior();

function loadAutoCheckUpdates() {
  try { return localStorage.getItem('mono.autoCheckUpdates') !== '0'; } catch { return true; }
}

let autoCheckUpdates = loadAutoCheckUpdates();
let lastUpdateInfo = null;

function showUpdateBanner(info) {
  const banner = $('#update-banner');
  const txt = $('#update-banner-text');
  const dl = $('#update-banner-download');
  const skip = $('#update-banner-skip');
  const later = $('#update-banner-later');
  if (!banner || !txt || !info?.updateAvailable) return;
  txt.textContent = `Monochrome v${info.latestVersion} is available (you have v${info.currentVersion}).`;
  banner.classList.remove('hidden');
  dl.onclick = () => {
    window.mono.openExternal?.(info.url);
    banner.classList.add('hidden');
  };
  skip.onclick = () => {
    try { localStorage.setItem('mono.skippedVersion', info.latestVersion); } catch {}
    banner.classList.add('hidden');
    toast(`Skipped v${info.latestVersion}`);
  };
  later.onclick = () => banner.classList.add('hidden');
}

async function runUpdateCheck(manual = false, statusEl = null) {
  if (!window.mono.checkForUpdates) return;
  if (statusEl) statusEl.textContent = 'Checking for updates…';
  const info = await window.mono.checkForUpdates();
  lastUpdateInfo = info;
  if (!info?.ok) {
    if (statusEl) statusEl.textContent = `Could not check (${info?.error || 'offline'}).`;
    if (manual) toast('Could not reach GitHub Releases');
    return;
  }
  if (info.updateAvailable) {
    if (statusEl) statusEl.textContent = `Update available: v${info.latestVersion}`;
    let skipped = '';
    try { skipped = localStorage.getItem('mono.skippedVersion') || ''; } catch {}
    if (manual || skipped !== info.latestVersion) {
      showUpdateBanner(info);
    }
  } else {
    if (statusEl) statusEl.textContent = `Up to date (v${info.currentVersion})`;
    if (manual) toast(`You're on the latest version (v${info.currentVersion})`);
  }
}

function renderAppearanceCardHtml() {
  const m = appearanceState.mode;
  const presetsHtml = BUILTIN_THEMES.map((t) => `
    <button type="button" class="theme-preset-card ${appearanceState.presetId === t.id ? 'active' : ''}" data-preset-id="${t.id}">
      <div class="theme-swatch-row">
        <span class="theme-swatch-dot" style="background:${t.bg}"></span>
        <span class="theme-swatch-dot" style="background:${t.surface2}"></span>
        <span class="theme-swatch-dot" style="background:${t.accent}"></span>
      </div>
      <div class="theme-preset-name">${esc(t.name)}</div>
    </button>
  `).join('');

  const accentsHtml = ACCENT_PRESETS.map((a) => `
    <button type="button" class="accent-dot ${appearanceState.accentHex === a.hex ? 'active' : ''}" data-accent-hex="${a.hex}" title="${a.name}" style="background:${a.hex}"></button>
  `).join('');

  const c = appearanceState.custom;
  return `
    <div class="settings-card">
      <h3>Appearance</h3>
      <div class="theme-mode-tabs">
        <button type="button" class="theme-mode-tab ${m === 'dynamic' ? 'active' : ''}" data-theme-mode="dynamic">Dynamic (Cover Art)</button>
        <button type="button" class="theme-mode-tab ${m === 'builtin' ? 'active' : ''}" data-theme-mode="builtin">Built-in Themes</button>
        <button type="button" class="theme-mode-tab ${m === 'custom' ? 'active' : ''}" data-theme-mode="custom">Custom Theme</button>
      </div>

      ${m === 'dynamic' ? `
        <div style="font-size:13px;color:var(--text-muted);">Automatically adapts accent and subtle surface tints to the currently playing track's album cover. Falls back to OLED Black when nothing is playing.</div>
      ` : ''}

      ${m === 'builtin' ? `
        <div class="theme-preset-grid">${presetsHtml}</div>
        <div class="form-row" style="margin-bottom:4px;">
          <label>Accent Override</label>
          <div class="accent-swatch-row">
            <button type="button" class="btn btn-xs" id="btn-accent-default">Theme Default</button>
            ${accentsHtml}
            <input type="color" id="input-accent-custom" value="${isValidHex(appearanceState.accentHex) ? appearanceState.accentHex : '#ffffff'}" title="Custom accent hex" />
          </div>
        </div>
      ` : ''}

      ${m === 'custom' ? `
        <div class="custom-color-grid">
          ${[
            ['bg', 'Background'],
            ['surface', 'Surface'],
            ['surface2', 'Raised'],
            ['border', 'Border'],
            ['text', 'Text'],
            ['muted', 'Muted'],
            ['accent', 'Accent'],
            ['danger', 'Danger'],
          ].map(([key, label]) => `
            <label class="color-picker-item">
              <span>${label}</span>
              <input type="color" data-custom-color="${key}" value="${c[key]}" />
            </label>
          `).join('')}
        </div>
        <div class="form-row">
          <label>Mobile Share Code (<code>MT1.*</code>)</label>
          <textarea id="theme-mt1-box" class="theme-code-input" placeholder="Paste an MT1.* share code here to import…"></textarea>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-xs" id="btn-mt1-import">Import MT1 Code</button>
          <button type="button" class="btn btn-xs" id="btn-mt1-export">Copy MT1 Code</button>
          <button type="button" class="btn btn-xs" id="btn-custom-reset">Reset Colors</button>
        </div>
      ` : ''}

      <details class="custom-css-details" ${appearanceState.customCssEnabled ? 'open' : ''}>
        <summary>Advanced: Custom CSS</summary>
        <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">
          Injects custom CSS into the app. Press <code>Ctrl+Shift+Alt+C</code> (or <code>Cmd+Shift+Alt+C</code>) anytime to disable it if something looks broken.
        </div>
        <textarea id="custom-css-textarea" placeholder=":root { --radius-md: 16px; }">${esc(appearanceState.customCss || '')}</textarea>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-xs" id="btn-apply-css">Apply CSS</button>
          <label style="font-size:12.5px;display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="chk-css-enabled" ${appearanceState.customCssEnabled ? 'checked' : ''} />
            Enabled
          </label>
          <button type="button" class="btn btn-xs" id="btn-reset-css">Reset CSS</button>
        </div>
      </details>
    </div>
  `;
}

function bindAppearanceCard(root) {
  $$('.theme-mode-tab', root).forEach((btn) => {
    btn.onclick = () => {
      appearanceState.mode = btn.dataset.themeMode;
      saveAppearanceState();
      applyAppearance();
      renderSettings(root);
    };
  });

  $$('.theme-preset-card', root).forEach((btn) => {
    btn.onclick = () => {
      appearanceState.presetId = btn.dataset.presetId;
      saveAppearanceState();
      applyAppearance();
      renderSettings(root);
    };
  });

  const defAccent = $('#btn-accent-default', root);
  if (defAccent) {
    defAccent.onclick = () => {
      appearanceState.accentHex = '';
      saveAppearanceState();
      applyAppearance();
      renderSettings(root);
    };
  }
  $$('.accent-dot', root).forEach((btn) => {
    btn.onclick = () => {
      appearanceState.accentHex = btn.dataset.accentHex;
      saveAppearanceState();
      applyAppearance();
      renderSettings(root);
    };
  });
  const accCustom = $('#input-accent-custom', root);
  if (accCustom) {
    accCustom.oninput = (e) => {
      appearanceState.accentHex = e.target.value;
      saveAppearanceState();
      applyAppearance();
    };
  }

  $$('[data-custom-color]', root).forEach((inp) => {
    inp.oninput = (e) => {
      const k = e.target.dataset.customColor;
      appearanceState.custom[k] = e.target.value;
      saveAppearanceState();
      applyAppearance();
    };
  });

  const btnImport = $('#btn-mt1-import', root);
  if (btnImport) {
    btnImport.onclick = () => {
      try {
        const raw = $('#theme-mt1-box', root).value;
        appearanceState.custom = decodeMT1(raw);
        saveAppearanceState();
        applyAppearance();
        renderSettings(root);
        toast('Imported MT1 theme!');
      } catch (err) {
        toast(`Import failed: ${err.message}`);
      }
    };
  }
  const btnExport = $('#btn-mt1-export', root);
  if (btnExport) {
    btnExport.onclick = () => {
      const code = encodeMT1(appearanceState.custom);
      $('#theme-mt1-box', root).value = code;
      navigator.clipboard?.writeText(code).catch(() => {});
      toast('MT1 share code copied!');
    };
  }
  const btnResetCustom = $('#btn-custom-reset', root);
  if (btnResetCustom) {
    btnResetCustom.onclick = () => {
      appearanceState.custom = defaultCustomTheme();
      saveAppearanceState();
      applyAppearance();
      renderSettings(root);
      toast('Custom colors reset');
    };
  }

  const btnApplyCss = $('#btn-apply-css', root);
  if (btnApplyCss) {
    btnApplyCss.onclick = () => {
      appearanceState.customCss = $('#custom-css-textarea', root).value;
      appearanceState.customCssEnabled = true;
      saveAppearanceState();
      applyCustomCss();
      const chk = $('#chk-css-enabled', root);
      if (chk) chk.checked = true;
      toast('Custom CSS applied');
    };
  }
  const chkCss = $('#chk-css-enabled', root);
  if (chkCss) {
    chkCss.onchange = (e) => {
      appearanceState.customCssEnabled = e.target.checked;
      saveAppearanceState();
      applyCustomCss();
      toast(e.target.checked ? 'Custom CSS enabled' : 'Custom CSS disabled');
    };
  }
  const btnResetCss = $('#btn-reset-css', root);
  if (btnResetCss) {
    btnResetCss.onclick = () => {
      appearanceState.customCss = '';
      appearanceState.customCssEnabled = false;
      saveAppearanceState();
      applyCustomCss();
      renderSettings(root);
      toast('Custom CSS cleared');
    };
  }
}

/* ---- Custom animated dropdown helper ---- */
function renderMonoSelectHtml(id, options, selectedValue) {
  const cur = options.find((o) => o.value === selectedValue) || options[0];
  return `
    <div class="mono-select" id="${id}-wrap" data-value="${esc(cur.value)}">
      <button type="button" class="mono-select-trigger" id="${id}-trigger" aria-haspopup="listbox" aria-expanded="false">
        <span class="mono-select-label">${esc(cur.label)}</span>
        <svg class="mono-select-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="mono-select-menu" role="listbox">
        ${options.map((o) => `
          <button type="button" class="mono-select-option ${o.value === cur.value ? 'selected' : ''}" data-value="${esc(o.value)}" role="option" aria-selected="${o.value === cur.value}">
            <span>${esc(o.label)}</span>
            <span class="mono-select-check">✓</span>
          </button>
        `).join('')}
      </div>
    </div>`;
}

function bindMonoSelect(id, root, onChange) {
  const wrap = $(`#${id}-wrap`, root);
  if (!wrap) return;
  const trigger = $(`#${id}-trigger`, wrap);
  const labelEl = $('.mono-select-label', wrap);

  const closeAll = () => {
    $$('.mono-select.open').forEach((el) => {
      el.classList.remove('open');
      $('.mono-select-trigger', el)?.setAttribute('aria-expanded', 'false');
    });
  };

  trigger.onclick = (e) => {
    e.stopPropagation();
    const wasOpen = wrap.classList.contains('open');
    closeAll();
    if (!wasOpen) {
      wrap.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
    }
  };

  $$('.mono-select-option', wrap).forEach((opt) => {
    opt.onclick = (e) => {
      e.stopPropagation();
      const val = opt.dataset.value;
      const text = opt.querySelector('span')?.textContent || val;
      wrap.dataset.value = val;
      labelEl.textContent = text;
      $$('.mono-select-option', wrap).forEach((o) => {
        const sel = o === opt;
        o.classList.toggle('selected', sel);
        o.setAttribute('aria-selected', sel ? 'true' : 'false');
      });
      closeAll();
      onChange?.(val, text);
    };
  });
}

document.addEventListener('click', () => {
  $$('.mono-select.open').forEach((el) => {
    el.classList.remove('open');
    $('.mono-select-trigger', el)?.setAttribute('aria-expanded', 'false');
  });
});

let currentRecentTab = 'songs'; // 'songs' | 'albums' | 'artists'

function renderSettings(root) {
  const q = (state.library.quality || 'LOSSLESS').toLowerCase();
  const signedIn = state.account.signedIn;

  root.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <div class="settings-grid">
      ${renderAppearanceCardHtml()}

      <div class="settings-card">
        <h3>Audio & Playback</h3>
        <div class="form-row">
          <label>Streaming Quality</label>
          ${renderMonoSelectHtml('set-quality', [
            { value: 'lossless', label: 'Lossless (FLAC, up to 24-bit)' },
            { value: 'high', label: 'High (~320 kbps)' },
            { value: 'low', label: 'Data Saver (lower bitrate)' },
          ], q)}
        </div>
        <div class="toggle-row">
          <div>
            <div style="font-weight:600">Autoplay Radio</div>
            <div style="font-size:12px;color:#9a9a9a">Continue playing similar songs when queue ends</div>
          </div>
          <input id="set-autoplay" type="checkbox" ${state.library.autoplay ? 'checked' : ''} style="width:18px;height:18px;accent-color:#fff;" />
        </div>
        <div class="toggle-row">
          <div>
            <div style="font-weight:600">Cross-Device Playback (Connect)</div>
            <div style="font-size:12px;color:#9a9a9a">Sync and hand off playback across your signed-in devices</div>
          </div>
          <input id="set-connect-enabled" type="checkbox" ${state.connectEnabled ? 'checked' : ''} style="width:18px;height:18px;accent-color:#1db954;" />
        </div>
        <div class="form-row" style="margin-top:10px;">
          <label>Device Name</label>
          <div style="display:flex;gap:8px;">
            <input id="set-device-name" class="input-text" type="text" value="${esc(state.connectDeviceName)}" maxlength="64" />
            <button id="btn-save-device-name" class="btn">Save</button>
          </div>
        </div>
        <div style="margin-top:12px;"><button id="btn-clear-stream-cache" class="btn">Clear Stream Cache</button></div>
      </div>

      <div class="settings-card">
        <h3>Monochrome Account & Sync</h3>
        ${
          signedIn
            ? `<div style="margin-bottom:14px;">
                <div style="font-weight:600">${esc(state.account.profile?.display_name || state.account.profile?.displayName || state.account.user?.email || 'Signed In')}</div>
                <div style="font-size:12px;color:#9a9a9a">${esc(state.account.user?.email || '')}</div>
                <div style="font-size:12px;color:#666;margin-top:4px;">${state.syncStatus.syncing ? 'Syncing...' : state.syncStatus.lastSynced ? 'Synced' : 'Ready to sync'}</div>
              </div>
              <div style="display:flex;gap:8px;">
                <button id="btn-sync-now" class="btn btn-primary">Sync Now</button>
                <button id="btn-sign-out" class="btn btn-danger">Sign Out</button>
              </div>`
            : `<div class="form-row"><label>Email</label><input id="acc-email" class="input-text" type="email" placeholder="you@example.com" /></div>
              <div class="form-row"><label>Password</label><input id="acc-pass" class="input-text" type="password" placeholder="••••••••" /></div>
              <div style="display:flex;gap:8px;">
                <button id="btn-sign-in" class="btn btn-primary">Sign In</button>
                <button id="btn-sign-up" class="btn">Create Account</button>
              </div>`
        }
      </div>

      <div class="settings-card">
        <h3>Server & Advanced</h3>
        <div class="form-row"><label>API Root URL</label><input id="set-api-root" class="input-text" type="text" value="${esc(state.apiRoot)}" /></div>
        <div style="display:flex;gap:8px;">
          <button id="btn-save-api" class="btn btn-primary">Save API Root</button>
          <button id="btn-reset-api" class="btn">Reset Default</button>
        </div>
        <div style="margin-top:16px;font-size:12px;color:var(--text-dim);">Monochrome Desktop v0.2.32 · Powered by native Rust <code>mono_core</code></div>
      </div>

      <div class="settings-card">
        <h3>Window & System Tray</h3>
        <div class="form-row">
          <label>When closing the window</label>
          ${renderMonoSelectHtml('set-close-behavior', [
            { value: 'ask', label: 'Ask every time' },
            { value: 'tray', label: 'Minimize to system tray' },
            { value: 'quit', label: 'Quit app' },
          ], closeBehaviorMode)}
        </div>
        <div style="font-size:12px;color:var(--text-muted);">Minimizing to the tray keeps music playing in the background. Right-click the tray icon for playback controls.</div>
      </div>

      <div class="settings-card">
        <h3>Updates</h3>
        <div class="form-row" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <label style="margin:0;display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" id="set-auto-updates" ${autoCheckUpdates ? 'checked' : ''} />
            Check for updates automatically on startup
          </label>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:8px;">
          <button id="btn-check-updates" class="btn btn-primary" type="button">Check for updates</button>
          <span id="update-status-text" style="font-size:12.5px;color:var(--text-muted);">Current version: v0.2.32</span>
        </div>
      </div>
    </div>`;

  bindMonoSelect('set-quality', root, (val) => { window.mono.call('library.set_quality', { quality: val }); toast(`Quality set to ${val}`); });
  $('#set-autoplay', root).onchange = (e) => window.mono.call('library.set_autoplay', { on: e.target.checked });
  $('#set-connect-enabled', root).onchange = (e) => {
    state.connectEnabled = e.target.checked;
    try { localStorage.setItem('mono.connectEnabled', state.connectEnabled ? '1' : '0'); } catch {}
    syncConnectSession();
    renderConnectUI();
    toast(state.connectEnabled ? 'Cross-device playback enabled' : 'Cross-device playback disabled');
  };
  $('#btn-save-device-name', root).onclick = () => {
    const val = ($('#set-device-name', root).value || '').trim().slice(0, 64);
    if (!val) return;
    state.connectDeviceName = val;
    try { localStorage.setItem('mono.connectDeviceName', val); } catch {}
    window.mono.call('connect.rename', { name: val }).catch(() => {});
    renderConnectUI();
    toast(`Device renamed to "${val}"`);
  };
  $('#btn-clear-stream-cache', root).onclick = () => { window.mono.call('streams.clear_cache', {}); toast('Stream cache cleared'); };

  if (signedIn) {
    $('#btn-sync-now', root).onclick = () => { window.mono.call('sync.sync_now', {}); toast('Sync started'); };
    $('#btn-sign-out', root).onclick = async () => { await window.mono.call('account.sign_out', {}); toast('Signed out'); renderSettings(root); };
  } else {
    $('#btn-sign-in', root).onclick = async () => {
      try {
        await window.mono.call('account.sign_in', { email: $('#acc-email', root).value.trim(), password: $('#acc-pass', root).value });
        toast('Signed in!'); renderSettings(root);
      } catch (e) { toast(`Sign in failed: ${e.message}`); }
    };
    $('#btn-sign-up', root).onclick = async () => {
      try {
        const res = await window.mono.call('account.sign_up', { email: $('#acc-email', root).value.trim(), password: $('#acc-pass', root).value });
        toast(res.needsConfirmation ? 'Check your email to confirm your account' : 'Account created!'); renderSettings(root);
      } catch (e) { toast(`Sign up failed: ${e.message}`); }
    };
  }

  $('#btn-save-api', root).onclick = async () => {
    const val = $('#set-api-root', root).value.trim();
    const res = await window.mono.call('settings.set_api_root', { root: val || null });
    state.apiRoot = res.apiRoot; toast('API root updated');
  };
  $('#btn-reset-api', root).onclick = async () => {
    const res = await window.mono.call('settings.set_api_root', { root: null });
    state.apiRoot = res.apiRoot; $('#set-api-root', root).value = res.apiRoot; toast('API root reset to default');
  };

  bindAppearanceCard(root);

  bindMonoSelect('set-close-behavior', root, (val, label) => {
    closeBehaviorMode = val;
    try { localStorage.setItem('mono.closeBehavior', closeBehaviorMode); } catch {}
    window.mono.setCloseBehavior?.(closeBehaviorMode);
    toast(`Close behavior: ${label}`);
  });
  const chkUpd = $('#set-auto-updates', root);
  if (chkUpd) {
    chkUpd.onchange = (e) => {
      autoCheckUpdates = e.target.checked;
      try { localStorage.setItem('mono.autoCheckUpdates', autoCheckUpdates ? '1' : '0'); } catch {}
    };
  }
  const btnUpd = $('#btn-check-updates', root);
  if (btnUpd) {
    btnUpd.onclick = () => runUpdateCheck(true, $('#update-status-text', root));
  }
}

/* ==================== Right Drawer ==================== */
function openDrawer(tab) {
  const drawer = $('#right-drawer');
  const content = $('#drawer-content');
  if (state.drawerOpen && state.drawerTab === tab) {
    state.drawerOpen = false;
    drawer.classList.remove('open');
  } else {
    const tabChanged = state.drawerTab !== tab;
    state.drawerOpen = true;
    state.drawerTab = tab;
    drawer.classList.add('open');
    renderDrawer();
    if (tabChanged && content) {
      content.classList.remove('anim-in');
      void content.offsetWidth;
      content.classList.add('anim-in');
    }
    if (tab === 'lyrics') startLyricsLoop();
  }
  updateDrawerButtons();
}

function updateDrawerButtons() {
  $('#btn-queue').classList.toggle('active', state.drawerOpen && state.drawerTab === 'queue');
  $('#btn-lyrics').classList.toggle('active', state.drawerOpen && state.drawerTab === 'lyrics');
  $('#btn-eq').classList.toggle('active', state.drawerOpen && state.drawerTab === 'eq');
  $$('.drawer-tab').forEach((b) => b.classList.toggle('active', b.dataset.drawer === state.drawerTab));
  updateFocusLyricsToolbar();
}

function renderDrawerIfOpen() { if (state.drawerOpen) renderDrawer(); }

function renderDrawer() {
  const box = $('#drawer-content');
  box.classList.toggle('lyrics-mode', state.drawerTab === 'lyrics');
  updateDrawerButtons();

  if (state.drawerTab === 'queue') {
    if (!state.queue.length) { box.innerHTML = '<div class="empty-state">Queue is empty</div>'; return; }
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="font-size:12px;color:#9a9a9a">${state.queue.length} tracks in queue</span>
        <button id="btn-clear-q" class="btn" style="padding:4px 10px;font-size:12px;">Clear</button>
      </div>
      ${state.queue
        .map(
          (t, idx) => `
          <div class="track-row ${idx === state.queueIndex ? 'playing' : ''}" data-q-idx="${idx}" style="grid-template-columns:24px 36px 1fr 24px;padding:6px;">
            <div class="track-num">${idx === state.queueIndex ? '▶' : idx + 1}</div>
            <img class="track-thumb" style="width:34px;height:34px" src="${esc(t.artwork || '')}" alt="" onerror="this.style.visibility='hidden'" />
            <div class="track-info">
              <div class="track-title-line" style="font-size:13px">${esc(t.title)}</div>
              <div class="track-sub">${esc(artistNames(t.artists))}</div>
            </div>
            <button class="icon-btn-sm q-rm" data-q-idx="${idx}" title="Remove">×</button>
          </div>`
        )
        .join('')}`;

    $('#btn-clear-q', box).onclick = () => {
      state.queue = currentTrack() ? [currentTrack()] : [];
      state.queueIndex = state.queue.length ? 0 : -1;
      resetPreload();
      renderDrawer();
    };
    $$('.track-row', box).forEach((r) => {
      r.onclick = (e) => { if (e.target.closest('.q-rm')) return; state.queueIndex = Number(r.dataset.qIdx); loadCurrentTrack(true); };
    });
    $$('.q-rm', box).forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.qIdx);
        state.queue.splice(idx, 1);
        if (idx < state.queueIndex) state.queueIndex--;
        resetPreload();
        renderDrawer();
      };
    });
  } else if (state.drawerTab === 'lyrics') {
    const t = currentTrack();
    if (!t) { box.innerHTML = '<div class="empty-state">Play a song to view lyrics</div>'; return; }
    if (state.lyricsLoading) { box.innerHTML = '<div class="empty-state">Fetching lyrics...</div>'; return; }
    box.innerHTML = buildLyricsHtml(state.lyrics, false);
    bindLyricsInteractions(box);
    syncLyricsInContainer(box);
    startLyricsLoop();
  } else if (state.drawerTab === 'eq') {
    box.innerHTML = `
      <div class="pill-row" style="margin-bottom:12px;">
        ${Object.keys(EQ_PRESETS)
          .map((p) => `<button class="pill eq-preset ${state.eqPreset === p ? 'active' : ''}" data-preset="${p}" style="padding:5px 11px;font-size:12px;">${p}</button>`)
          .join('')}
      </div>
      <div class="eq-sliders">
        ${EQ_FREQS.map(
          (f, i) => `
          <div class="eq-band">
            <label>${f >= 1000 ? f / 1000 + 'k' : f}</label>
            <input type="range" min="-12" max="12" step="0.5" value="${state.eqGains[i]}" data-band="${i}" class="eq-range" />
            <span id="eq-val-${i}">${state.eqGains[i] > 0 ? '+' : ''}${state.eqGains[i]}</span>
          </div>`
        ).join('')}
      </div>`;

    $$('.eq-preset', box).forEach((b) => {
      b.onclick = () => {
        state.eqPreset = b.dataset.preset;
        EQ_PRESETS[state.eqPreset].forEach((g, i) => applyEqBand(i, g));
        renderDrawer();
      };
    });
    $$('.eq-range', box).forEach((inp) => {
      inp.oninput = () => {
        const i = Number(inp.dataset.band);
        const val = Number(inp.value);
        state.eqPreset = 'Custom';
        applyEqBand(i, val);
        $(`#eq-val-${i}`, box).textContent = `${val > 0 ? '+' : ''}${val}`;
      };
    });
  }
}

/* ==================== Modals ==================== */
function openModal(html) { $('#modal-box').innerHTML = html; $('#modal-backdrop').classList.remove('hidden'); }
function closeModal() { $('#modal-backdrop').classList.add('hidden'); }

function openNewPlaylistModal() {
  openModal(`
    <h3>New Playlist</h3>
    <div class="form-row"><label>Name</label><input id="new-pl-name" class="input-text" type="text" placeholder="My Playlist" autofocus /></div>
    <div class="form-row"><label>Description (optional)</label><input id="new-pl-desc" class="input-text" type="text" placeholder="Notes about this playlist..." /></div>
    <div class="modal-footer"><button id="m-cancel" class="btn">Cancel</button><button id="m-create" class="btn btn-primary">Create</button></div>`);
  $('#m-cancel').onclick = closeModal;
  $('#m-create').onclick = async () => {
    const name = $('#new-pl-name').value.trim();
    if (!name) return;
    const pl = await window.mono.call('playlists.create', { name, description: $('#new-pl-desc').value.trim(), tracks: [] });
    closeModal(); toast(`Created "${pl.name}"`); navigate({ name: 'playlist', id: pl.id });
  };
}

function openAddToPlaylistModal(track) {
  const list = state.playlists.playlists || [];
  openModal(`
    <h3>Add to Playlist</h3>
    <div style="font-size:12px;color:#9a9a9a;margin-bottom:12px;">${esc(track.title)} — ${esc(artistNames(track.artists))}</div>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;">
      ${
        list.length
          ? list.map((pl) => `<button class="btn add-pl-opt" data-id="${esc(pl.id)}" style="justify-content:space-between"><span>${esc(pl.name)}</span><small style="color:#888">${(pl.tracks || []).length}</small></button>`).join('')
          : '<div style="color:#777;padding:10px 0;">No playlists yet. Create one from the sidebar first.</div>'
      }
    </div>
    <div class="modal-footer"><button id="m-cancel" class="btn">Close</button></div>`);
  $('#m-cancel').onclick = closeModal;
  $$('.add-pl-opt').forEach((b) => {
    b.onclick = async () => { await window.mono.call('playlists.add_tracks', { id: b.dataset.id, tracks: [track] }); closeModal(); toast('Added to playlist'); };
  });
}

/* ==================== Wire Controls & Events ==================== */
function bindGlobalControls() {
  $$('.nav-item').forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.nav;
      navigate({ name: target });
      if (target === 'search') {
        const inp = $('#global-search-input');
        if (inp) { inp.focus(); inp.select(); }
      }
    };
  });
  $('#btn-back').onclick = () => { if (state.historyIndex > 0) { state.historyIndex--; navigate(state.historyStack[state.historyIndex], false); } };
  $('#btn-forward').onclick = () => { if (state.historyIndex < state.historyStack.length - 1) { state.historyIndex++; navigate(state.historyStack[state.historyIndex], false); } };

  // Sidebar collapse
  const sidebarEl = $('#sidebar');
  const toggleBtn = $('#btn-toggle-sidebar');
  const setSidebarCollapsed = (collapsed) => {
    sidebarEl.classList.toggle('collapsed', collapsed);
    toggleBtn.title = collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)';
    try { localStorage.setItem('mono.sidebarCollapsed', collapsed ? '1' : '0'); } catch {}
  };
  const brandExpandBtn = $('#btn-brand-expand');
  if (brandExpandBtn) {
    brandExpandBtn.onclick = () => {
      if (sidebarEl.classList.contains('collapsed')) {
        setSidebarCollapsed(false);
      }
    };
  }
  const applyResponsiveSidebar = () => {
    if (window.innerWidth <= 1040 && !sidebarEl.classList.contains('collapsed')) {
      sidebarEl.classList.add('collapsed');
      toggleBtn.title = 'Expand sidebar (Ctrl+B)';
    }
  };
  window.addEventListener('resize', applyResponsiveSidebar);
  applyResponsiveSidebar();
  try { if (localStorage.getItem('mono.sidebarCollapsed') === '1') setSidebarCollapsed(true); } catch {}
  toggleBtn.onclick = () => setSidebarCollapsed(!sidebarEl.classList.contains('collapsed'));

  const profileBtn = $('#profile-btn');
  const profileMenu = $('#profile-menu');
  profileBtn.onclick = (e) => {
    e.stopPropagation();
    const isHidden = profileMenu.classList.toggle('hidden');
    profileBtn.classList.toggle('open', !isHidden);
    profileBtn.setAttribute('aria-expanded', String(!isHidden));
  };
  $('#profile-menu-settings').onclick = () => {
    closeProfileMenu();
    navigate({ name: 'settings' });
  };
  $('#btn-new-playlist').onclick = openNewPlaylistModal;
  $('#modal-backdrop').onclick = (e) => { if (e.target.id === 'modal-backdrop') closeModal(); };

  const searchForm = $('#topbar-search-form');
  const searchInput = $('#global-search-input');
  const searchClearBtn = $('#btn-clear-search');
  let lastSearchSubmitAt = 0;
  let lastSearchSubmitVal = '';
  const triggerSearchNow = () => {
    clearTimeout(searchDebounceTimer);
    const val = searchInput.value;
    const now = Date.now();
    if (val === lastSearchSubmitVal && now - lastSearchSubmitAt < 250) return;
    lastSearchSubmitVal = val;
    lastSearchSubmitAt = now;
    // Reset stale search state cleanly before executing new query
    state.searchResults = null;
    state.searchError = null;
    state.searchLoading = false;
    runSearch(val, true, true);
  };
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    triggerSearchNow();
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      triggerSearchNow();
    } else if (e.key === 'Escape') {
      searchInput.blur();
    }
  });
  searchInput.addEventListener('input', () => {
    updateSearchClearBtn();
    clearTimeout(searchDebounceTimer);
    state.searchError = null;
    const val = searchInput.value.trim();
    if (!val) {
      searchSeq++;
      state.searchQuery = '';
      state.searchResults = null;
      state.searchLoading = false;
      if (currentRoute().name === 'search') renderSearch($('#view-container'));
    }
  });
  searchClearBtn.onclick = () => {
    clearTimeout(searchDebounceTimer);
    searchSeq++;
    searchInput.value = '';
    updateSearchClearBtn();
    state.searchQuery = '';
    state.searchResults = null;
    state.searchError = null;
    state.searchLoading = false;
    if (currentRoute().name === 'search') renderSearch($('#view-container'));
    searchInput.focus();
  };

  // Open Focus Mode on clicking album photo
  $('#player-art-wrap').onclick = openFocusMode;

  // Player controls (Bottom bar + Focus Mode)
  const doLike = () => { const t = currentTrack(); if (t) window.mono.call('library.toggle_like', { track: t }); };
  if ($('#btn-player-dl')) $('#btn-player-dl').onclick = triggerCurrentTrackDownload;
  if ($('#btn-focus-dl')) $('#btn-focus-dl').onclick = triggerCurrentTrackDownload;
  const doShuffle = () => {
    state.shuffle = !state.shuffle;
    resetPreload();
    $('#btn-shuffle').classList.toggle('active', state.shuffle);
    $('#focus-shuffle').classList.toggle('active', state.shuffle);
    savePlaybackState(true);
  };
  const doRepeat = () => {
    const order = ['off', 'all', 'one'];
    state.repeat = order[(order.indexOf(state.repeat) + 1) % order.length];
    resetPreload();
    $('#btn-repeat').classList.toggle('active', state.repeat !== 'off');
    $('#focus-repeat').classList.toggle('active', state.repeat !== 'off');
    $('#btn-repeat').title = `Repeat: ${state.repeat}`;
    savePlaybackState(true);
    toast(`Repeat: ${state.repeat}`);
  };
  const doMute = () => {
    audio.muted = !audio.muted;
    const pct = Math.round(audio.volume * 100);
    syncVolumeSliders(pct);
    saveVolumeState(pct, audio.muted);
  };

  $('#btn-play').onclick = togglePlay;
  $('#focus-play').onclick = togglePlay;
  $('#btn-next').onclick = () => playNext(false);
  $('#focus-next').onclick = () => playNext(false);
  $('#btn-prev').onclick = playPrev;
  $('#focus-prev').onclick = playPrev;
  $('#btn-like').onclick = doLike;
  $('#focus-like').onclick = doLike;
  $('#btn-shuffle').onclick = doShuffle;
  $('#focus-shuffle').onclick = doShuffle;
  $('#btn-repeat').onclick = doRepeat;
  $('#focus-repeat').onclick = doRepeat;
  $('#btn-mute').onclick = doMute;
  $('#focus-mute').onclick = doMute;

  $('#btn-queue').onclick = () => openDrawer('queue');
  $('#btn-lyrics').onclick = () => openDrawer('lyrics');
  $('#btn-eq').onclick = () => openDrawer('eq');
  $('#btn-close-drawer').onclick = () => {
    state.drawerOpen = false;
    $('#right-drawer').classList.remove('open');
    updateDrawerButtons();
  };
  $$('.drawer-tab').forEach((b) => {
    b.onclick = () => {
      if (state.drawerTab === b.dataset.drawer) return;
      state.drawerTab = b.dataset.drawer;
      const content = $('#drawer-content');
      renderDrawer();
      if (content) {
        content.classList.remove('anim-in');
        void content.offsetWidth;
        content.classList.add('anim-in');
      }
      if (state.drawerTab === 'lyrics') startLyricsLoop();
    };
  });

  // Focus Mode topbar controls
  $('#focus-close').onclick = closeFocusMode;
  $('#focus-lyr-trans').onclick = () => toggleLyricsTranslation();
  $('#focus-lyr-rom').onclick = () => toggleLyricsRomanization();
  const dTransBtn = $('#drawer-lyr-trans');
  const dRomBtn = $('#drawer-lyr-rom');
  if (dTransBtn) dTransBtn.onclick = () => toggleLyricsTranslation();
  if (dRomBtn) dRomBtn.onclick = () => toggleLyricsRomanization();
  $('#focus-queue-btn').onclick = () => { closeFocusMode(); if (!state.drawerOpen || state.drawerTab !== 'queue') openDrawer('queue'); };
  $('#focus-lyrics-btn').onclick = () => {
    state.focusLyrics = !state.focusLyrics;
    updateFocusUI();
    if (state.focusLyrics) { renderFocusLyrics(); startLyricsLoop(); }
  };
  $('#focus-viz-btn').onclick = (e) => {
    e.stopPropagation();
    renderVizMenu();
    $('#focus-viz-menu').classList.toggle('hidden');
  };
  $('#viz-toggle-item').onclick = () => {
    state.vizEnabled = !state.vizEnabled;
    if (state.vizEnabled) startVisualizer(); else stopVisualizer();
    renderVizMenu();
    updateFocusUI();
  };
  $('#viz-prev-preset').onclick = () => {
    state.vizPresetIdx = (state.vizPresetIdx - 1 + VIZ_PRESETS.length) % VIZ_PRESETS.length;
    if (!state.vizEnabled) { state.vizEnabled = true; startVisualizer(); }
    renderVizMenu(); updateFocusUI();
  };
  $('#viz-next-preset').onclick = () => {
    state.vizPresetIdx = (state.vizPresetIdx + 1) % VIZ_PRESETS.length;
    if (!state.vizEnabled) { state.vizEnabled = true; startVisualizer(); }
    renderVizMenu(); updateFocusUI();
  };
  $('#viz-autocycle').onclick = () => {
    state.vizAutoCycle = !state.vizAutoCycle;
    updateVizAutoCycle();
    renderVizMenu();
  };
  const closeConnectPopover = () => {
    const pop = $('#connect-popover');
    if (pop) pop.classList.add('hidden');
  };
  const toggleConnectPopover = (e) => {
    if (e) e.stopPropagation();
    const pop = $('#connect-popover');
    if (!pop) return;
    renderConnectUI();
    pop.classList.toggle('hidden');
  };
  const btnDevices = $('#btn-devices');
  if (btnDevices) btnDevices.onclick = toggleConnectPopover;
  const connectPill = $('#connect-pill');
  if (connectPill) connectPill.onclick = toggleConnectPopover;
  const cPlayHere = $('#connect-play-here');
  if (cPlayHere) cPlayHere.onclick = () => {
    window.mono.call('connect.transfer', { to: state.connectDeviceId, current: buildConnectPlayback() }).catch(() => {});
    closeConnectPopover();
    toast('Transferring playback here...');
  };
  const cPrev = $('#connect-cmd-prev');
  if (cPrev) cPrev.onclick = () => window.mono.call('connect.command', { action: 'prev' }).catch(() => {});
  const cToggle = $('#connect-cmd-toggle');
  if (cToggle) cToggle.onclick = () => window.mono.call('connect.command', { action: 'toggle' }).catch(() => {});
  const cNext = $('#connect-cmd-next');
  if (cNext) cNext.onclick = () => window.mono.call('connect.command', { action: 'next' }).catch(() => {});

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.focus-viz-wrap')) $('#focus-viz-menu').classList.add('hidden');
    if (!e.target.closest('.profile-menu-wrap')) closeProfileMenu();
    if (!e.target.closest('#connect-popover') && !e.target.closest('#btn-devices') && !e.target.closest('#connect-pill')) {
      closeConnectPopover();
    }
  });

  // Seek sliders (both bottom bar and Focus Mode)
  const bindSeek = (el) => {
    el.oninput = () => {
      seeking = true;
      syncSeekSliders(Number(el.value));
    };
    el.onchange = () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = (Number(el.value) / 1000) * audio.duration;
      }
      seeking = false;
    };
  };
  bindSeek($('#seek-bar'));
  bindSeek($('#focus-seek-bar'));
  syncSeekSliders(0);

  // Volume sliders (both bottom bar and Focus Mode) with persistence
  let initialVolPct = 90;
  let initialMuted = false;
  try {
    const savedVol = localStorage.getItem('mono.volume');
    if (savedVol !== null) {
      const parsed = Number(savedVol);
      if (isFinite(parsed)) initialVolPct = Math.max(0, Math.min(100, Math.round(parsed)));
    }
    initialMuted = localStorage.getItem('mono.muted') === '1';
  } catch {}
  audio.volume = initialVolPct / 100;
  audio.muted = initialMuted;
  const bindVol = (el) => {
    el.oninput = () => {
      audio.muted = false;
      const pct = Number(el.value);
      audio.volume = pct / 100;
      syncVolumeSliders(pct);
      saveVolumeState(pct, false);
    };
  };
  bindVol($('#volume-bar'));
  bindVol($('#focus-volume-bar'));
  syncVolumeSliders(initialVolPct);

  // Audio events
  audio.addEventListener('play', () => { updatePlayStateIcons(true); startLyricsLoop(); reportConnectPlayback(true); });
  audio.addEventListener('pause', () => { updatePlayStateIcons(false); reportConnectPlayback(false); savePlaybackState(true); });
  audio.addEventListener('timeupdate', () => {
    const curStr = fmtTime(audio.currentTime);
    $('#time-current').textContent = curStr;
    $('#focus-time-cur').textContent = curStr;
    if (isFinite(audio.duration) && audio.duration > 0) {
      const durStr = fmtTime(audio.duration);
      $('#time-duration').textContent = durStr;
      $('#focus-time-dur').textContent = durStr;
      if (!seeking) syncSeekSliders(Math.round((audio.currentTime / audio.duration) * 1000));
      maybePreloadNext();
      savePlaybackState(false);
    }
  });
  audio.addEventListener('ended', () => playNext(true));

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeProfileMenu();
      if (state.focusOpen) { closeFocusMode(); return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      appearanceState.customCssEnabled = false;
      saveAppearanceState();
      applyCustomCss();
      toast('Custom CSS disabled (safe mode)');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault(); $('#btn-toggle-sidebar').click(); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); if (state.focusOpen) closeFocusMode(); searchInput.focus(); searchInput.select(); return;
    }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.code === 'ArrowRight') { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5); }
    else if (e.code === 'ArrowLeft') { audio.currentTime = Math.max(0, audio.currentTime - 5); }
    else if (state.focusOpen && e.key === '[') { $('#viz-prev-preset').click(); }
    else if (state.focusOpen && e.key === ']') { $('#viz-next-preset').click(); }
  });
}

/* ==================== Cross-Device Connect ==================== */
let lastConnectReportAt = 0;

function connectDeviceIconSvg(kind, size = 15) {
  const k = String(kind || '').toLowerCase();
  if (k.includes('phone') || k.includes('mobile') || k.includes('android') || k.includes('ios')) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`;
}

function buildConnectPlayback() {
  const track = currentTrack();
  if (!track) return null;
  const repeatInt = state.repeat === 'all' ? 1 : state.repeat === 'one' ? 2 : 0;
  return {
    track,
    queue: state.queue.slice(0, 100),
    index: Math.max(0, state.queueIndex),
    position: Number(audio.currentTime || 0),
    duration: Number(isFinite(audio.duration) ? audio.duration : (track.duration || 0)),
    playing: !audio.paused,
    volume: Number(audio.volume ?? 1),
    shuffle: Boolean(state.shuffle),
    repeat: repeatInt,
  };
}

function reportConnectPlayback(claim = false) {
  if (!state.connectEnabled || !state.account?.signedIn) return;
  const pb = buildConnectPlayback();
  if (!pb) return;
  lastConnectReportAt = Date.now();
  window.mono.call('connect.report', { playback: pb, claim }).catch(() => {});
}

function syncConnectSession() {
  if (state.connectEnabled && state.account?.signedIn) {
    window.mono.call('connect.start', {
      deviceId: state.connectDeviceId,
      name: state.connectDeviceName,
      kind: 'desktop',
    }).catch(() => {});
  } else {
    window.mono.call('connect.stop', {}).catch(() => {});
  }
}

async function handleConnectTakeover(playback, shouldPlay) {
  if (!playback) return;
  const q = Array.isArray(playback.queue) && playback.queue.length
    ? playback.queue
    : (playback.track ? [playback.track] : []);
  if (!q.length) return;
  resetPreload();
  state.queue = q;
  state.queueIndex = Math.max(0, Math.min(Number(playback.index || 0), q.length - 1));
  state.shuffle = Boolean(playback.shuffle);
  state.repeat = playback.repeat === 1 ? 'all' : playback.repeat === 2 ? 'one' : 'off';
  $('#btn-shuffle').classList.toggle('active', state.shuffle);
  $('#focus-shuffle').classList.toggle('active', state.shuffle);
  $('#btn-repeat').classList.toggle('active', state.repeat !== 'off');
  $('#focus-repeat').classList.toggle('active', state.repeat !== 'off');
  await loadCurrentTrack(shouldPlay);
  const pos = Number(playback.position || 0);
  if (pos > 0) {
    const seekOnce = () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = Math.min(pos, Math.max(0, audio.duration - 0.5));
      }
      audio.removeEventListener('loadedmetadata', seekOnce);
    };
    if (audio.readyState >= 1) seekOnce();
    else audio.addEventListener('loadedmetadata', seekOnce);
  }
  if (typeof playback.volume === 'number' && isFinite(playback.volume)) {
    const v = Math.max(0, Math.min(1, playback.volume));
    audio.volume = v;
    syncVolumeSliders(Math.round(v * 100));
  }
  renderConnectUI();
}

function handleConnectCommand(action, value) {
  if (action === 'toggle') togglePlay();
  else if (action === 'play') { if (audio.paused) togglePlay(); }
  else if (action === 'pause') { if (!audio.paused) togglePlay(); }
  else if (action === 'next') playNext(false);
  else if (action === 'prev') playPrev();
  else if (action === 'seek' && typeof value === 'number' && isFinite(value)) {
    audio.currentTime = Math.max(0, Math.min(isFinite(audio.duration) ? audio.duration : value, value));
  } else if (action === 'volume' && typeof value === 'number' && isFinite(value)) {
    const v = Math.max(0, Math.min(1, value));
    audio.volume = v;
    const pct = Math.round(v * 100);
    syncVolumeSliders(pct);
    saveVolumeState(pct, audio.muted);
  }
  setTimeout(() => reportConnectPlayback(false), 180);
}

function renderConnectUI() {
  const c = state.connect || {};
  const remote = c.connected && c.remote && c.active && c.active !== state.connectDeviceId ? c.remote : null;
  const remoteName = c.activeName || 'another device';
  const pillWrap = $('#connect-pill-wrap');
  const pillText = $('#connect-pill-text');
  const pillIcon = $('#connect-pill-icon');
  const btnDevices = $('#btn-devices');
  const remoteCard = $('#connect-remote-card');
  const listEl = $('#connect-devices-list');

  if (btnDevices) btnDevices.classList.toggle('active', Boolean(remote));

  if (pillWrap && pillText && pillIcon) {
    if (remote && remote.track) {
      const dev = (c.devices || []).find((d) => d.id === c.active);
      pillIcon.innerHTML = connectDeviceIconSvg(dev?.kind || 'mobile', 14);
      pillText.textContent = `${remote.track.title || 'Playing'} · Playing on ${remoteName}`;
      pillWrap.classList.remove('hidden');
    } else {
      pillWrap.classList.add('hidden');
    }
  }

  if (remoteCard) {
    if (remote && remote.track) {
      remoteCard.classList.remove('hidden');
      const artEl = $('#connect-remote-art');
      if (artEl) artEl.src = remote.track.artwork || '';
      const titleEl = $('#connect-remote-title');
      if (titleEl) titleEl.textContent = remote.track.title || 'Unknown track';
      const artistEl = $('#connect-remote-artist');
      if (artistEl) artistEl.textContent = artistNames(remote.track.artists || []);
      const dur = Number(remote.duration || (remote.track.duration_ms ? remote.track.duration_ms / 1000 : 0) || 0);
      const elapsed = remote.playing ? Math.max(0, (Date.now() - Number(c.remoteAtMs || Date.now())) / 1000) : 0;
      const pos = Math.min(dur || 1, Number(remote.position || 0) + elapsed);
      const fill = $('#connect-progress-fill');
      if (fill) fill.style.width = dur > 0 ? `${Math.max(0, Math.min(100, (pos / dur) * 100))}%` : '0%';
      const pPlay = $('#connect-icon-play');
      const pPause = $('#connect-icon-pause');
      if (pPlay && pPause) {
        pPlay.classList.toggle('hidden', Boolean(remote.playing));
        pPause.classList.toggle('hidden', !remote.playing);
      }
    } else {
      remoteCard.classList.add('hidden');
    }
  }

  if (listEl) {
    const devices = Array.isArray(c.devices) && c.devices.length
      ? c.devices
      : [{ id: state.connectDeviceId, name: state.connectDeviceName, kind: 'desktop', active: !remote, isSelf: true }];
    listEl.innerHTML = devices
      .map((d) => {
        const isActive = Boolean(d.active);
        const label = d.isSelf ? `${d.name} (this device)` : d.name;
        return `<button class="connect-device-row ${isActive ? 'active' : ''}" data-device-id="${esc(d.id)}" data-is-self="${d.isSelf ? '1' : '0'}">
          ${connectDeviceIconSvg(d.kind, 16)}
          <span class="connect-device-name">${esc(label)}</span>
          ${isActive ? '<span class="connect-device-badge">PLAYING</span>' : ''}
        </button>`;
      })
      .join('');
    $$('.connect-device-row', listEl).forEach((row) => {
      row.onclick = () => {
        const id = row.dataset.deviceId;
        if (!id || id === c.active) return;
        window.mono.call('connect.transfer', { to: id, current: buildConnectPlayback() }).catch(() => {});
        const pop = $('#connect-popover');
        if (pop) pop.classList.add('hidden');
        toast(row.dataset.isSelf === '1' ? 'Transferring playback here...' : 'Transferring playback...');
      };
    });
  }
}

setInterval(() => {
  if (!audio.paused && state.connectEnabled && state.account?.signedIn && Date.now() - lastConnectReportAt > 5000) {
    reportConnectPlayback(false);
  }
  const pop = $('#connect-popover');
  if (pop && !pop.classList.contains('hidden') && state.connect?.remote?.playing) {
    renderConnectUI();
  }
}, 1500);

/* ==================== Boot ==================== */
async function boot() {
  applyAppearance();
  window.mono.setCloseBehavior?.(closeBehaviorMode);
  bindGlobalControls();
  if (autoCheckUpdates) {
    setTimeout(() => runUpdateCheck(false, null), 4000);
  }

  window.mono.onEvent((msg) => {
    const { event, data } = msg;
    if (event === 'challenge_error' && data?.message) {
      toast(data.message);
      return;
    }
    if (event === 'close_behavior_changed' && data?.mode) {
      closeBehaviorMode = data.mode;
      try { localStorage.setItem('mono.closeBehavior', closeBehaviorMode); } catch {}
      return;
    }
    if (event === 'tray_action' && data?.action) {
      if (data.action === 'toggle') $('#btn-play')?.click();
      else if (data.action === 'next') $('#btn-next')?.click();
      else if (data.action === 'prev') $('#btn-prev')?.click();
      return;
    }
    if (event === 'library' && data?.state) {
      state.library = data.state;
      updatePlayerUI();
      updateFocusUI();
      const rName = currentRoute().name;
      if (rName === 'library' || rName === 'recent' || (rName === 'home' && state.homeTab === 'home')) renderRoute(currentRoute());
      else if (rName === 'search' && !state.searchLoading && !state.searchResults) renderRoute(currentRoute());
    } else if (event === 'playlists' && data?.state) {
      state.playlists = data.state;
      renderSidebarPlaylists();
      if (currentRoute().name === 'playlist') renderRoute(currentRoute());
    } else if (event === 'home' && data) {
      state.home = data;
      if (currentRoute().name === 'home') renderHome($('#view-container'));
    } else if (event === 'downloads' && data?.state) {
      state.downloads = data.state;
      updateBadges();
      if (currentRoute().name === 'downloads') renderDownloads($('#view-container'));
    } else if (event === 'download_progress' && data) {
      updateCurrentDownloadButtons();
      const it = (state.downloads.items || []).find((x) => x.track?.id === data.trackId);
      if (it) { it.bytes = data.bytes; it.total = data.total; }
      if (currentRoute().name === 'downloads') renderDownloads($('#view-container'));
    } else if (event === 'account' && data) {
      state.account = data;
      updateBadges();
      syncConnectSession();
      renderConnectUI();
      if (currentRoute().name === 'settings') renderSettings($('#view-container'));
    } else if (event === 'connect_status' && data) {
      state.connect = data;
      renderConnectUI();
    } else if (event === 'connect_takeover' && data?.playback) {
      handleConnectTakeover(data.playback, data.play !== false);
    } else if (event === 'connect_release') {
      if (!audio.paused) audio.pause();
      if (data?.byName) toast(`Playing on ${data.byName}`);
    } else if (event === 'connect_command' && data?.action) {
      handleConnectCommand(data.action, data.value);
    } else if (event === 'sync_status' && data) {
      state.syncStatus = data;
      if (currentRoute().name === 'settings') renderSettings($('#view-container'));
    } else if (event === 'account_message' && data?.message) {
      toast(data.message);
    }
  });

  try {
    const init = await window.mono.call('init', {});
    state.library = init.library || state.library;
    state.playlists = init.playlists || state.playlists;
    state.home = init.home || state.home;
    state.downloads = init.downloads || state.downloads;
    state.account = init.account || state.account;
    state.syncStatus = init.syncStatus || state.syncStatus;
    if (init.connect) state.connect = init.connect;
    state.apiRoot = init.apiRoot || '';
    state.isDefaultApiRoot = init.isDefaultApiRoot !== false;

    renderSidebarPlaylists();
    updateBadges();
    navigate({ name: 'home' });

    restorePlaybackState();
    window.mono.call('home.ensure', {}).catch(() => {});
    syncConnectSession();
    renderConnectUI();
  } catch (err) {
    $('#view-container').innerHTML = `<div class="empty-state"><h3>Failed to initialize Monochrome Core</h3><p>${esc(err.message || err)}</p></div>`;
  }
}

window.addEventListener('beforeunload', () => {
  savePlaybackState(true);
  saveVolumeState(Math.round(audio.volume * 100), audio.muted);
});

boot();
