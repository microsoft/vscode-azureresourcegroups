# Eligibility and supported scenarios

Decide eligibility **before** writing any file. Read the project's own source first: `package.json`, `requirements.txt`/`pyproject.toml`, `*.csproj`, `host.json`, `Dockerfile`, and, when present, `.azure/project-plan.md` and `.azure/vscode-debug-plan.md`.

Then post a one-line verdict in chat, for example:

> **Builder fit: supported (S2).** Vite frontend at `/`, Express API at `/api`.

or

> **Builder fit: not supported (X1).** The backend is an Azure Functions app, which Builder doesn't host. Use the full Azure deployment instead.

## Builder limits

- At most **one static** component and **one public web (HTTP)** component per app.
- Platforms: `nodejs`, `python`, `dotnet`, `php`. No containers, Docker, Java, Go, or Windows-only workloads.
- Region: **West US 2** only. Preview: **dev/test only**, no SLA.
- Only one component can own `/`.

## Supported scenarios

| ID | Project shape | Manifest shape |
|---|---|---|
| **S1** | Static site or SPA (Vite/React/Vue/Svelte/plain HTML) with no backend | One `role: static` component at `/` |
| **S2** | One static frontend plus one HTTP API (Express, Fastify, FastAPI, Flask, ASP.NET Core minimal API) | Static at `/`, `role: web` at `/api` |
| **S3** | One HTTP server that serves its own UI or API (Node, Python, .NET, PHP) | One `role: web` component at `/` |
| **S4** | S1–S3 that call existing Azure services (database, storage, AI) | Same manifest; connections are configured on the Builder app, never in `builder.yaml` |

For S4, note in the summary which service connections the user must configure on the Builder app (Portal or CLI); do not create or reconfigure the backing Azure resources.

## Not supported — fall back

| ID | Why | What to do |
|---|---|---|
| **X1** | Backend is an **Azure Functions** app (`host.json`, Functions worker/SDK). This is the Copilot on Rails default backend. | Fall back. Never convert a Functions app into an Express/FastAPI server to fit Builder. |
| **X2** | Docker/containers, Java, Go, Windows-only, more than one frontend or more than one public API, background workers, queues, or scheduled jobs | Fall back. |
| **X3** | The user needs production use, a region other than West US 2, a custom domain, or private networking | Explain the preview limits. Continue only if the user explicitly accepts dev/test in West US 2; otherwise fall back. |
| **X4** | A local prerequisite (Node.js 22+, Builder CLI) is missing and the user doesn't want to install it | Fall back or stop. |

## Fallback

1. Tell the user, in one sentence, which row applies and why.
2. Ask whether to switch to the full Azure deployment.
3. If they agree, call `start_deployment` with:

   ```json
   { "target": "azure" }
   ```

   Then **STOP**. Do not act as the `azure-deploy` agent in this chat.
4. If the session folder already exists, set its `deploy-result.json` `status` to `"failed"` only if you had started a Builder deployment; otherwise leave it as-is.
