import { ProjectStatus } from "./adminTypes";
import { IssueCategory, IssueImage, IssueStatus } from "./issueTypes";

export interface DashboardStatistics {
    totalIssues: number;
    pendingIssues: number;
    inProgressIssues: number;
    resolvedIssues: number;
    rejectedIssues: number;
}

export interface IssueDepartment {
    name: string;
    code: string;
}

export interface ProgressUpdate {
    description: string;
    progressPercentage: number;
    workDate: string;
    image: IssueImage[];
}

export interface CompletionSubmission {
    image: IssueImage[];
    description: string;
    submittedBy?: string | null;
    submittedAt?: string | null;
}

export interface CitizenProject {
    _id: string;
    status: ProjectStatus;
    currentProgress: number;
    plannedStartDate: string | null;
    plannedEndDate: string | null;
    completedAt: string | null;
    progressUpdates: ProgressUpdate[];
    completionSubmission: CompletionSubmission;
}

export interface CitizenIssue {
    _id: string;
    title: string;
    description: string;
    category: IssueCategory;
    status: IssueStatus;
    district: string;

    address: {
        street: string;
        city: string;
        postalCode: string;
    };

    image: IssueImage[];

    createdAt: string;
    updatedAt: string;

    department: IssueDepartment | null;
    project: CitizenProject | null;
}

export interface CitizenDashboardData {
    statistics: DashboardStatistics;
    recentIssues: CitizenIssue[];
}

export interface ModeratorCitizenRequest {
    _id: string;
    name: string;
    email: string;
    phoneNumber: string;
    role: "citizen";
    district: string;
    createdAt: string;
    updatedAt: string;
}

export interface ModeratorContractorRequest {
    _id: string;
    companyName: string;
    registrationNumber: string;
    description?: string;

    address: {
        house: string;
        street: string;
        postalCode: string;
        district: string;
    };

    name: string;
    email: string;
    phoneNumber: string;

    createdAt: string;
    updatedAt: string;
}

export interface ModeratorIssue {
    _id: string;
    title: string;
    description: string;

    category: IssueCategory;

    district: string;

    address: {
        street: string;
        city: string;
        postalCode: string;
    };

    location: {
        type: "Point";
        coordinates: [number, number];
    };

    image: {
        url: string;
        publicId: string;
    }[];

    reportedBy: {
        _id: string;
        name: string;
        email: string;
        phoneNumber: string;
    } | null;

    departmentId: string;

    department: {
        _id: string;
        name: string;
        code: string;
    } | null;

    status: IssueStatus;

    projectId: string | null;
    priority?: 1 | 2 | 3 | 4 | 5;

    createdAt: string;
    updatedAt: string;
}

export interface ModeratorStatistics {
    totalCitizenRequests: number;
    totalContractorRequests: number;
    totalIssues: number;

    reportedIssues: number;
    approvedIssues: number;
    rejectedIssues: number;
    inProgressIssues: number;
    resolvedIssues: number;
}

export interface ModeratorDashboardData {
    district: string;

    statistics: ModeratorStatistics;

    citizenRequests: ModeratorCitizenRequest[];
    contractorRequests: ModeratorContractorRequest[];
    issues: ModeratorIssue[];
}

export interface DepartmentInfo {
    _id: string;
    name: string;
    code: string;
    description: string;
}

export interface ProjectUser {
    _id: string;
    name: string;
    email: string;
    phoneNumber: string;
}

export interface ProjectCompany {
    _id: string;
    companyName: string;
}

export interface ProjectProgressUpdate {
    _id: string;
    updatedBy: string;
    description: string;
    image: IssueImage[];
    progressPercentage: number;
    workDate: string;
    createdAt: string;
    updatedAt: string;
}

export interface ProjectCompletionSubmission {
    image: IssueImage[];
    description: string;
    submittedBy: string | null;
    submittedAt: string | null;
}

export interface ProjectIssue {
    _id: string;
    title: string;
    description: string;

    category: IssueCategory;

    district: string;

    address: {
        street: string;
        city: string;
        postalCode: string;
    };

    location: {
        type: "Point";
        coordinates: [number, number];
    };

    image: IssueImage[];

    reportedBy: string;

    departmentId: string;

    status: string;

    projectId: string | null;

    priority?: 1 | 2 | 3 | 4 | 5;

    createdAt: string;
    updatedAt: string;
}

export interface DepartmentProject {
    _id: string;

    issueId: string;
    auctionId: string;

    contractorId: string;
    companyId: string;
    projectStaffId?: string;

    plannedDurationDays: number;
    plannedStartDate: string | null;
    plannedEndDate: string | null;

