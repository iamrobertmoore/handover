import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
/**
 * Dev-only: serve a private evaluation folder (photos, answer key) at /eval-data/ and accept results.
 * Set EVAL_DIR to use it. Nothing from that folder is ever bundled or committed.
 */
function evalData() {
    const dir = process.env.EVAL_DIR && path.resolve(process.env.EVAL_DIR);
    return {
        name: 'eval-data',
        apply: 'serve',
        configureServer(server) {
            if (!dir)
                return;
            server.middlewares.use('/eval-data', (req, res) => {
                const rel = decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+/, '');
                const file = path.resolve(dir, rel);
                if (!file.startsWith(dir + path.sep))
                    return void ((res.statusCode = 403), res.end());
                if (req.method === 'POST') {
                    let body = '';
                    req.on('data', (c) => (body += c));
                    req.on('end', () => {
                        fs.mkdirSync(path.dirname(file), { recursive: true });
                        fs.writeFileSync(file, body);
                        res.end(JSON.stringify({ saved: rel }));
                    });
                    return;
                }
                if (rel.endsWith('/') || rel === '') {
                    const files = fs.existsSync(file) ? fs.readdirSync(file).sort() : [];
                    res.setHeader('content-type', 'application/json');
                    return void res.end(JSON.stringify(files));
                }
                if (!fs.existsSync(file))
                    return void ((res.statusCode = 404), res.end());
                res.setHeader('content-type', file.endsWith('.json') ? 'application/json' : file.endsWith('.png') ? 'image/png' : 'image/jpeg');
                fs.createReadStream(file).pipe(res);
            });
        },
    };
}
export default defineConfig({
    plugins: [react(), evalData()],
    test: { globals: true, environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.mjs'] },
});
