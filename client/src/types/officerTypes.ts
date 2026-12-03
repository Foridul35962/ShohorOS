import { ProjectStatus } from "./adminTypes";
import { IssueCategory } from "./issueTypes";

export interface allocatedInspectorTypes {
    projectId: string;
    inspectorId: string;
    date: string;
}

export interface availableInspectorTypes {
    _id: string;
    name: string;
    profilePic?: {
        url?: string;
    };
    phoneNumber: string;
}

export interface DepartmentProject {
    _id: string;
    status: ProjectStatus;

    plannedDurationDays: number;
    plannedStartDate: string | null;
    plannedEndDate: string | null;

    completedAt: string | null;

    progressPercentage: number;

    createdAt: string;
    updatedAt: string;

    issue: {
        _id: string;
        title: string;
        category: IssueCategory;

        address: {
            street: string;
            city: string;
            postalCode: string;
        };

        location: {
            type: "Point";
            coordinates: [number, number];
        };

        image: string[];
    };
}

export interface ProjectPagination {
    totalProjects: number;
    currentPage: number;
    totalPages: number;
    limit: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
}

export interface DepartmentProjectResponse {
    projects: DepartmentProject[];
    pagination: ProjectPagination;
}