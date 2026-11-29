export const DASH_ROUTES = {
  moderatorIssues: "/issues",
  moderatorIssue: (id: string) => `/issues/${encodeURIComponent(id)}`,
  moderatorCitizens: "/moderator/requested/citizen",
  moderatorContractors: "/moderator/requested//contractor",
  officerProjects: "/officer/project",
  officerProject: (id: string) => `/officer/project/${encodeURIComponent(id)}`,
  adminIssues: "/admin/issues",
  adminIssue: (id: string) => `/admin/issues/${encodeURIComponent(id)}`,
  adminProject: (id: string) => `/admin/projects/${encodeURIComponent(id)}`,
} as const