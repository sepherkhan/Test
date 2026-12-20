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

/**
 * Split the single large app bundle into load-order-equivalent chunks, each
 * under 300 kB minified. Modules are packed in dependency order, so every
 * chunk boundary is acyclic: a chunk imports only chunks that come before it.
 * Every chunk is still imported at boot; the app behaviour and look are unchanged.
 */
const CHUNK_MAP: Readonly<Record<string, string>> = {
  // chunk-01
  "\u0000vite/modulepreload-polyfill.js": "chunk-01",
  "\u0000vite/preload-helper.js": "chunk-01",
  "hosting/duel-powerups.js": "chunk-01",
  "hosting/leaderboard-rules.js": "chunk-01",
  "node_modules/@capacitor/core/dist/index.js": "chunk-01",
  "node_modules/@capacitor/haptics/dist/esm/definitions.js": "chunk-01",
  "node_modules/@capacitor/haptics/dist/esm/index.js": "chunk-01",
  "node_modules/@capacitor/haptics/dist/esm/web.js": "chunk-01",
  "src/config/api.ts": "chunk-01",
  "src/config/appLinks.ts": "chunk-01",
  "src/config/flags.ts": "chunk-01",
  "src/game/achievements.ts": "chunk-01",
  "src/game/backupReminder.ts": "chunk-01",
  "src/game/charactersPickleballWave4.ts": "chunk-01",
  "src/game/charactersWave2.ts": "chunk-01",
  "src/game/charactersWave3.ts": "chunk-01",
  "src/game/charactersWave4.ts": "chunk-01",
  "src/game/charactersWave5.ts": "chunk-01",
  "src/game/charactersWave6.ts": "chunk-01",
  // chunk-02
  "src/game/audio.ts": "chunk-02",
  "src/game/backgroundThemes.ts": "chunk-02",
  "src/game/bossPractice.ts": "chunk-02",
  "src/game/campaignSave.ts": "chunk-02",
  "src/game/characters.ts": "chunk-02",
  "src/game/config.ts": "chunk-02",
  "src/game/crates.ts": "chunk-02",
  "src/game/cratesWave5Data.ts": "chunk-02",
  "src/game/cratesWave6Data.ts": "chunk-02",
  "src/game/cues.ts": "chunk-02",
  "src/game/dailyChallenge.ts": "chunk-02",
  "src/game/dailyReminder.ts": "chunk-02",
  "src/game/displayOptions.ts": "chunk-02",
  "src/game/dragTuning.ts": "chunk-02",
  "src/game/duelCode.ts": "chunk-02",
  "src/game/errorLog.ts": "chunk-02",
  "src/game/glowCache.ts": "chunk-02",
  "src/game/halfwayPractice.ts": "chunk-02",
  "src/game/hazardMarks.ts": "chunk-02",
  "src/game/infinitePatterns.ts": "chunk-02",
  "src/game/juice.ts": "chunk-02",
  "src/game/levels.ts": "chunk-02",
  "src/game/loot.ts": "chunk-02",
  "src/game/lowFx.ts": "chunk-02",
  "src/game/math.ts": "chunk-02",
  "src/game/mechanics.ts": "chunk-02",
  "src/game/meta.ts": "chunk-02",
  "src/game/modes.ts": "chunk-02",
  "src/game/music.ts": "chunk-02",
  "src/game/particles.ts": "chunk-02",
  "src/game/perfProbe.ts": "chunk-02",
  "src/game/quests.ts": "chunk-02",
  "src/game/quietHub.ts": "chunk-02",
  "src/game/recentRooms.ts": "chunk-02",
  // chunk-03
  "src/game/boss3.ts": "chunk-03",
  "src/game/boss4.ts": "chunk-03",
  "src/game/boss5.ts": "chunk-03",
  "src/game/crateMilestones.ts": "chunk-03",
  "src/game/daily.ts": "chunk-03",
  "src/game/duelBot.ts": "chunk-03",
  "src/game/duelSim.ts": "chunk-03",
  "src/game/engine.ts": "chunk-03",
  "src/game/leaderboard.ts": "chunk-03",
  "src/game/localStats.ts": "chunk-03",
  "src/game/news.ts": "chunk-03",
  "src/game/quickRun.ts": "chunk-03",
  "src/game/renderer.ts": "chunk-03",
  "src/game/retention.ts": "chunk-03",
  "src/game/revive.ts": "chunk-03",
  "src/game/season.ts": "chunk-03",
  "src/game/seasonHistory.ts": "chunk-03",
  "src/game/skins.ts": "chunk-03",
  "src/game/spawner.ts": "chunk-03",
  "src/game/storage.ts": "chunk-03",
  "src/game/stringsWave5.ts": "chunk-03",
  "src/game/stringsWave6.ts": "chunk-03",
  "src/game/tapGuard.ts": "chunk-03",
  "src/game/themes.ts": "chunk-03",
  "src/game/tierLabels.ts": "chunk-03",
  // chunk-04
  "src/game/badges.ts": "chunk-04",
  "src/game/bossChain.ts": "chunk-04",
  "src/game/calmTour.ts": "chunk-04",
  "src/game/input.ts": "chunk-04",
  "src/game/levelMastery.ts": "chunk-04",
  "src/game/levelSelect.ts": "chunk-04",
  "src/game/practiceReview.ts": "chunk-04",
  "src/game/runEnd.ts": "chunk-04",
  "src/game/runHistory.ts": "chunk-04",
  "src/game/save.ts": "chunk-04",
  // seasonMissions imports i18n (chunk-04), so it belongs after chunk-03 to keep
  // the chunk graph acyclic and avoid a production TDZ at boot.
  "src/game/seasonMissions.ts": "chunk-04",
  "src/game/strings.ts": "chunk-04",
  "src/game/uiStrings.ts": "chunk-04",
  "src/game/wave5bCounters.ts": "chunk-04",
  "src/game/wave5bLeadCounters.ts": "chunk-04",
  "src/game/weeklyGoal.ts": "chunk-04",
  "src/game/weeklyMissions.ts": "chunk-04",
  "src/game/weeklyRecap.ts": "chunk-04",
  "src/haptics.ts": "chunk-04",
  "src/i18n.ts": "chunk-04",
  // chunk-05
  "src/backupCode.ts": "chunk-05",
  "src/game/firstRun.ts": "chunk-05",
  "src/game/homeContinue.ts": "chunk-05",
  "src/moderation.ts": "chunk-05",
  "src/net/quickClient.ts": "chunk-05",
  "src/net/roomClient.ts": "chunk-05",
  "src/pwa/buildId.ts": "chunk-05",
  "src/pwa/installHint.ts": "chunk-05",
  "src/pwa/registerServiceWorker.ts": "chunk-05",
  "src/pwa/updatePrompt.ts": "chunk-05",
  "src/share/resultImage.ts": "chunk-05",
  "src/share/resultSaveUI.ts": "chunk-05",
  "src/share/shareActions.ts": "chunk-05",
  "src/share/shareBits.ts": "chunk-05",
  "src/share/shareCard.ts": "chunk-05",
  "src/share/shareConfig.ts": "chunk-05",
  "src/share/sharePreview.ts": "chunk-05",
  "src/share/shareStrings.ts": "chunk-05",
  "src/ugcNames.ts": "chunk-05",
  "src/ui/a11y.ts": "chunk-05",
  "src/ui/achievements.ts": "chunk-05",
  "src/ui/badgeArt.ts": "chunk-05",
  "src/ui/badges.ts": "chunk-05",
  "src/ui/calmTour.ts": "chunk-05",
  "src/ui/crateWave3Reveal.ts": "chunk-05",
  "src/ui/daily.ts": "chunk-05",
  "src/ui/dailyArt.ts": "chunk-05",
  "src/ui/duel.ts": "chunk-05",
  "src/ui/duelLobby.ts": "chunk-05",
  "src/ui/duelLobbyState.ts": "chunk-05",
  "src/ui/duelPowerHud.ts": "chunk-05",
  "src/ui/duelResult.ts": "chunk-05",
  "src/ui/duelResultState.ts": "chunk-05",
  "src/ui/endSummary.ts": "chunk-05",
  "src/ui/externalLink.ts": "chunk-05",
  "src/ui/help.ts": "chunk-05",
  "src/ui/levelMastery.ts": "chunk-05",
  "src/ui/levelSelect.ts": "chunk-05",
  // chunk-06
  "src/ui/board.ts": "chunk-06",
  "src/ui/collection.ts": "chunk-06",
  "src/ui/loot.ts": "chunk-06",
  "src/ui/nameActions.ts": "chunk-06",
  "src/ui/nameDialog.ts": "chunk-06",
  "src/ui/news.ts": "chunk-06",
  "src/ui/onboarding.ts": "chunk-06",
  "src/ui/quickMatch.ts": "chunk-06",
  "src/ui/quickState.ts": "chunk-06",
  "src/ui/retention.ts": "chunk-06",
  "src/ui/runBreakdown.ts": "chunk-06",
  "src/ui/season.ts": "chunk-06",
  "src/ui/settings.ts": "chunk-06",
  "src/ui/shop.ts": "chunk-06",
  "src/ui/tapHaptics.ts": "chunk-06",
  "src/ui/ugcStatus.ts": "chunk-06",
  // chunk-07
  "src/game/game.ts": "chunk-07",
  "src/main.ts": "chunk-07",
  "src/ui/ui.ts": "chunk-07",
};

const ROOT_DIR = `${process.cwd().replace(/\\/g, '/').replace(/\/$/, '')}/`;

function chunkForModule(id: string): string | undefined {
  const norm = id.replace(/\\/g, '/');
  const rel = norm.startsWith(ROOT_DIR) ? norm.slice(ROOT_DIR.length) : norm;
  return CHUNK_MAP[rel];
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
      rollupOptions: {
        output: {
          manualChunks: chunkForModule,
        },
      },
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
