# Joins the reel slides (slides.mjs output) into <dir>/reel.mp4 with 0.4s crossfades.
import subprocess, sys, json, os
R = sys.argv[1]
kinds = json.load(open(os.path.join(R, 'slides', 'list.json')))
d = [2.8 if k == 'title' else 2.4 if k == 'mid' else 3.0 if k == 'outro' else 2.2 for k in kinds]
F = 0.4
args = ['ffmpeg', '-y', '-loglevel', 'error']
for i, x in enumerate(d): args += ['-loop', '1', '-t', str(x), '-framerate', '30', '-i', os.path.join(R, 'slides', 's%02d.png' % i)]
fl, prev, t = [], '0:v', 0
for i in range(1, len(d)):
    t += d[i - 1] - F
    fl.append('[%s][%d:v]xfade=transition=fade:duration=%s:offset=%.2f[v%d]' % (prev, i, F, t, i)); prev = 'v%d' % i
fl.append('[%s]format=yuv420p[o]' % prev)
args += ['-filter_complex', ';'.join(fl), '-map', '[o]', '-r', '30', '-c:v', 'libx264', '-crf', '24', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', os.path.join(R, 'reel.mp4')]
subprocess.run(args, check=True)
print('reel.mp4', round(sum(d) - F * (len(d) - 1), 1), 's')
