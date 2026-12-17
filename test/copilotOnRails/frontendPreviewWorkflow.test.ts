/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { resolveWorkspaceFrontendFolder } from '../../src/webviews/copilotOnRails/extension/openFrontendPreviewView';
import { TestApi } from '../../src/testApi';
import { getCachedTestApi } from '../utils/testApiAccess';

suite('Frontend preview workflow', function () {
    this.timeout(60_000);

    const sessionKey = 'azureResourceGroups.copilotOnRails.session';
    const foldersKey = 'azureResourceGroups.copilotOnRails.frontendFolders';
    const stateKeys = [sessionKey, foldersKey, 'copilotOnRails.projectId', 'copilotOnRails.diagnosticEvents'];
    const originals = new Map<string, unknown>();
    const descriptors: Array<{ target: object; name: string; descriptor: PropertyDescriptor | undefined }> = [];
    const panels: vscode.WebviewPanel[] = [];
    const disposedPanels = new Set<vscode.WebviewPanel>();
    const previewStates: unknown[] = [];
    const chatSubmissions: { mode: unknown; query: string }[] = [];
    const nextStepsListeners: Array<(message: unknown) => unknown> = [];
    let api: TestApi;
    let fixture: string;
    let workspaceRoot: vscode.Uri;
    let planFile: string;
    let wasSessionActive: boolean;
    let originalPendingStage: 0 | 1 | 2 | undefined;
    let failChat = false;
    let selectedFolder: vscode.Uri | undefined;

    function replace(target: object, name: string, value: unknown): void {
        descriptors.push({ target, name, descriptor: Object.getOwnPropertyDescriptor(target, name) });
        Object.defineProperty(target, name, { configurable: true, writable: true, value });
    }

    async function writePlan(status: string): Promise<void> {
        await fs.writeFile(planFile, `# Project Plan\n\n**Status**: ${status}\n`, 'utf8');
    }

    async function readPlan(): Promise<string> {
        return await fs.readFile(planFile, 'utf8');
    }

    /** Windows briefly locks a folder after its dev server is killed in teardown. */
    async function renameWithRetry(from: string, to: string): Promise<void> {
        for (let attempt = 0; ; attempt++) {
            try {
                return await fs.rename(from, to);
            } catch (error) {
                if (attempt >= 50 || !(error instanceof Error) || !('code' in error) || (error.code !== 'EBUSY' && error.code !== 'EPERM')) {
                    throw error;
                }
                await new Promise((resolve) => setTimeout(resolve, 200));
            }
        }
    }

    async function waitForPreview(): Promise<void> {
        for (let attempt = 0; attempt < 200; attempt++) {
            if (previewStates.some((message) => {
                if (!message || typeof message !== 'object' || !('state' in message)) {
                    return false;
                }
                const state = message.state;
                return !!state && typeof state === 'object' && 'status' in state && state.status === 'ready';
            })) {
                return;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.fail('Frontend preview did not start its fixture server');
    }

    suiteSetup(async function () {
        api = getCachedTestApi();
        const state = api.testing.workspaceState;
        wasSessionActive = api.testing.copilotSession.isActive();
        originalPendingStage = api.testing.copilotIntegration.getPendingStage();
        for (const key of stateKeys) {
            const value = state.get(key);
            originals.set(key, value === undefined ? undefined : structuredClone(value));
        }
        await api.testing.copilotSession.clear();

        fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'azres-preview-'));
        workspaceRoot = vscode.Uri.file(path.join(fixture, 'workspace'));
        const agentsRoot = path.join(workspaceRoot.fsPath, '.github', 'agents');
        const agentFolders = [
            'azure-debug-generate', 'azure-debug-plan', 'azure-project-plan',
            'azure-project-scaffold', 'azure-project-integrate', 'azure-deploy', 'shared-references',
        ];
        await Promise.all(agentFolders.map(async (folder) => await fs.mkdir(path.join(agentsRoot, folder), { recursive: true })));
        const extension = vscode.extensions.getExtension('ms-azuretools.vscode-azureresourcegroups');
        const version: unknown = extension?.packageJSON.version;
        if (typeof version !== 'string') {
            throw new Error('Could not read the running extension version');
        }
        await fs.writeFile(path.join(agentsRoot, '.version'), version, 'utf8');

        const azureFolder = path.join(workspaceRoot.fsPath, '.azure');
        await fs.mkdir(azureFolder, { recursive: true });
        planFile = path.join(azureFolder, 'project-plan.md');
        await writePlan('Awaiting Integration');
        const frontend = path.join(workspaceRoot.fsPath, 'services', 'web');
        await fs.mkdir(frontend, { recursive: true });
        await fs.writeFile(path.join(frontend, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.js' } }), 'utf8');
        await fs.writeFile(path.join(frontend, 'server.js'), [
            "const http = require('http');",
            "const server = http.createServer((_req, res) => res.end('fixture preview'));",
            "server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'));",
        ].join('\n'), 'utf8');

        const realExecuteCommand = vscode.commands.executeCommand.bind(vscode.commands);
        replace(vscode.commands, 'executeCommand', async (command: string, ...args: unknown[]) => {
            if (command === 'workbench.action.chat.open') {
                const options = args[0];
                if (options && typeof options === 'object' && 'query' in options && typeof options.query === 'string') {
                    chatSubmissions.push({ mode: 'mode' in options ? options.mode : undefined, query: options.query });
                }
                if (failChat) {
                    throw new Error('Simulated chat launch failure');
                }
                return undefined;
            }
            if (command === 'workbench.action.chat.newChat' || command === 'workbench.action.closePanel') {
                return undefined;
            }
            return await realExecuteCommand(command, ...args);
        });

        const realGetExtension = vscode.extensions.getExtension.bind(vscode.extensions);
        replace(vscode.extensions, 'getExtension', (id: string) => {
            if (id === 'GitHub.copilot-chat') {
                return { isActive: true, packageJSON: { version: 'test' } };
            }
            return realGetExtension(id);
        });

        replace(vscode.workspace, 'workspaceFolders', [{ uri: workspaceRoot, name: 'Preview fixture', index: 0 }]);
        const realFindFiles = vscode.workspace.findFiles.bind(vscode.workspace);
        replace(vscode.workspace, 'findFiles', async (...args: Parameters<typeof vscode.workspace.findFiles>) => {
            if (args[0] === '.azure/project-plan.md') {
                return [vscode.Uri.file(planFile)];
            }
            if (args[0] === '.azure/integration-plan.md') {
                return [];
            }
            return await realFindFiles(...args);
        });

        const realGetConfiguration = vscode.workspace.getConfiguration.bind(vscode.workspace);
        replace(vscode.workspace, 'getConfiguration', (...args: Parameters<typeof vscode.workspace.getConfiguration>) => {
            const config = realGetConfiguration(...args);
            if (args[0] !== 'chat' && args[0] !== 'chat.editor') {
                return config;
            }
            return new Proxy(config, {
                get(target, key, receiver) {
                    return key === 'update' ? async () => undefined : Reflect.get(target, key, receiver);
                },
            });
        });
        replace(vscode.window, 'showErrorMessage', async () => undefined);
        replace(vscode.window, 'showOpenDialog', async () => selectedFolder ? [selectedFolder] : undefined);

        const realCreateWebviewPanel = vscode.window.createWebviewPanel.bind(vscode.window);
        replace(vscode.window, 'createWebviewPanel', (...args: Parameters<typeof vscode.window.createWebviewPanel>) => {
            const panel = realCreateWebviewPanel(...args);
            panels.push(panel);
            panel.onDidDispose(() => disposedPanels.add(panel));
            if (args[0] === 'react-webview-scaffoldNextStepsView') {
                const realOnDidReceiveMessage = panel.webview.onDidReceiveMessage.bind(panel.webview);
                replace(panel.webview, 'onDidReceiveMessage', (listener: (message: unknown) => unknown, ...rest: unknown[]) => {
                    nextStepsListeners.push(listener);
                    return realOnDidReceiveMessage(listener, ...rest as []);
                });
            }
            if (args[0] === 'react-webview-frontendPreviewView') {
                const realPostMessage = panel.webview.postMessage.bind(panel.webview);
                replace(panel.webview, 'postMessage', async (message: unknown) => {
                    previewStates.push(message);
                    return await realPostMessage(message);
                });
            }
            return panel;
        });
    });

    setup(async function () {
        chatSubmissions.length = 0;
        nextStepsListeners.length = 0;
        previewStates.length = 0;
        disposedPanels.clear();
        failChat = false;
        selectedFolder = undefined;
        await api.testing.copilotSession.clear();
        await api.testing.workspaceState.update(foldersKey, undefined);
        await writePlan('Awaiting Integration');
    });

    teardown(function () {
        api.testing.copilotIntegration.closeProgress();
        for (const panel of panels.splice(0)) {
            panel.dispose();
        }
    });

    suiteTeardown(async function () {
        for (const { target, name, descriptor } of descriptors.reverse()) {
            if (descriptor) {
                Object.defineProperty(target, name, descriptor);
            } else {
                Reflect.deleteProperty(target, name);
            }
        }
        await api.testing.copilotSession.clear();
        for (const key of stateKeys) {
            await api.testing.workspaceState.update(key, originals.get(key));
        }
        if (wasSessionActive) {
            api.testing.copilotSession.markActive();
        }
        api.testing.copilotIntegration.restorePendingStage(originalPendingStage);
        await fs.rm(fixture, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
    });

    test('hands off to integration with the autopilot marker and allows a concurrent on-demand preview', async function () {
        const prompt = '[AUTOPILOT MODE] Integrate the scaffolded project.';
        assert.deepStrictEqual(await api.testing.copilotIntegration.start({ prompt }), {
            message: 'Started the project integrate agent.',
        });
        assert.deepStrictEqual(chatSubmissions, [{ mode: 'azure-project-integrate', query: prompt }]);
        assert.match(await readPlan(), /\*\*Status\*\*: Integrating/);
        const progressPanel = panels.find((panel) => panel.viewType === 'react-webview-loadingView');
        assert.ok(progressPanel);
        assert.ok(!panels.some((panel) => panel.viewType === 'react-webview-frontendPreviewView'));

        await vscode.commands.executeCommand('copilotOnRails.openFrontendPreviewView');
        await waitForPreview();
        assert.ok(panels.some((panel) => panel.viewType === 'react-webview-frontendPreviewView'));
        assert.ok(!disposedPanels.has(progressPanel), 'Opening preview must not close integration progress');
        assert.deepStrictEqual(api.testing.workspaceState.get(foldersKey), ['services/web']);
    });

    test('reports failed integration without advancing the project status', async function () {
        failChat = true;
        assert.deepStrictEqual(await api.testing.copilotIntegration.start({}), {
            message: 'Failed to start the project integrate agent.',
        });
        assert.match(await readPlan(), /\*\*Status\*\*: Awaiting Integration/);
        assert.strictEqual(api.testing.workspaceState.get(sessionKey), undefined);
    });

    test('does not overwrite a completed project status when integration starts', async function () {
        await writePlan('Integrated');
        await api.testing.copilotIntegration.start({});
        assert.match(await readPlan(), /\*\*Status\*\*: Integrated/);
    });

    test('resumes a legacy scaffold awaiting integration directly in the integration agent', async function () {
        await api.testing.workspaceState.update(sessionKey, { phase: 'scaffold', updatedAt: Date.now(), contextRefs: [] });
        await vscode.commands.executeCommand('copilotOnRails.resumeProjectWithCopilot');
        assert.strictEqual(chatSubmissions.length, 1);
        assert.strictEqual(chatSubmissions[0]?.mode, 'azure-project-integrate');
        assert.match(await readPlan(), /\*\*Status\*\*: Integrating/);
        assert.ok(!panels.some((panel) => panel.viewType === 'react-webview-frontendPreviewView'));
    });

    test('continues scaffolding when the saved scaffold is not awaiting integration', async function () {
        await writePlan('In Progress');
        await api.testing.workspaceState.update(sessionKey, { phase: 'scaffold', updatedAt: Date.now(), contextRefs: [] });
        await vscode.commands.executeCommand('copilotOnRails.resumeProjectWithCopilot');
        assert.strictEqual(chatSubmissions.length, 1);
        assert.strictEqual(chatSubmissions[0]?.mode, 'azure-project-scaffold');
        assert.match(await readPlan(), /\*\*Status\*\*: In Progress/);
    });

    test('offers the preview as a post-integration next step without closing the next steps', async function () {
        await vscode.commands.executeCommand('copilotOnRails.openScaffoldNextStepsView');
        const nextSteps = panels.find((panel) => panel.viewType === 'react-webview-scaffoldNextStepsView');
        assert.ok(nextSteps);
        assert.match(nextSteps.webview.html, /hasFrontend(?:"|%22)(?::|%3A)true/);
        assert.ok(!panels.some((panel) => panel.viewType === 'react-webview-frontendPreviewView'));

        for (const listener of nextStepsListeners) {
            listener({ command: 'scaffoldNextStepSelected', action: 'previewFrontend' });
        }
        await waitForPreview();
        assert.ok(!disposedPanels.has(nextSteps), 'Previewing must keep the next steps available');
        assert.deepStrictEqual(chatSubmissions, []);
    });

    test('hides the preview next step when no frontend can be discovered', async function () {
        const defaultFolder = path.join(workspaceRoot.fsPath, 'services', 'web');
        const hiddenDefault = path.join(workspaceRoot.fsPath, 'services', 'web-hidden');
        await renameWithRetry(defaultFolder, hiddenDefault);
        try {
            await vscode.commands.executeCommand('copilotOnRails.openScaffoldNextStepsView');
            const nextSteps = panels.find((panel) => panel.viewType === 'react-webview-scaffoldNextStepsView');
            assert.ok(nextSteps);
            assert.match(nextSteps.webview.html, /hasFrontend(?:"|%22)(?::|%3A)false/);
        } finally {
            await fs.rename(hiddenDefault, defaultFolder);
        }
    });

    test('confines preview folders and their manifests to the workspace', async function () {
        assert.strictEqual(resolveWorkspaceFrontendFolder(workspaceRoot, 'services/web').kind, 'found');
        assert.strictEqual(resolveWorkspaceFrontendFolder(workspaceRoot, '../outside').kind, 'unsafe');
        assert.strictEqual(resolveWorkspaceFrontendFolder(workspaceRoot, workspaceRoot.fsPath).kind, 'unsafe');
        assert.strictEqual(resolveWorkspaceFrontendFolder(workspaceRoot, 'missing').kind, 'missing');

        const outside = path.join(fixture, 'outside');
        await fs.mkdir(outside);
        await fs.writeFile(path.join(outside, 'package.json'), '{}', 'utf8');
        await fs.symlink(outside, path.join(workspaceRoot.fsPath, 'linked-outside'), 'junction');
        assert.strictEqual(resolveWorkspaceFrontendFolder(workspaceRoot, 'linked-outside').kind, 'unsafe');
    });

    test('lets the palette choose a nondefault frontend when none can be discovered', async function () {
        const defaultFolder = path.join(workspaceRoot.fsPath, 'services', 'web');
        const customFolder = path.join(workspaceRoot.fsPath, 'frontend');
        const hiddenDefault = path.join(workspaceRoot.fsPath, 'services', 'web-hidden');
        await renameWithRetry(defaultFolder, hiddenDefault);
        await fs.cp(hiddenDefault, customFolder, { recursive: true });
        selectedFolder = vscode.Uri.file(customFolder);
        try {
            await vscode.commands.executeCommand('copilotOnRails.openFrontendPreviewView');
            await waitForPreview();
            assert.deepStrictEqual(api.testing.workspaceState.get(foldersKey), ['frontend']);
        } finally {
            await fs.rename(hiddenDefault, defaultFolder);
        }
    });

    test('does not open a different project for an unsafe or missing explicit folder', async function () {
        await vscode.commands.executeCommand('copilotOnRails.openFrontendPreviewView', '../outside');
        await vscode.commands.executeCommand('copilotOnRails.openFrontendPreviewView', 'missing');
        assert.ok(!panels.some((panel) => panel.viewType === 'react-webview-frontendPreviewView'));
        assert.strictEqual(api.testing.workspaceState.get(foldersKey), undefined);
    });
});
