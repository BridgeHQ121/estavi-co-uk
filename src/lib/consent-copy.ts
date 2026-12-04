import type { Lang } from './locales.ts';

export interface ConsentCopy {
  regionLabel: string;
  summary: string;
  acceptLabel: string;
  essentialLabel: string;
  manageLabel: string;
  closeLabel: string;
}

export const CONSENT_COPY: Record<Lang, ConsentCopy> = {
  en: {
    regionLabel: 'Analytics preferences',
    summary:
      'All instruments run locally in your browser. Cookieless Cloudflare Web Analytics measures reliability. Optional Google Analytics 4 and Microsoft Clarity load only with your consent — advertising signals stay permanently off.',
    acceptLabel: 'Accept optional analytics',
    essentialLabel: 'Essential only',
    manageLabel: 'Analytics preferences',
    closeLabel: 'Dismiss notice (keep essential only)',
  },
  fa: {
    regionLabel: 'تنظیمات آمار بازدید',
    summary:
      'تمام ابزارها روی مرورگر شما اجرا می‌شوند. آمار بدون کوکی Cloudflare Web Analytics فقط پایداری سایت را می‌سنجد. ابزارهای اختیاری Google Analytics 4 و Microsoft Clarity تنها با رضایت شما بارگذاری می‌شوند و سیگنال‌های تبلیغاتی همیشه خاموش هستند.',
    acceptLabel: 'پذیرش آمار اختیاری',
    essentialLabel: 'فقط موارد ضروری',
    manageLabel: 'تنظیمات آمار بازدید',
    closeLabel: 'بستن اعلان (فقط موارد ضروری)',
  },
  ar: {
    regionLabel: 'تفضيلات التحليلات',
    summary:
      'تعمل جميع الأدوات محلياً في متصفحك. يقيس Cloudflare Web Analytics بدون ملفات تعريف الارتباط موثوقية الموقع. لا يُحمَّل Google Analytics 4 وMicrosoft Clarity إلا بموافقتك وتبقى إشارات الإعلانات متوقفة دائماً.',
    acceptLabel: 'قبول التحليلات الاختيارية',
    essentialLabel: 'الأساسية فقط',
    manageLabel: 'تفضيلات التحليلات',
    closeLabel: 'إغلاق الإشعار (الأساسية فقط)',
  },
  es: {
    regionLabel: 'Preferencias de analítica',
    summary:
      'Todas las herramientas se ejecutan en tu navegador. Cloudflare Web Analytics sin cookies mide la fiabilidad. Google Analytics 4 y Microsoft Clarity opcionales solo se cargan con tu consentimiento; las señales publicitarias permanecen desactivadas.',
    acceptLabel: 'Aceptar analítica opcional',
    essentialLabel: 'Solo esencial',
    manageLabel: 'Preferencias de analítica',
    closeLabel: 'Cerrar aviso (solo esencial)',
  },
  fr: {
    regionLabel: 'Préférences d’analyse',
    summary:
      'Tous les instruments fonctionnent localement dans votre navigateur. Cloudflare Web Analytics sans cookies mesure la fiabilité. Google Analytics 4 et Microsoft Clarity optionnels ne se chargent qu’avec votre accord ; les signaux publicitaires restent désactivés.',
    acceptLabel: 'Accepter l’analyse optionnelle',
    essentialLabel: 'Essentiel uniquement',
    manageLabel: 'Préférences d’analyse',
    closeLabel: 'Fermer l’avis (essentiel uniquement)',
  },
  de: {
    regionLabel: 'Analyse-Einstellungen',
    summary:
      'Alle Werkzeuge laufen lokal in Ihrem Browser. Cookie-freies Cloudflare Web Analytics misst die Zuverlässigkeit. Optionales Google Analytics 4 und Microsoft Clarity werden nur mit Ihrer Einwilligung geladen; Werbesignale bleiben dauerhaft aus.',
    acceptLabel: 'Optionale Analyse zulassen',
    essentialLabel: 'Nur erforderlich',
    manageLabel: 'Analyse-Einstellungen',
    closeLabel: 'Hinweis schließen (nur erforderlich)',
  },
  tr: {
    regionLabel: 'Analitik tercihleri',
    summary:
      'Tüm araçlar tarayıcınızda yerel olarak çalışır. Çerezsiz Cloudflare Web Analytics güvenilirliği ölçer. İsteğe bağlı Google Analytics 4 ve Microsoft Clarity yalnızca onayınızla yüklenir; reklam sinyalleri kalıcı olarak kapalıdır.',
    acceptLabel: 'İsteğe bağlı analitiği kabul et',
    essentialLabel: 'Yalnızca zorunlu',
    manageLabel: 'Analitik tercihleri',
    closeLabel: 'Bildirimi kapat (yalnızca zorunlu)',
  },
  pt: {
    regionLabel: 'Preferências de análise',
    summary:
      'Todas as ferramentas correm localmente no seu navegador. O Cloudflare Web Analytics sem cookies mede a fiabilidade. O Google Analytics 4 e o Microsoft Clarity opcionais só são carregados com o seu consentimento; sinais de publicidade permanecem desativados.',
    acceptLabel: 'Aceitar análise opcional',
    essentialLabel: 'Apenas essencial',
    manageLabel: 'Preferências de análise',
    closeLabel: 'Fechar aviso (apenas essencial)',
  },
  zh: {
    regionLabel: '分析偏好设置',
    summary:
      '所有工具均在您的浏览器本地运行。无 Cookie 的 Cloudflare Web Analytics 仅用于监测稳定性。可选的 Google Analytics 4 和 Microsoft Clarity 仅在您同意后加载，且广告信号始终关闭。',
    acceptLabel: '接受可选分析',
    essentialLabel: '仅必要项',
    manageLabel: '分析偏好设置',
    closeLabel: '关闭提示（仅必要项）',
  },
  ja: {
    regionLabel: 'アナリティクス設定',
    summary:
      'すべてのツールはブラウザ内でローカル実行されます。Cookie 不要の Cloudflare Web Analytics が安定性を計測します。任意の Google Analytics 4 と Microsoft Clarity は同意後のみ読み込み、広告シグナルは常時オフです。',
    acceptLabel: '任意のアナリティクスを許可',
    essentialLabel: '必須のみ',
    manageLabel: 'アナリティクス設定',
    closeLabel: '通知を閉じる（必須のみ）',
  },
};
