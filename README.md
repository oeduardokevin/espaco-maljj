# Espaço Maljj — site + painel

Site público, reservas online, contratos com assinatura por rubrica, agenda, financeiro
e relatórios do **Espaço Maljj** (Justinópolis, Ribeirão das Neves/MG).

## Stack

Vite · React · TypeScript · Tailwind · shadcn/ui · Supabase (projeto `butcixwangycikwsilvb`, São Paulo) · Vercel (só no final)

## Rodar localmente (Git Bash no Windows)

```bash
cd "/c/Users/eduar/Downloads/espaco-maljj"
npm install
npm run dev
# em outra janela do Git Bash:
start chrome http://localhost:8080
```

O arquivo `.env.local` (fora do git) precisa ter:

```env
VITE_SUPABASE_URL=https://butcixwangycikwsilvb.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor local em http://localhost:8080 |
| `npm run typecheck` | checagem de tipos |
| `npm run lint` | lint |
| `npm run build` | build de produção em `dist/` |

## Estrutura

```
src/
  pages/            telas públicas (site, login, primeiro acesso)
  pages/admin/      as 8 abas do painel
  components/       layout, marca, componentes de tela
  components/ui/    base shadcn/ui no estilo Maljj (vidro + dourado)
  hooks/useAuth     sessão lida do aparelho + perfil da equipe
  lib/              authUser, sharedRequest, listMotion, datas, dados do espaço
supabase/
  migrations/       SQL versionado (aplicado no projeto do Supabase)
public/
  brand/            logo e símbolo em SVG (extraídos do PDF oficial)
  icons/            ícones do app (PWA)
  sw.js             service worker (cache + push que sempre aparece)
```

## Acesso ao painel

Só quem tem linha em `public.profiles` é equipe. Todas as tabelas do sistema usam
`public.is_staff()` nas regras de segurança (RLS). A proprietária troca a senha
provisória no primeiro acesso; o administrador troca em Configurações.
