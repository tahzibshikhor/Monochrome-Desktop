## Monochrome Desktop v0.2.31

### Highlights
- **Settings → Appearance (Theming):**
  - **Dynamic (Default):** Adapts accent and subtle surface tints to the currently playing track's album cover (smooth transitions, OLED Black fallback).
  - **Built-in Themes:** 10 palettes from `mono_core` (Black, Dark, White, Ocean, Purple, Forest, Catppuccin Mocha/Macchiato/Frappé/Latte) + 10 accent swatches / custom hex.
  - **Custom Theme:** Visual color pickers + mobile-compatible `MT1.*` share code import/export.
  - **Advanced → Custom CSS:** Collapsed by default with Apply, Enabled toggle, Reset, and safe-mode shortcut (`Ctrl+Shift+Alt+C` / `Cmd+Shift+Alt+C`).
- **System Tray:** Default `Ask every time` dialog with **Don't ask again**, plus `Minimize to system tray` and `Quit app` modes in Settings → Window & System Tray. Right-click tray menu includes Play/Pause, Previous, Next, Show, and Quit (keeps music playing when hidden).
- **Clean menu bar:** Default Electron `File Edit View Window Help` menu bar hidden on Linux & Windows (minimal native menu kept on macOS).
- **Update Checker:** Checks GitHub Releases on startup (toggleable) + manual **Check for updates** button in Settings → About, with Download / Skip / Later banner.
- **Top bar resize fix:** Auto-collapses the sidebar on narrow windows (`<= 1040px`) and switches the search bar out of `position: fixed` so the forward button (`>`) never collides with it.
- **Collapsed sidebar logo toggle:** When collapsed, hovering the Monochrome logo smoothly morphs it into the sidebar expand icon; clicking expands it. Expanded header stays unchanged.
- **Multi-platform release workflow:** Includes `.github/workflows/release.yml` to build Linux AppImage, Windows x64 zip, and macOS Apple Silicon `.dmg`/`.zip` automatically in GitHub Actions.

### Install
- **Linux (x86_64 AppImage):** `chmod +x Monochrome-0.2.31-x86_64.AppImage && ./Monochrome-0.2.31-x86_64.AppImage` *(no FUSE2? add `--appimage-extract-and-run`)*
- **Windows (x64 Portable):** Extract `Monochrome-0.2.31-Windows-x64.zip` and run `Monochrome.exe`.
- **macOS (Apple Silicon):** Open `Monochrome-0.2.31-macOS-arm64.dmg` (if Gatekeeper blocks the unsigned build, run `xattr -cr /Applications/Monochrome.app`).
