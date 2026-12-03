/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Offline interpreter for the shipped `azure-builder-deploy` eligibility rules
 * (`resources/agents/azure-builder-deploy/references/eligibility-rules.json`).
 *
 * The agent applies those rules by reading the project; this runs the same rules
 * over the fixture file trees in `evals/builder-deploy/scenarios.json`, so a rule
 * edit that changes a scenario's verdict fails `eval:drift`.
 */
import * as fs from "node:fs";
import * as path from "node:path";

export interface BuilderBlocker {
    id: string;
    reason: string;
    files?: string[];
    dependencies?: string[];
}

export interface BuilderKindRule {
    files?: string[];
    dependencies?: string[];
}

export interface BuilderShape {
    id: string;
    static: number;
    web: number;
    reason: string;
}

export interface BuilderEligibilityRules {
    ignoreDirectories: string[];
    componentMarkers: string[];
    blockers: BuilderBlocker[];
    kinds: { web: BuilderKindRule; static: BuilderKindRule };
    platforms: Record<string, string>;
    shapes: BuilderShape[];
    noShape: { id: string; reason: string };
}

export interface BuilderComponent {
    directory: string;
    kind: "static" | "web";
    platform: string | null;
}

export interface BuilderVerdict {
    id: string;
    eligible: boolean;
    reason: string;
    components: BuilderComponent[];
}

/** Project files keyed by forward-slash relative path. */
export type FileTree = Record<string, string>;

interface Scenario {
    id: string;
    description: string;
    expect: { id: string; eligible: boolean; components?: string[] };
    files: FileTree;
}

function globToRegExp(glob: string): RegExp {
    const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
    return new RegExp(`^${escaped}$`, "i");
}

function matchesAny(name: string, globs: readonly string[] | undefined): boolean {
    return (globs ?? []).some(glob => globToRegExp(glob).test(name));
}

function dirOf(file: string): string {
    const index = file.lastIndexOf("/");
    return index < 0 ? "" : file.slice(0, index);
}

function baseName(file: string): string {
    return file.slice(file.lastIndexOf("/") + 1);
}

