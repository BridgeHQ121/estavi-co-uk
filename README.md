# Estavi Workshop (`estavi.co.uk`)

Open-source, browser-only interactive instruments for AI and systems engineering — built and maintained in London by [Sina Estavi](https://sinaestavi.com/) under the MIT licence.

**Live hosted tools:** [https://sinaestavi.com/lab/tools/](https://sinaestavi.com/lab/tools/) (`estavi.co.uk` redirects 1:1 via HTTP `301` into the unified `sinaestavi.com/lab/` studio while all tool engines remain MIT open source here).

## Instruments

1. **FIG. 01 — Multilingual AI Token & Cost Comparator** (`/tools/token-cost/`)
   - Pure TypeScript engine: [`src/lib/engines/tokenizer.ts`](src/lib/engines/tokenizer.ts)
   - Side-by-side comparison across `o200k`, `cl100k`, and `SentencePiece` profiles, exposing UTF-8 byte accounting, Persian ZWNJ (`U+200C`) token inflation, CJK density, and editable multi-vendor USD/GBP cost modelling.
2. **FIG. 02 — Neural Network Autograd Lab** (`/tools/neural-autograd/`)
   - Pure TypeScript engine: [`src/lib/engines/autograd.ts`](src/lib/engines/autograd.ts) (inspired by Andrej Karpathy's `micrograd`, MIT)
   - Step-by-step scalar computational graph with analytic vs central finite-difference gradient verification, plus an interactive 2D MLP decision-boundary trainer (XOR, circles, moons, spiral).
3. **FIG. 03 — SHA-256 Merkle Tree & Inclusion Proof Verifier** (`/tools/merkle-verifier/`)
   - Pure TypeScript engine: [`src/lib/engines/merkle.ts`](src/lib/engines/merkle.ts)
   - Real Web Crypto SHA-256 trees with RFC 6962 domain separation (`0x00` leaves / `0x01` inner nodes), live baseline seal & tamper propagation lab, and an independent JSON inclusion proof verifier.
4. **FIG. 06 — JSON Schema & Structured Output ABI Validator** (`/tools/schema-validator/`)
   - Pure TypeScript engine: [`src/lib/engines/schema-validator.ts`](src/lib/engines/schema-validator.ts) (browser-pure parity with [`SinaEstavi/model-abi-diff`](https://github.com/SinaEstavi/model-abi-diff))
   - Static compatibility scanner for standalone JSON Schemas, MCP `tools/list` manifests, and provider request configs across OpenAI (Responses / Chat Completions strict), Anthropic (`output_config.format` / strict tools), and Google Gemini (Interactions `2026-05-20` / legacy `generateContent`), flagging HTTP 400 rejections, silent keyword stripping, and recursion/grammar complexity limits.

## Multilingual & Accessibility Architecture

- **10 full language editions** (English primary at `/`, plus Persian `fa`, Arabic `ar`, Spanish `es`, French `fr`, German `de`, Turkish `tr`, Portuguese `pt`, Simplified Chinese `zh`, and Japanese `ja`), including RTL logical CSS and Gregorian dates (`-u-ca-gregory`) across all locales.
- **Zero backend, zero sign-up:** Static Astro 5 bundle served behind a strict Cloudflare Worker (`worker/index.ts`) enforcing hash-pinned CSP (`no unsafe-inline`, `no unsafe-eval`), HSTS preload, `X-Frame-Options: DENY`, and UK PECR opt-in analytics gating.

## Local Development & Verification

```bash
npm ci
npm run dev          # Local Astro dev server
npm run check:locales
npm run test:all     # Build, typecheck, unit tests, SEO/GEO audit, Playwright + WCAG 2.2 AA + interactive E2E
```

## Contributing a New Instrument

See the live roadmap at [https://estavi.co.uk/roadmap/](https://estavi.co.uk/roadmap/). New tools ship with:
1. A pure, dependency-free TypeScript engine in `src/lib/engines/`.
2. Unit tests in `tests/` checked against independent references (finite differences, published RFC vectors, or reference calibrations).
3. Registry metadata in `src/lib/tools-registry.ts` and localized copy across all 10 dictionaries in `src/lib/i18n/`.
4. Passing `npm run check:locales` and `npm run test:all`.

## Licence

MIT — see [`LICENSE`](LICENSE).
