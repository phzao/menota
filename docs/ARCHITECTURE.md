# Arquitetura do MeNota

O repositório reúne uma API NestJS com Fastify, um painel Next.js e os esquemas oficiais. A API processa operações fiscais de um emissor por instalação. O painel usa os mesmos contratos HTTP disponíveis às integrações, com uma credencial administrativa exclusiva.

## Caminho de uma solicitação

1. O navegador envia o formulário ao servidor do painel. O painel verifica a origem e lê a credencial no volume compartilhado em modo somente leitura.
2. A API autentica a chave, confere a permissão e restringe o acesso aos contribuintes autorizados. O controller valida a estrutura com Zod.
3. O serviço de aplicação coordena repositórios, provedores e gateways. As funções de domínio decidem os dados do documento e as transições permitidas.
4. O repositório executa alterações atômicas no PostgreSQL. O cliente mTLS transmite o documento fora da transação de reserva.
5. O painel apresenta o estado persistido. O resultado fiscal depende da evidência recebida da SEFIN.

## Camadas da API

| Diretório      | Responsabilidade                                                                         |
| -------------- | ---------------------------------------------------------------------------------------- |
| `presentation` | Rotas, autenticação, validação de entrada e conversão de erros HTTP.                     |
| `application`  | Coordenação de casos de uso, verificação de acesso e chamadas às portas.                 |
| `domain`       | Tipos, regras puras, classificações, construção e leitura de XML e contratos das portas. |
| `infra`        | Repositórios Drizzle, provedores e adaptadores externos.                                 |
| `shared`       | Infraestrutura e regras comuns a vários módulos.                                         |
| `config`       | Validação de configuração, seleção de modo e endereços oficiais.                         |

As portas definem as dependências dos casos de uso. Os módulos Nest registram as implementações. O domínio não depende do painel, do banco nem do cliente HTTP.

## Módulos

| Módulo              | Responsabilidades e pontos de entrada                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `health`            | Disponibilidade da aplicação.                                                                                 |
| `access`            | Autenticação, segredo HMAC versionado, vínculo com contribuinte, credencial do painel e permissões.           |
| `issuer`            | Perfil fiscal por `ISSUER_PROFILE_PROVIDER`, conferência do documento e compatibilidade com clientes antigos. |
| `settings`          | Configuração local, troca de ambiente, credenciais e condições para produção.                                 |
| `certificate`       | Diagnóstico, validade, revogação e confirmação de conexão.                                                    |
| `connectivity`      | Consultas de diagnóstico à SEFIN e aos parâmetros municipais.                                                 |
| `service-templates` | Modelos do contribuinte, aplicação dos valores padrão e validação do serviço.                                 |
| `dps`               | Identificação, montagem, assinatura e validação do XML via `DPS_PREPARER`.                                    |
| `issuance`          | Emissão, substituição, consultas, tentativas, reconciliação e resolução manual.                               |
| `events`            | Pedido de cancelamento, importação de evento externo e consulta de pendências.                                |
| `danfse`            | Leitura do XML autorizado e geração local do PDF.                                                             |
| `backup`            | Exportação manual, restauração e decisão sobre a série.                                                       |

Nos imports da API, use `@shared`, `@modules` e `@config` para chegar a outra área. Dentro do mesmo módulo, mantenha caminhos relativos. O `tsc-alias` converte os aliases no build, e o `@swc-node/register` e o Jest leem o mesmo mapeamento.

O lint recusa caminhos que sobem três níveis ou mais. Se um arquivo do próprio módulo exigir isso, use o alias do módulo.

No painel, use `@/` para outra área e caminhos relativos para arquivos vizinhos. Os testes do painel rodam direto no Node, que não conhece `@/`. Por isso, os arquivos de `lib` carregados por eles importam caminhos relativos com a extensão `.ts`.

O ESLint separa os imports em grupos, nesta ordem: efeitos colaterais, `node:*`, pacotes externos, aliases, diretórios superiores e diretório atual. Na API, os aliases seguem a ordem `@config`, `@shared` e `@modules`. Se um módulo depender de outra ordem para iniciar, desative a regra só naquele import e explique o motivo.

O schema do banco e tudo que ele importa usam só caminhos relativos, porque o `drizzle-kit` não recebe esse mapeamento. A mesma regra vale para `shared/db/migrations.ts` e para os arquivos carregados por `test/global-setup.ts`.

