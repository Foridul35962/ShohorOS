import mongoose from "mongoose";
import ApiErrors from "../helpers/ApiErrors.js";
import AsyncHandler from "../helpers/AsyncHandler.js";
import Issues from "../models/Issues.model.js";
import ApiResponse from "../helpers/ApiResponse.js";
import redis from "../config/redis.js";
import RequestUsers from "../models/RequestUsers.model.js";
import RequestCompany from "../models/RequestCompany.model.js";
import Users from "../models/Users.model.js";
import Departments from "../models/Department.model.js";
import Projects from "../models/Project.model.js";
import Inspections from "../models/Inspection.model.js";

export const citizenDashboard = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;
    const userDistrict = req.user?.district;
    const userRole = req.user?.role

    if (!userId || !userDistrict || !userRole) {
        throw new ApiErrors(401, "User is unauthorized");
    }

    if (userRole !== "citizen") {
        throw new ApiErrors(403, "Access denied");
    }

    const citizenId = new mongoose.Types.ObjectId(
        userId.toString()
    );

    const redisKey = `dashboard:${userId}`
    const redisDashboard = await redis.get(redisKey)
    if (redisDashboard) {
        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    JSON.parse(redisDashboard),
                    "Citizen dashboard fetched successfully"
                )
            );
    }

    const dashboard = await Issues.aggregate([
        // Only logged-in citizen's issues
        {
            $match: {
                reportedBy: citizenId,
                district: userDistrict
            }
        },

        {
            $facet: {

                // 1. Dashboard statistics
                statistics: [
                    {
                        $group: {
                            _id: null,

                            totalIssues: {
                                $sum: 1
                            },

                            pendingIssues: {
                                $sum: {
                                    $cond: [
                                        {
                                            $in: [
                                                "$status",
                                                [
                                                    "REPORTED",
                                                    "UNDER_REVIEW",
                                                    "APPROVED",
                                                    "PROJECT_CREATED"
                                                ]
                                            ]
                                        },
                                        1,
                                        0
                                    ]
                                }
                            },

                            inProgressIssues: {
                                $sum: {
                                    $cond: [
                                        {
                                            $in: [
                                                "$status",
                                                [
                                                    "IN_PROGRESS",
                                                    "AWAITING_INSPECTION",
                                                    "REVISION_REQUIRED"
                                                ]
                                            ]
                                        },
                                        1,
                                        0
                                    ]
                                }
                            },

                            resolvedIssues: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$status",
                                                "RESOLVED"
                                            ]
                                        },
                                        1,
                                        0
                                    ]
                                }
                            },

                            rejectedIssues: {
                                $sum: {
                                    $cond: [
                                        {
                                            $in: [
                                                "$status",
                                                [
                                                    "REJECTED",
                                                    "CANCELLED"
                                                ]
                                            ]
                                        },
                                        1,
                                        0
                                    ]
                                }
                            }
                        }
                    },

                    {
                        $project: {
                            _id: 0,
                            totalIssues: 1,
                            pendingIssues: 1,
                            inProgressIssues: 1,
                            resolvedIssues: 1,
                            rejectedIssues: 1
                        }
                    }
                ],

                // 2. Recent issues
                recentIssues: [
                    {
                        $sort: {
                            createdAt: -1
                        }
                    },

                    {
                        $limit: 5
                    },

                    // Department information
                    {
                        $lookup: {
                            from: "departments",
                            localField: "departmentId",
                            foreignField: "_id",
                            pipeline: [
                                {
                                    $project: {
                                        name: 1,
                                        code: 1
                                    }
                                }
                            ],
                            as: "department"
                        }
                    },

                    {
                        $unwind: {
                            path: "$department",
                            preserveNullAndEmptyArrays: true
                        }
                    },

                    // Related project
                    {
                        $lookup: {
                            from: "projects",
                            let: {
                                projectId: "$projectId"
                            },
                            pipeline: [
                                {
                                    $match: {
                                        $expr: {
                                            $and: [
                                                {
                                                    $ne: [
                                                        "$$projectId",
                                                        null
                                                    ]
                                                },
                                                {
                                                    $eq: [
                                                        "$_id",
                                                        "$$projectId"
                                                    ]
                                                }
                                            ]
                                        }
                                    }
                                },

                                {
                                    $project: {
                                        status: 1,
                                        plannedStartDate: 1,
                                        plannedEndDate: 1,
                                        completedAt: 1,

                                        // Latest 3 progress updates
                                        progressUpdates: {
                                            $slice: [
                                                "$progressUpdates",
                                                -3
                                            ]
                                        },

                                        completionSubmission: {
                                            description: 1,
                                            submittedAt: 1,
                                            image: 1
                                        }
                                    }
                                }
                            ],
                            as: "project"
                        }
                    },

                    {
                        $unwind: {
                            path: "$project",
                            preserveNullAndEmptyArrays: true
                        }
                    },

                    // Prepare public project information
                    {
                        $addFields: {
                            "project.currentProgress": {
                                $cond: [
                                    {
                                        $eq: [
                                            "$project.status",
                                            "COMPLETED"
                                        ]
                                    },
                                    100,
                                    {
                                        $ifNull: [
                                            {
                                                $arrayElemAt: [
                                                    "$project.progressUpdates.progressPercentage",
                                                    -1
                                                ]
                                            },
                                            0
                                        ]
                                    }
                                ]
                            }
                        }
                    },

                    // Final response projection
                    {
                        $project: {
                            _id: 1,
                            title: 1,
                            description: 1,
                            category: 1,
                            status: 1,
                            district: 1,
                            address: 1,
                            image: {
                                $map: {
                                    input: "$image",
                                    as: "img",
                                    in: {
                                        url: "$$img.url"
                                    }
                                }
                            },
                            createdAt: 1,
                            updatedAt: 1,

                            department: 1,

                            project: {
                                $cond: [
                                    {
                                        $ne: [
                                            "$project",
                                            null
                                        ]
                                    },
                                    {
                                        _id: "$project._id",
                                        status: "$project.status",
                                        currentProgress: "$project.currentProgress",
                                        plannedStartDate: "$project.plannedStartDate",
                                        plannedEndDate: "$project.plannedEndDate",
                                        completedAt: "$project.completedAt",

                                        progressUpdates: {
                                            $map: {
                                                input: {
                                                    $ifNull: [
                                                        "$project.progressUpdates",
                                                        []
                                                    ]
                                                },
                                                as: "update",
                                                in: {
                                                    description: "$$update.description",
                                                    progressPercentage: "$$update.progressPercentage",
                                                    workDate: "$$update.workDate",
                                                    image: {
                                                        $map: {
                                                            input: "$$update.image",
                                                            as: "img",
                                                            in: {
                                                                url: "$$img.url"
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        },

                                        completionSubmission: {
                                            description: "$project.completionSubmission.description",
                                            submittedAt: "$project.completionSubmission.submittedAt",
                                            image: {
                                                $map: {
                                                    input: {
                                                        $ifNull: [
                                                            "$project.completionSubmission.image",
                                                            []
                                                        ]
                                                    },
                                                    as: "img",
                                                    in: {
                                                        url: "$$img.url"
                                                    }
                                                }
                                            }
                                        }
                                    },
                                    null
                                ]
                            }
                        }
                    }
                ]
            }
        },

        // Default statistics when citizen has no issues
        {
            $project: {
                _id: 0,

                statistics: {
                    $ifNull: [
                        {
                            $arrayElemAt: [
                                "$statistics",
                                0
                            ]
                        },
                        {
                            totalIssues: 0,
                            pendingIssues: 0,
                            inProgressIssues: 0,
                            resolvedIssues: 0,
                            rejectedIssues: 0
                        }
                    ]
                },

                recentIssues: 1
            }
        }
    ]);

    const result = dashboard[0];

    await redis.set(redisKey, JSON.stringify(result), "EX", 600)

    return res.status(200).json(
        new ApiResponse(
            200,
            result,
            "Citizen dashboard fetched successfully"
        )
    );
});

