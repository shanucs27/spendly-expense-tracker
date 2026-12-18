# Spendly

A personal expense tracker: log what you spend, see where it goes.

React 19 + Vite frontend, Hono API, Prisma + SQLite for storage.

## Stack

- **Frontend** — React 19, Vite, Tailwind CSS v4, shadcn/ui, Recharts
- **API** — Hono (`custom-routes.ts`), mounted at `/api/*`
- **Data** — Prisma 7 with SQLite (`prisma/schema.prisma`)

## Getting started

```sh
bun install
bun run db:push      # create/update prisma/dev.db
bun run dev:full     # API + Vite dev server
```

## Commands

| Command | What it does |
| --- | --- |
| `bun install` | install dependencies |
| `bun run dev:full` | API and client together |
| `bun run build` | production build |
| `bun x tsc --noEmit` | typecheck |
| `bun test` | integration tests (`tests/`) |
| `bun run db:push` | apply the Prisma schema |
| `bun run db:studio` | browse the database |

## Layout

```
src/            React app (components, charts, dialogs)
custom-routes.ts  Hono API routes
server.tsx      server entry
prisma/         schema and local database
tests/          integration tests against the real routes and database
```

## Testing

`bun test` runs the integration suite in `tests/`. The tests drive the real
Hono routes against the real Prisma database and clean up the rows they create.
