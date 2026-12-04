/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AzExtFsExtra, callWithTelemetryAndErrorHandling, type IActionContext } from "@microsoft/vscode-azext-utils";
import * as vscode from "vscode";
import { ext } from "../../../extensionVariables";
import { createProjectPlanFileWatcher, DEBUG_PLAN_FILE_GLOB } from "../../../tree/project/projectPlanFiles";
import { CopilotOnRailsContext } from "../../../utils/copilotOnRails/CopilotOnRailsContext";
import { callWithDiagnosticsAndTelemetryHandling, corId, setCorProp } from "../../../utils/copilotOnRails/telemetryUtils";
import { settingUtils } from "../../../utils/settingUtils";
import { getDebugPlanStatus, LocalDebugPlanStatus, parseLocalDebugPlanMarkdown } from "../views/utils/parseLocalDebugPlanMarkdown";
import { isApprovedOrLater } from "../views/utils/projectPlanStatus";
import { armDebugPlanImplementedWatcher } from "./debugPlanImplementedWatcher";
import { ensureCopilotHarnessOn } from "./harnessSettings";

/**
 * Autopilot mode for the create-project workflow.
 * It temporarily enables global chat tool auto-approve and restores it later.
 * It also raises workspace chat request budget for long unattended runs, and forces the
 * experimental "Copilot Harness" chat settings on at Workspace scope for the run.
 */

const AUTO_APPROVE_SECTION = 'chat.tools.global';
const AUTO_APPROVE_KEY = 'autoApprove';

const MAX_REQUESTS_SECTION = 'chat.agent';
const MAX_REQUESTS_KEY = 'maxRequests';

/** Workspace request budget used for scaffolding runs. */
export const WORKSPACE_MAX_REQUESTS = 9999;
const PERMISSIONS_SECTION = 'chat.permissions';
const PERMISSIONS_KEY = 'default';
const AGENT_HOST_CONFIGURATION_SECTION = 'chat';
const AGENT_HOST_CONFIGURATION_KEY = 'defaultConfiguration';

/**
 * Maximum wall-clock duration an autopilot run may keep global auto-approve on.
 * After this elapses the setting is restored even if the chain never completed,
 * so a failed/stalled/abandoned run can't leave auto-approve on forever.
 */
const MAX_RUN_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours

/** Delay before retrying a restore that failed, so auto-approve isn't left on. */
const RESTORE_RETRY_MS = 60 * 1000;

/** Marker embedded in the chat query so agents can detect an autopilot run. */
export const AUTOPILOT_QUERY_MARKER = '[AUTOPILOT MODE]';

/** globalState keys used to survive window reloads mid-run. */
const STATE_ACTIVE = 'copilotOnRails.autopilot.active';
const STATE_PRIOR_VALUE = 'copilotOnRails.autopilot.priorAutoApprove';
const STATE_PRIOR_PERMISSION_LEVEL = 'copilotOnRails.autopilot.priorPermissionLevel';
const STATE_AUTOPILOT_WORKSPACE = 'copilotOnRails.autopilot.workspace';
const STATE_PRIOR_WORKSPACE_CONFIGURATION = 'copilotOnRails.autopilot.priorWorkspaceConfiguration';
const STATE_SETUP_COMPLETE = 'copilotOnRails.autopilot.setupComplete';
const LEGACY_PRIOR_GLOBAL_CONFIGURATION = 'copilotOnRails.autopilot.priorAgentHostConfiguration';
/** Epoch ms after which an active run is considered stale and auto-restored. */
const STATE_DEADLINE = 'copilotOnRails.autopilot.deadline';
/** Set once per run to ensure the debug-plan approval telemetry has been recorded */
const STATE_DEBUG_APPROVAL_RECORDED = 'copilotOnRails.autopilot.debugPlanApprovalRecorded';

/** Command id used by the status-bar item to turn autopilot off. */
export const DISABLE_AUTOPILOT_COMMAND = 'azureResourceGroups.disableAutopilot';

let statusBarItem: vscode.StatusBarItem | undefined;
let completionWatcher: vscode.FileSystemWatcher | undefined;
let safetyTimer: ReturnType<typeof setTimeout> | undefined;
type AutopilotContext = Pick<vscode.ExtensionContext, 'globalState' | 'workspaceState' | 'subscriptions'>;
let extensionContext: AutopilotContext | undefined;
let pendingTransition = Promise.resolve();
/** In-process copy of the persisted {@link STATE_DEBUG_APPROVAL_RECORDED} flag, so overlapping create/change watcher events can't each record the approval before the persisted write completes. */
let debugPlanApprovalRecorded = false;

