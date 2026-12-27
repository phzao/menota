# Regras para colaboradores e agentes

Estas orientações se aplicam a pessoas e agentes de IA. Consulte o [mapa dos módulos](docs/ARCHITECTURE.md).

## Escopo e comunicação

Leia os módulos próximos antes de implementar. Siga sua estrutura, nomenclatura, tratamento de erros, DTOs, limites de transação e estilo de testes. Quando faltarem referências para uma decisão, pergunte antes de criar um padrão.

Se a pessoa pedir uma análise ou fizer uma pergunta, responda primeiro e aguarde autorização para editar. Responda de forma breve e direta. Mostre código apenas quando solicitado.

Limite as mudanças ao comportamento pedido. Preserve módulos alheios, formatos de resposta, códigos HTTP e contratos públicos. Evite abstrações, camadas, opções, Redis, filas, agendadores e chaves estrangeiras sem necessidade.

Escreva documentação Markdown e textos da interface em português brasileiro. Mantenha identificadores e comentários técnicos em inglês. Comente apenas comportamentos difíceis de deduzir. Use nomes oficiais das tags XML nos construtores e leitores de leiaute.

Ao finalizar, confira a complexidade, conversões inseguras, separação entre módulos, transações, regressões e mudanças fora do escopo.

## Segurança fiscal

- Nunca reenvie uma DPS automaticamente, aloque um segundo número para a mesma operação ou gere dados diferentes sob o mesmo identificador.
- Falha de transporte, tempo esgotado ou ausência de resultado na consulta não comprovam rejeição. Preserve `uncertain` enquanto faltar evidência.
- Nunca registre em logs nem versione certificados pessoais, chaves privadas, senhas, chaves da API, DPS assinadas, XML autorizados ou dados fiscais reais. Use exemplos sintéticos.
- Vincule cada regra do protocolo a uma fonte oficial. Registre dúvidas em [PROTOCOL_CHECKLIST.md](docs/PROTOCOL_CHECKLIST.md).
- Preserve os XSDs oficiais sem modificações. Registre os resumos SHA-256 em `schemas/<perfil>/SOURCE.md`.
- Nunca desative a verificação TLS. Mantenha o material de assinatura em memória durante o uso. A emissão em produção depende de autorização explícita.

## Organização do código

Coloque métodos públicos antes dos auxiliares privados. Prefira retornos antecipados, pouca aninhagem e objetos para conjuntos de parâmetros. Não altere argumentos, não use `delete` para remodelar objetos e remova código comentado. Separe etapas lógicas com linhas em branco.

- **Domínio.** Funções puras e síncronas recebem e devolvem valores. Aqui ficam XML, classificação de respostas, transições, elegibilidade e mapeamento de consultas. Sem Nest, entrada e saída ou `async`.
- **Aplicação.** Cada serviço coordena um caso de uso, chama as funções de domínio e acessa recursos por portas. Separe os casos de uso quando o serviço acumular responsabilidades.
- **Infraestrutura.** Adaptadores implementam portas. Mantenha as decisões de negócio no domínio.
- **Apresentação.** Controllers autenticam com `ApiKeyGuard`, validam com `ZodValidationPipe`, chamam um método de serviço, traduzem erros e devolvem o resultado. Não inclua laços, regras fiscais, bloqueios nem transações. Não passe objetos HTTP aos serviços.

Declare portas com interfaces e tokens de injeção em `domain/ports`. Entre módulos, use as portas exportadas. Injete `APP_CONFIG`. Reserve `process.env` na API para os pontos de composição, como `main.ts` e os comandos de terminal.

## Tipos, constantes e contratos

Evite `any`, `as any` e `as unknown as X`. Receba dados desconhecidos como `unknown` e restrinja o tipo explicitamente. Para colunas anuláveis, use `tipo | null`. Prefira uniões discriminadas e objetos `as const` a enumerações.

Nomeie estados, resultados, categorias, códigos fiscais, status HTTP, expressões regulares e limites em `domain/*.constants.ts` ou `*.types.ts`. Compartilhe em `src/shared` quando houver mais de um consumidor. Valores triviais como zero e um dispensam constantes.

Use Zod nas fronteiras de entrada e saída, inclusive nas respostas governamentais. Internamente use tipos de domínio. Reutilize os componentes de XML, assinatura, gzip, Base64, SHA-256, respostas da SEFIN, códigos fiscais e política de operações. Para status HTTP, use `shared/http/http-status.ts`.

## Erros

Use `200` para leituras e ações que devolvem dados, `201` para criação e `204` para alterações sem corpo. Retorne `{ "error": "<código>" }` e, em falhas de validação, `details` com os campos afetados.

Erros próprios de aplicação, domínio e infraestrutura estendem `DomainError<TCode>`. Cada módulo define a sua classe e códigos `as const`. Reutilize os erros técnicos compartilhados, como `TransportError`, `CertificateError`, `XmlParseError`, `XmlSignatureError` e `DataIntegrityError`. Os mapeadores usam `HttpStatusByCode` e `domainErrorToHttp`. O filtro global converte erros desconhecidos em `500` com `internal_error` e registra apenas classe e código.

Capture erros esperados por classe ou código. Traduza ou registre a falha e propague as inesperadas. Nunca devolva sucesso ou dados substitutos ao ocultar uma falha inesperada.

## Banco e transações

Use o construtor de consultas Drizzle. Recorra ao modelo `sql` parametrizado apenas quando a operação exigir. Defina nome, tipo, modo, tamanho e nulabilidade em `src/shared/db/schema/`. Grave os valores de negócio de forma explícita. Os padrões de `id`, `createdAt` e `updatedAt` podem ficar no banco.

Confira o DDL real. Gere migrações versionadas com `db:generate`, revise o SQL e aplique com `db:migrate`. Evite migrações manuais por padrão. Não use `db:push` na inicialização.

Restrinja `db.transaction` aos repositórios Drizzle. Mantenha transações curtas, sem chamadas HTTP, arquivos, processos filhos nem `Promise.all`. Use `clock_timestamp()` do banco para prazos e reservas temporárias.

## Testes e painel

Inclua testes em novas funcionalidades. Para correções, reproduza primeiro o defeito em teste quando viável. Prefira integração com PostgreSQL real em `test/**/*.int-spec.ts`. Simule as fronteiras externas por implementações das portas `NFSE_GATEWAY`, `DPS_PREPARER` e `CERTIFICATE_PROVIDER`. Use `*.spec.ts` para funções puras, conversões, análise de documentos e regras de domínio. Evite simulações extensas.

O painel é um consumidor opcional da API. Mantenha as credenciais administrativas no servidor e o acesso ao banco na API. Use os fluxos em português do Brasil. Respeite as condições de produção e os limites do protocolo.
