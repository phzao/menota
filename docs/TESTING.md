# Testes e verificações

Execute os comandos na raiz. Use dados sintéticos e um banco descartável, separado do banco da instalação. A suíte de integração trunca tabelas e pode criar e excluir bancos auxiliares.

## Verificações gerais

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
```

O comando `format:check` apenas verifica a formatação. Revise alterações de dependências e o arquivo de versões antes de integrar.

## API

```sh
pnpm --filter @nfse/api test
pnpm --filter @nfse/api test:integration
```

Os arquivos `*.spec.ts` próximos ao código exercitam regras puras, configuração, formatos, classificadores e mapeadores. A integração em `apps/api/test` usa PostgreSQL real. Por padrão, Testcontainers inicia um banco com Docker. Sem Docker, configure `TEST_DATABASE_URL` para uma base exclusiva de teste. O usuário precisa criar bancos para as suítes de migração e comparação de estrutura.

O banco deve estar vazio ou com o histórico de migrações correspondente. Uma instalação antiga criada por `db:push` precisa de [tratamento próprio](USAGE.md#banco-de-dados). As suítes locais limpam chaves da API porque usam segredos diferentes. Confirme o destino antes de executar.

Os testes de ferramentas dependem de `openssl` e `xmllint` no `PATH`. Verifique se algum cenário foi ignorado. As simulações do governo não comprovam aceitação pela SEFIN.

| Área                                       | Arquivos em `apps/api/test/`                                      |
| ------------------------------------------ | ----------------------------------------------------------------- |
| Migração e comparação de bancos            | `migrations.int-spec.ts`, `baseline.int-spec.ts`                  |
| Backup automático antes das migrações      | `pre-migration-backup.int-spec.ts`                                |
| Assinatura e validação de esquema          | `dps-signing-tools.int-spec.ts`                                   |
| Emissão, concorrência e persistência       | `issuance.service.int-spec.ts`, `issuance.repository.int-spec.ts` |
| Cancelamento, sincronização e substituição | `events.service.int-spec.ts`                                      |
| Configuração e credencial administrativa   | `local-settings.int-spec.ts`, `panel-credential.int-spec.ts`      |
| Fluxo local e modelos                      | `local-flow.int-spec.ts`, `service-templates.int-spec.ts`         |
| Recuperação e decisão de série             | `restore-numbering.int-spec.ts`                                   |

## Casos que merecem atenção

- Duas instâncias recebem a mesma chave. Apenas uma pode transmitir.
- O processo é interrompido após reservar o envio ou receber a autorização. A consulta deve recuperar o resultado sem retransmitir.
- Uma resposta atrasada chega depois de vencer a reserva. Ela não deve sobrescrever uma decisão posterior.
- A assinatura foi alterada, o certificado está indisponível ou o titular diverge. Verifique o bloqueio e a preservação do XML.
- O cliente repete uma solicitação antiga com regra tributária alterada. Exercite o endpoint pelo HTTP, além do service e do controller.
- Uma nota cancelada no portal tem substituição assinada. Confira o descarte antes de assumir a transmissão.
- Uma instalação muda de ambiente. Registre no gateway simulado qual ambiente foi consultado.

## Painel

```sh
pnpm --filter @nfse/manager test
```

Os testes em `apps/manager/test/*.test.mjs` usam o executor do Node.js 26.15.1. Abrangem origem, navegação, assistente, mensagens, documentos, valores, datas, filtros e ações disponíveis. Confira formulários, downloads e ações de servidor no navegador.

## Evidências de liberação

Registre a revisão, o ambiente, os comandos, os casos ignorados e os resultados. Consulte [ACCEPTANCE.md](ACCEPTANCE.md) e [VALIDATION.md](VALIDATION.md). A restauração integral usa `pg_dump` e `pg_restore` e precisa de verificação isolada. Nunca inclua dados de um contribuinte nas evidências públicas.
