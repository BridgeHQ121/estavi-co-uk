/**
 * Brand-safety list, checked by scripts/check-locales.ts (sources) and scripts/verify-seo.mjs
 * (built HTML, feeds, llms files). The site explains engineering; it never promotes digital
 * currencies or trading, never carries "made with AI" badges and never lists excluded model vendors.
 *
 * `crypto` is matched only on its own, so "cryptographic", "Web Crypto API" and "crypto.subtle"
 * (the browser API the Merkle instrument uses) stay allowed.
 */
export const BANNED_PATTERNS: ReadonlyArray<readonly [label: string, pattern: RegExp]> = [
  ['crypto', /\bcrypto(?!\s*(?:api|\.subtle|graph))s?\b/i],
  ['cryptocurrency', /cryptocurrenc/i],
  ['bitcoin', /bitcoin/i],
  ['blockchain', /block\s?chain/i],
  ['ethereum', /ethereum/i],
  ['nft', /\bnfts?\b/i],
  ['web3', /\bweb3\b/i],
  ['defi', /\bdefi\b/i],
  ['altcoin', /altcoin/i],
  ['memecoin', /meme\s?coin/i],
  ['dogecoin', /dogecoin/i],
  ['solana', /\bsolana\b/i],
  ['airdrop', /\bair\s?drops?\b/i],
  ['to the moon', /to the moon/i],
  ['made with AI', /\b(?:made|built|powered|created|generated|written)\s+(?:with|by)\s+(?:an\s+)?AI\b/i],
  ['deepseek', /deep\s?seek/i],
  ['kimi', /\bkimi\b/i],
  ['glm', /\bglm\b/i],
  ['criptomoneda', /criptomoned|criptomoeda|criptovalut|cryptomonnaie|kryptowährung|kripto\s?para/i],
  ['ارز دیجیتال', /ارز\s?(?:\u200C)?دیجیتال|رمزارز|رمز\s?ارز|عملة\s?مشفرة|عملات\s?مشفرة|العملات\s?الرقمية|بیت\s?کوین|بيتكوين|بلاک\s?چین|بلوك\s?تشين|سلسلة\s?الكتل/u],
  ['加密货币', /加密货币|加密貨幣|比特币|区块链|區塊鏈|暗号資産|仮想通貨|ビットコイン|ブロックチェーン/u],
];

export function findBannedTerms(text: string): string[] {
  return BANNED_PATTERNS.filter(([, re]) => re.test(text)).map(([label]) => label);
}
