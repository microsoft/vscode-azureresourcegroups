/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { azureBuilderDeployAgent, azureDebugGenerateAgent, azureDebugPlanAgent, azureDeployAgent, azureProjectIntegrateAgent, azureProjectPlanAgent, azureProjectScaffoldAgent } from '../../../constants';
import { ext } from '../../../extensionVariables';
import { APP_ONBOARD_ACTIVE_SESSION_FILE_GLOB, BUILDER_MANIFEST_FILE_GLOB, DEBUG_PLAN_FILE_GLOB, INTEGRATION_PLAN_FILE_GLOB, PROJECT_PLAN_FILE_GLOB, REQUIREMENTS_FILE_GLOB } from '../../../tree/project/projectPlanFiles';

/**
 * Single, extension-owned source of truth for where the user is in the
 * "Create with Copilot" flow, so an interrupted run (window reload, crash,
 * abandoned chat session) can be resumed from the correct phase.
 *
 * Ownership model: the extension writes this record itself, at the one moment it
 * has authoritative knowledge — when it launches a phase's chat agent. It never
 * asks the agent to report progress and never parses the `.azure/*` files to
 * infer state. Those files are *work products* referenced as context when
 * resuming, not the authority for which phase we are in. This keeps a single,
 * unambiguous record even though several plan artifacts exist on disk.
 *
 * Granularity is deliberately phase-level: the extension can only observe phase
 * *launches*, not the sub-steps an agent performs within a phase. Resuming
 * re-opens the phase's agent seeded with the relevant artifact paths and a
 * "continue, don't restart" instruction, letting the agent re-orient itself
 * within the phase by reading those files.
 */

/** Phases of the create-with-copilot flow, in order. */
export type ProjectPhase =
    | 'plan'
    | 'scaffold'
    | 'integrate'
    | 'debug'
    | 'deploy';

/** The persisted session record. Stored under a single `workspaceState` key. */
export interface CopilotSessionState {
    /** The phase whose agent was last launched in this workspace. */
    phase: ProjectPhase;
    /** When the record was last written (epoch ms). */
    updatedAt: number;
    /** Workspace-relative `.azure/*` artifacts to reference when resuming this phase. */
    contextRefs: string[];
    /** The language model selected by the user on the landing page, threaded across all phases. */
    model?: string;
    /**
     * The alternate chat agent that drives {@link phase}, when it is not the phase's default agent
     * (for example the App Service Builder deploy agent). Omitted for the default agent.
     */
    agent?: string;
}

/** The single workspaceState key holding {@link CopilotSessionState}. */
const SESSION_KEY = 'azureResourceGroups.copilotOnRails.session';

interface PhaseConfig {
    /** Chat agent that drives this phase (used as the `mode` when resuming). */
    readonly agent: string;
    /** Short, human-readable description of the phase. */
    readonly label: string;
    /** Workspace-relative artifacts the phase produces/consumes. */
    readonly contextRefs: string[];
}

/** Static configuration for each phase: which agent drives it and its artifacts. */
const PHASE_CONFIG: Readonly<Record<ProjectPhase, PhaseConfig>> = {
    plan: {
        agent: azureProjectPlanAgent,
        label: vscode.l10n.t('Project planning'),
        contextRefs: [REQUIREMENTS_FILE_GLOB, PROJECT_PLAN_FILE_GLOB],
    },
    scaffold: {
        agent: azureProjectScaffoldAgent,
        label: vscode.l10n.t('Scaffolding'),
        contextRefs: [PROJECT_PLAN_FILE_GLOB],
    },
    integrate: {
        agent: azureProjectIntegrateAgent,
        label: vscode.l10n.t('Live-data integration'),
        contextRefs: [INTEGRATION_PLAN_FILE_GLOB, PROJECT_PLAN_FILE_GLOB],
    },
    debug: {
        agent: azureDebugPlanAgent,
        label: vscode.l10n.t('Local development setup'),
        contextRefs: [DEBUG_PLAN_FILE_GLOB],
    },
    deploy: {
        agent: azureDeployAgent,
        label: vscode.l10n.t('Deployment'),
        contextRefs: [APP_ONBOARD_ACTIVE_SESSION_FILE_GLOB],
    },
};

/** Maps a launched chat agent name to the flow phase it advances. */
const AGENT_PHASE: Readonly<Record<string, ProjectPhase>> = {
    [azureProjectPlanAgent]: 'plan',
    [azureProjectScaffoldAgent]: 'scaffold',
    [azureProjectIntegrateAgent]: 'integrate',
    [azureDebugPlanAgent]: 'debug',
    [azureDebugGenerateAgent]: 'debug',
    [azureDeployAgent]: 'deploy',
    [azureBuilderDeployAgent]: 'deploy',
};

