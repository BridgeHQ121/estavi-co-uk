---
title: 'La rétropropagation en images : la règle de dérivation en chaîne, nœud par nœud'
description: 'Un parcours numérique de la différentiation en mode inverse : un neurone en graphe de calcul, chaque dérivée locale, un pas de gradient, puis un réseau entier.'
dek: 'La rétropropagation est la règle de dérivation en chaîne appliquée dans un ordre soigneux. Ce guide calcule à la main chaque gradient d’un neurone, puis montre pourquoi les mêmes quelques lignes de code entraînent n’importe quel réseau.'
---

Tous les réseaux de neurones modernes apprennent de la même façon. Ils calculent un nombre qui mesure leur erreur, la **perte**, puis demandent, pour chaque paramètre : « si je te décalais légèrement, de combien la perte changerait-elle ? » Cette quantité est le **gradient**. La descente de gradient déplace chaque paramètre d’un petit pas à l’opposé de son gradient, et recommence.

La rétropropagation est simplement une façon efficace de calculer tous ces gradients d’un coup. Ce n’est pas une règle d’apprentissage particulière ; c’est la règle de dérivation en chaîne du calcul différentiel, appliquée à un graphe dans l’ordre inverse. Le [Laboratoire d’autograd pour réseaux de neurones](/fr/tools/neural-autograd/) montre chaque étape en direct. Ce guide fait le même calcul sur papier.

## Un neurone en graphe

Prenons un neurone à deux entrées, deux poids et un biais, suivi d’une activation `tanh`. Pour pouvoir l’entraîner, comparons sa sortie à une cible `y*` avec l’erreur quadratique.

```text
n    = x1·w1 + x2·w2 + b
o    = tanh(n)
perte = (o − y*)²
```

Écrit comme un **graphe de calcul**, chaque résultat intermédiaire devient un nœud : `x1·w1`, `x2·w2`, leur somme, `n`, `o`, la différence `o − y*` et enfin la perte. Chaque nœud mémorise quels nœuds l’ont produit et de quelle opération il provient. C’est toute l’information dont la rétropropagation a besoin.

## La passe avant

Reprenons les valeurs initiales du laboratoire : `x1 = 2`, `x2 = 0`, `w1 = −3`, `w2 = 1`, `b = 6.8814` et la cible `y* = 1`.

| Nœud | Expression | Valeur |
| --- | --- | ---: |
| `x1·w1` | 2 × −3 | −6,0000 |
| `x2·w2` | 0 × 1 | 0,0000 |
| `n` | −6 + 0 + 6,8814 | 0,8814 |
| `o` | tanh(0,8814) | 0,7071 |
| `o − y*` | 0,7071 − 1 | −0,2929 |
| `perte` | (−0,2929)² | 0,0858 |

La passe avant est une évaluation ordinaire, des entrées vers la sortie.

## Dérivées locales

La rétropropagation a besoin d’un petit fait par opération : comment sa sortie varie quand chaque entrée varie, les autres restant fixes. Ces **dérivées locales** sont minuscules et ne changent jamais.

| Opération | Sortie | Dérivée locale par rapport à chaque entrée |
| --- | --- | --- |
| addition | a + b | 1 et 1 |
| multiplication | a · b | b et a |
| puissance | aᵏ | k · aᵏ⁻¹ |
| tanh | tanh(a) | 1 − tanh(a)² |
| sigmoid | σ(a) | σ(a) · (1 − σ(a)) |
| ReLU | max(0, a) | 1 si a > 0, sinon 0 |

La **règle de dérivation en chaîne** dit que le gradient de la perte par rapport à un nœud est égal au gradient qui arrive d’en haut, multiplié par la dérivée locale. Si plusieurs chemins mènent d’un nœud à la perte, leurs contributions s’additionnent.

## La passe arrière

On part du sommet. Le gradient de la perte par rapport à elle-même vaut 1. Puis on parcourt le graphe en sens inverse.

1. **Carré.** `perte = d²` avec `d = o − y*`, donc `∂perte/∂d = 2d = 2 × −0,2929 = −0,5858`.
2. **Soustraction.** `d = o − y*`, dérivée locale 1, donc `∂perte/∂o = −0,5858`.
3. **tanh.** Dérivée locale `1 − o² = 1 − 0,5 = 0,5`, donc `∂perte/∂n = −0,5858 × 0,5 = −0,2929`.
4. **Somme.** L’addition transmet le gradient tel quel : `∂perte/∂b = −0,2929`, et les deux produits reçoivent −0,2929.
5. **Produits.** Pour `x1·w1`, la dérivée locale par rapport à `w1` est `x1`, donc `∂perte/∂w1 = 2 × −0,2929 = −0,5858`. Par rapport à `x1`, c’est `w1`, donc `∂perte/∂x1 = −3 × −0,2929 = 0,8787`.
6. **La seconde entrée.** `∂perte/∂w2 = x2 × −0,2929 = 0`. Comme `x2` est nul, `w2` n’a pour l’instant aucune influence sur la perte, et son gradient le dit exactement.

