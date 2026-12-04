---
title: 'Arbres de Merkle et journaux vérifiables : prouver l’existence d’un enregistrement en quelques hachages'
description: 'Comment un arbre de Merkle rend un journal vérifiable : SHA-256, preuves d’inclusion, séparation des domaines RFC 6962, nœud impair et usages réels.'
dek: 'Une racine de Merkle est l’empreinte de 32 octets d’un journal entier. Ce guide montre comment prouver qu’un enregistrement s’y trouve sans révéler ni télécharger le reste.'
---

Imaginons qu’une entreprise tienne un journal d’audit de chaque action d’administration, qu’un registre public liste chaque version logicielle qu’elle a signée, ou qu’une autorité de certification consigne chaque certificat TLS qu’elle a émis. Les tiers attendent de ce journal deux garanties : qu’un enregistrement précis s’y trouve réellement, et que personne n’a discrètement réécrit l’histoire. Envoyer le journal entier à tout le monde n’est pas praticable. Un **arbre de Merkle** résout les deux problèmes avec, au plus, quelques kilo-octets de hachages.

Le [Vérificateur de preuves de Merkle](/fr/tools/merkle-verifier/) construit de vrais arbres dans votre navigateur. Ce guide explique ce qu’il fait.

## Les hachages comme empreintes

Une fonction de hachage cryptographique comme **SHA-256** associe à toute entrée une sortie fixe de 32 octets. Trois propriétés comptent ici.

- **Déterministe.** La même entrée donne toujours le même hachage.
- **Avalanche.** Changer un seul bit de l’entrée change environ la moitié des bits de la sortie.
- **Résistante aux collisions.** Personne ne sait trouver deux entrées différentes ayant le même hachage SHA-256.

Ensemble, elles font qu’un hachage sert d’empreinte : si deux hachages coïncident, les entrées coïncident.

## Construire l’arbre

Hachez chaque enregistrement pour obtenir les **feuilles**. Appariez ensuite les feuilles de gauche à droite et hachez chaque paire pour obtenir le niveau supérieur. Répétez jusqu’à ce qu’il ne reste qu’un hachage : la **racine de Merkle**.

```text
                 racine = H(H01 ‖ H23)
                /                    \
        H01 = H(L0 ‖ L1)       H23 = H(L2 ‖ L3)
          /        \             /        \
       L0 = H(r0) L1 = H(r1)  L2 = H(r2) L3 = H(r3)
```

Ici `‖` désigne la concaténation. La racine dépend de chaque octet de chaque enregistrement, et de leur ordre. Publiez la racine, ou signez-la, et vous vous êtes engagé sur le journal entier en 32 octets.

## Preuves d’inclusion

Pour prouver que l’enregistrement `r2` figure dans le journal, vous n’avez pas besoin des autres enregistrements. Il vous faut seulement les **frères** le long du chemin de `r2` à la racine : `L3`, puis `H01`. Le vérificateur recalcule :

```text
L2     = H(r2)
H23    = H(L2 ‖ L3)     frère à droite
racine = H(H01 ‖ H23)   frère à gauche
```

Si le résultat égale la racine publiée, `r2` figure dans le journal à cette position. La preuve croît comme le logarithme de la taille du journal : un journal d’un million d’entrées n’exige que 20 hachages frères, soit 640 octets, pour prouver n’importe quelle entrée.

Chaque frère doit être étiqueté de son côté, car `H(a ‖ b)` et `H(b ‖ a)` sont différents. Un vérificateur rigoureux contrôle aussi que la suite des côtés correspond à l’indice de feuille et à la taille d’arbre annoncés. Sinon, une preuve valide pour une position pourrait être présentée comme preuve pour une autre. Le vérificateur de l’instrument effectue ce contrôle et signale une position incohérente séparément d’une mauvaise racine.

## Séparation des domaines : les feuilles ne sont pas des nœuds

L’arbre naïf ci-dessus a une faiblesse subtile. Un nœud interne est le hachage de 64 octets, deux hachages enfants. Si quelqu’un soumet ces mêmes 64 octets comme *enregistrement*, son hachage de feuille égale celui du nœud interne, et une preuve forgée peut présenter un nœud interne comme une feuille. C’est une attaque de **seconde préimage** sur la structure de l’arbre, pas sur SHA-256 lui-même.

