/**
 * Analytics configuration for estavi.co.uk. Everything here is public by design.
 *
 * - Cloudflare Web Analytics: cookieless beacon, production host only.
 * - Google Analytics 4 / Microsoft Clarity: strictly gated behind explicit UK PECR / UK GDPR
 *   opt-in consent in src/scripts/analytics-loader.ts (zero requests before user clicks Accept).
 * - Bing Webmaster Tools: static verification meta tag.
 */
export const PRODUCTION_HOST = 'estavi.co.uk';
export const CF_BEACON_TOKEN = 'bfa3088f82cc4854895794714ad485ae';
export const CF_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

export const GA4_MEASUREMENT_ID = 'G-S1WBEMCF3V';
export const CLARITY_PROJECT_ID = 'znw3awcx5u';
export const BING_VERIFY_META = '0A6F7271666246973B3A97ABCB62B0AC';
export const INDEXNOW_KEY = '3e9a5d74b1c84f20a6d38e51c9b27a46';

export const GA4_ENABLED = /^G-[A-Z0-9]{4,16}$/.test(GA4_MEASUREMENT_ID);
export const CLARITY_ENABLED = /^[a-z0-9]{6,16}$/.test(CLARITY_PROJECT_ID);

export interface AnalyticsSources {
  script: string[];
  connect: string[];
  img: string[];
}

export function analyticsSources(ga4 = GA4_ENABLED, clarity = CLARITY_ENABLED): AnalyticsSources {
  const script = ['https://static.cloudflareinsights.com'];
  const connect = ['https://cloudflareinsights.com'];
  const img: string[] = [];
  if (ga4) {
    script.push('https://www.googletagmanager.com');
    connect.push(
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://www.googletagmanager.com',
      'https://*.googletagmanager.com',
    );
    img.push('https://*.google-analytics.com', 'https://www.googletagmanager.com', 'https://*.googletagmanager.com');
  }
  if (clarity) {
    script.push('https://www.clarity.ms', 'https://scripts.clarity.ms');
    connect.push('https://*.clarity.ms', 'https://c.bing.com');
    img.push('https://*.clarity.ms', 'https://c.bing.com');
  }
  return { script, connect, img };
}
