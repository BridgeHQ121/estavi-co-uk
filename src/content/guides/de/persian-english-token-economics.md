---
title: 'Token-Ökonomie Persisch–Englisch: warum derselbe Satz in manchen Sprachen mehr kostet'
description: 'Wie Byte-Level-Tokenizer Persisch, Arabisch, Chinesisch, Englisch zerlegen, warum derselbe Prompt zwei- bis dreimal so viele Tokens braucht und was es kostet.'
dek: 'Ein Modell wird pro Token abgerechnet, nicht pro Wort. Dieser Leitfaden verfolgt einen Kundensupport-Prompt durch drei Tokenizer-Familien und rechnet den Unterschied in Pfund und Dollar um.'
---

Große Sprachmodelle sehen weder Buchstaben noch Wörter. Sie sehen **Tokens**: ganzzahlige IDs aus einem festen Vokabular von vielleicht 100.000 bis 250.000 Einträgen. Jede Anfrage wird pro Token abgerechnet, jedes Kontextfenster wird in Tokens gemessen, und jedes Latenzbudget wächst mit der Zahl der erzeugten Tokens. Braucht dieselbe Anweisung also 71 Tokens auf Englisch und 239 auf Persisch, zahlt das persische Produkt für dieselbe Bedeutung mehr als das Dreifache und bringt weniger als ein Drittel so viel Text in dasselbe Kontextfenster.

Dieser Leitfaden erklärt, woher diese Lücke kommt, wie groß sie für zehn Sprachen ist und welche Hebel sie tatsächlich verringern.

## Von Bytes zu Tokens

Moderne Tokenizer werden mit **Byte-Pair-Encoding** (BPE) trainiert oder mit dem verwandten Unigram-Modell von SentencePiece. Das Training beginnt bei rohen UTF-8-Bytes und verschmilzt wiederholt das häufigste benachbarte Paar zu einem neuen Vokabulareintrag. Nach genügend Verschmelzungen sind häufige englische Wörter wie ` the` oder ` refund` ein einziger Eintrag, während seltene Zeichenfolgen in kleinere Stücke zerlegt bleiben, im schlimmsten Fall ein Eintrag pro Byte.

Daraus folgen unmittelbar zwei Tatsachen.

1. **Bytes sind die Untergrenze.** UTF-8 speichert lateinische Buchstaben in 1 Byte, persische und arabische Buchstaben in 2 Bytes und chinesische oder japanische Zeichen in 3 Bytes. Eine Schrift, die das Vokabular schlecht abdeckt, fällt auf etwa ein Token pro Byte zurück und kann so mehr Tokens kosten, als sie Zeichen hat.
2. **Die Häufigkeit in den Trainingsdaten entscheidet über die Verschmelzungen.** Ein Tokenizer, der überwiegend auf Englisch trainiert wurde, lernt lange englische Verschmelzungen und nur sehr wenige persische. Neuere Vokabulare, etwa die o200k-Familie, die GPT-4o, GPT-4.1 und o3 verwenden, wurden mit weit mehr mehrsprachigem Text trainiert und haben deutlich längere nicht-englische Stücke gelernt.

Bevor Verschmelzungen stattfinden, schneidet ein **Pre-Tokenizer** den Text in Abschnitte, die keine Verschmelzung überschreiten darf: ein Wort mit seinem führenden Leerzeichen, eine Ziffernfolge, Satzzeichen, Leerraum. Das Schätzverfahren im [Token- und Kostenvergleich](/de/tools/token-cost/) folgt denselben zwei Stufen, weshalb seine Chips an den Wortgrenzen ausgerichtet sind.

## Was Persisch besonders macht

Persisch wird in einer erweiterten arabischen Schrift geschrieben, ist aber nicht Arabisch, und mehrere seiner Eigenheiten kosten in englischzentrierten Vokabularen Tokens.

