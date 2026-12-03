# Builder (preview) eligibility matrix

Rules live in [eligibility-rules.json](eligibility-rules.json). The offline eval (`evals/src/builderEligibility.ts`) runs the same file against fixtures, so update both together.

| ID | Shape | Verdict | Builder components |
| --- | --- | --- | --- |
| S1 | One static frontend (Vite, Angular, Astro, CRA, plain `index.html`) | Eligible | `static` at `/` |
| S2 | One static frontend plus one HTTP API (Express, Fastify, Koa, Hono, NestJS, FastAPI, Flask, Django, ASP.NET Core, PHP) | Eligible | `static` at `/`, `web` at `/api` |
| S3 | One HTTP server (any S2 API framework, or Next.js standalone) | Eligible | `web` at `/` |
| S4 | S1-S3 that uses Azure data or AI services that **already exist** | Eligible when the user names each service | As S1-S3; connection settings are app variables set by the user, never secrets in `builder.yaml` |
| X1 | Any Azure Functions component (`host.json`, `@azure/functions`, `azure-functions`, Functions worker) | Not eligible | Fall back to `azure-deploy` |
| X2 | Dockerfile or compose, Java, background worker or scheduler, more than one frontend or API, or no deployable component | Not eligible | Fall back to `azure-deploy` |
| X3 | Production intent, a region other than `westus2`, or a custom domain | Not eligible | Fall back to `azure-deploy` |

## How to apply the rules

1. Walk the tree, skipping `ignoreDirectories`.
2. **Blockers** win. A blocker matches when a file named in `files` (glob `*` allowed) exists anywhere, or a name in `dependencies` appears in `package.json` (`dependencies` or `devDependencies`), `requirements.txt`, `pyproject.toml`, or a `*.csproj` `PackageReference`.
3. A **component directory** contains a `componentMarkers` file. Classify it as `web` when it matches `kinds.web`, else `static` when it matches `kinds.static`; otherwise it is not a component. A `static` directory that matched only `index.html` and sits under another component directory is part of that component (for example `web/index.html` under `web/package.json`, or a `public/` folder).
4. Count components and pick the matching `shapes` entry, otherwise `noShape`.
5. Evaluate `agentChecks` (S4, X3) from `.azure/project-plan.md` and the user's request; the file scan cannot decide them.

Report one line: `<ID> eligible|not eligible, <reason>`. The first failing rule decides the reason.
