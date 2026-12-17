# Torre Logística

Plataforma modular de operações logísticas. O primeiro módulo é Desmembramento de Vales.

## Infraestrutura
- Supabase: projeto `fixiaftyvsrwdaxszina` (organização WMS, região sa-east-1).
- Storage privado: bucket `torre-logistica`.
- Banco: migrations versionadas no Supabase.
- GitHub: este diretório contém a especificação inicial; não altera o app existente na raiz.
- Cloudflare: publicação será configurada como aplicação independente após definir o projeto/Worker de destino.

## Módulo 01 — Desmembramento de Vales
Fluxo:
1. Upload de PCF sem extensão, PDF, CSV ou TXT.
2. Identificação da data operacional e número do mapa.
3. Extração e normalização dos campos.
4. Validação de duplicidades, campos ausentes e totais.
5. Conferência humana para casos divergentes.
6. Geração de PDF no modelo PCF aprovado.
7. Registro de impressão e auditoria.

## Tower Agent
Agente local Windows planejado para observar uma pasta de entrada, enviar arquivos ao sistema, receber documentos liberados e encaminhá-los à impressora configurada. A impressão automática só ocorrerá após validações aprovadas e configuração explícita da impressora. O navegador sozinho não imprime silenciosamente.

## Regras de segurança
- Arquivos e documentos ficam em bucket privado.
- Acesso exige autenticação.
- Não armazenar service-role keys no navegador ou no repositório.
- Toda alteração de status e impressão deve gerar evento de auditoria.
- Processamentos devem ser idempotentes para evitar mapas e impressões duplicados.

## Próxima etapa
Implementar a aplicação web independente e configurar o domínio/Pages ou Worker, sem substituir o sistema atualmente publicado no repositório.