    status: ProjectStatus;

    progressUpdates: ProjectProgressUpdate[];

    completionSubmission: ProjectCompletionSubmission;

    completedAt: string | null;

    createdAt: string;
    updatedAt: string;

    issue: ProjectIssue;

    contractor: ProjectUser | null;
    projectStaff: ProjectUser | null;
    company: ProjectCompany | null;
}

export interface DepartmentOfficerStatistics {
    totalProjects: number;
    plannedProjects: number;
    inProgressProjects: number;
    workSubmittedProjects: number;
    revisionRequiredProjects: number;
    inspectionFailedProjects: number;
    completedProjects: number;
    cancelledProjects: number;
}

export interface DepartmentOfficerDashboardData {
    district: string;

    department: DepartmentInfo;

    statistics: DepartmentOfficerStatistics;

    projects: DepartmentProject[];
}

export interface CityAdminUser {
  _id: string;
  name: string;
  email: string;
  phoneNumber?: string;
}

export interface CityAdminDepartment {
  _id: string;
  name: string;
  code: string;
}

export interface CityAdminIssueProject {
  _id: string;
  status: string;
  plannedStartDate?: string;
  plannedEndDate?: string;
  completedAt?: string;
}

export interface CityAdminReport {
  _id: string;
  title: string;
  description: string;
  category: string;
  district: string;
  status: string;
  priority: number;
  address: {
    street?: string;
    city?: string;
    postalCode?: string;
  };
  image: string[];
  reportedBy?: CityAdminUser;
  department?: CityAdminDepartment;
  project?: CityAdminIssueProject | null;
  createdAt: string;
  updatedAt: string;
}

export interface CityAdminDepartmentPerformance {
  departmentId: string;
  department: { _id: string; name: string; code: string } | null;
  totalIssues: number;
  pendingIssues: number;
  resolvedIssues: number;
  totalProjects: number;
  completedProjects: number;
}

export interface CityAdminCategoryStats {
  _id: string;
  count: number;
}

export interface CityAdminPriorityStats {
  _id: number | null;
  count: number;
}

export interface CityAdminProjectUser {
  _id: string;
  name: string;
  email: string;
  phoneNumber?: string;
}

export interface CityAdminCompany {
  _id: string;
  companyName: string;
  registrationNumber?: string;
}

export interface CityAdminProgressUpdate {
  _id: string;
  updatedBy: string | CityAdminProjectUser;
  description: string;
  image: string[];
  progressPercentage: number;
  workDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface CityAdminCompletionSubmission {
  image: string[];
  description: string;
  submittedBy: string;
  submittedAt: string;
}

export interface CityAdminProject {
  _id: string;
  issueId: string;
  auctionId?: string;
  selectedBidId?: string;
  contractorId: string | CityAdminProjectUser;
  companyId: string | CityAdminCompany;
  projectStaffId?: string | CityAdminProjectUser;
  plannedDurationDays: number;
  plannedStartDate: string;
  plannedEndDate: string;
  status: string;
  progressUpdates: CityAdminProgressUpdate[];
  completionSubmission?: CityAdminCompletionSubmission | null;
  completedAt?: string | null;
  issue: {
    _id: string;
    title: string;
    description: string;
    category: string;
    district: string;
    status: string;
    image: string[];
    departmentId: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CityAdminOverview {
  totalIssues: number;
  pendingIssues: number;
  resolvedIssues: number;
  rejectedIssues: number;
  totalProjects: number;
  activeProjects: number;
  completedProjects: number;
}

export interface CityAdminIssueStatistics {
  totalIssues: number;
  reported: number;
  underReview: number;
  rejected: number;
  approved: number;
  projectCreated: number;
  inProgress: number;
  awaitingInspection: number;
  revisionRequired: number;
  resolved: number;
  cancelled: number;
}

export interface CityAdminProjectStatistics {
  totalProjects: number;
  planned: number;
  inProgress: number;
  workSubmitted: number;
  inspectionFailed: number;
  revisionRequired: number;
  completed: number;
  cancelled: number;
}

export interface CityAdminDashboardData {
  district: string;
  overview: CityAdminOverview;
  issueStatistics: CityAdminIssueStatistics;
  projectStatistics: CityAdminProjectStatistics;
  categoryStats: CityAdminCategoryStats[];
  priorityStats: CityAdminPriorityStats[];
  departmentPerformance: CityAdminDepartmentPerformance[];
  recentReports: CityAdminReport[];
  pendingReports: CityAdminReport[];
  recentProjects: CityAdminProject[];
}