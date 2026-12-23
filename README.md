<div align="center">
  <img src="desktop/assets/icon.png" alt="Monochrome Desktop Logo" width="88" height="88" />
  <h1>Monochrome Desktop</h1>
  <p>
    <strong>Unofficial Linux, Windows x64 &amp; macOS Apple Silicon desktop client for Monochrome Music</strong><br />
    Powered by <strong>Electron 33</strong> and the native Rust <strong><code>mono_core</code></strong> bridge · Built with AI assistance
  </p>
  <p>
    <a href="https://github.com/tahzibshikhor/Monochrome-Desktop/releases/latest">
      <img src="https://img.shields.io/badge/Release-v0.2.31-1db954?style=for-the-badge" alt="Latest Release v0.2.31" />
    </a>
    <img src="https://img.shields.io/badge/Linux-x86__64%20AppImage-222222?style=for-the-badge" alt="Linux x86_64 AppImage" />
    <img src="https://img.shields.io/badge/Windows-x64%20Portable-222222?style=for-the-badge" alt="Windows x64 Portable" />
    <img src="https://img.shields.io/badge/macOS-Apple%20Silicon-222222?style=for-the-badge" alt="macOS Apple Silicon" />
    <img src="https://img.shields.io/badge/Audio-Lossless%20FLAC-111111?style=for-the-badge" alt="Lossless FLAC" />
  </p>
  <p>
    <a href="#features">Features</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#installation">Installation</a> ·
    <a href="#keyboard-shortcuts">Shortcuts</a> ·
    <a href="#build-from-source">Build from Source</a> ·
    <a href="#credits--disclosure">Credits</a>
  </p>
</div>

<h2>Description</h2>
<p>
  <strong>Monochrome Desktop</strong> brings Monochrome Music to Linux, Windows, and macOS (Apple Silicon) as a self-contained desktop app.
  It pairs a minimal Electron interface with the native Rust <code>mono_core</code> engine to deliver lossless FLAC streaming,
  offline downloads, dynamic album-art theming, synchronized lyrics, system tray controls, and real-time cross-device playback handoff.
</p>
<p>
  <em>Note: This is an unofficial community desktop port created with AI assistance on top of Monochrome's upstream Rust core.</em>
</p>

