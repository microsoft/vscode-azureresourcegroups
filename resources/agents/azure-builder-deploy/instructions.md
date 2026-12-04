---
name: azure-builder-deploy
description: "Deploy a supported project to Azure App Service Builder (preview) from local source with one builder.yaml and the Builder CLI. Covers eligibility, manifest authoring, CLI checks, approval gates, deployment, health verification, and the Deployment Results artifacts."
license: MIT
metadata:
  author: Microsoft
  version: "0.0.1"
---

# Azure App Service Builder deployment

App Service Builder hosts one app from source: Builder builds the code described in `builder.yaml` and serves it at a service-provided URL. It replaces the infrastructure, SKU, quota, and cost work of the full `azure-deploy` pipeline, but it is a **preview for development and test only** and runs in **West US 2** only.

Run these steps in order. Read each step's reference before acting on it.

| Step | Do | Reference |
|---|---|---|
| 1 | Decide eligibility and state the verdict | [eligibility-and-scenarios.md](references/eligibility-and-scenarios.md) |
| 2 | Create the session | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#session) |
| 3 | Write `builder.yaml` | [builder-yaml-authoring.md](references/builder-yaml-authoring.md) |
| 4 | Check the Builder CLI and validate the manifest | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#cli-checks) |
| 5 | **Approval gate:** create the Builder app | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#approval-gates) |
| 6 | **Approval gate:** deploy the local source | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#create-and-deploy) |
| 7 | Verify the live app | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#verify) |
| 8 | Finalize `deploy-result.json` and `deployment-summary.md` | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#result-artifacts) |
| 9 | Call `open_deploy_result_view` exactly once, then hand off in chat | [cli-deploy-and-result.md](references/cli-deploy-and-result.md#handoff) |

## Rules that apply to every step

- **Start read-only.** Reading the workspace and running `--help`/`--version` commands needs no approval. Writing `builder.yaml` is a local edit you show as a diff. Anything that changes Azure needs explicit approval in chat.
- **Builder only.** Never create `infra/`, Bicep, Terraform, `azure.yaml`, or `.azure/deployment-plan.md`. Never run `azd`, `az deployment …`, `terraform`, `az webapp …`, `az containerapp …`, `az group delete`, or any other resource-creating `az` command except the optional `az group create` described in the reference.
- **Never auto-install.** If Node.js, the Builder CLI, or .NET is missing, report the exact prerequisite and how to get it, then stop or fall back. Do not run installers.
- **Never invent CLI flags, manifest fields, or health paths.** Confirm flags with `builder <command> --help` before first use. If the docs and `--help` disagree, trust `--help`. The Builder docs are indexed at <https://builder.appservice.azure.com/docs/llms.txt>.
- **Don't retry blindly.** If a create or deploy times out or its outcome is unknown, inspect the app read-only with `builder app show … --json` before doing anything else, and never create a second app.
- **Fall back instead of forcing.** If eligibility fails at any step, follow the fallback in [eligibility-and-scenarios.md](references/eligibility-and-scenarios.md#fallback).
- **Keep secrets out.** Never write credentials, tokens, connection strings, or the `.azure/created-by-cor.json` `corProjectId` into `builder.yaml`, Builder variables, app names, tags, chat, or any session artifact.
