---
title: 'Árboles de Merkle y logs verificables: probar un registro con pocos hashes'
description: 'Cómo los árboles de Merkle hacen verificable un log de solo añadir: hashes SHA-256, pruebas de inclusión, separación de dominios de RFC 6962 y usos reales.'
dek: 'Una raíz de Merkle es una huella de 32 bytes de un log entero. Esta guía muestra cómo demostrar que un registro está dentro sin revelar ni descargar el resto.'
---

Imagina que una empresa guarda un registro de auditoría de cada acción administrativa, que un registro público enumera cada versión de software que ha firmado o que una autoridad de certificación anota cada certificado TLS que ha emitido. Quienes están fuera necesitan dos garantías de ese log: que un registro concreto está realmente en él y que nadie ha reescrito la historia en silencio. Enviar a todo el mundo el log completo es poco práctico. Un **árbol de Merkle** resuelve ambos problemas con, como mucho, unos pocos kilobytes de hashes.

El [Verificador de pruebas de Merkle](/es/tools/merkle-verifier/) construye árboles reales en tu navegador. Esta guía explica lo que hace.

## Hashes como huellas

Una función hash criptográfica como **SHA-256** transforma cualquier entrada en una salida fija de 32 bytes. Aquí importan tres propiedades.

- **Determinista.** La misma entrada siempre da el mismo hash.
- **Avalancha.** Cambiar un solo bit de la entrada cambia aproximadamente la mitad de los bits de la salida.
- **Resistente a colisiones.** Nadie sabe cómo encontrar dos entradas distintas con el mismo hash SHA-256.

Juntas, hacen que un hash funcione como una huella: si dos hashes coinciden, las entradas coinciden.

## Construir el árbol

Calcula el hash de cada registro para obtener las **hojas**. Después empareja las hojas de izquierda a derecha y calcula el hash de cada par para obtener el siguiente nivel. Repite hasta que quede un solo hash: la **raíz de Merkle**.

```text
                 raíz = H(H01 ‖ H23)
                /                    \
        H01 = H(L0 ‖ L1)       H23 = H(L2 ‖ L3)
          /        \             /        \
       L0 = H(r0) L1 = H(r1)  L2 = H(r2) L3 = H(r3)
```

Aquí `‖` significa concatenación. La raíz depende de cada byte de cada registro y de su orden. Si publicas la raíz, o la firmas, te has comprometido con el log entero en 32 bytes.

## Pruebas de inclusión

Para demostrar que el registro `r2` está en el log no necesitas los demás registros. Solo necesitas los **hermanos** a lo largo del camino de `r2` a la raíz: `L3` y después `H01`. El verificador recalcula:

```text
L2   = H(r2)
H23  = H(L2 ‖ L3)     hermano a la derecha
raíz = H(H01 ‖ H23)   hermano a la izquierda
```

Si el resultado es igual a la raíz publicada, `r2` está en el log en esa posición. La prueba crece con el logaritmo del tamaño del log: un log con un millón de entradas solo necesita 20 hashes hermanos, 640 bytes, para demostrar cualquier entrada.

Cada hermano debe etiquetarse con su lado, porque `H(a ‖ b)` y `H(b ‖ a)` son distintos. Un verificador cuidadoso también comprueba que la secuencia de lados coincide con el índice de hoja y el tamaño de árbol declarados. Si no, una prueba válida para una posición podría presentarse como prueba de otra. El verificador del instrumento hace esta comprobación e informa de una discrepancia de posición por separado de una raíz incorrecta.

## Separación de dominios: las hojas no son nodos

El árbol ingenuo de arriba tiene una debilidad sutil. Un nodo interno es el hash de 64 bytes, dos hashes hijos. Si alguien envía esos mismos 64 bytes como *registro*, el hash de su hoja es igual al hash del nodo interno, y una prueba falsificada puede presentar un nodo interno como si fuera una hoja. Es un ataque de **segunda preimagen** contra la estructura del árbol, no contra SHA-256 en sí.

