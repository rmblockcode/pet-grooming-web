# Pet Grooming Web

Next.js frontend for the Pet Grooming Marketplace MVP.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy env file:

```bash
cp .env.example .env.local
```

3. Run development server:

```bash
npm run dev
```

## Run with Docker

From workspace root:

```bash
docker compose up --build web api
```

For live-reload development:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build web api
```

## Current MVP scaffolding

- Landing page with role entry points.
- Auth route skeleton (`/login`, `/register`).
- Role dashboards:
  - `/client/dashboard`
  - `/groomer/dashboard`
  - `/groomer/application`
  - `/admin/dashboard`
- Role dashboards now include internal view menus for scalable modules (dashboard, appointments, chats, etc.).
- Shared API utility and RBAC helper.
- Language switcher with English and Spanish translations.
- Login/Register include direct navigation back to landing.
- Client flow supports selecting multiple services per appointment with dynamic total and 30% deposit preview.
- Groomer application supports per-service pricing.
- Admin views include paginated groomer/customer/appointment/chat data.

## Design and technical standards

- Source code, env vars, and technical docs remain in English.
- End-user UI supports English and Spanish.
- Locale defaults to browser language and can be changed manually.
- Mobile-first responsive UI.
- Groomers must be admin-approved before public availability.
