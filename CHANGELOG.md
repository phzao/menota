# Histórico de alterações

Este histórico reúne as mudanças por etapa. A numeração das etapas do painel é independente da sequência inicial da API. O projeto prevê versionamento semântico a partir de `v1.0.0`.

## Alterações ainda sem versão publicada

### Correções

- O painel não remove mais letras do documento do tomador. Um CNPJ alfanumérico podia ser convertido em um CPF válido. O formato com letras agora é aceito.
- A emissão e a reconciliação só aceitam uma autorização com HTTP de sucesso, corpo legível, chave coincidente e a mesma DPS enviada. Sem essa evidência, a operação permanece `uncertain`.
- Mudar o ambiente, o certificado ou a empresa entre a assinatura e o envio interrompe a transmissão de notas, substituições e cancelamentos com `not_ready` e `configuration_changed`. Repetir o pedido refaz as verificações e preserva o XML assinado.
- A reserva de envio é renovada uma única vez, imediatamente antes da comunicação com a SEFIN. Uma reserva vencida não transmite.
- `PUT /v1/local/environment` devolve `pendingTransmissions` ao desligar a produção, com a quantidade de notas e cancelamentos ainda autorizados. O painel mostra o aviso.
- Repetir uma emissão ou substituição com a mesma `Idempotency-Key` devolve a operação existente mesmo depois de mudar o modelo de serviço, a empresa ou o ambiente. Uma operação assinada mantém o XML original.
- `idempotency_conflict` inclui `operationId` quando a credencial tem acesso à operação. O HTTP 409 permanece.
- Novas consultas `GET /v1/operations/by-idempotency-key` e `GET /v1/operations/similar`.
- O painel mantém o identificador do formulário na URL, recupera a nota ao recarregar a página e avisa sobre emissão com o mesmo tomador e valor nas últimas 24 horas.
- Uma nota pode ser substituída de novo depois de uma substituição descartada ou rejeitada por regra. Uma substituição rejeitada manualmente bloqueia nova substituição e cancelamento da nota original até ser confirmada.
- Baixar e restaurar backup pelo painel voltam a funcionar. O navegador omitia a origem desses formulários, e o painel respondia “Requisição recusada pelo painel”.
- O lint impede imports que atravessam camadas ou acessam arquivos privados de outro módulo, recusa ciclos e pede `import type` para tipos.
- O ESLint organiza os imports da API e do painel e remove os que não têm uso. `pnpm lint:fix` aplica as correções, e `pnpm lint` continua só apontando os problemas.
- O repositório de emissão foi dividido em ciclo da operação, consultas e resolução administrativa. As consultas ao banco não mudaram.
- Uma restauração que não consegue remover o marcador mantém as emissões bloqueadas e pede `restore:recover`. Antes, notas emitidas nesse intervalo podiam ser perdidas na recuperação.
- A série da DPS é conferida de novo dentro da transação de alocação. Uma troca simultânea recusa a emissão sem consumir número. Operações já numeradas continuam válidas.
- Backup, restauração e `restore:recover` exigem `pg_dump` e `pg_restore` da mesma versão principal do servidor e conferem isso antes de alterar o banco. O backup automático antes das migrações segue a mesma regra: com outra versão, a API não inicia e as migrações não são aplicadas.
- A renovação da reserva de envio sempre avança o prazo, mesmo que o relógio do servidor volte.
- A API usa os aliases `@shared`, `@modules` e `@config` nos imports entre áreas. O build converte os aliases em caminhos relativos com `tsc-alias`.
- O 409 de `idempotency_conflict` devolve `operationId` na resposta HTTP. O filtro global descartava esse campo.
- O segredo de uma credencial de integração pode ser trocado no painel, em `POST /v1/local/api-keys/:keyId/rotate` ou com `credential:rotate`, sem perder permissões nem idempotência.
- `POST /v1/operations/reconcile-pending` devolve também `skipped` e `interruptedBy`. O lote para quando o certificado ou a SEFIN está indisponível, e o painel mostra um aviso.
- O painel valida a estrutura das respostas da API e diferencia credencial ausente, credencial ilegível, endereço inválido e demora excessiva.
- A emissão não espera mais um backup ou uma alteração de configuração em andamento.
- Durante uma restauração, a criação e o envio de notas e cancelamentos devolvem `not_ready` com `restore_in_progress`, inclusive em outro processo ligado ao mesmo banco.
- A restauração confere outra vez se a instalação está vazia, com as tabelas bloqueadas, antes de apagar os dados. Uma falha antes dessa etapa não altera nada e libera as emissões.
- Backup e restauração são interrompidos quando a conexão da trava cai ou o limite de tempo termina. A API reinicia mesmo se a trava não puder ser liberada.
- `restore:recover` e `secrets:rotate` no modo local esperam a trava de manutenção. A rotação passa a exigir `DATABASE_URL`.
- O A1 passa a ser gravado em um arquivo novo a cada envio. O anterior só é removido depois que o banco aponta para o novo. Uma falha na troca mantém o certificado que funcionava. O nome `certificate.pfx` de versões anteriores continua válido.
- O backup manual abre o A1 com a senha guardada e confere o resumo antes de gerar o pacote. Arquivo ausente ou incompatível devolve `backup_certificate_unusable`. Certificado vencido não impede o backup.
- A restauração de um pacote sem A1 utilizável termina sem certificado cadastrado e devolve `certificateMissing`. O painel pede um novo envio.
- O tomador aceita CNPJ com letras no painel e na API. O leiaute de fevereiro, que só aceita dígitos, recusa o pedido antes de reservar o número da DPS.
- A API confere os dígitos verificadores do CPF ou CNPJ do tomador e recusa datas inexistentes. O painel faz a mesma verificação de data.
- Uma rejeição manual pode ser confirmada ou corrigida em `POST /v1/operations/:id/confirm-rejection` e `POST /v1/operations/:id/correct-rejection`. As duas ações consultam a SEFIN e só gravam com resposta conclusiva.
- `GET /v1/operations/:id/situation` classifica as substituições de uma nota e informa conflitos. O painel mostra as notas envolvidas e as ações disponíveis.
- Notas `allocated` ou `signed` e cancelamentos `pending` ou `signed` podem ser descartados com justificativa, sem exigir troca de certificado. O número e a chave continuam consumidos.
- O descarte de cancelamento passa a gravar a resolução com `event_id`. Sem troca de certificado, `evidence` é obrigatório.
- Migração `0010`: vínculo da resolução com o evento e índices de consulta.
- Migrações `0008`, resumo do pedido original, e `0009`, índice parcial de substituições.
- Migração `0007`: identificador de versão da configuração em `nfse_settings`.

