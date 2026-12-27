# Política de segurança

Para comunicar uma vulnerabilidade, use o canal privado de segurança do repositório no GitHub, quando disponível, ou procure o mantenedor em particular. Informe a versão, o modo de execução, o comportamento observado e os passos mínimos para reproduzi-lo com dados fictícios.

## Antes de compartilhar arquivos

- Revise os arquivos preparados para o commit e o conteúdo de cada ZIP. O `.gitignore` não filtra arquivos compactados manualmente.
- Exclua `.env`, credenciais, certificados de titular, chaves privadas, senhas, cópias de segurança, cargas de teste reais, DPS assinadas, XML autorizados e documentos dos contribuintes. Aplique o mesmo cuidado aos logs, capturas de tela, chamados e resultados de integração contínua.
- Em `apps/api/certs/icp-brasil/` entram somente certificados públicos das autoridades certificadoras, após conferência da origem e do SHA-256.
- Se uma credencial tiver sido publicada, revogue-a e avalie a exposição do histórico e dos artefatos distribuídos. Remover o arquivo da versão atual não invalida uma cópia já divulgada.

## Antes de operar

Mantenha a validação TLS e a conferência do titular. Preserve a chave privada em memória durante o uso. Não publique o painel sem autenticação na rede. Restrinja o acesso aos volumes e use banco exclusivo. Guarde a senha do backup manual separadamente.

Confira os [riscos pendentes](docs/ACCEPTANCE.md) antes de habilitar produção, restaurar um backup ou retomar uma transmissão com outro certificado.
