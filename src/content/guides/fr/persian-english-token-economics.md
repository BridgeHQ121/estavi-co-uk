---
title: 'Économie des tokens persan–anglais : pourquoi une même phrase coûte plus cher dans certaines langues'
description: 'Comment les tokeniseurs découpent le persan, l’arabe, le chinois et l’anglais, pourquoi un même prompt exige 2 à 3 fois plus de tokens, et ce que cela coûte.'
dek: 'Un modèle est facturé au token, pas au mot. Ce guide suit une consigne d’assistance client à travers trois familles de tokeniseurs et convertit l’écart en livres et en dollars.'
---

Les grands modèles de langage ne voient jamais de lettres ni de mots. Ils voient des **tokens** : des identifiants entiers issus d’un vocabulaire fixe de 100 000 à 250 000 entrées environ. Chaque requête est facturée au token, chaque fenêtre de contexte se mesure en tokens, et chaque budget de latence croît avec le nombre de tokens générés. Si une même consigne exige 71 tokens en anglais et 239 en persan, le produit persan paie donc plus de trois fois plus cher pour le même sens, et fait tenir moins d’un tiers de texte dans la même fenêtre de contexte.

Ce guide explique d’où vient cet écart, son ampleur pour dix langues, et les leviers qui le réduisent réellement.

## Des octets aux tokens

Les tokeniseurs modernes sont entraînés par **encodage par paires d’octets** (BPE) ou par son cousin, le modèle unigramme de SentencePiece. L’entraînement part des octets UTF-8 bruts et fusionne à répétition la paire adjacente la plus fréquente en une nouvelle entrée de vocabulaire. Après assez de fusions, les mots anglais courants comme ` the` ou ` refund` deviennent une seule entrée, tandis que les chaînes rares restent découpées en fragments plus petits, au pire une entrée par octet.

Deux faits découlent directement de cette conception.

1. **Les octets sont le plancher.** UTF-8 stocke les lettres latines sur 1 octet, les lettres persanes et arabes sur 2 octets, et les caractères chinois ou japonais sur 3 octets. Une écriture mal couverte par le vocabulaire retombe vers un token par octet et peut donc coûter plus de tokens qu’elle n’a de caractères.
2. **La fréquence dans les données d’entraînement décide des fusions.** Un tokeniseur entraîné surtout sur de l’anglais apprend de longues fusions anglaises et très peu de fusions persanes. Les vocabulaires plus récents, comme la famille o200k utilisée par GPT-4o, GPT-4.1 et o3, ont été entraînés sur beaucoup plus de texte multilingue et ont appris des fragments non anglais bien plus longs.

Avant toute fusion, un **prétokeniseur** découpe le texte en séquences que les fusions ne peuvent pas franchir : un mot avec son espace initiale, une suite de chiffres, la ponctuation, les espaces. L’estimateur du [Comparateur de tokens et de coûts](/fr/tools/token-cost/) suit les mêmes deux étapes, ce qui explique que ses pastilles s’alignent sur les frontières de mots.

## Ce qui rend le persan particulier

Le persan s’écrit dans une écriture arabe étendue, mais ce n’est pas de l’arabe, et plusieurs de ses particularités coûtent des tokens dans les vocabulaires centrés sur l’anglais.

- **Le séparateur de largeur nulle (ZWNJ, U+200C).** La typographie persane correcte sépare des parties d’un mot sans espace visible : `می‌شود` (« devient »), `کتاب‌ها` (« les livres »). Le ZWNJ est un caractère de 3 octets. Les anciens vocabulaires comme cl100k n’ont jamais appris de fusions à travers lui : l’estimateur montre donc `می‌شود` en six tokens avec cl100k et en deux avec o200k.
- **Des lettres que l’arabe n’utilise pas.** `پ`, `چ`, `ژ` et `گ` sont fréquentes en persan mais rares dans des données d’entraînement dominées par l’arabe, si bien qu’elles cassent les fusions. `پیچیدگی` (« complexité ») vaut sept tokens dans le profil cl100k et trois dans o200k.
- **Une morphologie productive.** Des préfixes et suffixes comme `می`, `ها`, `های` et `ترین` s’accrochent à des milliers de radicaux. Un vocabulaire qui ne connaît que les formes entières des mots fréquents doit découper tout le reste.
- **Deux jeux de chiffres.** Le texte persan emploie souvent des chiffres persans (`۱۲۰`), qui occupent 2 octets chacun et sont rarement fusionnés, là où l’anglais emploie des chiffres ASCII fusionnés par groupes de trois au plus.

Rien de tout cela n’est un défaut du persan. C’est le reflet de ce sur quoi le tokeniseur a été entraîné.

## Un prompt, dix langues

Le comparateur propose la même courte consigne d’assistance client dans les dix langues du site. Les chiffres ci-dessous viennent de l’estimateur, pas des tokeniseurs des fournisseurs, et se lisent avec une marge d’environ ±10 à 15 %.

