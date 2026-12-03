/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { IActionContext, IAzureQuickPickItem, registerCommand } from '@microsoft/vscode-azext-utils';
import { l10n } from 'vscode';
import { azureDebugPlanAgent, azureProjectId } from '../../constants';
import { ext } from '../../extensionVariables';
import { CopilotOnRailsContext } from '../../utils/copilotOnRails/CopilotOnRailsContext';
import { callWithDiagnosticsAndTelemetryHandling, corId, setCorProp } from '../../utils/copilotOnRails/telemetryUtils';
import { createProjectWithCopilot } from '../../webviews/copilotOnRails/extension/createProjectWithCopilot';
import { openDeploymentPlanViewFromWorkspace } from '../../webviews/copilotOnRails/extension/openDeploymentPlanView';
import { openDeployResultViewFromWorkspace } from '../../webviews/copilotOnRails/extension/openDeployResultView';
import { openFrontendPreviewView } from '../../webviews/copilotOnRails/extension/openFrontendPreviewView';
import { openLocalDevNextStepsView } from '../../webviews/copilotOnRails/extension/openLocalDevNextStepsView';
import { openLocalPlanViewFromWorkspace } from '../../webviews/copilotOnRails/extension/openLocalPlanView';
import { reopenLoadingView } from '../../webviews/copilotOnRails/extension/openLoadingView';
import { openRequirementsViewFromWorkspace } from '../../webviews/copilotOnRails/extension/openRequirementsView';
import { openScaffoldNextStepsView } from '../../webviews/copilotOnRails/extension/openScaffoldNextStepsView';
import { openPlanViewFromWorkspace } from '../../webviews/copilotOnRails/extension/openScaffoldPlanView';
import { resumeProjectWithCopilot } from '../../webviews/copilotOnRails/extension/resumeProjectWithCopilot';
import { copilotOnRailsCustomAgents, downloadAgentInstructions } from './agentInstructions';
import { inspectDiagnostics } from './inspectDiagnostics';
import { openChatWithAgent, registerWorkspaceTrustTracking } from './openChatWithAgent';
import { reportIssue } from './reportIssue';
import { startDebugConfiguration } from './startDebugConfiguration';

export const copilotOnRailsCommandIds = {
    createProjectWithCopilot: corId('createProjectWithCopilot'),
    downloadAgentInstructions: corId('downloadAgentInstructions'),
    openRequirementsView: corId('openRequirementsView'),
    openScaffoldPlanView: corId('openScaffoldPlanView'),
    startProjectScaffold: corId('startProjectScaffold'),
    openFrontendPreviewView: corId('openFrontendPreviewView'),
    startProjectIntegrate: corId('startProjectIntegrate'),
    openScaffoldNextStepsView: corId('openScaffoldNextStepsView'),

    startLocalDevelopment: corId('startLocalDevelopment'),
    openDebugPlanView: corId('openDebugPlanView'),
    startAzureDebugGenerate: corId('startAzureDebugGenerate'),
    openDebugNextStepsView: corId('openDebugNextStepsView'),
    startDebugConfiguration: corId('startDebugConfiguration'),

    startDeployment: corId('startDeployment'),
    openDeploymentPlanView: corId('openDeploymentPlanView'),
    openDeployResultView: corId('openDeployResultView'),

    resumeProjectWithCopilot: corId('resumeProjectWithCopilot'),
    showProgressView: corId('showProgressView'),
    refreshProjectTree: `${azureProjectId}.refresh`,
    inspectDiagnostics: corId('inspectDiagnostics'),
    reportIssue: corId('reportIssue'),
};

/**
 * Registers a Copilot on Rails extension command, wrapping it in the shared
 * {@link callWithDiagnosticsAndTelemetryHandling} so it runs with a prepared {@link CopilotOnRailsContext} and a
 * logged `extensionAction` lifecycle.  Mirrors the same context shape an mcpTool hands the command.
 */
