/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createTestActionContext, IAzureQuickPickItem, IAzureUserInput, UserCancelledError } from '@microsoft/vscode-azext-utils';
import assert from 'assert';
import { startDeployment } from '../../src/chat/tools/copilotOnRails/startDeploymentTool';
import { isDeploymentTarget, pickDeploymentTarget, startDeploymentWithTargetChoice, type DeploymentTarget } from '../../src/commands/copilotOnRails/registerCopilotOnRailsCommands';
import { ensureRequiredCopilotOnRailsContext, type RequiredCopilotOnRailsContext } from '../../src/utils/copilotOnRails/CopilotOnRailsContext';

type ShowQuickPick = (items: IAzureQuickPickItem<DeploymentTarget>[]) => IAzureQuickPickItem<DeploymentTarget>;

async function contextWithQuickPick(showQuickPick: ShowQuickPick): Promise<{ context: RequiredCopilotOnRailsContext; offered: string[][] }> {
    const context = ensureRequiredCopilotOnRailsContext(await createTestActionContext());
    const offered: string[][] = [];
    context.ui = {
        showQuickPick: async (items: IAzureQuickPickItem<DeploymentTarget>[] | Promise<IAzureQuickPickItem<DeploymentTarget>[]>) => {
            const resolved = await items;
            offered.push(resolved.map(i => i.label));
            return showQuickPick(resolved);
        },
    } as unknown as IAzureUserInput;
    return { context, offered };
}

const cancel: ShowQuickPick = () => { throw new UserCancelledError('deploymentTarget'); };

suite('Deployment target choice', () => {
    for (const [index, target] of [[0, 'azure'], [1, 'appServiceBuilder']] as const) {
        test(`offers both deploy paths and returns ${target}`, async () => {
            const { context, offered } = await contextWithQuickPick(items => items[index]);

            assert.strictEqual(await pickDeploymentTarget(context), target);
            assert.deepStrictEqual(offered, [['Azure (full pipeline)', 'App Service Builder (preview)']]);
            assert.strictEqual(context.telemetry.properties.deploymentTarget, target);
        });
    }

    test('only accepts known targets from command arguments', () => {
        assert.ok(isDeploymentTarget('azure'));
        assert.ok(isDeploymentTarget('appServiceBuilder'));
        for (const value of [undefined, '', 'builder', 'Azure', { target: 'azure' }]) {
            assert.strictEqual(isDeploymentTarget(value), false);
        }
    });

    test('cancelling the command choice stops before launching an agent', async () => {
        const { context, offered } = await contextWithQuickPick(cancel);

        await assert.rejects(startDeploymentWithTargetChoice(context, 'deploy prompt'), UserCancelledError);
        assert.strictEqual(offered.length, 1);
    });

    test('ignores a tree node or other non-target argument and still asks', async () => {
        const { context, offered } = await contextWithQuickPick(cancel);

        await assert.rejects(startDeploymentWithTargetChoice(context, { id: 'node' }, { id: 'node' }), UserCancelledError);
        assert.strictEqual(offered.length, 1);
    });

    test('start_deployment reports a cancelled choice without starting an agent', async () => {
        const { context, offered } = await contextWithQuickPick(cancel);

        const result = await startDeployment(context, {});

        assert.strictEqual(offered.length, 1);
        assert.match(result.message, /no deployment was started/);
    });
});