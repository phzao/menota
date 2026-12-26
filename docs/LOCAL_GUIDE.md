# Guia de instalação local

O assistente configura um emissor por instalação. Separe o CPF ou CNPJ, os dados fiscais confirmados com o contador, o arquivo A1 (`.pfx` ou `.p12`) e sua senha. Você precisará de internet para acessar a SEFIN e consultar a lista de certificados revogados.

## 1. Instalar e abrir

1. Instale o Docker com o Compose e abra a pasta que contém `compose.yaml`.
2. Execute os comandos abaixo e aguarde os serviços iniciarem.

```sh
docker compose up -d --build
docker compose ps
```

Abra [http://localhost:3000](http://localhost:3000). Se a página ainda estiver indisponível, confira a situação da API e do PostgreSQL com `docker compose ps`. Não publique o painel em outra interface de rede.

Para parar, use `docker compose stop`. Para voltar, use `docker compose start`. **Não remova os volumes**. Eles guardam o histórico, os segredos e os backups automáticos.

## 2. Configurar o emissor

1. **Empresa.** Digite o documento, o município de emissão e a inscrição municipal quando aplicável. Confira a opção pelo Simples Nacional, o regime especial e, quando exigido, o regime de apuração. Confira o documento antes do primeiro teste. A primeira operação fiscal bloqueia a troca de titular, inclusive em homologação.
2. **Certificado.** Selecione o A1 e informe a senha. Verifique o titular, a cadeia, a validade e a situação da revogação. O resultado da conexão com a SEFIN é apresentado separadamente.
3. **Modelo de serviço.** Defina o nome, o código nacional de tributação, a descrição, o município de prestação, a NBS quando aplicável, o ISS, a retenção e os campos de tributos. Confirme esses dados para cada serviço.

Um erro na inscrição municipal em homologação não autoriza alterar automaticamente o cadastro fiscal de produção. Confira o ambiente e os dados registrados.

## 3. Conferir uma emissão em homologação

Abra **Emitir**, selecione um modelo e preencha a descrição, o valor, a competência e o tomador. Use dados adequados ao ambiente de teste. Confira o resumo e o ambiente antes de confirmar. Não altere as configurações em outra aba. Se algo mudar, feche o formulário e confira novamente.

| Resultado      | Como proceder                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| Autorizada     | Em **Notas**, confira número, chave, valor e tomador. Baixe o XML e o PDF.                             |
| Rejeitada      | Consulte o código e a mensagem. Corrija a causa antes de iniciar outra operação.                       |
| Incerta        | Abra **Pendências** e consulte a operação. Não emita uma segunda nota para o mesmo serviço.            |
| Requer atenção | Guarde as evidências, consulte a SEFIN e só resolva manualmente quando o resultado estiver comprovado. |
| Descartada     | Confira o motivo. O número reservado continua consumido.                                               |

Se a tela travar ou a resposta se perder, procure a operação em **Notas** antes de abrir um novo formulário.

## 4. Habilitar produção

**Nesta revisão, mantenha a produção desligada até concluir as [verificações de liberação](ACCEPTANCE.md).** O painel pode mudar de ambiente entre a revisão e a confirmação se a configuração mudar em outra aba.

Quando a instalação estiver validada, abra **Configurações**, confira o perfil, a validade e a revogação do A1, a conexão com produção, o relógio e a série. Digite o documento do emissor para confirmar. A homologação é recomendada. Toda emissão em produção tem efeito fiscal real.

## 5. Consultar, cancelar e acompanhar

Em **Notas**, filtre por período, documento do tomador e situação. Abra os detalhes para consultar tentativas e baixar documentos. Guarde os XML pelo prazo aplicável, confirmado com o responsável fiscal.

Para solicitar um cancelamento, confira a nota, selecione o motivo, escreva a justificativa e confirme uma vez. Se já cancelou pelo portal, use **Sincronizar cancelamento**. Essa ação consulta o evento e o registra localmente. Se o pedido estiver incerto, acompanhe o próprio evento.

Se a troca do A1 bloquear um documento já assinado, preserve o XML e examine a pendência. Não use a transmissão com o certificado atual até validar as proteções descritas em [ACCEPTANCE.md](ACCEPTANCE.md).

## 6. Fazer backup e restaurar

Em **Configurações → Backup**, escolha uma senha de pelo menos 12 caracteres e baixe o arquivo `.menota`. Ele reúne o banco, o certificado, as configurações e os segredos. Guarde uma cópia fora do computador e mantenha a senha em local separado. A aplicação não recupera a senha. Se o certificado cadastrado não abrir, o backup é recusado até você enviar o certificado de novo.

O backup automático local protege a atualização do banco. A instalação guarda as três cópias mais recentes e depende da chave local para abri-las. Faça também um backup manual antes de atualizar.

**Atenção à restauração.** A versão atual remove as tabelas do esquema `public` antes de importar os dados. Use exclusivamente uma instalação nova, isolada, com banco dedicado e descartável. Nunca restaure sobre a única cópia dos dados.

1. Preserve a instalação original e impeça emissões simultâneas nas duas máquinas.
2. Abra **Configurações → Backup → Restaurar**, escolha o arquivo e informe a senha. Aguarde a reinicialização.
3. Confira o emissor, a validade do A1, as credenciais e o histórico. Os registros em andamento passam por consulta. Nenhum documento deve ser reenviado automaticamente.
4. Mantenha a produção desligada. Em **Numeração**, prefira uma série nova, ausente do histórico e sem uso em outro sistema. Só continue a série anterior se não houver pendências impeditivas e se tiver certeza de que ninguém emitiu depois do backup. Confira também a série enviada pelas integrações.
5. Consulte as pendências antigas. A ausência de uma nota na consulta não comprova que o número esteja livre.

## 7. Atualizar e diagnosticar

Após guardar um backup manual, leia o [histórico](../CHANGELOG.md), atualize os arquivos do projeto e execute novamente `docker compose up -d --build`. Preserve os volumes. Se uma migração falhar, interrompa a atualização e investigue a causa.

| Sintoma                    | Primeira verificação                                                          |
| -------------------------- | ----------------------------------------------------------------------------- |
| Painel indisponível        | Veja se a porta 3000 está livre e se a API está saudável.                     |
| Cadeia sem confiança       | Veja [Cadeia de confiança](USAGE.md#cadeia-de-confiança). Não troque a senha. |
| Lista de revogação vencida | Restabeleça a conexão e repita a verificação.                                 |
| Relógio divergente         | Sincronize o relógio do sistema e repita a consulta.                          |
| Backup não abre            | Confira a senha e a integridade do arquivo. Preserve o original.              |

Consulte [o manual técnico](USAGE.md) para configurações avançadas. O painel não envia notas por e-mail, não gerencia vários emissores e não reenvia automaticamente uma DPS.
