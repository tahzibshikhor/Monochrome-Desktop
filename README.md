<!-- GitHub-ready README HTML (safe to paste directly into README.md or rename/view as HTML) -->

<div align="center">
  <img src="desktop/assets/icon.png" alt="Monochrome Desktop Logo" width="88" height="88" />
  <h1>Monochrome Desktop</h1>
  <p>
    <strong>Unofficial Linux x86_64 desktop client for Monochrome Music</strong><br />
    Powered by <strong>Electron 33</strong> and the native Rust <strong><code>mono_core</code></strong> bridge · Built with AI assistance
  </p>
  <p>
    <a href="https://github.com/tahzibshikhor/Monochrome_Linux/releases/latest">
      <img src="https://img.shields.io/badge/Release-v0.2.29-1db954?style=for-the-badge" alt="Latest Release v0.2.29" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Linux%20x86__64%20(AppImage)-222222?style=for-the-badge" alt="Platform Linux x86_64" />
    <img src="https://img.shields.io/badge/Audio-Lossless%20FLAC-111111?style=for-the-badge" alt="Lossless FLAC" />
  </p>
  <p>
    <a href="#features">Features</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#usage--installation">Usage</a> ·
    <a href="#keyboard-shortcuts">Shortcuts</a> ·
    <a href="#build-from-source">Build from Source</a> ·
    <a href="#credits--disclosure">Credits</a>
  </p>
</div>

<h2>Description</h2>
<p>
  <strong>Monochrome Desktop</strong> brings Monochrome Music to Linux desktops as a self-contained AppImage.
  It pairs a dark, minimal Electron interface with the native Rust <code>mono_core</code> engine to deliver
  lossless FLAC streaming, offline downloads, synchronized lyrics, and real-time cross-device playback handoff.
</p>
<p>
  <em>Note: This is an unofficial community desktop port created with AI assistance on top of Monochrome's upstream Rust core.</em>
</p>

<h2 id="features">Features</h2>
<ul>
  <li><strong>Lossless Streaming &amp; Offline Downloads:</strong> Play FLAC streams and cache tracks locally for offline listening.</li>
  <li><strong>Cross-Device Connect Playback:</strong> Sync and hand off active playback between desktop, web, and mobile using the floating green <code>Playing on &lt;device&gt;</code> pill and <strong>Devices</strong> popover with remote controls and a <strong>Play here</strong> button.</li>
  <li><strong>Full-Screen Focus Mode:</strong> Spinning vinyl artwork, album-colored visualizers, synced word-by-word lyrics with distance-based focal blur, animated interlude dots, and <strong>Translate / Romanize</strong> toggles.</li>
  <li><strong>Redesigned Sidebar Lyrics Drawer:</strong> Large bold typography with focal blur, soft vertical fade masks, hidden scrollbar, and compact header icon buttons for Romanization and Translation.</li>
  <li><strong>Next-Track Preloading:</strong> Resolves the next queued track's stream, pre-buffers audio, and warms lyrics ~20 seconds before the current song finishes to minimize buffering.</li>
  <li><strong>Home → Jump back in:</strong> Separate previews of your recent songs, albums, and artists at the top of the Home tab.</li>
  <li><strong>Enter-Only Reliable Search:</strong> Uses fresh HTTP/1.1 sockets in the Electron main process so repeat and edited queries never stall, plus recent searches, songs, albums, and artists when idle.</li>
  <li><strong>Recent History &amp; Profile Menu:</strong> Chronological listening history in the sidebar and a top-right account avatar/email dropdown with Settings access.</li>
  <li><strong>5-Band Equalizer, Playlists &amp; Queue Drawer:</strong> Full local queue management, custom playlists, and audio EQ presets.</li>
</ul>