export function isAutopilotActive(): boolean {
    return ownsAutopilotRun(ext.context) && isLiveRun(ext.context);
}

function getAutopilotWorkspace(): string | undefined {
    return (vscode.workspace.workspaceFile ?? vscode.workspace.workspaceFolders?.[0]?.uri)?.toString();
}

function ownsAutopilotRun(context: AutopilotContext): boolean {
    const owner = context.globalState.get<string>(STATE_AUTOPILOT_WORKSPACE);
    return owner === undefined || owner === getAutopilotWorkspace();
}

/** Keeps a timer, click, or repeated enable from interrupting an in-progress settings update. */
function runAutopilotTransition(action: () => Promise<void>): Promise<void> {
    const result = pendingTransition.then(action);
    pendingTransition = result.catch(() => undefined);
    return result;
}

function getAutoApproveValue(): unknown {
    // We only ever write at the Global target, so the global value is what we
    // need to preserve and restore.
    return settingUtils.getGlobalSetting<unknown>(AUTO_APPROVE_KEY, AUTO_APPROVE_SECTION);
}

async function setAutoApproveValue(value: unknown): Promise<void> {
    await settingUtils.updateGlobalSetting(AUTO_APPROVE_KEY, value, AUTO_APPROVE_SECTION);
}

/** Gets the effective `chat.agent.maxRequests` value. */
export function getEffectiveMaxRequests(): number | undefined {
    return settingUtils.getWorkspaceSetting<number>(MAX_REQUESTS_KEY, undefined, MAX_REQUESTS_SECTION);
}

/**
 * Raises workspace `chat.agent.maxRequests` to {@link WORKSPACE_MAX_REQUESTS}
 * when possible. The value is intentionally left in workspace settings.
 */
export async function raiseWorkspaceMaxRequests(): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
        return;
    }
    const current = getEffectiveMaxRequests();
    if (typeof current === 'number' && current >= WORKSPACE_MAX_REQUESTS) {
        return;
    }
    try {
        await settingUtils.updateWorkspaceSetting(MAX_REQUESTS_KEY, WORKSPACE_MAX_REQUESTS, folder.uri.fsPath, MAX_REQUESTS_SECTION, vscode.ConfigurationTarget.Workspace);
    } catch {
        // Best effort: this setting may not exist on older VS Code versions.
    }
}

function getPermissionLevelValue(): unknown {
    const config = vscode.workspace.getConfiguration(PERMISSIONS_SECTION);
    const inspected = config.inspect(PERMISSIONS_KEY);
    return inspected?.globalValue;
}

async function setPermissionLevelValue(value: unknown): Promise<void> {
    const config = vscode.workspace.getConfiguration(PERMISSIONS_SECTION);
    await config.update(PERMISSIONS_KEY, value, vscode.ConfigurationTarget.Global);
}

function getAgentHostConfiguration(): vscode.WorkspaceConfiguration | undefined {
    const config = vscode.workspace.getConfiguration(AGENT_HOST_CONFIGURATION_SECTION);
    return config.inspect(AGENT_HOST_CONFIGURATION_KEY) ? config : undefined;
}

export function getAutopilotAgentHostConfiguration(value: unknown): Record<string, unknown> {
    const configuration = typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {};
    return {
        ...configuration,
        mode: 'autopilot',
        approvals: 'allowAll',
    };
}

function showStatusBarItem(): void {
    if (!statusBarItem) {
        statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
        statusBarItem.command = DISABLE_AUTOPILOT_COMMAND;
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        extensionContext?.subscriptions.push(statusBarItem);
    }
    statusBarItem.text = `$(rocket) ${vscode.l10n.t('Autopilot ON')}`;
    statusBarItem.tooltip = vscode.l10n.t('Autopilot is auto-approving all chat tool actions. Click to stop the run and turn off Autopilot.');
    statusBarItem.show();
}

function hideStatusBarItem(): void {
    statusBarItem?.hide();
}

function disposeCompletionWatcher(): void {
    completionWatcher?.dispose();
    completionWatcher = undefined;
}

function clearSafetyTimer(): void {
    if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = undefined;
    }
}

/** (Re)schedules the safety timeout that restores auto-approve at `deadline`. */
function scheduleSafetyTimer(deadline: number): void {
    clearSafetyTimer();
    const ms = Math.max(0, deadline - Date.now());
    safetyTimer = setTimeout(() => { void disableAutopilot().catch(reportAutopilotCleanupError); }, ms);
}