export const moderatorDashboard = AsyncHandler(async (req, res) => {
    const moderatorDistrict = req.user?.district;

    if (!moderatorDistrict) {
        throw new ApiErrors(401, "Moderator district not found");
    }

    const cacheKey = `dashboard:moderator:${moderatorDistrict}`;

    // 1. Redis Cache
    const cachedData = await redis.get(cacheKey);

    if (cachedData) {
        return res.status(200).json(
            new ApiResponse(
                200,
                JSON.parse(cachedData),
                "Moderator dashboard fetched successfully"
            )
        );
    }

    // 2. Aggregation Queries
    const [citizens, contractors, issues] = await Promise.all([
        // Citizen Requests
        RequestUsers.aggregate([
            {
                $match: {
                    district: moderatorDistrict
                }
            },
            {
                $sort: { createdAt: -1 }
            },
            {
                $project: {
                    password: 0,
                    __v: 0
                }
            }
        ]),

        // Contractor Requests
        RequestCompany.aggregate([
            {
                $match: {
                    "address.district": moderatorDistrict
                }
            },
            {
                $sort: { createdAt: -1 }
            },
            {
                $project: {
                    password: 0,
                    __v: 0
                }
            }
        ]),

        // Reported Issues
        Issues.aggregate([
            {
                $match: {
                    district: moderatorDistrict
                }
            },
            {
                $sort: { createdAt: -1 }
            },
            {
                $lookup: {
                    from: "users",
                    localField: "reportedBy",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                name: 1,
                                email: 1,
                                phoneNumber: 1
                            }
                        }
                    ],
                    as: "reportedBy"
                }
            },
            {
                $unwind: {
                    path: "$reportedBy",
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: "departments",
                    localField: "departmentId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                name: 1,
                                code: 1
                            }
                        }
                    ],
                    as: "department"
                }
            },
            {
                $unwind: {
                    path: "$department",
                    preserveNullAndEmptyArrays: true
                }
            }
        ])
    ]);

    // 3. Dashboard Statistics
    const dashboardData = {
        district: moderatorDistrict,

        statistics: {
            totalCitizenRequests: citizens.length,
            totalContractorRequests: contractors.length,
            totalIssues: issues.length,

            reportedIssues: issues.filter(
                issue => issue.status === "REPORTED"
            ).length,

            approvedIssues: issues.filter(
                issue => issue.status === "APPROVED"
            ).length,

            rejectedIssues: issues.filter(
                issue => issue.status === "REJECTED"
            ).length,

            inProgressIssues: issues.filter(
                issue => issue.status === "IN_PROGRESS"
            ).length,

            resolvedIssues: issues.filter(
                issue => issue.status === "RESOLVED"
            ).length
        },

        citizenRequests: citizens,
        contractorRequests: contractors,
        issues
    };

    // 4. Store in Redis (60 seconds)
    await redis.set(
        cacheKey,
        JSON.stringify(dashboardData),
        "EX",
        600
    );

    return res.status(200).json(
        new ApiResponse(
            200,
            dashboardData,
            "Moderator dashboard fetched successfully"
        )
    );
});