**RFC 6962**, la especificación en que se basa Certificate Transparency, lo corrige con un prefijo de un byte:

```text
hash de hoja = SHA-256(0x00 ‖ registro)
nodo interno = SHA-256(0x01 ‖ izquierda ‖ derecha)
```

Ahora una hoja nunca puede colisionar con un nodo interno, porque sus entradas empiezan por bytes distintos. El instrumento te permite desactivar la separación de dominios para ver cómo cambia cada hash, pero los logs de producción deberían mantenerla siempre activada.

## La trampa del nodo impar

¿Qué ocurre cuando un nivel tiene un número impar de nodos? Una respuesta histórica habitual era **duplicar** el último nodo y calcular su hash consigo mismo. Eso crea un problema real: las listas `[a, b, c]` y `[a, b, c, c]` producen exactamente la misma raíz, de modo que dos logs distintos comparten un mismo compromiso. Una vulnerabilidad conocida de 2012, CVE-2012-2459, nació precisamente de esa ambigüedad en un sistema muy extendido.

RFC 6962 la evita dividiendo la lista en la mayor potencia de dos menor que su longitud, lo que equivale a **promover** un último nodo solitario al nivel siguiente sin cambios. El instrumento ofrece ambas reglas lado a lado. Elige la regla de duplicar con tres hojas y añade una cuarta hoja idéntica a la tercera: la raíz no cambia. Con la regla de promover, sí cambia.

## Detectar la manipulación

Como cada hash interno depende de sus hijos, cambiar un registro cambia exactamente un camino: su hoja, cada antecesor y la raíz. Todo lo demás permanece idéntico. En el laboratorio de manipulación del instrumento, sella una referencia, edita una hoja y el camino cambiado se vuelve carmesí hasta arriba, mientras los subárboles intactos siguen en verde. Con 16 hojas, una edición cambia 5 de los 31 hashes.

Por eso también basta la raíz para detectar la manipulación. Cualquiera que tenga la raíz firmada de ayer puede comprobar que un log reescrito ya no coincide con ella.

## Dónde se usan los árboles de Merkle

- **Certificate Transparency.** Las autoridades de certificación envían cada certificado a logs públicos de solo añadir definidos por RFC 6962 y su sucesor RFC 9162. Los navegadores exigen una prueba de que un certificado se registró, y los monitores vigilan los logs en busca de certificados que nadie solicitó.
- **Transparencia de la cadena de suministro de software.** Los servicios de firma registran cada firma en un log de transparencia público, de modo que una clave de firma comprometida o una versión maliciosa deja un rastro permanente y verificable.
- **Logs de auditoría a prueba de manipulación.** Los sistemas internos añaden las acciones administrativas a un log de Merkle y publican o archivan la raíz con regularidad. Un auditor puede demostrar después que un registro existía en un momento dado.
- **Antientropía en bases de datos distribuidas.** Las réplicas comparan árboles de Merkle de sus rangos de claves e intercambian solo los subárboles cuyos hashes difieren, en lugar de todas las filas.
- **Control de versiones.** Git almacena árboles de hashes direccionados por contenido, un pariente cercano de la misma idea.

## Lo que una raíz no demuestra

Una prueba de Merkle demuestra que un registro está en el log descrito por una raíz. No demuestra que esa raíz sea la que ven todos los demás. Por eso los sistemas de transparencia reales firman sus raíces, las publican ampliamente y usan **pruebas de consistencia** para demostrar que cada raíz nueva extiende la anterior sin reescribirla. Los verificadores también intercambian raíces entre sí, para que un log no pueda mostrar historias distintas a personas distintas.

La codificación también importa. Calcula el hash de una representación en bytes precisa y canónica de cada registro, porque dos serializaciones de los mismos datos producen hojas distintas.

## Pruébalo

Abre el [Verificador de pruebas de Merkle](/es/tools/merkle-verifier/), carga el ajuste predefinido de transparencia de certificados, selecciona una hoja y envía su prueba al verificador independiente. Después cambia un carácter de la prueba y observa cómo el verificador la rechaza.
