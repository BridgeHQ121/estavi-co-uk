---
title: 'Árvores de Merkle e logs verificáveis: provas com poucos hashes'
description: 'Como árvores de Merkle tornam um log verificável: SHA-256, provas de inclusão, separação de domínio da RFC 6962, o problema do nó ímpar e usos reais.'
dek: 'Uma raiz de Merkle é uma impressão digital de 32 bytes de um log inteiro. Este guia mostra como provar que um registro está nele sem revelar nem baixar o restante.'
---

Imagine que uma empresa mantém um log de auditoria de cada ação administrativa, que um registro público lista cada versão de software que ela assinou ou que uma autoridade certificadora registra cada certificado TLS que emitiu. Quem está de fora precisa de duas garantias sobre esse log: que um registro específico realmente está nele e que ninguém reescreveu a história em silêncio. Enviar o log inteiro a todos é impraticável. Uma **árvore de Merkle** resolve os dois problemas com no máximo alguns quilobytes de hashes.

O [Verificador de Provas de Merkle](/pt/tools/merkle-verifier/) monta árvores de verdade no seu navegador. Este guia explica o que ele está fazendo.

## Hashes como impressões digitais

Uma função de hash criptográfica como o **SHA-256** mapeia qualquer entrada para uma saída fixa de 32 bytes. Três propriedades importam aqui.

- **Determinística.** A mesma entrada sempre dá o mesmo hash.
- **Avalanche.** Mudar um único bit da entrada muda cerca de metade dos bits da saída.
- **Resistente a colisões.** Ninguém sabe como encontrar duas entradas diferentes com o mesmo hash SHA-256.

Juntas, elas fazem o hash funcionar como uma impressão digital: se dois hashes coincidem, as entradas coincidem.

## Montando a árvore

Calcule o hash de cada registro para obter as **folhas**. Depois emparelhe as folhas da esquerda para a direita e calcule o hash de cada par para obter o nível seguinte. Repita até sobrar um só hash: a **raiz de Merkle**.

```text
                 raiz = H(H01 ‖ H23)
                /                    \
        H01 = H(L0 ‖ L1)       H23 = H(L2 ‖ L3)
          /        \             /        \
       L0 = H(r0) L1 = H(r1)  L2 = H(r2) L3 = H(r3)
```

Aqui `‖` significa concatenação. A raiz depende de cada byte de cada registro e da ordem deles. Publique a raiz, ou assine-a, e você se comprometeu com o log inteiro em 32 bytes.

## Provas de inclusão

Para provar que o registro `r2` está no log, você não precisa dos outros registros. Basta os **irmãos** ao longo do caminho de `r2` até a raiz: `L3` e depois `H01`. O verificador recalcula:

```text
L2    = H(r2)
H23   = H(L2 ‖ L3)     irmão à direita
raiz  = H(H01 ‖ H23)   irmão à esquerda
```

Se o resultado for igual à raiz publicada, `r2` está no log nessa posição. A prova cresce com o logaritmo do tamanho do log: um log com um milhão de entradas precisa de apenas 20 hashes irmãos, 640 bytes, para provar qualquer entrada.

Cada irmão deve ser marcado com seu lado, porque `H(a ‖ b)` e `H(b ‖ a)` são diferentes. Um verificador cuidadoso também confere se a sequência de lados corresponde ao índice da folha e ao tamanho da árvore declarados. Do contrário, uma prova válida para uma posição poderia ser apresentada como prova de outra. O verificador do instrumento faz essa checagem e reporta a incompatibilidade de posição separadamente de uma raiz errada.

## Separação de domínio: folhas não são nós

A árvore ingênua acima tem uma fraqueza sutil. Um nó interno é o hash de 64 bytes, dois hashes filhos. Se alguém enviar esses mesmos 64 bytes como um *registro*, o hash da folha será igual ao hash do nó interno, e uma prova forjada pode apresentar um nó interno como se fosse uma folha. Isso é um ataque de **segunda pré-imagem** à estrutura da árvore, não ao SHA-256 em si.

