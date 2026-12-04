---
title: 'Backpropagation veranschaulicht: die Kettenregel Knoten für Knoten'
description: 'Reverse-Mode-Autodiff numerisch durchgerechnet: ein Neuron als Berechnungsgraph, alle lokalen Ableitungen, ein Gradientenschritt und der Weg zum Netz.'
dek: 'Backpropagation ist die Kettenregel, in sorgfältiger Reihenfolge angewendet. Dieser Leitfaden berechnet jeden Gradienten eines Neurons von Hand und zeigt, warum dieselben wenigen Codezeilen jedes Netz trainieren können.'
---

Jedes moderne neuronale Netz lernt auf dieselbe Weise. Es berechnet eine Zahl, die misst, wie falsch es liegt, den **Verlust** (Loss), und fragt dann für jeden Parameter: „Wenn ich dich ein wenig verschöbe, wie stark änderte sich der Verlust?“ Diese Größe ist der **Gradient**. Der Gradientenabstieg bewegt jeden Parameter einen kleinen Schritt gegen seinen Gradienten und wiederholt das.

Backpropagation (Fehlerrückführung) ist schlicht ein effizienter Weg, alle diese Gradienten auf einmal zu berechnen. Sie ist keine besondere Lernregel, sondern die Kettenregel der Analysis, in umgekehrter Reihenfolge auf einen Graphen angewendet. Das [Autograd-Labor für neuronale Netze](/de/tools/neural-autograd/) zeigt jeden Schritt live. Dieser Leitfaden führt dieselbe Rechnung auf Papier durch.

## Ein Neuron als Graph

Nehmen wir ein Neuron mit zwei Eingaben, zwei Gewichten und einem Bias, gefolgt von einer `tanh`-Aktivierung. Damit es trainierbar wird, vergleichen wir seine Ausgabe mit einem Ziel `y*` über den quadratischen Fehler.

```text
n    = x1·w1 + x2·w2 + b
o    = tanh(n)
loss = (o − y*)²
```

Als **Berechnungsgraph** geschrieben, wird jedes Zwischenergebnis zu einem Knoten: `x1·w1`, `x2·w2`, ihre Summe, `n`, `o`, die Differenz `o − y*` und schließlich der Verlust. Jeder Knoten merkt sich, welche Knoten ihn erzeugt haben und welche Operation er war. Mehr Information braucht Backpropagation nicht.

## Der Vorwärtsdurchlauf

Verwenden wir dieselben Startwerte wie das Labor: `x1 = 2`, `x2 = 0`, `w1 = −3`, `w2 = 1`, `b = 6.8814` und das Ziel `y* = 1`.

| Knoten | Ausdruck | Wert |
| --- | --- | ---: |
| `x1·w1` | 2 × −3 | −6,0000 |
| `x2·w2` | 0 × 1 | 0,0000 |
| `n` | −6 + 0 + 6,8814 | 0,8814 |
| `o` | tanh(0,8814) | 0,7071 |
| `o − y*` | 0,7071 − 1 | −0,2929 |
| `loss` | (−0,2929)² | 0,0858 |

Der Vorwärtsdurchlauf ist gewöhnliches Auswerten, von den Eingaben zur Ausgabe.

## Lokale Ableitungen

Backpropagation braucht pro Operation eine kleine Information: wie sich ihre Ausgabe ändert, wenn sich jeweils eine Eingabe ändert und die übrigen festgehalten werden. Diese **lokalen Ableitungen** sind winzig und ändern sich nie.

| Operation | Ausgabe | Lokale Ableitung nach jeder Eingabe |
| --- | --- | --- |
| Addition | a + b | 1 und 1 |
| Multiplikation | a · b | b und a |
| Potenz | aᵏ | k · aᵏ⁻¹ |
| tanh | tanh(a) | 1 − tanh(a)² |
| sigmoid | σ(a) | σ(a) · (1 − σ(a)) |
| ReLU | max(0, a) | 1 falls a > 0, sonst 0 |

Die **Kettenregel** besagt: Der Gradient des Verlusts nach einem Knoten ist der von oben einlaufende Gradient, multipliziert mit der lokalen Ableitung. Führen mehrere Pfade von einem Knoten zum Verlust, addieren sich die Beiträge.

## Der Rückwärtsdurchlauf

Wir beginnen ganz oben. Der Gradient des Verlusts nach sich selbst ist 1. Dann durchlaufen wir den Graphen rückwärts.

1. **Quadrat.** `loss = d²` mit `d = o − y*`, also `∂loss/∂d = 2d = 2 × −0,2929 = −0,5858`.
2. **Subtraktion.** `d = o − y*`, lokale Ableitung 1, also `∂loss/∂o = −0,5858`.
3. **tanh.** Lokale Ableitung `1 − o² = 1 − 0,5 = 0,5`, also `∂loss/∂n = −0,5858 × 0,5 = −0,2929`.
4. **Summe.** Die Addition gibt den Gradienten unverändert weiter: `∂loss/∂b = −0,2929`, und beide Produkte erhalten −0,2929.
5. **Produkte.** Für `x1·w1` ist die lokale Ableitung nach `w1` gleich `x1`, also `∂loss/∂w1 = 2 × −0,2929 = −0,5858`. Nach `x1` ist sie `w1`, also `∂loss/∂x1 = −3 × −0,2929 = 0,8787`.
6. **Die zweite Eingabe.** `∂loss/∂w2 = x2 × −0,2929 = 0`. Da `x2` null ist, hat `w2` im Moment keinen Einfluss auf den Verlust, und sein Gradient sagt genau das.

