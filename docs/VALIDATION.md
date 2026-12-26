# Validação de ponta a ponta

Use uma instalação de teste isolada. Registre data, revisão, ambiente, resultado e pendências. Oculte documentos, nomes, tokens, identificadores fiscais e arquivos privados. Consulte os [bloqueios de liberação](ACCEPTANCE.md) antes de usar qualquer certificado real.

## Preparação

- [ ] Verificar as raízes públicas e os resumos dos XSDs.
- [ ] Em máquina limpa, executar `docker compose up -d --build` e `docker compose ps`. Conferir a saúde do banco e da API e a disponibilidade do painel.
- [ ] Conferir `docker compose port manager 3000`. A porta deve estar vinculada a `127.0.0.1`. A API e o banco ficam sem porta publicada na configuração padrão.
- [ ] Confirmar que o painel não consegue ler `/var/lib/me-nota/secrets` e que o volume da credencial é somente leitura.
- [ ] Conferir respostas, histórico do navegador e logs após cada fluxo. Não copiar dados reais para um chamado.

## Homologação

- [ ] Cadastrar o emissor. Verificar recusa de senha incorreta e de A1 com titular divergente. Conferir cadeia, uso, validade, LCR e mTLS com o A1 correto.
- [ ] Criar um modelo de serviço e confirmar o ambiente de homologação. Verificar os dados do resumo e a competência.
- [ ] Confirmar uma emissão e conferir a existência de uma única operação. Repetir o cenário de clique duplo em ambiente controlado.
- [ ] Localizar a nota, abrir as tentativas, baixar XML e PDF e comparar número, chave, tomador, serviço e valor. Verificar a indicação de homologação.
- [ ] Cancelar uma nota elegível. Conferir o evento aceito e o estado da listagem. Validar a sincronização de um cancelamento externo em outro cenário.
- [ ] Simular perda de resposta e indisponibilidade da SEFIN. A listagem deve carregar e a reconciliação deve apenas consultar.
- [ ] Em ambiente simulado, mudar a configuração em outra aba durante a revisão. A emissão não pode mudar de destino silenciosamente.
- [ ] Exercitar a troca de certificado com produção desligada, relógio bloqueado e LCR vencida. Nenhum pedido deve ser enviado nesses cenários.

## Produção

- [ ] Encerrar as pendências de segurança e validar a instalação específica. Conferir emissor, município, serviço, certificado, relógio, série e autorização.
- [ ] Usar somente uma operação fiscal legítima, expressamente autorizada, com dados conferidos. Confirmar a faixa de produção antes do envio.
- [ ] Conferir o XML autorizado, o PDF e a situação no portal. Em dúvida, reconciliar a operação existente.
- [ ] Registrar cancelamento somente quando aplicável e autorizado. Para cancelamento já realizado no portal, usar a sincronização. Não realizar uma emissão real para completar esta lista.

## Backup, restauração e atualização

- [ ] Exportar o backup manual e guardar a senha separadamente. Verificar a recusa de senha errada e arquivo alterado em uma cópia descartável.
- [ ] Usar banco novo e exclusivo, sem outras tabelas. Preservar a instalação original. Conferir o manifesto, o titular e os documentos importados.
- [ ] Conferir produção desligada, rotação da credencial do painel, normalização de pendências, série e ausência de reenvio.
- [ ] Avaliar falha de importação e possibilidade de recuperação em ambiente isolado. Validar que uma base com dados de terceiros permaneça intacta antes de liberar a funcionalidade.
- [ ] Em uma cópia local com migração pendente, conferir o backup preventivo e a retenção. Simular falha de backup e verificar a interrupção da atualização.
- [ ] Reiniciar e confirmar que as migrações não são reaplicadas e que os dados anteriores continuam acessíveis.