| Langue | Tokens o200k | vs anglais | Tokens cl100k | vs anglais |
| --- | ---: | ---: | ---: | ---: |
| Anglais | 71 | 1,00× | 71 | 1,00× |
| Chinois (simplifié) | 78 | 1,10× | 121 | 1,70× |
| Espagnol | 84 | 1,18× | 106 | 1,49× |
| Japonais | 88 | 1,24× | 165 | 2,32× |
| Portugais | 89 | 1,25× | 107 | 1,51× |
| Arabe | 90 | 1,27× | 189 | 2,66× |
| Allemand | 91 | 1,28× | 108 | 1,52× |
| Turc | 94 | 1,32× | 129 | 1,82× |
| Français | 97 | 1,37× | 116 | 1,63× |
| Persan | 108 | 1,52× | 239 | 3,37× |

Deux constats ressortent. D’abord, la génération du tokeniseur compte plus que la langue : passer le persan d’un vocabulaire de type cl100k à un vocabulaire de type o200k fait plus que diviser le nombre de tokens par deux. Ensuite, l’écart s’aggrave avec le texte technique. L’exemple de spécification d’architecture du comparateur exige 100 tokens en anglais et 180 en persan avec o200k, mais 391 en persan avec cl100k, soit près de quatre fois le nombre anglais, car le persan technique mêle emprunts rares, chiffres persans et nombreux ZWNJ.

## Des tokens à l’argent

Le modèle de coût du comparateur est volontairement de l’arithmétique simple :

```text
coût d’entrée par requête = tokens d’entrée × prix d’entrée / 1 000 000
coût de sortie par requête = tokens de sortie × prix de sortie / 1 000 000
coût mensuel               = coût par requête × requêtes par jour × 365 / 12
```

Avec la mise en cache des prompts, une part des tokens d’entrée est facturée au tarif réduit du cache plutôt qu’au tarif d’entrée complet.

Prenons un assistant d’assistance client qui envoie le prompt ci-dessus 50 000 fois par jour, et ne regardons que le côté entrée.

- Avec un modèle facturé 3 $ par million de tokens d’entrée et un tokeniseur de type cl100k, l’anglais coûte environ 10,65 $ par jour, soit **324 $ par mois**. Le persan coûte environ 35,85 $ par jour, soit **1 090 $ par mois**.
- Avec un modèle facturé 2 $ par million de tokens d’entrée et un tokeniseur de type o200k, l’anglais coûte environ **216 $ par mois** et le persan environ **329 $ par mois**.

Ce n’est pas le prix catalogue le plus bas qui comble l’essentiel de l’écart, mais le meilleur tokeniseur. C’est pourquoi le comparateur estime les tokens par famille de modèles au lieu d’appliquer un seul décompte à toutes les lignes.

Les tokens de sortie coûtent en général quatre à cinq fois plus que ceux d’entrée, et un modèle qui répond en persan paie aussi le surcoût en tokens sur tout ce qu’il écrit. Le comparateur peut mettre à l’échelle la longueur de sortie attendue selon le ratio mesuré, pour que cela ne soit pas oublié.

## Des leviers qui fonctionnent vraiment

**Mesurez avec votre propre texte.** Les ratios dépendent fortement du domaine. L’arabe juridique, le persan familier et le code avec commentaires en chinois se comportent très différemment. Collez de vrais prompts dans le comparateur, puis confirmez avec les outils de comptage du fournisseur avant d’arrêter un budget.

**Gardez les instructions fixes éligibles au cache.** Un long prompt système identique d’une requête à l’autre est le candidat idéal pour la mise en cache. Un taux de succès du cache de 90 % sur un prompt de 2 000 tokens réduit son coût d’entrée d’environ 80 % chez la plupart des fournisseurs.

**Choisissez la génération de tokeniseur en connaissance de cause.** Si l’essentiel du trafic est en persan ou en arabe, comparez les modèles au coût par sens plutôt qu’au coût par token.

**Normalisez, ne mutilez pas.** Mélanger les `ي` et `ك` arabes avec les `ی` et `ک` persans fragmente le vocabulaire sans aucun bénéfice : normalisez vers les formes persanes. Ne supprimez pas le ZWNJ pour économiser des tokens : il fait partie de l’orthographe correcte, et le retirer change la lecture des mots. Les chiffres ASCII sont raisonnables dans les champs structurés comme les numéros de commande.

**Rédigez les instructions dans la langue qui sert le mieux les utilisateurs.** Écrire le prompt système en anglais et demander des réponses en persan économise des tokens d’entrée, mais le surcoût de sortie demeure, et certains modèles suivent plus fidèlement des instructions dans la langue native. Testez les deux.

## Les limites d’une estimation

Le comparateur n’embarque pas les vocabulaires des fournisseurs. Il applique un ensemble de règles transparent, environ 600 lignes de TypeScript, calibré sur des textes parallèles et verrouillé par des tests unitaires. Il est ainsi rapide, privé et explicable, mais il reste une estimation. Anthropic ne publie pas son tokeniseur actuel : les lignes Claude utilisent donc le profil cl100k comme approximation prudente. Servez-vous des chiffres pour comparer langues et modèles, et des données de facturation du fournisseur pour les factures.

Le [Comparateur de tokens et de coûts](/fr/tools/token-cost/) vous permet de reproduire chaque chiffre de ce guide avec votre propre texte.
