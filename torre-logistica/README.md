# CONTROL TOWER — Logística Inteligente

## Identidade
Marca: **CONTROL TOWER**. Assinatura: **Logística Inteligente**.
Símbolo: torre de monitoramento estilizada com órbita de acompanhamento, conforme a identidade aprovada.

## Aplicação
O app está isolado em `torre-logistica/app/`, sem alterar a aplicação existente do Painel Roteirizador na raiz do repositório.

## Módulo atual
O único módulo visível nesta etapa é **Desmembramento de Vales**. A aplicação abre diretamente nele; não há Dashboard separado.

### Disponível nesta versão
- Tela de login integrada ao Supabase Auth.
- Menu de perfil compacto; Administração aparece somente para o perfil `admin`.
- Recebimento múltiplo manual de arquivos PCF/PDF/CSV/TXT como contingência.
- Marcação explícita de lotes de teste/históricos.
- Armazenamento privado no bucket `torre-logistica`.
- Consulta dos arquivos recebidos e seus estados.
- Favicon e logo vetoriais.

A data operacional foi retirada da interface. O schema atual ainda exige o campo `operational_date`; o app o preenche internamente com a data de recebimento para manter compatibilidade, sem apresentar ou solicitar D+1 ao usuário.

### Integração do agente — pendente
A tela do módulo já está estruturada para o fluxo pretendido:
1. Acessar uma sessão autorizada do Promax.
2. Consultar as rotinas definidas.
3. Coletar os arquivos PCF e alimentar a Control Tower.
4. Aplicar as regras homologadas do desmembramento.
5. Gerar os documentos e encaminhar para impressão em uma estação autorizada.

A integração ainda não está conectada. A análise dos Workers da conta encontrou os serviços `workstation-armazem` e `painel-armaz-m`, mas o código disponível do primeiro é de uma aplicação web/API e não contém um executor de navegador para Promax; o segundo está publicado como assets estáticos, sem código de agente disponível para inspeção. Não há, portanto, base técnica suficiente para afirmar que o agente existente já pode ser acionado pela Control Tower.

O recebimento manual permanece disponível como contingência. A aplicação não simula a execução do agente nem o envio para impressão.

### Ainda não homologado
A leitura automática do conteúdo dos PCFs, a associação dos mapas, a regra de antecipado TT, a montagem dos blocos A:R / T:AK e a geração fiel dos documentos para impressão ainda não estão implementadas/homologadas nesta versão.

## Acesso
- Usuário administrador: `Gabriely`.
- O perfil `admin` foi configurado na tabela `profiles` e vinculado à conta Supabase Auth.
- Novos usuários e permissões continuam sendo administrados pelo Supabase até a implementação da gestão de contas dentro da página Administração.
- A senha não é armazenada no código-fonte nem no repositório.

## Infraestrutura
- Supabase projeto `fixiaftyvsrwdaxszina`, região `sa-east-1`.
- Cloudflare Worker `control-tower`.
- Repositório: `iagoro-sketch/imperio-gerador`.
- Endereço: `https://control-tower.gabrielysilva27.workers.dev`.
- O endereço `workers.dev` é um subdomínio Cloudflare. Ainda não há domínio personalizado vinculado à conta.

## Arquivos
- `app/index.html`: interface.
- `app/logo.svg`: logotipo vetorial.
- `app/favicon.svg`: ícone do navegador.
- `worker.js`: versão empacotada servida pelo Cloudflare Worker.


## Fluxo de extração atualizado — 03.03.22

A sequência automática é 03.05.26 (Vales) → 03.11.29 (Escala de Equipe) → 03.03.22 (Relatório de Prestação de Contas), sempre com a mesma data operacional.

A 03.03.22 é configurada com Mapa 0–999999, Caixa 0–99999, Data igual à data dos outros relatórios, Mapas Liberados, Lista Descartável desmarcada, Lista Produtos marcada, Somente Resumo desmarcada e Mapas Atualizados marcado. O agente tenta exportar PCF primeiro, seguido de CSV/PDF como alternativas.