A **RFC 6962**, a especificação por trás do Certificate Transparency, corrige isso com um prefixo de um byte:

```text
hash da folha = SHA-256(0x00 ‖ registro)
nó interno    = SHA-256(0x01 ‖ esquerda ‖ direita)
```

Agora uma folha nunca pode colidir com um nó interno, porque suas entradas começam com bytes diferentes. O instrumento permite desligar a separação de domínio para ver como todos os hashes mudam, mas logs em produção devem sempre mantê-la ligada.

## O problema do nó ímpar

O que acontece quando um nível tem um número ímpar de nós? Uma resposta histórica comum era **duplicar** o último nó e calcular o hash dele consigo mesmo. Isso cria um problema real: as listas `[a, b, c]` e `[a, b, c, c]` produzem exatamente a mesma raiz, de modo que dois logs diferentes compartilham um único compromisso. Uma vulnerabilidade conhecida de 2012, a CVE-2012-2459, nasceu exatamente dessa ambiguidade em um sistema amplamente utilizado.

A RFC 6962 a evita dividindo a lista na maior potência de dois menor que seu comprimento, o que equivale a **promover** um último nó isolado ao nível seguinte sem alteração. O instrumento oferece as duas regras lado a lado. Escolha a regra de duplicação com três folhas e depois acrescente uma quarta folha idêntica à terceira: a raiz não muda. Com a regra de promoção, ela muda.

## Detectando adulteração

Como cada hash interno depende de seus filhos, alterar um registro altera exatamente um caminho: a folha, cada ancestral e a raiz. Todo o resto permanece idêntico. No laboratório de adulteração do instrumento, sele uma linha de base, edite uma folha e o caminho alterado fica carmesim até o topo, enquanto as subárvores intocadas continuam verdes. Com 16 folhas, uma edição altera 5 dos 31 hashes.

É também por isso que apenas a raiz basta para detectar adulteração. Quem tem em mãos a raiz assinada de ontem consegue perceber que um log reescrito não confere mais com ela.

## Onde as árvores de Merkle são usadas

- **Certificate Transparency.** As autoridades certificadoras enviam cada certificado a logs públicos somente de acréscimo, definidos pela RFC 6962 e por sua sucessora, a RFC 9162. Os navegadores exigem prova de que um certificado foi registrado, e monitores vigiam os logs em busca de certificados que ninguém solicitou.
- **Transparência da cadeia de suprimentos de software.** Serviços de assinatura registram cada assinatura em um log de transparência público, de modo que uma chave de assinatura comprometida ou uma versão maliciosa deixe um rastro permanente e verificável.
- **Logs de auditoria invioláveis.** Sistemas internos acrescentam ações administrativas a um log de Merkle e publicam ou arquivam a raiz regularmente. Um auditor pode provar depois que um registro existia em determinado momento.
- **Anti-entropia em bancos de dados distribuídos.** As réplicas comparam árvores de Merkle de suas faixas de chaves e trocam apenas as subárvores cujos hashes diferem, em vez de cada linha.
- **Controle de versão.** O Git armazena árvores de hashes endereçadas por conteúdo, um parente próximo da mesma ideia.

## O que uma raiz não prova

Uma prova de Merkle mostra que um registro está no log descrito por uma raiz. Ela não mostra que essa raiz é a mesma que todos os outros veem. Por isso, sistemas de transparência reais assinam suas raízes, as publicam amplamente e usam **provas de consistência** para mostrar que cada nova raiz estende a anterior sem reescrevê-la. Os verificadores também trocam raízes entre si, para que um log não possa exibir histórias diferentes a pessoas diferentes.

A codificação também importa. Calcule o hash de uma representação em bytes precisa e canônica de cada registro, porque duas serializações dos mesmos dados produzem folhas diferentes.

## Experimente

Abra o [Verificador de Provas de Merkle](/pt/tools/merkle-verifier/), carregue a predefinição de transparência de certificados, selecione uma folha e envie a prova dela ao verificador independente. Depois altere um caractere da prova e veja o verificador rejeitá-la.
