/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import * as vscode from 'vscode';
import { APP_ONBOARD_ACTIVE_SESSION_FILE_GLOB } from '../../src/tree/project/projectPlanFiles';

suite('Deployment result selection', () => {
    let testDirectory: string;
    let folders: vscode.WorkspaceFolder[];
    let disposables: vscode.Disposable[];
    let searchCalls: number;
    let newestResult: vscode.Uri;
    let activeResult: vscode.Uri;
    let pointer: vscode.Uri;

    function replaceProperty(target: object, key: string, value: unknown): void {
        const original = Object.getOwnPropertyDescriptor(target, key);
        assert.ok(original);
        Object.defineProperty(target, key, { configurable: true, value });
        disposables.push({ dispose: () => Object.defineProperty(target, key, original) });
    }

    setup(async () => {
        disposables = [];
        searchCalls = 0;
        testDirectory = await mkdtemp(join(tmpdir(), 'deploy-result-selection-'));
        folders = ['first', 'second'].map((name, index) => ({
            uri: vscode.Uri.file(join(testDirectory, name)), name, index,
        }));
        newestResult = await writeResult(folders[0], '.azure/deploy-result.json', 'newest', 2000);
        activeResult = await writeResult(folders[1], '.copilot-azure/sessions/active/deploy-result.json', 'active', 1000);
        pointer = vscode.Uri.joinPath(folders[1].uri, APP_ONBOARD_ACTIVE_SESSION_FILE_GLOB);

        const originalFindFiles = vscode.workspace.findFiles;
        const findFiles: typeof vscode.workspace.findFiles = async (include, exclude, maxResults, token) => {
            if (include === APP_ONBOARD_ACTIVE_SESSION_FILE_GLOB) {
                searchCalls++;
                return [];
            }
            return originalFindFiles(include, exclude, maxResults, token);
        };
        replaceProperty(vscode.workspace, 'workspaceFolders', folders);
        replaceProperty(vscode.workspace, 'findFiles', findFiles);
    });

    teardown(async () => {
        try {
            await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        } finally {
            for (const disposable of disposables.reverse()) {
                disposable.dispose();
            }
            await rm(testDirectory, { recursive: true, force: true });
        }
    });

    async function writeResult(folder: vscode.WorkspaceFolder, path: string, sessionId: string, mtime: number): Promise<vscode.Uri> {
        const uri = vscode.Uri.joinPath(folder.uri, path);
        await mkdir(dirname(uri.fsPath), { recursive: true });
        // No subscription means these synthetic results cannot trigger Azure inventory requests.
        await writeFile(uri.fsPath, JSON.stringify({ sessionId, status: 'succeeded' }));
        await utimes(uri.fsPath, new Date(mtime), new Date(mtime));
        return uri;
    }

    async function openResults(): Promise<vscode.Uri | undefined> {
        const selected = await vscode.commands.executeCommand<vscode.Uri>('copilotOnRails.openDeployResultView');
        assert.strictEqual(searchCalls, 0, 'Selecting the active deployment must not invoke workspace search');
        return selected;
    }

    test('selects the active session in a later root instead of a newer result without searching', async () => {
        await writeFile(pointer.fsPath, JSON.stringify({ activeSessionId: 'active' }));

        assert.strictEqual((await openResults())?.toString(), activeResult.toString());
    });

    test('preserves newest-result fallback for missing, malformed and stale pointers without searching', async () => {
        assert.strictEqual((await openResults())?.toString(), newestResult.toString());

        await writeFile(pointer.fsPath, '{"activeSessionId":');
        assert.strictEqual((await openResults())?.toString(), newestResult.toString());

        await writeFile(pointer.fsPath, JSON.stringify({ activeSessionId: 'removed-session' }));
        assert.strictEqual((await openResults())?.toString(), newestResult.toString());
    });
});