### Documentação em português brasileiro

- Consolidação do README principal e dos guias de instalação, operação, desenvolvimento e validação.
- Atualização das decisões de arquitetura, da política de segurança e das pendências de liberação. Os manifestos dos perfis preservam as fontes e os resumos oficiais registrados.
- A documentação diferencia funcionalidades disponíveis, evidência de versões anteriores e verificações pendentes. Consulte os [critérios de aceite](docs/ACCEPTANCE.md).

### Etapa 9 — Validação e distribuição

Foram adicionados o guia local, a matriz de aceite e o roteiro de validação com a SEFIN. Os cenários simulados abrangem a aplicação e o painel. A instalação Docker em máquina limpa, o PDF de uma nota real no painel e as chamadas reais da nova versão continuam sujeitos a validação.

### Etapa 8 — Backup manual e restauração

- Exportação do banco, A1, configurações e segredos em arquivo `.menota`, com manifesto SHA-256 e proteção por senha usando scrypt e AES-256-GCM.
- Trava compartilhada entre exportação e alterações de configuração. Verificação do formato e da versão das migrações antes da recuperação.
- Normalização das operações e eventos em andamento, desligamento da produção, rotação da credencial do painel e decisão registrada sobre a série.
- Histórico de restaurações e escolha entre continuar a série ou usar uma nova. A ausência de nota na SEFIN não libera a numeração.

### Etapa 7 — Painel local

- Assistente em português para empresa, certificado e modelo inicial. Ações no servidor do Next.js, verificação de origem e acesso à API com credencial interna.
- Revisão da emissão, documento do tomador, competência, valor, descrição e aviso de produção. Chave de idempotência por formulário.
- Lista de notas, filtros, detalhes, tentativas, XML, DANFSe, cancelamento e sincronização com o portal.
- Tela de pendências, reconciliação, resolução documentada, troca de certificado e descarte.
- Administração de modelos, ambiente, certificado, credenciais, numeração e backups.

### Etapa 6 — Modelos de serviço

Cadastro por contribuinte, com código nacional, NBS, descrição, município de prestação, ISS, retenção e total tributário. A emissão aceita referência a um modelo ativo. A API verifica acesso, completa os campos e valida o resultado.

### Etapa 5 — Consulta e histórico

Resumo persistido com data, valor, serviço, tomador e número da nota. Inclusão de filtros, paginação, consulta das tentativas, download de XML e cancelamento associado. Comando para preencher resumos antigos e reconciliação em lote separada do carregamento da página.

### Certificados da ICP-Brasil

- O projeto passa a trazer as raízes e as ACs da ICP-Brasil. Quem instala não baixa nada.
- `certs:add` aceita pastas, deduz o papel de cada certificado e ignora os vencidos.
- Novo comando `certs:list`, que mostra validade e impressão digital SHA-256 para conferência.

### Etapa 4 — Configuração, relógio e produção

O cadastro local usa o banco e limita a alteração do documento após atividade fiscal. A ativação em produção reúne confirmação do documento, perfil, certificado, revogação, conexão com a SEFIN, relógio e decisão sobre a série restaurada. A API mede a diferença de horário nas respostas com hora de processamento e desconsidera medições lentas.

### Etapa 3 — Certificados, armazenamento e acesso

