# Perfil do emissor — situação da implementação

A API resolve um único CPF ou CNPJ por instalação. O cadastro pode vir do ambiente do servidor ou do banco no modo local. Consulte a [decisão de arquitetura](adr/0002-issuer-profile.md).

## O que já existe

- Cadastro de documento e tipo, validação de dígitos, representação de CPF e CNPJ e geração da inscrição da DPS conforme o titular.
- Reconhecimento de CNPJ alfanumérico no domínio. A compatibilidade depende do campo e da versão do XSD.
- Conferência de identidade entre contribuinte, perfil e certificado com leitura estruturada de `serialNumber` e `otherName`.
- Verificação dos campos legados e cálculo do resumo normalizado. A validação tributária acontece depois da consulta de idempotência para requisições já submetidas.
- Acesso por contribuinte e permissões. A credencial do painel resolve o emissor configurado. Integrações têm vínculo explícito.
- Controle de emissão em produção, histórico por ambiente e registro do certificado que assinou o documento.

## Atualização de uma instalação

1. Preserve o banco e o arquivo de configuração. Identifique instalações feitas com `db:push`.
2. Troque `NFSE_EXPECTED_CNPJ` por `NFSE_ISSUER_DOCUMENT`. Confira os [campos obrigatórios](USAGE.md#configuração-do-servidor).
3. Verifique se o antigo campo `cnpj` virou `document`, se `document_type` foi preenchido e se os UUIDs permanecem associados às chaves. Não trunque a tabela.
4. Confira as raízes da ICP-Brasil antes de iniciar o servidor com A1 configurado.
5. Valide leitura de operações antigas, retentativa com a mesma chave, rejeição de emissor divergente e cancelamento com o mesmo titular.

## Evidência pendente

O fluxo anterior com CNPJ não demonstra compatibilidade com todos os perfis de CPF, CNPJ alfanumérico ou certificados de outras autoridades. Confira os campos do A1, o XSD aplicável, a situação municipal, a assinatura e a conexão no ambiente escolhido. Registre somente evidências anonimizadas. Veja [critérios de aceite](ACCEPTANCE.md).
