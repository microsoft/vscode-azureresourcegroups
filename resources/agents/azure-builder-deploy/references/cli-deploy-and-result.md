# Builder CLI, deployment, and result artifacts

## Session

1. Generate a lowercase UUID as `sessionId` and create `.copilot-azure/sessions/{sessionId}/`.
2. Write `.copilot-azure/sessions/{sessionId}/context.json`:

   ```json
   {
     "sessionId": "<uuid>",
     "createdUtc": "<ISO 8601 UTC>",
     "deployTarget": "appServiceBuilder",
     "intent": { "userPrompt": "<the user's deploy request, verbatim>" }
   }
   ```

3. Write `.copilot-azure/sessions/active-session.json` as `{ "activeSessionId": "<uuid>" }`.
4. Make sure the workspace `.gitignore` has a `.copilot-azure/` line; append it if missing.
5. Write `.copilot-azure/sessions/{sessionId}/deploy-result.json` with `"status": "in-progress"`, `sessionId`, `deploymentTarget: "appServiceBuilder"`, `region: "westus2"`, and `startedUtc`. This shows the deploy as running in the project tree.

On re-entry, reuse the session `active-session.json` names only when its `context.json` has `"deployTarget": "appServiceBuilder"`. Otherwise (an `azure-deploy` session, or no context) start a new session, so a Builder run never overwrites another pipeline's `deploy-result.json` or cleanup evidence.

## CLI checks

Run read-only checks and report every missing prerequisite at once:

