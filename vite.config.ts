import { defineConfig, loadEnv, type Plugin } from 'vite';
import { pwaOfflinePlugin } from './scripts/pwa-offline.mjs';
import { legalTokensPlugin } from './scripts/legal-tokens.mjs';

function resolveDevTools(raw: string | undefined): boolean {
  return raw === undefined || raw === '1';
}

function stripHtmlDevBlock(html: string, enabled: boolean): string {
  const block = /[ \t]*<!-- DEV_TOOLS_START -->[\s\S]*?<!-- DEV_TOOLS_END -->[ \t]*\n?/;
  if (!enabled) return html.replace(block, '');
  return html.replace(block, (chunk) => chunk.replace(/[ \t]*<!-- DEV_TOOLS_(?:START|END) -->[ \t]*\n?/g, ''));
}

export const BUILD_FLAG_META = 'neon-build-dev-tools';

function devToolsBuildSwitch(enabled: boolean, command: string): Plugin {
  return {
    name: 'dev-tools-build-switch',
    enforce: 'pre',
    transformIndexHtml(html) {
      const next = stripHtmlDevBlock(html, enabled);
      if (command !== 'build') return next;
      const meta = `<meta name="${BUILD_FLAG_META}" content="${enabled ? 'on' : 'off'}">`;
      return next.replace('</head>', `    ${meta}\n  </head>`);
    },
    transform(code, id) {
      const file = id.split('?')[0];
      if (!enabled) {
        if (file.endsWith('.ts')) {
          const next = code.replace(
            /[ \t]*\/\/ DEV_TOOLS_START[^\n]*\n[\s\S]*?[ \t]*\/\/ DEV_TOOLS_END[^\n]*\n?/g,
            '',
          );
          if (next !== code) return { code: next, map: null };
        }
        if (file.endsWith('.css')) {
          const next = code.replace(/\/\* DEV_TOOLS_START \*\/[\s\S]*?\/\* DEV_TOOLS_END \*\/\s*/g, '');
          if (next !== code) return { code: next, map: null };
        }
      }
      return null;
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawDevTools = process.env.VITE_DEV_TOOLS ?? env.VITE_DEV_TOOLS;
  const devToolsOn = resolveDevTools(rawDevTools);
  return {
    base: './',
    plugins: [devToolsBuildSwitch(devToolsOn, command), legalTokensPlugin(), pwaOfflinePlugin()],
    build: {
      manifest: true,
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
  };
});
