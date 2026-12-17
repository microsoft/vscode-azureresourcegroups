/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { callWithTelemetryAndErrorHandling, type IActionContext } from "@microsoft/vscode-azext-utils";
import * as vscode from "vscode";
import { ViewColumn } from "vscode";
import { buildChatOpenOptions } from "../../../../commands/copilotOnRails/openChatWithAgent";
import { ext } from "../../../../extensionVariables";
import { CopilotOnRailsContext } from "../../../../utils/copilotOnRails/CopilotOnRailsContext";
import { callWithDiagnosticsAndTelemetryHandling, corId, setCorProp } from "../../../../utils/copilotOnRails/telemetryUtils";
import { getCopilotOnRailsBundleLocation } from "../copilotOnRailsBundleLocation";
import { CopilotOnRailsWebviewController } from "./CopilotOnRailsWebviewController";
import { type RunningDevServer, startDevServer } from "../utils/devServerManager";
import { getHttpUrl } from "../../shared/httpUrl";
import { openExternalHttpUrl } from "../utils/openExternalHttpUrl";

/** State pushed to the webview to drive the preview surface. */
type PreviewState =
    | { status: 'starting' }
    | { status: 'ready'; url: string; folderLabel: string }
    | { status: 'error'; error: string };

/** Messages received from the webview. */
interface IncomingMessage {
    command: 'ready' | 'submitUiFeedback' | 'retry' | 'openExternal';
    prompt?: string;
}

/**
 * Webview that previews the scaffolded frontend (a real running dev server,
 * served through an iframe). Optional feedback is forwarded to Agent chat;
 * the dev server keeps running so edits hot-reload in the iframe.
 */
export class FrontendPreviewViewController extends CopilotOnRailsWebviewController<Record<string, never>> {
    private devServer: RunningDevServer | undefined;
    private state: PreviewState = { status: 'starting' };

    constructor(private readonly frontendFolder: vscode.Uri) {
        super(
            ext.context,
            vscode.l10n.t('Frontend Preview'),
            'frontendPreviewView',
            {},
            ViewColumn.Active,
            undefined,
            getCopilotOnRailsBundleLocation(),
        );

        this.panel.onDidDispose(() => {
            this.devServer?.dispose();
            this.devServer = undefined;
        });

        this.panel.webview.onDidReceiveMessage((message: IncomingMessage) => {
            switch (message.command) {
                case 'ready':
                    this.postState();
                    return;
                case 'submitUiFeedback':
                    void this.submitFeedback(message.prompt);
                    return;
                case 'retry':
                    void this.launchDevServer();
                    return;
                case 'openExternal':
                    if (this.state.status === 'ready') {
                        void openExternalHttpUrl(this.state.url);
                    }
                    return;
            }
        });

        void this.launchDevServer();
    }

    /**
     * The base CSP omits `frame-src`, so the preview iframe (pointing at the
     * dev server's external URI) would be blocked. The iframe only ever targets
     * the dev server we started, so allowing http/https framing is safe and
     * avoids re-templating the page once the (possibly tunneled) origin is
     * known. Also allow scripts to run inside that framed origin.
     */
    protected override getDocumentTemplate(webview?: vscode.Webview): string {
        const template = super.getDocumentTemplate(webview);
        return template.replace(
            /(default-src\s+[^;]+;)/,
            `$1 frame-src http: https:;`,
        );
    }

    private async launchDevServer(): Promise<void> {
        this.devServer?.dispose();
        this.devServer = undefined;
        this.state = { status: 'starting' };
        this.postState();

        try {
            const running = await startDevServer(this.frontendFolder.fsPath);
            this.devServer = running;
            // Resolve a URL usable from the webview host (handles remote /
            // Codespaces port forwarding; a no-op on the desktop).
            const externalUri = await vscode.env.asExternalUri(vscode.Uri.parse(running.url));
            const url = getHttpUrl(externalUri.toString());
            if (!url) {
                throw new Error(vscode.l10n.t('The preview server returned an unsupported URL.'));
            }

            this.state = {
                status: 'ready',
                url,
                folderLabel: vscode.workspace.asRelativePath(this.frontendFolder),
            };
        } catch (err) {
            this.devServer?.dispose();
            this.devServer = undefined;
            const error = err instanceof Error ? err.message : String(err);
            ext.outputChannel.appendLog(`[FrontendPreview] failed to start dev server: ${error}`);
            this.state = { status: 'error', error };
        }
        this.postState();
    }

    private postState(): void {
        void this.panel.webview.postMessage({ command: 'setPreviewState', state: this.state });
    }

    private async submitFeedback(prompt: string | undefined): Promise<void> {
        const query = prompt?.trim();
        if (!query) {
            return;
        }
        await callWithTelemetryAndErrorHandling(corId('submitFrontendPreviewFeedback'), async (actionContext: IActionContext) => {
            actionContext.errorHandling.suppressDisplay = true;
            await callWithDiagnosticsAndTelemetryHandling(actionContext, { type: 'webviewAction', name: 'submitFrontendPreviewFeedback' }, async (context: CopilotOnRailsContext) => {
                // Keep the dev server running so the agent's edits hot-reload
                // in the iframe while the user watches.
                const options = await buildChatOpenOptions(context, {
                    mode: 'agent',
                    query,
                });
                await vscode.commands.executeCommand('workbench.action.chat.open', options);
                void this.panel.webview.postMessage({ command: 'feedbackSubmitted' });
                setCorProp(context, 'feedbackOutcome', 'submitted');
            });
        });
    }

}
