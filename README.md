# Espaço Maljj — Event Venue Management Platform

Full system (public website + admin dashboard) to run an event venue: company website, online reservations, digitally signed contracts, scheduling, financial control and reports.

🔗 Real project in production for **Espaço Maljj** (Ribeirão das Neves, MG, Brazil).

## Features

- **Public website** presenting the venue, with a photo gallery and booking form
- **Online reservations** with an availability calendar
- **Digital contracts** signed by initials, generated and sent to the client automatically
- **Admin dashboard** with role-based access (staff / owner / administrator)
- **Finance module** with due dates, plans and reports
- **PWA**: installable as an app, with a service worker and push notifications
- Row Level Security (RLS) enforced in the database

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React + TypeScript + Vite |
| UI | Tailwind CSS + shadcn/ui |
| Backend / Database | Supabase (Postgres, Auth, RLS) |
| Deploy | Vercel |
| Tests | Vitest |

## Project structure

```
src/
  pages/                 public screens (website, login, first access)
  pages/admin/           admin dashboard tabs
  components/            layout, brand identity, screen components
  components/ui/         component base (shadcn/ui) with a custom theme
  hooks/                 authentication and session hooks
  lib/                   integrations, utilities and business rules
  integrations/supabase/ Supabase client and generated types
supabase/
  migrations/            versioned database schema history
public/
  brand/                 brand identity (logo, symbol)
  icons/                 PWA icons
```

## Running locally

Requirements: Node.js 18+ and a [Supabase](https://supabase.com) project.

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project credentials
npm run dev
```

| Command | Description |
|---|---|
| `npm run dev` | development server |
| `npm run build` | production build (`dist/`) |
| `npm run typecheck` | TypeScript type checking |
| `npm run lint` | code linting |
| `npm run test` | automated tests |

## Access control

Dashboard access is restricted to users registered as staff in the database. Permissions are enforced with Row Level Security policies directly in Postgres, so authorization never depends on the frontend alone.

## License

Distributed under the MIT License. See [LICENSE](./LICENSE).

---

Built by **Eduardo Kevin** (oeduardokvn) · [Portfolio](https://oeduardokvn.vercel.app) · [GitHub](https://github.com/oeduardokevin) · [LinkedIn](https://www.linkedin.com/in/eduardo-kevin/)