export const departmentOfficerDashboard = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;
    const userDistrict = req.user?.district;

    if (!userId || !userDistrict) {
        throw new ApiErrors(401, "User is unauthorized");
    }

    // 1. Redis Cache
    const cacheKey = `dashboard:officer:${userId}`;

    const cachedData = await redis.get(cacheKey);

    if (cachedData) {
        return res.status(200).json(
            new ApiResponse(
                200,
                JSON.parse(cachedData),
                "Department officer dashboard fetched successfully"
            )
        );
    }

    // 2. Get Officer Department
    const userDepartment = await Users.findById(userId)
        .select("departmentId")
        .lean();

    if (!userDepartment?.departmentId) {
        throw new ApiErrors(404, "Department not found");
    }

    const departmentId = userDepartment.departmentId;

    // 3. Aggregation
    const [department, projects] = await Promise.all([
        Departments.findById(departmentId)
            .select("name code description")
            .lean(),

        Projects.aggregate([
            {
                $lookup: {
                    from: "issues",
                    localField: "issueId",
                    foreignField: "_id",
                    as: "issue"
                }
            },
            {
                $unwind: "$issue"
            },
            {
                $match: {
                    "issue.departmentId": departmentId,
                    "issue.district": userDistrict
                }
            },
            {
                $sort: {
                    createdAt: -1
                }
            },
            {
                $lookup: {
                    from: "users",
                    localField: "contractorId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                name: 1,
                                email: 1,
                                phoneNumber: 1
                            }
                        }
                    ],
                    as: "contractor"
                }
            },
            {
                $unwind: {
                    path: "$contractor",
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: "users",
                    localField: "projectStaffId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                name: 1,
                                email: 1,
                                phoneNumber: 1
                            }
                        }
                    ],
                    as: "projectStaff"
                }
            },
            {
                $unwind: {
                    path: "$projectStaff",
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: "companies",
                    localField: "companyId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                companyName: 1
                            }
                        }
                    ],
                    as: "company"
                }
            },
            {
                $unwind: {
                    path: "$company",
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $project: {
                    issueId: 1,
                    auctionId: 1,
                    contractorId: 1,
                    companyId: 1,
                    projectStaffId: 1,
                    plannedDurationDays: 1,
                    plannedStartDate: 1,
                    plannedEndDate: 1,
                    status: 1,

                    // Progress updates: only image URLs
                    progressUpdates: {
                        $map: {
                            input: "$progressUpdates",
                            as: "update",
                            in: {
                                _id: "$$update._id",
                                updatedBy: "$$update.updatedBy",
                                description: "$$update.description",
                                image: {
                                    $map: {
                                        input: "$$update.image",
                                        as: "img",
                                        in: "$$img.url"
                                    }
                                },
                                progressPercentage: "$$update.progressPercentage",
                                workDate: "$$update.workDate",
                                createdAt: "$$update.createdAt",
                                updatedAt: "$$update.updatedAt"
                            }
                        }
                    },

                    // Completion submission: only image URLs
                    completionSubmission: {
                        image: {
                            $map: {
                                input: {
                                    $ifNull: [
                                        "$completionSubmission.image",
                                        []
                                    ]
                                },
                                as: "img",
                                in: "$$img.url"
                            }
                        },
                        description: "$completionSubmission.description",
                        submittedBy: "$completionSubmission.submittedBy",
                        submittedAt: "$completionSubmission.submittedAt"
                    },

                    completedAt: 1,
                    createdAt: 1,
                    updatedAt: 1,

                    // Issue: only image URLs
                    issue: {
                        $mergeObjects: [
                            "$issue",
                            {
                                image: {
                                    $map: {
                                        input: "$issue.image",
                                        as: "img",
                                        in: "$$img.url"
                                    }
                                }
                            }
                        ]
                    },

                    contractor: 1,
                    projectStaff: 1,
                    company: 1
                }
            }
        ])
    ]);

    if (!department) {
        throw new ApiErrors(404, "Department not found");
    }

    // 4. Dashboard Statistics
    const statistics = {
        totalProjects: projects.length,

        plannedProjects: projects.filter(
            p => p.status === "PLANNED"
        ).length,

        inProgressProjects: projects.filter(
            p => p.status === "IN_PROGRESS"
        ).length,

        workSubmittedProjects: projects.filter(
            p => p.status === "WORK_SUBMITTED"
        ).length,

        revisionRequiredProjects: projects.filter(
            p => p.status === "REVISION_REQUIRED"
        ).length,

        inspectionFailedProjects: projects.filter(
            p => p.status === "INSPECTION_FAILED"
        ).length,

        completedProjects: projects.filter(
            p => p.status === "COMPLETED"
        ).length,

        cancelledProjects: projects.filter(
            p => p.status === "CANCELLED"
        ).length
    };

    const dashboardData = {
        district: userDistrict,
        department,
        statistics,
        projects
    };

    // 5. Redis Cache (600 seconds)
    await redis.set(
        cacheKey,
        JSON.stringify(dashboardData),
        "EX",
        600
    );

    return res.status(200).json(
        new ApiResponse(
            200,
            dashboardData,
            "Department officer dashboard fetched successfully"
        )
    );
});

