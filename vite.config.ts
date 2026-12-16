import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { pwaOfflinePlugin } from './scripts/pwa-offline.mjs';

/** Fail a production build loudly while legal placeholders have no owner values. */
function legalPlaceholderGuard(): Plugin {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'neon-dodge-legal-placeholder-guard',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
    },
    closeBundle() {
      const dir = path.isAbsolute(outDir) ? outDir : path.resolve(root, outDir);
      const placeholders = ['{{CONTACT_EMAIL}}', '{{GOVERNING_LAW}}'];
      const problems: string[] = [];
      for (const file of ['privacy.html', 'terms.html']) {
        const full = path.join(dir, file);
        if (!existsSync(full)) {
          problems.push(`${file}: missing from ${dir}`);
          continue;
        }
        const text = readFileSync(full, 'utf8');
        for (const token of placeholders) {
          if (text.includes(token)) problems.push(`${file} still contains ${token}`);
        }
      }
      if (problems.length > 0) {
        this.error(
          'Legal placeholders remain in this production build:\n' +
            problems.map((line) => `  - ${line}`).join('\n') +
            '\nReplace {{CONTACT_EMAIL}} and {{GOVERNING_LAW}} in public/privacy.html and public/terms.html before shipping.',
        );
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [legalPlaceholderGuard(), pwaOfflinePlugin()],
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