function registerCopilotOnRailsCommand<A extends unknown[]>(
    commandId: string,
    command: (context: CopilotOnRailsContext, ...args: A) => unknown,
): void {
    registerCommand(commandId, (context: IActionContext, ...args: A) =>
        callWithDiagnosticsAndTelemetryHandling(context, { type: 'extensionAction', name: commandId }, async (corContext) => await command(corContext, ...args)),
    );
}

export function startProjectScaffoldCommand(context: CopilotOnRailsContext): Promise<void> {
    return openChatWithAgent(context, copilotOnRailsCustomAgents.azureProjectScaffoldCustomAgent, 'Plan and scaffold a new Azure project: gather requirements, produce `.azure/project-plan.md`, require explicit user approval, then scaffold the frontend preview, backend services, database, and API routes.', {
        stage: 0,
        title: l10n.t('Scaffolding your project…'),
        message: l10n.t('Copilot is gathering requirements and preparing your project plan.'),
        showNeedHelp: true,
    });
}

export function startProjectIntegrateCommand(context: CopilotOnRailsContext): Promise<void> {
    return openChatWithAgent(context, copilotOnRailsCustomAgents.azureProjectIntegrateCustomAgent, 'The project has been scaffolded. Read `.azure/integration-plan.md`, then integrate the project: create the SQL/PostgreSQL schema migrations (no seed data), smoke-test the backend so every endpoint responds, wire the frontend to live data (remove all mock data), and run the frontend and backend together end-to-end.', {
        stage: 0,
        title: l10n.t('Integrating your frontend…'),
        message: l10n.t('Copilot is wiring the frontend to your backend services. For progress please view the Copilot chat.'),
        showNeedHelp: true,
    });
}

export function startLocalDevelopmentCommand(context: CopilotOnRailsContext, prompt?: string): Promise<void> {
    return openChatWithAgent(context, azureDebugPlanAgent, prompt ?? 'The project has been scaffolded. Now set up the local debugging environment so the user can start building and testing.', {
        stage: 1,
        title: l10n.t('Setting up local development…'),
        message: l10n.t('Copilot is preparing your local debugging plan.'),
        showNeedHelp: true,
    });
}

export function startAzureDebugGenerateCommand(context: CopilotOnRailsContext): Promise<void> {
    return openChatWithAgent(context, copilotOnRailsCustomAgents.azureDebugGenerateCustomAgent, 'The local debugging plan has been approved. Now generate the artifacts as specified by `.azure/vscode-debug-plan.md`.', {
        stage: 1,
        title: l10n.t('Generating local development artifacts…'),
        message: l10n.t('Copilot is generating the artifacts from your local debugging plan.'),
        showNeedHelp: true,
    });
}

/** Where a Copilot on Rails deployment goes: the full `azure-deploy` pipeline or App Service Builder (preview). */
export type DeploymentTarget = 'azure' | 'appServiceBuilder';

export function isDeploymentTarget(value: unknown): value is DeploymentTarget {
    return value === 'azure' || value === 'appServiceBuilder';
}

/**
 * Asks the user which deploy path to use. Cancelling throws a `UserCancelledError`
 * before anything is launched or recorded.
 */
export async function pickDeploymentTarget(context: CopilotOnRailsContext): Promise<DeploymentTarget> {
    const picks: IAzureQuickPickItem<DeploymentTarget>[] = [
        {
            label: l10n.t('Azure (full pipeline)'),
            description: l10n.t('Recommended'),
            detail: l10n.t('Plan the architecture and cost, generate infrastructure as code, and deploy every service to your subscription.'),
            data: 'azure',
        },
        {
            label: l10n.t('App Service Builder (preview)'),
            detail: l10n.t('Fast dev/test deployment of a static SPA, an SPA with an API at /api, or a single HTTP server. westus2 only; no custom domains. Azure Functions backends use the full pipeline.'),
            data: 'appServiceBuilder',
        },
    ];
    const pick = await context.ui.showQuickPick(picks, {
        placeHolder: l10n.t('Select how to deploy this project'),
        suppressPersistence: true,
        stepName: 'deploymentTarget',
    });
    setCorProp(context, 'deploymentTarget', pick.data);
    return pick.data;
}

