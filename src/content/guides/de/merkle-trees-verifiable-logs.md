---
title: 'Merkle-Bäume und überprüfbare Logs: einen Eintrag mit wenigen Hashes beweisen'
description: 'Wie Merkle-Bäume ein Append-only-Log prüfbar machen: SHA-256, Inklusionsbeweise, Domain-Trennung nach RFC 6962, die Falle ungerader Knoten, reale Einsätze.'
dek: 'Eine Merkle-Wurzel ist ein 32-Byte-Fingerabdruck eines ganzen Logs. Dieser Leitfaden zeigt, wie sich beweisen lässt, dass ein Eintrag darin enthalten ist, ohne den Rest offenzulegen oder herunterzuladen.'
---

Angenommen, ein Unternehmen führt ein Audit-Log über jede administrative Handlung, ein öffentliches Register listet jedes von ihm signierte Software-Release, oder eine Zertifizierungsstelle protokolliert jedes ausgestellte TLS-Zertifikat. Außenstehende brauchen von einem solchen Log zwei Zusicherungen: dass ein bestimmter Eintrag tatsächlich darin steht und dass niemand die Geschichte stillschweigend umgeschrieben hat. Allen das gesamte Log zu schicken, ist unpraktisch. Ein **Merkle-Baum** löst beide Probleme mit höchstens wenigen Kilobyte an Hashes.

Der [Merkle-Beweisprüfer](/de/tools/merkle-verifier/) baut echte Bäume in Ihrem Browser. Dieser Leitfaden erklärt, was er dabei tut.

## Hashes als Fingerabdrücke

Eine kryptografische Hashfunktion wie **SHA-256** bildet jede Eingabe auf eine Ausgabe fester Länge von 32 Bytes ab. Drei Eigenschaften sind hier wichtig.

- **Deterministisch.** Dieselbe Eingabe ergibt immer denselben Hash.
- **Lawineneffekt.** Die Änderung eines einzigen Bits der Eingabe ändert etwa die Hälfte der Ausgabebits.
- **Kollisionsresistent.** Niemand weiß, wie sich zwei verschiedene Eingaben mit demselben SHA-256-Hash finden lassen.

Zusammen bewirken sie, dass ein Hash als Fingerabdruck taugt: Stimmen zwei Hashes überein, stimmen auch die Eingaben überein.

## Den Baum bauen

Hashen Sie jeden Eintrag, um die **Blätter** zu erhalten. Paaren Sie dann die Blätter von links nach rechts und hashen Sie jedes Paar, um die nächste Ebene zu erhalten. Wiederholen Sie das, bis ein Hash übrig bleibt: die **Merkle-Wurzel**.

```text
                 Wurzel = H(H01 ‖ H23)
                /                    \
        H01 = H(L0 ‖ L1)       H23 = H(L2 ‖ L3)
          /        \             /        \
       L0 = H(r0) L1 = H(r1)  L2 = H(r2) L3 = H(r3)
```

Hier bedeutet `‖` Konkatenation. Die Wurzel hängt von jedem Byte jedes Eintrags ab und von ihrer Reihenfolge. Veröffentlichen oder signieren Sie die Wurzel, haben Sie sich mit 32 Bytes auf das gesamte Log festgelegt.

## Inklusionsbeweise

Um zu beweisen, dass der Eintrag `r2` im Log steht, brauchen Sie die übrigen Einträge nicht. Sie brauchen nur die **Nachbarn** entlang des Pfads von `r2` zur Wurzel: `L3`, dann `H01`. Der Prüfer berechnet neu:

```text
L2     = H(r2)
H23    = H(L2 ‖ L3)     Nachbar rechts
Wurzel = H(H01 ‖ H23)   Nachbar links
```

Entspricht das Ergebnis der veröffentlichten Wurzel, steht `r2` an dieser Position im Log. Der Beweis wächst mit dem Logarithmus der Loggröße: Ein Log mit einer Million Einträgen braucht nur 20 Nachbar-Hashes, 640 Bytes, um einen beliebigen Eintrag zu beweisen.

Jeder Nachbar muss mit seiner Seite markiert sein, denn `H(a ‖ b)` und `H(b ‖ a)` sind verschieden. Ein sorgfältiger Prüfer kontrolliert außerdem, dass die Folge der Seiten zum behaupteten Blattindex und zur Baumgröße passt. Sonst könnte ein gültiger Beweis für eine Position als Beweis für eine andere ausgegeben werden. Der Prüfer im Instrument führt diese Kontrolle durch und meldet einen Positionskonflikt getrennt von einer falschen Wurzel.

## Domain-Trennung: Blätter sind keine Knoten

Der naive Baum oben hat eine subtile Schwäche. Ein innerer Knoten ist der Hash von 64 Bytes, zwei Kind-Hashes. Reicht jemand genau diese 64 Bytes als *Eintrag* ein, ist sein Blatt-Hash gleich dem Hash des inneren Knotens, und ein gefälschter Beweis kann einen inneren Knoten als Blatt ausgeben. Das ist ein **Second-Preimage**-Angriff auf die Baumstruktur, nicht auf SHA-256 selbst.

**RFC 6962**, die Spezifikation hinter Certificate Transparency, behebt das mit einem Ein-Byte-Präfix:

