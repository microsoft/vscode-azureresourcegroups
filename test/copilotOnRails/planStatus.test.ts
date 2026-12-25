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

    test('updates every execution mode row but not a fenced app setting', () => {
        const plan = [
            '# Plan',
            '**Execution Mode**: auto',
            '    ```yaml',
            '    **Execution Mode:** Auto',
            '    executionMode: auto # app setting',
            '    ```',
            '> **Execution Mode**: auto',
            '* **Execution Mode**: auto',
            '  - **Execution Mode:** Auto',
            '+ **Execution Mode**: auto',
            '> **Execution Mode**: `Auto` (set by an earlier run)',
            '> **Execution Mode**: **auto**',
        ];
        const expected = [...plan];
        expected[1] = '**Execution Mode**: guided';
        expected[3] = '    **Execution Mode**: guided';
        expected[6] = '> **Execution Mode**: guided';
        expected[7] = '* **Execution Mode**: guided';
        expected[8] = '  - **Execution Mode:** guided';
        expected[9] = '+ **Execution Mode**: guided';
        expected[10] = '> **Execution Mode**: `guided` (set by an earlier run)';
        expected[11] = '> **Execution Mode**: **guided**';
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\n'), 'guided'), expected.join('\n'));
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\r\n'), 'guided'), expected.join('\r\n'));
    });

    test('keeps prose that starts with an execution mode label and adds the row', () => {
        for (const prose of [
            '- **Execution Mode**: Run imports in a separate worker.',
            '- **Execution Mode**: Auto-scale the import worker.',
            '- **Execution Mode**: Auto\u2011scale the import worker.',
            '***Execution Mode**: auto*',
        ]) {
            assert.strictEqual(
                setProjectPlanExecutionMode(`# Plan\n${prose}\n`, 'guided'),
                `# Plan\n**Execution Mode**: guided\n${prose}\n`,
            );
        }
    });

    test('updates plain, quoted and indented front matter keys', () => {
        for (const key of ['executionMode', '"executionMode"', "'executionMode'", '  executionMode']) {
            assert.strictEqual(
                setProjectPlanExecutionMode(`---\n${key}: auto # previous run\n---\n`, 'guided'),
                `---\n${key}: guided # previous run\n---\n`,
            );
        }
    });

    test('adds a missing execution mode row next to the plan metadata', () => {
        for (const [plan, expected] of [
            ['# Plan\n**Status**: Planning\n**Mode**: NEW\nText', '# Plan\n**Status**: Planning\n**Mode**: NEW\n**Execution Mode**: guided\nText'],
            ['# Plan\r\n**Status**: Planning\r\nText', '# Plan\r\n**Status**: Planning\r\n**Execution Mode**: guided\r\nText'],
            // CRLF without a final newline
            ['# Plan\r\n**Mode**: NEW', '# Plan\r\n**Mode**: NEW\r\n**Execution Mode**: guided'],
            ['# Plan\nText', '# Plan\n**Execution Mode**: guided\nText'],
            ['---\n# comment\n---\nText', '---\n# comment\n---\n**Execution Mode**: guided\n\nText'],
            ['Text', '**Execution Mode**: guided\n\nText'],
        ]) {
            assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), expected);
        }
    });
});
