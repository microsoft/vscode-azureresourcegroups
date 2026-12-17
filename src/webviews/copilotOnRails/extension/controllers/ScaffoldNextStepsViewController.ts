/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { callWithTelemetryAndErrorHandling, type IActionContext } from "@microsoft/vscode-azext-utils";
import * as vscode from "vscode";
import { ViewColumn } from "vscode";
import { copilotOnRailsCommandIds } from "../../../../commands/copilotOnRails/registerCopilotOnRailsCommands";
import { ext } from "../../../../extensionVariables";
import { callWithDiagnosticsAndTelemetryHandling, corId, setCorProp } from "../../../../utils/copilotOnRails/telemetryUtils";
import { type ScaffoldNextStepsViewConfiguration } from "../../views/utils/viewConfigTypes";
import { getCopilotOnRailsBundleLocation } from "../copilotOnRailsBundleLocation";
import { openFrontendPreviewView } from "../openFrontendPreviewView";
import { CopilotOnRailsWebviewController } from "./CopilotOnRailsWebviewController";

type ScaffoldAction = 'previewFrontend' | 'setupLocal' | 'deploy';

export class ScaffoldNextStepsViewController extends CopilotOnRailsWebviewController<ScaffoldNextStepsViewConfiguration> {
    constructor(initialConfig: ScaffoldNextStepsViewConfiguration) {
        super(
            ext.context,
            vscode.l10n.t("Next steps"),
            'scaffoldNextStepsView',
            initialConfig,
            ViewColumn.Active,
            undefined,
            getCopilotOnRailsBundleLocation(),
        );

        this.panel.webview.onDidReceiveMessage((message: { command: string; action?: ScaffoldAction }) => {
            if (message.command !== 'scaffoldNextStepSelected' || !message.action) {
                return;
            }
            void this.handleAction(message.action);
        });
    }

    private async handleAction(action: ScaffoldAction): Promise<void> {
        await callWithTelemetryAndErrorHandling(corId('scaffoldNextStepsAction'), async (actionContext: IActionContext) => {
            actionContext.errorHandling.suppressDisplay = true;
            return await callWithDiagnosticsAndTelemetryHandling(actionContext, { type: 'webviewAction', name: 'scaffoldNextStepsAction' }, async (corContext) => {
                setCorProp(corContext, 'action', action);

                switch (action) {
                    case 'previewFrontend':
                        // Keep the next steps open so the user can still continue after previewing.
                        actionContext.errorHandling.suppressDisplay = false;
                        await openFrontendPreviewView(corContext);
                        return;
                    case 'setupLocal':
                        this.panel.dispose();
                        await vscode.commands.executeCommand(
                            copilotOnRailsCommandIds.startLocalDevelopment,
                            vscode.l10n.t('The project has been scaffolded. Now set up the local debugging environment so I can start building and testing.'),
                        );
                        return;
                    case 'deploy':
                        this.panel.dispose();
                        await vscode.commands.executeCommand(
                            copilotOnRailsCommandIds.startDeployment,
                            vscode.l10n.t('The project has been scaffolded. Now prepare it for deployment to Azure.'),
                        );
                        return;
                }
            });
        });
    }

    /** Push a new config into the running webview. */
    updateConfig(config: ScaffoldNextStepsViewConfiguration): void {
        void this.panel.webview.postMessage({ command: 'updateScaffoldNextStepsState', data: config });
    }
}
