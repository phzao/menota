# Como contribuir

Leia [AGENTS.md](AGENTS.md) e o [mapa dos módulos](docs/ARCHITECTURE.md) antes de começar. Concentre cada solicitação de alteração em um comportamento e descreva o problema, a solução, a compatibilidade e como verificar o resultado.

- Mantenha os controllers pequenos e o acesso ao banco nos repositórios. A API deve funcionar sem o painel.
- Siga os padrões do módulo. Evite novas dependências, chaves estrangeiras e infraestrutura sem necessidade demonstrada.
- Para mudanças fiscais, indique o documento oficial, o ambiente e a versão do leiaute. Anexe evidências de homologação com dados ocultos. Registre o que ainda precisa de confirmação.
- Atualize a documentação em português brasileiro e o [histórico](CHANGELOG.md). Preserve nomes de identificadores e contratos públicos.
- Para organizar os imports, execute `pnpm lint:fix` e depois `pnpm format`, nessa ordem. O `lint:fix` aplica todas as regras com correção automática, então revise o diff. No VS Code, a extensão do ESLint faz o mesmo ao salvar com o atalho. O salvamento automático não corrige nada.
- Execute as [verificações](docs/TESTING.md), incluindo a integração, e indique eventuais etapas não executadas.
- Revise o conteúdo do commit conforme a [política de segurança](SECURITY.md).
