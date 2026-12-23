/** Build id injected by the Vite PWA plugin at build/dev time. */
declare const __NEON_BUILD_ID__: string | undefined;

export function getBuildId(): string {
  return typeof __NEON_BUILD_ID__ === 'string' && __NEON_BUILD_ID__.length > 0
    ? __NEON_BUILD_ID__
    : 'dev';
}

export function buildLineEn(buildId = getBuildId()): string {
  return `Build ${buildId}`;
}

export function buildLineZh(buildId = getBuildId()): string {
  return `版本 ${buildId}`;
}
