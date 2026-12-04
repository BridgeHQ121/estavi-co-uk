---
title: 'Economia de tokens persa–inglês: por que a mesma frase custa mais'
description: 'Como tokenizadores de bytes dividem persa, árabe, chinês e inglês, por que o mesmo prompt pode exigir 2 a 3 vezes mais tokens e o efeito na fatura de um LLM.'
dek: 'Um modelo é cobrado por token, não por palavra. Este guia acompanha um prompt de suporte ao cliente por três famílias de tokenizadores e transforma a diferença em libras e dólares.'
---

Modelos de linguagem grandes nunca veem letras nem palavras. Eles veem **tokens**: IDs inteiros de um vocabulário fixo com talvez de 100.000 a 250.000 entradas. Toda requisição é cobrada por token, toda janela de contexto é medida em tokens e todo orçamento de latência cresce com o número de tokens gerados. Então, se a mesma instrução precisa de 71 tokens em inglês e 239 em persa, o produto em persa paga mais de três vezes o valor pelo mesmo significado e cabe menos de um terço do texto na mesma janela de contexto.

Este guia explica de onde vem essa diferença, qual é o tamanho dela em dez idiomas e quais alavancas realmente a reduzem.

## Dos bytes aos tokens

Os tokenizadores modernos são treinados com **byte-pair encoding** (BPE) ou com seu parente, o modelo unigram do SentencePiece. O treinamento parte de bytes UTF-8 brutos e funde repetidamente o par adjacente mais frequente em uma nova entrada do vocabulário. Depois de fusões suficientes, palavras comuns em inglês, como ` the` ou ` refund`, viram uma única entrada, enquanto cadeias raras continuam divididas em fragmentos menores, no pior caso uma entrada por byte.

Dois fatos decorrem diretamente desse projeto.

1. **Os bytes são o piso.** O UTF-8 guarda letras latinas em 1 byte, letras persas e árabes em 2 bytes e caracteres chineses ou japoneses em 3 bytes. Uma escrita mal coberta pelo vocabulário recorre a algo próximo de um token por byte, então pode custar mais tokens do que tem caracteres.
2. **A frequência nos dados de treinamento decide as fusões.** Um tokenizador treinado sobretudo em inglês aprende fusões longas em inglês e pouquíssimas em persa. Vocabulários mais novos, como a família o200k usada pelo GPT-4o, GPT-4.1 e o3, foram treinados com muito mais texto multilíngue e aprenderam fragmentos não ingleses bem mais longos.

Antes de qualquer fusão, um **pré-tokenizador** corta o texto em trechos que as fusões não podem cruzar: uma palavra com seu espaço inicial, uma sequência de dígitos, pontuação, espaços em branco. O estimador do [Comparador de Tokens e Custos](/pt/tools/token-cost/) segue as mesmas duas etapas, e é por isso que seus chips acompanham os limites das palavras.

## O que torna o persa especial

O persa é escrito em uma escrita árabe estendida, mas não é árabe, e vários de seus traços custam tokens em vocabulários centrados no inglês.

- **O zero-width non-joiner (ZWNJ, U+200C).** A tipografia persa correta separa partes de uma palavra sem espaço visível: `می‌شود` ("torna-se"), `کتاب‌ها` ("livros"). O ZWNJ é um caractere de 3 bytes. Vocabulários mais antigos, como o cl100k, nunca aprenderam fusões através dele, então o estimador mostra `می‌شود` como seis tokens no cl100k e dois no o200k.
- **Letras que o árabe não usa.** `پ`, `چ`, `ژ` e `گ` são frequentes em persa, mas raras em dados de treinamento dominados pelo árabe, e por isso quebram fusões. `پیچیدگی` ("complexidade") tem sete tokens no perfil cl100k e três no o200k.
- **Morfologia produtiva.** Prefixos e sufixos como `می`, `ها`, `های` e `ترین` se juntam a milhares de radicais. Um vocabulário que conhece apenas as formas completas das palavras frequentes precisa dividir todo o resto.
- **Dois conjuntos de dígitos.** O texto persa costuma usar dígitos persas (`۱۲۰`), que ocupam 2 bytes cada e raramente são fundidos, enquanto o inglês usa dígitos ASCII, fundidos em grupos de até três.

Nada disso é defeito do persa. É um registro do que o tokenizador viu no treinamento.

## Um prompt, dez idiomas

O comparador traz a mesma instrução curta de suporte ao cliente nos dez idiomas deste site. Os números abaixo vêm do estimador, não dos tokenizadores dos próprios fornecedores, e devem ser lidos com uma margem de cerca de ±10–15%.

