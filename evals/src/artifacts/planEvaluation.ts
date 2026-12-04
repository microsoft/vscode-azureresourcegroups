/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ArtifactValidationIssue, ArtifactValidationResult } from './validationTypes.ts';

export function validatePlanEvaluationContract(
    expectedFrontend: boolean,
    generatedFrontend: boolean,
): ArtifactValidationResult {
    const issues: ArtifactValidationIssue[] = [];
    if (expectedFrontend !== generatedFrontend) {
        issues.push({
            code: 'frontendIntentMismatch',
            path: 'plan.appType',
            message: expectedFrontend
                ? 'Scenario requires a frontend, but the generated plan is API-only or a background worker.'
                : 'Scenario is backend-only, but the generated plan includes a frontend.',
        });
    }
    return {
        valid: issues.length === 0,
        issues,
    };
}
