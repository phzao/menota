# MeNota — NFS-e Nacional

[![CI](https://github.com/phzao/menota/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/phzao/menota/actions/workflows/ci.yml)
[![Node.js 26.15.1](https://img.shields.io/badge/Node.js-26.15.1-417e38)](.nvmrc)
[![Licença Apache 2.0](https://img.shields.io/badge/licen%C3%A7a-Apache%202.0-2255a4)](LICENSE)

Emita, consulte e cancele notas fiscais de serviço pelo padrão nacional. Use o painel local ou integre seu sistema à API. Cada instalação atende um emissor com CPF ou CNPJ e certificado digital A1.

## Configuração em homologação

O assistente começa em homologação, onde as notas não têm validade fiscal. Selecione uma imagem para ver os detalhes.

| 1. Início do cadastro                                                                                             | 2. Dados do emissor                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [![Formulário inicial da empresa](docs/images/assistente-1.webp)](docs/images/assistente-1.webp)                  | [![Cadastro com CNPJ fictício, município e regime tributário](docs/images/assistente-2.webp)](docs/images/assistente-2.webp)       |
| **3. Verificação do certificado A1**                                                                              | **4. Cadastro do serviço**                                                                                                         |
| [![O painel recusa o certificado de outro titular](docs/images/assistente-3.webp)](docs/images/assistente-3.webp) | [![Modelo de serviço com descrição, código nacional e dados do ISS](docs/images/assistente-4.webp)](docs/images/assistente-4.webp) |

Na terceira tela, o assistente recusa o certificado porque o titular difere do emissor cadastrado. Com o A1 correto, você pode salvar o serviço e concluir a configuração.

**5. Configuração concluída**

![Empresa, certificado e serviço configurados em homologação](docs/images/assistente-5.webp)

## Arquitetura

O painel Next.js e os sistemas integrados usam a mesma API NestJS. A API valida as permissões, reserva a numeração da Declaração de Prestação de Serviços (DPS) no PostgreSQL e encerra a transação antes de se comunicar com a SEFIN.

```mermaid
flowchart TD
    P["Painel local · Next.js"] --> A["API · NestJS e Fastify"]
    I["Sistema integrado"] --> A
    A --> R["Reserva da operação e do número da DPS"]
    R --> B[("PostgreSQL")]
    R --> D["Assinatura com A1 e validação por XSD"]
    D --> T["Transmissão por mTLS"]
    T --> S["SEFIN Nacional"]
    S --> C["Classificação da resposta"]
    T -->|Falha de transporte| U["Resultado incerto"]
    C --> B
    U --> B
```

Se a conexão cair após o envio, a SEFIN pode já ter autorizado a nota. O MeNota preserva a operação como `uncertain` e permite consultar o resultado pela mesma DPS. A chave de idempotência evita que uma repetição da solicitação crie outra operação para a mesma credencial.

Consulte o [mapa dos módulos e das transações](docs/ARCHITECTURE.md).

Os certificados públicos da ICP-Brasil (raízes e ACs) já vêm no projeto, em `apps/api/certs/icp-brasil/`. Você não precisa baixar nada para instalar. Para saber de onde vieram, conferir ou atualizar, veja [Cadeia de confiança](docs/USAGE.md#cadeia-de-confiança).

## Escolha como usar

| Objetivo                                                  | Caminho                                                                                      |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Emitir pelo navegador                                     | [Guia de instalação local](docs/LOCAL_GUIDE.md)                                              |
| Integrar um sistema, gerar credenciais ou usar o terminal | [Manual da API](docs/USAGE.md)                                                               |
| Atualizar uma instalação que usava `db:push`              | [Migrações e bancos existentes](docs/USAGE.md#banco-de-dados)                                |
| Avaliar uma versão antes de liberar a emissão             | [Critérios de aceite](docs/ACCEPTANCE.md) e [validação de ponta a ponta](docs/VALIDATION.md) |

## Painel local

Com o Docker e o Compose instalados, abra um terminal na raiz do projeto e execute os comandos abaixo.

```sh
docker compose up -d --build
docker compose ps
```

Abra [localhost:3000](http://localhost:3000). Cadastre o emissor, carregue o certificado e crie o primeiro modelo de serviço. O painel começa em homologação. O Compose configura o banco e a API e publica apenas o painel na interface local. Não é preciso editar um `.env` para esse modo.

**O painel local não exige login.** Use um computador de confiança e mantenha o painel restrito a ele. Quem tiver acesso ao painel poderá administrar o emissor.

## O que a versão oferece

- Preparação e assinatura da DPS, validação por XSD e envio à SEFIN.
- Consulta por operação, histórico das tentativas, XML autorizado e DANFSe em PDF.
- Cancelamento pela API e sincronização de cancelamentos feitos no portal.
- Substituição pela API, reconciliação de resultados incertos e resolução com evidência.
- Modelos de serviço, verificação do certificado, permissões e cópia de segurança no modo local.

A emissão real e o cancelamento foram exercitados em uma versão anterior da API. A versão com painel ainda precisa da validação completa em máquina limpa e com a SEFIN. Consulte as [pendências do protocolo](docs/PROTOCOL_CHECKLIST.md). **Se o resultado de uma emissão for incerto, consulte a operação antes de qualquer outra ação.** Não gere outra DPS para tentar descobrir o resultado.

## Desenvolvimento

Use Node.js 26.15.1, pnpm 10, PostgreSQL 16, OpenSSL e `xmllint`. Para desenvolver a API no modo servidor, comece na raiz do projeto.

```sh
pnpm install
cp apps/api/.env.example apps/api/.env
docker compose -f compose.dev.yaml up -d
pnpm --filter @nfse/api secrets:generate
```

Preserve o `.env` existente se já houver um. Configure as variáveis conforme o [manual](docs/USAGE.md), confira o banco de destino e só então aplique as migrações.

```sh
pnpm --filter @nfse/api db:migrate
pnpm dev:api
```

A API usa por padrão [127.0.0.1:3001](http://127.0.0.1:3001/v1/health). O painel em `apps/manager` usa Next.js e precisa da API em modo local para administrar a instalação. O servidor NestJS em `apps/api` pode ser usado de forma independente.

## Testes

Execute os comandos na raiz do projeto. Os testes unitários cobrem regras fiscais e estados da operação. Os testes do painel verificam formulários e ações. A integração usa PostgreSQL 16 e testa, entre outros casos, solicitações simultâneas com a mesma chave e falhas de transmissão.

**Use um banco descartável.** Com Docker, o Testcontainers cria o banco automaticamente. Se definir `TEST_DATABASE_URL`, a suíte limpará tabelas nesse banco. Confira o [guia de testes](docs/TESTING.md).

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm --filter @nfse/api test:integration
pnpm build
```

## Segurança

O painel local permite administrar a instalação sem login. Mantenha-o acessível apenas no computador de confiança. Guarde o certificado A1, as credenciais e os backups fora do repositório. Para relatar uma vulnerabilidade em privado, consulte a [política de segurança](SECURITY.md).

O CI executa `pnpm audit --prod` e falha quando encontra uma vulnerabilidade conhecida nas dependências de produção. O Gitleaks verifica a presença de segredos no código.

## Para contribuir

Leia as [regras do projeto](AGENTS.md), o [guia de contribuição](CONTRIBUTING.md), a [arquitetura](docs/ARCHITECTURE.md) e a [política de segurança](SECURITY.md). Veja também o [histórico de alterações](CHANGELOG.md) e os [testes](docs/TESTING.md).

## Autor

Desenvolvido e mantido por **Paulo Henrique Pacheco Botelho**. Para conversar sobre o MeNota, parcerias ou oportunidades profissionais, [fale comigo pelo LinkedIn](https://www.linkedin.com/in/paulohenriquepachecobotelho/).

## ☕ Apoie o projeto

Se o MeNota economizou algumas horas do seu trabalho e você quiser me pagar um café, escolha o valor e envie um Pix. O apoio é opcional.

<p align="center">
  <img src="docs/images/pix.png" alt="QR Code Pix para apoiar o MeNota com valor livre" width="180" height="180">
  <br>
  Confira o recebedor antes de confirmar o Pix<br>
  <strong>SUPER TECNOLOGIA</strong> · Nu Pagamentos
</p>

<details>
<summary>Está no celular? Copie a chave Pix aleatória</summary>

```text
9d22be74-96ca-416c-946a-cd267c1cdb8e
```

</details>

## Licença

O MeNota é distribuído sob a [licença Apache 2.0](LICENSE). Consulte também os [avisos do projeto](NOTICE).
