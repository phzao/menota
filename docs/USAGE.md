# Manual da API e da instalação

Execute os comandos a partir da raiz do repositório. Os valores entre sinais de menor e maior representam entradas que você deve substituir. Use um terminal privado para gerar credenciais.

## Modos de execução

| Característica     | Local                           | Servidor                                  |
| ------------------ | ------------------------------- | ----------------------------------------- |
| Seleção            | `ME_NOTA_MODE=local` no Compose | `ME_NOTA_MODE=server` ou variável ausente |
| Emissor e ambiente | Assistente e banco              | `apps/api/.env`                           |
| A1                 | Volume da API e senha cifrada   | Arquivo e senha configurados              |
| Credenciais        | Geração local e painel          | Comandos da API                           |
| Leiaute            | Escolhido pelo ambiente         | `NFSE_DPS_XSD_PATH`                       |
| Interface          | [Painel local](LOCAL_GUIDE.md)  | Cliente HTTP da integração                |

Use Node.js 26.15.1, pnpm 10, PostgreSQL 16, OpenSSL e `xmllint`. Para backup e restauração, instale `pg_dump` e `pg_restore` da mesma versão principal do servidor. Outra versão é recusada. A imagem da API inclui essas ferramentas. No Ubuntu, `xmllint` faz parte de `libxml2-utils`.

## Cadeia de confiança

A API só aceita um A1 emitido dentro da ICP-Brasil. Para isso, o projeto traz os certificados públicos das raízes e das autoridades certificadoras (ACs) em `apps/api/certs/icp-brasil/`. O arquivo `trust.json` lista cada um com seu SHA-256. Esses certificados entram na imagem da API durante o build. Quem instala não precisa fazer nada.

### Origem

Todos os arquivos vêm do repositório oficial do ITI:

