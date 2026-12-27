# ADR 0002 — Um perfil de emissor por instalação

**Situação** — decisão refletida na implementação atual. A validação fiscal depende do ambiente e do emissor.

## Contexto

Permitir que cada integração escolha livremente o prestador e o regime criaria divergências entre a requisição, o certificado e o cadastro. O projeto deve atender tanto quem usa a API configurada por ambiente quanto quem prefere o painel local.

## Decisão

Cada instalação usa um emissor e um certificado ativo. `IssuerProfileProvider` é a porta para resolver o perfil. A composição da aplicação seleciona a fonte pela configuração do modo. O servidor usa `NFSE_ISSUER_*` e o modo local usa o cadastro persistido. Uma nova fonte pode ser ligada nessa fronteira sem alterar a construção da DPS.

- O documento é representado por tipo e valor. O repositório preserva o UUID do contribuinte e as associações existentes.
- Município, inscrição e regime vêm do cadastro. Campos antigos são aceitos se compatíveis. As regras fiscais do conjunto são conferidas antes de alocar a DPS.
- O certificado deve identificar inequivocamente o titular por campos estruturados. Não procure o documento em substrings livres.
- Consultas históricas usam o ambiente original. Uma nova transmissão de cancelamento exige conferir o autor, o ambiente e o certificado.
- O painel bloqueia a troca de documento após a primeira atividade fiscal. Outro emissor requer outra instalação.

## Consequências

O perfil cadastrado por si só não confirma autorização municipal nem enquadramento do serviço. Antes de liberar a instalação, valide a migração, a identidade no A1, os XML assinados, as permissões, o acesso por contribuinte e o ambiente de destino. Consulte [a situação do perfil](../IMPLEMENTATION_STATUS_ISSUER.md).
