---
title: 'Economía de tokens persa–inglés: por qué la misma frase cuesta más'
description: 'Cómo dividen los tokenizadores el persa, el árabe, el chino y el inglés, por qué un mismo prompt puede necesitar dos o tres veces más tokens y qué supone en la factura.'
dek: 'Un modelo se factura por token, no por palabra. Esta guía sigue un prompt de atención al cliente por tres familias de tokenizadores y convierte la diferencia en libras y dólares.'
---

Los grandes modelos de lenguaje nunca ven letras ni palabras. Ven **tokens**: identificadores enteros de un vocabulario fijo de entre 100 000 y 250 000 entradas, más o menos. Cada petición se factura por token, cada ventana de contexto se mide en tokens y cada presupuesto de latencia crece con el número de tokens generados. Así que, si la misma instrucción necesita 71 tokens en inglés y 239 en persa, el producto en persa paga más de tres veces por el mismo significado y cabe menos de un tercio de texto en la misma ventana de contexto.

Esta guía explica de dónde sale esa diferencia, qué tamaño tiene en diez idiomas y qué palancas la reducen de verdad.

## De bytes a tokens

Los tokenizadores modernos se entrenan con **codificación por pares de bytes** (BPE) o con su pariente, el modelo unigram de SentencePiece. El entrenamiento parte de bytes UTF-8 en bruto y fusiona de forma repetida el par adyacente más frecuente en una nueva entrada del vocabulario. Tras suficientes fusiones, las palabras inglesas comunes, como ` the` o ` refund`, se convierten en una sola entrada, mientras que las cadenas raras quedan divididas en fragmentos más pequeños, en el peor caso una entrada por byte.

De ese diseño se derivan directamente dos hechos.

1. **Los bytes son el suelo.** UTF-8 guarda las letras latinas en 1 byte, las letras persas y árabes en 2 bytes y los caracteres chinos o japoneses en 3 bytes. Una escritura que el vocabulario cubre mal se acerca a un token por byte, de modo que puede costar más tokens que caracteres tiene.
2. **La frecuencia en los datos de entrenamiento decide las fusiones.** Un tokenizador entrenado sobre todo con inglés aprende fusiones largas en inglés y muy pocas en persa. Los vocabularios más recientes, como la familia o200k que usan GPT-4o, GPT-4.1 y o3, se entrenaron con mucho más texto multilingüe y aprendieron fragmentos no ingleses mucho más largos.

Antes de que se haga ninguna fusión, un **pretokenizador** corta el texto en tramos que las fusiones no pueden cruzar: una palabra con su espacio inicial, una serie de dígitos, signos de puntuación, espacios en blanco. El estimador del [Comparador de tokens y costes](/es/tools/token-cost/) sigue las mismas dos etapas, y por eso sus fichas coinciden con los límites de las palabras.

## Qué hace especial al persa

El persa se escribe con una escritura árabe ampliada, pero no es árabe, y varios de sus rasgos cuestan tokens en vocabularios centrados en el inglés.

- **El conector de ancho cero (ZWNJ, U+200C).** La tipografía persa correcta separa partes de una palabra sin espacio visible: `می‌شود` («se vuelve»), `کتاب‌ها` («libros»). El ZWNJ es un carácter de 3 bytes. Los vocabularios más antiguos, como cl100k, nunca aprendieron fusiones que lo crucen, así que el estimador muestra `می‌شود` como seis tokens en cl100k y dos en o200k.
- **Letras que el árabe no usa.** `پ`, `چ`, `ژ` y `گ` son frecuentes en persa, pero raras en datos de entrenamiento con predominio del árabe, así que rompen las fusiones. `پیچیدگی` («complejidad») son siete tokens en el perfil cl100k y tres en o200k.
- **Morfología productiva.** Prefijos y sufijos como `می`, `ها`, `های` y `ترین` se unen a miles de raíces. Un vocabulario que solo conoce las formas completas de las palabras frecuentes tiene que dividir todo lo demás.
- **Dos juegos de dígitos.** El texto persa suele usar dígitos persas (`۱۲۰`), que ocupan 2 bytes cada uno y rara vez se fusionan, mientras que el inglés usa dígitos ASCII, que se fusionan en grupos de hasta tres.

Nada de esto es un defecto del persa. Es un reflejo de con qué se entrenó el tokenizador.

## Un prompt, diez idiomas

El comparador incluye la misma instrucción breve de atención al cliente en los diez idiomas de este sitio. Las cifras de abajo proceden del estimador, no de los tokenizadores de los propios proveedores, y conviene leerlas con un margen aproximado del ±10–15 %.

