/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as vscode from 'vscode';
import { DEBUG_PLAN_FILE_GLOB } from '../../src/tree/project/projectPlanFiles';
import { armDebugPlanImplementedWatcher, registerDebugPlanImplementedWatcher } from '../../src/webviews/copilotOnRails/extension/debugPlanImplementedWatcher';

function getEmptyState<T>(key: string): T | undefined;
function getEmptyState<T>(key: string, defaultValue: T): T;
function getEmptyState<T>(_key: string, defaultValue?: T): T | undefined {
    return defaultValue;
}

suite('Debug plan implemented watcher', () => {
    const folders: vscode.WorkspaceFolder[] = [
        { uri: vscode.Uri.file('/workspace/first'), name: 'first', index: 0 },
        { uri: vscode.Uri.parse('vscode-remote://ssh-remote+test/workspace/second'), name: 'second', index: 1 },
    ];
    let disposables: vscode.Disposable[];
    let context: Pick<vscode.ExtensionContext, 'workspaceState' | 'subscriptions'>;
    let plans: Map<string, string>;
    let statCalls: string[];
    let readCalls: string[];
    let searchCalls: number;
    let directoryCalls: number;
    let watcherCount: number;

    function replaceProperty(target: object, key: string, value: unknown): void {
        const original = Object.getOwnPropertyDescriptor(target, key);
        assert.ok(original);
        Object.defineProperty(target, key, { configurable: true, value });
        disposables.push({ dispose: () => Object.defineProperty(target, key, original) });
    }

    setup(() => {
        disposables = [];
        plans = new Map();
        statCalls = [];
        readCalls = [];
        searchCalls = 0;
        directoryCalls = 0;
        watcherCount = 0;
        context = {
            subscriptions: [],
            workspaceState: {
                keys: () => [],
                get: getEmptyState,
                update: async () => undefined,
            },
        };
        replaceProperty(vscode.workspace, 'workspaceFolders', folders);
        replaceProperty(vscode.workspace, 'findFiles', async () => {
            searchCalls++;
            return [];
        });
        const fs = vscode.workspace.fs;
        const isTestUri = (uri: vscode.Uri): boolean => folders.some(folder =>
            uri.toString() === folder.uri.toString() || uri.toString().startsWith(`${folder.uri.toString()}/`));
        replaceProperty(vscode.workspace, 'fs', {
            ...fs,
            readDirectory: async (uri: vscode.Uri) => {
                if (!isTestUri(uri)) {
                    return fs.readDirectory(uri);
                }
                directoryCalls++;
                return [];
            },
            stat: async (uri: vscode.Uri): Promise<vscode.FileStat> => {
                if (!isTestUri(uri)) {
                    return fs.stat(uri);
                }
                statCalls.push(uri.toString());
                if (!plans.has(uri.toString())) {
                    throw vscode.FileSystemError.FileNotFound(uri);
                }
                return { type: vscode.FileType.File, ctime: 0, mtime: 0, size: 0 };
            },
            readFile: async (uri: vscode.Uri): Promise<Uint8Array> => {
                if (!isTestUri(uri)) {
                    return fs.readFile(uri);
                }
                readCalls.push(uri.toString());
                const content = plans.get(uri.toString());
                if (content === undefined) {
                    throw vscode.FileSystemError.FileNotFound(uri);
                }
                return Buffer.from(content);
            },
        } satisfies typeof vscode.workspace.fs);
        replaceProperty(vscode.workspace, 'createFileSystemWatcher', (): vscode.FileSystemWatcher => {
            watcherCount++;
            const emitter = new vscode.EventEmitter<vscode.Uri>();
            return {
                ignoreCreateEvents: false,
                ignoreChangeEvents: false,
                ignoreDeleteEvents: false,
                onDidCreate: emitter.event,
                onDidChange: emitter.event,
                onDidDelete: emitter.event,
                dispose: () => emitter.dispose(),
            };
        });
    });

    teardown(() => {
        for (const disposable of [...context.subscriptions, ...disposables.reverse()]) {
            disposable.dispose();
        }
    });

    async function registerAndSettle(): Promise<void> {
        registerDebugPlanImplementedWatcher(context);
        // All file operations are resolved promises; drain startup reconciliation before asserting.
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.strictEqual(searchCalls, 0, 'Startup must not invoke the recursive search service');
        assert.strictEqual(directoryCalls, 0, 'A fixed artifact path must not enumerate directories');
    }

    test('checks only the exact path in each root when no plan exists', async () => {
        await registerAndSettle();

        assert.deepStrictEqual(statCalls, folders.map(folder => vscode.Uri.joinPath(folder.uri, DEBUG_PLAN_FILE_GLOB).toString()));
        assert.deepStrictEqual(readCalls, []);
        assert.strictEqual(watcherCount, 0);
    });

    test('does no filesystem work without workspace folders', async () => {
        replaceProperty(vscode.workspace, 'workspaceFolders', undefined);
        await registerAndSettle();

        assert.deepStrictEqual(statCalls, []);
        assert.strictEqual(watcherCount, 0);
    });

    test('resumes an approved plan from a later remote workspace root', async () => {
        const uri = vscode.Uri.joinPath(folders[1].uri, DEBUG_PLAN_FILE_GLOB);
        plans.set(uri.toString(), '# Local Development Plan\n> **Status**: Approved\n');
        await registerAndSettle();

        assert.deepStrictEqual(readCalls, [uri.toString()]);
        assert.strictEqual(watcherCount, 1);

        await armDebugPlanImplementedWatcher();
        assert.strictEqual(searchCalls, 0, 'Approval must also avoid the recursive search service');
        assert.deepStrictEqual(readCalls, [uri.toString(), uri.toString()]);
        assert.strictEqual(watcherCount, 1, 'Rearming must reuse the existing watcher');
    });

    test('does not arm a watcher for an unapproved plan', async () => {
        const uri = vscode.Uri.joinPath(folders[0].uri, DEBUG_PLAN_FILE_GLOB);
        plans.set(uri.toString(), '# Local Development Plan\n> **Status**: Planning\n');
        await registerAndSettle();

        assert.deepStrictEqual(readCalls, [uri.toString()]);
        assert.strictEqual(watcherCount, 0);
    });
});
