/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, Spinner, Tooltip } from '@fluentui/react-components';
import { CommentEditRegular } from '@fluentui/react-icons';
import { useMemo, useState, type JSX, type SyntheticEvent } from 'react';
import { type PaletteEntry, type ScaffoldPlanSection, type PreviewPage, type PreviewStatus } from '../utils/parseScaffoldPlanMarkdown';
import { preparePreviewHtml } from '../utils/preparePreviewHtml';
import { handlePreviewClick } from '../utils/previewNavigation';

interface UiPreviewCardProps {
    /** The parsed "Design System & UI" plan section containing palette entries, style direction, and other design tokens. */
    section: ScaffoldPlanSection;
    /** When true, disables interactive controls (e.g. color pickers) while the plan is being revised. */
    disabled?: boolean;
    /**
     * Optional legacy HTML/CSS pages from `.azure/.preview-temp/`. Each entry is
     * either `pending` or `ready` (sanitized before rendering via `srcDoc`).
     */
    previewPages: PreviewPage[];
    previewStatus?: PreviewStatus;
    /**
     * Called when the user picks a new hex for a palette token via the color
     * selector. The parent persists the new hex into the plan's palette so the
     * swatch, sample, and eventual scaffold reflect it.
     */
    onPaletteChange: (token: string, originalHex: string, newHex: string) => void;
    /**
     * Called when the user clicks the "Edit" button for the active preview page.
     * The parent opens the feedback drawer with a note prepopulated for that page.
     */
    onEditPage: (pageTitle: string) => void;
}

/**
 * Design colors from Section 6, with a sandboxed iframe for legacy previews.
 * Color picks are persisted to the plan and applied to any preview instantly.
 */