<h2 id="screenshots">Screenshots</h2>
<p><em>Replace the placeholder paths below with screenshots uploaded to a <code>screenshots/</code> folder in this repository (or drag-and-drop images directly into GitHub's README editor).</em></p>
<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/home.png" alt="Home and Jump back in view" width="100%" /><br />
      <sub><strong>Home &amp; Jump back in</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/focus-mode.png" alt="Full-screen Focus Mode with synced lyrics" width="100%" /><br />
      <sub><strong>Focus Mode &amp; Synced Lyrics</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/lyrics-drawer.png" alt="Sidebar Lyrics drawer" width="100%" /><br />
      <sub><strong>Sidebar Lyrics Drawer</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/connect-devices.png" alt="Cross-device Connect popover" width="100%" /><br />
      <sub><strong>Cross-Device Connect Popover</strong></sub>
    </td>
  </tr>
</table>

<h2 id="usage--installation">Usage &amp; Installation</h2>
<ol>
  <li>Download <strong><code>Monochrome-0.2.29-x86_64.AppImage</code></strong> from the <a href="https://github.com/tahzibshikhor/Monochrome_Linux/releases/latest">Releases</a> page.</li>
  <li>Make it executable and launch it:</li>
</ol>
<pre><code>chmod +x Monochrome-0.2.29-x86_64.AppImage
./Monochrome-0.2.29-x86_64.AppImage</code></pre>
<p>If your Linux distribution does not have FUSE2 installed:</p>
<pre><code>./Monochrome-0.2.29-x86_64.AppImage --appimage-extract-and-run</code></pre>

<details>
  <summary><strong>Cross-Device Playback (Connect) Setup</strong></summary>
  <p>
    Sign in to the same Monochrome account on both your Linux desktop and your mobile/web app.
    When another device starts playing, a green <code>Playing on &lt;device&gt;</code> pill appears above the player bar.
    Click it (or the <strong>Devices</strong> button in the bottom-right player bar) to control playback remotely or click <strong>Play here</strong> to transfer audio to your desktop.
  </p>
  <p>
    You can disable Connect or rename your desktop device anytime under <strong>Settings → Playback</strong>.
  </p>
</details>

<h2 id="keyboard-shortcuts">Keyboard Shortcuts</h2>
<table>
  <thead>
    <tr>
      <th align="left">Shortcut</th>
      <th align="left">Action</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><code>Ctrl + K</code></td><td>Focus the global search bar</td></tr>
    <tr><td><code>Enter</code></td><td>Run search query</td></tr>
    <tr><td><code>Ctrl + B</code></td><td>Toggle left sidebar collapse</td></tr>
    <tr><td><code>Space</code></td><td>Play / Pause</td></tr>
    <tr><td><code>←</code> / <code>→</code></td><td>Seek backward / forward 5 seconds</td></tr>
    <tr><td><code>[</code> / <code>]</code></td><td>Previous / next visualizer preset (Focus Mode)</td></tr>
    <tr><td><code>Esc</code></td><td>Exit Focus Mode / close open menus</td></tr>
  </tbody>
</table>

<h2 id="build-from-source">Build from Source</h2>
<h3>Prerequisites</h3>
<ul>
  <li><strong>Node.js 20+</strong> and <code>npm</code></li>
  <li><strong>Rust toolchain</strong> (<code>cargo</code>) for compiling the native <code>mono_core</code> bridge</li>
  <li>Linux x86_64 build environment</li>
</ul>

<h3>1. Compile the native Rust bridge</h3>
<p>Inside the upstream <code>mobile-0.2.18</code> source tree, apply <code>rust-bridge/lib.rs</code> and <code>rust-bridge/mono-desktop-bridge.rs</code>, then build:</p>
<pre><code>cargo build --release --manifest-path core/Cargo.toml --bin mono-desktop-bridge
mkdir -p /path/to/Monochrome_Linux/desktop/bin
cp core/target/release/mono-desktop-bridge /path/to/Monochrome_Linux/desktop/bin/mono-desktop-bridge</code></pre>

<h3>2. Build the Electron AppImage</h3>
<pre><code>cd desktop
npm install
npx electron-builder --linux AppImage --publish never</code></pre>
<p>The compiled <code>.AppImage</code> will be created in <code>desktop/dist/</code>.</p>

<h2 id="credits--disclosure">Credits &amp; AI Assistance Disclosure</h2>
<ul>
  <li><strong>Upstream Project:</strong> Built on top of Monochrome's native Rust core (<code>mono_core</code>). Please review upstream licensing terms before redistributing publicly.</li>
  <li><strong>AI Assistance:</strong> This desktop port was designed, debugged, and packaged with AI assistance (iteratively refining the Electron UI, search networking, next-track preloading, Connect bridge wiring, and build packaging).</li>
  <li><strong>Disclaimer:</strong> Unofficial project; not affiliated with or endorsed by Monochrome.</li>
</ul>