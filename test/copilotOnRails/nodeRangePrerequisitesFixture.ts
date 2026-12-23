/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * A Prerequisites table whose Version cells hold an `engines.node` disjunction, written both in the
 * table-safe `or` form and with GFM-escaped pipes. Shared by the Project Plan and Local Dev Plan parser tests.
 */
export const nodeRangePrerequisitesMarkdown = [
    '## 5. Prerequisites',
    '',
    '| Tool / Extension | Category | Service(s) | Installed | Version | Install |',
    '|---|---|---|---|---|---|',
    '| Node.js | Runtime | api | ❓ | 20.0.0 detected; package.json requires ^22.12.0 or ^24.0.0 | `brew install node` |',
    '| Node.js | Runtime | web | ❓ | 20.0.0 detected; package.json requires ^22.12.0 \\|\\| ^24.0.0 | `brew install node` |',
].join('\n');

export const expectedNodeRangeRows: string[][] = [
    ['Node.js', 'Runtime', 'api', '❓', '20.0.0 detected; package.json requires ^22.12.0 or ^24.0.0', '`brew install node`'],
    ['Node.js', 'Runtime', 'web', '❓', '20.0.0 detected; package.json requires ^22.12.0 || ^24.0.0', '`brew install node`'],
];
