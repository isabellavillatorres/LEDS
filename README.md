# LEDS

Aplicação de matriz de competências e alocação de desenvolvedores do LEDS / IFES. O aluno mantém suas habilidades e disponibilidade semanal; gestores pesquisam talentos por habilidade, nível e horas livres.

## Funcionalidades

- Perfil com carga horária, habilidades e níveis de proficiência.
- Busca de talentos com filtros, texto e ordenação por aderência.
- Alocação e encerramento de alocações no Projeto X.
- Painel de ocupação calculado a partir das alocações ativas.
- Banco SQLite no navegador, persistido em `localStorage`.

## Executar localmente

Requer Node.js 18 ou superior.

```bash
npm install
npm run dev
```

## Variáveis de ambiente

O app atual ainda não se conecta ao Supabase: os dados ficam no SQLite do navegador. `.env.example` contém placeholders para uma integração futura e não configura o app por si só. Variáveis `VITE_*` ficam visíveis no navegador; nunca use uma chave `service_role` ou outro segredo nelas.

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

Não há autenticação nem servidor: os dados são exemplos locais no navegador e não são compartilhados entre usuários. O perfil exibido é o aluno de id 1 e o projeto de exemplo é o Projeto X.
