/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as vscode from 'vscode';
import { settingUtils } from '../../src/utils/settingUtils';
import { disableAutopilot, DISABLE_AUTOPILOT_COMMAND, enableAutopilot, getAutopilotAgentHostConfiguration, registerAutopilot } from '../../src/webviews/copilotOnRails/extension/autopilot';

suite('Copilot on Rails autopilot', () => {
    test('sets Agent Host mode and approvals without discarding other defaults', () => {
        assert.deepStrictEqual(
            getAutopilotAgentHostConfiguration({
                mode: 'interactive',
                approvals: 'default',
                futureSetting: true,
            }),
            {
                mode: 'autopilot',
                approvals: 'allowAll',
                futureSetting: true,
            },
        );
    });

    suite('settings lifecycle', () => {
        const getConfiguration = vscode.workspace.getConfiguration;
        const findFiles = vscode.workspace.findFiles;
        const createStatusBarItem = vscode.window.createStatusBarItem;
        const updateWorkspaceSetting = settingUtils.updateWorkspaceSetting;
        const registerCommand = vscode.commands.registerCommand;
        const executeCommand = vscode.commands.executeCommand;
        const priorWorkspace = { mode: 'interactive', approvals: 'default' };
        const calls: string[] = [];
        let context: Parameters<typeof registerAutopilot>[0];
        let failure: string | undefined;
        let autoApprove: unknown;
        let permissions: unknown;
        let workspaceConfiguration: unknown;
        let workspaceWrites: number;
        let stop: (() => Promise<void>) | undefined;

        setup(() => {
            const memento = (): vscode.Memento => {
                const values = new Map<string, unknown>();
                return {
                    keys: () => [...values.keys()],
                    get: (key: string, defaultValue?: unknown) => values.has(key) ? values.get(key) : defaultValue,
                    update: async (key: string, value: unknown) => {
                        if (value === undefined) {
                            values.delete(key);
                        } else {
                            values.set(key, value);
                        }
                    },
                } as vscode.Memento;
            };
            context = { workspaceState: memento(), globalState: { ...memento(), setKeysForSync: () => undefined }, subscriptions: [] };
            failure = undefined;
            autoApprove = false;
            permissions = 'default';
            workspaceConfiguration = priorWorkspace;
            workspaceWrites = 0;
            stop = undefined;
            calls.length = 0;
            vscode.workspace.getConfiguration = (section) => ({
                get: () => section === 'chat' ? workspaceConfiguration : undefined,
                inspect: (key: string) => {
                    switch (section) {
                        case 'chat': return { key, workspaceValue: workspaceConfiguration };
                        case 'chat.permissions': return { key, globalValue: permissions };
                        case 'chat.tools.global': return { key, globalValue: autoApprove };
                    }
                    return undefined;
                },
                update: async (key: string, value: unknown, target: vscode.ConfigurationTarget) => {
                    switch (`${section}.${key}`) {
                        case 'chat.defaultConfiguration':
                            assert.strictEqual(target, vscode.ConfigurationTarget.Workspace);
                            workspaceConfiguration = value;
                            workspaceWrites++;
                            break;
                        case 'chat.permissions.default':
                            permissions = value;
                            break;
                        case 'chat.tools.global.autoApprove':
                            autoApprove = value;
                            break;
                    }
                    if (failure === key) {
                        failure = undefined;
                        throw new Error(`Could not update ${key}`);
                    }
                },
                has: () => false,
            }) as vscode.WorkspaceConfiguration;
            vscode.workspace.findFiles = async () => [];
            vscode.window.createStatusBarItem = (() => ({
                show: () => undefined, hide: () => undefined, dispose: () => undefined,
            })) as typeof vscode.window.createStatusBarItem;
            settingUtils.updateWorkspaceSetting = async () => undefined;
            vscode.commands.registerCommand = (id, command) => {
                if (id === DISABLE_AUTOPILOT_COMMAND) {
                    stop = command;
                }
                return new vscode.Disposable(() => undefined);
            };
            vscode.commands.executeCommand = (async (id: string) => {
                if (id === 'workbench.action.chat.newChat') {
                    assert.strictEqual(workspaceConfiguration, priorWorkspace);
                    assert.strictEqual(autoApprove, false);
                }
                calls.push(id);
                return undefined;
            }) as typeof vscode.commands.executeCommand;
            registerAutopilot(context);
        });

        teardown(async () => {
            try {
                await disableAutopilot();
            } finally {
                vscode.workspace.getConfiguration = getConfiguration;
                vscode.workspace.findFiles = findFiles;
                vscode.window.createStatusBarItem = createStatusBarItem;
                settingUtils.updateWorkspaceSetting = updateWorkspaceSetting;
                vscode.commands.registerCommand = registerCommand;
                vscode.commands.executeCommand = executeCommand;
            }
        });

        for (const key of ['defaultConfiguration', 'default', 'autoApprove']) {
            test(`restores permissions when the ${key} update fails`, async () => {
                failure = key;
                await assert.rejects(enableAutopilot(context), /Could not update/);
                assert.strictEqual(workspaceConfiguration, priorWorkspace);
                assert.strictEqual(permissions, 'default');
                assert.strictEqual(autoApprove, false);
                assert.deepStrictEqual(context.globalState.keys(), []);
            });
        }

        test('applies the workspace override and stops the chat only on explicit disable', async () => {
            await enableAutopilot(context);
            assert.deepStrictEqual(workspaceConfiguration, { mode: 'autopilot', approvals: 'allowAll' });
            await disableAutopilot();
            assert.strictEqual(workspaceConfiguration, priorWorkspace);
            assert.deepStrictEqual(calls, []);

            await enableAutopilot(context);
            assert.ok(stop);
            await stop();
            assert.deepStrictEqual(calls, [
                'workbench.action.chat.open',
                'workbench.action.chat.cancel',
                'workbench.action.chat.newChat',
            ]);
        });

        test('removes the temporary workspace setting if there was no override', async () => {
            workspaceConfiguration = undefined;
            await enableAutopilot(context);
            assert.deepStrictEqual(workspaceConfiguration, { mode: 'autopilot', approvals: 'allowAll' });
            await disableAutopilot();
            assert.strictEqual(workspaceConfiguration, undefined);
        });

        suite('run owned by another workspace', () => {
            const otherWorkspace = 'file:///other-workspace';

            /** Leaves global state as a run in another workspace would, with its settings still applied. */
            async function startOtherWorkspaceRun(deadline: number): Promise<void> {
                await context.globalState.update('copilotOnRails.autopilot.active', true);
                await context.globalState.update('copilotOnRails.autopilot.workspace', otherWorkspace);
                await context.globalState.update('copilotOnRails.autopilot.priorAutoApprove', false);
                await context.globalState.update('copilotOnRails.autopilot.priorPermissionLevel', 'default');
                await context.globalState.update('copilotOnRails.autopilot.deadline', deadline);
                await context.globalState.update('copilotOnRails.autopilot.setupComplete', true);
                autoApprove = true;
                permissions = 'autopilot';
            }

            /** Activates this window and waits for its startup restore. */
            async function activate(): Promise<void> {
                registerAutopilot(context);
                await disableAutopilot();
            }

            test('restores global permissions after a crash without touching this workspace', async () => {
                await startOtherWorkspaceRun(Date.now() - 1);
                await activate();
                assert.strictEqual(autoApprove, false);
                assert.strictEqual(permissions, 'default');
                assert.deepStrictEqual(context.globalState.keys(), []);
                assert.strictEqual(workspaceConfiguration, priorWorkspace);
                assert.strictEqual(workspaceWrites, 0);
            });

            test('restores its own workspace defaults when it reopens after another window ended its run', async () => {
                await context.workspaceState.update('copilotOnRails.autopilot.priorWorkspaceConfiguration', priorWorkspace);
                workspaceConfiguration = getAutopilotAgentHostConfiguration(priorWorkspace);
                await activate();
                assert.strictEqual(workspaceConfiguration, priorWorkspace);
                assert.deepStrictEqual(context.workspaceState.keys(), []);
                assert.strictEqual(autoApprove, false);
            });

            test('leaves a live run alone, then restores global permissions at its deadline', async () => {
                await startOtherWorkspaceRun(Date.now() + 200);
                await activate();
                assert.strictEqual(autoApprove, true);
                assert.strictEqual(permissions, 'autopilot');
                await assert.rejects(enableAutopilot(context), /already running in another workspace/);
                assert.strictEqual(autoApprove, true);

                const deadlinePassed = Date.now() + 2000;
                while (context.globalState.get('copilotOnRails.autopilot.active') !== undefined && Date.now() < deadlinePassed) {
                    await new Promise((resolve) => setTimeout(resolve, 50));
                }
                assert.strictEqual(autoApprove, false);
                assert.strictEqual(permissions, 'default');
                assert.deepStrictEqual(context.globalState.keys(), []);
                assert.strictEqual(workspaceWrites, 0);
            });
        });
    });
});
