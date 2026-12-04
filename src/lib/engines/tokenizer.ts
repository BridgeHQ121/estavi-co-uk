/**
 * Transparent multi-script BPE token *estimator*.
 *
 * This is not a real tokenizer and never claims exact counts. It reproduces the
 * behaviour that matters for cost planning, with published, inspectable rules:
 *
 *  1. Pre-tokenisation like GPT-style BPE: text is split into runs of one script
 *     (Latin letters, Arabic-script letters, Han, kana, digits, punctuation, spaces\u2026).
 *     A single leading space joins the following word or punctuation run.
 *  2. Each run is priced by a per-profile rule calibrated against public
 *     observations of three vocabulary families:
 *       - `cl100k`: 100k byte-level BPE (GPT-4 era). Strong on English, weak on
 *         Arabic script and many CJK characters, which fall back to byte pieces.
 *       - `o200k`:  200k byte-level BPE (GPT-4o / GPT-4.1 / o3 era). Far better
 *         multilingual coverage; common words in most scripts are one token.
 *       - `spm`:    large SentencePiece-style unigram vocabulary. Multilingual
 *         words merge well, digits are split one per token.
 *  3. Characters a vocabulary does not cover are split into UTF-8 byte pieces
 *     (flagged `cont` after the first piece), which is why non-Latin text costs more.
 *
 * Everything is deterministic: same input + same profile → same tokens.
 */

export type Profile = 'o200k' | 'cl100k' | 'spm';
export const PROFILES: readonly Profile[] = ['o200k', 'cl100k', 'spm'];

export type Script =
  | 'latin'
  | 'arabic'
  | 'han'
  | 'kana'
  | 'hangul'
  | 'cyrillic'
  | 'letter'
  | 'digit'
  | 'punct'
  | 'space'
  | 'newline'
  | 'zwnj'
  | 'emoji'
  | 'other';

export interface Token {
  text: string;
  bytes: number;
  script: Script;
  /** Continuation piece of a character that was split into several byte pieces. */
  cont?: boolean;
}

export interface TokenStats {
  tokens: Token[];
  tokenCount: number;
  /** Unicode code points. */
  chars: number;
  words: number;
  bytes: number;
  charsPerToken: number;
  /**
   * How many tokens this text needs compared with English prose of the same
   * character length under the same profile (English prose ≈ `englishCharsPerToken`).
   */
  inflation: number;
  profile: Profile;
}

interface Params {
  /** ASCII words up to this many letters are one token. */
  latinWhole: number;
  latinChunk: number;
  /** Chunk length for words that contain non-ASCII Latin letters (é, ş, ü\u2026). */
  accentChunk: number;
  accentWhole: number;
  /** Letters that are rare in English-centric training data (ı ş ğ ő ł ř…) break merges sooner. */
  rareWhole: number;
  rareChunk: number;
  arabicWhole: number;
  arabicChunk: number;
  /** Persian-only letters (پ چ ژ گ ک ی) fall out of cl100k merges and become their own piece. */
  persianLettersSplit: boolean;
  zwnjSeparate: boolean;
  commonArabicWhole: boolean;
  /** Tokens for a Han character outside the common set. */
  hanRare: number;
  hanCommonTokens: number;
  hanWords: boolean;
  kanaChunk: number;
  kanaWords: boolean;
  hangulChunk: number;
  cyrillicChunk: number;
  letterChunk: number;
  digitGroup: number;
  punctChunk: number;
  /** UTF-8 bytes per token for emoji and other uncovered symbols. */
  byteGroup: number;
  /** o200k-style pre-tokenisation lets an apostrophe lead the next word (d'abord → d | 'abord). */
  apostropheJoins: boolean;
  englishCharsPerToken: number;
}

