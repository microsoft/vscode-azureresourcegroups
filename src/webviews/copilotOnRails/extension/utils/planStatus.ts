/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';

/**
 * Matches the canonical `**Status**:` metadata row in a plan file. Anchored to a
 * line start (`m` flag) so an incidental "Status:" elsewhere in the document
 * can't be matched. Capture group 1 is the label + separator (preserved when
 * rewriting); group 2 is the raw value up to end of line.
 */
const STATUS_LINE_REGEX = /^(\*\*Status\*\*:[ \t]*)([^\r\n]*)/m;

/**
 * Matches an `**Execution Mode**` row, which may be quoted or a list item, up to the end of its
 * `auto` or `guided` value. Other values are prose, including longer words such as `auto-scale`,
 * `auto_` and `auto.json`. Capture group 1 is everything before the value.
 */
const EXECUTION_MODE_VALUE_REGEX = /^(\s*(?:(?:>|(?:[*+-]|\d+[.)])\s)\s*)*(?:\[[ x]\]\s+)?\*\*Execution\s*Mode(?:\*\*\s*[:=]|:\*\*)\s*["'`*_]*)(?:(?<=_)(?:auto|guided)|(?:auto|guided)(?!_))(?!_*[a-z\d\u2010-\u2015-]|\.\w|[/\\]\S)/i;

/** Replaces only the canonical status metadata value in plan markdown. */
export function replaceProjectPlanStatus(content: string, newStatus: string): string | undefined {
    if (!STATUS_LINE_REGEX.test(content)) {
        return undefined;
    }
    return content.replace(STATUS_LINE_REGEX, (_full, prefix: string) => `${prefix}${newStatus}`);
}

/**
 * Sets the execution mode that agents read from plan markdown: an `executionMode` front matter
 * key and every `**Execution Mode**` row. Adds the row when neither exists.
 */
export function setProjectPlanExecutionMode(content: string, mode: 'auto' | 'guided'): string {
    const lines = content.split('\n');
    let frontMatterEnd = /^\uFEFF?---\s*$/.test(lines[0]) ? lines.findIndex((line, i) => i > 0 && /^---\s*$/.test(line)) : -1;
    let found = false;
    for (let i = 1; i < frontMatterEnd; i++) {
        // An indented key may be nested or example text, so change only its value and still add the row.
        lines[i] = lines[i].replace(/^(\s+(?:executionMode|"executionMode"|'executionMode')[ \t]*:[ \t]*["']?)(?:auto|guided)(?=["']?\s*(?:#|$))/i, `$1${mode}`);

        const match = /^((?:executionMode|"executionMode"|'executionMode')[ \t]*:)(?:[ \t]*([^\s#]+)|(?=\s|$))/i.exec(lines[i]);
        if (!match) {
            continue;
        }
        found = true;
        const [full, key, value] = match;
        lines[i] = `${key} ${mode}${lines[i].slice(full.length)}`;
        // An empty or block (`|`, `>`) value continues on the indented lines below the key.
        let valueEnd = i + 1;
        while ((!value || /^[|>]/.test(value)) && valueEnd < frontMatterEnd && /^\s+\S/.test(lines[valueEnd])) {
            valueEnd++;
        }
        frontMatterEnd -= lines.splice(i + 1, valueEnd - i - 1).length;
    }

    // Front matter can't contain unindented bold rows, so these `---` lines are rules around plan text.
    if (lines.slice(1, Math.max(frontMatterEnd, 1)).some(line => /^(?:(?:[>*+-]|\d+[.)])\s*)?\*\*/.test(line))) {
        frontMatterEnd = -1;
    }

    const row = `**Execution Mode**: ${mode}`;
    let inHeader = true;
    for (let i = 0; i < lines.length; i++) {
        const inFrontMatter = i <= frontMatterEnd;
        inHeader &&= inFrontMatter || !/^##[ \t]/.test(lines[i]);
        // A plain row in the plan header is always metadata. Any other row may be prose.
        if (inHeader && !inFrontMatter) {
            lines[i] = lines[i].replace(/^(\s*)\*\*Execution\s*Mode(?:\*\*\s*[:=]|:\*\*)[^\r]*/i, `$1${row}`);
        }
        lines[i] = lines[i].replace(EXECUTION_MODE_VALUE_REGEX, (_full, prefix: string) => {
            found ||= !inFrontMatter;
            return `${prefix}${mode}`;
        });
    }
    if (found) {
        return lines.join('\n');
    }

    // Insert the row next to the existing **Mode**/**Status** header lines;
    // otherwise after the first heading; otherwise at the top.
    const lineEnd = content.includes('\r\n') ? '\r' : '';
    const headerAt = [/^\s*\*\*Mode\*\*\s*:/i, /^\s*\*\*Status\*\*\s*:/i, /^\s*# /]
        .map(pattern => lines.findIndex((line, i) => i > frontMatterEnd && pattern.test(line)))
        .find(i => i >= 0);
    const insertAt = (headerAt ?? frontMatterEnd) + 1;
    if (insertAt === lines.length) {
        lines[insertAt - 1] += lineEnd;
        lines.push(row);
    } else {
        lines.splice(insertAt, 0, `${row}${lineEnd}`, ...(headerAt === undefined ? [lineEnd] : []));
    }
    return lines.join('\n');
}

/**
 * Overwrites the status metadata row in one specific plan file. Returns the
 * original content when the status changed so callers can roll the write back.
 */
export async function writeProjectPlanStatusAtUri(uri: vscode.Uri, newStatus: string): Promise<string | undefined> {
    let content: string;
    try {
        content = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf-8');
    } catch {
        return undefined;
    }

    const updated = replaceProjectPlanStatus(content, newStatus);
    if (updated === undefined) {
        return undefined;
    }
    if (updated === content) {
        return content;
    }

    try {
        await vscode.workspace.fs.writeFile(uri, Buffer.from(updated, 'utf-8'));
        const persisted = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf-8');
        if (STATUS_LINE_REGEX.exec(persisted)?.[2]?.trim() !== newStatus) {
            return undefined;
        }
    } catch {
        return undefined;
    }
    return content;
}

/**
 * Overwrites the value of the `**Status**:` metadata row of the plan file matched
 * by `glob`, preserving the label. Used to make plan-state transitions that must
 * be immediate and reliable from extension code (e.g. flipping to `Integrating`
 * when the user approves the UI) rather than leaving them to a chat agent.
 * Returns `true` if the file was updated.
 */
export async function writeProjectPlanStatus(glob: string, newStatus: string): Promise<boolean> {
    const [uri] = await vscode.workspace.findFiles(glob, undefined, 1);
    if (!uri) {
        return false;
    }
    const previous = await writeProjectPlanStatusAtUri(uri, newStatus);
    return previous !== undefined && STATUS_LINE_REGEX.exec(previous)?.[2]?.trim() !== newStatus;
}

/**
 * Reads the first `Status:` value from the plan file matched by `glob`. Uses the
 * same regex as {@link writeProjectPlanStatus}, so reads and writes stay
 * symmetric. Returns the trimmed value, or `undefined` when no file or status
 * line is found.
 */
export async function readProjectPlanStatus(glob: string): Promise<string | undefined> {
    const [uri] = await vscode.workspace.findFiles(glob, undefined, 1);
    if (!uri) {
        return undefined;
    }

    let content: string;
    try {
        content = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf-8');
    } catch {
        return undefined;
    }

    return STATUS_LINE_REGEX.exec(content)?.[2]?.trim();
}
