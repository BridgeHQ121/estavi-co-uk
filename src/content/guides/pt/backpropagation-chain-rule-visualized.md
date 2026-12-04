---
title: 'Retropropagação visualizada: a regra da cadeia, um nó de cada vez'
description: 'Passeio numérico pela diferenciação automática em modo reverso: um neurônio como grafo, cada derivada local, um passo de gradiente e o treino de uma rede.'
dek: 'A retropropagação é a regra da cadeia aplicada em uma ordem cuidadosa. Este guia calcula à mão cada gradiente de um neurônio e mostra por que as mesmas poucas linhas de código treinam qualquer rede.'
---

Toda rede neural moderna aprende da mesma forma. Ela calcula um número que mede o quanto está errada, a **perda**, e então pergunta, para cada parâmetro: "se eu mexesse um pouquinho em você, quanto a perda mudaria?" Essa grandeza é o **gradiente**. A descida do gradiente move cada parâmetro um pequeno passo contra o seu gradiente e repete.

A retropropagação é simplesmente um modo eficiente de calcular todos esses gradientes de uma vez. Não é uma regra de aprendizado especial; é a regra da cadeia do cálculo, aplicada a um grafo em ordem reversa. O [Laboratório de Autograd para Redes Neurais](/pt/tools/neural-autograd/) mostra cada passo ao vivo. Este guia faz o mesmo cálculo no papel.

## Um neurônio como grafo

Pegue um neurônio com duas entradas, dois pesos e um viés, seguido de uma ativação `tanh`. Para torná-lo treinável, compare sua saída com um alvo `y*` usando o erro quadrático.

```text
n    = x1·w1 + x2·w2 + b
o    = tanh(n)
loss = (o − y*)²
```

Escrito como um **grafo computacional**, cada resultado intermediário vira um nó: `x1·w1`, `x2·w2`, a soma deles, `n`, `o`, a diferença `o − y*` e, por fim, a perda. Cada nó lembra quais nós o produziram e qual era a operação. Essa é toda a informação de que a retropropagação precisa.

## A passagem direta

Use os mesmos valores iniciais do laboratório: `x1 = 2`, `x2 = 0`, `w1 = −3`, `w2 = 1`, `b = 6.8814` e alvo `y* = 1`.

| Nó | Expressão | Valor |
| --- | --- | ---: |
| `x1·w1` | 2 × −3 | −6,0000 |
| `x2·w2` | 0 × 1 | 0,0000 |
| `n` | −6 + 0 + 6,8814 | 0,8814 |
| `o` | tanh(0,8814) | 0,7071 |
| `o − y*` | 0,7071 − 1 | −0,2929 |
| `loss` | (−0,2929)² | 0,0858 |

A passagem direta é uma avaliação comum, das entradas até a saída.

## Derivadas locais

A retropropagação precisa de um pequeno fato por operação: como a saída muda quando cada entrada muda, mantendo as outras fixas. Essas **derivadas locais** são minúsculas e nunca mudam.

| Operação | Saída | Derivada local em relação a cada entrada |
| --- | --- | --- |
| adição | a + b | 1 e 1 |
| multiplicação | a · b | b e a |
| potência | aᵏ | k · aᵏ⁻¹ |
| tanh | tanh(a) | 1 − tanh(a)² |
| sigmoid | σ(a) | σ(a) · (1 − σ(a)) |
| ReLU | max(0, a) | 1 se a > 0, senão 0 |

A **regra da cadeia** diz que o gradiente da perda em relação a um nó é igual ao gradiente que chega de cima multiplicado pela derivada local. Se vários caminhos levam de um nó até a perda, as contribuições se somam.

## A passagem reversa

Comece pelo topo. O gradiente da perda em relação a ela mesma é 1. Depois percorra o grafo em ordem reversa.

1. **Quadrado.** `loss = d²` com `d = o − y*`, então `∂loss/∂d = 2d = 2 × −0,2929 = −0,5858`.
2. **Subtração.** `d = o − y*`, derivada local 1, então `∂loss/∂o = −0,5858`.
3. **tanh.** Derivada local `1 − o² = 1 − 0,5 = 0,5`, então `∂loss/∂n = −0,5858 × 0,5 = −0,2929`.
4. **Soma.** A adição repassa o gradiente sem alteração: `∂loss/∂b = −0,2929`, e os dois produtos recebem −0,2929.
5. **Produtos.** Para `x1·w1`, a derivada local em relação a `w1` é `x1`, então `∂loss/∂w1 = 2 × −0,2929 = −0,5858`. Em relação a `x1` é `w1`, então `∂loss/∂x1 = −3 × −0,2929 = 0,8787`.
6. **A segunda entrada.** `∂loss/∂w2 = x2 × −0,2929 = 0`. Como `x2` é zero, `w2` não tem influência sobre a perda neste momento, e o seu gradiente diz exatamente isso.

