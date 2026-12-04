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

export const defaultAzureDeploymentPrompt = 'Onboard and deploy this project to Azure using the complete `azure-app-onboard` pipeline. Analyze readiness, plan the Azure architecture and cost, generate validated infrastructure, deploy every service, and verify the live application.';

export const defaultBuilderDeploymentPrompt = 'Deploy this project with Azure App Service Builder (preview). Decide whether the project is a supported Builder scenario, write and validate `builder.yaml`, get my explicit approval before changing anything in Azure, deploy the local source with the Builder CLI, verify the live app, and record the result. If the project is not a supported Builder scenario, explain why and offer the full Azure deployment instead.';

/** The deployment pipeline the deploy phase runs. */
export type DeploymentTarget = 'azure' | 'builder';

export function isDeploymentTarget(value: unknown): value is DeploymentTarget {
    return value === 'azure' || value === 'builder';
}

export async function pickDeploymentTarget(context: CopilotOnRailsContext): Promise<DeploymentTarget> {
    const picks: (IAzureQuickPickItem<DeploymentTarget>)[] = [
        {
            label: l10n.t('Azure (full pipeline)'),
            description: l10n.t('Recommended'),
            detail: l10n.t('Plans services, SKUs, quota, and cost, generates Bicep or Terraform, then provisions and deploys every service.'),
            data: 'azure',
        },
        {
            label: l10n.t('App Service Builder (preview)'),
            detail: l10n.t('Writes a builder.yaml and deploys your code to a single Builder app. No infrastructure files. Dev/test only, West US 2.'),
            data: 'builder',
        },
    ];
    const pick = await context.ui.showQuickPick(picks, {
        placeHolder: l10n.t('How do you want to deploy this project?'),
        stepName: 'deploymentTarget',
        suppressPersistence: true,
    });
    return pick.data;
}

/**
 * Starts the deploy phase. `prompt` is the Azure pipeline hand-off prompt that callers pass via
 * `executeCommand`; tree items may pass a node instead, so only strings are honored. When `target`
 * is omitted the user picks the pipeline; cancelling the pick throws `UserCancelledError`.
 */
export async function startDeploymentCommand(context: CopilotOnRailsContext, prompt?: unknown, target?: unknown): Promise<void> {
    const deploymentTarget = isDeploymentTarget(target) ? target : await pickDeploymentTarget(context);
    setCorProp(context, 'deploymentTarget', deploymentTarget);

    if (deploymentTarget === 'builder') {
        await openChatWithAgent(
            context,
            copilotOnRailsCustomAgents.azureBuilderDeployCustomAgent,
            defaultBuilderDeploymentPrompt,
            {
                stage: 2,
                title: l10n.t('Preparing App Service Builder deployment…'),
                message: l10n.t('Copilot is checking whether your project fits App Service Builder.'),
                showNeedHelp: true,
            },
        );
        return;
    }

    await openChatWithAgent(
        context,
        copilotOnRailsCustomAgents.azureDeployCustomAgent,
        typeof prompt === 'string' && prompt.length > 0 ? prompt : defaultAzureDeploymentPrompt,
        {
            stage: 2,
            title: l10n.t('Preparing deployment…'),
            message: l10n.t('Copilot is preparing your deployment plan.'),
            showNeedHelp: true,
        },
    );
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
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.startDeployment, startDeploymentCommand);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openDeploymentPlanView, openDeploymentPlanViewFromWorkspace);
    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.openDeployResultView, openDeployResultViewFromWorkspace);

    registerCopilotOnRailsCommand(copilotOnRailsCommandIds.resumeProjectWithCopilot, resumeProjectWithCopilot);
    registerCommand(copilotOnRailsCommandIds.showProgressView, () => reopenLoadingView());
    registerCommand(copilotOnRailsCommandIds.refreshProjectTree, () => ext.actions.refreshProjectTree());
    registerCommand(copilotOnRailsCommandIds.inspectDiagnostics, inspectDiagnostics);
    registerCommand(copilotOnRailsCommandIds.reportIssue, reportIssue);
}
