// Static test data shared by scenarios: role names, the primary account of each role (from the generated
// config/test-users.json) and the credentials helper. Everything here belongs to the isolated K6 database only.
import { testUsers, PASSWORD } from './config.js';

export const ROLES = ['citizen', 'moderator', 'departmentOfficer', 'cityAdmin', 'contractor', 'projectStaff', 'inspector'];

/** { email, password, role } of the primary account for a role key from ROLES (or an *OtherDistrict extra). */
export function credentials(roleKey) {
  const u = testUsers[roleKey];
  if (!u) throw new Error(`no test user for role ${roleKey}; run node testing/scripts/seed.mjs`);
  return { email: u.email, password: PASSWORD, role: u.role || roleKey };
}