export const cityAdminDashboard = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;
    const userDistrict = req.user?.district;

    if (!userId || !userDistrict) {
        throw new ApiErrors(401, "User is unauthorized");
    }

    // 1. Redis Cache
    const cacheKey = `dashboard:city-admin:${userId}`;

    const cachedData = await redis.get(cacheKey);

    if (cachedData) {
        return res.status(200).json(
            new ApiResponse(
                200,
                JSON.parse(cachedData),
                "City admin dashboard fetched successfully"
            )
        );
    }

    // 2. Aggregation
    const [issueData, projectData] = await Promise.all([

        // =====================================
        // ISSUE AGGREGATION
        // =====================================
        Issues.aggregate([
            {
                $match: {
                    district: userDistrict
                }
            },
            {
                $facet: {

                    // Issue Statistics
                    overview: [
                        {
                            $group: {
                                _id: null,
                                totalIssues: { $sum: 1 },

                                reported: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "REPORTED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                underReview: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "UNDER_REVIEW"] },
                                            1, 0
                                        ]
                                    }
                                },

                                rejected: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "REJECTED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                approved: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "APPROVED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                projectCreated: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "PROJECT_CREATED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                inProgress: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "IN_PROGRESS"] },
                                            1, 0
                                        ]
                                    }
                                },

                                awaitingInspection: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "AWAITING_INSPECTION"] },
                                            1, 0
                                        ]
                                    }
                                },

                                revisionRequired: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "REVISION_REQUIRED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                resolved: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "RESOLVED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                cancelled: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "CANCELLED"] },
                                            1, 0
                                        ]
                                    }
                                }
                            }
                        },
                        {
                            $project: {
                                _id: 0
                            }
                        }
                    ],

                    // Category-wise Reports
                    categoryStats: [
                        {
                            $group: {
                                _id: "$category",
                                count: { $sum: 1 }
                            }
                        },
                        {
                            $sort: { count: -1 }
                        }
                    ],

                    // Priority-wise Reports
                    priorityStats: [
                        {
                            $group: {
                                _id: "$priority",
                                count: { $sum: 1 }
                            }
                        },
                        {
                            $sort: { _id: 1 }
                        }
                    ],

                    // Department-wise Reports
                    departmentStats: [
                        {
                            $group: {
                                _id: "$departmentId",
                                totalIssues: { $sum: 1 },

                                pendingIssues: {
                                    $sum: {
                                        $cond: [
                                            { $in: ["$status", ["REPORTED", "UNDER_REVIEW"]] },
                                            1, 0
                                        ]
                                    }
                                },

                                resolvedIssues: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "RESOLVED"] },
                                            1, 0
                                        ]
                                    }
                                }
                            }
                        },
                        {
                            $lookup: {
                                from: "departments",
                                localField: "_id",
                                foreignField: "_id",
                                pipeline: [
                                    {
                                        $project: {
                                            name: 1,
                                            code: 1
                                        }
                                    }
                                ],
                                as: "department"
                            }
                        },
                        {
                            $unwind: {
                                path: "$department",
                                preserveNullAndEmptyArrays: true
                            }
                        },
                        {
                            $project: {
                                _id: 0,
                                departmentId: "$_id",
                                department: 1,
                                totalIssues: 1,
                                pendingIssues: 1,
                                resolvedIssues: 1
                            }
                        },
                        {
                            $sort: { totalIssues: -1 }
                        }
                    ],

                    // Recent Reports
                    recentReports: [
                        { $sort: { createdAt: -1 } },
                        { $limit: 10 },
                        {
                            $lookup: {
                                from: "users",
                                localField: "reportedBy",
                                foreignField: "_id",
                                pipeline: [{ $project: { _id: 0, name: 1 } }],
                                as: "reportedBy"
                            }
                        },
                        { $unwind: { path: "$reportedBy", preserveNullAndEmptyArrays: true } },
                        {
                            $lookup: {
                                from: "departments",
                                localField: "departmentId",
                                foreignField: "_id",
                                pipeline: [{ $project: { _id: 0, name: 1 } }],
                                as: "department"
                            }
                        },
                        { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } },
                        {
                            $project: {
                                title: 1,
                                category: 1,
                                status: 1,
                                priority: 1,
                                createdAt: 1,
                                reportedBy: 1,
                                department: 1
                            }
                        }
                    ],

                    // Pending Reports
                    pendingReports: [
                        { $match: { status: { $in: ["REPORTED", "UNDER_REVIEW"] } } },
                        { $sort: { createdAt: -1 } },
                        { $limit: 10 },
                        {
                            $lookup: {
                                from: "users",
                                localField: "reportedBy",
                                foreignField: "_id",
                                pipeline: [{ $project: { _id: 0, name: 1 } }],
                                as: "reportedBy"
                            }
                        },
                        { $unwind: { path: "$reportedBy", preserveNullAndEmptyArrays: true } },
                        {
                            $lookup: {
                                from: "departments",
                                localField: "departmentId",
                                foreignField: "_id",
                                pipeline: [{ $project: { _id: 0, name: 1 } }],
                                as: "department"
                            }
                        },
                        { $unwind: { path: "$department", preserveNullAndEmptyArrays: true } },
                        {
                            $project: {
                                title: 1,
                                category: 1,
                                status: 1,
                                priority: 1,
                                createdAt: 1,
                                reportedBy: 1,
                                department: 1
                            }
                        }
                    ]
                }
            }
        ]),

        // =====================================
        // PROJECT AGGREGATION
        // =====================================
        Projects.aggregate([
            {
                $lookup: {
                    from: "issues",
                    localField: "issueId",
                    foreignField: "_id",
                    as: "issue"
                }
            },
            {
                $unwind: "$issue"
            },
            {
                $match: { "issue.district": userDistrict }
            },
            {
                $project: {
                    status: 1,
                    plannedEndDate: 1,
                    companyId: 1,
                    updatedAt: 1,
                    "progressUpdates.progressPercentage": 1,
                    "issue._id": 1,
                    "issue.title": 1,
                    "issue.category": 1,
                    "issue.departmentId": 1
                }
            },
            {
                $facet: {

                    // Project Statistics
                    overview: [
                        {
                            $group: {
                                _id: null,
                                totalProjects: { $sum: 1 },

                                planned: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "PLANNED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                inProgress: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "IN_PROGRESS"] },
                                            1, 0
                                        ]
                                    }
                                },

                                workSubmitted: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "WORK_SUBMITTED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                inspectionFailed: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "INSPECTION_FAILED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                revisionRequired: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "REVISION_REQUIRED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                completed: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "COMPLETED"] },
                                            1, 0
                                        ]
                                    }
                                },

                                cancelled: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "CANCELLED"] },
                                            1, 0
                                        ]
                                    }
                                }
                            }
                        },
                        {
                            $project: {
                                _id: 0
                            }
                        }
                    ],

                    // Department-wise Project Count
                    departmentProjectStats: [
                        {
                            $group: {
                                _id: "$issue.departmentId",
                                totalProjects: { $sum: 1 },
                                completedProjects: {
                                    $sum: {
                                        $cond: [
                                            { $eq: ["$status", "COMPLETED"] },
                                            1, 0
                                        ]
                                    }
                                }
                            }
                        }
                    ],

                    // Recent Projects
                    recentProjects: [
                        { $sort: { updatedAt: -1 } },
                        { $limit: 10 },
                        {
                            $lookup: {
                                from: "companies",
                                localField: "companyId",
                                foreignField: "_id",
                                pipeline: [{ $project: { _id: 0, companyName: 1 } }],
                                as: "company"
                            }
                        },
                        { $unwind: { path: "$company", preserveNullAndEmptyArrays: true } },
                        {
                            $project: {
                                status: 1,
                                plannedEndDate: 1,
                                company: 1,
                                currentProgress: {
                                    $ifNull: [{ $max: "$progressUpdates.progressPercentage" }, 0]
                                },
                                "issue._id": 1,
                                "issue.title": 1,
                                "issue.category": 1
                            }
                        }
                    ]
                }
            }
        ])
    ]);

    // 3. Extract Aggregation Results
    const issueResult = issueData[0] || {};
    const projectResult = projectData[0] || {};

    const issueOverview = issueResult.overview?.[0] || {};
    const projectOverview = projectResult.overview?.[0] || {};

    const departmentStats = issueResult.departmentStats || [];
    const departmentProjectStats =
        projectResult.departmentProjectStats || [];

    // 4. Combine Department Statistics
    const departmentPerformance = departmentStats.map((item: {
        departmentId: unknown;
        [key: string]: unknown;
    }) => {
        const projectStat = departmentProjectStats.find(
            (p: { _id: unknown }) => String(p._id) === String(item.departmentId)
        );

        return {
            ...item,
            totalProjects: projectStat?.totalProjects || 0,
            completedProjects: projectStat?.completedProjects || 0
        };
    });

    // 5. Dashboard Data
    const dashboardData = {
        district: userDistrict,

        overview: {
            totalIssues: issueOverview.totalIssues || 0,
            pendingIssues:
                (issueOverview.reported || 0) +
                (issueOverview.underReview || 0),

            resolvedIssues: issueOverview.resolved || 0,
            rejectedIssues: issueOverview.rejected || 0,

            totalProjects: projectOverview.totalProjects || 0,
            activeProjects:
                (projectOverview.planned || 0) +
                (projectOverview.inProgress || 0) +
                (projectOverview.workSubmitted || 0) +
                (projectOverview.inspectionFailed || 0) +
                (projectOverview.revisionRequired || 0),

            completedProjects: projectOverview.completed || 0
        },

        issueStatistics: {
            ...issueOverview
        },

        projectStatistics: {
            ...projectOverview
        },

        categoryStats: issueResult.categoryStats || [],

        priorityStats: issueResult.priorityStats || [],

        departmentPerformance,

        recentReports: issueResult.recentReports || [],

        pendingReports: issueResult.pendingReports || [],

        recentProjects: projectResult.recentProjects || []
    };

    // 6. Redis Cache (600 seconds)
    await redis.set(
        cacheKey,
        JSON.stringify(dashboardData),
        "EX",
        600
    );

    return res.status(200).json(
        new ApiResponse(
            200,
            dashboardData,
            "City admin dashboard fetched successfully"
        )
    );
});

