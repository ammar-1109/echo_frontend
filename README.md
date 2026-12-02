# Echo frontend

React 19 / TypeScript frontend for OneSmarter Echo. Backend repository: https://github.com/OneSmarterInc/echo.

## Development

```bash
npm ci
npm run dev
```

The frontend calls `/api/` on its own origin. Vite proxies those calls to `http://127.0.0.1:8000` by default. Set `ECHO_API_PROXY_TARGET` in `.env.local` when the local Django API runs elsewhere. No backend credentials belong in frontend environment variables.

```bash
npm test
npm run build
```

## Full local stack

Clone this repository into a directory named `frontend` inside the backend checkout. That directory is ignored by the backend Git repository and retains its own `.git` history. Use the backend's `compose.local.yaml` override to build this frontend and connect it to the backend API. The web app runs at http://localhost:8088.

## Later: Vercel frontend and AWS backend

The repository includes Vercel's Vite build settings. No deployment or project connection has been made.

Once the AWS HTTPS API domain is known, configure a Vercel external rewrite for `/api/:path*` to `https://YOUR_API_DOMAIN/api/:path*`. Keep frontend calls same-origin so session cookies and CSRF continue to work through the proxy. Do not deploy authentication against an unconfigured API route.

On the backend, set `PUBLIC_URL` to the public frontend origin (unsubscribe links use its `/api/` route), `CSRF_TRUSTED_ORIGINS` to the exact frontend HTTPS origin, and `ALLOWED_HOSTS` to the hostnames used by the API proxy. Verify login, cookies, CSRF, logout, unsubscribe and redirects through the actual Vercel/AWS domains before enabling campaigns. Direct cross-origin calls are not configured in this split.

The optional Dockerfile/Nginx configuration is for local integration. Nginx forwards `/api/` to the Compose service named `api`. Vercel uses the Vite output directly and does not use this Dockerfile.