function reportAutopilotCleanupError(): void {
    void vscode.window.showWarningMessage(vscode.l10n.t('Could not fully restore chat permissions. Check your chat settings before continuing.'));
}

/** Arms the user-facing run aids: status bar, completion watcher, safety timeout. */
function armAutopilot(deadline: number): void {
    debugPlanApprovalRecorded = extensionContext?.workspaceState.get<boolean>(STATE_DEBUG_APPROVAL_RECORDED) === true;
    showStatusBarItem();
    registerDebugCompletionWatcher();
    scheduleSafetyTimer(deadline);
}

/** Returns true when the debug plan file content indicates the chain is finished. */
function registerDebugCompletionWatcher(): void {
    disposeCompletionWatcher();
    completionWatcher = createProjectPlanFileWatcher(DEBUG_PLAN_FILE_GLOB);
    const check = async (uri: vscode.Uri): Promise<void> => {
        let content: string;
        try {
            content = await AzExtFsExtra.readFile(uri);
        } catch {
            return;
        }
        await checkDebugPlanCompletion(content);
    };
    completionWatcher.onDidCreate((uri) => void check(uri));
    completionWatcher.onDidChange((uri) => void check(uri));

    // `createFileSystemWatcher` only reports changes made after it arms, so any milestone the plan
    // already reached before this point would never fire an event and be silently missed. Eagerly reconcile
    // against the current file state.
    void checkCurrentDebugPlanState();
}

/** Reacts to the current debug plan content: records the auto-approval milestone and/or ends the run. */
async function checkDebugPlanCompletion(content: string): Promise<void> {
    if (!debugPlanApprovalRecorded && isApprovedOrLater(parseLocalDebugPlanMarkdown(content).status)) {
        await recordAutopilotDebugPlanApproval();
    }

    if (getDebugPlanStatus(content)?.toLowerCase() === LocalDebugPlanStatus.Implemented) {
        await disableAutopilot();
    }
}

/** Reads the current debug plan (if any) and reconciles it, so milestones reached before arming aren't lost. */
async function checkCurrentDebugPlanState(): Promise<void> {
    const [uri] = await vscode.workspace.findFiles(DEBUG_PLAN_FILE_GLOB, undefined, 1);
    if (!uri) {
        return;
    }
    let content: string;
    try {
        content = await AzExtFsExtra.readFile(uri);
    } catch {
        return;
    }
    await checkDebugPlanCompletion(content);
}

/**
 * Records the "submit debug plan approval" telemetry action on the autopilot path.
 * In autopilot the plan is auto-approved, so the manual approval UI action in the
 * local plan view never fires. This ensures the same event fires in autopilot mode.
 */
async function recordAutopilotDebugPlanApproval(): Promise<void> {
    const context = extensionContext;
    if (!context || !isAutopilotActive() || debugPlanApprovalRecorded) {
        return;
    }

    debugPlanApprovalRecorded = true;

    try {
        await armDebugPlanImplementedWatcher();

        await callWithTelemetryAndErrorHandling(corId('submitDebugPlanApproval'), async (actionContext: IActionContext) => {
            actionContext.errorHandling.suppressDisplay = true;
            await callWithDiagnosticsAndTelemetryHandling(actionContext, { type: 'extensionAction', name: 'submitDebugPlanApproval' }, (corContext: CopilotOnRailsContext) => {
                setCorProp(corContext, 'approvalOutcome', 'submitted');
                return Promise.resolve();
            });
        });

        await context.workspaceState.update(STATE_DEBUG_APPROVAL_RECORDED, true);
    } catch (error) {
        debugPlanApprovalRecorded = false;
        throw error;
    }
}

/**
 * Enables autopilot: records the user's current global auto-approve value, turns
 * the setting on globally, raises the workspace request limit, and arms the
 * status-bar item and completion watcher.
 */