| Idioma | Tokens o200k | vs inglês | Tokens cl100k | vs inglês |
| --- | ---: | ---: | ---: | ---: |
| Inglês | 71 | 1,00× | 71 | 1,00× |
| Chinês (simplificado) | 78 | 1,10× | 121 | 1,70× |
| Espanhol | 84 | 1,18× | 106 | 1,49× |
| Japonês | 88 | 1,24× | 165 | 2,32× |
| Português | 89 | 1,25× | 107 | 1,51× |
| Árabe | 90 | 1,27× | 189 | 2,66× |
| Alemão | 91 | 1,28× | 108 | 1,52× |
| Turco | 94 | 1,32× | 129 | 1,82× |
| Francês | 97 | 1,37× | 116 | 1,63× |
| Persa | 108 | 1,52× | 239 | 3,37× |

Dois padrões se destacam. Primeiro, a geração do tokenizador pesa mais do que o idioma: passar o persa de um vocabulário no estilo cl100k para um no estilo o200k reduz a contagem em mais da metade. Segundo, a diferença cresce com textos técnicos. O exemplo de especificação de arquitetura do comparador precisa de 100 tokens em inglês e 180 em persa com o o200k, mas 391 em persa com o cl100k, quase quatro vezes a contagem em inglês, porque o persa técnico mistura empréstimos raros, dígitos persas e muitos ZWNJs.

## Dos tokens ao dinheiro

O modelo de custo do comparador é deliberadamente uma aritmética simples:

```text
custo de entrada por requisição = tokens de entrada × preço de entrada / 1.000.000
custo de saída por requisição   = tokens de saída   × preço de saída   / 1.000.000
custo mensal                    = custo por requisição × requisições por dia × 365 / 12
```

Com cache de prompt, uma parte dos tokens de entrada é cobrada pela taxa menor de cache, em vez da taxa cheia de entrada.

Considere um assistente de suporte que envia o prompt acima 50.000 vezes por dia, olhando apenas o lado da entrada.

- Com um modelo a US$ 3 por milhão de tokens de entrada e um tokenizador no estilo cl100k, o inglês custa cerca de US$ 10,65 por dia, ou **US$ 324 por mês**. O persa custa cerca de US$ 35,85 por dia, ou **US$ 1.090 por mês**.
- Com um modelo a US$ 2 por milhão de tokens de entrada e um tokenizador no estilo o200k, o inglês custa cerca de **US$ 216 por mês** e o persa cerca de **US$ 329 por mês**.

O preço de tabela mais baixo não é o que fecha a maior parte da diferença. O que fecha é o tokenizador melhor. É por isso que o comparador estima os tokens por família de modelo, em vez de aplicar uma única contagem a todas as linhas.

Os tokens de saída costumam custar de quatro a cinco vezes mais que os de entrada, e um modelo que responde em persa também paga a taxa de tokens sobre tudo o que escreve. O comparador pode escalar o tamanho esperado da saída pela razão medida, para que isso não seja esquecido.

## Alavancas que realmente funcionam

**Meça com o seu próprio texto.** As razões dependem muito do domínio. Árabe jurídico, persa coloquial e código com comentários em chinês se comportam de maneiras muito diferentes. Cole prompts reais no comparador e depois confirme com as ferramentas de contagem de tokens do próprio fornecedor antes de fechar um orçamento.

**Mantenha as instruções fixas aptas a cache.** Um prompt de sistema longo e idêntico entre as requisições é o candidato ideal ao cache de prompt. Uma taxa de acerto de 90% em um prompt de 2.000 tokens reduz o custo de entrada dele em cerca de 80% na maioria dos provedores.

**Escolha a geração do tokenizador de propósito.** Se a maior parte do tráfego é em persa ou árabe, compare os modelos pelo custo por significado, e não pelo custo por token.

**Normalize, não mutile.** Misturar `ي` e `ك` árabes com `ی` e `ک` persas fragmenta o vocabulário sem nenhum benefício, então normalize para as formas persas. Não remova o ZWNJ para economizar tokens: ele faz parte da ortografia correta, e tirá-lo muda a leitura das palavras. Dígitos ASCII são razoáveis em campos estruturados, como números de pedido.

**Escreva as instruções no idioma que melhor atende os usuários.** Escrever o prompt de sistema em inglês e pedir respostas em persa economiza tokens de entrada, mas a taxa na saída continua, e alguns modelos seguem com mais fidelidade instruções no idioma nativo. Teste as duas opções.

## Os limites de uma estimativa

O comparador não embute os vocabulários dos fornecedores. Ele usa um conjunto de regras transparente, com cerca de 600 linhas de TypeScript, calibrado com textos paralelos e fixado por testes unitários. Isso o torna rápido, privado e explicável, mas ainda é uma estimativa. A Anthropic não publica seu tokenizador atual, então as linhas do Claude usam o perfil cl100k como uma aproximação conservadora. Use os números para comparar idiomas e modelos, e use os dados de cobrança do fornecedor para faturas.

O [Comparador de Tokens e Custos](/pt/tools/token-cost/) permite repetir cada número deste guia com o seu próprio texto.
