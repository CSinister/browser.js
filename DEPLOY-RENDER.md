# Deploy browser.js on Render

This fork is configured as a single Docker-based Render Web Service. The build compiles the browser.js Chrome frontend and its Scramjet WebAssembly dependencies, then serves the built frontend and the Wisp WebSocket endpoint from the same HTTPS origin.

## Render settings

- **New +** → **Web Service**
- Connect `CSinister/browser.js`
- Branch: `main`
- Runtime: **Docker**
- Dockerfile path: `./Dockerfile`
- Docker context: `.`
- Health check path: `/healthz`
- Region: Ohio
- Instance: Starter or higher (the Rust/WebAssembly build is resource-intensive; the free instance may not have enough memory or build time)

Set `PROXY_PASSWORD` to a unique password of at least 16 characters in Render and keep it private. The app and WebSocket relay both require the authenticated session. Do not set `VITE_WISP_URL` or `VITE_ISOLATION_ORIGIN` in the Render dashboard; those are set during the Docker build.

## Important security note

The Wisp relay requires the same password-authenticated, HttpOnly session cookie as the browser app. It also denies private and loopback IPs, disallows direct-IP targets, permits only ports 80 and 443, disables UDP, and caps concurrent streams. Keep the password private and rotate it if exposed.

The non-isolated browser mode is used to avoid needing wildcard subdomains. Some websites may behave differently because they do not receive a separate origin.