/** Dependency names declared by one manifest file. Unparseable files declare none. */
export function declaredDependencies(file: string, content: string): string[] {
    const name = baseName(file).toLowerCase();
    if (name === "package.json") {
        try {
            const parsed = JSON.parse(content) as Record<string, unknown>;
            return ["dependencies", "devDependencies"].flatMap(key => {
                const section = parsed[key];
                return section && typeof section === "object" ? Object.keys(section) : [];
            });
        } catch {
            return [];
        }
    }
    if (name === "requirements.txt") {
        return content.split(/\r?\n/)
            .map(line => line.replace(/#.*/, "").trim())
            .filter(line => line && !line.startsWith("-"))
            .map(line => line.split(/[\s<>=~![;]/)[0]);
    }
    if (name === "pyproject.toml") {
        return [...content.matchAll(/["']([A-Za-z0-9_.-]+)\s*(?:\[[^\]]*\])?\s*(?:[<>=~!][^"']*)?["']/g)].map(m => m[1]);
    }
    if (name.endsWith(".csproj")) {
        return [
            ...[...content.matchAll(/<PackageReference\s+Include="([^"]+)"/g)].map(m => m[1]),
            ...[...content.matchAll(/<Project\s+Sdk="([^"]+)"/g)].map(m => m[1]),
        ];
    }
    return [];
}

function hasDependency(deps: readonly string[], wanted: readonly string[] | undefined): boolean {
    const lower = new Set(deps.map(d => d.toLowerCase()));
    return (wanted ?? []).some(w => lower.has(w.toLowerCase()));
}

/** Applies the eligibility rules to a project file tree. */
export function evaluateBuilderEligibility(files: FileTree, rules: BuilderEligibilityRules): BuilderVerdict {
    const ignored = new Set(rules.ignoreDirectories.map(d => d.toLowerCase()));
    const paths = Object.keys(files)
        .map(p => p.replace(/\\/g, "/").replace(/^\.\//, ""))
        .filter(p => !p.split("/").slice(0, -1).some(segment => ignored.has(segment.toLowerCase())));

    const depsByDir = new Map<string, string[]>();
    for (const file of paths) {
        const deps = declaredDependencies(file, files[file] ?? "");
        depsByDir.set(dirOf(file), [...(depsByDir.get(dirOf(file)) ?? []), ...deps]);
    }
    const allDeps = [...depsByDir.values()].flat();

    for (const blocker of rules.blockers) {
        if (paths.some(p => matchesAny(baseName(p), blocker.files)) || hasDependency(allDeps, blocker.dependencies)) {
            return { id: blocker.id, eligible: false, reason: blocker.reason, components: [] };
        }
    }

    const markerDirs = [...new Set(paths.filter(p => matchesAny(baseName(p), rules.componentMarkers)).map(dirOf))]
        .sort((a, b) => a.length - b.length || a.localeCompare(b));
    const components: BuilderComponent[] = [];
    for (const dir of markerDirs) {
        const names = paths.filter(p => dirOf(p) === dir).map(baseName);
        const deps = depsByDir.get(dir) ?? [];
        const matches = (rule: BuilderKindRule): boolean =>
            names.some(n => matchesAny(n, rule.files)) || hasDependency(deps, rule.dependencies);
        const kind = matches(rules.kinds.web) ? "web" : matches(rules.kinds.static) ? "static" : undefined;
        if (!kind) {
            continue;
        }
        const onlyHtml = names.filter(n => matchesAny(n, rules.componentMarkers)).every(n => n.toLowerCase() === "index.html");
        const nested = components.some(c => c.directory === "" || dir.startsWith(`${c.directory}/`));
        if (kind === "static" && onlyHtml && nested) {
            continue;
        }
        const platformKey = Object.keys(rules.platforms).find(glob => names.some(n => matchesAny(n, [glob])));
        components.push({ directory: dir, kind, platform: platformKey ? rules.platforms[platformKey] : null });
    }

    const staticCount = components.filter(c => c.kind === "static").length;
    const webCount = components.filter(c => c.kind === "web").length;
    const shape = rules.shapes.find(s => s.static === staticCount && s.web === webCount);
    return shape
        ? { id: shape.id, eligible: true, reason: shape.reason, components }
        : { id: rules.noShape.id, eligible: false, reason: rules.noShape.reason, components };
}

/**
 * Runs every fixture scenario against the shipped rules. Returns human-readable
 * failures and the scenarios that passed.
 */
export function runBuilderEligibilityFixtures(repoRoot: string): { failures: string[]; checked: string[] } {
    const rulesPath = path.join(repoRoot, "resources", "agents", "azure-builder-deploy", "references", "eligibility-rules.json");
    const scenariosPath = path.join(repoRoot, "evals", "builder-deploy", "scenarios.json");
    const failures: string[] = [];
    const checked: string[] = [];
    if (!fs.existsSync(rulesPath) || !fs.existsSync(scenariosPath)) {
        return { failures: [`builder-eligibility: ${path.relative(repoRoot, fs.existsSync(rulesPath) ? scenariosPath : rulesPath)} is missing`], checked };
    }
    const rules = JSON.parse(fs.readFileSync(rulesPath, "utf8")) as BuilderEligibilityRules;
    const { scenarios } = JSON.parse(fs.readFileSync(scenariosPath, "utf8")) as { scenarios: Scenario[] };
    for (const scenario of scenarios) {
        const verdict = evaluateBuilderEligibility(scenario.files, rules);
        const actualComponents = verdict.components.map(c => `${c.kind}:${c.directory || "."}`).sort();
        const expectedComponents = scenario.expect.components ? [...scenario.expect.components].sort() : undefined;
        const ok = verdict.id === scenario.expect.id
            && verdict.eligible === scenario.expect.eligible
            && (!expectedComponents || JSON.stringify(expectedComponents) === JSON.stringify(actualComponents));
        if (ok) {
            checked.push(`builder-eligibility ${scenario.id}: ${verdict.id} ${verdict.eligible ? "eligible" : "not eligible"}`);
        } else {
            failures.push(
                `builder-eligibility ${scenario.id} (${scenario.description}): expected ${scenario.expect.id} `
                + `${scenario.expect.eligible ? "eligible" : "not eligible"}${expectedComponents ? ` [${expectedComponents.join(", ")}]` : ""}, `
                + `got ${verdict.id} ${verdict.eligible ? "eligible" : "not eligible"} [${actualComponents.join(", ")}]: ${verdict.reason}`,
            );
        }
    }
    return { failures, checked };
}