A persistência de `issuance` tem três repositórios. `ISSUANCE_REPOSITORY` cuida do ciclo da operação, da numeração à reconciliação. `OPERATION_QUERY_REPOSITORY` atende listas e consultas. `OPERATION_RESOLUTION_REPOSITORY` grava as decisões do operador com a respectiva resolução.

O módulo `events` usa a emissão somente pelas portas `OPERATION_ACCESS` e `PENDING_OPERATIONS`. O repositório de emissão não é exportado. `shared` e `config` executam código de `modules` em apenas dois casos, ambos puros e sem ciclo: `dps/domain`, com os leiautes e os códigos fiscais, e a validação do perfil em `issuer/domain`. As demais referências são de tipo.

O lint verifica os limites entre camadas e módulos, por alias ou caminho relativo. As regras ficam em `apps/api/eslint.boundaries.mjs`:

- `domain` não importa outras camadas, Nest, banco, arquivos nem rede.
- `application` e `presentation` não importam `infra` nem o banco. `application` também não importa `presentation`.
- `infra` não importa `presentation`.
- De outro módulo, use `domain` ou o arquivo `*.module.ts`. As demais exceções estão nomeadas em `PUBLIC_FILES`, abertas a todos, e em `SHARED_WITH`, abertas a um só consumidor.
- `shared` e `config` só importam `dps/domain` e `issuer/domain`.

As travas e portas de `shared/settings/store` são liberadas para `application`. Os repositórios Drizzle dessa pasta, não. Os arquivos `*.spec.ts` não seguem os limites de camada. Ciclos de import são erro na API e no painel. Ciclos só de tipos são permitidos com `import type`.

O lint pede `import type` para o que só é usado como tipo, exceto em arquivos da API com decorators. Neles o Nest lê os tipos do construtor em execução.

Em `shared`, os diretórios `certificate`, `sefin`, `xml` e `compression` concentram a comunicação externa. `settings` resolve a configuração. `db` contém schemas, migrações, comparação de estrutura e backup preventivo. `secrets`, `crypto` e `backup` cuidam dos arquivos de segredo, da proteção dos dados e do formato de exportação.

## Emissão e idempotência

A entrada HTTP valida o formato dos campos. Quando há modelo, `IssuanceRequestResolver` verifica se ele está ativo e pertence ao contribuinte antes de completar a entrada. `IssueOperationService` verifica acesso, ambiente e idempotência. Para uma operação já transmitida, compara o resumo da requisição original ou normalizada. Para novas operações, `normalizeIssuance` combina o perfil com os campos informados e `issuableForDps` valida as regras fiscais antes de consumir numeração.

O par `api_key_id` e `client_idempotency_key` identifica a requisição. Repetir o mesmo pedido deve devolver a mesma operação. Alterar os dados com a mesma chave pode gerar `idempotency_conflict`. Preserve a data de emissão e os valores originais nas retentativas. Mudanças de modelo ou perfil também podem afetar a comparação.

A alocação reserva um número por contribuinte, ambiente e série. O contador compartilhado anterior serve de referência na criação de contadores por ambiente. A unicidade do identificador considera o ambiente. O número reservado permanece consumido, mesmo em caso de descarte. No modo local, a transação lê a série em `nfse_settings` com `FOR SHARE` antes de consumir o número.

| Estado            | Significado                                                                       |
| ----------------- | --------------------------------------------------------------------------------- |
| `allocated`       | Operação e número reservados.                                                     |
| `signed`          | XML assinado e resumo persistidos.                                                |
| `submitting`      | Uma instância assumiu o envio por prazo limitado.                                 |
| `authorized`      | Autorização registrada com a evidência disponível.                                |
| `rejected`        | Rejeição reconhecida ou resolução manual, que pode ser confirmada ou corrigida.   |
| `uncertain`       | Resultado sem confirmação suficiente. Só cabe consulta ou resolução permitida.    |
| `needs_attention` | A política exige investigação. Consultas continuam possíveis dentro do intervalo. |
| `discarded`       | Documento descartado antes da transmissão. Estado final.                          |

`OperationSubmitter` verifica a integridade do documento e a autorização do certificado. O banco registra a reserva e a tentativa antes da chamada externa. Ao concluir, verifica o proprietário da reserva para impedir que uma resposta atrasada sobrescreva um estado mais recente. Uma reserva expirada leva a resultado incerto.