La **RFC 6962**, la spécification derrière Certificate Transparency, corrige cela par un préfixe d’un octet :

```text
hachage de feuille = SHA-256(0x00 ‖ enregistrement)
nœud interne       = SHA-256(0x01 ‖ gauche ‖ droite)
```

Une feuille ne peut désormais jamais entrer en collision avec un nœud interne, puisque leurs entrées commencent par des octets différents. L’instrument vous permet de désactiver la séparation des domaines pour voir comment chaque hachage change, mais les journaux en production devraient toujours la garder activée.

## Le piège du nœud impair

Que se passe-t-il quand un niveau compte un nombre impair de nœuds ? Une réponse historique courante consistait à **dupliquer** le dernier nœud et à le hacher avec lui-même. Cela crée un vrai problème : les listes `[a, b, c]` et `[a, b, c, c]` produisent exactement la même racine, et deux journaux différents partagent donc un même engagement. Une vulnérabilité bien connue de 2012, CVE-2012-2459, est née précisément de cette ambiguïté dans un système largement déployé.

La RFC 6962 l’évite en scindant la liste à la plus grande puissance de deux strictement inférieure à sa longueur, ce qui équivaut à **promouvoir** tel quel un dernier nœud isolé au niveau suivant. L’instrument propose les deux règles côte à côte. Choisissez la règle de duplication avec trois feuilles, puis ajoutez une quatrième feuille identique à la troisième : la racine ne change pas. Avec la règle de promotion, elle change.

## Détecter la falsification

Comme chaque hachage interne dépend de ses enfants, modifier un enregistrement change exactement un chemin : sa feuille, chaque ancêtre et la racine. Tout le reste reste identique. Dans le laboratoire de falsification de l’instrument, scellez une référence, modifiez une feuille, et le chemin modifié passe au cramoisi jusqu’en haut tandis que les sous-arbres intacts restent verts. Avec 16 feuilles, une modification change 5 des 31 hachages.

C’est aussi la raison pour laquelle la racine seule suffit à détecter une falsification. Quiconque détient la racine signée de la veille peut constater qu’un journal réécrit ne lui correspond plus.

## Où l’on utilise les arbres de Merkle

- **Certificate Transparency.** Les autorités de certification soumettent chaque certificat à des journaux publics en ajout seul, définis par la RFC 6962 et sa successeur, la RFC 9162. Les navigateurs exigent la preuve qu’un certificat a été journalisé, et des moniteurs surveillent les journaux à la recherche de certificats que personne n’a demandés.
- **Transparence de la chaîne d’approvisionnement logicielle.** Des services de signature consignent chaque signature dans un journal de transparence public : une clé de signature compromise ou une version malveillante laisse ainsi une trace permanente et vérifiable.
- **Journaux d’audit inviolables.** Des systèmes internes ajoutent les actions d’administration à un journal de Merkle et publient ou archivent régulièrement la racine. Un auditeur peut ensuite prouver qu’un enregistrement existait à un instant donné.
- **Anti-entropie dans les bases de données distribuées.** Les réplicas comparent les arbres de Merkle de leurs plages de clés et n’échangent que les sous-arbres dont les hachages diffèrent, plutôt que chaque ligne.
- **Gestion de versions.** Git stocke des arbres de hachages adressés par contenu, proche parent de la même idée.

## Ce qu’une racine ne prouve pas

Une preuve de Merkle montre qu’un enregistrement figure dans le journal décrit par une racine. Elle ne montre pas que cette racine est celle que tout le monde voit. Les vrais systèmes de transparence signent donc leurs racines, les publient largement et utilisent des **preuves de cohérence** pour montrer que chaque nouvelle racine prolonge la précédente sans la réécrire. Les vérificateurs échangent aussi leurs racines entre eux, afin qu’un journal ne puisse pas présenter des historiques différents à des personnes différentes.

L’encodage compte aussi. Hachez une représentation en octets précise et canonique de chaque enregistrement, car deux sérialisations des mêmes données produisent des feuilles différentes.

## À vous de jouer

Ouvrez le [Vérificateur de preuves de Merkle](/fr/tools/merkle-verifier/), chargez le préréglage de transparence des certificats, sélectionnez une feuille et envoyez sa preuve au vérificateur indépendant. Modifiez ensuite un caractère de la preuve et regardez le vérificateur la rejeter.
