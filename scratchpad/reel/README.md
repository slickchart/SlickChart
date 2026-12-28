# Landing-page tour reel (`/assets/slickchart-reel.mp4`)

Rebuilt 2026-10-18, remade 2026-12-27 (website, deposits, reminders; 29s, 15 slides). Checked every
Monday by the What's new run (/mnt/project-files/whats-new/weekly-task.md step 9.3). To refresh it:

1. Serve `slickchart-vercel/` on :8899 (`python3 -m http.server 8899`).
2. `node scratchpad/reel/capture.mjs <dir>/shots` — screenshots of the provider and client demo
   screens (390x844 @3x, demo banners and prompts hidden).
3. `node scratchpad/reel/slides.mjs <dir>` — 15 slides at 1080x1920 (headline + phone), list in the file.
4. Join with crossfades (title 2.8s, screens 2.2s, "and your clients" 2.4s, outro 3.0s, 0.4s fades),
   libx264 crf 24, yuv420p, faststart, 30fps: `python3 scratchpad/reel/join.py <dir>` writes <dir>/reel.mp4.
5. Copy the mp4 and a 540x960 poster of slide 0 into `slickchart-vercel/assets/`, and bump the `?v=`
   on both URLs in `index.html` so phones do not keep the cached copy.

The provider demo opens in Light (`PROVIDER_LIGHT` in `scripts/build-demo.cjs`, 2026-10-18) so the
phone screens stand out on the dark landing page; captures pick that up automatically.
