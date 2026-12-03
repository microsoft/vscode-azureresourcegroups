# `deploy-result.json` for a Builder app

Path: `.copilot-azure/sessions/{id}/deploy-result.json`. Schema: `DeployResult` in `.github/agents/azure-deploy/deploy/references/deploy-schemas.ts`. `region` and `cleanupCommand` are additional fields the Deployment results view tolerates.

```json
{
  "sessionId": "3f6c2a9e-0000-4000-8000-000000000000",
  "subscriptionId": "00000000-0000-0000-0000-000000000000",
  "deploymentNames": [],
  "resourceGroupName": "rg-todo-dev",
  "region": "westus2",
  "status": "succeeded",
  "resourceIds": [
    "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-todo-dev/providers/Microsoft.Web/builderApps/todo-app"
  ],
  "endpoints": [
    { "name": "todo-app", "url": "https://todo-app.example.azurewebsites.net", "healthStatus": "healthy" }
  ],
  "healthStatus": "healthy",
  "duration": { "startedUtc": "2026-12-01T10:00:00Z", "completedUtc": "2026-12-01T10:04:30Z" },
  "warnings": [
    "App Service Builder (preview): development and test only.",
    "Cleanup: builder app delete --name todo-app --subscription 00000000-0000-0000-0000-000000000000 --resource-group rg-todo-dev --yes",
    "The cleanup command deletes only the Builder app, not the resource group or local source."
  ],
  "partial": false,
  "resourceResults": [
    {
      "resourceId": "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-todo-dev/providers/Microsoft.Web/builderApps/todo-app",
      "type": "Microsoft.Web/builderApps",
      "status": "succeeded"
    }
  ],
  "createdResources": [
    {
      "id": "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-todo-dev/providers/Microsoft.Web/builderApps/todo-app",
      "name": "todo-app",
      "type": "Microsoft.Web/builderApps",
      "resourceGroup": "rg-todo-dev",
      "provisioningState": "Succeeded",
      "classification": "expected"
    }
  ],
  "orphanedResourceGroups": [],
  "cleanupCommand": "builder app delete --name todo-app --subscription 00000000-0000-0000-0000-000000000000 --resource-group rg-todo-dev --yes"
}
```

Use the real URL from `app.properties.runtime.url`; the one above is a placeholder. On failure set `status: "failed"`, `partial: true` when the app was created but not deployed, the resource `status`/`classification` to `failed`, and put the CLI error summary (no tokens or secrets) in `warnings`.
