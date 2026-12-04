/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import * as vscode from 'vscode';
import { isJsonObject } from '../../src/webviews/copilotOnRails/shared/jsonUtils';

suite('Deployment result links in a browser', () => {
    test('leaves endpoint clicks to VS Code without also requesting a direct external open', async function () {
        this.timeout(60_000);
        const directory = await mkdtemp(join(tmpdir(), 'deploy-result-links-'));
        let panel: vscode.WebviewPanel | undefined;
        try {
            const bundlePath = join(directory, 'links-test.js');
            await build({
                stdin: {
                    resolveDir: resolve(__dirname, '..', '..'),
                    contents: `
                        import React from 'react';
                        import { createRoot } from 'react-dom/client';
                        import { WithWebviewContext } from '@microsoft/vscode-azext-webview/webview';
                        import { DeployResultView } from './src/webviews/copilotOnRails/views/DeployResultView';
                        import { parseDeployResultJson } from './src/webviews/copilotOnRails/views/utils/parseDeployResultJson';
                        const api = acquireVsCodeApi();
                        const messages = [];
                        const nativeLinks = [];
                        window.config = { _initialData: encodeURIComponent(JSON.stringify({
                            strings: { openAppButton: 'Open app', openPortalButton: 'View in Azure portal' },
                        })) };
                        const data = parseDeployResultJson(JSON.stringify({
                            status: 'succeeded',
                            endpoints: [
                                { name: 'app', url: 'https://example.com/app' },
                                { name: 'health', url: 'https://example.com/health' },
                                { name: 'unsafe', url: 'javascript:alert(1)' },
                            ],
                        }));
                        data.primaryEndpoint = data.endpoints[0];
                        data.portalUrl = 'https://portal.azure.com/';
                        // Observe the bubbling event at the same boundary as VS Code's link handler.
                        window.addEventListener('click', event => {
                            const anchor = event.target.closest('a');
                            if (anchor) {
                                nativeLinks.push({ href: anchor.href, prevented: event.defaultPrevented });
                                event.preventDefault();
                            }
                        });
                        const vscodeApi = {
                            postMessage(message) {
                                if (message.command === 'ready') {
                                    window.dispatchEvent(new MessageEvent('message', {
                                        data: { command: 'setDeployResultData', data },
                                    }));
                                } else {
                                    messages.push(message);
                                }
                            },
                        };
                        createRoot(document.getElementById('root')).render(
                            React.createElement(WithWebviewContext, { vscodeApi },
                                React.createElement(DeployResultView)),
                        );
                        const inspect = () => {
                            if (!document.querySelector('.endpointsTable')) {
                                requestAnimationFrame(inspect);
                                return;
                            }
                            try {
                                const links = [...document.querySelectorAll('.endpointsTable a')];
                                links.forEach(link => link.click());
                                const endpointMessages = [...messages];
                                const unsafeCell = document.querySelectorAll('.endpointsTable tbody tr')[2].cells[1];
                                document.querySelectorAll('.resultHeaderActions button').forEach(button => button.click());
                                api.postMessage({
                                    nativeLinks, endpointMessages, buttonMessages: messages,
                                    unsafeText: unsafeCell.textContent,
                                    unsafeLinkCount: unsafeCell.querySelectorAll('a').length,
                                });
                            } catch (error) {
                                api.postMessage({ error: String(error) });
                            }
                        };
                        requestAnimationFrame(inspect);
                    `,
                },
                bundle: true,
                platform: 'browser',
                outfile: bundlePath,
                loader: { '.scss': 'empty', '.css': 'empty' },
                logLevel: 'silent',
            });
            panel = vscode.window.createWebviewPanel('deployResultLinksTest', 'Deployment result links test', vscode.ViewColumn.One, {
                enableScripts: true,
                localResourceRoots: [vscode.Uri.file(directory)],
            });
            const webview = panel.webview;
            const result = await new Promise<unknown>((resolveResult, reject) => {
                const timeout = setTimeout(() => {
                    listener.dispose();
                    reject(new Error('Deployment result links test webview did not respond.'));
                }, 30_000);
                const listener = webview.onDidReceiveMessage((message: unknown) => {
                    clearTimeout(timeout);
                    listener.dispose();
                    resolveResult(message);
                });
                const scriptUri = webview.asWebviewUri(vscode.Uri.file(bundlePath));
                webview.html = `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${webview.cspSource}; style-src 'unsafe-inline';"></head><body><div id="root"></div><script src="${scriptUri}"></script></body></html>`;
            });
            assert.ok(isJsonObject(result));
            assert.strictEqual(result.error, undefined);
            assert.deepStrictEqual(result.nativeLinks, [
                { href: 'https://example.com/app', prevented: false },
                { href: 'https://example.com/health', prevented: false },
            ]);
            assert.deepStrictEqual(result.endpointMessages, []);
            assert.strictEqual(result.unsafeText, 'javascript:alert(1)');
            assert.strictEqual(result.unsafeLinkCount, 0);
            assert.deepStrictEqual(result.buttonMessages, [
                { command: 'openExternal', url: 'https://example.com/app' },
                { command: 'openExternal', url: 'https://portal.azure.com/' },
            ]);
        } finally {
            panel?.dispose();
            await rm(directory, { recursive: true, force: true });
        }
    });
});
