# Conferência do protocolo da NFS-e Nacional

Use este documento para separar as regras documentadas das decisões internas da aplicação. Registre a data e a versão consultadas em cada atualização.

## Fontes oficiais de referência

- [Documentação de produção](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual)
- [Produção restrita](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita)
- [APIs dos dois ambientes](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/apis-prod-restrita-e-producao)
- [Reforma tributária do consumo](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc)
- [Comunicado sobre a transição de versões](https://www.gov.br/nfse/pt-br/noticias/releases-1-2-e-3-em-producao/)
- [Anexo I v1.02 de 10/12/2026](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/anexo-i-sefin-adn-dps-nfse-snnfse-v1-02-20261210.xlsx/@@download/file)
- [Manual do contribuinte](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-emissor-publico-api-sistema-nacional-nfs-e.pdf/@@download/file)

## Perfis incluídos

| Finalidade                         | Origem e resumos                                                       |
| ---------------------------------- | ---------------------------------------------------------------------- |
| Produção v1.02, SEFIN `/v2/`       | [NT 009 de 08/12/2026](../schemas/nt009-prod-20261208/SOURCE.md)       |
| Homologação v1.02                  | [NT 004 de 08/12/2026](../schemas/nt004-restricted-20261208/SOURCE.md) |
| Referência de produção v1.01       | [NT 004 de 09/02/2026](../schemas/nt004-prod-20260209/SOURCE.md)       |
| Referência de homologação anterior | [NT 004 de 24/11/2026](../schemas/nt004-restricted-20261124/SOURCE.md) |

O identificador da DPS, o UUID da operação, o número da NFS-e e a chave de acesso são distintos. As chaves v1.02 podem conter letras. Valide `TSChaveNFSe` e `TSIdNFSe` pelo perfil. Use o `pedRegEvento` da versão ativa para o cancelamento.

## Restrições observadas nos esquemas

No pacote de fevereiro de 2026, `TCTribTotal` admite uma escolha entre `vTotTrib`, `pTotTrib`, `indTotTrib` e `pTotTribSN`. O gerador oferece as alternativas do cenário implementado. `TSTipoRetISSQN` permite `1`, `2` e `3`. A assinatura de `TCDPS` vem depois de `infDPS`. Nesse perfil, `TSIdDPS` e `TSCNPJ` exigem dígitos. `TSDateTimeUTC` não aceita frações de segundo nem o sufixo `Z`.

Na substituição, `subst` aparece após `cLocEmi` e antes de `prest`. Informe `chSubstda` e `cMotivo`. Os códigos previstos são `01`, `02`, `03`, `04`, `05` e `99`. Quando informado, `xMotivo` tem de 15 a 255 caracteres. A nova DPS referencia uma operação autorizada do mesmo ambiente e contribuinte. A aplicação preserva o vínculo entre os registros.

## Respostas e recuperação

| Código ou resultado                                | Tratamento                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `E0008`                                            | Emissão posterior ao processamento. Confira hora e fuso.                                 |
| `E0712`                                            | Para ME/EPP, a aplicação impede o indicador de total antes de reservar a DPS.            |
| `E1235`                                            | Rejeição por validação do esquema. Confira o XML e o perfil.                             |
| `E2404`                                            | Consulta sem NFS-e correspondente. Isoladamente, não prova rejeição nem libera o número. |
| `E999`, falhas de rede, HTTP 5xx ou corpo inválido | Resultado incerto. Consulte antes de decidir.                                            |
| NFS-e com HTTP de falha ou de outra DPS            | Não autoriza. A operação fica incerta e pode ser consultada de novo.                     |
| HTTP 401 ou 403 do governo                         | A tentativa registra falha de acesso. A operação fica incerta.                           |

A aplicação reconhece códigos em diferentes formatos de resposta, inclusive `erro`, `erros`, `codigo` e `Codigo`. Ao reconciliar uma rejeição conhecida registrada como incerta, confira o código original e a evidência da consulta. Um resultado desconhecido não autoriza reenvio.

## Pendências de validação

- [ ] Conferir os endereços, o comportamento mTLS e a versão do manual em cada ambiente.
- [ ] Conferir publicação, integridade dos arquivos, algoritmos de assinatura e canonicalização.
- [ ] Validar adesão do município, prestador e serviço, inclusive a exigência de inscrição municipal e o caso `E0120`.
- [ ] Confirmar códigos de duplicidade, tolerância temporal e regra de numeração após rejeição. A aplicação preserva o número consumido.
- [ ] Verificar substituição completa, eventos gerados e rejeições municipais em homologação.
- [ ] Confirmar em homologação que a NFS-e devolvida contém o `infDPS` da DPS enviada, como exigem os XSDs. A autorização depende dessa correspondência.
- [ ] Registrar evidência do cancelamento `101101` por envio direto e por consulta, incluindo arquivos retornados com dupla codificação Base64.
- [ ] Conferir a liberação de produção separadamente para a instalação avaliada.