export const PROFILE_PARAMS: Record<Profile, Readonly<Params>> = {
  cl100k: {
    latinWhole: 6,
    latinChunk: 4,
    accentChunk: 3,
    accentWhole: 4,
    rareWhole: 2,
    rareChunk: 2,
    arabicWhole: 2,
    arabicChunk: 1.4,
    persianLettersSplit: true,
    zwnjSeparate: true,
    commonArabicWhole: false,
    hanRare: 2,
    hanCommonTokens: 1,
    hanWords: false,
    kanaChunk: 1.5,
    kanaWords: false,
    hangulChunk: 1,
    cyrillicChunk: 3,
    letterChunk: 1,
    digitGroup: 3,
    punctChunk: 2,
    byteGroup: 2,
    apostropheJoins: false,
    englishCharsPerToken: 4.3,
  },
  o200k: {
    latinWhole: 8,
    latinChunk: 5,
    accentChunk: 5,
    accentWhole: 9,
    rareWhole: 4,
    rareChunk: 3,
    arabicWhole: 4,
    arabicChunk: 3,
    persianLettersSplit: false,
    zwnjSeparate: false,
    commonArabicWhole: true,
    hanRare: 1,
    hanCommonTokens: 1,
    hanWords: true,
    kanaChunk: 2,
    kanaWords: true,
    hangulChunk: 2,
    cyrillicChunk: 4,
    letterChunk: 2,
    digitGroup: 3,
    punctChunk: 2,
    byteGroup: 3,
    apostropheJoins: true,
    englishCharsPerToken: 4.4,
  },
  spm: {
    latinWhole: 7,
    latinChunk: 5,
    accentChunk: 4,
    accentWhole: 8,
    rareWhole: 4,
    rareChunk: 3,
    arabicWhole: 4,
    arabicChunk: 3,
    persianLettersSplit: false,
    zwnjSeparate: false,
    commonArabicWhole: true,
    hanRare: 1,
    hanCommonTokens: 1,
    hanWords: true,
    kanaChunk: 2,
    kanaWords: true,
    hangulChunk: 2,
    cyrillicChunk: 4,
    letterChunk: 2,
    digitGroup: 1,
    punctChunk: 2,
    byteGroup: 4,
    apostropheJoins: true,
    englishCharsPerToken: 4.2,
  },
};

const COMMON_EN = new Set(
  (
    'the of and to a in is it you that he was for on are with as i his they be at one have this from or had by not but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them would like so these her long make thing see him two has look more day could go come did number no most people my over know than call first who may down side been now find any new work part take get place made live where after back little only round man year came show every good me give our under name very through just form great think say help low line turn cause much mean before move right old too same tell does set three want well also play small end put home read hand large add even land here must big high such follow act why ask men change went light kind off need house try us again point world near build self head stand own page should country found answer school grow study still learn cover food four between state keep never last let thought city cross hard start might story far left late run while press close night real life few open seem together next white begin got walk example group always those both mark often until second book carry took science room friend began idea stop once base hear sure watch color face main enough plain young ready above ever red list though feel talk soon body family direct leave measure door product short class question happen complete area half order problem piece told knew pass since top whole space heard best hour better true during hundred five remember step early hold ground interest reach fast six table less morning ten simple several toward against pattern slow center person money serve appear road map rule power fine certain fall lead dark machine note wait plan figure box field rest correct able done drive contain front teach week final gave free minute strong special mind behind clear produce fact street course stay full force object decide surface deep system busy test record common possible check game shape bring yes fill language among data model models token tokens cost costs price prices input output request requests response user users server service services api http https json schema error errors value values function return const let var class import export default async await true false null none def print string int float dict type interface public private static void window total append raise range enumerate hash root tree leaf proof log logs audit store query queries latency target health checks rate limit limits client shared capacity event events signed worker batch entries entry component structured overview architecture clause party parties information agreement consent written prior third except employees purpose bound period years survive termination confidential strictly disclose obligations equivalent professional advisers support assistant online customer refund refunds purchase date confirm explain processed within business days card numbers password passwords unsure offer connect human agent helpful politely briefly receives validates writes computes publishes separate exposes ingestion payload background replicas noisy single exhaust tenant points running average moving positive'
  ).split(' '),
);