/**
 * Agents that replace a phase's default agent rather than continue it, so resuming that phase must
 * reopen the same agent with its own artifacts.
 */
const ALTERNATE_PHASE_AGENTS: Readonly<Record<string, Omit<PhaseConfig, 'agent'>>> = {
    [azureBuilderDeployAgent]: {
        label: vscode.l10n.t('App Service Builder deployment'),
        contextRefs: [BUILDER_MANIFEST_FILE_GLOB, APP_ONBOARD_ACTIVE_SESSION_FILE_GLOB],
    },
};

function alternateAgentConfig(state: Pick<CopilotSessionState, 'phase' | 'agent'>): Omit<PhaseConfig, 'agent'> | undefined {
    const agent = state.agent;
    return agent && AGENT_PHASE[agent] === state.phase ? ALTERNATE_PHASE_AGENTS[agent] : undefined;
}

/**
 * In-memory marker: set once any phase is launched in THIS window, and
 * deliberately NOT persisted. A window reload — the main way a run gets
 * interrupted — clears it, which is exactly the signal that distinguishes "a
 * flow is being actively driven right now" (don't offer resume) from "a flow was
 * launched earlier and the window has since been reloaded" (offer resume).
 */
let sessionActiveInWindow = false;

const onDidChangeSessionEmitter = new vscode.EventEmitter<void>();
/**
 * Fires whenever the persisted session record or the in-memory active flag
 * changes, so the resume affordance can re-evaluate immediately instead of
 * waiting for the next unrelated refresh.
 */
export const onDidChangeSession = onDidChangeSessionEmitter.event;

/** Reads the current session record, or `undefined` when no flow has started. */
export function readSessionState(): CopilotSessionState | undefined {
    return ext.context.workspaceState.get<CopilotSessionState>(SESSION_KEY);
}

async function writeSessionState(state: CopilotSessionState | undefined): Promise<void> {
    await ext.context.workspaceState.update(SESSION_KEY, state);
    onDidChangeSessionEmitter.fire();
}

/**
 * Records that a phase's chat agent was just launched. This is the only writer
 * of forward progress: called from every place that starts a phase agent, so an
 * interrupted run can later be resumed from the correct phase.
 */
export async function recordPhase(phase: ProjectPhase, agent?: string): Promise<void> {
    sessionActiveInWindow = true;
    await writeSessionState(buildPhaseState(phase, agent, readSessionState()?.model));
}

/** Builds the session record for a phase launch; `agent` is kept only when it is that phase's alternate agent. */
export function buildPhaseState(phase: ProjectPhase, agent: string | undefined, model: string | undefined): CopilotSessionState {
    const alternate = alternateAgentConfig({ phase, agent });
    return {
        phase,
        updatedAt: Date.now(),
        contextRefs: alternate?.contextRefs ?? PHASE_CONFIG[phase].contextRefs,
        model,
        ...(alternate ? { agent } : {}),
    };
}

/** Returns the phase a chat agent drives, if it is a tracked Copilot on Rails agent. */
export function phaseForAgent(agentName: string): ProjectPhase | undefined {
    return AGENT_PHASE[agentName];
}

/** Stores the user's model selection into the session so it persists across phases. */
export async function recordModel(model: string): Promise<void> {
    const prev = readSessionState();
    if (prev) {
        await writeSessionState({ ...prev, model, updatedAt: Date.now() });
    } else {
        // No session yet — store it pre-emptively so the first recordPhase picks it up.
        await writeSessionState({ phase: 'plan', updatedAt: Date.now(), contextRefs: [], model });
    }
}

/** Returns the model the user selected on the landing page, if any. */
export function getSessionModel(): string | undefined {
    return readSessionState()?.model;
}

/** Records a phase launch given the chat agent name. No-op for unknown agents. */
export async function recordAgentLaunch(agentName: string): Promise<void> {
    const phase = phaseForAgent(agentName);
    if (phase) {
        await recordPhase(phase, agentName);
    }
}

/** Clears the session record and the in-memory active flag. */
export async function clearSession(): Promise<void> {
    const changed = sessionActiveInWindow || readSessionState() !== undefined;
    sessionActiveInWindow = false;
    if (readSessionState() !== undefined) {
        await ext.context.workspaceState.update(SESSION_KEY, undefined);
    }
    if (changed) {
        onDidChangeSessionEmitter.fire();
    }
}

