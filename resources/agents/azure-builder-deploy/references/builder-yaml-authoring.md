# Writing `builder.yaml`

Write exactly one manifest at the workspace root: `builder.yaml`. Show it to the user as a diff before validating. Do not move, rename, or rewrite application code to fit the manifest; if the code doesn't fit, it's a fallback, not an edit.

Full field reference: <https://builder.appservice.azure.com/docs/reference/builder-yaml/>.

## Field rules

- Top level: `name` (optional; the ARM name wins) and `components` (required, non-empty). **Unknown keys are rejected.** There are no fields for variables, connections, authentication, identity, scaling, or a framework selector.
- Each component needs a unique `name` (letters, digits, `.`, `_`, `-`).
- `role` is `static` or `web`. Set it explicitly.
- `platform` is `nodejs`, `python`, `dotnet`, or `php`. It is required with a custom `build`.
- `platformVersion` is a **major or minor only**, quoted, such as `"22"` or `"10"`. Never an SDK patch such as `"10.0.12"`.
- `rootDirectory` and `output` are safe relative paths: no leading `/`, no `..`, no shell syntax. Use `.` for the root.
- A custom `build` command must write its result under `$DESTINATION_DIR`.
- `output` is the static web root. It is required for no-build static sites and custom static builds. A recognized Vite project defaults to `dist`.
- `run` is required for `role: web` and forbidden for `role: static`. Its fields are `port` (default 8080), `start`, `healthCheckPath`, and `healthCheckStatusCodes`.
- `path` is the public mount. A single component defaults to `/`. **Every component must declare `path` when there are two.**

## Runtime requirements for `role: web`

- The server must listen on `0.0.0.0` at the `run.port` value, or read the port from the `PORT` environment variable. If it is hard-coded to `localhost` or another port, report the one-line code change it needs and ask before editing.
- `run.start` must start the production server, never a dev server (`vite`, `npm run dev`, `nodemon`, `flask run --debug`, `dotnet watch`).
- Use an existing, unauthenticated, application-owned health route for `run.healthCheckPath` (for example `/api/health`). If none exists, omit `healthCheckPath`; don't invent one.
- With mount `/api`, the health path stays `/api/health`; Builder doesn't strip the mount.

## Examples

**S1, Vite SPA**

```yaml
components:
  - name: web
    role: static
    platform: nodejs
    platformVersion: "22"
    rootDirectory: frontend
    output: dist
    path: /
```

**S2, Vite frontend plus Express API**

```yaml
components:
  - name: web
    role: static
    platform: nodejs
    platformVersion: "22"
    rootDirectory: frontend
    output: dist
    path: /
  - name: api
    role: web
    platform: nodejs
    platformVersion: "22"
    rootDirectory: api
    path: /api
    run:
      port: 8080
      start: node server.js
      healthCheckPath: /api/health
```

**S3, FastAPI server**

```yaml
components:
  - name: app
    role: web
    platform: python
    platformVersion: "3.12"
    rootDirectory: .
    path: /
    run:
      port: 8080
      start: uvicorn main:app --host 0.0.0.0 --port 8080
      healthCheckPath: /health
```

Adapt these to the project's real directories, scripts, and versions. Every value must come from the project's files.