Chaque gradient a coûté une multiplication. Tout le truc est là.

## Un pas de gradient

La descente de gradient met à jour chaque paramètre ainsi : `p ← p − η · ∂perte/∂p`, où `η` est le taux d’apprentissage. Avec `η = 0.1` :

```text
w1 ← −3.0000 − 0.1 × (−0.5858) = −2.9414
b  ←  6.8814 − 0.1 × (−0.2929) =  6.9107
w2 ←  1.0000 − 0.1 × 0         =  1.0000
```

Refaites la passe avant et la perte tombe de 0,0858 à 0,0515. Appuyez sur **1 pas de gradient** dans le laboratoire et vous verrez exactement ces nombres.

## Pourquoi l’ordre inverse est efficace

Un réseau peut avoir des millions de paramètres mais une seule perte. La différentiation en mode inverse calcule le gradient de cette unique sortie par rapport à toutes les entrées en un seul balayage arrière, pour un coût proche d’une passe avant supplémentaire. La différentiation en mode direct exigerait un balayage par paramètre. Cette asymétrie explique pourquoi le mode inverse, sous le nom de rétropropagation, est la norme pour les réseaux de neurones.

Pour parcourir le graphe en toute sécurité, le moteur trie d’abord les nœuds **topologiquement**, de sorte que chaque nœud n’est traité qu’après tous les nœuds qui dépendent de lui. Le moteur du laboratoire le fait de façon itérative plutôt que récursive, et gère ainsi des graphes de plusieurs dizaines de milliers de nœuds sans faire déborder la pile d’appels.

## Le bug que tout le monde écrit une fois

Si une valeur est utilisée deux fois, par exemple `a · a`, deux chemins distincts reviennent vers `a`, et son gradient doit être la **somme** des deux contributions. Un moteur qui affecte les gradients avec `=` au lieu de les accumuler avec `+=` se trompe ici sans rien dire. Les tests unitaires de ce projet incluent précisément ce cas. Comme les gradients s’accumulent, il faut aussi les remettre à zéro avant chaque nouvelle passe arrière.

## D’un neurone à un réseau

Un perceptron multicouche est un ensemble de neurones disposés en couches, et son graphe est simplement plus grand. Le même moteur, sans aucune règle nouvelle, entraîne les réseaux du terrain de jeu 2D du laboratoire.

- **XOR** ne peut pas être séparé par une seule droite : un réseau sans couche cachée ne peut donc pas l’apprendre. Avec une petite couche cachée, il courbe la frontière de décision à la bonne forme en quelques centaines de pas.
- **tanh contre ReLU.** ReLU est peu coûteuse et ne sature pas pour les entrées positives, mais une unité ReLU dont l’entrée est toujours négative reçoit un gradient nul et cesse d’apprendre. tanh est plus douce sur de très petits réseaux.
- **Taux d’apprentissage.** Trop petit, la perte rampe vers le bas ; trop grand, elle oscille ou diverge. Déplacez le curseur pendant l’entraînement et le graphique de perte montre les deux modes d’échec.

Le schéma du réseau dessine chaque poids comme un trait dont l’épaisseur est l’amplitude et la couleur le signe, de sorte que vous voyez la structure se former à mesure que la perte baisse.

## Vérifier les gradients

Les gradients analytiques peuvent être faux de façon subtile : le moteur se vérifie donc lui-même par des **différences finies centrées** :

```text
∂f/∂x ≈ (f(x + h) − f(x − h)) / 2h,   avec h = 0.000001
```

L’erreur d’approximation décroît comme `h²`, ce qui suffit pour détecter presque toute erreur. Le laboratoire affiche en direct le plus grand écart entre gradients analytiques et numériques, et les tests unitaires exigent un accord à 1e−5 près pour chaque opération, chaque activation et des réseaux allant jusqu’à deux couches cachées de huit neurones.

## Crédits

Le moteur s’inspire de la conception de micrograd d’Andrej Karpathy, publié sous licence MIT : une classe `Value` scalaire, une fermeture par opération et un tri topologique. Cette version est écrite en TypeScript, ajoute sigmoid et ReLU, un tri itératif, un générateur de nombres aléatoires à graine et des tests par différences finies.

Ouvrez le [Laboratoire d’autograd pour réseaux de neurones](/fr/tools/neural-autograd/) et appuyez plusieurs fois sur le bouton de pas. Regarder les gradients changer est le moyen le plus rapide de rendre la règle de dérivation en chaîne évidente.
