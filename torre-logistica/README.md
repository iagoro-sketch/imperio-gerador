# Torre Logística

## Escopo atual
A plataforma está iniciando com **um único módulo: Desmembramento de Vales**. Nenhum outro módulo faz parte do escopo atual.

## Infraestrutura já criada
- Supabase: projeto `fixiaftyvsrwdaxszina`, região `sa-east-1`.
- Storage privado: bucket `torre-logistica`.
- Banco: tabelas iniciais para perfis, módulo, lotes operacionais, mapas, documentos gerados, tarefas do agente e auditoria.
- GitHub: este diretório documenta o projeto. A aplicação existente na raiz do repositório não deve ser substituída sem inspeção prévia.
- Aplicação web, publicação Cloudflare, autenticação de usuários, parser e agente local ainda não estão implementados.

## Módulo 01 — Desmembramento de Vales

### O que está comprovado pelos arquivos disponíveis
- A macro existente procura arquivos com o nome-base `PCF_<mapa>`.
- Formatos contemplados pela macro: arquivo sem extensão, PDF, CSV e TXT.
- O exemplo disponível é um PCF em PDF; também há referência a um arquivo antigo sem extensão.
- A macro antiga trabalha com as abas identificadas como `Planilha3` e `Planilha6`, usando a área `A7:AK200` na aba de preparação.
- A rotina utiliza os blocos de impressão `A:R` e `T:AK`.
- A rotina diferencia um ajudante de dois ajudantes e imprime em A4.
- A macro antiga procura os arquivos na pasta de rede `Y:\2026\PLANEJAMENTO\VALES\PCF VALES\`.

### Regra operacional de data
O processamento é feito para D+1: o arquivo é alimentado à noite para as rotas do dia seguinte. Por isso, o sistema deve manter separadas:
- **data/hora de processamento ou recebimento** do arquivo;
- **data operacional** das rotas contidas nele.

A estrutura do banco já possui `operational_date` e `created_at` no lote para registrar essas dimensões. Arquivos antigos usados em testes precisam ser identificáveis como históricos, sem serem confundidos com o lote operacional corrente.

### Pontos que ainda precisam de validação com arquivos reais
- A estrutura de um CSV tabular: o material disponível alerta que esse formato ainda não foi testado.
- Os campos exatos a extrair do PCF e as regras completas de associação entre mapa e vale.
- O modelo final de saída e a equivalência visual com a impressão atual.
- Regras de exceção e validação que não estejam explícitas na macro e nos arquivos de referência.

Não implementar regras presumidas para preencher essas lacunas.

## Tower Agent
O agente local Windows está planejado, mas ainda não foi implementado. Seu comportamento deverá seguir o fluxo operacional confirmado e ser validado com a impressora e os arquivos reais antes de qualquer impressão automática.

## Segurança
- O bucket de arquivos é privado.
- O RLS do banco e as políticas do Storage foram endurecidos por perfil (admin, operator e viewer).
- A atualização do próprio perfil pelo usuário foi bloqueada para impedir que alguém altere o próprio papel.
- O primeiro administrador ainda precisa ser provisionado de forma controlada.
- Não armazenar chaves service-role no navegador ou no repositório.

## Próximas etapas
1. Recuperar e inspecionar a planilha `.xlsm` original e o modelo PCF aprovado.
2. Validar os arquivos de entrada reais, inclusive um CSV tabular, se esse formato for utilizado.
3. Formalizar os campos e regras de saída somente a partir desses materiais e da confirmação do usuário.
4. Implementar o módulo web e o agente local com testes antes de liberar impressão automática.
