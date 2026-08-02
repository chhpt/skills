# Skills Manager

Local read-only UI for browsing agent skills in this repository.

Stack: **Bun** + **Vite** + **React**.

## Features

- Scan `../skills` directories (each with a `SKILL.md`)
- Search by name, id, or description
- Preview rendered / raw `SKILL.md`
- Browse file tree and preview text files

## Setup

```bash
cd skills-ui
bun install
```

## Development

Runs the API on `:8787` and Vite on `:5173` (API proxied via `/api`).

```bash
# from repo root
bun run dev

# or from this directory
cd skills-ui && bun run dev
```

Open http://localhost:5173

## Production

```bash
bun run build
bun start
```

Open http://localhost:8787

## Configuration

| Variable       | Default                         | Description              |
| -------------- | ------------------------------- | ------------------------ |
| `SKILLS_ROOT`  | `../skills`                     | Directory to scan        |
| `PORT`         | `8787`                          | API / production port    |

Example:

```bash
SKILLS_ROOT=/path/to/skills PORT=9000 bun start
```

## API

| Endpoint                         | Description                |
| -------------------------------- | -------------------------- |
| `GET /api/skills`                | List skill summaries       |
| `GET /api/skills/:id`            | Skill detail + file tree   |
| `GET /api/skills/:id/file?path=` | Read a file inside a skill |
