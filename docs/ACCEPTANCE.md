# Critérios de aceite

Esta matriz registra o resultado esperado e onde verificá-lo. A existência de um teste não comprova que a versão distribuída passou por ele. Consulte o [mapa de suítes](TESTING.md) e o [roteiro manual](VALIDATION.md).

## Pendências antes de liberar a versão

1. **Cadeia ICP-Brasil.** Conferir com `certs:list` se o pacote traz as raízes e ACs vigentes e se um A1 real passa na verificação nos dois modos.
2. **Troca de certificado.** Conferir as travas de ambiente, habilitação de produção, relógio e revogação também nas rotas de transmissão excepcional de operações e eventos. O caminho atual obtém a credencial separadamente.
3. **Restauração.** A rotina recusa bancos com tabelas de outro sistema e confere outra vez se a instalação está vazia, com as tabelas bloqueadas, antes de removê-las. Falta uma restauração completa com `pg_dump` e `pg_restore` reais e a recuperação após uma queda em cada etapa.
4. **Confirmação da emissão.** Conferir se uma mudança de ambiente, série, modelo ou emissor depois da revisão exige nova confirmação. O painel consulta o ambiente novamente ao enviar.
5. **Repetição de formulário.** Garantir que uma nova tentativa com a mesma chave preserve a data de emissão e os dados confirmados. Exercitar a perda da resposta HTTP.
6. **Série após restauração.** Verificar o uso da série aprovada também por clientes diretos da API. O painel usa o valor salvo e integrações enviam a série no corpo.
7. **Distribuição.** Verificar as imagens Docker em instalação limpa, a comunicação real da versão com painel e o download do DANFSe de uma nota autorizada. Remover dados privados do pacote antes da publicação.

## Instalação e atualização

| Cenário                               | Resultado esperado                                          | Verificação                  |
| ------------------------------------- | ----------------------------------------------------------- | ---------------------------- |
| Sem `ME_NOTA_MODE`                    | Seleção do servidor e manutenção do contrato existente      | Configuração e integração    |
| Compose em máquina limpa              | Assistente disponível e apenas a porta local 3000 publicada | Manual                       |
| Leitura dos segredos pelo painel      | Acesso negado                                               | Volumes e inspeção manual    |
| Migração pendente com dados locais    | Backup antes da migração. Falha interrompe a atualização    | Migrações e validação manual |
| Estrutura divergente no `db:baseline` | Divergências listadas e histórico intacto                   | Integração de baseline       |
| Mesmo banco em dois ambientes         | Contadores independentes e DPS única em cada ambiente       | Repositório de emissão       |

## Certificado, identidade e permissões

| Cenário                                                                        | Resultado esperado                                                                                                                                  |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Senha incorreta, titular divergente, validade expirada ou cadeia sem confiança | Arquivo recusado com diagnóstico.                                                                                                                   |
| Certificado revogado                                                           | Uso bloqueado.                                                                                                                                      |
| LCR indisponível e lista vigente em cache                                      | Aviso e uso da lista vigente.                                                                                                                       |
| LCR vencida ou nunca verificada                                                | Produção bloqueada.                                                                                                                                 |
| Relógio adiantado três minutos em duas medições válidas                        | Bloqueio com explicação.                                                                                                                            |
| A1 substituído durante a emissão                                               | Assinatura e mTLS usam o material selecionado inicialmente.                                                                                         |
| Documento assinado retomado com outro A1                                       | `certificate_changed` e XML preservado.                                                                                                             |
| Novo certificado de titular diferente                                          | Transmissão recusada.                                                                                                                               |
| Alteração de CPF ou CNPJ após a primeira DPS                                   | Alteração recusada.                                                                                                                                 |
| Credencial antiga com `is_operator`                                            | Mantém a permissão de resolução.                                                                                                                    |
| Rotação da credencial do painel                                                | Mesmo identificador, segredo antigo recusado e idempotência preservada.                                                                             |
| Integração tenta configurar o emissor                                          | HTTP 403.                                                                                                                                           |
| Navegador e armazenamento                                                      | Apenas dados necessários à exibição ou download. A chave nova de integração aparece uma vez. Nenhum segredo administrativo persistido no navegador. |
| Registros de execução                                                          | Sem senha, credencial, XML ou dados de tomador.                                                                                                     |

## Reconciliação, eventos e backup

| Cenário                                              | Resultado esperado                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------ |
| Máquina desligada por 30 horas                       | Ao menos uma consulta respondida antes de exigir atenção.                |
| Interrupção entre a reserva da consulta e a resposta | Contagem de respostas inalterada. Nova consulta respeita o intervalo.    |
| SEFIN indisponível durante dias                      | Sem rejeição presumida nem reenvio.                                      |
| Abertura repetida do painel                          | Consultas respeitam a política e a listagem permanece disponível.        |
| Cancelamento assinado descartado                     | Histórico mantido e novo cancelamento permitido.                         |
| Sincronização após descarte                          | Evento confirmado registrado sem reativar o descartado.                  |
| Restauração em instalação com dados                  | Recusa antes de qualquer modificação.                                    |
| Restauração concluída                                | Produção desligada até a decisão de série e a conferência das condições. |
| Operação assinada recuperada                         | Estado incerto, sem envio.                                               |
| Série nova com pendência antiga                      | Pendência visível e decisão de série independente.                       |
| Exportação simultânea à troca do certificado         | Alterações serializadas e manifesto consistente.                         |

Registre o resultado de cada cenário por versão. Identifique se a evidência veio de análise do código, teste automatizado, simulação, homologação ou produção.
