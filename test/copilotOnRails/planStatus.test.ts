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

    test('updates the mode word in every execution mode row and key', () => {
        const plan = [
            '# Plan',
            '**Execution Mode**: auto',
            '    ```yaml',
            '    **Execution Mode:** Auto',
            '    executionMode: auto # previous run',
            '    ```',
            '> **Execution Mode**: auto',
            '* **Execution Mode**: auto',
            '  - **Execution Mode:** Auto',
            '+ **Execution Mode**: auto',
            '> **Execution Mode**: `Auto` (set by an earlier run)',
            '> **Execution Mode**: **auto**',
            '1. **Execution Mode**: auto',
            '2) **Execution Mode**: _auto_',
            '- [ ] **Execution Mode**: auto',
            '3. [x] **Execution Mode**: auto',
            '- **Execution Mode**: auto.',
            '## 1. Project Overview',
            '**Execution Mode**: Auto (set by an earlier run)',
            '**Execution Mode**: autopilot',
        ];
        const expected = [...plan];
        expected[1] = '**Execution Mode**: guided';
        expected[3] = '    **Execution Mode:** guided';
        expected[4] = '    executionMode: guided # previous run';
        expected[6] = '> **Execution Mode**: guided';
        expected[7] = '* **Execution Mode**: guided';
        expected[8] = '  - **Execution Mode:** guided';
        expected[9] = '+ **Execution Mode**: guided';
        expected[10] = '> **Execution Mode**: `guided` (set by an earlier run)';
        expected[11] = '> **Execution Mode**: **guided**';
        expected[12] = '1. **Execution Mode**: guided';
        expected[13] = '2) **Execution Mode**: _guided_';
        expected[14] = '- [ ] **Execution Mode**: guided';
        expected[15] = '3. [x] **Execution Mode**: guided';
        expected[16] = '- **Execution Mode**: guided.';
        expected[18] = '**Execution Mode**: guided (set by an earlier run)';
        expected[19] = '**Execution Mode**: guided';
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\n'), 'guided'), expected.join('\n'));
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\r\n'), 'guided'), expected.join('\r\n'));
    });

    test('keeps text without a mode word and adds the row', () => {
        for (const prose of [
            '- **Execution Mode**: Run imports in a separate worker.',
            '- **Execution Mode**: Auto-scale the import worker.',
            '- **Execution Mode**: Auto\u2011scale the import worker.',
            '***Execution Mode**: auto*',
            '- **Execution Mode**: auto_',
            '1. **Execution Mode**: Run imports in a separate worker.',
            '1. **Execution Mode**: `auto.json` defines the import worker.',
            '1. **Execution Mode**: `auto/imports.json` defines the import worker.',
            '1. **Execution Mode**: `auto/.env` configures the import worker.',
            '1. **Execution Mode**: auto/`imports` contains the import worker.',
            '**Execution Mode**: `auto/` contains the import worker.',
            '**Execution Mode**:',
            'executionMode: auto-scale',
            'executionMode: |-\n  auto',
            '{ executionMode: auto, owner: me }',
            '## 1. Project Overview\n**Execution Mode**: Choose between scheduled and manual imports.',
        ]) {
            assert.strictEqual(
                setProjectPlanExecutionMode(`# Plan\n${prose}\n`, 'guided'),
                `# Plan\n**Execution Mode**: guided\n${prose}\n`,
            );
        }
    });

    for (const end of ['---', '...']) {
        test(`updates execution mode keys and adds the row after front matter closed with ${end}`, () => {
            for (const key of ['executionMode', '"executionMode"', "'executionMode'", 'plan:\n  executionMode']) {
                const plan = `---\n${key}: auto # previous run\n${end}\n# Plan\n`;
                const updated = `---\n${key}: guided # previous run\n${end}\n# Plan\n**Execution Mode**: guided\n`;
                assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), updated);
                assert.strictEqual(setProjectPlanExecutionMode(plan.replace(/\n/g, '\r\n'), 'guided'), updated.replace(/\n/g, '\r\n'));
            }
        });
    }

    test('keeps a sentence below an empty execution mode key between two rules', () => {
        const plan = '---\nexecutionMode:\n  Choose between scheduled and manual imports.\n---\n# Plan\n';
        assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), `${plan}**Execution Mode**: guided\n`);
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
            // Rules around the metadata, not front matter
            ['---\n**Status**: Planning\n**Mode**: NEW\n---\n# Plan', '---\n**Status**: Planning\n**Mode**: NEW\n**Execution Mode**: guided\n---\n# Plan'],
        ]) {
            assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), expected);
        }
    });
});
