# CONTROL TOWER — Logística Inteligente

## Identidade
Marca: **CONTROL TOWER**. Assinatura: **Logística Inteligente**.
Símbolo: torre de monitoramento estilizada com órbita de acompanhamento, conforme a identidade aprovada.

## Aplicação
O app está isolado em `torre-logistica/app/`, sem alterar a aplicação existente do Painel Roteirizador na raiz do repositório.

## Módulo atual
O único módulo nesta etapa é **Desmembramento de Vales**.

### Disponível nesta versão
- Tela de login integrada ao Supabase Auth.
- Dashboard de acompanhamento.
- Recebimento múltiplo de arquivos PCF/PDF/CSV/TXT.
- Registro de data operacional distinta do horário de recebimento.
- Marcação explícita de lotes de teste/históricos.
- Armazenamento privado no bucket `torre-logistica`.
- Consulta de arquivos recebidos e indicadores de lotes/mapas/documentos.
- Área de Administração condicionada ao perfil `admin` e protegida também pelas políticas RLS existentes.
- Favicon e logo vetoriais.

### Ainda não homologado
O recebimento de arquivos e o registro de lotes estão implementados. **A leitura automática do conteúdo dos PCFs, a associação dos mapas, a regra de antecipado TT, a montagem dos blocos A:R / T:AK e a geração fiel dos documentos para impressão ainda não estão implementadas/homologadas nesta versão.** A interface informa esse limite e não simula resultados.

## Configuração inicial de acesso
O projeto Supabase está vazio de usuários no momento desta publicação. Para habilitar o primeiro login:
1. No Supabase Dashboard, acesse Authentication > Users e crie o usuário com e-mail `gabriely@controltower.local`, senha definida pela administradora e e-mail confirmado.
2. Copie o UUID do usuário criado.
3. Execute no SQL Editor, substituindo o UUID:
   ```sql
   insert into public.profiles (id, email, full_name, role)
   values ('UUID_DO_USUARIO', 'gabriely@controltower.local', 'Gabriely', 'admin')
   on conflict (id) do update
   set email = excluded.email, full_name = excluded.full_name, role = 'admin';
   ```
4. Na tela de login, use o nome de usuário `Gabriely`; a aplicação o converte para o e-mail acima.

A senha não é armazenada no código-fonte nem no repositório. A aplicação usa o fluxo Supabase Auth e as políticas RLS já existentes para restringir as ações administrativas.

## Infraestrutura
- Supabase projeto `fixiaftyvsrwdaxszina`, região `sa-east-1`.
- Cloudflare Worker `control-tower`.
- Repositório: `iagoro-sketch/imperio-gerador`.
- Endereço inicial de publicação: `https://control-tower.gabrielysilva27.workers.dev`.
- O endereço `workers.dev` é um subdomínio Cloudflare. Não havia zona/domínio personalizado registrado nesta conta durante a publicação.

## Arquivos
- `app/index.html`: interface.
- `app/logo.svg`: logotipo vetorial.
- `app/favicon.svg`: ícone do navegador.
- `worker.js`: versão empacotada servida pelo Cloudflare Worker.
