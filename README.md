# Ariyan Panel Store

A responsive digital-products marketplace starter inspired by the broad storefront structure of Panel Sell, with original branding, copy, layout and colors.

## Included
- Responsive storefront with search and category filters
- Customer registration, sign-in and sign-out (bcrypt password hashes, server-side sessions)
- Product detail/order request flow and customer order history
- Admin dashboard: product CRUD (soft hide), order status management, review moderation
- PostgreSQL schema and initial sample catalogue
- Render Blueprint (`render.yaml`) and environment-variable configuration

## Run locally
1. Install Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env`.
3. Set `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
4. Run `npm install` then `npm start`.
5. Open `http://localhost:3000`.

The database schema is applied automatically at startup. The first admin is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` if that email does not already exist. Change the initial password and keep secrets out of GitHub.

## Deploy on Render
1. Upload the CONTENTS of this ZIP (not the outer folder) to the root of a new GitHub repository.
2. In Render, choose New → Blueprint and connect that repository. Render reads render.yaml from the repository root. The included `render.yaml` creates a web service and PostgreSQL database.
3. Enter `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` when prompted.
4. Deploy and open the generated URL. The service uses the Render database connection string automatically.

## Important production checklist
- Set a long unique `SESSION_SECRET`; never use the development fallback in production.
- Use HTTPS (Render provides it), keep dependencies updated and enable database backups on a suitable plan.
- Add CSRF protection / rate limiting, email verification, password reset and audit logs before accepting public traffic.
- Connect a legitimate payment provider before marking orders paid. This starter intentionally creates **pending order requests** only; it does not claim to verify bKash/Nagad payments or deliver paid products automatically.
- Replace the sample products, support email, prices and policies with your own legitimate catalogue.
- Add real product imagery and publish only genuine, permissioned reviews. No fake buyer activity is seeded.
- This project is a starter implementation, not a security audit or production payment certification.

## API overview
- `GET /api/products`, `GET /api/me`, `GET /api/public/stats`, `GET /api/public/reviews`
- `POST /api/register`, `POST /api/login`, `POST /api/logout`
- `POST /api/orders`, `GET /api/orders`, `POST /api/reviews`
- Admin routes under `/api/admin/*` require an admin session.

## Structure
- `server.js` — Express API and session/auth logic
- `db/schema.sql` — PostgreSQL schema
- `public/` — storefront frontend
- `render.yaml` — Render deployment blueprint
