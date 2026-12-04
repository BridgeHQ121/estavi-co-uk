---
title: 'Retropropagación, visualizada: la regla de la cadena nodo a nodo'
description: 'Recorrido numérico de la diferenciación automática en modo inverso: una neurona como grafo, cada derivada local, un paso de gradiente y cómo entrena una red.'
dek: 'La retropropagación es la regla de la cadena aplicada en un orden cuidadoso. Esta guía calcula a mano cada gradiente de una neurona y muestra por qué las mismas pocas líneas de código pueden entrenar cualquier red.'
---

Toda red neuronal moderna aprende de la misma manera. Calcula un número que mide cuánto se equivoca, la **pérdida**, y luego pregunta, para cada parámetro: «si te moviera un poco, ¿cuánto cambiaría la pérdida?». Esa cantidad es el **gradiente**. El descenso de gradiente mueve cada parámetro un paso pequeño en contra de su gradiente, y repite.

La retropropagación es, sencillamente, una forma eficiente de calcular todos esos gradientes a la vez. No es una regla de aprendizaje especial; es la regla de la cadena del cálculo, aplicada a un grafo en orden inverso. El [Laboratorio de autograd para redes neuronales](/es/tools/neural-autograd/) muestra cada paso en vivo. Esta guía hace el mismo cálculo sobre el papel.

## Una neurona como grafo

Toma una neurona con dos entradas, dos pesos y un sesgo, seguida de una activación `tanh`. Para poder entrenarla, compara su salida con un objetivo `y*` mediante el error cuadrático.

```text
n    = x1·w1 + x2·w2 + b
o    = tanh(n)
loss = (o − y*)²
```

Escrito como **grafo computacional**, cada resultado intermedio se convierte en un nodo: `x1·w1`, `x2·w2`, su suma, `n`, `o`, la diferencia `o − y*` y, por último, la pérdida. Cada nodo recuerda qué nodos lo produjeron y qué operación era. Esa es toda la información que necesita la retropropagación.

## El paso hacia delante

Usa los mismos valores iniciales que el laboratorio: `x1 = 2`, `x2 = 0`, `w1 = −3`, `w2 = 1`, `b = 6.8814` y objetivo `y* = 1`.

| Nodo | Expresión | Valor |
| --- | --- | ---: |
| `x1·w1` | 2 × −3 | −6,0000 |
| `x2·w2` | 0 × 1 | 0,0000 |
| `n` | −6 + 0 + 6,8814 | 0,8814 |
| `o` | tanh(0,8814) | 0,7071 |
| `o − y*` | 0,7071 − 1 | −0,2929 |
| `loss` | (−0,2929)² | 0,0858 |

El paso hacia delante es una evaluación normal, de las entradas a la salida.

## Derivadas locales

La retropropagación necesita un pequeño dato por operación: cómo cambia su salida cuando cambia cada entrada, manteniendo fijas las demás. Estas **derivadas locales** son diminutas y nunca cambian.

| Operación | Salida | Derivada local respecto a cada entrada |
| --- | --- | --- |
| suma | a + b | 1 y 1 |
| multiplicación | a · b | b y a |
| potencia | aᵏ | k · aᵏ⁻¹ |
| tanh | tanh(a) | 1 − tanh(a)² |
| sigmoid | σ(a) | σ(a) · (1 − σ(a)) |
| ReLU | max(0, a) | 1 si a > 0, y 0 en otro caso |

La **regla de la cadena** dice que el gradiente de la pérdida respecto a un nodo es igual al gradiente que llega desde arriba, multiplicado por la derivada local. Si varios caminos llevan de un nodo a la pérdida, las contribuciones se suman.

## El paso hacia atrás

Empieza por arriba. El gradiente de la pérdida respecto a sí misma es 1. Después recorre el grafo en orden inverso.

1. **Cuadrado.** `loss = d²` con `d = o − y*`, así que `∂loss/∂d = 2d = 2 × −0,2929 = −0,5858`.
2. **Resta.** `d = o − y*`, derivada local 1, así que `∂loss/∂o = −0,5858`.
3. **tanh.** Derivada local `1 − o² = 1 − 0,5 = 0,5`, así que `∂loss/∂n = −0,5858 × 0,5 = −0,2929`.
4. **Suma.** La suma transmite el gradiente sin cambios: `∂loss/∂b = −0,2929`, y ambos productos reciben −0,2929.
5. **Productos.** En `x1·w1`, la derivada local respecto a `w1` es `x1`, así que `∂loss/∂w1 = 2 × −0,2929 = −0,5858`. Respecto a `x1` es `w1`, así que `∂loss/∂x1 = −3 × −0,2929 = 0,8787`.
6. **La segunda entrada.** `∂loss/∂w2 = x2 × −0,2929 = 0`. Como `x2` es cero, `w2` no influye ahora en la pérdida, y su gradiente lo dice exactamente.

