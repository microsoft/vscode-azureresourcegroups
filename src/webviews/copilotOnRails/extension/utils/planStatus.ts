/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { ProjectPlanStatus } from '../../views/utils/projectPlanStatus';

/**
 * Matches the canonical `**Status**:` metadata row in a plan file. Anchored to a
 * line start (`m` flag) so an incidental "Status:" elsewhere in the document
 * can't be matched. Capture group 1 is the label + separator (preserved when
 * rewriting); group 2 is the raw value up to end of line.
 */
const STATUS_LINE_REGEX = /^(\*\*Status\*\*:[ \t]*)([^\r\n]*)/m;

/** Replaces only the canonical status metadata value in plan markdown. */
export function replaceProjectPlanStatus(content: string, newStatus: string): string | undefined {
    if (!STATUS_LINE_REGEX.test(content)) {
        return undefined;
    }
    return content.replace(STATUS_LINE_REGEX, (_full, prefix: string) => `${prefix}${newStatus}`);
}

/**
 * Matches the execution mode markers that agents read from a project plan: the
 * `**Execution Mode**:` row, or a plain `executionMode: auto` line such as front matter,
 * which may end in a YAML comment.
 */
const EXECUTION_MODE_LINE_REGEX = /^([ \t]*(?:\*\*Execution[ \t]*Mode(?:\*\*[ \t]*[:=]|:\*\*)|Execution[ \t]*Mode[ \t]*[:=](?=[ \t]*["']?(?:auto|guided)["']?[ \t]*(?:[ \t]#.*)?$)))[^\r\n]*/gim;

/** Sets every execution mode marker in plan markdown, or adds the metadata row when there is none. */
export function setProjectPlanExecutionMode(content: string, mode: 'auto' | 'guided'): string {
    if (content.search(EXECUTION_MODE_LINE_REGEX) >= 0) {
        return content.replace(EXECUTION_MODE_LINE_REGEX, (_full, label: string) => `${label} ${mode}`);
    }

    // Insert the row next to the existing **Mode**/**Status** header lines;
    // otherwise after the first heading; otherwise at the top.
    const lines = content.split('\n');
    const lineEnd = content.includes('\r\n') ? '\r' : '';
    const row = `**Execution Mode**: ${mode}${lineEnd}`;
    let insertAt = lines.findIndex(l => /^\*\*Mode\*\*\s*:/i.test(l.trim()));
    if (insertAt < 0) {
        insertAt = lines.findIndex(l => /^\*\*Status\*\*\s*:/i.test(l.trim()));
    }
    if (insertAt < 0) {
        insertAt = lines.findIndex(l => l.trim().startsWith('# '));
    }
    if (insertAt < 0) {
        lines.unshift(row, lineEnd);
    } else {
        lines.splice(insertAt + 1, 0, row);
    }
    return lines.join('\n');
}

/**
 * Undoes the status and execution mode changes that approving `before` made, keeping any
 * other edits saved to the plan since. Values changed again after the approval are left alone.
 */
export function undoProjectPlanApproval(current: string, before: string, mode: 'auto' | 'guided'): string {
    const approved = setProjectPlanExecutionMode(replaceProjectPlanStatus(before, ProjectPlanStatus.approved) ?? before, mode);
    if (current === approved) {
        return before;
    }

    let content = current;
    const previousStatus = STATUS_LINE_REGEX.exec(before)?.[2];
    if (previousStatus !== undefined && STATUS_LINE_REGEX.exec(current)?.[2].trim() === ProjectPlanStatus.approved) {
        content = replaceProjectPlanStatus(current, previousStatus) ?? current;
    }

    const previousModeRows: string[] = before.match(EXECUTION_MODE_LINE_REGEX) ?? [];
    let modeRowIndex = 0;
    return content.split('\n').flatMap(line => {
        if (line.search(EXECUTION_MODE_LINE_REGEX) < 0) {
            return [line];
        }
        const previousRow = previousModeRows[modeRowIndex++];
        if (line !== setProjectPlanExecutionMode(line, mode)) {
            return [line];
        }
        if (previousModeRows.length === 0) {
            return [];
        }
        return [previousRow === undefined ? line : line.replace(EXECUTION_MODE_LINE_REGEX, () => previousRow)];
    }).join('\n');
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