export const contractorDashboard = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;
    const userDistrict = req.user?.district;

    if (!userId || !userDistrict) {
        throw new ApiErrors(401, "Unauthorized access");
    }

    const cacheKey = `dashboard:contractor:${userId}`;

    const cachedData = await redis.get(cacheKey);

    if (cachedData) {
        return res.status(200).json(
            new ApiResponse(
                200,
                JSON.parse(cachedData),
                "Contractor dashboard fetched successfully"
            )
        );
    }

    const [dashboard] = await Users.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(userId),
                role: "contractor"
            }
        },

        // Company
        {
            $lookup: {
                from: "companies",
                localField: "companyId",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            _id: 0,
                            companyName: 1,
                            "image.url": 1
                        }
                    }
                ],
                as: "company"
            }
        },

        {
            $unwind: {
                path: "$company",
                preserveNullAndEmptyArrays: true
            }
        },

        // Bids
        {
            $lookup: {
                from: "bids",
                let: { contractorId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $eq: ["$contractorId", "$$contractorId"]
                            }
                        }
                    },

                    {
                        $facet: {
                            // Bid statistics
                            stats: [
                                {
                                    $group: {
                                        _id: "$status",
                                        count: { $sum: 1 }
                                    }
                                }
                            ],

                            // Recent bids
                            recent: [
                                { $sort: { submittedAt: -1 } },
                                { $limit: 5 },

                                {
                                    $lookup: {
                                        from: "auctions",
                                        localField: "auctionId",
                                        foreignField: "_id",
                                        pipeline: [
                                            { $project: { _id: 0, issueId: 1, status: 1, deadline: 1 } }
                                        ],
                                        as: "auction"
                                    }
                                },

                                {
                                    $unwind: {
                                        path: "$auction",
                                        preserveNullAndEmptyArrays: true
                                    }
                                },

                                {
                                    $lookup: {
                                        from: "issues",
                                        localField: "auction.issueId",
                                        foreignField: "_id",
                                        pipeline: [
                                            {
                                                $project: {
                                                    title: 1,
                                                    category: 1
                                                }
                                            }
                                        ],
                                        as: "issue"
                                    }
                                },

                                {
                                    $unwind: {
                                        path: "$issue",
                                        preserveNullAndEmptyArrays: true
                                    }
                                },
                                {
                                    $project: {
                                        _id: 1,
                                        proposedBudget: 1,
                                        estimatedDurationDays: 1,
                                        status: 1,
                                        submittedAt: 1,

                                        auction: {
                                            $cond: [
                                                { $gt: ["$auction.deadline", null] },
                                                { status: "$auction.status", deadline: "$auction.deadline" },
                                                null
                                            ]
                                        },

                                        issue: {
                                            $cond: [
                                                { $gt: ["$issue._id", null] },
                                                { _id: "$issue._id", title: "$issue.title", category: "$issue.category" },
                                                null
                                            ]
                                        }
                                    }
                                }
                            ]
                        }
                    }
                ],
                as: "bidData"
            }
        },

        // Projects
        {
            $lookup: {
                from: "projects",
                let: {
                    contractorId: "$_id",
                    companyId: "$companyId"
                },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$contractorId", "$$contractorId"] },
                                    { $eq: ["$companyId", "$$companyId"] }
                                ]
                            }
                        }
                    },

                    {
                        $facet: {
                            // Project statistics
                            stats: [
                                {
                                    $group: {
                                        _id: "$status",
                                        count: { $sum: 1 },
                                        totalProgress: {
                                            $sum: {
                                                $ifNull: [{ $max: "$progressUpdates.progressPercentage" }, 0]
                                            }
                                        }
                                    }
                                }
                            ],

                            // Recent projects
                            recent: [
                                { $sort: { updatedAt: -1 } },
                                { $limit: 5 },

                                {
                                    $lookup: {
                                        from: "issues",
                                        localField: "issueId",
                                        foreignField: "_id",
                                        pipeline: [
                                            {
                                                $project: {
                                                    title: 1,
                                                    category: 1,
                                                    departmentId: 1
                                                }
                                            }
                                        ],
                                        as: "issue"
                                    }
                                },

                                {
                                    $unwind: {
                                        path: "$issue",
                                        preserveNullAndEmptyArrays: true
                                    }
                                },

                                {
                                    $lookup: {
                                        from: "departments",
                                        localField: "issue.departmentId",
                                        foreignField: "_id",
                                        pipeline: [
                                            {
                                                $project: {
                                                    _id: 0,
                                                    name: 1
                                                }
                                            }
                                        ],
                                        as: "department"
                                    }
                                },

                                {
                                    $unwind: {
                                        path: "$department",
                                        preserveNullAndEmptyArrays: true
                                    }
                                },

                                {
                                    $project: {
                                        _id: 1,
                                        status: 1,
                                        plannedEndDate: 1,

                                        progressPercentage: {
                                            $ifNull: [{ $max: "$progressUpdates.progressPercentage" }, 0]
                                        },

                                        issue: {
                                            $cond: [
                                                { $gt: ["$issue._id", null] },
                                                { _id: "$issue._id", title: "$issue.title", category: "$issue.category" },
                                                null
                                            ]
                                        },

                                        department: {
                                            $cond: [
                                                { $gt: ["$department.name", null] },
                                                { name: "$department.name" },
                                                null
                                            ]
                                        }
                                    }
                                }
                            ]
                        }
                    }
                ],
                as: "projectData"
            }
        },

        // Available auctions in contractor's district
        {
            $lookup: {
                from: "auctions",
                let: { district: "$district" },
                pipeline: [
                    {
                        $match: {
                            status: { $in: ["ACTIVE", "SCHEDULED"] }
                        }
                    },

                    {
                        $lookup: {
                            from: "issues",
                            localField: "issueId",
                            foreignField: "_id",
                            pipeline: [
                                {
                                    $project: {
                                        title: 1,
                                        category: 1,
                                        district: 1
                                    }
                                }
                            ],
                            as: "issue"
                        }
                    },

                    { $unwind: "$issue" },

                    {
                        $match: {
                            $expr: {
                                $eq: ["$issue.district", "$$district"]
                            }
                        }
                    },

                    // Sorting needs startsAt, but it won't be returned
                    { $sort: { startsAt: 1 } },
                    { $limit: 5 },

                    {
                        $project: {
                            _id: 1,
                            deadline: 1,
                            status: 1,

                            issue: {
                                _id: "$issue._id",
                                title: "$issue.title",
                                category: "$issue.category"
                            }
                        }
                    }
                ],
                as: "availableAuctions"
            }
        },

        // Final contractor projection
        {
            $project: {
                name: 1,
                district: 1,
                company: 1,
                bidData: 1,
                projectData: 1,
                availableAuctions: 1
            }
        }
    ]);

    if (!dashboard) {
        throw new ApiErrors(404, "Contractor not found");
    }

    // Extract statistics
    const bidStats = dashboard.bidData?.[0]?.stats || [];
    const projectStats = dashboard.projectData?.[0]?.stats || [];

    const getCount = (stats: any[], status: string) =>
        stats.find((item) => item._id === status)?.count || 0;

    const totalBids = bidStats.reduce(
        (sum: number, item: any) => sum + item.count,
        0
    );

    const totalProjects = projectStats.reduce(
        (sum: number, item: any) => sum + item.count,
        0
    );

    const totalProgress = projectStats.reduce(
        (sum: number, item: any) => sum + item.totalProgress,
        0
    );

    // Bid overview
    const bids = {
        total: totalBids,
        submitted: getCount(bidStats, "SUBMITTED"),
        accepted: getCount(bidStats, "ACCEPTED"),
        rejected: getCount(bidStats, "REJECTED"),
        withdrawn: getCount(bidStats, "WITHDRAWN")
    };

    // Project overview
    const projects = {
        total: totalProjects,
        planned: getCount(projectStats, "PLANNED"),
        inProgress: getCount(projectStats, "IN_PROGRESS"),
        workSubmitted: getCount(projectStats, "WORK_SUBMITTED"),
        inspectionFailed: getCount(projectStats, "INSPECTION_FAILED"),
        revisionRequired: getCount(projectStats, "REVISION_REQUIRED"),
        completed: getCount(projectStats, "COMPLETED"),
        cancelled: getCount(projectStats, "CANCELLED"),

        averageProgress: totalProjects
            ? Math.round(totalProgress / totalProjects)
            : 0
    };

    // Final response
    const responseData = {
        contractor: {
            name: dashboard.name,
            district: dashboard.district,
            company: dashboard.company
        },

        overview: {
            bids,
            projects
        },

        recentBids: dashboard.bidData?.[0]?.recent || [],

        recentProjects: dashboard.projectData?.[0]?.recent || [],

        availableAuctions: dashboard.availableAuctions || []
    };

    await redis.set(
        cacheKey,
        JSON.stringify(responseData),
        "EX",
        600
    );

    return res.status(200).json(
        new ApiResponse(
            200,
            responseData,
            "Contractor dashboard fetched successfully"
        )
    );
});

