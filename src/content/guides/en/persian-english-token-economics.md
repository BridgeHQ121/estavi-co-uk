---
title: 'Persian–English token economics: why the same sentence costs more in some languages'
description: 'How byte-level tokenizers split Persian, Arabic, Chinese and English text, why the same prompt can need two to three times the tokens, and what that does to an LLM bill.'
dek: 'A model is billed per token, not per word. This guide follows one customer-support prompt through three tokenizer families and turns the difference into pounds and dollars.'
---

Large language models never see letters or words. They see **tokens**: integer IDs from a fixed vocabulary of perhaps 100,000 to 250,000 entries. Every request is billed per token, every context window is measured in tokens, and every latency budget grows with the number of tokens generated. So if the same instruction needs 71 tokens in English and 239 in Persian, the Persian product pays more than three times as much for the same meaning, and fits less than a third as much text into the same context window.

This guide explains where that gap comes from, how large it is for ten languages, and which levers actually reduce it.

## From bytes to tokens

Modern tokenizers are trained with **byte-pair encoding** (BPE) or its relative, the unigram SentencePiece model. Training starts from raw UTF-8 bytes and repeatedly merges the most frequent adjacent pair into a new vocabulary entry. After enough merges, common English words such as ` the` or ` refund` become a single entry, while rare strings remain split into smaller pieces, in the worst case one entry per byte.

Two facts follow directly from that design.

1. **Bytes are the floor.** UTF-8 stores Latin letters in 1 byte, Persian and Arabic letters in 2 bytes, and Chinese or Japanese characters in 3 bytes. A script that the vocabulary covers poorly falls back towards one token per byte, so it can cost more tokens than it has characters.
2. **Frequency in the training data decides the merges.** A tokenizer trained mostly on English learns long English merges and very few Persian ones. Newer vocabularies, such as the o200k family used by GPT-4o, GPT-4.1 and o3, were trained on far more multilingual text and learned much longer non-English pieces.

Before any merging happens, a **pre-tokenizer** cuts the text into runs that merges may not cross: a word with its leading space, a run of digits, punctuation, whitespace. The estimator in the [Token & Cost Comparator](/tools/token-cost/) follows the same two stages, which is why its chips line up with word boundaries.

## What makes Persian special

Persian is written in an extended Arabic script, but it is not Arabic, and several of its features cost tokens in English-centric vocabularies.

- **The zero-width non-joiner (ZWNJ, U+200C).** Correct Persian typography separates parts of a word without a visible space: `می‌شود` ("becomes"), `کتاب‌ها` ("books"). The ZWNJ is a 3-byte character. Older vocabularies such as cl100k never learned merges across it, so the estimator shows `می‌شود` as six tokens in cl100k and two in o200k.
- **Letters that Arabic does not use.** `پ`, `چ`, `ژ` and `گ` are frequent in Persian but rare in Arabic-heavy training data, so they break merges. `پیچیدگی` ("complexity") is seven tokens in the cl100k profile and three in o200k.
- **Productive morphology.** Prefixes and suffixes such as `می`, `ها`, `های` and `ترین` attach to thousands of stems. A vocabulary that only knows the whole forms of frequent words has to split everything else.
- **Two sets of digits.** Persian text often uses Persian digits (`۱۲۰`), which take 2 bytes each and are rarely merged, where English uses ASCII digits that are merged in groups of up to three.

None of this is a flaw in Persian. It is a record of what the tokenizer was trained on.

## One prompt, ten languages

The comparator ships with the same short customer-support instruction in all ten languages of this site. The numbers below are from the estimator, not from the vendors' own tokenizers, and should be read with a margin of roughly ±10–15%.

| Language | o200k tokens | vs English | cl100k tokens | vs English |
| --- | ---: | ---: | ---: | ---: |
| English | 71 | 1.00× | 71 | 1.00× |
| Chinese (Simplified) | 78 | 1.10× | 121 | 1.70× |
| Spanish | 84 | 1.18× | 106 | 1.49× |
| Japanese | 88 | 1.24× | 165 | 2.32× |
| Portuguese | 89 | 1.25× | 107 | 1.51× |
| Arabic | 90 | 1.27× | 189 | 2.66× |
| German | 91 | 1.28× | 108 | 1.52× |
| Turkish | 94 | 1.32× | 129 | 1.82× |
| French | 97 | 1.37× | 116 | 1.63× |
| Persian | 108 | 1.52× | 239 | 3.37× |

Two patterns stand out. First, the tokenizer generation matters more than the language: moving Persian from a cl100k-style vocabulary to an o200k-style one cuts the count by more than half. Second, the gap grows with technical text. The comparator's architecture-spec sample needs 100 tokens in English and 180 in Persian with o200k, but 391 in Persian with cl100k, almost four times the English count, because technical Persian mixes rare loanwords, Persian digits and many ZWNJs.

## From tokens to money

The cost model in the comparator is deliberately plain arithmetic:

```text
input cost per request  = input tokens  × input price  / 1,000,000
output cost per request = output tokens × output price / 1,000,000
monthly cost            = cost per request × requests per day × 365 / 12
```

With prompt caching, a share of the input tokens is billed at the lower cached rate instead of the full input rate.

Take a support assistant that sends the prompt above 50,000 times a day, and look only at the input side.

- With a model priced at $3 per million input tokens and a cl100k-style tokenizer, English costs about $10.65 a day, or **$324 a month**. Persian costs about $35.85 a day, or **$1,090 a month**.
- With a model priced at $2 per million input tokens and an o200k-style tokenizer, English costs about **$216 a month** and Persian about **$329 a month**.

The cheaper list price is not what closes most of the gap. The better tokenizer does. That is why the comparator estimates tokens per model family instead of applying one count to every row.

Output tokens usually cost four to five times more than input tokens, and a model answering in Persian also pays the token tax on everything it writes. The comparator can scale the expected output length by the measured ratio so that this is not forgotten.

## Levers that actually work

**Measure with your own text.** Ratios depend heavily on domain. Legal Arabic, chatty Persian and code with Chinese comments behave very differently. Paste real prompts into the comparator, then confirm with the vendor's own token-counting tools before committing a budget.

**Keep fixed instructions cacheable.** A long system prompt that is identical across requests is the ideal candidate for prompt caching. A 90% cache hit rate on a 2,000-token prompt cuts its input cost by roughly 80% on most providers.

**Choose the tokenizer generation deliberately.** If most traffic is Persian or Arabic, compare models on cost per meaning rather than cost per token.

**Normalise, do not mutilate.** Mixing Arabic `ي` and `ك` with Persian `ی` and `ک` fragments the vocabulary for no benefit, so normalise to the Persian forms. Do not strip the ZWNJ to save tokens: it is part of correct spelling, and removing it changes how words read. ASCII digits are reasonable in structured fields such as order numbers.

**Write instructions in the language that serves users best.** Writing the system prompt in English and asking for answers in Persian saves input tokens, but the output tax remains, and some models follow native-language instructions more faithfully. Test both.

## The limits of an estimate

The comparator does not ship the vendors' vocabularies. It uses a transparent rule set, roughly 600 lines of TypeScript, calibrated against parallel texts and locked by unit tests. That makes it fast, private and explainable, but it is still an estimate. Anthropic does not publish its current tokenizer, so Claude rows use the cl100k profile as a conservative proxy. Use the numbers to compare languages and models, and use the vendor's billing data for invoices.

The [Token & Cost Comparator](/tools/token-cost/) lets you repeat every number in this guide with your own text.
