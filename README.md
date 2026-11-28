# Espaço Maljj — Plataforma de Gestão para Espaço de Eventos

Sistema completo (site público + painel administrativo) para gestão de um espaço de eventos: site institucional, reservas online, contratos com assinatura digital, agenda, controle financeiro e relatórios.

🔗 Projeto real em produção para o **Espaço Maljj** (Ribeirão das Neves/MG).

## Funcionalidades

- **Site público** com apresentação do espaço, galeria e formulário de reserva
- **Reservas online** com agenda de disponibilidade
- **Contratos digitais** com assinatura por rubrica, gerados e enviados automaticamente ao cliente
- **Painel administrativo** com controle de acesso por perfil (equipe/proprietária/administrador)
- **Módulo financeiro** com vencimentos, planos e relatórios
- **PWA** — instalável como aplicativo, com service worker e notificações push
- Segurança a nível de linha (Row Level Security) no banco de dados

## Stack técnica

| Camada | Tecnologia |
|---|---|
| Frontend | React + TypeScript + Vite |
| UI | Tailwind CSS + shadcn/ui |
| Backend / Banco de dados | Supabase (Postgres, Auth, RLS) |
| Deploy | Vercel |
| Testes | Vitest |

## Estrutura do projeto

```
src/
  pages/            telas públicas (site, login, primeiro acesso)
  pages/admin/       abas do painel administrativo
  components/        layout, identidade visual, componentes de tela
  components/ui/     base de componentes (shadcn/ui) com tema próprio
  hooks/              hooks de autenticação e sessão
  lib/                integrações, utilitários e regras de negócio
  integrations/supabase/  cliente e tipos gerados do Supabase
supabase/
  migrations/         histórico versionado do schema do banco
public/
  brand/              identidade visual (logo, símbolo)
  icons/               ícones do PWA
```

## Rodando localmente

Pré-requisitos: Node.js 18+ e uma instância do [Supabase](https://supabase.com).

```bash
npm install
cp .env.example .env.local   # preencha com as credenciais do seu projeto Supabase
npm run dev
```

| Comando | Descrição |
|---|---|
| `npm run dev` | ambiente de desenvolvimento |
| `npm run build` | build de produção (`dist/`) |
| `npm run typecheck` | checagem de tipos TypeScript |
| `npm run lint` | lint do código |
| `npm run test` | testes automatizados |

## Controle de acesso

O acesso ao painel é restrito a usuários cadastrados como equipe no banco de dados, com permissões aplicadas via políticas de Row Level Security diretamente no Postgres — a lógica de autorização não depende apenas do frontend.

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](./LICENSE).

---

Desenvolvido por **Eduardo Kevin** — [GitHub](https://github.com/oeduardokevin)