/** Suffixes BPE vocabularies commonly keep as one piece (EN + major Latin-script languages). */
const LATIN_SUFFIXES = [
  'ization', 'ational', 'ations', 'ation', 'ments', 'ment', 'ness', 'ings', 'ing', 'ions', 'ion', 'able', 'ible', 'ally', 'ity', 'ies', 'ers', 'er', 'ed', 'ly', 'es',
  'ción', 'ciones', 'mente', 'ções', 'ção', 'dade', 'ungen', 'ung', 'keit', 'heit', 'lich', 'schaft', 'ları', 'leri', 'lar', 'ler', 'sın', 'sin', 'ment', 'tion',
].sort((a, b) => b.length - a.length);

const COMMON_ARABIC = new Set(
  (
    'و در به از که را این با است برای می ها یک آن تا بر هم شده شود کند کرد های اگر یا هر اول بده کن نه ما من تو او ما شما آنها خود بود باشد دارد نیز پس سپس ' +
    'في من على إلى أن هذا هذه التي الذي عن مع كان لا ما هو هي ذلك كل بين أو قد ثم إذا لم كما بعد عند حتى أي غير قبل'
  ).split(' '),
);
const ARABIC_PREFIXES = ['وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'نمی', 'می', 'بی', 'نا'];
const ARABIC_SUFFIXES = ['هایی', 'های', 'ها', 'ترین', 'تر', 'ات', 'ون', 'ين', 'ية', 'ها', 'هم', 'كم', 'ة'];
const PERSIAN_LETTERS = /[پچژگ]/u;
const RARE_LATIN = /[ıİşŞğĞőŐűŰąĄęĘłŁśŚźŹżŻćĆńŃřŘěĚůŮčČžŽťŤďĎňŇėĖųŲāĀēĒīĪūŪ]/u;

/** Most frequent Han characters (simplified Chinese + shared Japanese kanji). One token in cl100k. */
const COMMON_HAN = new Set(
  Array.from(
    '的一是不了人我在有他这为之大来以个中上们到说国和地也子时道出而要于就下得可你年生自会那后能对着事其里所去行过家十用发天如然作方成者多日都三小二无同么经法当起与好看学进种将还分此心前面又定见只主没公从知部长两已问外通美做化高手机业把力给开间全信员话产期工位题系统数据模型计算成本合同客户服务请求安全验证日志架构接口部署网先确认单号买说明会五个内处理要或码实并提出为转接文件结果时间使用需要支持提供管理网络设计功能平均值点上简返回必须正数维护累计每一步复杂度本日月入出金名前後間本語',
  ),
);

const HAN_WORDS = new Set(
  '我们 你们 他们 可以 系统 数据 用户 一个 没有 什么 这个 进行 使用 需要 问题 服务 模型 技术 应用 时间 工作 已经 如果 因为 所以 但是 通过 支持 提供 管理 信息 网络 安全 设计 功能 处理 请求 文件 结果 计算 成本 价格 合同 客户 架构 接口 缓存 日志 验证 部署 回答 确认 订单 购买 日期 然后 说明 不要 密码 确定 提出 简洁 礼貌 退款 询问 移动 平均 返回 必须 维护 每一 复杂 注文 番号 購入 確認 返金 説明 処理 質問 場合 提案 担当 不明 営業 以内 簡潔 丁寧 親切'.split(' '),
);

const KANA_WORDS = [
  'ください', 'について', 'あなた', 'された', 'される', 'します', 'しない', 'でしょう', 'ません', 'ました', 'です', 'ます', 'した', 'して', 'ない', 'から', 'こと', 'ため', 'する', 'れる', 'られ', 'など', 'まで', 'ので', 'よう', 'として', 'という', 'もの', 'それ', 'これ', 'まず', 'かつ', 'また',
  'サポート', 'アシスタント', 'オンライン', 'ストア', 'カード', 'パスワード', 'スタッフ', 'データ', 'モデル', 'トークン', 'サーバー', 'ユーザー',
].sort((a, b) => b.length - a.length);

const RE = {
  latin: /\p{Script=Latin}/u,
  arabic: /\p{Script=Arabic}/u,
  han: /\p{Script=Han}/u,
  kana: /[\p{Script=Hiragana}\p{Script=Katakana}ー]/u,
  hangul: /\p{Script=Hangul}/u,
  cyrillic: /\p{Script=Cyrillic}/u,
  letter: /\p{L}/u,
  mark: /\p{M}/u,
  digit: /\p{Nd}/u,
  newline: /[\r\n\u2028\u2029]/u,
  space: /\s/u,
  emoji: /\p{Extended_Pictographic}/u,
  punct: /[\p{P}\p{S}]/u,
  ascii: /^[\x00-\x7f]*$/,
};

const encoder = new TextEncoder();
export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

function classify(ch: string): Script | 'mark' | 'zwj' | 'vs' {
  if (ch === '\u200c') return 'zwnj';
  if (ch === '\u200d') return 'zwj';
  if (/[\ufe00-\ufe0f]/u.test(ch)) return 'vs';
  if (RE.newline.test(ch)) return 'newline';
  if (RE.space.test(ch)) return 'space';
  if (RE.mark.test(ch)) return 'mark';
  if (RE.digit.test(ch)) return 'digit';
  if (RE.latin.test(ch)) return 'latin';
  if (RE.arabic.test(ch)) return RE.letter.test(ch) ? 'arabic' : RE.punct.test(ch) ? 'punct' : 'arabic';
  if (RE.han.test(ch)) return 'han';
  if (RE.kana.test(ch)) return 'kana';
  if (RE.hangul.test(ch)) return 'hangul';
  if (RE.cyrillic.test(ch)) return 'cyrillic';
  if (RE.letter.test(ch)) return 'letter';
  if (RE.emoji.test(ch)) return 'emoji';
  if (RE.punct.test(ch)) return 'punct';
  return 'other';
}

interface Run {
  script: Script;
  text: string;
  /** A single leading space attached to this run (GPT-style ` ?\p{L}+`). */
  lead: string;
}

/** Splits text into same-script runs. ZWNJ stays inside Arabic-script words; marks join the previous run. */
export function preTokenize(text: string): Run[] {
  const runs: Run[] = [];
  let cur: Run | null = null;
  const push = () => {
    if (cur) runs.push(cur);
    cur = null;
  };
  for (const ch of text) {
    let cls = classify(ch);
    if (cls === 'mark' || cls === 'vs' || cls === 'zwj') {
      if (cur) {
        cur.text += ch;
        continue;
      }
      cls = 'other';
    }
    if (cls === 'zwnj' && cur && cur.script === 'arabic') {
      cur.text += ch;
      continue;
    }
    if (cls === 'emoji' && cur && cur.script === 'emoji' && cur.text.endsWith('\u200d')) {
      cur.text += ch;
      continue;
    }
    const script = cls as Script;
    const groupable = script !== 'emoji' && script !== 'other';
    if (cur && cur.script === script && groupable) {
      cur.text += ch;
      continue;
    }
    push();
    cur = { script, text: ch, lead: '' };
  }
  push();
  // Attach one leading space to the following word or punctuation run.
  const out: Run[] = [];
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    const next = runs[i + 1];
    if (r.script === 'space' && next && r.text.endsWith(' ') && next.script !== 'space' && next.script !== 'newline' && next.script !== 'digit') {
      if (r.text.length > 1) out.push({ script: 'space', text: r.text.slice(0, -1), lead: '' });
      out.push({ ...next, lead: ' ' });
      i++;
      continue;
    }
    out.push(r);
  }
  return out;
}

