/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as vscode from 'vscode';
import { resourcesExtensionId } from '../src/constants';

suite('Azure Resources chat contributions', () => {
    test('does not contribute the retired participant or its entry points', () => {
        const extension = vscode.extensions.getExtension(resourcesExtensionId);
        assert.ok(extension);

        const contributes: unknown = extension.packageJSON.contributes;
        assert.ok(contributes && typeof contributes === 'object');
        assert.ok(!('chatParticipants' in contributes));
        assert.doesNotMatch(
            JSON.stringify(contributes),
            /enableChatStandIn|azureResourceGroups\.askAzure|azureResourceGroups\.askAgentAboutResource|ask-azure|@azure/,
        );
    });

    test('activation omits retired commands but preserves other chat entry points', async () => {
        const extension = vscode.extensions.getExtension(resourcesExtensionId);
        assert.ok(extension);
        await extension.activate();

        const commands = await vscode.commands.getCommands(true);
        for (const command of [
            'azureResourceGroups.askAzure',
            'azureResourceGroups.askAgentAboutResource',
            'azureResourcesGroups.installGitHubCopilotForAzureFromChat',
            'azureResourceGroups.updateChatStandInSetting',
        ]) {
            assert.ok(!commands.includes(command), `${command} should not be registered`);
        }
        for (const command of [
            'azureResourceGroups.askAgentAboutActivityLog',
            'azureResourceGroups.askAgentAboutActivityLogItem',
            'copilotOnRails.createProjectWithCopilot',
        ]) {
            assert.ok(commands.includes(command), `${command} should remain registered`);
        }
    });
});
