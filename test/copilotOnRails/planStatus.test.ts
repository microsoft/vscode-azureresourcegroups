/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { suite, test } from 'mocha';
import { replaceProjectPlanStatus, setProjectPlanExecutionMode, undoProjectPlanApproval } from '../../src/webviews/copilotOnRails/extension/utils/planStatus';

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

    test('replaces a front matter execution mode that ends in a YAML comment', () => {
        assert.strictEqual(
            setProjectPlanExecutionMode('---\r\nexecutionMode: auto # previous run\r\n---\r\n# Project Plan\r\n', 'guided'),
            '---\r\nexecutionMode: guided\r\n---\r\n# Project Plan\r\n',
        );
    });

    test('leaves unrelated execution mode text unchanged', () => {
        const plan = '**Execution Mode**: auto\nExecution mode: automatic scaling\nExecution mode: auto scaling # later\nExecution mode: auto#1\n  executionMode: parallel\n';
        assert.strictEqual(
            setProjectPlanExecutionMode(plan, 'guided'),
            plan.replace('**Execution Mode**: auto', '**Execution Mode**: guided'),
        );
    });

    test('undoes an approval without losing later edits', () => {
        for (const [before, edited, expected] of [
            // Row added by the approval, CRLF
            [
                '# Plan\r\n**Status**: Planning\r\nText\r\n',
                '# Plan\r\n**Status**: Approved\r\n**Execution Mode**: guided\r\nNew text\r\n',
                '# Plan\r\n**Status**: Planning\r\nNew text\r\n',
            ],
            // Several rows replaced by the approval
            [
                '---\r\nexecutionMode: auto # previous run\r\n---\r\n**Execution Mode**: auto\r\nText',
                '---\r\nexecutionMode: guided\r\n---\r\n**Execution Mode**: guided\r\nNew text',
                '---\r\nexecutionMode: auto # previous run\r\n---\r\n**Execution Mode**: auto\r\nNew text',
            ],
            // Values changed again after the approval
            [
                '**Status**: Planning\n**Execution Mode**: guided\nText',
                '**Status**: Integrated\n**Execution Mode**: auto\nText',
                '**Status**: Integrated\n**Execution Mode**: auto\nText',
            ],
        ]) {
            assert.strictEqual(undoProjectPlanApproval(edited, before, 'guided'), expected);
        }
    });
});