export function enableAutopilot(context: AutopilotContext): Promise<void> {
    return runAutopilotTransition(async () => {
        extensionContext = context;
        if (ownsAutopilotRun(context) && isLiveRun(context)) {
            return;
        }
        // Ends an expired run from any workspace and restores this workspace's defaults from an earlier run.
        await restoreAutopilot();
        if (!ownsAutopilotRun(context)) {
            throw new Error(vscode.l10n.t('Autopilot is already running in another workspace.'));
        }

        const workspace = getAutopilotWorkspace();
        const config = workspace ? getAgentHostConfiguration() : undefined;
        if (!workspace) {
            throw new Error(vscode.l10n.t('Open a workspace before enabling Autopilot.'));
        }

        await context.workspaceState.update(
            STATE_PRIOR_WORKSPACE_CONFIGURATION,
            config ? config.inspect(AGENT_HOST_CONFIGURATION_KEY)?.workspaceValue ?? null : undefined,
        );
        await context.globalState.update(STATE_PRIOR_VALUE, getAutoApproveValue() ?? null);
        await context.globalState.update(STATE_PRIOR_PERMISSION_LEVEL, getPermissionLevelValue() ?? null);
        await context.workspaceState.update(STATE_DEBUG_APPROVAL_RECORDED, undefined);
        const deadline = Date.now() + MAX_RUN_DURATION_MS;
        await context.globalState.update(STATE_DEADLINE, deadline);
        await context.globalState.update(STATE_SETUP_COMPLETE, false);
        await context.globalState.update(STATE_AUTOPILOT_WORKSPACE, workspace);
        try {
            await context.globalState.update(STATE_ACTIVE, true);
            scheduleSafetyTimer(deadline);
            await ensureCopilotHarnessOn();
            await raiseWorkspaceMaxRequests();
            if (config) {
                await config.update(
                    AGENT_HOST_CONFIGURATION_KEY,
                    getAutopilotAgentHostConfiguration(config.get(AGENT_HOST_CONFIGURATION_KEY)),
                    vscode.ConfigurationTarget.Workspace,
                );
            }
            await setPermissionLevelValue('autopilot');
            await setAutoApproveValue(true);
            await context.globalState.update(STATE_SETUP_COMPLETE, true);
            armAutopilot(deadline);
        } catch (error) {
            await restoreAutopilot().catch(reportAutopilotCleanupError);
            throw error;
        }
    });
}

/**
 * Restores the global auto-approve setting to the value captured when autopilot
 * was enabled, and tears down the status-bar item and completion watcher.
 */
export function disableAutopilot(): Promise<void> {
    return runAutopilotTransition(restoreAutopilot);
}

/**
 * Restores what this window is responsible for, split by setting scope:
 * - Global settings and run state: restored by the owner workspace, or by any window once the run's deadline has passed,
 *   so a crashed run can't leave global auto-approve on until its workspace reopens.
 * - This workspace's Agent Host defaults: restored whenever this window doesn't own a live run,
 *   so the owner restores them when it reopens even if another window already ended the run.
 * While another workspace's run is live, its global settings are left alone and a timer restores them at its deadline.
 */
async function restoreAutopilot(): Promise<void> {
    const context = extensionContext;
    if (!context) {
        hideStatusBarItem();
        disposeCompletionWatcher();
        return;
    }

    const ownsRun = ownsAutopilotRun(context);
    const hasRun = context.globalState.get<boolean>(STATE_ACTIVE) === true
        || context.globalState.get<string>(STATE_AUTOPILOT_WORKSPACE) !== undefined;
    const endsRun = hasRun && (ownsRun || isRunExpired(context));

    // ---- Restore settings ----
    if (endsRun) {
        await context.globalState.update(STATE_SETUP_COMPLETE, false);
    }
    const restores = [
        ...(endsRun ? getGlobalRestores(context) : []),
        ...getWorkspaceRestores(context),
    ];
    // A failed restore must not prevent the remaining permission settings from being restored.
    let restoreFailed = false;
    for (const restore of restores) {
        try {
            await restore();
        } catch {
            restoreFailed = true;
        }
    }
    if (restoreFailed) {
        if (ownsRun) {
            showStatusBarItem();
        }
        scheduleSafetyTimer(Date.now() + RESTORE_RETRY_MS);
        throw new Error(vscode.l10n.t('Could not fully restore chat permissions.'));
    }

    // ---- Clear run state ----
    if (endsRun) {
        await context.globalState.update(STATE_ACTIVE, undefined);
        await context.globalState.update(STATE_AUTOPILOT_WORKSPACE, undefined);
        await context.globalState.update(STATE_PRIOR_VALUE, undefined);
        await context.globalState.update(STATE_PRIOR_PERMISSION_LEVEL, undefined);
        await context.globalState.update(LEGACY_PRIOR_GLOBAL_CONFIGURATION, undefined);
        await context.globalState.update(STATE_DEADLINE, undefined);
        await context.globalState.update(STATE_SETUP_COMPLETE, undefined);
    }
    await context.workspaceState.update(STATE_PRIOR_WORKSPACE_CONFIGURATION, undefined);
    await context.workspaceState.update(STATE_DEBUG_APPROVAL_RECORDED, undefined);

    debugPlanApprovalRecorded = false;

    clearSafetyTimer();
    hideStatusBarItem();
    disposeCompletionWatcher();

    // ---- Watch another workspace's live run ----
    // Its window may close or crash before the deadline, so this window restores the global settings then.
    if (!endsRun && context.globalState.get<boolean>(STATE_ACTIVE) === true) {
        scheduleSafetyTimer(context.globalState.get<number>(STATE_DEADLINE) ?? 0);
    }
}