Cada gradiente custou uma multiplicação. Esse é todo o truque.

## Um passo de gradiente

A descida do gradiente atualiza cada parâmetro como `p ← p − η · ∂loss/∂p`, em que `η` é a taxa de aprendizado. Com `η = 0.1`:

```text
w1 ← −3.0000 − 0.1 × (−0.5858) = −2.9414
b  ←  6.8814 − 0.1 × (−0.2929) =  6.9107
w2 ←  1.0000 − 0.1 × 0         =  1.0000
```

Rode a passagem direta de novo e a perda cai de 0,0858 para 0,0515. Aperte **1 passo de gradiente** no laboratório e você verá exatamente esses números.

## Por que a ordem reversa é eficiente

Uma rede pode ter milhões de parâmetros, mas só uma perda. A diferenciação em modo reverso calcula o gradiente dessa única saída em relação a todas as entradas em uma só varredura reversa, a um custo próximo ao de mais uma passagem direta. A diferenciação em modo direto precisaria de uma varredura por parâmetro. Essa assimetria é o motivo de o modo reverso, sob o nome de retropropagação, ser o padrão em redes neurais.

Para percorrer o grafo com segurança, o motor primeiro ordena os nós **topologicamente**, de modo que cada nó seja processado só depois de todos os nós que dependem dele. O motor do laboratório faz isso de forma iterativa, e não recursiva, então consegue lidar com grafos de dezenas de milhares de nós sem estourar a pilha de chamadas.

## O bug que todo mundo escreve uma vez

Se um valor é usado duas vezes, por exemplo `a · a`, dois caminhos distintos levam de volta a `a`, e o gradiente dele deve ser a **soma** das duas contribuições. Um motor que atribui gradientes com `=` em vez de acumulá-los com `+=` erra isso em silêncio. Os testes unitários deste projeto incluem exatamente esse caso. Como os gradientes se acumulam, também é preciso zerá-los antes de cada nova passagem reversa.

## De um neurônio a uma rede

Um perceptron multicamadas são muitos neurônios organizados em camadas, e o grafo dele é apenas maior. O mesmo motor, sem nenhuma regra nova, treina as redes do playground 2D do laboratório.

- **XOR** não pode ser separado por uma única reta, então uma rede sem camada oculta não consegue aprendê-lo. Com uma pequena camada oculta, ela curva a fronteira de decisão até a forma certa em algumas centenas de passos.
- **tanh versus ReLU.** A ReLU é barata e não satura para entradas positivas, mas uma unidade ReLU cuja entrada é sempre negativa recebe gradiente zero e para de aprender. A tanh é mais suave em redes minúsculas.
- **Taxa de aprendizado.** Pequena demais e a perda desce devagarinho; grande demais e ela oscila ou diverge. Mexa no controle deslizante durante o treinamento e o gráfico de perda mostra os dois modos de falha.

O diagrama da rede desenha cada peso como uma linha cuja espessura é a magnitude e cuja cor é o sinal, para que você veja a estrutura se formar conforme a perda cai.

## Conferindo os gradientes

Gradientes analíticos podem estar errados de formas sutis, então o motor se confere com **diferenças finitas centrais**:

```text
∂f/∂x ≈ (f(x + h) − f(x − h)) / 2h,   com h = 0.000001
```

O erro da aproximação diminui com `h²`, então ela é precisa o bastante para pegar quase qualquer erro. O laboratório mostra ao vivo a maior diferença entre os gradientes analíticos e numéricos, e os testes unitários exigem concordância dentro de 1e−5 para cada operação, cada ativação e redes de até duas camadas ocultas de oito neurônios.

## Créditos

O motor segue o projeto do micrograd de Andrej Karpathy, publicado sob a licença MIT: uma classe escalar `Value`, uma closure por operação e uma ordenação topológica. Esta versão é escrita em TypeScript e acrescenta sigmoid e ReLU, uma ordenação iterativa, um gerador de números aleatórios com semente e testes de diferenças finitas.

Abra o [Laboratório de Autograd para Redes Neurais](/pt/tools/neural-autograd/) e aperte o botão de passo algumas vezes. Ver os gradientes mudarem é a forma mais rápida de fazer a regra da cadeia parecer óbvia.