- **Der Zero-Width Non-Joiner (ZWNJ, U+200C).** Korrekte persische Typografie trennt Wortteile ohne sichtbares Leerzeichen: `می‌شود` („wird“), `کتاب‌ها` („Bücher“). Der ZWNJ ist ein Zeichen mit 3 Bytes. Ältere Vokabulare wie cl100k haben nie Verschmelzungen über ihn hinweg gelernt, weshalb das Schätzverfahren `می‌شود` in cl100k als sechs Tokens zeigt und in o200k als zwei.
- **Buchstaben, die das Arabische nicht verwendet.** `پ`, `چ`, `ژ` und `گ` sind im Persischen häufig, in arabisch geprägten Trainingsdaten aber selten und unterbrechen daher Verschmelzungen. `پیچیدگی` („Komplexität“) sind im cl100k-Profil sieben Tokens und in o200k drei.
- **Produktive Morphologie.** Präfixe und Suffixe wie `می`, `ها`, `های` und `ترین` hängen sich an Tausende von Wortstämmen. Ein Vokabular, das nur die ganzen Formen häufiger Wörter kennt, muss alles andere zerlegen.
- **Zwei Ziffernsätze.** Persischer Text verwendet oft persische Ziffern (`۱۲۰`), die je 2 Bytes belegen und selten verschmolzen werden, während Englisch ASCII-Ziffern nutzt, die in Gruppen von bis zu drei verschmolzen werden.

Nichts davon ist ein Mangel des Persischen. Es ist ein Abbild dessen, womit der Tokenizer trainiert wurde.

## Ein Prompt, zehn Sprachen

Der Vergleich enthält dieselbe kurze Kundensupport-Anweisung in allen zehn Sprachen dieser Website. Die folgenden Zahlen stammen aus dem Schätzverfahren, nicht aus den Tokenizern der Anbieter, und sind mit einer Abweichung von etwa ±10–15 % zu lesen.

| Sprache | o200k-Tokens | vs. Englisch | cl100k-Tokens | vs. Englisch |
| --- | ---: | ---: | ---: | ---: |
| Englisch | 71 | 1,00× | 71 | 1,00× |
| Chinesisch (vereinfacht) | 78 | 1,10× | 121 | 1,70× |
| Spanisch | 84 | 1,18× | 106 | 1,49× |
| Japanisch | 88 | 1,24× | 165 | 2,32× |
| Portugiesisch | 89 | 1,25× | 107 | 1,51× |
| Arabisch | 90 | 1,27× | 189 | 2,66× |
| Deutsch | 91 | 1,28× | 108 | 1,52× |
| Türkisch | 94 | 1,32× | 129 | 1,82× |
| Französisch | 97 | 1,37× | 116 | 1,63× |
| Persisch | 108 | 1,52× | 239 | 3,37× |

Zwei Muster fallen auf. Erstens zählt die Tokenizer-Generation mehr als die Sprache: Wechselt Persisch von einem Vokabular im cl100k-Stil zu einem im o200k-Stil, sinkt die Zahl um mehr als die Hälfte. Zweitens wächst die Lücke bei technischem Text. Das Beispiel der Architekturspezifikation im Vergleich braucht mit o200k 100 Tokens auf Englisch und 180 auf Persisch, mit cl100k aber 391 auf Persisch, fast das Vierfache der englischen Zahl, weil technisches Persisch seltene Lehnwörter, persische Ziffern und viele ZWNJs mischt.

## Von Tokens zu Geld

Das Kostenmodell im Vergleich ist bewusst schlichte Arithmetik:

```text
Eingabekosten pro Anfrage = Eingabe-Tokens × Eingabepreis / 1.000.000
Ausgabekosten pro Anfrage = Ausgabe-Tokens × Ausgabepreis / 1.000.000
Monatskosten              = Kosten pro Anfrage × Anfragen pro Tag × 365 / 12
```

Mit Prompt-Caching wird ein Teil der Eingabe-Tokens zum niedrigeren Cache-Preis statt zum vollen Eingabepreis abgerechnet.

Nehmen wir einen Support-Assistenten, der den obigen Prompt 50.000-mal am Tag sendet, und betrachten wir nur die Eingabeseite.

