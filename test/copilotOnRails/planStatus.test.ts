/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'mocha';
import { replaceProjectPlanStatus, setProjectPlanExecutionMode } from '../../src/webviews/copilotOnRails/extension/utils/planStatus';

suite('planStatus', () => {
    test('replaces only the canonical status metadata row', () => {
        const plan = [
            '# Project Plan',
            '**Status**: Planning',
            '',
            'A section mentioning Status: Planning must remain unchanged.',
        ].join('\n');

        assert.strictEqual(
            replaceProjectPlanStatus(plan, 'Approved'),
            plan.replace('**Status**: Planning', '**Status**: Approved'),
        );
    });

    test('preserves CRLF line endings and status spacing', () => {
        const plan = '# Project Plan\r\n**Status**:\tPlanning\r\n**Mode**: NEW\r\n';

        assert.strictEqual(
            replaceProjectPlanStatus(plan, 'Approved'),
            '# Project Plan\r\n**Status**:\tApproved\r\n**Mode**: NEW\r\n',
        );
    });

    test('rejects a plan without the canonical status row', () => {
        assert.strictEqual(replaceProjectPlanStatus('# Project Plan\nStatus: Planning', 'Approved'), undefined);
    });

    test('replaces every execution mode marker that agents read', () => {
        assert.strictEqual(
            setProjectPlanExecutionMode('---\nexecutionMode: auto\n---\n# Project Plan\n**Execution Mode**: auto\n**Execution Mode:** Auto\n', 'guided'),
            '---\nexecutionMode: guided\n---\n# Project Plan\n**Execution Mode**: guided\n**Execution Mode:** guided\n',
        );
    });

    test('adds a missing execution mode row next to the plan metadata', () => {
        for (const [plan, expected] of [
            ['# Plan\n**Status**: Planning\n**Mode**: NEW\nText', '# Plan\n**Status**: Planning\n**Mode**: NEW\n**Execution Mode**: guided\nText'],
            ['# Plan\r\n**Status**: Planning\r\nText', '# Plan\r\n**Status**: Planning\r\n**Execution Mode**: guided\r\nText'],
            ['# Plan\nText', '# Plan\n**Execution Mode**: guided\nText'],
            ['Text', '**Execution Mode**: guided\n\nText'],
        ]) {
            assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), expected);
        }
    });

    test('leaves unrelated execution mode text unchanged', () => {
        const plan = '**Execution Mode**: auto\nExecution mode: automatic scaling\n  executionMode: parallel\n';
        assert.strictEqual(
            setProjectPlanExecutionMode(plan, 'guided'),
            plan.replace('**Execution Mode**: auto', '**Execution Mode**: guided'),
        );
    });
});
