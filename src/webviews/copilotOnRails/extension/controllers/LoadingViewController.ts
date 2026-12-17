/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { callWithTelemetryAndErrorHandling, type IActionContext } from "@microsoft/vscode-azext-utils";
import * as vscode from "vscode";
import { ViewColumn } from "vscode";
import { copilotOnRailsCommandIds } from "../../../../commands/copilotOnRails/registerCopilotOnRailsCommands";
import { ext } from "../../../../extensionVariables";
import { corId, getCorProjectId } from "../../../../utils/copilotOnRails/telemetryUtils";
import { type LoadingViewConfiguration } from "../../views/utils/viewConfigTypes";
import { getCopilotOnRailsBundleLocation } from "../copilotOnRailsBundleLocation";
import { CopilotOnRailsWebviewController } from "./CopilotOnRailsWebviewController";

/**
 * Transient webview shown while Copilot generates the artifact (requirements,
 * plan, scaffold) that the next step's view will render.
 */
export class LoadingViewController extends CopilotOnRailsWebviewController<LoadingViewConfiguration> {
    constructor(initialConfig: LoadingViewConfiguration) {
        super(ext.context, initialConfig.title, 'loadingView', initialConfig, ViewColumn.Active, undefined, getCopilotOnRailsBundleLocation());

        this.panel.webview.onDidReceiveMessage((message: { command: string }) => {
            if (message.command === 'needHelp') {
                void this.handleNeedHelp();
            } else if (message.command === 'previewFrontend') {
                // Integration keeps running; the progress view stays open behind the preview.
                void vscode.commands.executeCommand(copilotOnRailsCommandIds.openFrontendPreviewView);
            } else if (message.command === 'reportIssue') {
                void vscode.commands.executeCommand(copilotOnRailsCommandIds.reportIssue);
            }
        });
    }

    /** Push a new title/message into the running webview without re-creating the panel. */
    updateConfig(config: LoadingViewConfiguration): void {
        this.panel.title = config.title;
        void this.panel.webview.postMessage({ command: 'updateLoadingState', data: config });
    }

    private async handleNeedHelp(): Promise<void> {
        await callWithTelemetryAndErrorHandling(corId('loadingView.needHelpResume'), async (context: IActionContext) => {
            context.errorHandling.suppressDisplay = true;
            context.telemetry.properties.isCopilotEvent = 'true';
            context.telemetry.properties.corProjectId = getCorProjectId();
            this.panel.dispose();
            await vscode.commands.executeCommand(copilotOnRailsCommandIds.resumeProjectWithCopilot);
        });
    }
}