export const staffDashboard = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;

    if (!userId) {
        throw new ApiErrors(401, "Unauthorized access");
    }

    const redisKey = `dashboard:staff:${userId}`
    const redisDashboard = await redis.get(redisKey)
    if (redisDashboard) {
        const responseData = JSON.parse(redisDashboard)
        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    responseData,
                    "Staff dashboard fetched successfully"
                )
            );
    }

    const [dashboardResult] = await Projects.aggregate([
        {
            $match: {
                projectStaffId: new mongoose.Types.ObjectId(userId)
            },
        },
        {
            // Get the latest progress percentage
            $addFields: {
                progressPercentage: {
                    $ifNull: [
                        {
                            $arrayElemAt: [
                                "$progressUpdates.progressPercentage",
                                -1,
                            ],
                        },
                        0,
                    ],
                },
            },
        },
        {
            $facet: {
                // Project statistics
                stats: [
                    {
                        $group: {
                            _id: null,

                            total: { $sum: 1 },

                            planned: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "PLANNED"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            inProgress: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "IN_PROGRESS"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            workSubmitted: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "WORK_SUBMITTED"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            inspectionFailed: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "INSPECTION_FAILED"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            revisionRequired: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "REVISION_REQUIRED"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            completed: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "COMPLETED"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            cancelled: {
                                $sum: {
                                    $cond: [
                                        { $eq: ["$status", "CANCELLED"] },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            averageProgress: {
                                $avg: "$progressPercentage",
                            },
                        },
                    },
                    {
                        $project: {
                            _id: 0,
                            total: 1,
                            planned: 1,
                            inProgress: 1,
                            workSubmitted: 1,
                            inspectionFailed: 1,
                            revisionRequired: 1,
                            completed: 1,
                            cancelled: 1,
                            averageProgress: {
                                $round: [
                                    { $ifNull: ["$averageProgress", 0] },
                                    2,
                                ],
                            },
                        },
                    },
                ],

                // Recently allocated projects
                recentProjects: [
                    {
                        $sort: {
                            updatedAt: -1,
                        },
                    },
                    {
                        $limit: 5,
                    },

                    // Issue details
                    {
                        $lookup: {
                            from: "issues",
                            localField: "issueId",
                            foreignField: "_id",
                            pipeline: [
                                {
                                    $project: {
                                        title: 1,
                                        category: 1,
                                        priority: 1,
                                        status: 1,
                                        departmentId: 1,
                                    },
                                },
                            ],
                            as: "issue",
                        },
                    },
                    {
                        $unwind: {
                            path: "$issue",
                            preserveNullAndEmptyArrays: true,
                        },
                    },

                    // Department details
                    {
                        $lookup: {
                            from: "departments",
                            localField: "issue.departmentId",
                            foreignField: "_id",
                            pipeline: [
                                {
                                    $project: {
                                        name: 1,
                                        code: 1,
                                    },
                                },
                            ],
                            as: "department",
                        },
                    },
                    {
                        $unwind: {
                            path: "$department",
                            preserveNullAndEmptyArrays: true,
                        },
                    },

                    // Contractor details
                    {
                        $lookup: {
                            from: "users",
                            localField: "contractorId",
                            foreignField: "_id",
                            pipeline: [
                                {
                                    $project: {
                                        name: 1,
                                    },
                                },
                            ],
                            as: "contractor",
                        },
                    },
                    {
                        $unwind: {
                            path: "$contractor",
                            preserveNullAndEmptyArrays: true,
                        },
                    },

                    {
                        $project: {
                            _id: 1,
                            status: 1,
                            plannedStartDate: 1,
                            plannedEndDate: 1,
                            plannedDurationDays: 1,
                            progressPercentage: 1,
                            updatedAt: 1,

                            issue: {
                                _id: "$issue._id",
                                title: "$issue.title",
                                category: "$issue.category",
                                priority: "$issue.priority",
                                status: "$issue.status",
                            },

                            department: {
                                name: "$department.name",
                                code: "$department.code",
                            },

                            contractor: {
                                name: "$contractor.name",
                            },
                        },
                    },
                ],
            },
        },
    ]);

    const stats = dashboardResult?.stats?.[0] ?? {
        total: 0,
        planned: 0,
        inProgress: 0,
        workSubmitted: 0,
        inspectionFailed: 0,
        revisionRequired: 0,
        completed: 0,
        cancelled: 0,
        averageProgress: 0,
    };

    const responseData = {
        overview: stats,
        recentProjects: dashboardResult?.recentProjects ?? [],
    };

    await redis.set(redisKey,
        JSON.stringify(responseData),
        "EX", 600
    )

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                responseData,
                "Staff dashboard fetched successfully"
            )
        );
});

