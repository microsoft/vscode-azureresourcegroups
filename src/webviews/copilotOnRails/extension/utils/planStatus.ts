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
 * Matches the mode word of an `**Execution Mode**` row, which may be quoted or a list item, or of an
 * `executionMode` key. Longer words such as `auto-scale`, `auto_` and `auto.json` are prose. Capture
 * group 1 is everything before the word; group 2 is set only for a row.
 */
const EXECUTION_MODE_REGEX = /^(\s*(?:((?:(?:>|(?:[*+-]|\d+[.)])\s)\s*)*(?:\[[ x]\]\s+)?\*\*Execution\s*Mode(?:\*\*\s*[:=]|:\*\*))|["']?executionMode["']?\s*:)\s*["'`*_]*)(?:(?<=_)(?:autopilot|auto|guided)|(?:autopilot|auto|guided)(?!_))(?!_*[a-z\d\u2010-\u2015-]|\.\w|[/\\]\S)/i;

/** Replaces only the canonical status metadata value in plan markdown. */
export function replaceProjectPlanStatus(content: string, newStatus: string): string | undefined {
    if (!STATUS_LINE_REGEX.test(content)) {
        return undefined;
    }
    return content.replace(STATUS_LINE_REGEX, (_full, prefix: string) => `${prefix}${newStatus}`);
}

/**
 * Sets the mode word in every `**Execution Mode**` row and `executionMode` key of plan markdown, and
 * adds the row if none has a mode word. Never removes other text.
 */
export function setProjectPlanExecutionMode(content: string, mode: 'auto' | 'guided'): string {
    let hasRow = false;
    const lines = content.split('\n').map(line => line.replace(EXECUTION_MODE_REGEX, (_full, prefix: string, row?: string) => {
        hasRow ||= !!row;
        return `${prefix}${mode}`;
    }));
    if (hasRow) {
        return lines.join('\n');
    }

    // Insert the row next to the existing **Mode**/**Status** header lines;
    // otherwise after the first heading; otherwise at the top. Never insert it into front matter,
    // which can't contain a bold row: if one comes first, the opening `---` is only a rule.
    const blockEnd = lines.findIndex((line, i) => i > 0 && /^(?:(?:---|\.\.\.)\s*$|\*\*)/.test(line));
    const frontMatterEnd = /^\uFEFF?---\s*$/.test(lines[0]) && !lines[blockEnd]?.startsWith('**') ? blockEnd : -1;
    const row = `**Execution Mode**: ${mode}`;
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