Jeder Gradient kostete eine Multiplikation. Das ist der ganze Trick.

## Ein Gradientenschritt

Der Gradientenabstieg aktualisiert jeden Parameter als `p ← p − η · ∂loss/∂p`, wobei `η` die Lernrate ist. Mit `η = 0.1`:

```text
w1 ← −3.0000 − 0.1 × (−0.5858) = −2.9414
b  ←  6.8814 − 0.1 × (−0.2929) =  6.9107
w2 ←  1.0000 − 0.1 × 0         =  1.0000
```

Führen Sie den Vorwärtsdurchlauf erneut aus, und der Verlust fällt von 0,0858 auf 0,0515. Drücken Sie im Labor **1 Gradientenschritt**, und Sie sehen genau diese Zahlen.

## Warum die umgekehrte Reihenfolge effizient ist

Ein Netz kann Millionen von Parametern haben, aber nur einen Verlust. Die Reverse-Mode-Differentiation berechnet den Gradienten dieser einen Ausgabe nach jeder Eingabe in einem einzigen Rückwärtsdurchlauf, zu Kosten von etwa einem zusätzlichen Vorwärtsdurchlauf. Die Forward-Mode-Differentiation bräuchte einen Durchlauf pro Parameter. Diese Asymmetrie ist der Grund, warum der Reverse-Mode unter dem Namen Backpropagation der Standard für neuronale Netze ist.

Um den Graphen sicher zu durchlaufen, sortiert die Engine die Knoten zuerst **topologisch**, sodass jeder Knoten erst verarbeitet wird, nachdem alle Knoten, die von ihm abhängen, verarbeitet wurden. Die Engine des Labors tut das iterativ statt rekursiv und bewältigt daher Graphen mit Zehntausenden Knoten, ohne den Aufrufstapel zu überlaufen.

## Der Fehler, den jeder einmal macht

Wird ein Wert zweimal verwendet, etwa in `a · a`, führen zwei getrennte Pfade zu `a` zurück, und sein Gradient muss die **Summe** beider Beiträge sein. Eine Engine, die Gradienten mit `=` zuweist, statt sie mit `+=` zu akkumulieren, liefert hier stillschweigend ein falsches Ergebnis. Die Unit-Tests dieses Projekts enthalten genau diesen Fall. Weil Gradienten akkumulieren, müssen sie außerdem vor jedem neuen Rückwärtsdurchlauf auf null zurückgesetzt werden.

## Von einem Neuron zu einem Netz

Ein mehrschichtiges Perzeptron besteht aus vielen Neuronen in Schichten, und sein Graph ist einfach größer. Dieselbe Engine, ohne neue Regeln, trainiert die Netze im 2D-Spielfeld des Labors.

- **XOR** lässt sich nicht durch eine einzelne Gerade trennen, deshalb kann ein Netz ohne verdeckte Schicht es nicht lernen. Mit einer kleinen verdeckten Schicht biegt es die Entscheidungsgrenze innerhalb weniger hundert Schritte in die richtige Form.
- **tanh gegenüber ReLU.** ReLU ist günstig und sättigt für positive Eingaben nicht, aber eine ReLU-Einheit, deren Eingabe stets negativ ist, erhält den Gradienten null und hört auf zu lernen. tanh ist bei winzigen Netzen glatter.
- **Lernrate.** Ist sie zu klein, kriecht der Verlust nur langsam nach unten; ist sie zu groß, oszilliert er oder divergiert. Bewegen Sie während des Trainings den Regler, und das Verlustdiagramm zeigt beide Fehlerbilder.

Das Netzdiagramm zeichnet jedes Gewicht als Linie, deren Dicke den Betrag und deren Farbe das Vorzeichen zeigt, sodass Sie beobachten können, wie sich die Struktur bildet, während der Verlust sinkt.

## Die Gradienten prüfen

Analytische Gradienten können auf subtile Weise falsch sein, deshalb prüft sich die Engine selbst mit **zentralen finiten Differenzen**:

```text
∂f/∂x ≈ (f(x + h) − f(x − h)) / 2h,   mit h = 0.000001
```

Der Näherungsfehler schrumpft mit `h²` und ist damit genau genug, um fast jeden Fehler zu entdecken. Das Labor zeigt die größte Abweichung zwischen analytischen und numerischen Gradienten live an, und die Unit-Tests verlangen Übereinstimmung innerhalb von 1e−5 für jede Operation, jede Aktivierung und Netze mit bis zu zwei verdeckten Schichten zu je acht Neuronen.

## Quellenangabe

Die Engine folgt dem Entwurf von Andrej Karpathys micrograd, veröffentlicht unter der MIT-Lizenz: eine skalare `Value`-Klasse, eine Closure pro Operation und eine topologische Sortierung. Diese Version ist in TypeScript geschrieben und ergänzt sigmoid und ReLU, eine iterative Sortierung, einen Zufallszahlengenerator mit Seed und Tests mit finiten Differenzen.

Öffnen Sie das [Autograd-Labor für neuronale Netze](/de/tools/neural-autograd/) und drücken Sie einige Male die Schritt-Taste. Die Gradienten sich ändern zu sehen, ist der schnellste Weg, die Kettenregel selbstverständlich wirken zu lassen.
