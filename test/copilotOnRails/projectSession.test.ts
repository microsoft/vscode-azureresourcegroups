/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'mocha';
import { azureBuilderDeployAgent, azureDeployAgent } from '../../src/constants';
import { buildResumePrompt, resumeAgentFor, resumeAgentForState, type CopilotSessionState } from '../../src/webviews/copilotOnRails/extension/projectSession';

function sessionState(phase: CopilotSessionState['phase']): CopilotSessionState {
    return {
        phase,
        updatedAt: Date.now(),
        contextRefs: ['.copilot-azure/sessions/active-session.json'],
    };
}

suite('projectSession', () => {
    suite('buildResumePrompt', () => {
        test('requires a fresh inventory baseline before a resumed deployment provisions resources', () => {
            const prompt = buildResumePrompt(sessionState('deploy'));

            assert.match(prompt, /user confirms.*resume/i);
            assert.match(prompt, /capture_deployment_inventory/);
            assert.match(prompt, /phase: "baseline"/);
            assert.match(prompt, /before running any command that can provision resources/i);
            assert.match(prompt, /merge later capture results/i);
        });

        test('does not add deployment inventory instructions when resuming another phase', () => {
            const prompt = buildResumePrompt(sessionState('debug'));

            assert.doesNotMatch(prompt, /capture_deployment_inventory/);
            assert.doesNotMatch(prompt, /provision resources/i);
        });

        test('does not add App Onboard inventory instructions when resuming an App Service Builder deployment', () => {
            const prompt = buildResumePrompt({ ...sessionState('deploy'), agent: azureBuilderDeployAgent });

            assert.doesNotMatch(prompt, /capture_deployment_inventory/);
        });
    });

    suite('resumeAgentForState', () => {
        test('relaunches the App Service Builder agent when it drove the deploy phase', () => {
            assert.strictEqual(resumeAgentForState({ ...sessionState('deploy'), agent: azureBuilderDeployAgent }), azureBuilderDeployAgent);
        });

        test('falls back to the phase default for legacy or mismatched records', () => {
            assert.strictEqual(resumeAgentForState(sessionState('deploy')), azureDeployAgent);
            assert.strictEqual(resumeAgentForState({ ...sessionState('debug'), agent: azureBuilderDeployAgent }), resumeAgentFor('debug'));
            assert.strictEqual(resumeAgentForState({ ...sessionState('deploy'), agent: 'unknown-agent' }), azureDeployAgent);
        });
    });
});