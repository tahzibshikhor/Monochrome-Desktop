## Monochrome Desktop v0.2.30

### Highlights
- **Repeat search fix:** Unified Enter keydown and form submit behind a single deduplicated trigger (`triggerSearchNow`) with an IME composition guard, resetting stale search state cleanly on every new query.
- **Home → Jump back in:** Added a **Jump back in** section at the top of the Home tab with separate previews for **Recent songs**, **Recent albums**, and **Recent artists**.
- **Cross-device Connect playback (from v0.2.28):** Floating green `Playing on <device>` pill, Devices popover with remote artwork/progress/controls, **Play here** handoff, and Settings → Playback toggle + Device Name.
- **Next-track preloading (from v0.2.27):** Resolves and buffers the next queued track ~20 seconds before the current song ends.
- **Redesigned sidebar Lyrics drawer (from v0.2.27):** Bold typography, stronger focal blur, soft fade mask, and compact header icons for Romanize & Translate.

### Install
```bash
chmod +x Monochrome-0.2.30-x86_64.AppImage
./Monochrome-0.2.30-x86_64.AppImage
```
*(No FUSE2? Add `--appimage-extract-and-run`.)*