export const UiPreviewCard = ({ section, disabled, previewPages, previewStatus, onPaletteChange, onEditPage }: UiPreviewCardProps): JSX.Element | null => {
    const palette = useMemo(() => extractPalette(section), [section]);
    const styleDirection = useMemo(() => extractKeyValue(section, 'Style Direction'), [section]);

    const [activePageIdx, setActivePageIdx] = useState(0);
    const hasPages = previewPages.length > 0;

    const activePage: PreviewPage | undefined = hasPages
        ? previewPages[Math.min(activePageIdx, previewPages.length - 1)]
        : undefined;
    const isLoading = !activePage || activePage.status !== 'ready' || !activePage.html || previewStatus === 'generating';

    // Colors the preview inherits from the plan's palette, keyed by the same
    // `--color-*` custom properties the generated `theme.css` uses. Applying
    // these as overrides makes the iframe reflect the *current plan palette* on
    // every load — so a color the user changed (and that was persisted back into
    // the plan) shows correctly when they reopen the view, even though the
    // generated `theme.css` still holds the original value.
    const baseOverrides = useMemo(() => {
        const map: Record<string, string> = {};
        for (const entry of palette) {
            map[cssVarForToken(plainToken(entry.token))] = entry.hex;
        }
        return map;
    }, [palette]);

    // The parent updates the plan palette immediately, including after a refresh.
    const displayedHtml = useMemo(
        () => (activePage?.html
            ? preparePreviewHtml(activePage.html, activePage.themeCss, previewPages.map(page => page.slug), baseOverrides)
            : undefined),
        [activePage?.html, activePage?.themeCss, previewPages, baseOverrides],
    );

    if (palette.length === 0 && !hasPages) {
        return null;
    }

    const handleColorPick = (entry: PaletteEntry, newHex: string): void => {
        onPaletteChange(entry.token, entry.hex, newHex);
    };

    const handlePreviewLoad = (event: SyntheticEvent<HTMLIFrameElement>): void => {
        event.currentTarget.contentDocument?.addEventListener('click', (clickEvent: MouseEvent): void => {
            handlePreviewClick(clickEvent, slug => {
                const idx = previewPages.findIndex(page => page.slug === slug);
                if (idx >= 0) {
                    setActivePageIdx(idx);
                }
            });
        }, true);
    };

    return (
        <div className='sectionCard uiPreviewCard'>
            <div className='uiPreviewCard__header'>
                <h2>{hasPages ? 'UI Preview' : 'Design System & UI'}</h2>
            </div>
            {styleDirection && <p className='uiPreviewCard__styleDirection'>{styleDirection}</p>}

            {/* Preview toolbar: page tabs on the left, an Edit box on the right
                that opens the feedback drawer prepopulated for the active page. */}
            {hasPages && (
                <div className='uiPreviewCard__previewBar'>
                    {previewPages.length > 1 ? (
                        <div className='uiPreviewCard__tabs' role='tablist' aria-label='Preview page'>
                            {previewPages.map((p, i) => (
                                <button
                                    key={`${p.slug}-${i}`}
                                    role='tab'
                                    aria-selected={i === activePageIdx}
                                    className={`uiPreviewCard__tab ${i === activePageIdx ? 'uiPreviewCard__tab--active' : ''}`}
                                    onClick={() => setActivePageIdx(i)}
                                >
                                    {p.title}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <span className='uiPreviewCard__tabsSpacer' />
                    )}
                    {activePage && (
                        <div className='uiPreviewCard__editBox'>
                            <Tooltip content='Request page-specific changes' relationship='label'>
                                <Button
                                    appearance='subtle'
                                    size='small'
                                    icon={<CommentEditRegular />}
                                    aria-label='Request page-specific changes'
                                    disabled={disabled}
                                    onClick={() => onEditPage(activePage.title)}
                                />
                            </Tooltip>
                        </div>
                    )}
                </div>
            )}

            {hasPages && (
                <div className='uiPreviewCard__frame'>
                    {isLoading ? (
                        <div className='uiPreviewCard__loading' role='status' aria-live='polite'>
                            <Spinner size='medium' label='Generating preview…' />
                        </div>
                    ) : (
                        <iframe
                            className='uiPreviewCard__iframe'
                            title={`UI preview for ${activePage.title}`}
                            srcDoc={displayedHtml}
                            sandbox='allow-same-origin'
                            onLoad={handlePreviewLoad}
                        />
                    )}
                </div>
            )}

            {palette.length > 0 && (
                <div className='uiPreviewCard__paletteRow'>
                    <span className='uiPreviewCard__paletteLabel'>Colors</span>
                    <p className='uiPreviewCard__paletteHint'>Pick a color to update the plan and sample instantly.</p>
                    <div className='uiPreviewCard__colorSample' role='group' aria-label='Color palette sample'>
                        <span className='uiPreviewCard__sampleLabel'>Palette preview</span>
                        <ul className='uiPreviewCard__sampleSwatches' aria-label='Palette color swatches'>
                            {palette.map((entry, index) => {
                                const color = safeSampleHex(entry.hex);
                                const role = describeColorRole(plainToken(entry.token));
                                return (
                                    <li
                                        key={entry.token}
                                        className='uiPreviewCard__sampleSwatch'
                                        style={{
                                            backgroundColor: color,
                                            color: readableTextColor(color),
                                            zIndex: palette.length - index,
                                        }}
                                        aria-label={`${role.label}: ${color.toUpperCase()}`}
                                    >
                                        {color.toUpperCase()}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                    <p className='uiPreviewCard__paletteHint'>Color sample only, not your app's layout.</p>
                    <ul className='uiPreviewCard__paletteList'>
                        {palette.map((entry) => {
                            const currentHex = entry.hex;
                            const inputId = `palette-${entry.token.replace(/[^a-z0-9]+/gi, '-')}`;
                            const token = plainToken(entry.token);
                            const role = describeColorRole(token);
                            const planUsage = entry.usage?.trim();
                            const usage = planUsage && planUsage.toLowerCase() !== role.label.toLowerCase() ? planUsage : role.usage;
                            return (
                                <li key={entry.token} className='uiPreviewCard__paletteItem'>
                                    <input
                                        id={inputId}
                                        type='color'
                                        className='uiPreviewCard__colorInput'
                                        value={normalizeHex(currentHex)}
                                        disabled={disabled}
                                        onChange={(e) => handleColorPick(entry, e.target.value)}
                                        aria-label={usage ? `Color for ${role.label} — ${usage}` : `Color for ${role.label}`}
                                    />
                                    <label htmlFor={inputId} className='uiPreviewCard__paletteText' title={usage || undefined}>
                                        <span className='uiPreviewCard__paletteName'>{role.label}</span>
                                        {usage && <span className='uiPreviewCard__paletteUsage'>{usage}</span>}
                                        <span className='uiPreviewCard__paletteHex'>{token} · {normalizeHex(currentHex).toUpperCase()}</span>
                                    </label>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </div>
    );
};

function extractPalette(section: ScaffoldPlanSection): PaletteEntry[] {
    for (const item of section.content) {
        if (item.type === 'colorPalette') {
            return item.entries;
        }
    }
    return [];
}

function extractKeyValue(section: ScaffoldPlanSection, key: string): string | undefined {
    for (const item of section.content) {
        if (item.type === 'keyValue' && item.key === key) {
            return item.value;
        }
    }
    return undefined;
}

/**
 * Map a plan palette token name onto a `theme.css` CSS custom property so a hex
 * pick recolors the matching part of the preview. The planner's `theme.css`
 * declares `--color-primary`, `--color-accent`, `--color-surface`, etc., so the
 * common semantic tokens are matched explicitly; anything unrecognized falls
 * back to a kebab-cased `--color-<token>`. Order matters: the `on *` checks run
 * before the bare `primary` / `accent` checks.
 */
function cssVarForToken(token: string): string {
    const t = token.toLowerCase();
    if (/on[ -]?primary/.test(t)) {
        return '--color-on-primary';
    }
    if (/on[ -]?accent/.test(t)) {
        return '--color-on-accent';
    }
    if (t.includes('primary')) {
        return '--color-primary';
    }
    if (t.includes('accent') || t.includes('secondary')) {
        return '--color-accent';
    }
    if (t.includes('surface') || t.includes('background') || t.includes('canvas')) {
        return '--color-surface';
    }
    if (t.includes('muted') || t.includes('subtle')) {
        return '--color-muted';
    }
    if (t.includes('border') || t.includes('outline') || t.includes('divider')) {
        return '--color-border';
    }
    if (t.includes('text') || t.includes('foreground') || t.includes('ink')) {
        return '--color-text';
    }
    if (t.includes('success')) {
        return '--color-success';
    }
    if (t.includes('warning')) {
        return '--color-warning';
    }
    if (t.includes('danger') || t.includes('error')) {
        return '--color-danger';
    }
    return `--color-${t.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
}

/**
 * Coerce an arbitrary palette hex into the strict `#rrggbb` form that a native
 * `<input type="color">` requires: prepend `#`, expand `#rgb` shorthand, and
 * drop any alpha channel. Falls back to black for unparseable values.
 */
function normalizeHex(hex: string): string {
    let h = (hex ?? '').trim();
    if (!h.startsWith('#')) {
        h = `#${h}`;
    }
    if (/^#[0-9a-fA-F]{3}$/.test(h)) {
        h = `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`;
    }
    if (/^#[0-9a-fA-F]{8}$/.test(h)) {
        h = h.slice(0, 7);
    }
    return /^#[0-9a-fA-F]{6}$/.test(h) ? h.toLowerCase() : '#000000';
}

function readableTextColor(hex: string): string {
    const color = normalizeHex(hex);
    const linearize = (index: number): number => {
        const channel = parseInt(color.slice(index, index + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };
    const luminance = linearize(1) * 0.2126 + linearize(3) * 0.7152 + linearize(5) * 0.0722;
    return luminance > 0.179 ? '#000000' : '#ffffff';
}

function safeSampleHex(hex: string): string {
    const color = hex.trim();
    return /^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(color) ? color : '#000000';
}

/** Strip markdown code ticks that planners commonly wrap palette tokens in. */
function plainToken(token: string): string {
    return token.replace(/`/g, '').trim();
}

const colorRoles: Record<string, { label: string; usage: string }> = {
    '--color-primary': { label: 'Primary actions', usage: 'Main buttons, links, and active items' },
    '--color-on-primary': { label: 'Text on primary actions', usage: 'Text and icons on primary buttons' },
    '--color-accent': { label: 'Highlights', usage: 'Badges, tags, and highlighted details' },
    '--color-on-accent': { label: 'Text on highlights', usage: 'Text and icons on badges' },
    '--color-surface': { label: 'Background', usage: 'Page and card backgrounds' },
    '--color-text': { label: 'Text', usage: 'Headings and body text' },
    '--color-muted': { label: 'Secondary text', usage: 'Captions, hints, and timestamps' },
    '--color-border': { label: 'Borders', usage: 'Dividers, outlines, and card edges' },
    '--color-success': { label: 'Success', usage: 'Success messages and states' },
    '--color-warning': { label: 'Warning', usage: 'Warning messages and states' },
    '--color-danger': { label: 'Error', usage: 'Errors and destructive actions' },
};

/** Describe where a palette color is used, in plain language rather than design-token jargon. */
function describeColorRole(token: string): { label: string; usage?: string } {
    return colorRoles[cssVarForToken(token)] ?? { label: friendlyToken(token) };
}

/**
 * Turn a raw palette token (`onPrimary`, `on-primary`, `surface`) into a
 * human-readable label for tokens without a known role.
 */
function friendlyToken(token: string): string {
    const spaced = token
        .replace(/[-_]+/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .trim();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
