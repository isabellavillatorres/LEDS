# LEDS

Aplicação de matriz de competências e alocação de desenvolvedores do LEDS / IFES. O aluno mantém suas habilidades e disponibilidade semanal; gestores pesquisam talentos por habilidade, nível e horas livres.

## Funcionalidades

- Perfil com carga horária, habilidades e níveis de proficiência.
- Busca de talentos com filtros, texto e ordenação por aderência.
- Alocação e encerramento de alocações no Projeto X.
- Painel de ocupação calculado a partir das alocações ativas.
- PostgreSQL hospedado no Supabase.
- Login e criação de conta por e-mail e senha usando Supabase Auth.

## Executar localmente

Requer Node.js 18 ou superior.

```powershell
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Preencha VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY com os valores do seu projeto Supabase.
npm run dev
```

## Variáveis de ambiente

No Supabase, copie a Project URL e a chave publicável (anon/publishable) para `.env`. Nunca use a chave `service_role` no frontend. Arquivos `.env` locais são ignorados pelo Git; envie apenas o `.env.example`.

Antes do primeiro uso, abra o SQL Editor do Supabase e execute `esquema.sql`. Ele cria as tabelas PostgreSQL, os dados demonstrativos e políticas RLS que exigem login.

Em Supabase → Authentication → URL Configuration, configure a URL principal do site e inclua o domínio da Vercel e `http://localhost:5173` nas URLs de redirecionamento.

Na Vercel, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em Project Settings → Environment Variables, para os ambientes Production, Preview e Development. Depois, faça um novo deploy.

Para criar e testar o bundle de produção:

```bash
npm run build
npm run preview
```

## Publicar na Vercel

Importe este repositório na Vercel usando o framework Vite. As configurações padrão são:

- Build command: `npm run build`
- Output directory: `dist`
- Root directory: `./`

## Limitações

O app usa um conjunto compartilhado de dados demonstrativos. Todas as contas autenticadas podem consultar e editar esse conjunto; não use dados pessoais reais até implementar permissões por usuário/gerente. O perfil inicial e o Projeto X são dados de exemplo.