/** Splits `chars` into `n` near-equal pieces. */
function splitEven(chars: string[], n: number): string[] {
  if (chars.length === 0) return [];
  const count = Math.min(chars.length, Math.max(1, n));
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const len = Math.floor(chars.length / count) + (i < chars.length % count ? 1 : 0);
    out.push(chars.slice(start, start + len).join(''));
    start += len;
  }
  return out;
}

/** Splits `chars` into `ceil(len / size)` near-equal pieces (size may be fractional). */
function chunk(chars: string[], size: number): string[] {
  return splitEven(chars, Math.ceil(chars.length / Math.max(1, size)));
}

/** A word up to `whole` letters is one piece; every further `size` letters add one piece. */
function wordPieces(chars: string[], whole: number, size: number): string[] {
  const n = chars.length <= whole ? 1 : 1 + Math.ceil((chars.length - whole) / Math.max(1, size));
  return splitEven(chars, n);
}

function splitLatin(word: string, p: Params): string[] {
  const chars = Array.from(word);
  const lower = word.toLowerCase();
  if (COMMON_EN.has(lower)) return [word];
  const camel = word.split(/(?<=[a-z])(?=[A-Z])|_/u).filter(Boolean);
  if (camel.length > 1) return camel.flatMap((part) => splitLatin(part, p));
  const kind = RE.ascii.test(word) ? 'ascii' : RARE_LATIN.test(word) ? 'rare' : 'accent';
  const whole = kind === 'ascii' ? p.latinWhole : kind === 'rare' ? p.rareWhole : p.accentWhole;
  const size = kind === 'ascii' ? p.latinChunk : kind === 'rare' ? p.rareChunk : p.accentChunk;
  if (chars.length <= whole) return [word];
  for (const suf of LATIN_SUFFIXES) {
    const sufLen = Array.from(suf).length;
    if (lower.endsWith(suf) && chars.length - sufLen >= 3) {
      const stemChars = chars.slice(0, chars.length - sufLen);
      const head = COMMON_EN.has(stemChars.join('').toLowerCase()) ? [stemChars.join('')] : wordPieces(stemChars, whole, size);
      return [...head, chars.slice(stemChars.length).join('')];
    }
  }
  return wordPieces(chars, whole, size);
}