- [Arquivo único compactado com os certificados das ACs da ICP-Brasil](https://www.gov.br/iti/pt-br/assuntos/repositorio/certificados-das-acs-da-icp-brasil-arquivo-unico-compactado), que inclui raízes e ACs intermediárias.
- [Repositório da AC Raiz](https://www.gov.br/iti/pt-br/assuntos/repositorio/repositorio-ac-raiz), com cada raiz em separado.

Nunca adicione o arquivo `.pfx` do emissor ou qualquer chave privada a essa pasta.

### Conferir

Liste o que está incluído, com validade e impressão digital SHA-256:

```sh
pnpm --filter @nfse/api certs:list
```

Para conferir uma raiz, baixe o mesmo arquivo no repositório da AC Raiz e compare a impressão digital:

```sh
openssl x509 -noout -fingerprint -sha256 -in ICP-Brasilv5.crt
```

O valor deve ser igual ao mostrado por `certs:list`.

### Atualizar ou corrigir

Quando o ITI publicar uma nova raiz ou AC, ou se a conferência não bater:

1. Baixe o arquivo único compactado no link acima e descompacte em uma pasta.
2. Registre a pasta inteira. Os certificados autoassinados entram como raiz e os demais como intermediários. Os vencidos são ignorados.

   ```sh
   pnpm --filter @nfse/api certs:add /caminho/da/pasta
   ```

3. Se precisar remover um certificado divergente, apague o arquivo e a entrada correspondente em `trust.json` antes de registrar de novo.
4. Recrie a imagem: `docker compose up -d --build`.

Também é possível registrar um arquivo só, indicando o papel quando necessário: `certs:add /caminho/raiz.crt root` ou `certs:add /caminho/ac.crt intermediate`.

### Erros

- `certificate_chain_untrusted`: a cadeia do A1 não chega a uma raiz incluída. Normalmente falta a AC que emitiu o certificado, quando ela não vem dentro do `.pfx`. Atualize os certificados como descrito acima.
- `trust_store_invalid`: um arquivo da pasta não confere com o SHA-256 registrado em `trust.json`. Refaça a atualização.

A inspeção verifica abertura do PKCS#12, correspondência entre chave e certificado, período de validade, titular estruturado, usos e cadeia. A lista de certificados revogados (LCR) precisa ter assinatura válida e estar vigente. O sistema usa o intervalo entre `thisUpdate` e `nextUpdate`. Uma falha de rede permite usar uma lista válida em cache. Sem verificação vigente, mantenha a produção bloqueada.

O diagnóstico de conexão mTLS indica aceitação do certificado naquele ambiente. A autorização de uma nota específica depende da resposta de emissão.

## Instalação local

```sh
docker compose up -d --build
docker compose ps
```

O painel atende em `127.0.0.1:3000`. Para permitir integração na mesma máquina, revise `compose.override.yaml.example` e copie-o para `compose.override.yaml`. Mantenha o PostgreSQL na rede interna. O painel lê apenas o volume da credencial administrativa.

Para desenvolver o painel fora do Compose, configure a API em modo local e retire as variáveis exclusivas do servidor, incluindo `NFSE_ISSUER_*`, `NFSE_CERTIFICATE_*`, `NFSE_ENVIRONMENT`, `NFSE_DPS_XSD_PATH`, `NFSE_PRODUCTION_ISSUANCE_ENABLED`, `NFSE_API_KEY_SECRETS` e `NFSE_ACTIVE_KEY_VERSION`. Configure diretórios privados em `ME_NOTA_SECRETS_DIR`, `ME_NOTA_BACKUP_DIR` e `ME_NOTA_PANEL_DIR`. Copie `apps/manager/.env.example` para `apps/manager/.env.local` e aponte `ME_NOTA_PANEL_DIR` para a mesma pasta de credencial. Use `ME_NOTA_API_URL` para indicar a API. Inicie `pnpm dev:api` e `pnpm dev:manager` em terminais separados.

## Configuração do servidor

Use `apps/api/.env.example` como referência sem sobrescrever um arquivo existente.

| Variável                                             | Uso                                                                                       |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                       | Conexão com o PostgreSQL exclusivo da instalação.                                         |
| `NODE_ENV`, `API_HOST`, `API_PORT`                   | Ambiente do processo, interface e porta.                                                  |
| `CORS_ORIGINS`                                       | Origens permitidas, configuradas explicitamente em produção.                              |
| `LOG_LEVEL`, `BODY_LIMIT_BYTES`, `SWAGGER_ENABLED`   | Registro, limite do corpo e documentação para desenvolvimento.                            |
| `NFSE_API_KEY_SECRETS`                               | Objeto JSON de versões e segredos de pelo menos 32 caracteres.                            |
| `NFSE_ACTIVE_KEY_VERSION`                            | Versão usada ao criar credenciais.                                                        |
| `NFSE_ENVIRONMENT`                                   | `restricted` para homologação ou `production` para produção.                              |
| `NFSE_CERTIFICATE_PATH`, `NFSE_CERTIFICATE_PASSWORD` | Caminho do A1 e senha, configurados em conjunto.                                          |
| `NFSE_ISSUER_DOCUMENT`                               | CPF ou CNPJ do único emissor. Substitui `NFSE_EXPECTED_CNPJ`, que impede a inicialização. |
| `NFSE_ISSUER_MUNICIPALITY_CODE`                      | Código IBGE do município emissor com sete dígitos.                                        |
| `NFSE_ISSUER_MUNICIPAL_REGISTRATION`                 | Inscrição municipal, quando aplicável.                                                    |
| `NFSE_ISSUER_SIMPLE_NATIONAL_OPTION`                 | Opção pelo Simples Nacional, conforme o cadastro.                                         |
| `NFSE_ISSUER_SPECIAL_REGIME`                         | Código do regime especial.                                                                |
| `NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME`             | Regime de apuração exigido para ME/EPP, opção `3`.                                        |
| `NFSE_DPS_XSD_PATH`                                  | Caminho absoluto para o arquivo DPS do perfil ativo.                                      |
| `NFSE_HTTP_TIMEOUT_MS`, `NFSE_MAX_RESPONSE_BYTES`    | Prazo da requisição em milissegundos e limite da resposta.                                |
| `NFSE_PRODUCTION_ISSUANCE_ENABLED`                   | Mantenha `false` até a liberação explícita.                                               |

Em homologação, use `schemas/nt004-restricted-20261208/DPS_v1.02.xsd`. A produção exige o perfil `schemas/nt009-prod-20261208/DPS_v1.02.xsd`, SEFIN em `/v2/`, ambiente do processo e da API em produção e autorização de emissão. Não misture perfis. Consulte [validação](VALIDATION.md) antes de trocar o ambiente.

A API compara a hora informada pela SEFIN com o ponto médio da requisição. Desconsidera medições demoradas. A política interna prevê aviso acima de 30 segundos e bloqueio após duas medições consecutivas acima de 120 segundos. Sincronize o sistema e confirme novamente. Esses limites pertencem à aplicação.

## Banco de dados

As migrações versionadas ficam em `apps/api/drizzle`. Faça uma cópia independente antes de atualizar. No modo local, a inicialização prevê backup cifrado antes das migrações pendentes em banco com dados. Se `pg_dump` ou `pg_restore` tiver outra versão principal, a API para com `backup_tool_version_mismatch` e não aplica as migrações. Instale a versão do servidor e inicie de novo. O comando `db:migrate` não faz esse backup. No servidor, providencie o backup por fora.

- Banco novo ou com histórico válido — execute `pnpm --filter @nfse/api db:migrate` ou deixe a API aplicar as migrações na inicialização.
- Banco criado com `db:push` — execute `pnpm --filter @nfse/api db:baseline` antes de migrar. O usuário do banco precisa criar a base temporária de referência. Confira diferenças de tabelas, colunas, padrões, índices e restrições. Se houver divergência, investigue antes de registrar o histórico.
- Alteração de schema em desenvolvimento — gere com `pnpm --filter @nfse/api db:generate` e revise o SQL. Nunca aceite truncamento como procedimento de atualização.
- Histórico sem resumo — consulte `operations:backfill-summary` antes de preencher os resumos antigos. Preserve os XML originais.

## Credenciais e permissões

```sh
pnpm --filter @nfse/api secrets:generate
pnpm --filter @nfse/api secrets:rotate
```

O primeiro comando gera a configuração inicial. O segundo prepara outra versão a partir da configuração atual. Guarde a saída em ambiente protegido. Mantenha versões antigas enquanto existirem chaves ativas que dependam delas. A API verifica as versões necessárias ao iniciar.

No modo local, `secrets:rotate` precisa de `DATABASE_URL` e do PostgreSQL ativo, porque espera a trava de manutenção.

```text
pnpm --filter @nfse/api credential:create <CPF_OU_CNPJ> [--operator | --admin]
pnpm --filter @nfse/api credential:rotate <keyId>
pnpm --filter @nfse/api credential:revoke <keyId>
```

`credential:rotate` troca só o segredo de uma credencial de integração ativa. O identificador, as permissões e a idempotência continuam os mesmos, e o segredo anterior para de funcionar na hora. Uma credencial revogada não volta a valer.

A criação apresenta o identificador do contribuinte e a credencial. Guarde-a na aplicação cliente. Use uma chave por integração. A revogação usa o identificador público da chave.

| Perfil        | Permissões                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Integração    | `issue` e `cancel` para os contribuintes autorizados.                                                                    |
| Operador      | Inclui `resolve_operations`. Credenciais antigas com `is_operator` preservam essa capacidade.                            |
| Administrador | Inclui configuração, certificado, credenciais, produção, backup e resolução. As rotas locais continuam sujeitas ao modo. |
| Painel        | Credencial administrativa interna. A rotação preserva o identificador e substitui o segredo.                             |

## Diagnósticos

Comandos de consulta, sem envio de uma DPS

```text
pnpm --filter @nfse/api probe:sefin <ID_DA_DPS>
pnpm --filter @nfse/api probe:municipality <CODIGO_IBGE>
```

Para preparar o XML localmente, informe um arquivo privado de entrada, o XSD e o destino. O diagnóstico de cancelamento também pode ser executado sem registrar evento.

```sh
pnpm --filter @nfse/api probe:dps entrada.json ../../schemas/nt004-restricted-20261208/DPS_v1.02.xsd saida.xml
```

```text
pnpm --filter @nfse/api probe:cancellation <CHAVE_DE_ACESSO>
```

Os comandos filtrados executam em `apps/api`. Use caminhos absolutos para arquivos externos. Evite manter dados reais no repositório. A validação local de XML e assinatura não comprova autorização.

## Contrato HTTP

Use o prefixo `/v1`, o cabeçalho `Authorization: Bearer <chave>` e `Content-Type: application/json` para corpos JSON. Emissão, substituição e cancelamento exigem `Idempotency-Key`. Guarde a chave com o pedido original. A identidade da credencial participa da idempotência. Se a resposta se perder, repita o mesmo pedido com a mesma chave ou consulte `GET /v1/operations/by-idempotency-key` com o cabeçalho `Idempotency-Key`. Um conflito devolve `operationId` da operação existente. `201` indica criação da operação. Confira sempre `state`.

### Operações

| Método e caminho                                         | Finalidade                                                                                          |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET /health`                                            | Verificar a disponibilidade da aplicação.                                                           |
| `POST /operations/issue`                                 | Criar uma emissão. A API aloca o número da DPS.                                                     |
| `GET /operations`                                        | Filtrar por `from`, `to`, `taker`, `state` e `page`.                                                |
| `GET /operations/:id`                                    | Consultar estado e cancelamento associado.                                                          |
| `GET /operations/:id/attempts`                           | Consultar tentativas sem expor credenciais.                                                         |
| `GET /operations/:id/xml` e `GET /operations/:id/danfse` | Baixar o XML autorizado e a representação em PDF.                                                   |
| `POST /operations/:id/reconcile`                         | Consultar o resultado na SEFIN.                                                                     |
| `POST /operations/reconcile-pending`                     | Processar um lote de pendências elegíveis. Informa itens ignorados e a causa de uma interrupção.    |
| `POST /operations/:id/resolve`                           | Informar `outcome`, `evidence` e, se necessário, `accessKey`. Exige permissão de resolução.         |
| `GET /operations/:id/situation`                          | Consultar rejeição manual, substituições e conflitos.                                               |
| `POST /operations/:id/confirm-rejection`                 | Confirmar na SEFIN uma rejeição manual. Informe `evidence`. Exige permissão de resolução.           |
| `POST /operations/:id/correct-rejection`                 | Corrigir para autorizada, com a NFS-e obtida na SEFIN. Informe `evidence`. Exige a mesma permissão. |
| `POST /operations/:id/substitute`                        | Criar outra DPS com `input`, `reasonCode`, `reason` quando aplicável e nova chave de idempotência.  |

O corpo da emissão contém `contributorId`, `environment`, `series`, `issuedAt`, `competenceDate`, `service` e `values`. A data de emissão inclui o deslocamento de fuso. Use `AAAA-MM-DD` para a competência e uma string decimal com ponto para o valor. Em `taker`, informe nome e um único documento. Os dados do prestador vêm do perfil. Se enviar os campos legados, eles devem coincidir com o cadastro.

O serviço informa `providedAtMunicipalityCode`, `nationalTaxCode`, `description` e, quando aplicável, `nbs`. Em `values`, informe `serviceAmount`, `issTaxation`, `issWithheld` e uma alternativa de total tributário. Para ME/EPP, use `totalTaxPercentage`, sem `totalTaxIndicator`. Confirme o percentual com o contador. Um `serviceTemplateId` ativo e pertencente ao contribuinte permite completar campos a partir do modelo.

### Eventos e troca de certificado

| Método e caminho                                | Finalidade                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `POST /events/operations/:id/cancel`            | Solicitar cancelamento com `reasonCode` e `reason`. Use o ID da operação. |
| `POST /events/operations/:id/sync-cancellation` | Importar o evento já registrado no portal.                                |
| `GET /events/:id`                               | Consultar o evento pelo ID dele.                                          |
| `POST /events/:id/reconcile`                    | Consultar a confirmação do evento sem retransmiti-lo.                     |

Os recursos `operations/:id` e `events/:id` oferecem as ações `POST` com os sufixos `/discard` e `/transmit-with-current-certificate`. Exigem permissão de resolução. A transmissão trata somente a divergência do certificado. O descarte vale para qualquer documento ainda não enviado e registra `evidence`, dispensável apenas para cancelamento assinado com outro certificado. **Não use a transmissão excepcional em produção enquanto as verificações pendentes estiverem abertas.** Consulte [ACCEPTANCE.md](ACCEPTANCE.md).

### Configuração e administração

| Recurso     | Métodos e caminhos relativos a `/v1`                                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Certificado | `GET /certificate`, `POST /certificate/sefin-check`, `POST /certificate/revocation-check`                                                    |
| Instalação  | `GET /local/status`, `PUT /local/issuer`, `PUT /local/environment`                                                                           |
| A1 local    | `POST /local/certificate`, `POST /local/certificate/check`                                                                                   |
| Chaves      | `GET` e `POST /local/api-keys`, `DELETE /local/api-keys/:keyId`, `POST /local/api-keys/:keyId/rotate`, `POST /local/panel-credential/rotate` |
| Modelos     | `GET` e `POST /local/service-templates`, `GET`, `PUT` e `DELETE /local/service-templates/:id`                                                |
| Recuperação | `POST /local/backups`, `POST /local/restore`, `PUT /local/series`                                                                            |

Consulte o OpenAPI em `/openapi.json` e o Swagger em `/api/docs` quando habilitados no desenvolvimento. Os documentos fiscais são privados. Não guarde respostas com XML, PDF ou chaves em caches públicos.