| Check | Command | Missing? |
|---|---|---|
| Node.js 22 or later | `node --version` | Tell the user to install Node.js 22+. |
| Builder CLI | `builder --version` | Tell the user to install it from the [Builder CLI quickstart](https://builder.appservice.azure.com/docs/quickstarts/builder-cli/) and rerun. **Never install it yourself.** |
| Flags for this release | `builder app create --help`, `builder app deploy --help` | Use only the flags listed. |
| .NET 10 runtime (manifest validation only) | `dotnet --list-runtimes` | Look for `Microsoft.NETCore.App 10.x`. If only a newer major is installed, run validation with the environment variable `DOTNET_ROLL_FORWARD=Major` for that one command. If no .NET 10 or newer runtime exists, skip local validation and say so. Deploy still works without it. |

When .NET 10 is available, run `builder manifest validate . --json`. The argument is the repository directory that contains `builder.yaml`, not the manifest file. Validation changes no files and runs no build. Fix only `builder.yaml` errors, show the diff, and validate again. If the errors require restructuring application code, fall back.

## Approval gates

Before **each** Azure-changing command, show exactly what will run and wait for an explicit yes in chat. Creating the app and deploying code are **two separate approvals**. Nothing else counts as approval: not the original request, not a previous approval, and not silence.

Before the first gate, collect:

- **Sign-in:** `builder account show --json`. If not signed in, ask the user to run `builder login`. Browser sign-in is interactive; don't try to script it.
- **Subscription:** ask the user, or offer the subscription from `.azure/project-plan.md` when present. Never guess.
- **Tenant:** look up the subscription's tenant (for example `az account show --subscription "<sub>" --query tenantId`). If it differs from the `tenantId` in `builder account show`, Builder commands fail with "Run `builder login --tenant <id>`". Ask the user to run `builder login --tenant <id>`, then pass `--tenant <id>` to every `builder app` command for this app.
- **Resource group:** prefer an existing resource group the user names. Builder doesn't create resource groups. If the user wants a new one, `az group create --subscription "<sub>" --name "<rg>" --location westus2` is the only `az` write allowed, and it needs its own approval. Always pass `--subscription`: the Azure CLI default subscription can differ from the one chosen for Builder.
- **App name:** lowercase letters, digits, and hyphens; starts with a letter or digit; at most 63 characters. Derive it from the project name; never from `corProjectId`.

Show the preview and dev/test warning once, in the first gate: *App Service Builder is in preview for development and testing, runs in West US 2 only, and has no SLA.*

## Create and deploy

Use the flags from `--help`; this is the documented shape.

```bash
builder app create --name "<app>" --subscription "<sub>" --resource-group "<rg>" --location westus2 --yes --json
```

`--yes` here only skips the CLI's interactive coordinate prompts after the chat approval. Do not pass `--repository`: this path deploys local source.

Before the second approval, audit what `--source .` will upload. It packages the workspace minus `.gitignore` rules, so anything not ignored leaves the machine:

1. List the files that would be uploaded (in a Git repository, `git ls-files --cached --others --exclude-standard`; otherwise walk the workspace and apply `.gitignore` yourself).
2. Look for private files: `.env` and `.env.*` (except a placeholder-only `.env.example`), `local.settings.json`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `id_rsa*`, `.azure/` (other than files the project plan requires), credential or secret files, and local databases.
3. If any are found, propose `.gitignore` lines that exclude them, show the diff, and apply only with approval. If the user declines, don't deploy.
4. For a static component, make sure its output directory holds only public assets.
5. In the deploy gate, state that the workspace source is uploaded to Azure and which sensitive files are excluded.

After the second approval:

```bash
builder app deploy --name "<app>" --subscription "<sub>" --resource-group "<rg>" --source . --json
```

- `--source .` packages the workspace (honoring ignore rules such as `.gitignore`) and uses the root `builder.yaml`. Don't pass `--manifest`: it is valid only with `--source-archive`.
- Deployment waits by default. Don't add `--no-wait`.
- Never pass `--yes` to `builder app delete`, and never delete an app in this agent.
- If either command times out, fails mid-wait, or reports an unknown outcome: run `builder app show … --json` and, if the output names an operation URL, `builder app status "<url>" --json`. Report what you find and ask before any retry. Never create a second app.
- On a build or deploy failure, read `builder app deploymentlog <deployment-id> --name … --json`, explain the failing stage, fix only `builder.yaml` or a clearly broken start/port line with approval, and ask before redeploying.

## Verify

1. `builder app show --name "<app>" --subscription "<sub>" --resource-group "<rg>" --json`: record the app URL (`properties.runtime.url`), `properties.runtime.runState`, and the resource `id`. The ID must be `/subscriptions/<sub>/resourceGroups/<rg>/providers/Microsoft.Web/builderApps/<app>`.
2. `builder app auth show --name "<app>" --subscription "<sub>" --resource-group "<rg>" --json`: read `properties.mode`. Some directories, including Microsoft's, default new apps to **required** Microsoft Entra sign-in, so unauthenticated requests get `401`. Never change the auth policy to make verification pass; that needs its own explicit approval.
3. When `mode` is not `required`, request the app URL. For S1/S2, confirm it serves the frontend (HTTP 200 and HTML), not just any response. For a `role: web` component with `run.healthCheckPath`, request `<url><healthCheckPath>` and expect 200 (or a configured status code).
4. When `mode` is `required`, a `401` from an unauthenticated request means the app is protected, not broken. Rely on the deploy result instead: `status: Succeeded` with `runState: running` means Builder's own deployment health check passed. Tell the user to open the URL in a browser and sign in to see the app.
5. `healthStatus`: `healthy` when every check you ran passes, or when sign-in is required and the deploy succeeded with `runState: running`; `degraded` when the app answers but a check fails; `unreachable` when it doesn't answer; `unknown` when you couldn't check. When sign-in is required, add a `warnings` entry saying so.

A successful deploy command doesn't prove the app serves the right content. Report what you actually observed.

## Result artifacts

Finalize `.copilot-azure/sessions/{sessionId}/deploy-result.json`. These are the fields the Deployment Results view reads; don't add others.

```json
{
  "sessionId": "<uuid>",
  "deploymentTarget": "appServiceBuilder",
  "status": "succeeded",
  "healthStatus": "healthy",
  "subscriptionId": "<sub>",
  "resourceGroupName": "<rg>",
  "region": "westus2",
  "startedUtc": "<ISO 8601 UTC>",
  "completedUtc": "<ISO 8601 UTC>",
  "endpoints": [
    { "name": "web", "url": "https://<app-url>", "healthStatus": "healthy" },
    { "name": "api", "url": "https://<app-url>/api", "healthStatus": "healthy" }
  ],
  "deploymentNames": [],
  "resourceResults": [
    { "type": "Microsoft.Web/builderApps", "resourceId": "<builder app ARM ID>", "status": "Succeeded" }
  ],
  "createdResources": [
    {
      "id": "<builder app ARM ID>",
      "name": "<app>",
      "type": "Microsoft.Web/builderApps",
      "resourceGroup": "<rg>",
      "classification": "expected"
    }
  ],
  "warnings": [
    "App Service Builder is in preview for development and testing only (West US 2, no SLA)."
  ]
}
```

- `status` is `succeeded`, `failed`, or `in-progress`. Use `failed` when create or deploy failed, and still record the app if it was created.
- `endpoints`: one entry per public component. Use `web` for the frontend at `/` and `api` for a web component under `/api`. List only URLs you verified or attempted.
- `deploymentNames` is always `[]`: Builder doesn't create ARM template deployments, so there is nothing for the deployment inventory to track.
- Include `createdResources` only for an app this session created. If the user picked an existing Builder app, omit `createdResources` and say so in the summary.
- The Deployment Results view derives the cleanup command (`builder app delete …`) only from a validated Builder app ID in `createdResources` with `classification: "expected"`, so a reused app gets no cleanup command. It never deletes the resource group.

Then write `.copilot-azure/sessions/{sessionId}/deployment-summary.md`:

- The live URL(s) and what you verified.
- Whether the app requires sign-in (from `builder app auth show`) and who can sign in.
- The `builder.yaml` scenario (S1–S4) and component list.
- For S4, the connections configured on the app (`builder app connections list`) and their status.
- The preview/dev-test warning.
- **Cleanup**, only when this session created the Builder app, for the user to run when they're done:

  ```bash
  builder app delete --name "<app>" --subscription "<sub>" --resource-group "<rg>"
  ```

  It asks for confirmation and deletes only the Builder app. If this session created the resource group, say that it still exists and must be removed separately once it holds nothing else. When the user reused an existing app, give **no** delete command: say the app existed before this session and was kept.
- How to redeploy: rerun the same `builder app deploy` command.

## Handoff

1. Call `open_deploy_result_view` **exactly once**, after both files are final.
2. In chat, post the live URL and the health result. Include the cleanup command only when this session created the app; for a reused app, say it was kept. Stop.