function splitArabic(word: string, p: Params): string[] {
  // ZWNJ-separated parts are separate morphemes (e.g. می\u200cشود, بازپرداخت\u200cها).
  const parts = word.split('\u200c');
  const out: string[] = [];
  parts.forEach((part, i) => {
    if (part) out.push(...splitArabicPart(part, p));
    if (i < parts.length - 1) {
      if (p.zwnjSeparate || out.length === 0) out.push('\u200c');
      else out[out.length - 1] += '\u200c';
    }
  });
  return out;
}

function splitArabicPart(part: string, p: Params): string[] {
  const chars = Array.from(part);
  if (p.commonArabicWhole && COMMON_ARABIC.has(part)) return [part];
  if (chars.length <= p.arabicWhole) return p.persianLettersSplit ? splitPersianLetters(chars, p) : [part];
  let prefix = '';
  let suffix = '';
  let stem = part;
  for (const pre of ARABIC_PREFIXES) {
    if (stem.startsWith(pre) && Array.from(stem).length - Array.from(pre).length >= 2) {
      prefix = pre;
      stem = stem.slice(pre.length);
      break;
    }
  }
  for (const suf of ARABIC_SUFFIXES) {
    if (stem.endsWith(suf) && Array.from(stem).length - Array.from(suf).length >= 2) {
      suffix = suf;
      stem = stem.slice(0, stem.length - suf.length);
      break;
    }
  }
  const stemChars = Array.from(stem);
  const body = p.persianLettersSplit ? splitPersianLetters(stemChars, p) : stemChars.length <= p.arabicWhole ? [stem] : chunk(stemChars, p.arabicChunk);
  return [...(prefix ? [prefix] : []), ...body, ...(suffix ? [suffix] : [])];
}

/** cl100k: letters used only in Persian are rare in its training data and break merges. */
function splitPersianLetters(chars: string[], p: Params): string[] {
  const out: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) out.push(...chunk(buf, p.arabicChunk));
    buf = [];
  };
  for (const ch of chars) {
    if (PERSIAN_LETTERS.test(ch)) {
      flush();
      out.push(ch);
    } else buf.push(ch);
  }
  flush();
  return out;
}

