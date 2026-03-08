# AGENTS.md - pet-grooming-web

Operational guide for coding agents working in this frontend repository.

## Project Summary
- Stack: Next.js (App Router) + TypeScript + Tailwind CSS.
- Purpose: Responsive web app and landing for Pet Grooming Marketplace MVP.
- Language rule: all technical artifacts must be in English (code, comments, docs, env vars).

## Runbook
- Install deps: `npm install`
- Dev server: `npm run dev`
- Lint: `npm run lint`
- Build: `npm run build`
- Start prod build: `npm run start`

## Docker Notes
- Built through `Dockerfile` and orchestrated by root `docker-compose.yml`.
- Frontend uses `NEXT_PUBLIC_API_BASE_URL` from `.env.local`.

## UI/UX Standards
- Keep the current visual direction: warm, premium, pet-friendly marketplace feel.
- Preserve responsive behavior for mobile and desktop.
- Keep bilingual support (`en`, `es`) with browser locale default + manual switch.
- Spanish copy must include proper accents and punctuation.
- Avoid generic UI regressions (flat boilerplate cards, weak hierarchy, default typography).
- Never expose internal service/status codes in the UI when a user-friendly translated label exists.
- Prioritize actionable validation messages over "silent disabled" actions for key flows (especially client appointment requests).

## Product Rules to Preserve
- Groomers are not publicly available until admin-approved.
- Chat is enabled only after appointment request exists.
- Reporter role is read-only.
- Appointment/review views should display human-readable groomer info (`groomer_name`) when available.
- Client chat panel should support compact and expanded states for long conversations.
- Client appointments must support selecting multiple services and show dynamic total/deposit (30%).
- Groomer application must include price per enabled service.

## Frontend Structure Expectations
- Keep reusable logic in `src/lib` and translations in `src/i18n/messages.ts`.
- Avoid hardcoding user-facing copy in page components if translation keys exist.
- Use shared utility classes in `globals.css` for consistent spacing, surfaces, and actions.
- For `src/app/client/dashboard/page.tsx`, keep submit-time validation for appointment creation (do not regress to brittle button-only gating).
- Preserve role-based modular navigation in dashboards (admin/client/groomer) to keep views scalable.

## Quality Checks Before Handoff
- `npm run lint` must pass.
- `npm run build` must pass.
- Verify key routes still render:
  - `/`
  - `/login`
  - `/register`
  - `/client/dashboard`
  - `/groomer/dashboard`
  - `/groomer/application`
  - `/admin/dashboard`
- Smoke test role flows after behavior changes:
  - client: search -> request appointment -> open chat -> submit review
  - groomer: accept/complete appointment -> chat
  - admin: review applications
  - reporter: read-only dashboard/application visibility
