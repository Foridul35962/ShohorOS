// role-based suite: composes every role flow (see utils/suite.js for the load shape of this profile).
import { suiteOptions, suiteSetup } from '../utils/suite.js';
import { makeHandleSummary } from '../utils/report.js';

export * from '../scenarios/index.js';
export const options = suiteOptions('role-based');
export const setup = suiteSetup;
export const handleSummary = makeHandleSummary('role-based');
