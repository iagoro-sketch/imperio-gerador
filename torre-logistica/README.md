# Torre Logística

## Escopo atual
A plataforma está iniciando com **um único módulo: Desmembramento de Vales**.

## Fonte funcional de referência
A referência oficial é a planilha **Desmembramento de Vales - 2026.xlsm**, acompanhada da macro VBA `Módulo1_atualizado.bas` e dos PCFs de exemplo já enviados.

### Abas relevantes
- **DESMEMBRAMENTO**: corresponde à `Planilha3` referenciada pela macro. É a origem da lista de mapas e das informações que alimentam o processamento.
- **PCFS**: corresponde à `Planilha6` referenciada pela macro. Recebe o conteúdo do PCF e prepara os blocos de impressão.
- **BASE**: cadastro e dados de referência consultados pelas fórmulas para cruzar informações de pessoas, cargos, clientes, retornos, veículos e placas.
- **TUTORIAL**: material de orientação da planilha original.

A aba **HISTORICO** não faz parte do fluxo principal a ser reproduzido no módulo web. Abas auxiliares e bases de origem devem ser tratadas apenas conforme sua participação comprovada nas fórmulas e no processamento; não são módulos separados.

## Lógica confirmada da macro
1. A macro inicia na aba DESMEMBRAMENTO, a partir da célula C08, e percorre os mapas linha a linha.
2. Se a coluna de controle indicar `ANTECIPADO TT`, a macro pula a linha seguinte.
3. O processamento termina quando o mapa é `-` ou vazio.
4. Para cada mapa, limpa `PCFS!A7:AK200`.
5. Procura o arquivo `PCF_<mapa>` na pasta de rede original. A ordem de procura é: sem extensão, `.pdf`, `.csv`, `.txt`.
6. PDF é aberto no Word para conversão/cópia do conteúdo; TXT, CSV e arquivo sem extensão são abertos como texto.
7. O conteúdo copiado é colado em `PCFS!A7` e `PCFS!T7`; o número do mapa é gravado em `PCFS!A1`.
8. A célula `PCFS!B1` determina a quantidade de blocos:
   - `0`: a macro avisa que não encontrou referência de mapa ou equipe;
   - `1`: imprime o bloco `A:R`;
   - `2`: imprime primeiro `A:R` e depois `T:AK`.
9. A configuração explícita do primeiro bloco usa papel A4, orientação retrato, margens laterais de 0,25 pol., margens superior/inferior de 0,30 pol., centralização horizontal e ajuste para uma página de largura. O segundo bloco também é impresso em retrato e ajustado a uma página de largura.

A macro original usa a pasta `Y:\\2026\\PLANEJAMENTO\\VALES\\PCF VALES\\`. O módulo web/agente deverá substituir o caminho fixo por uma entrada configurável, sem alterar a regra de identificação dos arquivos.

## Regra operacional de data
O processamento é feito para **D+1**: arquivos alimentados à noite correspondem às rotas do dia seguinte. O sistema deve separar:
- data/hora de recebimento e processamento do arquivo;
- data operacional das rotas contidas no arquivo.

Arquivos antigos usados em testes devem ser identificados como dados de teste/históricos e não confundidos com o lote operacional atual.

## Infraestrutura
- Supabase: projeto `fixiaftyvsrwdaxszina`, região `sa-east-1`.
- Storage privado: bucket `torre-logistica`.
- Banco inicial: perfis, registro do módulo, lotes operacionais, mapas, documentos gerados, tarefas do agente e auditoria; RLS habilitado.
- GitHub: documentação deste projeto neste diretório.
- Cloudflare: conta consultada sem projeto Pages e sem zona/domínio cadastrado. **Ainda não há aplicação publicada nem domínio ativado.**

## Interface inicial
- Primeira interface visual criada em `app/index.html`, isolada em `torre-logistica/app/` para não interferir no Painel Roteirizador existente na raiz do repositório.
- Identidade visual proposta: branco, azul-marinho e azul médio; cartões baixos, horizontais e discretos.
- Símbolo vetorial inicial em `app/logo.svg` e `app/favicon.svg`.
- A interface atual é apenas uma prévia visual: o seletor local de arquivos não envia nem processa dados.

## O que ainda não está implementado
- Integração operacional da interface com Supabase/Auth/Storage.
- Parser validado para todos os formatos de PCF.
- Reprodução visual final dos documentos e validação página a página com a impressão da planilha.
- Agente local Windows e integração real com impressora.
- Deploy Cloudflare e domínio de acesso.

## Critérios de implementação
Não inventar campos, regras de associação, exceções ou resultados. Antes de automatizar o processamento, validar o parser e o layout contra os arquivos reais de PCF e contra as abas DESMEMBRAMENTO/PCFS da planilha 2026. O CSV tabular precisa de validação própria antes de ser considerado suportado.
