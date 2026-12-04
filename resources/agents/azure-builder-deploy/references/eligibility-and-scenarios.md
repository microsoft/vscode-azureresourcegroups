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

For S4, the connections must exist **before** the first deploy, because the app's startup or health check usually needs them. After `builder app create` and before `builder app deploy`:

1. Identify each existing service the app uses and its type (`builder app connections add --help` lists the supported ones: PostgreSQL, Blob Storage, Azure OpenAI, Azure SQL, Cosmos DB, Key Vault, Redis, Service Bus, Event Hubs, Application Insights). Ask the user for the resource's full ARM ID; never guess it.
2. Read `builder app connections add <service> --help` and show the exact command (prefer `--identity system`, and set the variable names the app's code reads). Run it only after its own approval. It saves pending configuration and doesn't deploy.
3. Grant the data-plane access the connection doesn't. The `connections add --json` output lists it under `requiredAccess`, for example an Azure role at `blobContainer` scope; the CLI never creates these. The suggested role is the least privilege: if the app's code writes (uploads, deletes), choose the matching write role, such as **Storage Blob Data Contributor** instead of Reader. Keep the scope the CLI reports; never broaden it. `builder app create` leaves the identity as `None` and `--identity system` attaches it, so read the principal from `builder app show … --json` (`identity.principalId`) after the connection is saved. Show the exact command (for example `az role assignment create --subscription "<sub>" --assignee-object-id <principalId> --assignee-principal-type ServicePrincipal --role "<role>" --scope <scope>`), or for other access, such as PostgreSQL database grants, the steps from the service's Builder docs. Ask the user to run them or approve each one. Role propagation can take a few minutes, so expect early `403`s. Don't create or reconfigure the backing resource itself.
4. Run `builder app connections status --json` and continue to the deploy gate only when every connection is saved. The deploy applies them.

If a service isn't in the supported list, or the user can't provide the resource or the access, S4 is blocked: fall back.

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
