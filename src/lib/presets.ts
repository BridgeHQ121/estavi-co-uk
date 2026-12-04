/**
 * Parallel sample texts for the Token & Cost Comparator.
 * The texts are sample data, not UI copy: they stay identical on every locale page.
 * They double as calibration fixtures for tests/tokenizer.test.ts.
 */
import type { Lang } from './locales.ts';

export const SUPPORT_PROMPT: Record<Lang, string> = {
  en: 'You are a helpful support assistant for an online store. Answer politely and briefly. If a customer asks about a refund, first confirm the order number and the purchase date, then explain that refunds are processed within five business days. Never ask for card numbers or passwords. If you are unsure, say so and offer to connect the customer with a human agent.',
  fa: 'تو یک دستیار پشتیبانی مفید برای یک فروشگاه اینترنتی هستی. مؤدبانه و کوتاه پاسخ بده. اگر مشتری دربارهٔ بازپرداخت پرسید، اول شمارهٔ سفارش و تاریخ خرید را تأیید کن، سپس توضیح بده که بازپرداخت‌ها ظرف پنج روز کاری انجام می‌شوند. هرگز شمارهٔ کارت یا رمز عبور نخواه. اگر مطمئن نیستی، این را بگو و پیشنهاد بده مشتری را به یک کارشناس انسانی وصل کنی.',
  ar: 'أنت مساعد دعم مفيد لمتجر إلكتروني. أجب بأدب وباختصار. إذا سأل العميل عن استرداد المبلغ، فتأكد أولاً من رقم الطلب وتاريخ الشراء، ثم وضّح أن عمليات الاسترداد تتم خلال خمسة أيام عمل. لا تطلب أبداً أرقام البطاقات أو كلمات المرور. إذا لم تكن متأكداً، فقل ذلك واعرض توصيل العميل بموظف بشري.',
  es: 'Eres un asistente de soporte útil para una tienda en línea. Responde con cortesía y brevedad. Si un cliente pregunta por un reembolso, confirma primero el número de pedido y la fecha de compra, y luego explica que los reembolsos se procesan en un plazo de cinco días hábiles. Nunca pidas números de tarjeta ni contraseñas. Si no estás seguro, dilo y ofrece poner al cliente en contacto con un agente humano.',
  fr: "Tu es un assistant d'assistance serviable pour une boutique en ligne. Réponds poliment et brièvement. Si un client pose une question sur un remboursement, confirme d'abord le numéro de commande et la date d'achat, puis explique que les remboursements sont traités sous cinq jours ouvrés. Ne demande jamais de numéros de carte ni de mots de passe. Si tu n'es pas sûr, dis-le et propose de mettre le client en relation avec un conseiller humain.",
  de: 'Du bist ein hilfsbereiter Support-Assistent für einen Onlineshop. Antworte höflich und knapp. Wenn ein Kunde nach einer Rückerstattung fragt, bestätige zuerst die Bestellnummer und das Kaufdatum und erkläre dann, dass Rückerstattungen innerhalb von fünf Werktagen bearbeitet werden. Frage niemals nach Kartennummern oder Passwörtern. Wenn du unsicher bist, sag es und biete an, den Kunden mit einem menschlichen Mitarbeiter zu verbinden.',
  tr: 'Bir çevrimiçi mağaza için yardımsever bir destek asistanısın. Kibarca ve kısaca yanıt ver. Bir müşteri iade hakkında soru sorarsa, önce sipariş numarasını ve satın alma tarihini doğrula, ardından iadelerin beş iş günü içinde işlendiğini açıkla. Asla kart numarası veya şifre isteme. Emin değilsen bunu söyle ve müşteriyi bir insan temsilciye bağlamayı teklif et.',
  pt: 'Você é um assistente de suporte prestativo para uma loja on-line. Responda com educação e de forma breve. Se um cliente perguntar sobre reembolso, confirme primeiro o número do pedido e a data da compra e, em seguida, explique que os reembolsos são processados em até cinco dias úteis. Nunca peça números de cartão ou senhas. Se não tiver certeza, diga isso e ofereça conectar o cliente a um atendente humano.',
  zh: '你是一家网店的贴心客服助手。请礼貌、简洁地回答。如果客户询问退款，请先确认订单号和购买日期，然后说明退款会在五个工作日内处理。绝不要索取银行卡号或密码。如果不确定，请如实说明，并提出为客户转接人工客服。',
  ja: 'あなたはオンラインストアの親切なサポートアシスタントです。丁寧かつ簡潔に答えてください。お客様から返金について質問された場合は、まず注文番号と購入日を確認し、返金は5営業日以内に処理されることを説明してください。カード番号やパスワードを決して尋ねないでください。不明な場合はそう伝え、担当スタッフにおつなぎすることを提案してください。',
};

