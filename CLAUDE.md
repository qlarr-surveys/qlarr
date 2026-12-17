# CLAUDE.md

## Project Overview
Qlarr Frontend is a React-based web application for creating, managing, and running surveys using the Qlarr Survey Engine DSL. It provides:
1. A WYSIWYG editor for building surveys in the Survey Engine DSL
2. A survey renderer used in both web and Android apps
3. Admin GUI for survey management, user management, login, cloning, etc.

Surveys are defined as JSON (UI-agnostic components) with JavaScript instructions for complex logic.

## Tech Stack
- **Framework**: React 18, JavaScript (JSX — no TypeScript)
- **Build tool**: Vite 5
- **UI library**: MUI v5 with Emotion CSS-in-JS
- **State management**: Redux Toolkit (two stores: `runStore` for survey responses, `manageStore` for survey editing)
- **Routing**: React Router v6
- **Forms**: React Hook Form + Yup validation
- **HTTP client**: Axios with JWT auth interceptors (access + refresh token rotation)
- **i18n**: i18next — supported languages: en, ar, de, es, pt, fr, nl (RTL support for Arabic)
- **Rich text editor**: TipTap
- **Drag & drop**: react-dnd

## Repo Layout
The repo holds two independent apps plus shared orchestration:
```
frontend/   # this React app (source, build config, Dockerfile) — details below
backend/    # NestJS survey backend (its own package.json + lockfile)
shared/     # design-core: survey editing logic shared by frontend and backend
deploy/     # docker-compose + Caddy for deploying both
.github/    # CI workflows
```
Each app installs independently (its own `package-lock.json`). The root
`package.json` is only a task runner, not an npm workspace: its sole dependency is
`concurrently`, and `npm run dev` starts the frontend and backend together
(`dev-debug` runs the backend with `--debug`). Frontend scripts are also proxied
from the root; app-level commands can still be run from `frontend/` or `backend/`.

## Frontend Structure (`frontend/`)
```
src/
  components/    # UI components organized by feature (auth, common, design, manage, run, Questions)
  pages/         # Page-level components (ManageSurvey, RunSurvey, Dashboard, etc.)
  state/         # Redux slices (designState, runState, editState, templateState)
  services/      # API service classes (AuthService, SurveyService, DesignService, RunService, etc.)
  networking/    # Axios instances (authenticatedApi, publicApi) and endpoint definitions
  hooks/         # Custom React hooks (useBoolean, useResponsive, useNamespaceLoader, etc.)
  theme/         # MUI theme config (palette, typography, shadows, RTL)
  constants/     # App constants (design rules, roles, component types, validation options)
  utils/         # Utility functions (error processing, date formatting, design utilities)
  layouts/       # Layout components
  assets/        # Static assets
  styles/        # Global CSS
```

**Entry points**: `index.jsx` → `App.jsx` → `Web.jsx` (web) / `Android.jsx` (android) → `routes.js`
**Store config**: `store.js` (defines both `runStore` and `manageStore`)

## Path Aliases
`~/` maps to `src/` (configured in `jsconfig.json`)

## Development
- Run frontend commands from `frontend/`, or from the repo root via the proxied scripts (`npm start`, `npm run build`, …)
- **Package manager**: npm
- **Node version**: 22.12+ (the backend requires it, for pg-boss; the root `concurrently` needs 18+)
- The frontend's backend URL is in `public/config.js` (`window.APP_CONFIG`, defaults to `http://localhost:8080`)

### Commands
| Command | Purpose |
|---------|---------|
| `npm start` | Dev server on port 3000 |
| `npm run build` | Production build |
| `npm run build-staging` | Staging build (ES2018, sourcemaps) |
| `npm run build-android` | Android build (ES2015, minified) |
| `npm run build-android-debuggable` | Android debug build |
| `npm run serve` | Preview production build |

### Runtime Config
`public/config.js` sets `window.APP_CONFIG` (`FRONT_END_HOST`, `PROTOCOL`, `BE_URL`).
In the Docker image, `entrypoint.sh` rewrites it from `VITE_FRONT_END_HOST`,
`VITE_PROTOCOL` and `VITE_BE_URL`.

## Code Conventions
- **Components**: Functional only, `React.memo` for optimization, PascalCase file/folder names
- **Barrel exports**: `index.jsx` files in component folders
- **Styling**: MUI `sx` prop and CSS modules (`.module.css`)
- **Forms**: RHF wrapper components in `components/hook-form/` (RHFTextField, RHFSelect, RHFCheckbox, etc.)
- **State**: Redux Toolkit slices in `state/`, custom debounced save middleware for auto-saving
- **Services**: Class-based service layer in `services/` with a `BaseService` for common error handling
- **Auth**: JWT Bearer tokens via Axios interceptors, automatic token refresh on 401
- **Lazy loading**: Route-based with React.lazy + Suspense

## PR Conventions
- PR titles MUST use semantic/conventional commit prefixes (enforced by `.github/workflows/lint-pr.yaml`)
- Valid prefixes: `fix:`, `feat:`, `refactor:`, `chore:`, `docs:`, `style:`, `perf:`, `test:`, `build:`, `ci:`, `revert:`
- Example: `fix: sidebar icon ripple area` or `feat: add new survey type`

## Deployment
- **Docker**: Multi-stage Dockerfile (Node 24 build → Caddy serving on ports 80/443)
- **Production**: `deploy/docker-compose.prod.yml` (`docker-compose.demo.yml` runs the same images locally; `backend/docker-compose.dev.yml` is DB + Mailhog for development)