### Autorização de transmissão

A confirmação da transação de `claim` é o ponto de autorização, para notas, substituições e cancelamentos. Na mesma transação, o repositório lê a versão da configuração com `FOR SHARE` e a compara com a do snapshot. Se o ambiente, o certificado, a empresa ou a habilitação de produção mudou, o documento permanece `signed` e nada é enviado. Uma mudança posterior permite concluir a transmissão já autorizada.

A versão é um UUID em `nfse_settings`. Backup, revogação e série da DPS não o renovam. Uma DPS assinada com a série anterior pode ser transmitida depois da mudança. A restauração e `restore:recover` sempre geram outro valor. No modo servidor, a configuração é fixa durante o processo.

Imediatamente antes da comunicação, a reserva é renovada por um `UPDATE` que exige o mesmo proprietário, a mesma tentativa e o prazo original ainda vigente. O prazo circula como texto para preservar os microssegundos, e o novo é sempre maior que o anterior. Sem a renovação, não há envio.

Transações com mais de um bloqueio seguem a ordem: restauração, configuração, nota original, substituições por data de criação e `id`, eventos.

### Repetição do pedido

`RequestIssuanceService` procura a operação por credencial e chave antes de consultar o modelo, o ambiente ou a produção. `original_request_sha256` guarda o resumo do pedido como foi enviado, sem `applicationVersion`, com um prefixo de formato. `request_sha256` continua a comparar os dados normalizados. Operações anteriores à coluna usam somente a segunda comparação.

Uma operação `signed` é retomada com o XML gravado, um novo snapshot e todas as verificações de envio. Uma `allocated` só continua se os dados normalizados permanecerem iguais. Os demais estados devolvem a operação, sem novo envio.

## Substituição e cancelamento

O índice parcial permite uma única substituição em andamento por nota. A alocação confere, sob o bloqueio da original, se há substituição em andamento, autorizada ou rejeitada manualmente sem confirmação. O cancelamento usa a mesma regra. Uma substituição autorizada continua definitiva mesmo se for cancelada depois.

### Rejeição manual

Uma rejeição manual só libera a original depois de `rejection_confirmed`. `ReviewRejectionService` consulta a SEFIN fora da transação e exige HTTP 404 com o código de DPS não encontrada. Falha de comunicação, 404 genérico, erro 5xx ou resposta divergente não confirmam nem corrigem.

`rejection_overridden` é a única passagem de `rejected` para `authorized`. Exige uma rejeição de origem manual, chave coincidente e a mesma DPS. O histórico anterior é preservado. A correção continua possível depois da confirmação, e uma autorização nunca volta a `rejected`. A reconciliação comum não altera uma rejeição.

Na correção, a mesma transação descarta outra substituição `allocated` ou `signed` e o cancelamento `pending` ou `signed` da original, desde que não tenham tentativa. Os motivos são `replacement_superseded` e `original_replaced`. Documentos que podem ter chegado à SEFIN não são alterados e aparecem como conflito.

### Conflito

`substitutionStatus` calcula a situação a partir dos estados, sem coluna própria. Há conflito com duas substituições efetivas, com uma efetiva e outra possivelmente autorizada, ou com uma efetiva e um cancelamento da original que foi enviado. Uma substituição é efetiva quando está autorizada e não tem cancelamento aceito.

### Descarte

O descarte aceita somente documentos sem tentativa de envio. O `UPDATE` exige o estado observado e `attempt_number = 0`, e a resolução é gravada na mesma transação. `nfse_resolutions.event_id` identifica as resoluções de eventos. As consultas de histórico da nota ignoram essas linhas.

### Vínculo com a nota original

A substituição cria uma operação vinculada por `replacesOperationId`. As alocações de cancelamento e substituição bloqueiam a mesma linha da operação original. O registro de um evento importado também usa essa linha. Ao assumir o envio de uma substituição, o repositório confere novamente a existência de cancelamento ativo. Se houver, descarta a substituição assinada com `original_cancelled`.

A garantia do bloqueio termina na confirmação da transação. Uma mudança no portal depois desse instante pode ocorrer antes da resposta da SEFIN. Não mantenha transações abertas durante a comunicação externa.

O evento de cancelamento tem ciclo próprio. O estado `accepted` indica confirmação do evento. A emissão original conserva `authorized` e a listagem deriva a situação cancelada. O índice parcial permite novo evento depois de um descarte e mantém o histórico. Na sincronização, valide a chave, o identificador e o conteúdo do evento antes de gravar o XML.