<h2 id="features">Features</h2>
<ul>
  <li><strong>Lossless Streaming &amp; Offline Downloads:</strong> Stream FLAC tracks (or High / Data Saver) and download songs for offline playback with full seeking support. Quick download buttons are available on track rows, the bottom-right player bar, and Focus Mode's top-right corner.</li>
  <li><strong>Full Theming (Settings → Appearance):</strong>
    <ul>
      <li><strong>Dynamic (Default):</strong> Automatically pulls accent and subtle surface tints from the currently playing track's album cover, with smooth transitions and OLED Black fallback.</li>
      <li><strong>Built-in Themes:</strong> 10 curated palettes (Black, Dark, White, Ocean, Purple, Forest, Catppuccin Mocha / Macchiato / Frappé / Latte) plus 10 accent swatches and custom hex picker.</li>
      <li><strong>Custom Theme:</strong> Visual color pickers and mobile-compatible <code>MT1.*</code> share code import/export.</li>
      <li><strong>Advanced → Custom CSS:</strong> Collapsed by default with Apply, Enabled toggle, Reset, and safe-mode disable shortcut (<code>Ctrl+Shift+Alt+C</code> / <code>Cmd+Shift+Alt+C</code>).</li>
    </ul>
  </li>
  <li><strong>System Tray &amp; Background Playback:</strong> Default <strong>Ask every time</strong> close prompt (with <strong>Don't ask again</strong>), plus <strong>Minimize to system tray</strong> and <strong>Quit app</strong> modes in <strong>Settings → Window &amp; System Tray</strong>. Right-click the tray icon for Play/Pause, Previous, Next, dynamic Hide/Show Monochrome, and Quit.</li>
  <li><strong>Built-in Update Checker:</strong> Quietly checks GitHub Releases on startup (toggleable) plus a manual <strong>Check for updates</strong> button in <strong>Settings → Updates</strong> with Download / Skip / Later actions.</li>
  <li><strong>Remembers Playback &amp; Volume:</strong> Saves and restores your last track, queue, playback position, shuffle/repeat mode, volume percentage, and mute state across restarts.</li>
  <li><strong>Cross-Device Connect Playback:</strong> Sync and hand off active playback between desktop, web, and mobile using the floating green <code>Playing on &lt;device&gt;</code> pill and <strong>Devices</strong> popover.</li>
  <li><strong>Full-Screen Focus Mode &amp; Sidebar Lyrics Drawer:</strong> Spinning vinyl artwork, album-colored glow, visualizers, bold focal-blurred synced lyrics, and Romanize / Translate toggles.</li>
  <li><strong>Home → Jump back in &amp; Recent Tabs:</strong> Browse <strong>Recent songs</strong>, <strong>Recent albums</strong>, and <strong>Recent artists</strong> directly in the <strong>Recent</strong> tab, or click the hover-reveal headings on Home to jump straight to each section.</li>
  <li><strong>Polished Desktop Chrome:</strong> Hidden default menu bar on Linux &amp; Windows, animated matching Settings dropdowns, responsive sidebar auto-collapse on narrow windows, and a collapsed Monochrome logo that morphs into the expand icon on hover.</li>
</ul>

<h2 id="screenshots">Screenshots</h2>
<table>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/home.png" alt="Home and Jump back in view" width="100%" /><br />
      <sub><strong>Home &amp; Jump back in</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/focus.png" alt="Full-screen Focus Mode with synced lyrics" width="100%" /><br />
      <sub><strong>Full-Screen Focus Mode</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="screenshots/sidebar-lyrics
<div align="center">
  <img src="desktop/assets/icon.png" alt="Monochrome Desktop Logo" width="88" height="88" />
  <h1>Monochrome Desktop</h1>
  <p>
    <strong>Unofficial Linux, Windows x64 & macOS Apple Silicon desktop client for Monochrome Music
</strong><br />
    Powered by <strong>Electron 33</strong> and the native Rust <strong><code>mono_core</code></strong> bridge · Built with AI assistance
  </p>
  <p>
    <a href="https://github.com/tahzibshikhor/Monochrome-Desktop/releases/latest">
      <img src="https://img.shields.io/badge/Release-v0.2.30-1db954?style=for-the-badge" alt="Latest Release v0.2.30" />
    </a>
    <img src="https://img.shields.io/badge/Linux-x86__64%20AppImage-222222?style=for-the-badge" alt="Linux x86_64 AppImage" />
    <img src="https://img.shields.io/badge/Windows-x64%20Portable-222222?style=for-the-badge" alt="Windows x64 Portable" />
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
  <strong>Monochrome Desktop</strong> brings Monochrome Music to Linux and Windows desktops as a self-contained AppImage or portable ZIP.
  It pairs a dark, minimal Electron interface with the native Rust <code>mono_core</code> engine to deliver
  lossless FLAC streaming, offline downloads, synchronized lyrics, persistent playback state, and real-time cross-device playback handoff.
</p>
<p>
  <em>Note: This is an unofficial community desktop port created with AI assistance on top of Monochrome's upstream Rust core.</em>
</p>

<h2 id="features">Features</h2>
<ul>
  <li><strong>Lossless Streaming &amp; Offline Downloads:</strong> Play FLAC streams and cache tracks locally for offline listening.</li>
  <li><strong>Remembers Playback &amp; Volume:</strong> Automatically saves your last playing track, queue, playback position, shuffle/repeat mode, volume percentage, and mute state across restarts.</li>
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
<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/home.png" alt="Home and Jump back in view" width="100%" /><br />
      <sub><strong>Home &amp; Jump back in</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/focus.png" alt="Full-screen Focus Mode with synced lyrics" width="100%" /><br />
      <sub><strong>Focus Mode &amp; Synced Lyrics</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/sidebar-lyrics.png" alt="Sidebar Lyrics drawer" width="100%" /><br />
      <sub><strong>Sidebar Lyrics Drawer</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/connected-device.png" alt="Cross-device Connect popover" width="100%" /><br />
      <sub><strong>Cross-Device Connect Popover</strong></sub>
    </td>
  </tr>
</table>

<h2 id="usage--installation">Usage &amp; Installation</h2>
<p>Download the latest release from the <a href="https://github.com/tahzibshikhor/Monochrome-Desktop/releases/latest">Releases</a> page.</p>

<h3>Linux (x86_64 AppImage)</h3>
<ol>
  <li>Download <strong><code>Monochrome-0.2.30-x86_64.AppImage</code></strong>.</li>
  <li>Make it executable and launch it:</li>
</ol>
<pre><code>chmod +x Monochrome-0.2.30-x86_64.AppImage
./Monochrome-0.2.30-x86_64.AppImage</code></pre>
<p>If your Linux distribution does not have FUSE2 installed:</p>
<pre><code>./Monochrome-0.2.30-x86_64.AppImage --appimage-extract-and-run</code></pre>

<h3>Windows (x64 Portable)</h3>
<ol>
  <li>Download <strong><code>Monochrome-0.2.30-Windows-x64.zip</code></strong>.</li>
  <li>Right-click the ZIP → <strong>Extract All...</strong> (keep all extracted files together in the same folder).</li>
  <li>Double-click <strong><code>Monochrome.exe</code></strong> to launch (no installer required).</li>
  <li>If Windows SmartScreen warns (<em>"Windows protected your PC"</em>), click <strong>More info → Run anyway</strong>—the binary is unsigned.</li>
</ol>

<details>
  <summary><strong>Cross-Device Playback (Connect) Setup</strong></summary>
  <p>
    Sign in to the same Monochrome account on both your desktop and your mobile/web app.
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
  <li>For cross-compiling Windows from Linux: <code>rustup target add x86_64-pc-windows-gnu</code> and <code>mingw-w64</code></li>
</ul>

<h3>1. Compile the native Rust bridge</h3>
<p>Inside the upstream <code>mobile-0.2.18</code> source tree, apply <code>rust-bridge/lib.rs</code> and <code>rust-bridge/mono-desktop-bridge.rs</code>, then build:</p>
<p><strong>Linux:</strong></p>
<pre><code>cargo build --release --manifest-path core/Cargo.toml --bin mono-desktop-bridge
mkdir -p /path/to/Monochrome-Desktop/desktop/bin
cp core/target/release/mono-desktop-bridge /path/to/Monochrome-Desktop/desktop/bin/mono-desktop-bridge</code></pre>
<p><strong>Windows (cross-compile from Linux):</strong></p>
<pre><code>CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc-posix \
cargo build --release --target x86_64-pc-windows-gnu --manifest-path core/Cargo.toml --bin mono-desktop-bridge
cp core/target/x86_64-pc-windows-gnu/release/mono-desktop-bridge.exe /path/to/Monochrome-Desktop/desktop/bin/mono-desktop-bridge.exe</code></pre>

<h3>2. Build the Electron package</h3>
