const sidebarEn = {
  title: "Menu",
  navLabel: "Main navigation",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  roles: {
    citizen: "Citizen",
    moderator: "Moderator",
    "department-officer": "Department officer",
    "city-admin": "City admin",
    contractor: "Contractor",
    "project-staff": "Project staff",
    inspector: "Inspector",
  },
  logout: {
    button: "Log out",
    title: "Log out of ShohorOS?",
    text: "You will need to sign in again to continue.",
    confirm: "Yes, log out",
    cancel: "Cancel",
  },
  profile: {
    change: "Change profile photo",
    alt: "Profile photo of {name}",
    title: "Change profile photo",
    text: "Choose a clear photo of yourself. JPG, PNG or WebP, up to 3 MB.",
    choose: "Choose photo",
    chooseAnother: "Choose another photo",
    previewAlt: "Selected photo preview",
    save: "Save photo",
    cancel: "Cancel",
    noFile: "Please choose a photo first.",
    badType: "Only JPG, PNG or WebP images are allowed.",
    tooBig: "The photo must be 3 MB or smaller.",
  },
  links: {
    dashboard: "Dashboard",
    // admin
    adminAddMember: "Add member",
    adminAuctions: "Auctions",
    adminIssues: "All issues",
    adminMembers: "Members",
    adminStartAuction: "Start an auction",
    // contractor
    contractorIssues: "Open issues",
    contractorProjects: "Projects",
    contractorStaff: "Staff",
    contractorAddStaff: "Add staff",
    contractorMyIssues: "My issues",
    // inspector
    inspectorProjects: "Projects",
    inspectorIssues: "All Issues",
    // moderator
    moderatorRequestCitizen: "Citizen requests",
    moderatorRequestContractor: "Contractor requests",
    moderatorReviewIssues: "Review issues",
    // officer
    officerProjects: "Projects",
    officerAllIssues: "All issues",
    officerCreateIssue: "Create issue",
    // staff
    staffProjects: "Projects",
    // citizen
    citizenIssues: "Issues",
    citizenCreateIssue: "Report an issue",
    citizenMyIssues : "My reported issues"
  },
};

export type SidebarLinkKey = keyof typeof sidebarEn.links;
export default sidebarEn;