- Bei einem Modell zu 3 $ pro Million Eingabe-Tokens und einem Tokenizer im cl100k-Stil kostet Englisch etwa 10,65 $ am Tag, also **324 $ im Monat**. Persisch kostet etwa 35,85 $ am Tag, also **1.090 $ im Monat**.
- Bei einem Modell zu 2 $ pro Million Eingabe-Tokens und einem Tokenizer im o200k-Stil kostet Englisch etwa **216 $ im Monat** und Persisch etwa **329 $ im Monat**.

Den größten Teil der Lücke schließt nicht der günstigere Listenpreis, sondern der bessere Tokenizer. Deshalb schätzt der Vergleich die Tokens pro Modellfamilie, statt eine einzige Zahl auf jede Zeile anzuwenden.

Ausgabe-Tokens kosten meist vier- bis fünfmal so viel wie Eingabe-Tokens, und ein Modell, das auf Persisch antwortet, zahlt den Token-Aufschlag auch für alles, was es schreibt. Der Vergleich kann die erwartete Ausgabelänge mit dem gemessenen Verhältnis skalieren, damit das nicht vergessen wird.

## Hebel, die wirklich wirken

**Mit eigenem Text messen.** Die Verhältnisse hängen stark von der Domäne ab. Juristisches Arabisch, umgangssprachliches Persisch und Code mit chinesischen Kommentaren verhalten sich sehr verschieden. Fügen Sie echte Prompts in den Vergleich ein und bestätigen Sie die Werte mit den Token-Zählwerkzeugen des Anbieters, bevor Sie ein Budget festlegen.

**Feste Anweisungen cachefähig halten.** Ein langer System-Prompt, der über alle Anfragen hinweg identisch ist, ist der ideale Kandidat für Prompt-Caching. Eine Cache-Trefferquote von 90 % bei einem Prompt mit 2.000 Tokens senkt dessen Eingabekosten bei den meisten Anbietern um etwa 80 %.

**Die Tokenizer-Generation bewusst wählen.** Stammt der Großteil des Verkehrs aus Persisch oder Arabisch, vergleichen Sie Modelle nach Kosten pro Bedeutung statt nach Kosten pro Token.

**Normalisieren, nicht verstümmeln.** Wer arabisches `ي` und `ك` mit persischem `ی` und `ک` mischt, zersplittert das Vokabular ohne Nutzen; normalisieren Sie daher auf die persischen Formen. Entfernen Sie den ZWNJ nicht, um Tokens zu sparen: Er gehört zur korrekten Rechtschreibung, und sein Fehlen verändert, wie Wörter gelesen werden. ASCII-Ziffern sind in strukturierten Feldern wie Bestellnummern vertretbar.

**Anweisungen in der Sprache schreiben, die den Nutzern am besten dient.** Den System-Prompt auf Englisch zu schreiben und Antworten auf Persisch zu verlangen, spart Eingabe-Tokens, doch der Aufschlag auf der Ausgabe bleibt, und manche Modelle befolgen muttersprachliche Anweisungen treuer. Testen Sie beides.

## Die Grenzen einer Schätzung

Der Vergleich enthält nicht die Vokabulare der Anbieter. Er nutzt ein nachvollziehbares Regelwerk aus etwa 600 Zeilen TypeScript, kalibriert an parallelen Texten und durch Unit-Tests festgehalten. Das macht ihn schnell, privat und erklärbar, aber es bleibt eine Schätzung. Anthropic veröffentlicht seinen aktuellen Tokenizer nicht, daher verwenden die Claude-Zeilen das cl100k-Profil als vorsichtigen Ersatz. Nutzen Sie die Zahlen, um Sprachen und Modelle zu vergleichen, und die Abrechnungsdaten des Anbieters für Rechnungen.

Mit dem [Token- und Kostenvergleich](/de/tools/token-cost/) können Sie jede Zahl dieses Leitfadens mit Ihrem eigenen Text nachvollziehen.