function isRunExpired(context: AutopilotContext): boolean {
    return Date.now() >= (context.globalState.get<number>(STATE_DEADLINE) ?? 0);
}

/** Restores the Global-scope settings captured when the run started. Returns none if the run never changed them. */
function getGlobalRestores(context: AutopilotContext): (() => Thenable<void>)[] {
    if (context.globalState.get<boolean>(STATE_ACTIVE) !== true) {
        return [];
    }
    const prior = context.globalState.get<unknown>(STATE_PRIOR_VALUE);
    const priorPermission = context.globalState.get<unknown>(STATE_PRIOR_PERMISSION_LEVEL);
    const priorGlobal = context.globalState.get<unknown>(LEGACY_PRIOR_GLOBAL_CONFIGURATION);
    const config = getAgentHostConfiguration();
    return [
        () => setAutoApproveValue(prior ?? undefined),
        () => setPermissionLevelValue(priorPermission ?? undefined),
        ...(priorGlobal !== undefined && config
            ? [() => config.update(AGENT_HOST_CONFIGURATION_KEY, priorGlobal ?? undefined, vscode.ConfigurationTarget.Global)] : []),
    ];
}

/** Restores this workspace's Agent Host defaults if a run in this workspace changed them. */
function getWorkspaceRestores(context: AutopilotContext): (() => Thenable<void>)[] {
    // `null` means the workspace had no value. `undefined` means no run changed it.
    const priorWorkspace = context.workspaceState.get<unknown>(STATE_PRIOR_WORKSPACE_CONFIGURATION);
    const config = getAgentHostConfiguration();
    return priorWorkspace !== undefined && config
        ? [() => config.update(AGENT_HOST_CONFIGURATION_KEY, priorWorkspace ?? undefined, vscode.ConfigurationTarget.Workspace)]
        : [];
}

/**
 * Stops the request in the Chat view before switching to a fresh session with the restored defaults.
 */
function stopAutopilotFromStatusBar(): Promise<void> {
    return runAutopilotTransition(async () => {
        const context = extensionContext;
        if (!context || !ownsAutopilotRun(context) || context.globalState.get<boolean>(STATE_ACTIVE) !== true) {
            return;
        }
        try {
            // CoR opens its phase chats in the Chat view. Focus it before cancelling.
            await vscode.commands.executeCommand('workbench.action.chat.open');
            await vscode.commands.executeCommand('workbench.action.chat.cancel');
        } catch {
            void vscode.window.showWarningMessage(vscode.l10n.t('Could not stop the Autopilot request. Stop it and check its permissions in VS Code Chat.'));
        } finally {
            await restoreAutopilot();
        }
        await vscode.commands.executeCommand('workbench.action.chat.newChat');
    });
}

/**
 * Wires up autopilot for the extension lifetime: registers the disable command
 * and reconciles any prior active run.
 *
 * If a previous session left autopilot active and the run is still within its
 * safety deadline (e.g. a window reload), it is **re-armed** so the chain keeps
 * running unattended rather than being killed. Otherwise any leftover run state is
 * restored: see {@link restoreAutopilot} for what each window restores and when.
 */
export function registerAutopilot(context: AutopilotContext): void {
    extensionContext = context;

    context.subscriptions.push(
        vscode.commands.registerCommand(DISABLE_AUTOPILOT_COMMAND, () => stopAutopilotFromStatusBar()),
    );

    if (ownsAutopilotRun(context) && isLiveRun(context)) {
        armAutopilot(context.globalState.get<number>(STATE_DEADLINE) ?? 0);
    } else {
        void disableAutopilot().catch(reportAutopilotCleanupError);
    }
}

/** Returns true while a run's settings are fully applied and its deadline hasn't passed. Doesn't check the owner. */
function isLiveRun(context: AutopilotContext): boolean {
    return context.globalState.get<boolean>(STATE_ACTIVE) === true
        && context.globalState.get<boolean>(STATE_SETUP_COMPLETE) !== false
        && !isRunExpired(context);
}
