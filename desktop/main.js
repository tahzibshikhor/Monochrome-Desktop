const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  Tray,
  dialog,
  nativeImage,
  protocol,
  net,
  shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const readline = require('readline');
const { pathToFileURL } = require('url');

const APP_VERSION = app.getVersion() || '0.2.32';
const GITHUB_REPO = 'tahzibshikhor/Monochrome-Desktop';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mono-local',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
    },
  },
]);

let mainWindow = null;
let challengeWindow = null;
let bridge = null;
let tray = null;
let trayAvailable = false;
let isQuitting = false;
let closeBehavior = 'ask'; // 'ask' | 'tray' | 'quit'
let trayTrackState = { title: 'Not Playing', artist: '', playing: false };
let nextId = 1;
const pending = new Map();
let challengeUrl = 'https://monochrome.st/challenge';
let currentApiRoot = 'https://conductor.monochrome.st';

function getPlatformUA() {
  if (process.platform === 'win32') return `Monochrome-Desktop/${APP_VERSION} (Windows x86_64)`;
  if (process.platform === 'darwin') return `Monochrome-Desktop/${APP_VERSION} (macOS arm64)`;
  return `Monochrome-Desktop/${APP_VERSION} (Linux x86_64)`;
}

function getBridgePath() {
  const exeName = process.platform === 'win32' ? 'mono-desktop-bridge.exe' : 'mono-desktop-bridge';
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin', exeName);
  }
  return path.join(__dirname, 'bin', exeName);
}

function emitRenderer(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('mono:event', payload);
  }
}

function startBridge() {
  const binPath = getBridgePath();
  const dataDir = path.join(app.getPath('userData'), 'mono-core');
  fs.mkdirSync(dataDir, { recursive: true });

  bridge = spawn(binPath, ['--data-dir', dataDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const rl = readline.createInterface({ input: bridge.stdout });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }

    if (typeof msg.id === 'number' && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) {
        reject(new Error(msg.error));
      } else {
        resolve(msg.result);
      }
      return;
    }

    if (msg.event === 'challenge' || msg.event === 'challenge_state') {
      handleChallengeState(msg.data?.state || 'idle');
    }
    emitRenderer(msg);
  });

  bridge.stderr.on('data', (chunk) => {
    process.stderr.write(`[mono-core] ${chunk}`);
  });

  bridge.on('exit', (code) => {
    for (const [, entry] of pending) {
      entry.reject(new Error(`Core bridge exited with code ${code}`));
    }
    pending.clear();
  });
}

function callBridge(method, params = {}) {
  return new Promise((resolve, reject) => {
    if (!bridge || bridge.killed) {
      return reject(new Error('Core bridge is not running'));
    }
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const payload = JSON.stringify({ id, method, params }) + '\n';
    bridge.stdin.write(payload, (err) => {
      if (err) {
        pending.delete(id);
        reject(err);
      }
    });
  });
}

