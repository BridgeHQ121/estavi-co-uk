import type { Lang } from './locales.ts';

export interface ConsentCopy {
  regionLabel: string;
  summary: string;
  acceptLabel: string;
  essentialLabel: string;
  manageLabel: string;
  closeLabel: string;
  policyLabel: string;
  privacyTitle: string;
  privacyBody: readonly string[];
}

export const CONSENT_COPY: Record<Lang, ConsentCopy> = {
  en: {
    regionLabel: 'Analytics preferences',
    summary:
      'All instruments run locally in your browser. Cookieless Cloudflare Web Analytics measures reliability. Optional Google Analytics 4 and Microsoft Clarity (anonymised heatmaps & session replays, inputs masked) load only with your consent—advertising signals stay permanently off.',
    acceptLabel: 'Accept optional analytics',
    essentialLabel: 'Essential only',
    manageLabel: 'Analytics preferences',
    closeLabel: 'Dismiss notice (keep essential only)',
    policyLabel: 'Privacy notice',
    privacyTitle: 'Privacy & Telemetry Notice',
    privacyBody: [
      'Data controller: Sina Estavi (London, United Kingdom). Privacy enquiries can be directed through the official contact channels listed on sinaestavi.com.',
      'Local-first instruments & essential telemetry: text, prompts, weights, and Merkle leaves entered into Estavi Workshop instruments are processed strictly in your browser and never sent to a server. Cookieless Cloudflare Web Analytics records aggregate page-load speed and availability without tracking cookies.',
      'Optional analytics (UK PECR & UK GDPR opt-in): Google Analytics 4 (aggregate page views with Google Signals and advertising personalisation permanently off) and Microsoft Clarity (anonymised interaction heatmaps and session replays with all instrument inputs masked via data-clarity-mask) remain unloaded until you click “Accept optional analytics”.',
      'Retention, international transfers & your rights: Google LLC and Microsoft Corporation may process opt-in telemetry in the United States under UK-approved standard contractual safeguards (standard retention up to 14 months for GA4 and 30 days for Clarity). You may withdraw consent at any time via the footer control—immediately disabling tracking and clearing analytics cookies—exercise UK GDPR access/erasure rights, or complain to the UK Information Commissioner’s Office (ico.org.uk).',
    ],
  },
  fa: {
    regionLabel: 'تنظیمات آمار بازدید',
    summary:
      'تمام ابزارها روی مرورگر شما اجرا می‌شوند. آمار بدون کوکی Cloudflare Web Analytics فقط پایداری سایت را می‌سنجد. ابزارهای اختیاری Google Analytics 4 و Microsoft Clarity (نقشه حرارتی و بازپخش ناشناس با پوشاندن ورودی‌ها) تنها با رضایت شما بارگذاری می‌شوند و سیگنال‌های تبلیغاتی همیشه خاموش هستند.',
    acceptLabel: 'پذیرش آمار اختیاری',
    essentialLabel: 'فقط موارد ضروری',
    manageLabel: 'تنظیمات آمار بازدید',
    closeLabel: 'بستن اعلان (فقط موارد ضروری)',
    policyLabel: 'اعلامیه حریم خصوصی',
    privacyTitle: 'اعلامیه حریم خصوصی و آمار بازدید',
    privacyBody: [
      'مسئول پردازش داده: سینا استوی (لندن، بریتانیا). درخواست‌های حریم خصوصی از طریق کانال‌های رسمی معرفی‌شده در sinaestavi.com قابل پیگیری است.',
      'اجرای کاملاً محلی ابزارها و پایش ضروری: متن‌ها، پرامپت‌ها، وزن‌های شبکه عصبی و برگ‌های مرکل صرفاً در مرورگر شما پردازش می‌شوند و هرگز به سرور ارسال نمی‌گردند. Cloudflare Web Analytics بدون کوکی فقط سرعت و پایداری تجمیعی صفحات را می‌سنجد.',
      'آمار اختیاری (صرفاً با رضایت صریح مطابق UK PECR و UK GDPR): ابزارهای Google Analytics 4 (آمار تجمیعی بدون سیگنال‌های تبلیغاتی) و Microsoft Clarity (نقشه‌های حرارتی و بازپخش ناشناس تعامل با پوشاندن کامل فیلدهای ورودی) تا پیش از کلیک روی «پذیرش آمار اختیاری» بارگذاری نمی‌شوند.',
      'مدت نگهداری، انتقال فرامرزی و حقوق شما: داده‌های آمار اختیاری ممکن است توسط Google LLC و Microsoft Corporation در ایالات متحده تحت تضمین‌های قراردادی استاندارد بریتانیا پردازش شوند (نگهداری استاندارد تا ۱۴ ماه در GA4 و ۳۰ روز در Clarity). هر زمان می‌توانید از پایین صفحه رضایت خود را لغو کنید تا ردیابی فوراً متوقف و کوکی‌ها پاک شوند، یا از حقوق UK GDPR و حق شکایت به ICO بریتانیا (ico.org.uk) استفاده کنید.',
    ],
  },
  ar: {
    regionLabel: 'تفضيلات التحليلات',
    summary:
      'تعمل جميع الأدوات محلياً في متصفحك. يقيس Cloudflare Web Analytics بدون ملفات تعريف الارتباط موثوقية الموقع. لا يُحمَّل Google Analytics 4 وMicrosoft Clarity (خرائط حرارية وإعادة تشغيل الجلسات مع إخفاء المدخلات) إلا بموافقتك وتبقى إشارات الإعلانات متوقفة دائماً.',
    acceptLabel: 'قبول التحليلات الاختيارية',
    essentialLabel: 'الأساسية فقط',
    manageLabel: 'تفضيلات التحليلات',
    closeLabel: 'إغلاق الإشعار (الأساسية فقط)',
    policyLabel: 'إشعار الخصوصية',
    privacyTitle: 'إشعار الخصوصية والقياسات',
    privacyBody: [
      'مراقب البيانات: سينا إستوي (لندن، المملكة المتحدة). يمكن إرسال استفسارات الخصوصية عبر قنوات التواصل الرسمية على sinaestavi.com.',
      'أدوات محلية وقياس أساسي: تُعالَج جميع النصوص والمدخلات داخل متصفحك فقط ولا تُرسَل إلى أي خادم. يقيس Cloudflare Web Analytics بدون ملفات تعريف ارتباط الأداء والتوافر بشكل إجمالي.',
      'التحليلات الاختيارية (بالموافقة الصريحة وفق UK PECR وUK GDPR): تبقى أدوات Google Analytics 4 (بلا إشارات إعلانية) وMicrosoft Clarity (خرائط التفاعل وإعادة الجلسات مع إخفاء جميع حقول الأدوات) متوقفة حتى تختار «قبول التحليلات الاختيارية».',
      'الاحتفاظ والنقل الدولي وحقوقك: قد تعالج Google LLC وMicrosoft Corporation البيانات الاختيارية في الولايات المتحدة وفق الضمانات التعاقدية المعتمدة في المملكة المتحدة (حتى ١٤ شهراً لـ GA4 و٣٠ يوماً لـ Clarity). يمكنك سحب موافقتك في أي وقت من أسفل الصفحة لإيقاف التتبع وحذف ملفات تعريف الارتباط فوراً، أو ممارسة حقوق UK GDPR والشكوى لدى هيئة ICO البريطانية (ico.org.uk).',
    ],
  },
  es: {
    regionLabel: 'Preferencias de analítica',
    summary:
      'Todas las herramientas se ejecutan en tu navegador. Cloudflare Web Analytics sin cookies mide la fiabilidad. Google Analytics 4 y Microsoft Clarity opcionales (mapas de calor y sesiones anónimas con entradas enmascaradas) solo se cargan con tu consentimiento; las señales publicitarias permanecen desactivadas.',
    acceptLabel: 'Aceptar analítica opcional',
    essentialLabel: 'Solo esencial',
    manageLabel: 'Preferencias de analítica',
    closeLabel: 'Cerrar aviso (solo esencial)',
    policyLabel: 'Aviso de privacidad',
    privacyTitle: 'Aviso de privacidad y telemetría',
    privacyBody: [
      'Responsable del tratamiento: Sina Estavi (Londres, Reino Unido). Las consultas de privacidad pueden enviarse a través de los canales oficiales en sinaestavi.com.',
      'Ejecución local y telemetría esencial: todos los textos, pesos y registros introducidos se procesan exclusivamente en tu navegador y nunca salen hacia un servidor. Cloudflare Web Analytics sin cookies mide la fiabilidad técnica de forma agregada.',
      'Analítica opcional (consentimiento previo UK PECR / UK GDPR): Google Analytics 4 (sin señales publicitarias) y Microsoft Clarity (mapas de calor y grabaciones de sesión anónimas con todos los campos enmascarados) permanecen inactivos hasta que pulses «Aceptar analítica opcional».',
      'Conservación, transferencias y derechos: Google LLC y Microsoft Corporation pueden procesar la telemetría opcional en Estados Unidos bajo cláusulas contractuales estándar del Reino Unido (hasta 14 meses en GA4 y 30 días en Clarity). Puedes retirar tu consentimiento en cualquier momento desde el pie de página para detener la medición y eliminar las cookies, ejercer tus derechos UK GDPR o reclamar ante la ICO (ico.org.uk).',
    ],
  },
  fr: {
    regionLabel: 'Préférences d’analyse',
    summary:
      'Tous les instruments fonctionnent localement dans votre navigateur. Cloudflare Web Analytics sans cookies mesure la fiabilité. Google Analytics 4 et Microsoft Clarity optionnels (cartes de chaleur et replays anonymisés avec saisie masquée) ne se chargent qu’avec votre accord ; les signaux publicitaires restent désactivés.',
    acceptLabel: 'Accepter l’analyse optionnelle',
    essentialLabel: 'Essentiel uniquement',
    manageLabel: 'Préférences d’analyse',
    closeLabel: 'Fermer l’avis (essentiel uniquement)',
    policyLabel: 'Confidentialité',
    privacyTitle: 'Notice de confidentialité et de télémétrie',
    privacyBody: [
      'Responsable du traitement : Sina Estavi (Londres, Royaume-Uni). Les demandes relatives à la vie privée peuvent être adressées via les canaux officiels publiés sur sinaestavi.com.',
      'Exécution locale et mesure essentielle : les textes et données saisis dans les instruments sont traités uniquement dans votre navigateur sans envoi serveur. Cloudflare Web Analytics sans cookie mesure la disponibilité et les temps de chargement agrégés.',
      'Analyse optionnelle (consentement UK PECR / UK GDPR) : Google Analytics 4 (signaux publicitaires désactivés en permanence) et Microsoft Clarity (cartes de chaleur et enregistrements de session anonymisés avec masquage des champs saisis) ne se chargent qu’après clic sur « Accepter l’analyse optionnelle ».',
      'Conservation, transferts et droits : Google LLC et Microsoft Corporation peuvent traiter ces données aux États-Unis dans le cadre des clauses contractuelles types approuvées au Royaume-Uni (jusqu’à 14 mois pour GA4 et 30 jours pour Clarity). Vous pouvez retirer votre consentement à tout moment via le pied de page—ce qui désactive le suivi et efface les cookies—exercer vos droits UK GDPR ou saisir l’ICO (ico.org.uk).',
    ],
  },
  de: {
    regionLabel: 'Analyse-Einstellungen',
    summary:
      'Alle Werkzeuge laufen lokal in Ihrem Browser. Cookie-freies Cloudflare Web Analytics misst die Zuverlässigkeit. Optionales Google Analytics 4 und Microsoft Clarity (anonymisierte Heatmaps und Sitzungsaufzeichnungen mit maskierten Eingaben) werden nur mit Ihrer Einwilligung geladen; Werbesignale bleiben dauerhaft aus.',
    acceptLabel: 'Optionale Analyse zulassen',
    essentialLabel: 'Nur erforderlich',
    manageLabel: 'Analyse-Einstellungen',
    closeLabel: 'Hinweis schließen (nur erforderlich)',
    policyLabel: 'Datenschutz',
    privacyTitle: 'Datenschutz- und Telemetriehinweis',
    privacyBody: [
      'Verantwortlicher: Sina Estavi (London, Vereinigtes Königreich). Datenschutzanfragen können über die offiziellen Kontaktkanäle auf sinaestavi.com gestellt werden.',
      'Lokale Ausführung und notwendige Telemetrie: Sämtliche Eingaben in den Werkzeugen verbleiben lokal in Ihrem Browser und werden an keinen Server übertragen. Cookie-freies Cloudflare Web Analytics erfasst aggregierte Ladezeiten und Verfügbarkeit.',
      'Optionale Analyse (Einwilligung nach UK PECR / UK GDPR): Google Analytics 4 (Werbesignale dauerhaft deaktiviert) und Microsoft Clarity (anonymisierte Heatmaps und Sitzungsaufzeichnungen mit maskierten Eingabefeldern) laden erst nach Klick auf „Optionale Analyse zulassen“.',
      'Speicherdauer, Drittlandtransfer und Rechte: Google LLC und Microsoft Corporation können optionale Telemetriedaten auf Grundlage britischer Standardvertragsklauseln in den USA verarbeiten (Standard-Speicherdauer bis zu 14 Monate bei GA4 bzw. 30 Tage bei Clarity). Sie können Ihre Einwilligung jederzeit über die Fußzeile widerrufen (deaktiviert Messung und löscht Cookies sofort), Betroffenenrechte nach UK GDPR ausüben oder Beschwerde bei der britischen ICO (ico.org.uk) einlegen.',
    ],
  },
  tr: {
    regionLabel: 'Analitik tercihleri',
    summary:
      'Tüm araçlar tarayıcınızda yerel olarak çalışır. Çerezsiz Cloudflare Web Analytics güvenilirliği ölçer. İsteğe bağlı Google Analytics 4 ve Microsoft Clarity (girdileri maskelenmiş ısı haritaları ve oturum kayıtları) yalnızca onayınızla yüklenir; reklam sinyalleri kalıcı olarak kapalıdır.',
    acceptLabel: 'İsteğe bağlı analitiği kabul et',
    essentialLabel: 'Yalnızca zorunlu',
    manageLabel: 'Analitik tercihleri',
    closeLabel: 'Bildirimi kapat (yalnızca zorunlu)',
    policyLabel: 'Gizlilik bildirimi',
    privacyTitle: 'Gizlilik ve Telemetri Bildirimi',
    privacyBody: [
      'Veri sorumlusu: Sina Estavi (Londra, Birleşik Krallık). Gizlilik talepleri sinaestavi.com üzerindeki resmi kanallardan iletilebilir.',
      'Yerel araçlar ve temel ölçüm: Araçlara girilen tüm metin ve veriler yalnızca tarayıcınızda işlenir ve sunucuya gönderilmez. Çerezsiz Cloudflare Web Analytics toplu sayfa hızı ve erişilebilirliği ölçer.',
      'İsteğe bağlı analitik (UK PECR ve UK GDPR kapsamında açık onay): Google Analytics 4 (reklam sinyalleri kalıcı olarak kapalı) ve Microsoft Clarity (tüm araç girdileri maskelenmiş ısı haritaları ve oturum kayıtları) yalnızca «İsteğe bağlı analitiği kabul et» seçildiğinde yüklenir.',
      'Saklama, aktarım ve haklarınız: Google LLC ve Microsoft Corporation isteğe bağlı telemetriyi BK standart sözleşme güvenceleri altında ABD’de işleyebilir (GA4 için en fazla 14 ay, Clarity için 30 gün). Alt bilgiden onayınızı dilediğiniz an geri çekerek ölçümü durdurup çerezleri silebilir, UK GDPR haklarınızı kullanabilir veya BK ICO’ya (ico.org.uk) başvurabilirsiniz.',
    ],
  },
  pt: {
    regionLabel: 'Preferências de análise',
    summary:
      'Todas as ferramentas correm localmente no seu navegador. O Cloudflare Web Analytics sem cookies mede a fiabilidade. O Google Analytics 4 e o Microsoft Clarity opcionais (mapas de calor e gravações anónimas com entradas mascaradas) só são carregados com o seu consentimento; sinais de publicidade permanecem desativados.',
    acceptLabel: 'Aceitar análise opcional',
    essentialLabel: 'Apenas essencial',
    manageLabel: 'Preferências de análise',
    closeLabel: 'Fechar aviso (apenas essencial)',
    policyLabel: 'Privacidade',
    privacyTitle: 'Aviso de Privacidade e Telemetria',
    privacyBody: [
      'Responsável pelo tratamento: Sina Estavi (Londres, Reino Unido). Pedidos de privacidade podem ser enviados pelos canais oficiais em sinaestavi.com.',
      'Execução local e telemetria essencial: os textos e dados inseridos nos instrumentos são processados exclusivamente no seu navegador, sem envio a servidores. O Cloudflare Web Analytics sem cookies mede desempenho e disponibilidade agregados.',
      'Análise opcional (consentimento UK PECR / UK GDPR): o Google Analytics 4 (sinais publicitários permanentemente desativados) e o Microsoft Clarity (mapas de calor e gravações de sessão anónimas com campos mascarados) só carregam quando clica em «Aceitar análise opcional».',
      'Retenção, transferências e direitos: a Google LLC e a Microsoft Corporation podem processar telemetria opcional nos Estados Unidos ao abrigo das salvaguardas contratuais padrão do Reino Unido (até 14 meses no GA4 e 30 dias no Clarity). Pode retirar o consentimento a qualquer momento no rodapé—desativando a medição e apagando os cookies—exercer direitos UK GDPR ou reclamar junto da ICO (ico.org.uk).',
    ],
  },
  zh: {
    regionLabel: '分析偏好设置',
    summary:
      '所有工具均在您的浏览器本地运行。无 Cookie 的 Cloudflare Web Analytics 仅用于监测稳定性。可选的 Google Analytics 4 和 Microsoft Clarity（输入内容已屏蔽的匿名热力图与会话回放）仅在您同意后加载，且广告信号始终关闭。',
    acceptLabel: '接受可选分析',
    essentialLabel: '仅必要项',
    manageLabel: '分析偏好设置',
    closeLabel: '关闭提示（仅必要项）',
    policyLabel: '隐私声明',
    privacyTitle: '隐私与遥测声明',
    privacyBody: [
      '数据控制者：Sina Estavi（英国伦敦）。隐私相关咨询可通过 sinaestavi.com 公布的官方渠道联系。',
      '本地运行与基础遥测：您在工具中输入的文本、权重和 Merkle 数据仅在浏览器本地处理，不会上传至服务器。无 Cookie 的 Cloudflare Web Analytics 仅收集汇总的页面加载速度和可用性指标。',
      '可选分析（依据 UK PECR 与 UK GDPR 明确同意）：Google Analytics 4（永久关闭广告信号）与 Microsoft Clarity（已对全部工具输入区域进行脱敏掩码的匿名热力图与会话回放）仅在您点击“接受可选分析”后才会加载。',
      '保留期限、跨境传输与您的权利：Google LLC 与 Microsoft Corporation 可能依据英国批准的标准合同保障条款在美国处理可选遥测数据（GA4 标准保留最长 14 个月，Clarity 为 30 天）。您可随时在页脚撤回同意以立即停用追踪并清除分析 Cookie，行使 UK GDPR 权利，或向英国信息专员办公室 ICO（ico.org.uk）投诉。',
    ],
  },
  ja: {
    regionLabel: 'アナリティクス設定',
    summary:
      'すべてのツールはブラウザ内でローカル実行されます。Cookie 不要の Cloudflare Web Analytics が安定性を計測します。任意の Google Analytics 4 と Microsoft Clarity（入力欄マスク済みの匿名ヒートマップ・セッション記録）は同意後のみ読み込み、広告シグナルは常時オフです。',
    acceptLabel: '任意のアナリティクスを許可',
    essentialLabel: '必須のみ',
    manageLabel: 'アナリティクス設定',
    closeLabel: '通知を閉じる（必須のみ）',
    policyLabel: 'プライバシー通知',
    privacyTitle: 'プライバシーおよび計測に関する通知',
    privacyBody: [
      'データ管理者：Sina Estavi（英国ロンドン）。プライバシーに関するお問い合わせは sinaestavi.com 記載の公式連絡先よりご連絡ください。',
      'ローカル実行と必須計測：ツールに入力したテキストや数値、Merkle データはブラウザ内のみで処理され、サーバーへ送信されません。Cookie 不要の Cloudflare Web Analytics はページの読み込み速度と稼働率を集計計測します。',
      '任意の分析（UK PECR / UK GDPR に基づく明示的同意）：Google Analytics 4（広告シグナル常時無効）および Microsoft Clarity（ツール入力欄をすべてマスクした匿名ヒートマップ・セッションリプレイ）は「任意のアナリティクスを許可」を選択した場合のみ読み込まれます。',
      '保持期間・国外移転・権利：Google LLC および Microsoft Corporation は英国承認の標準契約条項に基づき米国で任意計測データを処理する場合があります（標準保持期間は GA4 最大 14 か月、Clarity 30 日）。フッターの設定からいつでも同意を撤回して計測を停止し Cookie を削除でき、UK GDPR 上の権利行使や英国 ICO（ico.org.uk）への申立てが可能です。',
    ],
  },
};
