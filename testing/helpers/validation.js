// Small response-shape validators used inside check() predicates.
export const isObjectId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v);
export const isIsoDate = (v) => typeof v === 'string' && !isNaN(Date.parse(v));
export const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;
export const hasKeys = (o, keys) => !!o && typeof o === 'object' && keys.every((k) => k in o);

/** Pagination blocks differ per endpoint; accept any of the shapes the backend uses. */
export function hasPagination(p) {
  if (!p || typeof p !== 'object') return false;
  const pageKey = 'currentPage' in p || 'page' in p;
  const totalKey = ['totalPages', 'totalIssues', 'totalUsers', 'totalNotifications', 'totalStaff', 'total', 'totalProjects'].some((k) => k in p);
  return pageKey && totalKey;
}

/** ApiResponse envelope: { status, data, message, success } */
export function isApiEnvelope(b) {
  return !!b && typeof b === 'object' && typeof b.success === 'boolean' && typeof b.message === 'string' && 'data' in b;
}

/** Error envelope produced by ErrorHandler: { success:false, message, error:[], data:null } */
export function isErrorEnvelope(b) {
  return !!b && b.success === false && typeof b.message === 'string' && Array.isArray(b.error) && b.data === null;
}
