/**
 * Privacy-first analytics loader & UK PECR / UK GDPR opt-in consent dock controller.
 * - Cookieless Cloudflare Web Analytics loads only on production host `estavi.co.uk`.
 * - Cookie-based GA4 (Consent Mode v2, ads permanently denied) and Microsoft Clarity (Consent v2)
 *   NEVER load or fire any network request until explicit user opt-in.
 */
import {
  CF_BEACON_SRC,
  CF_BEACON_TOKEN,
  CLARITY_ENABLED,
  CLARITY_PROJECT_ID,
  GA4_ENABLED,
  GA4_MEASUREMENT_ID,
  PRODUCTION_HOST,
} from '../lib/analytics.ts';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

type ConsentState = 'accepted' | 'essential';
const CONSENT_STORAGE_KEY = 'estavi-tools-consent-v1';

let cfLoaded = false;
let gaLoaded = false;
let clarityLoaded = false;

function readConsent(): ConsentState | null {
  try {
    const v = localStorage.getItem(CONSENT_STORAGE_KEY);
    return v === 'accepted' || v === 'essential' ? v : null;
  } catch {
    return null;
  }
}

function writeConsent(state: ConsentState): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, state);
  } catch {
    /* Private browsing: choice applies for the current page session. */
  }
}

function addScript(src: string, attrs: Record<string, string> = {}): void {
  const el = document.createElement('script');
  el.src = src;
  el.defer = true;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.head.appendChild(el);
}

function loadCloudflareBeacon(): void {
  if (cfLoaded || !CF_BEACON_TOKEN) return;
  cfLoaded = true;
  addScript(CF_BEACON_SRC, { 'data-cf-beacon': JSON.stringify({ token: CF_BEACON_TOKEN }) });
}

function clearAnalyticsCookies(): void {
  if (typeof document.cookie !== 'string' || !document.cookie) return;
  const host = location.hostname;
  const domains = ['', host, `.${host}`];
  const parts = host.split('.');
  if (parts.length >= 2) {
    const parent = parts.slice(-2).join('.');
    if (!domains.includes(parent)) domains.push(parent, `.${parent}`);
  }
  if (parts.length >= 3) {
    const parent3 = parts.slice(-3).join('.');
    if (!domains.includes(parent3)) domains.push(parent3, `.${parent3}`);
  }
  const names = document.cookie
    .split(';')
    .map((pair) => pair.split('=')[0].trim())
    .filter((name) => /^(_ga($|_)|_gid$|_gat$|_clck$|_clsk$)/.test(name));
  for (const name of names) {
    for (const domain of domains) {
      const domainAttr = domain ? `; domain=${domain}` : '';
      document.cookie = `${name}=; path=/${domainAttr}; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax; Secure`;
      document.cookie = `${name}=; path=/${domainAttr}; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
    }
  }
}

function loadOptionalAnalytics(): void {
  if (GA4_ENABLED) {
    if (!gaLoaded) {
      gaLoaded = true;
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer?.push(arguments);
      };
      window.gtag('consent', 'default', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
      window.gtag('js', new Date());
      window.gtag('config', GA4_MEASUREMENT_ID, {
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        transport_type: 'beacon',
      });
      addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_MEASUREMENT_ID)}`);
    } else if (typeof window.gtag === 'function') {
      window.gtag('consent', 'update', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    }
  }

  if (CLARITY_ENABLED) {
    if (!clarityLoaded) {
      clarityLoaded = true;
      const q: unknown[] = [];
      const clarity = Object.assign(
        function clarity() {
          // eslint-disable-next-line prefer-rest-params
          q.push(arguments);
        },
        { q },
      );
      window.clarity = window.clarity || clarity;
      window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
      addScript(`https://www.clarity.ms/tag/${encodeURIComponent(CLARITY_PROJECT_ID)}`);
    } else if (typeof window.clarity === 'function') {
      window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
    }
  }
}

function revokeOptionalConsent(): void {
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  }
  if (typeof window.clarity === 'function') {
    window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
  }
  clearAnalyticsCookies();
}

export function loadAnalytics(host = location.hostname): void {
  const isProd = host === PRODUCTION_HOST;
  const dock = document.querySelector<HTMLElement>('[data-consent-dock]');
  const acceptBtn = dock?.querySelector<HTMLButtonElement>('[data-consent-accept]');
  const declineBtn = dock?.querySelector<HTMLButtonElement>('[data-consent-decline]');
  const closeBtn = dock?.querySelector<HTMLButtonElement>('[data-consent-close]');
  const openBtns = document.querySelectorAll<HTMLButtonElement>('[data-consent-open]');

  if (isProd) {
    loadCloudflareBeacon();
  }

  const saved = readConsent();
  if (saved === 'accepted' && isProd) {
    loadOptionalAnalytics();
  }

  const hideDock = () => {
    if (dock) dock.hidden = true;
  };
  const showDock = () => {
    if (dock) dock.hidden = false;
  };

  if (dock && !saved && (GA4_ENABLED || CLARITY_ENABLED)) {
    showDock();
  }

  acceptBtn?.addEventListener('click', () => {
    writeConsent('accepted');
    hideDock();
    if (isProd) loadOptionalAnalytics();
  });

  const chooseEssential = () => {
    writeConsent('essential');
    revokeOptionalConsent();
    hideDock();
  };

  declineBtn?.addEventListener('click', chooseEssential);
  closeBtn?.addEventListener('click', chooseEssential);

  for (const btn of openBtns) {
    btn.addEventListener('click', () => {
      showDock();
      acceptBtn?.focus();
    });
  }
}
