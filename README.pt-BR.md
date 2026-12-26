# NFS-e Nacional

Base open-source independente para uma API NestJS de integração direta com o governo, acompanhada de uma estrutura Next.js opcional.

**Estado: fluxo de emissão implementado apenas para homologação. Não está pronto para produção.** Veja os bloqueios em aberto em [`docs/PROTOCOL_CHECKLIST.md`](docs/PROTOCOL_CHECKLIST.md).

## Inicialização

Instale Node.js 26.15.1, pnpm 10, PostgreSQL 16+ e as ferramentas `openssl` e `xmllint` (`libxml2-utils`). Execute `pnpm install`, copie `apps/api/.env.example` para `apps/api/.env` e `apps/manager/.env.example` para `apps/manager/.env.local`. Gere os segredos das API keys com `pnpm --filter @nfse/api secrets:generate` e cole as duas linhas no `apps/api/.env`. Suba o PostgreSQL de desenvolvimento com `docker compose -f compose.dev.yaml up -d` e aplique as migrações com `pnpm --filter @nfse/api db:migrate`. Inicie `pnpm dev:api` e `pnpm dev:manager` em terminais separados.

Crie as chaves de acesso:

```sh
pnpm --filter @nfse/api credential:create <CPF_OU_CNPJ>            # integração: emitir e cancelar
pnpm --filter @nfse/api credential:create <CPF_OU_CNPJ> --operator # também resolve operações
pnpm --filter @nfse/api credential:create <CPF_OU_CNPJ> --admin    # todas as permissões, inclusive /v1/certificate
```

A tabela completa de permissões está em [`docs/USAGE.md`](docs/USAGE.md#credentials).

O Swagger está em `/api/docs` e o health check em `/v1/health`. Nenhum certificado, credencial ou dado de contribuinte deve ser versionado.

O projeto segue as camadas controller → service → domain port → repository/infra; services dependem de portas injetadas e somente repositories acessam o banco. O Manager ainda não possui funções fiscais.

Configuração, credenciais e sondas: [`docs/USAGE.md`](docs/USAGE.md). Regras para contribuições: [`AGENTS.md`](AGENTS.md). Histórico: [`CHANGELOG.md`](CHANGELOG.md). Não publique o certificado nem a senha.