## Recuperação

A reconciliação usa o ambiente armazenado, inclusive após a troca da configuração. A reserva da consulta controla concorrência e intervalo. A resposta recebida é contabilizada separadamente. O limite padrão é de 12 respostas, com intervalo de cinco minutos e janela de 24 horas. O encaminhamento para atenção exige a quantidade mínima de consultas respondidas. Falhas de transporte não comprovam rejeição.

O painel solicita a lista pela API e dispara uma ação separada para reconciliar pendências. A API seleciona os registros elegíveis pelo repositório. Consultar uma operação nunca autoriza novo envio.

No lote, um item que mudou depois da seleção é ignorado e contado por código em `skipped`. Uma causa comum, como certificado indisponível ou SEFIN sem resposta, encerra o lote e aparece em `interruptedBy`. Um erro inesperado é propagado. Os registros trazem somente códigos e quantidades.

## Configuração, certificados e armazenamento

No modo servidor, `APP_CONFIG` recebe os dados de ambiente. No local, o banco mantém o perfil e o volume privado guarda segredos e A1. `NFSE_SETTINGS` fornece ambiente, leiaute e material do certificado para preparar e transmitir o documento. A operação registra o resumo do certificado de assinatura. A troca pode exigir resolução explícita e deve preservar o XML original.

Cada A1 enviado recebe um nome exclusivo e o arquivo nunca é sobrescrito. A troca grava e sincroniza o arquivo, relê o conteúdo, salva a referência no banco e só então remove os arquivos sem referência. Se o banco falhar, os dois arquivos permanecem, porque a gravação pode ter sido confirmada. A próxima troca bem-sucedida faz a limpeza. Uma leitura que não encontre o arquivo relê a referência uma vez.

Uma única leitura de `nfse_settings` fornece emissor, ambiente, versão da configuração e arquivo do certificado. A emissão não usa a trava de manutenção e continua durante um backup.

O backup manual usa a mesma trava das alterações de configuração, um manifesto de integridade e uma senha definida pelo usuário. A recuperação normaliza estados interrompidos e exige decisão de série. A substituição do banco e dos arquivos ainda exige os cuidados do [guia local](LOCAL_GUIDE.md).

### Travas de manutenção e restauração

`SettingsLock` protege alterações de configuração, backup e restauração. É um advisory lock de sessão, em conexão dedicada e sem transação aberta. Se a conexão cair, o sinal de `LockHold` interrompe `pg_dump` ou `pg_restore`, e `assertHeld` impede a próxima gravação. Uma falha ao liberar a trava só gera aviso. Essas travas não funcionam com PgBouncer em modo de transação.

`RestoreGate` impede criar ou enviar documentos durante a restauração. A restauração adquire outra trava em modo exclusivo antes de conferir se a instalação está vazia. Alocação, assinatura, `claim` e renovação da reserva pedem a mesma trava em modo compartilhado e sem espera, na própria transação. Sem ela, devolvem `not_ready` com `restore_in_progress`. Um indicador no processo mantém a recusa se a conexão cair.

A limpeza bloqueia as tabelas e confere outra vez se a instalação está vazia, na mesma transação. Antes de criar a cópia de segurança, a API confere se `pg_dump` e `pg_restore` têm a mesma versão principal do servidor. Uma falha antes da limpeza remove o marcador e libera as emissões. Se o marcador não puder ser removido, as emissões continuam bloqueadas, porque a recuperação voltaria à cópia de segurança. Uma falha posterior mantém o marcador e reinicia a API, que só volta a iniciar depois de `restore:recover`. O limite de tempo é de 15 minutos para `pg_dump` e de 30 para `pg_restore`.

## Painel e decisões de projeto

O cliente do painel confere a estrutura de cada resposta da API antes de usá-la. Uma resposta malformada, vazia ou nula vira `unexpected_response`, que na emissão significa resultado desconhecido e leva à consulta pela chave.

O painel atende em português brasileiro. Ações de servidor e rotas próprias intermediam chamadas à API. As páginas não acessam o PostgreSQL. A credencial do painel permanece no servidor. Uma chave emitida para integração é exibida uma vez.

Consulte os registros sobre [identificadores](adr/0001-identifiers.md) e [perfil do emissor](adr/0002-issuer-profile.md).
