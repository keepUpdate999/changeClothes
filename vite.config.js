import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { defineConfig } from 'vite';

const avatarPath = process.env.WARDROBE_AVATAR_PATH ||
  'D:/1_project/tripoModel/charakuru-official-resume-v1.1.1/charakuru-1.1.1-2026-11-02T09-36-05-842Z/projects/f9c2ecd0-aff1-47e2-b6f5-d650620257f6/work/review.vrm';

function localAvatar(server) {
  serveLocalFile(server, '/local-avatar.vrm', avatarPath, 'model/gltf-binary');
}

function serveLocalFile(server, route, filePath, contentType) {
  server.middlewares.use(route, async (req, res) => {
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const file = await stat(filePath);
      res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': file.size });
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(filePath);
      res.on('close', () => stream.destroy());
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch {
      res.writeHead(404).end();
    }
  });
}

export default defineConfig({
  plugins: [{ name: 'local-avatar', configureServer: localAvatar, configurePreviewServer: localAvatar }],
});
