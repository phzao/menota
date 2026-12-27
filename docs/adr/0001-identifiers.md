# ADR 0001 — Identificadores de registros

**Situação** — proposta de 07/12/2026. A implementação atual usa UUID como chave primária dos registros expostos.

## Contexto

O projeto de referência usa um identificador numérico interno e um UUID público. O MeNota precisa identificar operações, contribuintes e eventos sem expor uma sequência numérica gerada pelo banco.

## Alternativas

| Estratégia                      | Consequência                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| UUID único em `id`              | Um identificador em consultas, respostas e testes. Menos conversões.                           |
| `id` numérico e `publicId` UUID | Índices numéricos menores para algumas consultas. Exige conversão em repositórios e respostas. |

## Proposta e impacto

Manter o UUID único enquanto volume e padrões de consulta não justificarem outro desenho. A autorização sempre deve conferir o acesso do chamador. Conhecer um UUID não concede permissão.

Se a segunda alternativa for adotada, migrar schema, repositórios, DTOs e testes em conjunto. A chave de acesso da NFS-e e o identificador da DPS seguem os leiautes fiscais próprios.