function handleChallengeState(state) {
  if (state === 'running' || state === 'solving' || state === 'interactive') {
    if (!challengeWindow || challengeWindow.isDestroyed()) {
      challengeWindow = new BrowserWindow({
        width: 460,
        height: 520,
        show: state === 'interactive',
        title: 'Monochrome Security Check',
        backgroundColor: '#000000',
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, 'challenge-preload.js'),
          contextIsolation: false,
          nodeIntegration: false,
        },
      });
      challengeWindow.on('closed', () => {
        challengeWindow = null;
      });
      challengeWindow.webContents.on('did-fail-load', (_evt, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return;
        const msg = `Security check failed to load (${errorDescription || errorCode}). Check your network, VPN, DNS, or firewall blocking ${validatedURL || challengeUrl}.`;
        process.stderr.write(`[mono-challenge] ${msg}\n`);
        emitRenderer({ event: 'challenge_error', data: { message: msg } });
        callBridge('session.on_challenge_error', {}).catch(() => {});
      });
      challengeWindow.loadURL(challengeUrl).catch((err) => {
        const msg = `Security check could not open (${err?.message || 'load error'}). Check your network, VPN, or DNS.`;
        process.stderr.write(`[mono-challenge] ${msg}\n`);
        emitRenderer({ event: 'challenge_error', data: { message: msg } });
        callBridge('session.on_challenge_error', {}).catch(() => {});
      });
    }
    if (state === 'interactive' && challengeWindow && !challengeWindow.isDestroyed()) {
      challengeWindow.show();
      challengeWindow.focus();
    }
  } else if (state === 'idle' || state === 'failed') {
    if (state === 'failed') {
      emitRenderer({
        event: 'challenge_error',
        data: { message: 'Security check failed. Playback requires monochrome.st to load cleanly.' },
      });
    }
    if (challengeWindow && !challengeWindow.isDestroyed()) {
      challengeWindow.close();
      challengeWindow = null;
    }
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const label = trayTrackState.artist
    ? `${trayTrackState.title} — ${trayTrackState.artist}`
    : (trayTrackState.title || 'Not Playing');
  const truncated = label.length > 42 ? label.slice(0, 41) + '…' : label;

  const menu = Menu.buildFromTemplate([
    { label: truncated, enabled: false },
    { type: 'separator' },
    {
      label: trayTrackState.playing ? 'Pause' : 'Play',
      click: () => emitRenderer({ event: 'tray_action', data: { action: 'toggle' } }),
    },
    {
      label: 'Previous Track',
      click: () => emitRenderer({ event: 'tray_action', data: { action: 'prev' } }),
    },
    {
      label: 'Next Track',
      click: () => emitRenderer({ event: 'tray_action', data: { action: 'next' } }),
    },
    { type: 'separator' },
    (() => {
      const isVisible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized();
      return isVisible
        ? { label: 'Hide Monochrome', click: () => mainWindow.hide() }
        : { label: 'Show Monochrome', click: () => showMainWindow() };
    })(),
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`Monochrome — ${truncated}`);
}

function setupTray() {
  try {
    const iconFile = process.platform === 'win32'
      ? path.join(__dirname, 'assets', 'icon.ico')
      : path.join(__dirname, 'assets', 'icon.png');
    let image = nativeImage.createFromPath(iconFile);
    if (process.platform === 'darwin' && !image.isEmpty()) {
      image = image.resize({ width: 18, height: 18 });
    }
    tray = new Tray(image);
    trayAvailable = true;
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    rebuildTrayMenu();
  } catch (err) {
    tray = null;
    trayAvailable = false;
    process.stderr.write(`[tray] unavailable: ${err.message}\n`);
  }
}

function setupAppMenu() {
  if (process.platform === 'darwin') {
    const template = [
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  } else {
    Menu.setApplicationMenu(null);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 820,
    minHeight: 580,
    title: 'Monochrome',
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform !== 'darwin') {
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (isQuitting || process.platform === 'darwin') {
      return;
    }
    if (!trayAvailable || closeBehavior === 'quit') {
      isQuitting = true;
      return;
    }
    if (closeBehavior === 'tray') {
      event.preventDefault();
      mainWindow.hide();
      return;
    }
    // Ask every time
    event.preventDefault();
    dialog
      .showMessageBox(mainWindow, {
        type: 'question',
        title: 'Monochrome',
        message: 'Minimize Monochrome to the system tray?',
        detail: 'Music will keep playing in the background.',
        buttons: ['Minimize to tray', 'Quit', 'Cancel'],
        defaultId: 0,
        cancelId: 2,
        checkboxLabel: "Don't ask again",
        checkboxChecked: false,
        noLink: true,
      })
      .then(({ response, checkboxChecked }) => {
        if (response === 2) return; // Cancel
        if (checkboxChecked) {
          const nextMode = response === 0 ? 'tray' : 'quit';
          closeBehavior = nextMode;
          emitRenderer({ event: 'close_behavior_changed', data: { mode: nextMode } });
        }
        if (response === 0) {
          mainWindow.hide();
        } else {
          isQuitting = true;
          app.quit();
        }
      })
      .catch(() => {
        isQuitting = true;
        app.quit();
      });
  });

  mainWindow.on('show', () => rebuildTrayMenu());
  mainWindow.on('hide', () => rebuildTrayMenu());
  mainWindow.on('minimize', () => rebuildTrayMenu());
  mainWindow.on('restore', () => rebuildTrayMenu());

  mainWindow.on('closed', () => {
    mainWindow = null;
    rebuildTrayMenu();
  });
}

function parseReleaseTag(tag) {
  return String(tag || '')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(latest, current) {
  const a = parseReleaseTag(latest);
  const b = parseReleaseTag(current);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

function checkForUpdates() {
  return new Promise((resolve) => {
    const url = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
    const req = https.get(
      url,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': getPlatformUA(),
          Connection: 'close',
        },
        agent: false,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return resolve({
              ok: false,
              currentVersion: APP_VERSION,
              error: `GitHub returned HTTP ${res.statusCode}`,
            });
          }
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const latestTag = data.tag_name || '';
            const latestVersion = latestTag.replace(/^v/i, '');
            const updateAvailable = isNewerVersion(latestVersion, APP_VERSION);
            resolve({
              ok: true,
              currentVersion: APP_VERSION,
              latestVersion,
              latestTag,
              updateAvailable,
              url: data.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`,
              name: data.name || latestTag,
            });
          } catch {
            resolve({ ok: false, currentVersion: APP_VERSION, error: 'Invalid response from GitHub' });
          }
        });
      }
    );
    req.setTimeout(8000, () => {
      req.destroy();
      resolve({ ok: false, currentVersion: APP_VERSION, error: 'Update check timed out' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, currentVersion: APP_VERSION, error: err.message });
    });
  });
}

function nonEmptyStr(val) {
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  return s;
}

function parseNum(val) {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function parseArtistRefsJs(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const list = [];
  if (Array.isArray(raw.artists)) {
    for (const a of raw.artists) {
      if (!a || typeof a !== 'object') continue;
      const name = nonEmptyStr(a.displayName) || nonEmptyStr(a.name);
      if (!name) continue;
      const id = nonEmptyStr(a.artistId) || nonEmptyStr(a.id);
      list.push({ id, name });
    }
  }
  if (list.length > 0) return list;

  if (Array.isArray(raw.artistNames)) {
    const ids = Array.isArray(raw.artistIds) ? raw.artistIds.map((v) => nonEmptyStr(v)) : [];
    for (let i = 0; i < raw.artistNames.length; i++) {
      const name = nonEmptyStr(raw.artistNames[i]);
      if (!name) continue;
      list.push({ id: ids[i] || '', name });
    }
    if (list.length > 0) return list;
  }

  if (raw.artist && typeof raw.artist === 'object') {
    const name = nonEmptyStr(raw.artist.displayName) || nonEmptyStr(raw.artist.name);
    if (name) {
      const id = nonEmptyStr(raw.artist.artistId) || nonEmptyStr(raw.artist.id);
      return [{ id, name }];
    }
  }
  return [];
}

function parseArtistJs(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = nonEmptyStr(raw.artistId) || nonEmptyStr(raw.id);
  const name = nonEmptyStr(raw.displayName) || nonEmptyStr(raw.name);
  if (!id || !name) return null;
  const img = nonEmptyStr(raw.avatar) || nonEmptyStr(raw.picture) || nonEmptyStr(raw.image);
  const out = { id, name };
  if (img && img.startsWith('http')) out.avatar = img;
  return out;
}

function parseAlbumJs(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = nonEmptyStr(raw.releaseId) || nonEmptyStr(raw.id);
  const title = nonEmptyStr(raw.title) || nonEmptyStr(raw.name);
  if (!id || !title) return null;
  const out = {
    id,
    title,
    artists: parseArtistRefsJs(raw),
    explicit: Boolean(raw.explicit),
  };
  const artwork = nonEmptyStr(raw.artwork) || nonEmptyStr(raw.cover) || nonEmptyStr(raw.image);
  if (artwork) out.artwork = artwork;
  const releaseDate = nonEmptyStr(raw.releaseDate) || nonEmptyStr(raw.year);
  if (releaseDate) out.releaseDate = releaseDate;
  const type = nonEmptyStr(raw.releaseType) || nonEmptyStr(raw.type);
  if (type) out.type = type;
  const label = nonEmptyStr(raw.label);
  if (label) out.label = label;
  const trackCount = parseNum(raw.trackCount ?? raw.numberOfTracks);
  if (trackCount !== null) out.trackCount = trackCount;
  return out;
}

function parseTrackJs(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = nonEmptyStr(raw.trackId) || nonEmptyStr(raw.id);
  const title = nonEmptyStr(raw.title);
  if (!id || !title) return null;
  const albumObj = raw.album || raw.release || null;
  const albumId = nonEmptyStr(raw.releaseId) || nonEmptyStr(albumObj?.releaseId) || nonEmptyStr(albumObj?.id);
  const albumTitle =
    nonEmptyStr(raw.albumTitle) || nonEmptyStr(raw.releaseTitle) || nonEmptyStr(albumObj?.title);
  const artwork =
    nonEmptyStr(raw.artwork) ||
    nonEmptyStr(raw.cover) ||
    nonEmptyStr(albumObj?.artwork) ||
    nonEmptyStr(albumObj?.cover);
  const durationMs = parseNum(raw.duration ?? raw.durationMs) ?? 0;
  const out = {
    id,
    title,
    artists: parseArtistRefsJs(raw),
    durationMs: durationMs > 0 ? durationMs : 0,
    explicit: Boolean(raw.explicit),
    playable: raw.playable === undefined || raw.playable === null ? true : Boolean(raw.playable),
  };
  if (albumId) out.albumId = albumId;
  if (albumTitle) out.albumTitle = albumTitle;
  if (artwork) out.artwork = artwork;
  const trackNumber = parseNum(raw.trackNumber);
  if (trackNumber !== null) out.trackNumber = trackNumber;
  const discNumber = parseNum(raw.discNumber);
  if (discNumber !== null) out.discNumber = discNumber;
  const isrc = nonEmptyStr(raw.isrc);
  if (isrc) out.isrc = isrc;
  return out;
}

function httpGetJsonOnce(urlStr, timeoutMs = 8000, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(val);
    };
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (e) {
      return finish(e);
    }
    const mod = parsed.protocol === 'http:' ? http : https;
    const req = mod.get(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: parsed.pathname + parsed.search,
        agent: false,
        headers: {
          Accept: 'application/json',
          Connection: 'close',
          'User-Agent': getPlatformUA(),
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          httpGetJsonOnce(nextUrl, timeoutMs, redirectsLeft - 1).then(
            (v) => finish(null, v),
            (e) => finish(e)
          );
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          if (status < 200 || status >= 300) {
            const err = new Error(`Search failed (HTTP ${status})`);
            err.status = status;
            return finish(err);
          }
          try {
            finish(null, JSON.parse(body));
          } catch {
            finish(new Error('Invalid search response'));
          }
        });
        res.on('error', (e) => finish(e));
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Search timed out. Please try again.'));
    });
    req.on('error', (e) => finish(e));
  });
}

async function directCatalogSearch(query) {
  const q = String(query || '').trim();
  if (!q) return { top: null, tracks: [], albums: [], artists: [] };
  const root = (currentApiRoot || 'https://conductor.monochrome.st').replace(/\/+$/, '');
  const url = `${root}/catalog/search?q=${encodeURIComponent(q)}`;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = await httpGetJsonOnce(url, 8000);
      const tracks = Array.isArray(data.tracks) ? data.tracks.map(parseTrackJs).filter(Boolean) : [];
      const albums = Array.isArray(data.releases) ? data.releases.map(parseAlbumJs).filter(Boolean) : [];
      const artists = Array.isArray(data.artists) ? data.artists.map(parseArtistJs).filter(Boolean) : [];
      let top = null;
      if (Array.isArray(data.topResults) && data.topResults[0]) {
        const t = data.topResults[0];
        if (t.entityType === 'artist') {
          const a = parseArtistJs(t);
          if (a) top = { kind: 'artist', artist: a };
        } else if (t.entityType === 'release' || t.entityType === 'album') {
          const al = parseAlbumJs(t);
          if (al) top = { kind: 'album', album: al };
        } else if (t.entityType === 'track') {
          const tr = parseTrackJs(t);
          if (tr) top = { kind: 'track', track: tr };
        }
      }
      return { top, tracks, albums, artists };
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastErr || new Error('Search failed');
}

app.whenReady().then(() => {
  setupAppMenu();

  protocol.handle('mono-local', (request) => {
    try {
      const parsed = new URL(request.url);
      let filePath = parsed.searchParams.get('path') || '';
      if (!filePath) {
        let raw = request.url.replace(/^mono-local:\/\//, '').replace(/\/$/, '');
        filePath = decodeURIComponent(raw);
      }
      if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(filePath)) {
        filePath = filePath.slice(1);
      }
      if (!filePath || !fs.existsSync(filePath)) {
        process.stderr.write(`[mono-local] file not found: ${filePath}\n`);
        return new Response('File not found', { status: 404 });
      }
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap = {
        '.flac': 'audio/flac',
        '.m4a': 'audio/mp4',
        '.mp4': 'audio/mp4',
        '.aac': 'audio/aac',
        '.mp3': 'audio/mpeg',
        '.ogg': 'audio/ogg',
        '.opus': 'audio/ogg',
        '.wav': 'audio/wav',
        '.webm': 'audio/webm',
      };
      const contentType = mimeMap[ext] || 'audio/flac';
      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        let start = m && m[1] ? parseInt(m[1], 10) : 0;
        let end = m && m[2] ? parseInt(m[2], 10) : total - 1;
        if (Number.isNaN(start) || start < 0) start = 0;
        if (Number.isNaN(end) || end >= total) end = total - 1;
        if (start > end) {
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': `bytes */${total}` },
          });
        }
        const chunkSize = end - start + 1;
        const buf = Buffer.alloc(chunkSize);
        const fd = fs.openSync(filePath, 'r');
        try {
          fs.readSync(fd, buf, 0, chunkSize, start);
        } finally {
          fs.closeSync(fd);
        }
        return new Response(buf, {
          status: 206,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
          },
        });
      }
      const data = fs.readFileSync(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(total),
          'Accept-Ranges': 'bytes',
        },
      });
    } catch (err) {
      process.stderr.write(`[mono-local] error: ${err.message}\n`);
      return new Response('Local playback error', { status: 500 });
    }
  });

  startBridge();
  setupTray();

  ipcMain.handle('mono:call', async (_evt, method, params) => {
    if (method === 'catalog.search') {
      return await directCatalogSearch(params?.query || '');
    }
    const res = await callBridge(method, params);
    if (method === 'init' && res) {
      if (res.challengeUrl) challengeUrl = res.challengeUrl;
      if (res.apiRoot) currentApiRoot = res.apiRoot;
    } else if (method === 'settings.set_api_root' && res && res.apiRoot) {
      currentApiRoot = res.apiRoot;
    }
    return res;
  });

  ipcMain.handle('mono:get-version', () => APP_VERSION);
  ipcMain.handle('mono:open-external', (_evt, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
  });
  ipcMain.handle('mono:check-updates', () => checkForUpdates());

  ipcMain.on('mono:set-close-behavior', (_evt, mode) => {
    if (['ask', 'tray', 'quit'].includes(mode)) {
      closeBehavior = mode;
    }
  });

  ipcMain.on('mono:update-tray-state', (_evt, next) => {
    if (next && typeof next === 'object') {
      trayTrackState = {
        title: String(next.title || 'Not Playing'),
        artist: String(next.artist || ''),
        playing: Boolean(next.playing),
      };
      rebuildTrayMenu();
    }
  });

  ipcMain.on('mono:challenge-msg', (_evt, raw) => {
    if (typeof raw !== 'string') return;
    const idx = raw.indexOf(':');
    const kind = idx >= 0 ? raw.slice(0, idx) : raw;
    const value = idx >= 0 ? raw.slice(idx + 1) : '';
    if (kind === 'token') {
      callBridge('session.on_token', { token: value }).catch(() => {});
    } else if (kind === 'state') {
      callBridge('session.on_challenge_state', { interactive: value === 'interactive' }).catch(() => {});
    } else if (kind === 'error') {
      callBridge('session.on_challenge_error', {}).catch(() => {});
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (tray) {
    tray.destroy();
    tray = null;
  }
  if (bridge && !bridge.killed) {
    bridge.kill();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    if (bridge && !bridge.killed) {
      bridge.kill();
    }
    app.quit();
  }
});
