/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { callWithTelemetryAndErrorHandling, IActionContext, isUserCancelledError } from "@microsoft/vscode-azext-utils";
import { CopilotTool } from "@microsoft/vscode-inproc-mcp";
import { UnspecifiedOutputSchema } from "@microsoft/vscode-inproc-mcp/mcp";
import { z } from "zod/mini";
import { type DeploymentTarget, pickDeploymentTarget, startDeploymentCommand } from "../../../commands/copilotOnRails/registerCopilotOnRailsCommands";
import { azureBuilderDeployAgent, azureDeployAgent } from "../../../constants";
import { CopilotOnRailsContext } from "../../../utils/copilotOnRails/CopilotOnRailsContext";
import { callWithDiagnosticsAndTelemetryHandling, setCorProp } from "../../../utils/copilotOnRails/telemetryUtils";

const startDeploymentToolName = 'start_deployment';

const startDeploymentInputSchema = z.object({
    /** Deploy path. Omit to let the user choose; only pass it when the user already named one. */
    target: z.optional(z.enum(['azure', 'appServiceBuilder'])),
    /** Optional hand-off prompt for the full Azure pipeline. Ignored for App Service Builder. */
    prompt: z.optional(z.string()),
});

type StartDeploymentInput = z.infer<typeof startDeploymentInputSchema>;

export const startDeploymentTool: CopilotTool<typeof startDeploymentInputSchema, typeof UnspecifiedOutputSchema> = {
    name: startDeploymentToolName,
    description: `Hand off deployment of the project. Unless \`target\` is given, the user chooses between the full Azure pipeline ("azure": the "${azureDeployAgent}" agent runs the complete Azure App Onboard pipeline) and App Service Builder (preview) ("appServiceBuilder": the "${azureBuilderDeployAgent}" agent deploys a dev/test app to westus2). Only pass \`target\` when the user explicitly chose one.`,
    inputSchema: startDeploymentInputSchema,
    annotations: {
        openWorldHint: false,
        destructiveHint: false,
    },
    execute: async (input, extras) => {
        return await callWithTelemetryAndErrorHandling(`mcpTool/${startDeploymentToolName}/execute`, async (context: IActionContext) => {
            return await callWithDiagnosticsAndTelemetryHandling(context, { type: 'mcpTool', name: startDeploymentToolName, extras }, async (corContext) => {
                return await startDeployment(corContext, input);
            });
        }) ?? {
            message: 'Failed to start the deployment agent.',
        };
    }
};

export async function startDeployment(context: CopilotOnRailsContext, input: StartDeploymentInput | undefined): Promise<{ message: string }> {
    let target: DeploymentTarget;
    try {
        target = input?.target ?? await pickDeploymentTarget(context);
    } catch (error) {
        if (isUserCancelledError(error)) {
            setCorProp(context, 'deploymentTargetCancelled', true);
            return { message: 'The user cancelled choosing a deployment target, so no deployment was started. Do not retry unless the user asks to deploy again.' };
        }
        throw error;
    }

    await startDeploymentCommand(context, input?.prompt, target);
    return {
        message: target === 'appServiceBuilder'
            ? `Started the "${azureBuilderDeployAgent}" agent (App Service Builder, preview).`
            : `Started the "${azureDeployAgent}" agent.`,
    };
}