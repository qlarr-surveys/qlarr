<!-- markdownlint-disable line-length -->

# Contributing to Qlarr

Thank you for your interest in contributing to Qlarr! Please read our [Code of Conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## Repository Layout

| Folder | What it holds |
| -------- | --------- |
| `frontend/` | React app: survey editor, renderer and admin UI |
| `backend/` | NestJS API |
| `shared/design-core/` | Survey editing logic shared by frontend and backend |
| `deploy/` | Docker Compose files for the demo and production |

Each app installs on its own (its own `package-lock.json`). The root `package.json` only runs scripts across them.

## Development Setup

### Prerequisites

- **Node.js** 22.12 or later
- **npm** (comes with Node.js)
- **Docker**, for the database and the backend's integration tests

### Getting Started

1. Clone the repository:

   ```bash
   git clone https://github.com/qlarr-surveys/qlarr.git
   cd qlarr
   ```

2. Start Postgres and Mailhog:

   ```bash
   docker compose -f backend/docker-compose.dev.yml up -d
   ```

3. Set up the backend (the build also builds `shared/design-core`, which the backend needs):

   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run build
   cd ..
   ```

4. Install the frontend and the root task runner:

   ```bash
   npm --prefix frontend install
   npm install
   ```

5. Start both apps:

   ```bash
   npm run dev
   ```

   The app is at `http://localhost:3000` and the API at `http://localhost:8080`. Log in as `admin@admin.admin` / `admin`. Emails land in Mailhog at `http://localhost:8025`.

The frontend reads its backend URL from `frontend/public/config.js`, which already points at `http://localhost:8080`.

## Available Commands

From the repo root:

| Command | Purpose |
| -------- | --------- |
| `npm run dev` | Start frontend and backend together |
| `npm start` | Start the frontend dev server (port 3000) |
| `npm run backend:dev` | Start the backend in watch mode (port 8080) |
| `npm run build` | Build the frontend for production |
| `npm run build-android` | Build the frontend for Android (ES2015, minified) |
| `npm run build-android-debuggable` | Build the Android debug version |

## Testing

| Where | Command | Notes |
| -------- | --------- | --------- |
| `backend/` | `npm run test:unit` | No services needed |
| `backend/` | `npm run test:int` | Starts its own Postgres through Docker |
| `backend/` | `npm run test:e2e` | No services needed |
| `shared/design-core/` | `npm test` | |

For frontend changes, run the app and check your change by hand, and make sure `npm run build` still passes.

## Code Conventions

### Frontend

- **Components**: Functional React components only, use `React.memo` for optimization
- **Naming**: PascalCase for file and folder names (e.g., `SurveyEditor.jsx`)
- **Barrel exports**: Use `index.jsx` files in component folders
- **Styling**: MUI `sx` prop and CSS modules (`.module.css`)
- **Forms**: Use RHF wrapper components in `components/hook-form/` (RHFTextField, RHFSelect, RHFCheckbox)
- **State**: Redux Toolkit slices in `state/`, debounced save middleware for auto-saving
- **Services**: Class-based service layer in `services/` extending `BaseService`
- **Lazy loading**: Route-based with React.lazy + Suspense

### Internationalization

The app supports 7 languages: en, ar, de, es, pt, fr, nl (RTL supported for Arabic).

When adding new strings, use i18next and add translations to the locale files in `frontend/public/locales/`.

## PR Title Format

PR titles must follow the [Conventional Commits](https://www.conventionalcommits.org/) specification:

- `fix:` - Bug fix
- `feat:` - New feature
- `refactor:` - Code refactoring
- `chore:` - Maintenance
- `docs:` - Documentation
- `style:` - Code style
- `perf:` - Performance
- `test:` - Testing
- `build:` - Build system
- `ci:` - CI/CD
- `revert:` - Revert changes

Example: `fix: sidebar icon ripple area` or `feat: add new survey question type`

## Need Help?

Join our [Discord server](https://discord.gg/9mbRh6SpGj) to discuss with the team.