- Verificação do PKCS#12, par de chaves, validade, titular, usos e cadeia. O comando `certs:add` registra certificados públicos por SHA-256.
- Monitoramento da LCR, validação da assinatura e vigência, cache e diagnóstico de revogação.
- Seleção de modo com servidor por padrão. O Compose seleciona o modo local, separa volumes e publica apenas o painel.
- Geração de segredos internos na instalação local e backup cifrado antes de migrações locais com dados.
- Permissões por credencial, compatibilidade com operadores existentes e rotação da chave do painel preservando seu identificador.

### Etapa 2 — Configuração e identificação do certificado

- Introdução da porta `NFSE_SETTINGS` e passagem do material selecionado à assinatura e à transmissão.
- Registro do certificado de assinatura e da autorização para usar outro certificado. Inclusão dos motivos de descarte e do índice parcial para eventos ativos.
- Contador por contribuinte, ambiente e série. A numeração anterior serve de referência. A unicidade da DPS passa a considerar o ambiente.

### Etapa 1 — Migrações versionadas

A inicialização aplica migrações pendentes. Bancos sem histórico precisam de comparação com uma base temporária por `db:baseline`. O tratamento de `document_type` preserva contribuintes CNPJ existentes. Divergências de estrutura impedem o registro automático do histórico.

### Etapa 0 — Reconciliação

Separação entre reserva de consulta e contagem de respostas. A política também alcança as rejeições conhecidas. Uma interrupção antes de receber resposta não consome uma consulta respondida. Operações e eventos podem ser consultados após exigirem atenção. Nenhuma consulta reenvia documentos.

### Ajustes após a primeira emissão em produção

- Padronização das chaves alfanuméricas de 50 posições conforme `TSChaveNFSe` v1.02 e compatibilidade com chaves numéricas anteriores.
- Uso da versão do perfil ativo para o pedido de cancelamento e o XSD de `pedRegEvento`. Inclusão do diagnóstico local de assinatura e da sincronização de cancelamentos externos.
- Tratamento de `E0008`, `E0712` e `E1235`. A regra de ME/EPP é verificada antes da reserva do número de uma DPS nova.
- Validação estrutural na entrada HTTP, validação tributária após a consulta de idempotência e preservação dos detalhes de erro.
- Consultas da SEFIN direcionadas ao ambiente da operação. Valores persistidos desconhecidos produzem erro de integridade.
- Bloqueio da operação original ao alocar substituição ou cancelamento. Uma substituição assinada pode ser descartada antes da transmissão se houver cancelamento registrado.
- Extração de regras puras para resumos de requisição, integridade de documentos, normalização do emissor e elegibilidade de cancelamentos.
- Leitor DER separado, erros tipados e comparação estruturada da identidade do titular.

### Perfil do emissor e reorganização da API

- Cadastro por CPF ou CNPJ, migração de `cnpj` para `document` e `document_type`, preservação do identificador do contribuinte e substituição de `NFSE_EXPECTED_CNPJ` por `NFSE_ISSUER_DOCUMENT`.
- Separação dos serviços de emissão, transmissão, consulta, reconciliação, resolução e acesso. Constantes fiscais e políticas comuns ganharam definições compartilhadas.
- Reutilização das rotinas de assinatura XML, escape de texto, compressão, SHA-256, interpretação de respostas e horário brasileiro. Conferência das referências de assinatura de DPS e cancelamento.
- Correções na leitura de XML, validação estrita da DPS sem `contributorId`, concorrência durante assinatura e dependências de PDF e QR Code.
- Remoção de código obsoleto de configuração, construção e validação de XML, da dependência `xpath` e das notas de entrega antigas. Os guias passaram a concentrar essas instruções.
- Integração com PostgreSQL descartável por Docker ou `TEST_DATABASE_URL` e verificações de formatação e dependências.

## Histórico inicial da API

### Etapa 5 — DANFSe

Geração local de PDF A4 a partir do XML autorizado, com QR Code e identificação de homologação.

### Etapa 4 — Emissão controlada

Tabelas de contribuintes, credenciais, contadores, operações, tentativas e resoluções. Identificação de chaves com HMAC-SHA-256 e segredos versionados. Reserva única da DPS, persistência do XML assinado e recuperação por consulta após expiração da reserva. Testes de integração com PostgreSQL.

### Etapa 3 — Preparação local da DPS

Primeiro perfil NT 004 de produção, com XSDs preservados e resumos SHA-256. Construção da DPS, validação antes e depois da assinatura e XML-DSig sobre `infDPS`.

### Etapa 2 — Certificado e conectividade

Carregamento do certificado A1, autenticação mTLS, validação do servidor, restrição de destinos oficiais, limites de resposta e consultas de diagnóstico da DPS e do município.

### Etapa 1 — Estrutura inicial

API NestJS com Fastify, configuração validada, logs estruturados, CORS, Helmet, saúde, tratamento global de erros e Swagger local. Estrutura inicial do painel Next.js, monorepositório pnpm, TypeScript, ESLint, Jest, licença Apache-2.0 e verificação de segredos na integração contínua.
