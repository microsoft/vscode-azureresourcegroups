/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { UserCancelledError } from "@microsoft/vscode-azext-utils";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { ext } from "../../../extensionVariables";
import { INTEGRATION_PLAN_FILE_GLOB } from "../../../tree/project/projectPlanFiles";
import { CopilotOnRailsContext } from "../../../utils/copilotOnRails/CopilotOnRailsContext";
import { isJsonObject, readStringRecord } from "../shared/jsonUtils";
import { FrontendPreviewViewController } from "./controllers/FrontendPreviewViewController";

let controller: FrontendPreviewViewController | undefined;

/** Default location of the scaffolded frontend, relative to the workspace root. */
const DEFAULT_FRONTEND_FOLDER = 'services/web';

/**
 * Workspace-memento key holding the frontend folders we've successfully opened
 * the preview for, most-recently-opened first.
 */
const FRONTEND_FOLDERS_KEY = 'azureResourceGroups.copilotOnRails.frontendFolders';

/**
 * Open the optional frontend preview. Starts the frontend dev server and
 * renders it in an iframe without affecting the integration hand-off.
 *
 * @param frontendFolder Optional workspace-relative path to the frontend
 *                       project. When omitted, the most recently recorded folder
 *                       (see {@link FRONTEND_FOLDERS_KEY}) is used, falling back
 *                       to {@link DEFAULT_FRONTEND_FOLDER}.
 */
export async function openFrontendPreviewView(_context: CopilotOnRailsContext, frontendFolder?: string): Promise<void> {
    if (!vscode.workspace.isTrusted) {
        throw new Error(vscode.l10n.t('Trust this workspace before opening the frontend preview.'));
    }
    const folder = await resolveFrontendFolder(frontendFolder)
        ?? (frontendFolder?.trim() ? undefined : await selectFrontendFolder());
    if (!folder) {
        throw new Error(vscode.l10n.t('Could not find a frontend project with a package.json in this workspace.'));
    }
    if (controller) {
        controller.revealToForeground(vscode.ViewColumn.Active);
        return;
    }

    controller = new FrontendPreviewViewController(folder);
    controller.revealToForeground(vscode.ViewColumn.Active);
    controller.panel.onDidDispose(() => {
        controller = undefined;
    });
}

export function isFrontendPreviewViewOpen(): boolean {
    return controller !== undefined;
}

/** True when the preview can discover a frontend project without prompting for a folder. */
export async function hasDiscoverableFrontend(): Promise<boolean> {
    if (!vscode.workspace.isTrusted) {
        return false;
    }
    try {
        return await resolveFrontendFolder(undefined, false) !== undefined;
    } catch {
        return false;
    }
}

async function resolveFrontendFolder(frontendFolder: string | undefined, remember: boolean = true): Promise<vscode.Uri | undefined> {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!workspaceRoot) {
        return undefined;
    }

    if (workspaceRoot.scheme !== 'file' && !(workspaceRoot.scheme === 'vscode-remote' && vscode.env.remoteName)) {
        throw new Error(vscode.l10n.t('Frontend preview requires a workspace on the extension host file system.'));
    }

    const requestedFolder = frontendFolder?.trim();
    const candidates = requestedFolder
        ? [requestedFolder]
        : [...readFrontendFolders(), ...await frontendFoldersFromIntegrationPlan(workspaceRoot), DEFAULT_FRONTEND_FOLDER];

    for (const relative of candidates) {
        if (!relative) {
            continue;
        }
        const candidate = resolveWorkspaceFrontendFolder(workspaceRoot, relative);
        if (candidate.kind === 'unsafe') {
            if (relative === requestedFolder) {
                throw new Error(vscode.l10n.t('The frontend project must be inside the current workspace.'));
            }
            ext.outputChannel.warn(vscode.l10n.t('Ignored a frontend project path outside the current workspace.'));
        } else if (candidate.kind === 'found') {
            // Record the folder that actually resolved so a later resume (which
            // reopens the preview with no argument) finds it directly.
            if (remember) {
                await rememberFrontendFolder(relative);
            }
            return candidate.uri;
        }
    }

    return undefined;
}

async function selectFrontendFolder(): Promise<vscode.Uri | undefined> {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri;
    if (!workspaceRoot) {
        return undefined;
    }

    const selected = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        defaultUri: workspaceRoot,
        openLabel: vscode.l10n.t('Open Frontend Preview'),
        title: vscode.l10n.t('Select the frontend project folder'),
    });
    if (!selected?.[0]) {
        throw new UserCancelledError('selectFrontendFolder');
    }
    if (selected[0].scheme !== workspaceRoot.scheme || selected[0].authority !== workspaceRoot.authority) {
        throw new Error(vscode.l10n.t('The frontend project must be inside the current workspace.'));
    }

    const relative = path.relative(workspaceRoot.fsPath, selected[0].fsPath) || '.';
    const result = resolveWorkspaceFrontendFolder(workspaceRoot, relative);
    if (result.kind === 'found') {
        await rememberFrontendFolder(relative);
        return result.uri;
    }
    if (result.kind === 'unsafe') {
        throw new Error(vscode.l10n.t('The frontend project must be inside the current workspace.'));
    }
    return undefined;
}

