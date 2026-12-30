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
import { openPlanView } from '../../src/webviews/copilotOnRails/extension/openScaffoldPlanView';
import { parseScaffoldPlanMarkdown } from '../../src/webviews/copilotOnRails/views/utils/parseScaffoldPlanMarkdown';

const planWithStatus = '# Project Plan\n\n**Status**: Planning\n**Mode**: NEW\n\n## 1. Project Overview\n\nA project.\n';
const planWithoutStatus = planWithStatus.replace('**Status**: Planning\n', '');
const stalePlan = planWithStatus.replace('**Mode**: NEW\n', '**Mode**: NEW\n**Execution Mode**: auto\n');

suite('Copilot on Rails scaffold plan approval', () => {
    const fs = vscode.workspace.fs;
    const restores: (() => void)[] = [];
    let folder: vscode.Uri;
    let planUri: vscode.Uri;
    let failSetup: boolean;
    let failRestore: boolean;
    let failWrite: ((content: string) => boolean) | undefined;
    let beforeWrite: ((content: string) => Promise<void>) | undefined;
    let deliverEvent: (() => Promise<void>) | undefined;
    let acceptRequest: boolean;
    let onRequest: ((controller: ScaffoldPlanViewController) => Promise<void>) | undefined;
    let controller: ScaffoldPlanViewController;
    /** Each chat request with the plan content on disk when it was submitted. */
    let requests: { query: string; plan: string }[];
    let selfWrites: string[];
    let logs: string[];
    let statusWriteSucceeded: string | undefined;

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
        return Buffer.from(await fs.readFile(planUri)).toString('utf-8');
    }

    async function approve(plan: string, autopilot: boolean): Promise<boolean> {
        await fs.writeFile(planUri, Buffer.from(plan, 'utf-8'));
        controller = new ScaffoldPlanViewController(parseScaffoldPlanMarkdown(plan), planUri, (content) => selfWrites.push(content));
        const context = await createTestActionContext();
        try {
            return await controller['trySubmitPlanApproval'](context, autopilot);
        } finally {
            statusWriteSucceeded = context.telemetry.properties.statusWriteSucceeded;
            controller.panel.dispose();
        }
    }

    /** Lets a test send messages as the webview would and wait for the approval they start. */
    function interceptView(): { send: (message: unknown) => void; approval?: Promise<void> } {
        const listeners: ((message: unknown) => unknown)[] = [];
        const view: ReturnType<typeof interceptView> = { send: message => listeners.forEach(listener => listener(message)) };
        const createPanel = vscode.window.createWebviewPanel;
        override(vscode.window, 'createWebviewPanel', (...args: Parameters<typeof createPanel>) => {
            const panel = createPanel(...args);
            override(panel.webview, 'onDidReceiveMessage', (listener: (message: unknown) => unknown) => {
                listeners.push(listener);
                return new vscode.Disposable(() => undefined);
            });
            restores.push(() => panel.dispose());
            return panel;
        });
        const prototype = ScaffoldPlanViewController.prototype;
        const approvePlan = prototype['approvePlan'];
        override(prototype as unknown as { approvePlan: typeof approvePlan }, 'approvePlan', function (this: ScaffoldPlanViewController, autopilot: boolean) {
            return view.approval = approvePlan.call(this, autopilot);
        });
        return view;
    }

    setup(async () => {
        failSetup = false;
        failRestore = false;
        failWrite = undefined;
        beforeWrite = undefined;
        deliverEvent = undefined;
        onRequest = undefined;
        logs = [];
        acceptRequest = true;
        requests = [];
        selfWrites = [];
        folder = vscode.Uri.joinPath(vscode.Uri.file(os.tmpdir()), `scaffold-plan-approval-${randomUUID()}`);
        planUri = vscode.Uri.joinPath(folder, '.azure', 'project-plan.md');
        await fs.createDirectory(vscode.Uri.joinPath(folder, '.azure'));

        override(ext, 'context', {
            extensionPath: folder.fsPath,
            globalState: { ...memento(), setKeysForSync: () => undefined },
            workspaceState: memento(),
            subscriptions: [],
        });
        override(ext, 'outputChannel', { appendLog: (message: string) => logs.push(message) });
        override(vscode.workspace, 'fs', {
            readFile: (uri: vscode.Uri) => fs.readFile(uri),
            writeFile: async (uri: vscode.Uri, content: Uint8Array) => {
                await beforeWrite?.(Buffer.from(content).toString('utf-8'));
                if (failWrite?.(Buffer.from(content).toString('utf-8'))) {
                    await fs.writeFile(uri, content.slice(0, 40));
                    throw new Error('Could not write the plan');
                }
                await fs.writeFile(uri, content);
            },
        });
        // Without a folder, approval skips the agent file download and the request limit prompt.
        override(vscode.workspace, 'workspaceFolders', undefined);
        override(vscode.workspace, 'workspaceFile', vscode.Uri.joinPath(folder, 'test.code-workspace'));
        override(vscode.workspace, 'findFiles', async () => []);
        override(vscode.workspace, 'getConfiguration', () => ({
            get: () => undefined,
            inspect: (key: string) => ({ key }),
            update: async (key: string, value: unknown) => {
                if (key === 'autoApprove' && (value === true ? failSetup : failRestore)) {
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
            await onRequest?.(controller);
            return acceptRequest ? undefined : false;
        });
    });

    teardown(async () => {
        failRestore = false;
        try {
            await disableAutopilot();
        } finally {
            while (restores.length > 0) {
                restores.pop()?.();
            }
            await fs.delete(folder, { recursive: true });
        }
    });

    for (const [name, plan] of [['with', planWithStatus], ['without', planWithoutStatus]] as const) {
        test(`restores a plan ${name} a status row when Autopilot setup fails`, async () => {
            failSetup = true;
            await assert.rejects(approve(plan, true), /Could not update autoApprove/);
            assert.deepStrictEqual(requests, []);
            assert.strictEqual(await readPlan(), plan);
        });

        test(`restores a plan ${name} a status row when the Autopilot launch fails`, async () => {
            acceptRequest = false;
            assert.strictEqual(await approve(plan, true), false);
            assert.match(requests[0].plan, /^\*\*Execution Mode\*\*: auto$/m);
            assert.strictEqual(await readPlan(), plan);
        });
    }

    test('a failed launch restores the approved plan after the view switches to another one', async () => {
        const otherUri = vscode.Uri.joinPath(folder, 'other', '.azure', 'project-plan.md');
        const otherPlan = planWithStatus.replace('A project.', 'Another project.');
        await fs.writeFile(otherUri, Buffer.from(otherPlan, 'utf-8'));
        acceptRequest = false;
        onRequest = async (view) => view.updatePlanData(parseScaffoldPlanMarkdown(otherPlan), otherUri);
        assert.strictEqual(await approve(planWithStatus, true), false);
        assert.strictEqual(await readPlan(), planWithStatus);
        assert.strictEqual(Buffer.from(await fs.readFile(otherUri)).toString('utf-8'), otherPlan);
    });

    for (const reopened of [false, true]) {
        test(`ignores a second approval from ${reopened ? 'a reopened' : 'the same'} plan view while the first is in progress`, async () => {
            const openView = () => new ScaffoldPlanViewController(parseScaffoldPlanMarkdown(planWithStatus), planUri, (content) => selfWrites.push(content));
            let writesFromSecondApproval: number | undefined;
            acceptRequest = false;
            onRequest = async (view) => {
                const writesBefore = selfWrites.length;
                if (reopened) {
                    view.panel.dispose();
                    view = controller = openView();
                }
                await view['approvePlan'](false);
                writesFromSecondApproval = selfWrites.length - writesBefore;
            };
            await fs.writeFile(planUri, Buffer.from(planWithStatus, 'utf-8'));
            controller = openView();
            await controller['approvePlan'](true);
            controller.panel.dispose();
            assert.strictEqual(writesFromSecondApproval, 0);
            assert.strictEqual(await readPlan(), planWithStatus);
        });
    }

    test('approval waits for the color picks the view sent before it', async () => {
        const palettePlan = `${planWithStatus}\n| Token | Hex |\n|---|---|\n| Primary | #111111 |\n| Accent | #222222 |\n`;
        const view = interceptView();
        await fs.writeFile(planUri, Buffer.from(palettePlan, 'utf-8'));
        controller = new ScaffoldPlanViewController(parseScaffoldPlanMarkdown(palettePlan), planUri);
        beforeWrite = async (content) => {
            if (content.includes('**Status**: Planning')) {
                await new Promise(resolve => setTimeout(resolve, 150));
            }
        };
        acceptRequest = false;
        for (const message of [
            { command: 'persistPaletteColors', changes: [{ token: 'Primary', hex: '#aaaaaa' }] },
            { command: 'persistPaletteColors', changes: [{ token: 'Accent', hex: '#bbbbbb' }] },
            { command: 'approvePlan', autopilot: false },
        ]) {
            view.send(message);
        }
        await view.approval;

        const recolored = palettePlan.replace('#111111', '#aaaaaa').replace('#222222', '#bbbbbb');
        assert.strictEqual(
            requests[0].plan,
            recolored.replace('Planning', 'Approved').replace('**Mode**: NEW\n', '**Mode**: NEW\n**Execution Mode**: guided\n'),
        );
        assert.strictEqual(await readPlan(), recolored);
    });

    /**
     * Approves from the real plan view and returns each status it shows. File events arrive late: just
     * before the next write, or after the last one.
     */
    async function approveInOpenView(plan: string, colors?: object[]): Promise<string[]> {
        const view = interceptView();
        const reloads: (() => void)[] = [];
        override(vscode.workspace, 'createFileSystemWatcher', (pattern: vscode.RelativePattern) => ({
            onDidChange: (reload: () => void) => pattern.pattern === 'project-plan.md' && reloads.push(reload),
            onDidCreate: () => undefined,
            onDidDelete: () => undefined,
            dispose: () => undefined,
        }));
        const shownStatuses = [parseScaffoldPlanMarkdown(plan).status];
        const prototype = ScaffoldPlanViewController.prototype;
        const updatePlanData = prototype.updatePlanData;
        override(prototype, 'updatePlanData', function (this: ScaffoldPlanViewController, ...args: Parameters<typeof updatePlanData>) {
            shownStatuses.push(args[0].status);
            updatePlanData.apply(this, args);
        });
        await fs.writeFile(planUri, Buffer.from(plan, 'utf-8'));
        openPlanView(planUri);
        while (reloads.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 5));
        }

        deliverEvent = async () => {
            reloads.forEach(reload => reload());
            await new Promise(resolve => setTimeout(resolve, 50));
        };
        beforeWrite = deliverEvent;
        if (colors) {
            view.send({ command: 'persistPaletteColors', changes: colors });
        }
        view.send({ command: 'approvePlan', autopilot: false });
        await view.approval;
        await deliverEvent();
        return shownStatuses;
    }

    test('a failed launch leaves the plan view ready to approve again', async () => {
        acceptRequest = false;
        const shownStatuses = await approveInOpenView(planWithStatus);
        assert.ok(requests[0].plan.includes('**Status**: Approved'));
        assert.strictEqual(await readPlan(), planWithStatus);
        assert.strictEqual(shownStatuses.at(-1), 'Planning', shownStatuses.join(', '));
    });

    test('a failed launch leaves the plan view ready to approve again after the plan was edited meanwhile', async () => {
        acceptRequest = false;
        onRequest = async () => {
            await fs.writeFile(planUri, Buffer.from(`${await readPlan()}An edit.\n`, 'utf-8'));
            await deliverEvent?.();
        };
        const shownStatuses = await approveInOpenView(planWithStatus);
        assert.ok(shownStatuses.includes('Approved'), shownStatuses.join(', '));
        assert.strictEqual(await readPlan(), planWithStatus);
        assert.strictEqual(shownStatuses.at(-1), 'Planning', shownStatuses.join(', '));
    });

    for (const recolored of [false, true]) {
        test(`a write that fails partway leaves the plan view ready to approve again${recolored ? ' after a color pick' : ''}`, async () => {
            // The color pick announces the same text that the failed approval restores.
            const palettePlan = `${planWithStatus}\n| Token | Hex |\n|---|---|\n| Primary | #111111 |\n`;
            failWrite = (content) => content.includes('**Status**: Approved');
            const shownStatuses = await approveInOpenView(palettePlan, recolored ? [{ token: 'Primary', hex: '#aaaaaa' }] : undefined);
            assert.deepStrictEqual(requests, []);
            assert.ok(shownStatuses.includes('Approved'), shownStatuses.join(', '));
            assert.strictEqual(await readPlan(), recolored ? palettePlan.replace('#111111', '#aaaaaa') : palettePlan);
            assert.strictEqual(shownStatuses.at(-1), 'Planning', shownStatuses.join(', '));
        });
    }

    for (const [name, plan] of [['with', planWithStatus], ['without', planWithoutStatus]] as const) {
        test(`guided approval restores a plan ${name} a status row when the write fails partway`, async () => {
            failWrite = (content) => content !== plan;
            await assert.rejects(approve(plan, false), /Could not write the plan/);
            assert.deepStrictEqual(requests, []);
            assert.strictEqual(await readPlan(), plan);
            assert.strictEqual(statusWriteSucceeded, 'false');
        });

        test(`Autopilot approval launches with the full plan ${name} a status row when the write fails partway`, async () => {
            failWrite = (content) => content !== plan;
            assert.strictEqual(await approve(plan, true), true);
            assert.ok(requests[0].query.startsWith(AUTOPILOT_QUERY_MARKER));
            assert.strictEqual(requests[0].plan, plan);
        });

        test(`reports whether the status of a plan ${name} a status row was written`, async () => {
            assert.strictEqual(await approve(plan, false), true);
            assert.strictEqual(statusWriteSucceeded, String(plan === planWithStatus));
        });
    }

    test('reports the setup error when restoring the plan also fails', async () => {
        failSetup = true;
        failWrite = (content) => content === planWithStatus;
        await assert.rejects(approve(planWithStatus, true), /Could not update autoApprove/);
        assert.ok(logs.some(message => message.includes('approval cleanup failed: Could not write the plan')), logs.join('\n'));
    });

    test('reports the setup error when restoring permissions also fails', async () => {
        failSetup = true;
        failRestore = true;
        await assert.rejects(approve(planWithStatus, true), /Could not update autoApprove/);
        assert.ok(logs.some(message => message.includes('approval cleanup failed: Could not fully restore chat permissions')), logs.join('\n'));
        assert.strictEqual(await readPlan(), planWithStatus);
    });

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