/**
 * A phase hand-off programmatically closes the current planning/requirements
 * view before opening the next one. That dispose must NOT be read as the user
 * abandoning the flow, so callers set this one-shot flag immediately before such
 * a dispose; it is consumed by the next {@link handleTrackedViewClosed} call.
 */
let suppressNextTrackedViewClose = false;

/** Marks the next tracked-view close as a programmatic phase hand-off, not a user close. */
export function suppressTrackedViewCloseOnce(): void {
    suppressNextTrackedViewClose = true;
}

/**
 * Called when a tracked planning/requirements view (project plan, debug plan, or
 * requirements) is disposed. Closing one of these views is how the user signals
 * they're done with the flow, so the session is cleared — unless the dispose was
 * a programmatic phase hand-off flagged via {@link suppressTrackedViewCloseOnce}.
 *
 * NOTE: Ideally closing the active Copilot *chat* session that is driving a phase
 * would also end the project session. That isn't wired up yet: the flow launches
 * agents via the fire-and-forget `workbench.action.chat.open` /
 * `workbench.action.chat.newChat` commands, which return no session handle, and
 * stable VS Code exposes no event for a chat session being closed/cleared.
 * Detecting it would require opting into the proposed chat-session API
 * (`enabledApiProposals`, e.g. `chatSessionsProvider`/`chatProvider`) to capture
 * a chat session id and observe its disposal — which only runs in Insiders/dev
 * builds, not stable Marketplace releases. Deferred until a stable API exists.
 */
export async function handleTrackedViewClosed(): Promise<void> {
    if (suppressNextTrackedViewClose) {
        suppressNextTrackedViewClose = false;
        return;
    }
    await clearSession();
}

/** True while a create-with-copilot phase is being driven in this window. */
export function isSessionActiveInWindow(): boolean {
    return sessionActiveInWindow;
}

/**
 * Marks the flow as actively being driven in this window without recording
 * forward progress. Used when resuming re-engages the user through a non-chat
 * affordance (e.g. re-opening the Frontend Preview), so the resume offer is
 * dismissed even though no new phase agent was launched.
 */
export function markSessionActiveInWindow(): void {
    if (!sessionActiveInWindow) {
        sessionActiveInWindow = true;
        onDidChangeSessionEmitter.fire();
    }
}

/**
 * Whether the resume affordance should be offered: a record exists and the flow
 * is not currently being driven in this window (i.e. it was launched earlier and
 * the window has since been reloaded, or a fresh window opened this workspace).
 */
export function shouldOfferResume(state: CopilotSessionState | undefined): state is CopilotSessionState {
    return !!state && !sessionActiveInWindow;
}

/** Human-readable label for a phase, e.g. for the status-bar tooltip. */
export function phaseLabel(phase: ProjectPhase): string {
    return PHASE_CONFIG[phase].label;
}

/** Human-readable label for the recorded session, including an alternate agent such as App Service Builder. */
export function sessionLabel(state: Pick<CopilotSessionState, 'phase' | 'agent'>): string {
    return alternateAgentConfig(state)?.label ?? phaseLabel(state.phase);
}

/** The chat agent (`mode`) that drives the recorded phase — used when resuming it. */
export function resumeAgentFor(state: Pick<CopilotSessionState, 'phase' | 'agent'>): string {
    return alternateAgentConfig(state) && state.agent ? state.agent : PHASE_CONFIG[state.phase].agent;
}

/**
 * Builds the "continue, don't restart" prompt used when resuming a phase. It
 * names the phase's artifacts so the agent re-orients itself by reading them,
 * which is how phase-level tracking still yields a sensible mid-phase resume
 * without the extension having to know the agent's sub-progress.
 */
export function buildResumePrompt(state: CopilotSessionState): string {
    const refs = state.contextRefs.map((r) => `\`${r}\``).join(', ');
    const isBuilderDeploy = state.phase === 'deploy' && resumeAgentFor(state) === azureBuilderDeployAgent;
    const deployResumeInstruction = isBuilderDeploy
        ? ' Reuse the existing `builder.yaml` and Builder session. Get my explicit approval again before any command that creates, deploys, or deletes a Builder app.'
        : state.phase === 'deploy'
            ? ' After the user confirms the App Onboard session should resume and its subscription is resolved, call `capture_deployment_inventory` with `phase: "baseline"` before running any command that can provision resources. Preserve the existing deploy-result inventory and merge later capture results into it.'
            : '';
    return vscode.l10n.t(
        'Resume the {0} phase of this Copilot project. Read the existing project artifacts ({1}) to determine what has already been done, then continue from where it left off. Do NOT restart the project or re-gather information the artifacts already capture.{2}',
        sessionLabel(state),
        refs,
        deployResumeInstruction,
    );
}