```text
Blatt-Hash     = SHA-256(0x00 ‖ Eintrag)
innerer Knoten = SHA-256(0x01 ‖ links ‖ rechts)
```

Ein Blatt kann nun nie mehr mit einem inneren Knoten kollidieren, weil ihre Eingaben mit unterschiedlichen Bytes beginnen. Im Instrument können Sie die Domain-Trennung abschalten, um zu sehen, wie sich jeder Hash ändert, aber Produktiv-Logs sollten sie immer eingeschaltet lassen.

## Die Falle ungerader Knoten

Was geschieht, wenn eine Ebene eine ungerade Anzahl von Knoten hat? Eine früher verbreitete Antwort war, den letzten Knoten zu **duplizieren** und mit sich selbst zu hashen. Das schafft ein echtes Problem: Die Listen `[a, b, c]` und `[a, b, c, c]` ergeben genau dieselbe Wurzel, sodass zwei verschiedene Logs eine Festlegung teilen. Eine bekannte Schwachstelle von 2012, CVE-2012-2459, entstand in einem weit verbreiteten System genau aus dieser Mehrdeutigkeit.

RFC 6962 vermeidet das, indem es die Liste an der größten Zweierpotenz teilt, die kleiner als ihre Länge ist, was dem **Hochziehen** eines einzelnen letzten Knotens auf die nächste Ebene ohne Änderung entspricht. Das Instrument bietet beide Regeln nebeneinander an. Wählen Sie die Duplizierregel mit drei Blättern und fügen Sie dann ein viertes Blatt hinzu, das mit dem dritten identisch ist: Die Wurzel ändert sich nicht. Mit der Regel „Hochziehen“ ändert sie sich.

## Manipulation erkennen

Da jeder innere Hash von seinen Kindern abhängt, ändert die Änderung eines Eintrags genau einen Pfad: sein Blatt, jeden Vorfahren und die Wurzel. Alles andere bleibt identisch. Versiegeln Sie im Manipulationslabor des Instruments einen Ausgangszustand und ändern Sie ein Blatt, so färbt sich der geänderte Pfad bis nach oben karminrot, während unberührte Teilbäume grün bleiben. Bei 16 Blättern ändert eine Änderung 5 der 31 Hashes.

Deshalb genügt auch die Wurzel allein, um Manipulation zu erkennen. Wer die signierte Wurzel von gestern besitzt, kann feststellen, dass ein umgeschriebenes Log nicht mehr zu ihr passt.

## Wo Merkle-Bäume eingesetzt werden

- **Certificate Transparency.** Zertifizierungsstellen reichen jedes Zertifikat bei öffentlichen Append-only-Logs ein, die durch RFC 6962 und seinen Nachfolger RFC 9162 definiert sind. Browser verlangen einen Nachweis, dass ein Zertifikat protokolliert wurde, und Monitore beobachten die Logs auf Zertifikate, die niemand beantragt hat.
- **Transparenz in der Software-Lieferkette.** Signaturdienste halten jede Signatur in einem öffentlichen Transparenz-Log fest, sodass ein kompromittierter Signaturschlüssel oder ein bösartiges Release eine dauerhafte, überprüfbare Spur hinterlässt.
- **Manipulationssichere Audit-Logs.** Interne Systeme hängen administrative Handlungen an ein Merkle-Log an und veröffentlichen oder archivieren die Wurzel regelmäßig. Ein Prüfer kann später beweisen, dass ein Eintrag zu einem bestimmten Zeitpunkt existierte.
- **Anti-Entropy in verteilten Datenbanken.** Replikate vergleichen Merkle-Bäume ihrer Schlüsselbereiche und tauschen nur die Teilbäume aus, deren Hashes sich unterscheiden, statt jede Zeile.
- **Versionsverwaltung.** Git speichert inhaltsadressierte Bäume von Hashes, eine enge Verwandte derselben Idee.

## Was eine Wurzel nicht beweist

Ein Merkle-Beweis zeigt, dass ein Eintrag in dem Log steht, das eine Wurzel beschreibt. Er zeigt nicht, dass diese Wurzel die ist, die alle anderen sehen. Echte Transparenzsysteme signieren ihre Wurzeln daher, veröffentlichen sie breit und nutzen **Konsistenzbeweise**, um zu zeigen, dass jede neue Wurzel die vorherige erweitert, ohne sie umzuschreiben. Prüfer tauschen Wurzeln auch untereinander aus (Gossip), damit ein Log nicht verschiedenen Personen verschiedene Geschichten zeigen kann.

Auch die Kodierung ist wichtig. Hashen Sie eine genaue, kanonische Bytedarstellung jedes Eintrags, denn zwei Serialisierungen derselben Daten ergeben verschiedene Blätter.

## Probieren Sie es aus

Öffnen Sie den [Merkle-Beweisprüfer](/de/tools/merkle-verifier/), laden Sie die Vorlage für Certificate Transparency, wählen Sie ein Blatt und senden Sie seinen Beweis an den unabhängigen Prüfer. Ändern Sie dann ein Zeichen des Beweises und sehen Sie zu, wie der Prüfer ihn ablehnt.
