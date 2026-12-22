const { app, BrowserWindow, ipcMain, protocol, net, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const readline = require('readline');
const { pathToFileURL } = require('url');
const http = require('http');
const https = require('https');

// Register custom scheme for local downloaded audio playback
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mono-local',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let mainWindow = null;
let challengeWindow = null;
let bridge = null;
let nextReqId = 1;
const pending = new Map();
let challengeUrl = 'https://monochrome.st/challenge';
let currentApiRoot = 'https://conductor.monochrome.st';

function getBridgePath() {
  const exeName = process.platform === 'win32' ? 'mono-desktop-bridge.exe' : 'mono-desktop-bridge';
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'bin', exeName);
  }
  return path.join(__dirname, 'bin', exeName);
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
    if (msg.event) {
      if (msg.event === 'challenge' && msg.data && msg.data.state) {
        handleChallengeState(msg.data.state);
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('mono:event', msg);
      }
    } else if (msg.id !== undefined) {
      const entry = pending.get(msg.id);
      if (entry) {
        pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(msg.error));
        } else {
          entry.resolve(msg.result);
        }
      }
    }
  });

  bridge.stderr.on('data', (chunk) => {
    console.error('[mono-core]', chunk.toString());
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
    const id = nextReqId++;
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
  if (state === 'running' || state === 'interactive') {
    if (!challengeWindow || challengeWindow.isDestroyed()) {
      challengeWindow = new BrowserWindow({
        width: 460,
        height: 360,
        show: state === 'interactive',
        parent: mainWindow || undefined,
        modal: false,
        title: 'Monochrome Verification',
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
      challengeWindow.loadURL(challengeUrl).catch(() => {});
    }
    if (state === 'interactive' && challengeWindow && !challengeWindow.isDestroyed()) {
      challengeWindow.show();
      challengeWindow.focus();
    }
  } else if (state === 'idle' || state === 'failed') {
    if (challengeWindow && !challengeWindow.isDestroyed()) {
      challengeWindow.close();
      challengeWindow = null;
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 620,
    title: 'Monochrome',
    backgroundColor: '#000000',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  // Handle mono-local://<encoded-path> for offline audio files
  protocol.handle('mono-local', (request) => {
    let raw = request.url.replace(/^mono-local:\/\//, '');
    let filePath = decodeURIComponent(raw);
    if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(filePath)) {
      filePath = filePath.slice(1);
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });

  startBridge();


function parseArtistRefsJs(o) {
  if (Array.isArray(o.artists) && o.artists.length) {
    const list = o.artists
      .map((a) => {
        const name = a?.displayName || a?.name;
        if (!name) return null;
        return { id: String(a.artistId || a.id || ''), name: String(name) };
      })
      .filter(Boolean);
    if (list.length) return list;
  }
  const ids = Array.isArray(o.artistIds) ? o.artistIds.map(String) : [];
  const names = Array.isArray(o.artistNames) ? o.artistNames : [];
  return names
    .map((n, i) => (n && String(n).trim() ? { id: ids[i] || '', name: String(n) } : null))
    .filter(Boolean);
}

function parseTrackJs(o) {
  if (!o || typeof o !== 'object') return null;
  const id = o.trackId || o.id;
  const title = o.title;
  if (!id || !title) return null;
  return {
    id: String(id),
    title: String(title),
    artists: parseArtistRefsJs(o),
    albumId: o.releaseId ? String(o.releaseId) : null,
    albumTitle: o.albumTitle || o.releaseTitle || null,
    artwork: o.artwork || null,
    duration: Number(o.duration || 0) / 1000,
    durationMs: Number(o.duration || 0),
    explicit: Boolean(o.explicit),
    trackNumber: o.trackNumber != null ? Number(o.trackNumber) : null,
    discNumber: o.discNumber != null ? Number(o.discNumber) : null,
    playable: o.playable !== false,
    isrc: o.isrc || null,
  };
}

function parseAlbumJs(o) {
  if (!o || typeof o !== 'object') return null;
  const id = o.releaseId || o.id;
  const title = o.title;
  if (!id || !title) return null;
  return {
    id: String(id),
    title: String(title),
    artists: parseArtistRefsJs(o),
    artwork: o.artwork || null,
    releaseDate: o.releaseDate || null,
    releaseType: o.releaseType || null,
    explicit: Boolean(o.explicit),
    label: o.label || null,
    trackCount: o.trackCount != null ? Number(o.trackCount) : null,
  };
}

function parseArtistJs(o) {
  if (!o || typeof o !== 'object') return null;
  const id = o.artistId || o.id;
  const name = o.displayName || o.name;
  if (!id || !name) return null;
  return { id: String(id), name: String(name), avatar: o.avatar || null };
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
          'Accept': 'application/json',
          'Connection': 'close',
          'User-Agent': process.platform === 'win32' ? 'Monochrome-Desktop/0.2.30 (Windows x86_64)' : 'Monochrome-Desktop/0.2.30 (Linux x86_64)',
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
          } catch (e) {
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
  });
});

app.on('window-all-closed', () => {
  if (bridge && !bridge.killed) {
    bridge.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
