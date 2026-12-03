# Minimal `builder.yaml`

`builder.yaml` sits at the project root and describes each component. Write only the fields the app needs. Source: https://builder.appservice.azure.com/docs (builder.yaml guide).

## Field rules

- `components[]`: at most one `role: static` and one public `role: web`. Every component declares `path` when there is more than one.
- `platform`: `nodejs` (22, 24, 26), `python` (3.13, 3.14, 3.15), `dotnet` (10, 11), or `php` (8.3, 8.4, 8.5). `platformVersion` is the major (or major.minor for Python and PHP) only, never a patch.
- `rootDirectory`: the component folder, relative to the project root.
- `build`: the build command. `output`: the static output folder (for example `dist`).
- `run.start` binds `0.0.0.0` on `run.port`. Never `npm run dev`, `vite preview`, or a watch mode.
- `run.healthCheckPath` is inside the component mount: `/api/health` for a component at `/api`. Without `healthCheckStatusCodes`, only 200 passes.
- PHP: omit `run.start`; use `/health.php`. Next.js: `output: "standalone"`, `HOSTNAME=0.0.0.0 node server.js`, port 3000.
- No secrets, connection strings, tokens, or `corProjectId` anywhere in the file.

## S1: static frontend

```yaml
components:
  - name: site
    role: static
    rootDirectory: web
    build: npm ci && npm run build
    output: dist
    path: /
```

## S2: static frontend plus API

```yaml
components:
  - name: site
    role: static
    rootDirectory: web
    build: npm ci && npm run build
    output: dist
    path: /
  - name: api
    role: web
    platform: nodejs
    platformVersion: "22"
    rootDirectory: api
    build: npm ci
    path: /api
    run:
      start: node server.js
      port: 8080
      healthCheckPath: /api/health
      healthCheckStatusCodes: [200]
```

The API must serve its routes under `/api` (Builder forwards the full path). The frontend calls the API with relative `/api/...` URLs; remove any localhost base URL used only for local dev.

## S3: one HTTP server (Python example)

```yaml
components:
  - name: app
    role: web
    platform: python
    platformVersion: "3.13"
    rootDirectory: .
    path: /
    run:
      start: python -m uvicorn main:app --host 0.0.0.0 --port 8000
      port: 8000
      healthCheckPath: /health
```

## Validate

With the .NET 10 runtime installed: `builder manifest validate builder.yaml --json`. Without it, say in the approval gate that the manifest was not validated locally; `builder app deploy` validates it server-side.
