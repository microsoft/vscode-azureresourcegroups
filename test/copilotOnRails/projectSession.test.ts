/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'mocha';
import { azureBuilderDeployAgent, azureDeployAgent } from '../../src/constants';
import { buildPhaseState, buildResumePrompt, phaseForAgent, resumeAgentFor, type CopilotSessionState } from '../../src/webviews/copilotOnRails/extension/projectSession';

function sessionState(phase: CopilotSessionState['phase'], agent?: string): CopilotSessionState {
    return {
        phase,
        updatedAt: Date.now(),
        contextRefs: ['.copilot-azure/sessions/active-session.json'],
        ...(agent ? { agent } : {}),
    };
}

suite('projectSession', () => {
    suite('Builder deploy agent', () => {
        test('a Builder launch records the Builder agent, and an Azure launch resumes azure-deploy', () => {
            const builderPhase = phaseForAgent(azureBuilderDeployAgent);
            assert.strictEqual(builderPhase, 'deploy');
            const builderState = buildPhaseState('deploy', azureBuilderDeployAgent, 'model-a');
            assert.strictEqual(builderState.agent, azureBuilderDeployAgent);
            assert.strictEqual(builderState.model, 'model-a');
            assert.ok(builderState.contextRefs.includes('builder.yaml'));
            assert.strictEqual(resumeAgentFor(builderState), azureBuilderDeployAgent);

            assert.strictEqual(phaseForAgent(azureDeployAgent), 'deploy');
            const azureState = buildPhaseState('deploy', azureDeployAgent, undefined);
            assert.strictEqual(azureState.agent, undefined);
            assert.strictEqual(resumeAgentFor(azureState), azureDeployAgent);
        });

        test('ignores a recorded agent that does not drive the recorded phase', () => {
            assert.strictEqual(resumeAgentFor(sessionState('debug', azureBuilderDeployAgent)), 'azure-debug-plan');
        });

        test('resumes Builder with approval-gated Builder instructions instead of App Onboard inventory', () => {
            const prompt = buildResumePrompt(sessionState('deploy', azureBuilderDeployAgent));

            assert.match(prompt, /App Service Builder/);
            assert.match(prompt, /builder\.yaml/);
            assert.match(prompt, /explicit approval/i);
            assert.doesNotMatch(prompt, /capture_deployment_inventory/);
        });
    });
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
    });
});