export const inspectorDashboard = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;

    if (!userId) {
        throw new ApiErrors(401, "Unauthorized access");
    }

    const redisKey = `dashboard:inspector:${userId}`;

    const redisDashboard = await redis.get(redisKey);

    if (redisDashboard) {
        return res.status(200).json(
            new ApiResponse(
                200,
                JSON.parse(redisDashboard),
                "Inspector dashboard fetched successfully"
            )
        );
    }

    const [dashboard] = await Inspections.aggregate([
        // Only this inspector's allocated inspections
        {
            $match: {
                inspectorId: new mongoose.Types.ObjectId(userId),
            },
        },

        // Latest inspection first for each project
        {
            $sort: {
                visitDate: -1,
                createdAt: -1,
                _id: -1,
            },
        },

        // Group multiple inspections of the same project
        {
            $group: {
                _id: "$projectId",

                latestInspection: {
                    $first: "$$ROOT"
                },
                inspections: {
                    $push: "$$ROOT"
                },

                totalInspections: {
                    $sum: 1
                }
            }
        },

        // Get project details
        {
            $lookup: {
                from: "projects",
                localField: "_id",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            issueId: 1,
                            contractorId: 1,
                            companyId: 1,
                            projectStaffId: 1,
                            status: 1,
                            plannedStartDate: 1,
                            plannedEndDate: 1,
                            progressUpdates: 1,
                            updatedAt: 1,
                        },
                    },
                ],
                as: "project",
            },
        },

        // Ignore deleted/missing projects
        {
            $unwind: "$project",
        },

        // Latest project progress
        {
            $addFields: {
                progressPercentage: {
                    $ifNull: [
                        {
                            $arrayElemAt: [
                                "$project.progressUpdates.progressPercentage",
                                -1,
                            ],
                        },
                        0,
                    ],
                },
            },
        },

        // Issue details
        {
            $lookup: {
                from: "issues",
                localField: "project.issueId",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            title: 1,
                            category: 1,
                            priority: 1,
                            status: 1,
                            departmentId: 1,
                            address: 1,
                        },
                    },
                ],
                as: "issue",
            },
        },
        {
            $unwind: {
                path: "$issue",
                preserveNullAndEmptyArrays: true,
            },
        },

        // Department details
        {
            $lookup: {
                from: "departments",
                localField: "issue.departmentId",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            name: 1,
                            code: 1,
                        },
                    },
                ],
                as: "department",
            },
        },
        {
            $unwind: {
                path: "$department",
                preserveNullAndEmptyArrays: true,
            },
        },

        // Contractor details
        {
            $lookup: {
                from: "users",
                localField: "project.contractorId",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            name: 1,
                        },
                    },
                ],
                as: "contractor",
            },
        },
        {
            $unwind: {
                path: "$contractor",
                preserveNullAndEmptyArrays: true,
            },
        },

        // Company details
        {
            $lookup: {
                from: "companies",
                localField: "project.companyId",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            companyName: 1,
                            "image.url": 1,
                        },
                    },
                ],
                as: "company",
            },
        },
        {
            $unwind: {
                path: "$company",
                preserveNullAndEmptyArrays: true,
            },
        },

        {
            $facet: {
                // Dashboard statistics
                stats: [
                    {
                        $group: {
                            _id: null,

                            totalAllocatedProjects: {
                                $sum: 1,
                            },

                            totalInspectionRecords: {
                                $sum: "$totalInspections",
                            },

                            pendingReviews: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$latestInspection.result",
                                                null,
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            reviewedProjects: {
                                $sum: {
                                    $cond: [
                                        {
                                            $ne: [
                                                "$latestInspection.result",
                                                null,
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            passed: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$latestInspection.result",
                                                "PASSED",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            needsReinspection: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$latestInspection.result",
                                                "NEEDS_REINSPECTION",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            planned: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$project.status",
                                                "PLANNED",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            inProgress: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$project.status",
                                                "IN_PROGRESS",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            workSubmitted: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$project.status",
                                                "WORK_SUBMITTED",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            revisionRequired: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$project.status",
                                                "REVISION_REQUIRED",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },

                            completed: {
                                $sum: {
                                    $cond: [
                                        {
                                            $eq: [
                                                "$project.status",
                                                "COMPLETED",
                                            ],
                                        },
                                        1,
                                        0,
                                    ],
                                },
                            },
                        },
                    },
                    {
                        $project: {
                            _id: 0,
                            totalAllocatedProjects: 1,
                            totalInspectionRecords: 1,
                            pendingReviews: 1,
                            reviewedProjects: 1,
                            passed: 1,
                            needsReinspection: 1,
                            planned: 1,
                            inProgress: 1,
                            workSubmitted: 1,
                            revisionRequired: 1,
                            completed: 1,
                        },
                    },
                ],

                // All recent allocated projects
                recentProjects: [
                    {
                        $sort: {
                            "project.updatedAt": -1,
                        },
                    },
                    {
                        $limit: 10,
                    },
                    {
                        $project: {
                            _id: "$project._id",
                            status: "$project.status",
                            plannedStartDate: "$project.plannedStartDate",
                            plannedEndDate: "$project.plannedEndDate",
                            progressPercentage: 1,
                            totalInspections: 1,

                            latestInspection: {
                                result: "$latestInspection.result",
                                createdAt: "$latestInspection.createdAt",
                            },

                            issue: {
                                _id: "$issue._id",
                                title: "$issue.title",
                                category: "$issue.category",
                                priority: "$issue.priority",
                                status: "$issue.status",
                                address: "$issue.address",
                            },

                            department: {
                                name: "$department.name",
                                code: "$department.code",
                            },

                            contractor: {
                                name: "$contractor.name",
                            },

                            company: {
                                companyName: "$company.companyName",
                                image: "$company.image",
                            },
                        },
                    },
                ],

                // Projects that have already been reviewed
                recentReviews: [
                    {
                        $unwind: "$inspections"
                    },
                    {
                        $match: {
                            "inspections.result": {
                                $ne: null
                            }
                        }
                    },
                    {
                        $sort: {
                            "inspections.createdAt": -1
                        }
                    },
                    {
                        $limit: 10
                    },
                    {
                        $project: {
                            _id: "$project._id",
                            projectStatus: "$project.status",

                            // Individual inspection result
                            result: "$inspections.result",
                            reviewedAt: "$inspections.createdAt",
                            correctionNote: "$inspections.correctionNote",
                            findings: "$inspections.findings",
                            reinspectionRequired: "$inspections.reinspectionRequired",

                            issue: {
                                _id: "$issue._id",
                                title: "$issue.title",
                                category: "$issue.category"
                            },

                            contractor: {
                                name: "$contractor.name"
                            }
                        }
                    }
                ],
            },
        },
    ]);

    const overview = dashboard?.stats?.[0] ?? {
        totalAllocatedProjects: 0,
        totalInspectionRecords: 0,
        pendingReviews: 0,
        reviewedProjects: 0,
        passed: 0,
        needsReinspection: 0,
        planned: 0,
        inProgress: 0,
        workSubmitted: 0,
        revisionRequired: 0,
        completed: 0,
    };

    const responseData = {
        overview,
        recentProjects: dashboard?.recentProjects ?? [],
        recentReviews: dashboard?.recentReviews ?? [],
    };

    await redis.set(
        redisKey,
        JSON.stringify(responseData),
        "EX",
        600
    );

    return res.status(200).json(
        new ApiResponse(
            200,
            responseData,
            "Inspector dashboard fetched successfully"
        )
    );
});