| Idioma | Tokens o200k | Frente al inglés | Tokens cl100k | Frente al inglés |
| --- | ---: | ---: | ---: | ---: |
| Inglés | 71 | 1,00× | 71 | 1,00× |
| Chino (simplificado) | 78 | 1,10× | 121 | 1,70× |
| Español | 84 | 1,18× | 106 | 1,49× |
| Japonés | 88 | 1,24× | 165 | 2,32× |
| Portugués | 89 | 1,25× | 107 | 1,51× |
| Árabe | 90 | 1,27× | 189 | 2,66× |
| Alemán | 91 | 1,28× | 108 | 1,52× |
| Turco | 94 | 1,32× | 129 | 1,82× |
| Francés | 97 | 1,37× | 116 | 1,63× |
| Persa | 108 | 1,52× | 239 | 3,37× |

Destacan dos patrones. Primero, la generación del tokenizador importa más que el idioma: pasar el persa de un vocabulario de tipo cl100k a uno de tipo o200k reduce el recuento a menos de la mitad. Segundo, la diferencia aumenta con el texto técnico. El ejemplo de especificación de arquitectura del comparador necesita 100 tokens en inglés y 180 en persa con o200k, pero 391 en persa con cl100k, casi cuatro veces el recuento en inglés, porque el persa técnico mezcla préstamos raros, dígitos persas y muchos ZWNJ.

## De los tokens al dinero

El modelo de costes del comparador es deliberadamente aritmética sencilla:

```text
coste de entrada por petición = tokens de entrada × precio de entrada / 1000000
coste de salida por petición  = tokens de salida  × precio de salida  / 1000000
coste mensual                 = coste por petición × peticiones al día × 365 / 12
```

Con el almacenamiento en caché de prompts, una parte de los tokens de entrada se factura a la tarifa de caché, más baja, en lugar de a la tarifa de entrada completa.

Imagina un asistente de soporte que envía el prompt anterior 50 000 veces al día, y fíjate solo en el lado de la entrada.

- Con un modelo a 3 $ por millón de tokens de entrada y un tokenizador de tipo cl100k, el inglés cuesta unos 10,65 $ al día, es decir, **324 $ al mes**. El persa cuesta unos 35,85 $ al día, es decir, **1090 $ al mes**.
- Con un modelo a 2 $ por millón de tokens de entrada y un tokenizador de tipo o200k, el inglés cuesta unos **216 $ al mes** y el persa unos **329 $ al mes**.

No es el precio de tarifa más bajo lo que cierra la mayor parte de la diferencia. Es el mejor tokenizador. Por eso el comparador estima los tokens por familia de modelos en lugar de aplicar un único recuento a todas las filas.

Los tokens de salida suelen costar entre cuatro y cinco veces más que los de entrada, y un modelo que responde en persa también paga el sobrecoste de tokens en todo lo que escribe. El comparador puede escalar la longitud de salida esperada según la proporción medida para que esto no se olvide.

## Palancas que funcionan de verdad

**Mide con tu propio texto.** Las proporciones dependen mucho del dominio. El árabe jurídico, el persa coloquial y el código con comentarios en chino se comportan de forma muy distinta. Pega prompts reales en el comparador y confirma después con las herramientas de recuento de tokens del propio proveedor antes de fijar un presupuesto.

**Mantén las instrucciones fijas aptas para la caché.** Un prompt de sistema largo que es idéntico en todas las peticiones es el candidato ideal para el almacenamiento en caché de prompts. Una tasa de aciertos de caché del 90 % en un prompt de 2000 tokens reduce su coste de entrada en torno a un 80 % en la mayoría de los proveedores.

**Elige la generación del tokenizador con criterio.** Si la mayor parte del tráfico es en persa o árabe, compara los modelos por coste por significado y no por coste por token.

**Normaliza, no mutiles.** Mezclar `ي` y `ك` árabes con `ی` y `ک` persas fragmenta el vocabulario sin ningún beneficio, así que normaliza a las formas persas. No elimines el ZWNJ para ahorrar tokens: forma parte de la ortografía correcta y quitarlo cambia cómo se leen las palabras. Los dígitos ASCII son razonables en campos estructurados, como los números de pedido.

**Escribe las instrucciones en el idioma que mejor sirva a tus usuarios.** Redactar el prompt de sistema en inglés y pedir las respuestas en persa ahorra tokens de entrada, pero el sobrecoste de la salida sigue ahí, y algunos modelos siguen con más fidelidad las instrucciones en el idioma nativo. Prueba ambas opciones.

## Los límites de una estimación

El comparador no incluye los vocabularios de los proveedores. Usa un conjunto de reglas transparente, unas 600 líneas de TypeScript, calibrado con textos paralelos y fijado por pruebas unitarias. Eso lo hace rápido, privado y explicable, pero sigue siendo una estimación. Anthropic no publica su tokenizador actual, así que las filas de Claude usan el perfil cl100k como aproximación prudente. Usa las cifras para comparar idiomas y modelos, y los datos de facturación del proveedor para las facturas.

El [Comparador de tokens y costes](/es/tools/token-cost/) te permite repetir cada cifra de esta guía con tu propio texto.
