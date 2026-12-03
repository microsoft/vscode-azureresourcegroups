/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { callWithTelemetryAndErrorHandling, IActionContext } from "@microsoft/vscode-azext-utils";
import { CopilotTool } from "@microsoft/vscode-inproc-mcp";
import { UnspecifiedOutputSchema } from "@microsoft/vscode-inproc-mcp/mcp";
import { z } from "zod/mini";
import { startDeploymentCommand } from "../../../commands/copilotOnRails/registerCopilotOnRailsCommands";
import { azureBuilderDeployAgent, azureDeployAgent } from "../../../constants";
import { callWithDiagnosticsAndTelemetryHandling } from "../../../utils/copilotOnRails/telemetryUtils";

const startDeploymentToolName = 'start_deployment';

const startDeploymentInputSchema = z.object({
    prompt: z.optional(z.string()),
    target: z.optional(z.enum(['azure', 'builder'])),
});

export const startDeploymentTool: CopilotTool<typeof startDeploymentInputSchema, typeof UnspecifiedOutputSchema> = {
    name: startDeploymentToolName,
    description: `Hand off to a deployment agent. target "azure" (default) starts the "${azureDeployAgent}" agent and the complete Azure App Onboard pipeline; target "builder" starts the "${azureBuilderDeployAgent}" agent, which deploys to Azure App Service Builder (preview) with a builder.yaml and no infrastructure files. prompt applies to the "azure" target only.`,
    inputSchema: startDeploymentInputSchema,
    annotations: {
        openWorldHint: false,
        destructiveHint: false,
    },
    execute: async (input, extras) => {
        return await callWithTelemetryAndErrorHandling(`mcpTool/${startDeploymentToolName}/execute`, async (context: IActionContext) => {
            return await callWithDiagnosticsAndTelemetryHandling(context, { type: 'mcpTool', name: startDeploymentToolName, extras }, async (corContext) => {
                const target = input.target ?? 'azure';
                await startDeploymentCommand(corContext, input.prompt, target);
                return { message: `Started the ${target === 'builder' ? azureBuilderDeployAgent : azureDeployAgent} agent.` };
            });
        }) ?? {
            message: 'Failed to start the deployment agent.',
        };
    }
};
