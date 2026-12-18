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

No environment variables are required. Do not set `VITE_WISP_URL` or `VITE_ISOLATION_ORIGIN` in the Render dashboard; they are set during the Docker build.

## Important security note

This deployment exposes a public Wisp relay. The relay is configured to deny private and loopback IPs, disallow direct-IP targets, permit only ports 80 and 443, disable UDP, and cap concurrent streams. Those protections reduce risk, but they do **not** make an anonymous public proxy private or abuse-proof. Do not use this setup for sensitive accounts or confidential traffic. A private/authenticated deployment would need an authentication layer in front of both the app and WebSocket endpoint before public use.

The non-isolated browser mode is used to avoid needing wildcard subdomains. Some websites may behave differently because they do not receive a separate origin.
