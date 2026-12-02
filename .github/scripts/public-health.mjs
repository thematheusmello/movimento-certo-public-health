import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

// Reviewed thirty-day campaign calendar with previous-buyer guarantee preserved.
// Change fingerprints only with a reviewed release.
export const RELEASE_ASSETS = [
  ['home', 'https://movimentocerto.app/', '3bc9b7fdc0985aa766d4486a0ba6a738a4949fa7a663a6ffb66b8c8207c8b6b7'],
  ['thanks', 'https://movimentocerto.app/obrigado', '82c895c30ac30a3b4c62a7358e75dc8b1f5d34f657c1bef69ad264ede0fcc23d'],
  ['config', 'https://movimentocerto.app/assets/config.js?v=13', '76f3b0c9674a22ed5a3bff9558ba2c2c1d2528a9ce3e9d20dfd2889ee5f32c58'],
  ['script', 'https://movimentocerto.app/assets/site.js?v=12', 'dfb4f7b4bf607c172ea5b39bfd4078aa39e6b22abe5ad5879306d8cc0d13eb0b'],
  ['styles', 'https://movimentocerto.app/assets/site.css?v=13', '8adca47bf76c585e1eec56fb87a1073aba93193e2bb8e7eb58319265c455dd12'],
  ['analytics', 'https://movimentocerto.app/assets/analytics.js?v=3', '56aabece65594d0e0df2954b2bc9b6dd7a16a25f65fc49d75827292e5d03e129'],
];

export function statsProblem(data, now = Date.now()) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.ok !== true
    || !['founders', 'waitlist'].every(key => Number.isSafeInteger(data[key]) && data[key] >= 0)) return 'stats_shape';
  if (data.founders_error !== undefined && data.founders_error !== false
    || data.waitlist_error !== undefined && data.waitlist_error !== false) return 'stats_provider';
  const updated = typeof data.updated_at === 'string' ? Date.parse(data.updated_at) : NaN;
  if (!Number.isFinite(updated) || now - updated > 10 * 60_000 || updated - now > 2 * 60_000) return 'stats_stale';
  return null;
}

export function homeProblem(html) {
  return typeof html === 'string' && html.includes('Movimento Certo') && html.includes('12 de dezembro')
    && html.split('elabora a sequência').length === 2
    && createHash('sha256').update(html).digest('hex') === RELEASE_ASSETS[0][2] ? null : 'home_copy';
}

export async function checkPublicSite(fetcher = fetch, releaseAssets = RELEASE_ASSETS) {
  return Promise.all([
    ...releaseAssets,
    ['stats', 'https://movimentocerto.app/api/stats'],
  ].map(async ([check, url, expectedHash]) => {
    try {
      const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { 'Cache-Control': 'no-cache' } });
      if (response.status !== 200) return { check, ok: false, reason: 'http_status' };
      let reason;
      if (expectedHash) {
        const text = await response.text();
        reason = createHash('sha256').update(text).digest('hex') === expectedHash
          ? check === 'home' ? homeProblem(text) : null : `${check}_source`;
      }
      else {
        let data;
        try { data = await response.json(); } catch { return { check, ok: false, reason: 'stats_json' }; }
        reason = statsProblem(data);
      }
      return reason ? { check, ok: false, reason } : { check, ok: true };
    } catch {
      // Provider exceptions and response bodies can echo private diagnostic data.
      return { check, ok: false, reason: 'request_failed' };
    }
  }));
}

export async function runPublicSiteCheck() {
  const checks = await checkPublicSite();
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), checks }));
  if (checks.some(check => !check.ok)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runPublicSiteCheck();
