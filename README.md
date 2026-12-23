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
      <img src="screenshots/sidebar-lyrics.png" alt="Sidebar Lyrics drawer" width="100%" /><br />
      <sub><strong>Sidebar Lyrics Drawer</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="screenshots/connected-device.png" alt="Cross-device Connect popover" width="100%" /><br />
      <sub><strong>Cross-Device Connect Playback</strong></sub>
    </td>
  </tr>
</table>

<h2 id="installation">Installation</h2>
<p>Download the latest release from the <a href="https://github.com/tahzibshikhor/Monochrome-Desktop/releases/latest">Releases</a> page.</p>

### Linux (x86_64 AppImage)
```bash
chmod +x Monochrome-0.2.31-x86_64.AppImage
./Monochrome-0.2.31-x86_64.AppImage
```
*No FUSE2 installed?* Run with:
```bash
./Monochrome-0.2.31-x86_64.AppImage --appimage-extract-and-run
```
*GPU/Wayland blank window?* Add `--no-sandbox` or `--disable-gpu`.

### Windows (x64 Portable)
1. Download and extract `Monochrome-0.2.31-Windows-x64.zip`.
2. Double-click `Monochrome.exe`.

*(If Windows SmartScreen shows an unknown-publisher warning because the build is unsigned, click **More info → Run anyway**.)*

### macOS (Apple Silicon `arm64`)
1. Open `Monochrome-0.2.31-macOS-arm64.dmg`.
2. Drag **Monochrome** into your **Applications** folder.
3. Because this build is ad-hoc signed (unsigned), if macOS Gatekeeper blocks it on first launch, run in Terminal:
   ```bash
   xattr -cr /Applications/Monochrome.app
   ```

<h2 id="keyboard-shortcuts">Keyboard Shortcuts</h2>

| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause |
| `Ctrl+K` / `Cmd+K` | Focus search |
| `Ctrl+B` / `Cmd+B` | Collapse / Expand sidebar |
| `Esc` | Close Focus Mode / popovers |
| `[` / `]` | Previous / Next visualizer preset (Focus Mode) |
| `Ctrl+Shift+Alt+C` / `Cmd+Shift+Alt+C` | Disable Custom CSS (safe mode) |

<h2 id="build-from-source">Build from Source</h2>

### Prerequisites
- **Node.js 20+** and **npm**
- **Rust / Cargo** ([rustup.rs](https://rustup.rs))
- **Git** and **curl** (and Xcode Command Line Tools on macOS)

### Quick Build on macOS (Apple Silicon)
A one-command build script is included in the repo root:
```bash
git clone [https://github.com/tahzibshikhor/Monochrome-Desktop.git](https://github.com/tahzibshikhor/Monochrome-Desktop.git)
cd Monochrome-Desktop
chmod +x build-mac.sh && ./build-mac.sh
```
This outputs `Monochrome-0.2.31-macOS-arm64.dmg` and `.zip` inside `desktop/dist/`.

### Manual Build (Linux, Windows & macOS)

**1. Clone the repo & fetch the upstream Rust core (`v0.2.18`)**
```bash
git clone [https://github.com/tahzibshikhor/Monochrome-Desktop.git](https://github.com/tahzibshikhor/Monochrome-Desktop.git)
cd Monochrome-Desktop
mkdir -p .build-src desktop/bin
curl -fsSL "[https://github.com/monochrome-music/mobile/archive/refs/tags/v0.2.18.tar.gz](https://github.com/monochrome-music/mobile/archive/refs/tags/v0.2.18.tar.gz)" | tar -xz -C .build-src
```
*(In PowerShell on Windows, use `curl.exe` instead of `curl`, or extract the `v0.2.18` archive manually into `.build-src`.)*

**2. Apply the desktop bridge patches**
Copy the files from `rust-bridge/` into `.build-src/mobile-0.2.18/core/src/`:
- `rust-bridge/lib.rs` → `.build-src/mobile-0.2.18/core/src/lib.rs`
- `rust-bridge/mono-desktop-bridge.rs` → `.build-src/mobile-0.2.18/core/src/bin/mono-desktop-bridge.rs`

**3. Compile `mono-desktop-bridge` with Cargo**

- **Linux (x86_64):**
  ```bash
  cd .build-src/mobile-0.2.18/core
  cargo build --release --bin mono-desktop-bridge
  cp target/release/mono-desktop-bridge ../../../desktop/bin/mono-desktop-bridge
  chmod +x ../../../desktop/bin/mono-desktop-bridge
  ```
- **Windows (x64 PowerShell):**
  ```powershell
  cd .build-src\mobile-0.2.18\core
  cargo build --release --bin mono-desktop-bridge
  Copy-Item target\release\mono-desktop-bridge.exe ..\..\..\desktop\bin\mono-desktop-bridge.exe
  ```
- **macOS (Apple Silicon `arm64`):**
  ```bash
  rustup target add aarch64-apple-darwin
  cd .build-src/mobile-0.2.18/core
  cargo build --release --bin mono-desktop-bridge --target aarch64-apple-darwin
  cp target/aarch64-apple-darwin/release/mono-desktop-bridge ../../../desktop/bin/mono-desktop-bridge
  chmod +x ../../../desktop/bin/mono-desktop-bridge
  ```

**4. Package the Electron app**
```bash
cd ../../../desktop
npm install
```
- **Linux AppImage:** `npm run build:appimage`
- **Windows x64 portable zip:** `npm run build:win`
- **macOS Apple Silicon DMG & ZIP:** `npm run build:mac`
- **Run in dev mode without packaging:** `npm start`

### Automated Cloud Builds (GitHub Actions)
This repository includes `.github/workflows/release.yml`, which automatically builds **Linux x86_64**, **Windows x64**, and **macOS Apple Silicon** artifacts whenever you push a `v*` tag or run the workflow manually from the **Actions** tab.

<h2 id="credits--disclosure">Credits &amp; Disclosure</h2>
<ul>
  <li>Built on top of the open-source <a href="https://github.com/monochrome-music">Monochrome Music</a> ecosystem and its upstream Rust core (<code>mobile-0.2.18</code>).</li>
  <li>Licensed under Apache-2.0, matching the upstream core.</li>
  <li><strong>AI Disclosure:</strong> This unofficial desktop port and its documentation were built with AI assistance.</li>
</ul>