const azureDeployDefaultPrompt = 'Onboard and deploy this project to Azure using the complete `azure-app-onboard` pipeline. Analyze readiness, plan the Azure architecture and cost, generate validated infrastructure, deploy every service, and verify the live application.';
const builderDeployDefaultPrompt = 'Deploy this project with App Service Builder (preview). First confirm the project is a supported Builder scenario (a static SPA, an SPA with one Express, FastAPI, or ASP.NET API served at `/api`, or a single HTTP server); if it is not (for example an Azure Functions backend), stop and tell the user to use the full Azure pipeline instead. Deploy to westus2 for dev/test, verify the live endpoint, then write `deploy-result.json` and open the deployment results view.';

/**
 * Launches the deploy agent for `target`. Defaults to the full Azure pipeline so
 * programmatic callers keep today's behavior. A caller-supplied `prompt` is
 * written for the `azure-deploy` agent, so it is only used for that target.
 */
export async function startDeploymentCommand(context: CopilotOnRailsContext, prompt?: string, target: DeploymentTarget = 'azure'): Promise<void> {
    if (target === 'appServiceBuilder') {
        await openChatWithAgent(context, copilotOnRailsCustomAgents.azureBuilderDeployCustomAgent, builderDeployDefaultPrompt, {
            stage: 2,
            title: l10n.t('Deploying with App Service Builder (preview)…'),
            message: l10n.t('Copilot is deploying your project with App Service Builder.'),
            showNeedHelp: true,
        });
        return;
    }

    await openChatWithAgent(
        context,
        copilotOnRailsCustomAgents.azureDeployCustomAgent,
        prompt ?? azureDeployDefaultPrompt,
        {
            stage: 2,
            title: l10n.t('Preparing deployment…'),
            message: l10n.t('Copilot is preparing your deployment plan.'),
            showNeedHelp: true,
        },
    );
}

/**
 * Handler for the `startDeployment` command used by every user-facing Deploy
 * entry point. Prompts for the deploy target unless a valid one is passed. The
 * arguments are untyped because the command can also be invoked from the
 * Command Palette or a tree item, which pass no or unrelated arguments.
 */
export async function startDeploymentWithTargetChoice(context: CopilotOnRailsContext, prompt?: unknown, target?: unknown): Promise<void> {
    const resolvedTarget = isDeploymentTarget(target) ? target : await pickDeploymentTarget(context);
    await startDeploymentCommand(context, typeof prompt === 'string' ? prompt : undefined, resolvedTarget);
}

export function registerCopilotOnRailsCommands(): void {
    registerWorkspaceTrustTracking();

    // Phase 1: Project scaffolding commands
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.createProjectWithCopilot, createProjectWithCopilot);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.downloadAgentInstructions, downloadAgentInstructions);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openRequirementsView, openRequirementsViewFromWorkspace);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openScaffoldPlanView, openPlanViewFromWorkspace);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startProjectScaffold, startProjectScaffoldCommand);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openFrontendPreviewView, openFrontendPreviewView);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startProjectIntegrate, startProjectIntegrateCommand);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openScaffoldNextStepsView, openScaffoldNextStepsView);

    // Phase 2: Local debug / development commands
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startLocalDevelopment, startLocalDevelopmentCommand);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openDebugPlanView, openLocalPlanViewFromWorkspace);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startAzureDebugGenerate, startAzureDebugGenerateCommand);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openDebugNextStepsView, openLocalDevNextStepsView);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startDebugConfiguration, startDebugConfiguration);

    // Phase 3: Deployment commands
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startDeployment, startDeploymentWithTargetChoice);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openDeploymentPlanView, openDeploymentPlanViewFromWorkspace);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openDeployResultView, openDeployResultViewFromWorkspace);

    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.resumeProjectWithCopilot, resumeProjectWithCopilot);
    registerCommand(copilotOnRailsCommandIds.showProgressView, () => reopenLoadingView());
    registerCommand(copilotOnRailsCommandIds.refreshProjectTree, () => ext.actions.refreshProjectTree());
    registerCommand(copilotOnRailsCommandIds.inspectDiagnostics, inspectDiagnostics);
    registerCommand(copilotOnRailsCommandIds.reportIssue, reportIssue);
}