Cada gradiente costó una multiplicación. Ese es todo el truco.

## Un paso de gradiente

El descenso de gradiente actualiza cada parámetro como `p ← p − η · ∂loss/∂p`, donde `η` es la tasa de aprendizaje. Con `η = 0.1`:

```text
w1 ← −3.0000 − 0.1 × (−0.5858) = −2.9414
b  ←  6.8814 − 0.1 × (−0.2929) =  6.9107
w2 ←  1.0000 − 0.1 × 0         =  1.0000
```

Ejecuta de nuevo el paso hacia delante y la pérdida baja de 0,0858 a 0,0515. Pulsa **1 paso de gradiente** en el laboratorio y verás exactamente estos números.

## Por qué el orden inverso es eficiente

Una red puede tener millones de parámetros, pero una sola pérdida. La diferenciación en modo inverso calcula el gradiente de esa única salida respecto a cada entrada en un solo barrido hacia atrás, con un coste cercano a un paso hacia delante adicional. La diferenciación en modo directo necesitaría un barrido por parámetro. Esa asimetría es la razón de que el modo inverso, con el nombre de retropropagación, sea la opción por defecto en las redes neuronales.

Para recorrer el grafo con seguridad, el motor ordena primero los nodos **topológicamente**, de modo que cada nodo se procese solo después de todos los nodos que dependen de él. El motor del laboratorio lo hace de forma iterativa y no recursiva, así que puede manejar grafos con decenas de miles de nodos sin desbordar la pila de llamadas.

## El error que todos cometen una vez

Si un valor se usa dos veces, por ejemplo `a · a`, dos caminos distintos llevan de vuelta a `a`, y su gradiente debe ser la **suma** de ambas contribuciones. Un motor que asigna los gradientes con `=` en lugar de acumularlos con `+=` falla en silencio en este caso. Las pruebas unitarias de este proyecto incluyen justo ese caso. Y, como los gradientes se acumulan, también hay que ponerlos a cero antes de cada nuevo paso hacia atrás.

## De una neurona a una red

Un perceptrón multicapa son muchas neuronas organizadas en capas, y su grafo es simplemente más grande. El mismo motor, sin reglas nuevas, entrena las redes del área 2D del laboratorio.

- **XOR** no se puede separar con una sola línea recta, así que una red sin capa oculta no puede aprenderlo. Con una capa oculta pequeña, curva la frontera de decisión hasta darle la forma correcta en unos cientos de pasos.
- **tanh frente a ReLU.** ReLU es barata y no se satura con entradas positivas, pero una unidad ReLU cuya entrada es siempre negativa recibe gradiente cero y deja de aprender. tanh es más suave en redes diminutas.
- **Tasa de aprendizaje.** Si es demasiado pequeña, la pérdida baja con lentitud; si es demasiado grande, oscila o diverge. Mueve el control deslizante durante el entrenamiento y el gráfico de pérdida muestra ambos fallos.

El diagrama de la red dibuja cada peso como una línea cuyo grosor es la magnitud y cuyo color es el signo, de modo que puedes ver cómo se forma la estructura mientras baja la pérdida.

## Comprobar los gradientes

Los gradientes analíticos pueden ser erróneos de formas sutiles, así que el motor se comprueba a sí mismo con **diferencias finitas centrales**:

```text
∂f/∂x ≈ (f(x + h) − f(x − h)) / 2h,   with h = 0.000001
```

El error de aproximación se reduce con `h²`, de modo que es lo bastante preciso para detectar casi cualquier fallo. El laboratorio muestra en vivo la mayor diferencia entre los gradientes analíticos y los numéricos, y las pruebas unitarias exigen una coincidencia de 1e−5 para cada operación, cada activación y redes de hasta dos capas ocultas de ocho neuronas.

## Créditos

El motor sigue el diseño de micrograd, de Andrej Karpathy, publicado bajo la licencia MIT: una clase escalar `Value`, una clausura por operación y una ordenación topológica. Esta versión está escrita en TypeScript y añade sigmoid y ReLU, una ordenación iterativa, un generador de números aleatorios con semilla y pruebas de diferencias finitas.

Abre el [Laboratorio de autograd para redes neuronales](/es/tools/neural-autograd/) y pulsa varias veces el botón de paso. Ver cómo cambian los gradientes es la forma más rápida de que la regla de la cadena te parezca obvia.
