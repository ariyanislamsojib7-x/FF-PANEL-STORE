# ARIYAN PANEL STORE

Mobile-first panel-store style web application with green UI, product catalogue, account login, order requests, fund requests, support tickets and admin controls.

## Deploy on Render
1. Upload the contents of this repository to the GitHub repository root.
2. Render Dashboard → New → Blueprint → connect this repository.
3. Render reads `render.yaml` and creates the Node web service and PostgreSQL database.
4. Enter `ADMIN_EMAIL` and `ADMIN_PASSWORD` when prompted. Use a unique password and keep it private.
5. Deploy. Health endpoint: `/api/health`.

If the service already exists, check Environment: `DATABASE_URL` must use the PostgreSQL **Internal Database URL** from a database in the same Render region. Do not use `localhost:5432`.

## Admin
Open the site, sign in with the environment-provisioned admin email/password, then Account → Admin Panel. You can manage products, orders, deposit requests, users, support tickets and selected store settings.

## Important scope notes
- Deposits are requests only. The admin must verify the payment in the provider's official app before approving. This project does not claim automatic bKash/Nagad API verification.
- Product orders are requests. Digital delivery keys are not auto-generated; add delivery workflow only after defining the exact product fulfilment rules.
- Google sign-in, automated payment gateway, image upload storage, reward wheel payouts and advanced missions are not enabled in this starter build.
- Before accepting real payments, configure a legitimate merchant integration, add CSRF/rate limiting, backups, monitoring and test the full workflow.