/** The recorded frontend folders, most-recently-opened first. */
function readFrontendFolders(): string[] {
    return ext.context.workspaceState.get<string[]>(FRONTEND_FOLDERS_KEY) ?? [];
}

/** Records `relative` as the most-recently-opened frontend, de-duplicated. */
async function rememberFrontendFolder(relative: string): Promise<void> {
    const others = readFrontendFolders().filter((folder) => folder !== relative);
    await ext.context.workspaceState.update(FRONTEND_FOLDERS_KEY, [relative, ...others]);
}

async function frontendFoldersFromIntegrationPlan(workspaceRoot: vscode.Uri): Promise<string[]> {
    const [uri] = await vscode.workspace.findFiles(INTEGRATION_PLAN_FILE_GLOB, undefined, 1);
    if (!uri) {
        return [];
    }

    let text: string;
    try {
        text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf-8');
    } catch {
        return [];
    }

    // Match multi-segment relative paths (e.g. `services/web`, `apps/acme-portal`),
    // trimming any trailing slash. Single-segment tokens are ignored to avoid
    // matching prose words.
    const tokens = new Set<string>();
    for (const match of text.matchAll(/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+/g)) {
        tokens.add(match[0].replace(/\/+$/, ''));
    }

    return [...tokens].filter((relative) => {
        const candidate = resolveWorkspaceFrontendFolder(workspaceRoot, relative);
        if (candidate.kind === 'unsafe') {
            ext.outputChannel.warn(vscode.l10n.t('Ignored a frontend project path outside the current workspace.'));
        }
        return candidate.kind === 'found' && isFrontendProject(candidate.uri);
    });
}

type FrontendFolderResolution = { kind: 'found'; uri: vscode.Uri } | { kind: 'missing' | 'unsafe' };

/** Resolve a workspace-relative project and its package manifest without following links outside the workspace. */
export function resolveWorkspaceFrontendFolder(workspaceRoot: vscode.Uri, relative: string): FrontendFolderResolution {
    if (path.posix.isAbsolute(relative) || path.win32.isAbsolute(relative) || path.win32.parse(relative).root
        || relative.includes('\0') || relative.split(/[\\/]+/).includes('..')) {
        return { kind: 'unsafe' };
    }

    const candidate = vscode.Uri.joinPath(workspaceRoot, ...relative.split(/[\\/]+/));
    try {
        const root = fs.realpathSync(workspaceRoot.fsPath);
        const folder = fs.realpathSync(candidate.fsPath);
        if (!isWithinFolder(root, folder)) {
            return { kind: 'unsafe' };
        }
        const manifest = fs.realpathSync(path.join(folder, 'package.json'));
        if (!isWithinFolder(root, manifest)) {
            return { kind: 'unsafe' };
        }
        return fs.statSync(manifest).isFile() ? { kind: 'found', uri: candidate } : { kind: 'missing' };
    } catch (error) {
        if (error instanceof Error && 'code' in error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
            return { kind: 'missing' };
        }
        throw error;
    }
}

function isWithinFolder(root: string, target: string): boolean {
    const relative = path.relative(root, target);
    return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** Frontend framework dependencies used to tell a frontend folder from a backend one. */
const FRONTEND_FRAMEWORKS = ['react', 'vue', 'svelte', '@angular/core', 'next', 'solid-js', 'preact'];

/**
 * True when `dir` looks like a frontend project: it has a root `index.html` (the
 * Vite/SPA entry point) or a frontend framework in its `package.json`.
 */
function isFrontendProject(dir: vscode.Uri): boolean {
    if (fs.existsSync(vscode.Uri.joinPath(dir, 'index.html').fsPath)) {
        return true;
    }
    try {
        const parsed: unknown = JSON.parse(fs.readFileSync(vscode.Uri.joinPath(dir, 'package.json').fsPath, 'utf-8'));
        if (!isJsonObject(parsed)) {
            return false;
        }

        const dependencies = readStringRecord(parsed.dependencies) ?? {};
        const devDependencies = readStringRecord(parsed.devDependencies) ?? {};
        return FRONTEND_FRAMEWORKS.some((framework) =>
            Object.hasOwn(dependencies, framework) || Object.hasOwn(devDependencies, framework)
        );
    } catch {
        return false;
    }
}
