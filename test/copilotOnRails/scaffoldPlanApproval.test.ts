/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createTestActionContext } from '@microsoft/vscode-azext-utils';
import assert from 'assert';
import { randomUUID } from 'crypto';
import * as os from 'os';
import * as vscode from 'vscode';
import { ext } from '../../src/extensionVariables';
import { settingUtils } from '../../src/utils/settingUtils';
import { AUTOPILOT_QUERY_MARKER, disableAutopilot } from '../../src/webviews/copilotOnRails/extension/autopilot';
import { ScaffoldPlanViewController } from '../../src/webviews/copilotOnRails/extension/controllers/ScaffoldPlanViewController';
import { parseScaffoldPlanMarkdown } from '../../src/webviews/copilotOnRails/views/utils/parseScaffoldPlanMarkdown';

const planWithStatus = '# Project Plan\n\n**Status**: Planning\n**Mode**: NEW\n\n## 1. Project Overview\n\nA project.\n';
const planWithoutStatus = planWithStatus.replace('**Status**: Planning\n', '');
const stalePlan = planWithStatus.replace('**Mode**: NEW\n', '**Mode**: NEW\n**Execution Mode**: auto\n');

suite('Copilot on Rails scaffold plan approval', () => {
    const restores: (() => void)[] = [];
    let folder: vscode.Uri;
    let planUri: vscode.Uri;
    let failSetup: boolean;
    let acceptRequest: boolean;
    /** Each chat request with the plan content on disk when it was submitted. */
    let requests: { query: string; plan: string }[];
    let selfWrites: string[];

    /** Overrides a property until teardown, including getters such as `workspaceFolders`. */
    function override<T extends object, K extends keyof T>(target: T, key: K, value: unknown): void {
        const original = Object.getOwnPropertyDescriptor(target, key);
        Object.defineProperty(target, key, { configurable: true, writable: true, value });
        restores.push(() => {
            if (original) {
                Object.defineProperty(target, key, original);
            } else {
                Reflect.deleteProperty(target, key);
            }
        });
    }

    function memento(): vscode.Memento {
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
    }

    async function readPlan(): Promise<string> {
        return Buffer.from(await vscode.workspace.fs.readFile(planUri)).toString('utf-8');
    }

    async function approve(plan: string, autopilot: boolean): Promise<boolean> {
        await vscode.workspace.fs.writeFile(planUri, Buffer.from(plan, 'utf-8'));
        const controller = new ScaffoldPlanViewController(parseScaffoldPlanMarkdown(plan), planUri, (content) => selfWrites.push(content));
        try {
            return await controller['trySubmitPlanApproval'](await createTestActionContext(), autopilot);
        } finally {
            controller.panel.dispose();
        }
    }

    setup(async () => {
        failSetup = false;
        acceptRequest = true;
        requests = [];
        selfWrites = [];
        folder = vscode.Uri.joinPath(vscode.Uri.file(os.tmpdir()), `scaffold-plan-approval-${randomUUID()}`);
        planUri = vscode.Uri.joinPath(folder, '.azure', 'project-plan.md');
        await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(folder, '.azure'));

        override(ext, 'context', {
            extensionPath: folder.fsPath,
            globalState: { ...memento(), setKeysForSync: () => undefined },
            workspaceState: memento(),
            subscriptions: [],
        });
        // Without a folder, approval skips the agent file download and the request limit prompt.
        override(vscode.workspace, 'workspaceFolders', undefined);
        override(vscode.workspace, 'findFiles', async () => []);
        override(vscode.workspace, 'getConfiguration', () => ({
            get: () => undefined,
            inspect: (key: string) => ({ key }),
            update: async (key: string, value: unknown) => {
                if (failSetup && key === 'autoApprove' && value === true) {
                    throw new Error('Could not update autoApprove');
                }
            },
            has: () => false,
        }));
        override(settingUtils, 'updateWorkspaceSetting', async () => undefined);
        override(vscode.window, 'createStatusBarItem', () => ({ show: () => undefined, hide: () => undefined, dispose: () => undefined }));
        override(vscode.window, 'showWarningMessage', async (_message: string, _options: vscode.MessageOptions, enable: string) => enable);
        override(vscode.window, 'showErrorMessage', async () => undefined);
        override(vscode.lm, 'selectChatModels', async () => []);
        override(vscode.commands, 'getCommands', async () => []);
        override(vscode.commands, 'executeCommand', async (_command: string, options?: { query?: string }) => {
            if (!options?.query) {
                return undefined;
            }
            requests.push({ query: options.query, plan: await readPlan() });
            return acceptRequest ? undefined : false;
        });
    });

    teardown(async () => {
        try {
            await disableAutopilot();
        } finally {
            while (restores.length > 0) {
                restores.pop()?.();
            }
            await vscode.workspace.fs.delete(folder, { recursive: true });
        }
    });

    for (const [name, plan] of [['with', planWithStatus], ['without', planWithoutStatus]] as const) {
        test(`restores a plan ${name} a status row when Autopilot setup fails`, async () => {
            failSetup = true;
            await assert.rejects(approve(plan, true), /Could not update autoApprove/);
            assert.deepStrictEqual(requests, []);
            assert.strictEqual(await readPlan(), plan);
            assert.strictEqual(selfWrites.at(-1), plan);
        });

        test(`restores a plan ${name} a status row when the Autopilot launch fails`, async () => {
            acceptRequest = false;
            assert.strictEqual(await approve(plan, true), false);
            assert.match(requests[0].plan, /^\*\*Execution Mode\*\*: auto$/m);
            assert.strictEqual(await readPlan(), plan);
            assert.strictEqual(selfWrites.at(-1), plan);
        });
    }

    test('guided approval replaces a leftover auto marker before the agent starts', async () => {
        assert.strictEqual(await approve(stalePlan, false), true);
        const expected = stalePlan.replace('Planning', 'Approved').replace('**Execution Mode**: auto', '**Execution Mode**: guided');
        assert.ok(requests.length > 0);
        assert.ok(!requests[0].query.includes(AUTOPILOT_QUERY_MARKER));
        assert.strictEqual(requests[0].plan, expected);
        assert.strictEqual(await readPlan(), expected);
        assert.strictEqual(selfWrites.at(-1), expected);
    });

    test('Autopilot approval still records auto', async () => {
        assert.strictEqual(await approve(planWithStatus, true), true);
        assert.ok(requests[0].query.startsWith(AUTOPILOT_QUERY_MARKER));
        assert.strictEqual(
            await readPlan(),
            planWithStatus.replace('Planning', 'Approved').replace('**Mode**: NEW\n', '**Mode**: NEW\n**Execution Mode**: auto\n'),
        );
    });
});