export const SPEC_EN =
  'Architecture overview: the ingestion service receives signed events over HTTPS, validates each payload against a JSON Schema, and writes it to an append-only log. A background worker batches new entries every 500 ms, computes a Merkle root for the batch, and publishes the root to a separate audit store. Read replicas serve queries with a p95 latency target of 120 ms. Every component exposes health checks, structured logs and per-tenant rate limits, so that a single noisy client cannot exhaust shared capacity.';

export const SPEC_FA =
  'نمای کلی معماری: سرویس دریافت، رویدادهای امضاشده را از طریق HTTPS می‌گیرد، هر محموله را با یک JSON Schema اعتبارسنجی می‌کند و آن را در یک لاگ فقط‌افزودنی می‌نویسد. یک پردازشگر پس‌زمینه هر ۵۰۰ میلی‌ثانیه ورودی‌های تازه را دسته‌بندی می‌کند، ریشهٔ مرکل هر دسته را محاسبه می‌کند و آن را در یک انبار حسابرسی جداگانه منتشر می‌کند. نسخه‌های فقط‌خواندنی به پرس‌وجوها با هدف تأخیر p95 برابر ۱۲۰ میلی‌ثانیه پاسخ می‌دهند. هر جزء، بررسی سلامت، لاگ‌های ساختاریافته و محدودیت نرخ برای هر مستأجر را در اختیار می‌گذارد تا یک کلاینت پرترافیک نتواند ظرفیت مشترک را تمام کند.';

export const CONTRACT_EN =
  "Clause 7 — Confidentiality. Each party shall keep the other party's Confidential Information strictly confidential and shall not disclose it to any third party without prior written consent, except to its employees and professional advisers who need to know it for the purpose of this Agreement and who are bound by equivalent obligations. These obligations survive termination of this Agreement for a period of five (5) years.";

export const CONTRACT_AR =
  'البند 7 — السرية. يلتزم كل طرف بالحفاظ على المعلومات السرية الخاصة بالطرف الآخر في سرية تامة، ولا يجوز له الإفصاح عنها لأي طرف ثالث دون موافقة خطية مسبقة، باستثناء موظفيه ومستشاريه المهنيين الذين يحتاجون إلى معرفتها لغرض هذه الاتفاقية والملتزمين بالتزامات مماثلة. وتظل هذه الالتزامات سارية بعد إنهاء هذه الاتفاقية لمدة خمس (5) سنوات.';

export const CODE_EN = `def moving_average(values: list[float], window: int) -> list[float]:
    """Return the simple moving average of \`values\` over \`window\` points."""
    if window <= 0:
        raise ValueError("window must be positive")
    # Keep a running sum so each step is O(1).
    total, out = 0.0, []
    for i, v in enumerate(values):
        total += v
        if i >= window:
            total -= values[i - window]
        if i >= window - 1:
            out.append(total / window)
    return out`;

export const CODE_ZH = `def moving_average(values: list[float], window: int) -> list[float]:
    """返回 \`values\` 在 \`window\` 个点上的简单移动平均值。"""
    if window <= 0:
        raise ValueError("window 必须为正数")
    # 维护一个累计和，使每一步的复杂度为 O(1)。
    total, out = 0.0, []
    for i, v in enumerate(values):
        total += v
        if i >= window:
            total -= values[i - window]
        if i >= window - 1:
            out.append(total / window)
    return out`;

export type PresetId = 'spec' | 'contract' | 'code' | 'support';

export interface PresetPair {
  id: PresetId;
  a: string;
  b: string;
  /** BCP 47 tags used for the editors' lang attribute. */
  langA: string;
  langB: string;
}

/** The support prompt pairs English with the page language (Persian on the English page). */
export function presetPairs(pageLang: Lang): PresetPair[] {
  const supportLang: Lang = pageLang === 'en' ? 'fa' : pageLang;
  return [
    { id: 'spec', a: SPEC_EN, b: SPEC_FA, langA: 'en', langB: 'fa' },
    { id: 'contract', a: CONTRACT_EN, b: CONTRACT_AR, langA: 'en', langB: 'ar' },
    { id: 'code', a: CODE_EN, b: CODE_ZH, langA: 'en', langB: 'zh-Hans' },
    { id: 'support', a: SUPPORT_PROMPT.en, b: SUPPORT_PROMPT[supportLang], langA: 'en', langB: supportLang === 'zh' ? 'zh-Hans' : supportLang },
  ];
}
