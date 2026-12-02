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

Antes do primeiro uso, abra o SQL Editor do Supabase e execute `esquema.sql`. O arquivo pode ser executado novamente para aplicar as permissões por perfil sem apagar os dados existentes.

## Perfis e permissões

- No cadastro, informe apenas tipo de conta, e-mail e senha. O aluno pode preencher nome, curso e carga horária depois, no próprio perfil.
- O aluno consulta e atualiza apenas seus dados e vê os projetos em que foi alocado pelo gestor.
- O gestor consulta todos os alunos e pode fazer alocações.
- Uma conta que solicita acesso de gestor fica pendente e não pode consultar dados até ser aprovada. Para ativar a primeira conta de gestor (ou converter uma conta existente que você controla), execute no SQL Editor do Supabase, substituindo pelo e-mail da pessoa autorizada:

```sql
UPDATE public.perfil_usuario AS pu
SET tipo_usuario = 'gestor'
FROM auth.users AS u
WHERE u.id = pu.user_id
  AND LOWER(u.email) = LOWER('gestor@exemplo.com')
  AND pu.tipo_usuario IN ('aluno', 'gestor_pendente');
```

Depois da aprovação, saia e entre novamente na aplicação. As políticas RLS do banco também aplicam essas restrições; ocultar telas no React não é a única proteção.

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

Os registros demonstrativos sem vínculo com uma conta continuam disponíveis para os gestores. Contas já existentes são vinculadas por e-mail quando possível; as demais recebem um cadastro de aluno próprio ao executar o esquema atualizado.
