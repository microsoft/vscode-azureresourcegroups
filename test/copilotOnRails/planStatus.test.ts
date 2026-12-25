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

    test('updates the execution mode in front matter and the metadata row, but not in a fenced example', () => {
        const plan = [
            '---',
            'executionMode: auto # previous run',
            '---',
            '```yaml',
            'executionMode: auto # example',
            '**Execution Mode**: auto',
            '```',
            '# Project Plan',
            '**Execution Mode**: auto',
            'executionMode: auto',
        ];
        const expected = [...plan];
        expected[1] = 'executionMode: guided # previous run';
        expected[8] = '**Execution Mode**: guided';
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\n'), 'guided'), expected.join('\n'));
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\r\n'), 'guided'), expected.join('\r\n'));
    });

    test('updates every unfenced execution mode row and keeps its indentation', () => {
        assert.strictEqual(
            setProjectPlanExecutionMode('# Plan\n**Execution Mode**: auto\nText\n  **Execution Mode:** Auto\n', 'guided'),
            '# Plan\n**Execution Mode**: guided\nText\n  **Execution Mode**: guided\n',
        );
    });

    test('leaves an example in an indented fence unchanged', () => {
        const example = '- Example:\n\n    ```markdown\n    **Execution Mode**: auto\n    ```\n';
        assert.strictEqual(
            setProjectPlanExecutionMode(`${example}**Execution Mode**: auto\n`, 'guided'),
            `${example}**Execution Mode**: guided\n`,
        );
    });

    test('updates a quoted front matter key', () => {
        for (const key of ['"executionMode"', "'executionMode'"]) {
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
