/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { compile } from 'sass';
import * as vscode from 'vscode';
import { isJsonObject } from '../../src/webviews/copilotOnRails/shared/jsonUtils';
import { type PreviewPage, type ScaffoldPlanData } from '../../src/webviews/copilotOnRails/views/utils/parseScaffoldPlanMarkdown';

suite('Scaffold plan view in a browser', () => {
    let testDirectory: string;
    let panel: vscode.WebviewPanel;
    let requestId = 0;

    const plan: ScaffoldPlanData = {
        status: 'Planning',
        created: '2026-01-01',
        mode: 'New Project',
        executionMode: 'guided',
        sections: [
            { number: 1, title: 'Project Overview', content: [{ type: 'keyValue', key: 'Goal', value: 'Plan a task tracker' }] },
            {
                number: 6,
                title: 'Design System & UI',
                content: [
                    { type: 'keyValue', key: 'Style Direction', value: 'A clean workspace' },
                    {
                        type: 'colorPalette', entries: [
                            { token: 'primary', hex: '#123456', usage: 'Warm coral — main buttons' },
                            { token: 'accent', hex: '#654321', usage: 'Soft violet — badges' },
                            { token: 'surface', hex: '#fafafa', usage: 'Warm off-white background' },
                            { token: 'text', hex: '#111111', usage: 'Warm dark body text' },
                            { token: '`muted`', hex: '#555555', usage: '  ' },
                            { token: 'border', hex: '#dddddd', usage: 'Pale grey dividers' },
                        ],
                    },
                ],
            },
        ],
    };
    const legacyPage: PreviewPage = {
        slug: 'dashboard',
        title: 'Dashboard',
        route: '/',
        status: 'ready',
        html: '<h1>Legacy dashboard</h1><script>alert(1)</script>',
    };

    suiteSetup(async function (this: Mocha.Context): Promise<void> {
        this.timeout(60_000);
        testDirectory = await mkdtemp(join(tmpdir(), 'scaffold-plan-view-'));
        const bundlePath = join(testDirectory, 'plan-test.js');
        await build({
            stdin: {
                resolveDir: resolve(__dirname, '..', '..'),
                contents: `
                    import React from 'react';
                    import { createRoot } from 'react-dom/client';
                    import { FluentProvider, webLightTheme } from '@fluentui/react-components';
                    import { WebviewContext } from '@microsoft/vscode-azext-webview/webview';
                    import { ScaffoldPlanView } from './src/webviews/copilotOnRails/views/ScaffoldPlanView';
                    const host = acquireVsCodeApi();
                    const posted = [];
                    const vscodeApi = {
                        postMessage(message) {
                            if (message.command === 'ready') host.postMessage({ ready: true });
                            else posted.push(message);
                        },
                        getState: () => undefined,
                        setState: () => undefined,
                    };
                    createRoot(document.getElementById('root')).render(
                        React.createElement(FluentProvider, { theme: webLightTheme },
                            React.createElement(WebviewContext.Provider, { value: { vscodeApi } },
                                React.createElement(ScaffoldPlanView))),
                    );
                    window.addEventListener('message', async event => {
                        const message = event.data;
                        if (message?.command !== 'probe') return;
                        try {
                            await new Promise(resolve => setTimeout(resolve, 100));
                            if (message.click) {
                                const target = document.querySelector(message.click);
                                if (!target) throw new Error('Missing click target: ' + message.click);
                                target.click();
                            }
                            if (message.value !== undefined) {
                                const target = document.querySelector(message.selector);
                                if (!target) throw new Error('Missing input: ' + message.selector);
                                const prototype = target instanceof HTMLTextAreaElement
                                    ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                                Object.getOwnPropertyDescriptor(prototype, 'value').set.call(target, message.value);
                                target.dispatchEvent(new Event('input', { bubbles: true }));
                            }
                            await new Promise(resolve => setTimeout(resolve, message.waitMs || 100));
                            host.postMessage({
                                id: message.id,
                                headings: [...document.querySelectorAll('h1, h2')].map(element => element.textContent),
                                text: document.body.textContent,
                                frameCount: document.querySelectorAll('.uiPreviewCard__frame').length,
                                iframeSrcdoc: document.querySelector('.uiPreviewCard__iframe')?.getAttribute('srcdoc'),
                                paletteCount: document.querySelectorAll('input[type=color]').length,
                                sampleCount: document.querySelectorAll('.uiPreviewCard__colorSample').length,
                                sampleSwatchColors: [...document.querySelectorAll('.uiPreviewCard__sampleSwatch')]
                                    .map(element => getComputedStyle(element).backgroundColor),
                                sampleSwatchTextColors: [...document.querySelectorAll('.uiPreviewCard__sampleSwatch')]
                                    .map(element => getComputedStyle(element).color),
                                sampleSwatchStyles: [...document.querySelectorAll('.uiPreviewCard__sampleSwatch')]
                                    .map(element => element.getAttribute('style')),
                                sampleSwatchGeometry: [...document.querySelectorAll('.uiPreviewCard__sampleSwatch')]
                                    .map(element => {
                                        const rect = element.getBoundingClientRect();
                                        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
                                    }),
                                paletteLabels: [...document.querySelectorAll('.uiPreviewCard__paletteText')].map(element => element.textContent),
                                paletteInputs: [...document.querySelectorAll('input[type=color]')].map(element => ({
                                    value: element.value,
                                    label: element.getAttribute('aria-label'),
                                })),
                                approveDisabled: [...document.querySelectorAll('button')]
                                    .find(button => button.textContent.includes('Approve Plan'))?.disabled,
                                feedbackPresent: !!document.querySelector('[aria-label="Feedback"]'),
                                feedbackOpen: !!document.querySelector('[aria-label="Plan feedback"]'),
                                posted,
                            });
                        } catch (error) {
                            host.postMessage({ id: message.id, error: String(error) });
                        }
                    });
                `,
            },
            bundle: true,
            platform: 'browser',
            loader: { '.scss': 'empty' },
            outfile: bundlePath,
            logLevel: 'silent',
        });
        const folderUri = vscode.Uri.file(testDirectory);
        panel = vscode.window.createWebviewPanel('scaffoldPlanTest', 'Scaffold plan test', vscode.ViewColumn.One, {
            enableScripts: true,
            localResourceRoots: [folderUri],
            retainContextWhenHidden: true,
        });
        await new Promise<void>((resolveReady, reject) => {
            const timeout = setTimeout(() => {
                listener.dispose();
                reject(new Error('Plan test webview did not become ready.'));
            }, 20_000);
            const listener = panel.webview.onDidReceiveMessage((message: unknown) => {
                if (isJsonObject(message) && message.ready === true) {
                    clearTimeout(timeout);
                    listener.dispose();
                    resolveReady();
                }
            });
            const scriptUri = panel.webview.asWebviewUri(vscode.Uri.file(bundlePath));
            const css = compile(resolve(__dirname, '../../src/webviews/copilotOnRails/views/styles/uiPreviewCard.scss')).css;
            panel.webview.html = `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${panel.webview.cspSource}; frame-src 'self'; style-src 'unsafe-inline';"><style>${css}</style></head><body><div id="root"></div><script src="${scriptUri}"></script></body></html>`;
        });
    });

    suiteTeardown(async () => {
        panel?.dispose();
        if (testDirectory) {
            await rm(testDirectory, { recursive: true, force: true });
        }
    });

    test('shows plan colors and approval controls without a preview folder', async () => {
        await post({ command: 'setPlanData', data: plan });
        await post({ command: 'setPreviewPages', pages: [] });
        const result = await probe();

        assert.ok(Array.isArray(result.headings) && result.headings.includes('Design System & UI'));
        assert.ok(Array.isArray(result.headings) && !result.headings.includes('UI Preview'));
        assert.ok(typeof result.text === 'string' && !result.text.includes('Generating preview'));
        assert.strictEqual(result.frameCount, 0);
        assert.strictEqual(result.paletteCount, 6);
        assert.strictEqual(result.sampleCount, 1);
        assert.deepStrictEqual(result.sampleSwatchColors, [
            'rgb(18, 52, 86)',
            'rgb(101, 67, 33)',
            'rgb(250, 250, 250)',
            'rgb(17, 17, 17)',
            'rgb(85, 85, 85)',
            'rgb(221, 221, 221)',
        ]);
        assert.deepStrictEqual(result.sampleSwatchTextColors, [
            'rgb(255, 255, 255)',
            'rgb(255, 255, 255)',
            'rgb(0, 0, 0)',
            'rgb(255, 255, 255)',
            'rgb(255, 255, 255)',
            'rgb(0, 0, 0)',
        ]);
        assert.ok(Array.isArray(result.sampleSwatchGeometry));
        const [first, ...others] = result.sampleSwatchGeometry;
        assert.ok(isJsonObject(first) && typeof first.left === 'number' && typeof first.width === 'number' && first.width > 0);
        let right = first.left + first.width;
        for (const swatch of others) {
            assert.ok(isJsonObject(swatch) && typeof swatch.left === 'number' && typeof swatch.width === 'number');
            assert.ok(Math.abs(swatch.left - right) < 1, 'swatches should meet without gaps or overlap');
            assert.ok(Math.abs(swatch.width - first.width) < 1, 'swatches should have equal widths');
            assert.strictEqual(swatch.top, first.top);
            assert.strictEqual(swatch.height, first.height);
            right = swatch.left + swatch.width;
        }
        assert.deepStrictEqual(result.paletteLabels, [
            'Primary actionsWarm coral — main buttonsprimary · #123456',
            'HighlightsSoft violet — badgesaccent · #654321',
            'BackgroundWarm off-white backgroundsurface · #FAFAFA',
            'TextWarm dark body texttext · #111111',
            'Secondary textCaptions, hints, and timestampsmuted · #555555',
            'BordersPale grey dividersborder · #DDDDDD',
        ]);
        assert.ok(Array.isArray(result.paletteInputs));
        assert.deepStrictEqual(result.paletteInputs[1], { value: '#654321', label: 'Color for Highlights — Soft violet — badges' });
        assert.deepStrictEqual(result.paletteInputs[4], { value: '#555555', label: 'Color for Secondary text — Captions, hints, and timestamps' });
        assert.strictEqual(result.feedbackPresent, true);

        const updated = await probe({ selector: 'input[type=color]', value: '#abcdef', waitMs: 600 });
        assert.ok(Array.isArray(updated.sampleSwatchColors));
        assert.strictEqual(updated.sampleSwatchColors[0], 'rgb(171, 205, 239)');
        assert.ok(Array.isArray(updated.paletteLabels));
        assert.strictEqual(updated.paletteLabels[0], 'Primary actionsWarm coral — main buttonsprimary · #ABCDEF');
        assert.ok(Array.isArray(updated.posted) && updated.posted.some(message =>
            isJsonObject(message) && message.command === 'persistPaletteColors'
            && Array.isArray(message.changes) && message.changes.some(change =>
                isJsonObject(change) && change.token === 'primary' && change.hex === '#abcdef')));

        await post({ command: 'setPlanData', data: plan });
        const refreshed = await probe();
        assert.ok(Array.isArray(refreshed.sampleSwatchColors));
        assert.strictEqual(refreshed.sampleSwatchColors[0], 'rgb(18, 52, 86)');
    });

    test('retains legacy previews and clears stale generation status when they reappear', async () => {
        await post({ command: 'setPreviewPages', pages: [legacyPage], previewStatus: 'generating' });
        const generating = await probe();
        assert.ok(typeof generating.text === 'string' && generating.text.includes('Generating preview'));

        await post({ command: 'setPreviewPages', pages: [] });
        const absent = await probe();
        assert.strictEqual(absent.frameCount, 0);
        assert.ok(typeof absent.text === 'string' && !absent.text.includes('Generating preview'));

        await post({ command: 'setPreviewPages', pages: [legacyPage] });
        const restored = await probe();
        assert.ok(Array.isArray(restored.headings) && restored.headings.includes('UI Preview'));
        assert.strictEqual(restored.frameCount, 1);
        assert.strictEqual(restored.sampleCount, 1);
        assert.ok(typeof restored.iframeSrcdoc === 'string' && restored.iframeSrcdoc.includes('Legacy dashboard'));
        assert.ok(typeof restored.iframeSrcdoc === 'string' && !restored.iframeSrcdoc.includes('<script'));
    });

    test('submits feedback and approves a plan without a preview', async () => {
        await post({ command: 'setPreviewPages', pages: [] });
        const opened = await probe({ click: '[aria-label="Feedback"]' });
        assert.strictEqual(opened.feedbackOpen, true);
        await probe({ selector: 'textarea', value: 'Prefer a compact layout' });
        const submitted = await probe({ click: '.drawerFooter button:last-child' });
        assert.ok(Array.isArray(submitted.posted) && submitted.posted.some(message =>
            isJsonObject(message) && message.command === 'submitPlanFeedback'
            && typeof message.prompt === 'string' && message.prompt.includes('Prefer a compact layout')));

        await post({ command: 'revisionComplete' });
        await post({ command: 'setPlanData', data: plan });
        const approved = await probe({ click: '.headerActions button:last-child' });
        assert.ok(Array.isArray(approved.posted) && approved.posted.some(message =>
            isJsonObject(message) && message.command === 'approvePlan'));
    });

    test('keeps palette swatches safe with missing or invalid colors', async () => {
        await post({
            command: 'setPlanData',
            data: {
                ...plan,
                sections: [{
                    number: 6, title: 'Design System & UI', content: [{
                        type: 'colorPalette', entries: [
                            { token: 'accent', hex: 'url(https://example.invalid/image)', usage: 'Invalid CSS' },
                            { token: 'surface', hex: '#abc', usage: 'Background' },
                            { token: 'text', hex: '#1234', usage: 'Translucent text' },
                            { token: 'border', hex: '#11223344', usage: 'Translucent border' },
                            { token: 'untrusted-property', hex: '#ffffff', usage: 'Unknown token' },
                            { token: 'primary', hex: '#ffff', usage: 'Save button' },
                        ],
                    }],
                }],
            },
        });
        const result = await probe();
        assert.strictEqual(result.sampleCount, 1);
        assert.ok(Array.isArray(result.sampleSwatchColors));
        assert.strictEqual(result.sampleSwatchColors[0], 'rgb(0, 0, 0)');
        assert.strictEqual(result.sampleSwatchColors[1], 'rgb(170, 187, 204)');
        assert.ok(result.sampleSwatchColors[2] !== 'rgb(0, 0, 0)');
        assert.ok(result.sampleSwatchColors[3] !== 'rgb(0, 0, 0)');
        assert.strictEqual(result.sampleSwatchColors[4], 'rgb(255, 255, 255)');
        assert.strictEqual(result.sampleSwatchColors[5], 'rgb(255, 255, 255)');
        assert.ok(Array.isArray(result.sampleSwatchTextColors));
        assert.strictEqual(result.sampleSwatchTextColors[5], 'rgb(0, 0, 0)');
        assert.ok(Array.isArray(result.paletteInputs));
        assert.deepStrictEqual(result.paletteInputs[5], { value: '#ffffff', label: 'Color for Primary actions — Save button' });
        assert.ok(Array.isArray(result.sampleSwatchStyles));
        const styles = result.sampleSwatchStyles.join(' ');
        assert.ok(styles.includes('rgba(') && !styles.includes('url(') && !styles.includes('untrusted-property'));
    });

    async function post(message: object): Promise<void> {
        assert.strictEqual(await panel.webview.postMessage(message), true);
    }

    async function probe(options: { click?: string; selector?: string; value?: string; waitMs?: number } = {}): Promise<Record<string, unknown>> {
        const id = ++requestId;
        return new Promise((resolveResult, reject) => {
            const timeout = setTimeout(() => {
                listener.dispose();
                reject(new Error(`Plan view probe timed out for request ${id}.`));
            }, 8_000);
            const listener = panel.webview.onDidReceiveMessage((message: unknown) => {
                if (isJsonObject(message) && message.id === id) {
                    clearTimeout(timeout);
                    listener.dispose();
                    if (typeof message.error === 'string') {
                        reject(new Error(message.error));
                    } else {
                        resolveResult(message);
                    }
                }
            });
            void panel.webview.postMessage({ command: 'probe', id, ...options });
        });
    }
});