function splitHan(run: string, p: Params): Array<string | [string, number]> {
  const chars = Array.from(run);
  const out: Array<string | [string, number]> = [];
  for (let i = 0; i < chars.length; i++) {
    const pair = chars[i] + (chars[i + 1] ?? '');
    if (p.hanWords && chars[i + 1] && HAN_WORDS.has(pair)) {
      out.push(pair);
      i++;
      continue;
    }
    const n = COMMON_HAN.has(chars[i]) ? p.hanCommonTokens : p.hanRare;
    out.push(n > 1 ? [chars[i], n] : chars[i]);
  }
  return out;
}

const KANA_FALLBACK_WORDS = ['です', 'ます', 'した', 'して', 'ない'];

function splitKana(run: string, p: Params): string[] {
  const out: string[] = [];
  const words = p.kanaWords ? KANA_WORDS : KANA_FALLBACK_WORDS;
  let i = 0;
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) out.push(...chunk(buf, p.kanaChunk));
    buf = [];
  };
  while (i < run.length) {
    let matched: string | undefined;
    for (const w of words) {
      if (run.startsWith(w, i)) {
        matched = w;
        break;
      }
    }
    if (matched) {
      flush();
      out.push(matched);
      i += matched.length;
    } else {
      const cp = run.codePointAt(i)!;
      const ch = String.fromCodePoint(cp);
      buf.push(ch);
      i += ch.length;
    }
  }
  flush();
  return out;
}

function splitDigits(run: string, p: Params): string[] {
  const chars = Array.from(run);
  const ascii = RE.ascii.test(run);
  const group = ascii ? p.digitGroup : 1;
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += group) out.push(chars.slice(i, i + group).join(''));
  return out;
}

function splitPunct(run: string, p: Params): string[] {
  const chars = Array.from(run);
  if (!RE.ascii.test(run)) {
    // Non-ASCII punctuation (، ؟ 。 ， \u2014 \u2026) is one token per character.
    const out: string[] = [];
    let ascii: string[] = [];
    for (const ch of chars) {
      if (RE.ascii.test(ch)) ascii.push(ch);
      else {
        if (ascii.length) out.push(...chunk(ascii, p.punctChunk));
        ascii = [];
        out.push(ch);
      }
    }
    if (ascii.length) out.push(...chunk(ascii, p.punctChunk));
    return out;
  }
  return chunk(chars, p.punctChunk);
}

/** Uncovered symbols: split by UTF-8 bytes; pieces after the first are continuations. */
function bytePieces(text: string, script: Script, p: Params, tokens: number | null = null): Token[] {
  const bytes = utf8Length(text);
  const n = tokens ?? Math.max(1, Math.ceil(bytes / p.byteGroup));
  const out: Token[] = [];
  let left = bytes;
  for (let i = 0; i < n; i++) {
    const b = Math.ceil(left / (n - i));
    left -= b;
    out.push(i === 0 ? { text, bytes: b, script } : { text, bytes: b, script, cont: true });
  }
  return out;
}

function piecesToTokens(pieces: string[], script: Script, lead: string): Token[] {
  return pieces.map((t, i) => {
    const text = i === 0 ? lead + t : t;
    return { text, bytes: utf8Length(text), script: t === '\u200c' ? 'zwnj' : script };
  });
}

function runTokens(run: Run, p: Params): Token[] {
  const { script, text, lead } = run;
  switch (script) {
    case 'latin':
      return piecesToTokens(splitLatin(text, p), script, lead);
    case 'arabic':
      return piecesToTokens(splitArabic(text, p), script, lead);
    case 'han': {
      const out: Token[] = [];
      splitHan(text, p).forEach((piece, i) => {
        const prefix = i === 0 ? lead : '';
        if (typeof piece === 'string') out.push({ text: prefix + piece, bytes: utf8Length(prefix + piece), script });
        else out.push(...bytePieces(prefix + piece[0], script, p, piece[1]));
      });
      return out;
    }
    case 'kana':
      return piecesToTokens(splitKana(text, p), script, lead);
    case 'hangul':
      return piecesToTokens(chunk(Array.from(text), p.hangulChunk), script, lead);
    case 'cyrillic':
      return piecesToTokens(chunk(Array.from(text), p.cyrillicChunk), script, lead);
    case 'letter':
      return piecesToTokens(chunk(Array.from(text), p.letterChunk), script, lead);
    case 'digit':
      return piecesToTokens(splitDigits(text, p), script, lead);
    case 'punct':
      return piecesToTokens(splitPunct(text, p), script, lead);
    case 'space':
    case 'newline':
      return [{ text: lead + text, bytes: utf8Length(lead + text), script }];
    case 'zwnj':
      return [{ text: lead + text, bytes: utf8Length(lead + text), script }];
    case 'emoji':
    case 'other':
      return bytePieces(lead + text, script, p);
  }
}

