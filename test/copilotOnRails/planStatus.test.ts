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
            '1. **Execution Mode**: auto',
            '2) **Execution Mode**: _auto_',
            '- [ ] **Execution Mode**: auto',
            '3. [x] **Execution Mode**: auto',
            '- **Execution Mode**: auto.',
            '## 1. Project Overview',
            '**Execution Mode**: Auto (set by an earlier run)',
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
        expected[12] = '1. **Execution Mode**: guided';
        expected[13] = '2) **Execution Mode**: _guided_';
        expected[14] = '- [ ] **Execution Mode**: guided';
        expected[15] = '3. [x] **Execution Mode**: guided';
        expected[16] = '- **Execution Mode**: guided.';
        expected[18] = '**Execution Mode**: guided (set by an earlier run)';
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\n'), 'guided'), expected.join('\n'));
        assert.strictEqual(setProjectPlanExecutionMode(plan.join('\r\n'), 'guided'), expected.join('\r\n'));
    });

    test('keeps prose that starts with an execution mode label and adds the row', () => {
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
            '## 1. Project Overview\n**Execution Mode**: Choose between scheduled and manual imports.',
            '##\t1. Project Overview\n**Execution Mode**: Choose between scheduled and manual imports.',
        ]) {
            assert.strictEqual(
                setProjectPlanExecutionMode(`# Plan\n${prose}\n`, 'guided'),
                `# Plan\n**Execution Mode**: guided\n${prose}\n`,
            );
        }
    });

    test('updates plain and quoted front matter keys', () => {
        for (const key of ['executionMode', '"executionMode"', "'executionMode'"]) {
            assert.strictEqual(
                setProjectPlanExecutionMode(`---\n${key}: auto # previous run\n---\n`, 'guided'),
                `---\n${key}: guided # previous run\n---\n`,
            );
        }
    });

    test('replaces a front matter value on the lines below its key and nothing after it', () => {
        for (const [frontMatter, expected] of [
            ['executionMode: |-\n  auto\nowner: me', 'executionMode: guided\nowner: me'],
            ['executionMode: >\n  auto\n  run', 'executionMode: guided'],
            ['executionMode:\n  auto\n\nowner: me', 'executionMode: guided\n\nowner: me'],
            ['executionMode: # previous run\n  auto', 'executionMode: guided # previous run'],
            ['executionMode: auto\n  owner: me', 'executionMode: guided\n  owner: me'],
        ]) {
            const plan = `---\n${frontMatter}\n---\n  Indented text\n`;
            const updated = `---\n${expected}\n---\n  Indented text\n`;
            assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), updated);
            assert.strictEqual(setProjectPlanExecutionMode(plan.replace(/\n/g, '\r\n'), 'guided'), updated.replace(/\n/g, '\r\n'));
        }
    });

    test('updates rows between rules that are not front matter', () => {
        for (const marker of ['', '> ', '- ']) {
            const plan = `---\n${marker}**Status**: Planning\n${marker}**Execution Mode**: auto\n---\n# Plan\n`;
            assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), plan.replace('auto', 'guided'));
        }
    });

    test('changes only the value of indented front matter text and still adds the row', () => {
        for (const [frontMatter, expected] of [
            ['plan:\n  executionMode: auto # previous run', 'plan:\n  executionMode: guided # previous run'],
            ['notes: |-\n  executionMode: |-\n    auto', 'notes: |-\n  executionMode: |-\n    auto'],
            ['notes: |-\n  **Execution Mode**: auto', 'notes: |-\n  **Execution Mode**: guided'],
        ]) {
            const plan = `---\n${frontMatter}\n---\n# Plan\n`;
            const updated = `---\n${expected}\n---\n# Plan\n**Execution Mode**: guided\n`;
            assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), updated);
            assert.strictEqual(setProjectPlanExecutionMode(plan.replace(/\n/g, '\r\n'), 'guided'), updated.replace(/\n/g, '\r\n'));
        }
    });

    test('replaces a very long front matter value quickly', () => {
        const plan = `---\nexecutionMode: |-\n${'  auto\n'.repeat(200_000)}---\n`;
        const start = performance.now();
        assert.strictEqual(setProjectPlanExecutionMode(plan, 'guided'), '---\nexecutionMode: guided\n---\n');
        const elapsed = performance.now() - start;
        assert.ok(elapsed < 2000, `took ${elapsed} ms`);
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