function joinApostrophes(runs: Run[]): void {
  for (let i = 0; i < runs.length - 1; i++) {
    const r = runs[i];
    const next = runs[i + 1];
    if (r.script === 'punct' && (r.text === "'" || r.text === '\u2019') && !r.lead && next.script === 'latin' && !next.lead) {
      next.lead = r.text;
      runs.splice(i, 1);
    }
  }
}

let wordSegmenter: Intl.Segmenter | null = null;
export function countWords(text: string): number {
  if (!text) return 0;
  wordSegmenter ??= new Intl.Segmenter('und', { granularity: 'word' });
  let n = 0;
  for (const seg of wordSegmenter.segment(text)) if (seg.isWordLike) n++;
  return n;
}

export function tokenize(text: string, profile: Profile = 'o200k'): TokenStats {
  const p = PROFILE_PARAMS[profile];
  const runs = preTokenize(text);
  if (p.apostropheJoins) joinApostrophes(runs);
  const tokens = runs.flatMap((run) => runTokens(run, p));
  const chars = Array.from(text).length;
  const tokenCount = tokens.length;
  const charsPerToken = tokenCount ? chars / tokenCount : 0;
  return {
    tokens,
    tokenCount,
    chars,
    words: countWords(text),
    bytes: utf8Length(text),
    charsPerToken,
    inflation: tokenCount ? p.englishCharsPerToken / charsPerToken : 0,
    profile,
  };
}

/** Token count only (no token objects kept by callers). */
export function countTokens(text: string, profile: Profile = 'o200k'): number {
  return tokenize(text, profile).tokenCount;
}

/** Rebuilds the input from tokens (continuation pieces carry no new text). */
export function detokenize(tokens: readonly Token[]): string {
  return tokens.filter((t) => !t.cont).map((t) => t.text).join('');
}

/** Token tax: tokens of B relative to tokens of A (e.g. A = English, B = a translation). */
export function tokenTax(a: string, b: string, profile: Profile = 'o200k'): number {
  const ta = countTokens(a, profile);
  const tb = countTokens(b, profile);
  return ta === 0 ? 0 : tb / ta;
}

/* ---------- Cost model ---------- */

export interface Rate {
  /** USD per 1M input tokens. */
  input: number;
  /** USD per 1M cached input tokens (null → no discount; falls back to `input`). */
  cached: number | null;
  /** USD per 1M output tokens. */
  output: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  requestsPerDay: number;
  /** Share of input tokens served from the prompt cache, 0..1. */
  cacheHit: number;
}

export interface CostBreakdown {
  inputPerRequest: number;
  outputPerRequest: number;
  perRequest: number;
  daily: number;
  monthly: number;
  annual: number;
}

export const DAYS_PER_MONTH = 365 / 12;

export function estimateCost(rate: Rate, usage: Usage): CostBreakdown {
  const hit = Math.min(1, Math.max(0, usage.cacheHit));
  const cachedRate = rate.cached ?? rate.input;
  const effectiveInput = (1 - hit) * rate.input + hit * cachedRate;
  const inputPerRequest = (Math.max(0, usage.inputTokens) * effectiveInput) / 1e6;
  const outputPerRequest = (Math.max(0, usage.outputTokens) * rate.output) / 1e6;
  const perRequest = inputPerRequest + outputPerRequest;
  const daily = perRequest * Math.max(0, usage.requestsPerDay);
  return { inputPerRequest, outputPerRequest, perRequest, daily, monthly: daily * DAYS_PER_MONTH, annual: daily * 365 };
}
