import mongoose from "mongoose";
import redis from "../config/redis.js";
import ApiErrors from "../helpers/ApiErrors.js";
import ApiResponse from "../helpers/ApiResponse.js";
import AsyncHandler from "../helpers/AsyncHandler.js";
import Projects from "../models/Project.model.js";
import Users from "../models/Users.model.js";
import Issues from "../models/Issues.model.js";
import Inspections from "../models/Inspection.model.js";
import Notifications from "../models/Notification.model.js";
import { NOTIFICATION_TYPES } from "../constant/notification.types.js";
import { PROJECT_STATUS } from "../constant/common.js";

export const getDepartmentProject = AsyncHandler(async (req, res) => {
    const userId = req.user?._id
    const userDistrict = req.user?.district
    const { projectId } = req.params
    if (typeof projectId !== "string" || !projectId) {
        throw new ApiErrors(400, "projectId is required")
    }

    if (!userId || !userDistrict) {
        throw new ApiErrors(401, "user is unauthonticated")
    }

    if (!mongoose.isValidObjectId(projectId)) {
        throw new ApiErrors(400, "Invalid projectId");
    }

    const redisKey = `officer:${userId}:${projectId}`
    const redisProject = await redis.get(redisKey)
    if (redisProject) {
        const projectDatas = JSON.parse(redisProject)

        const { inspections, ...projectData } = projectDatas;

        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    { project: projectData, inspections, totalInspections: inspections.length },
                    "Project monitoring details fetched successfully"
                )
            );
    }

    const [user, project] = await Promise.all([
        Users.findById(userId)
            .select("departmentId"),

        Projects.aggregate([
            {
                $match: {
                    _id: new mongoose.Types.ObjectId(projectId),
                },
            },
            {
                $lookup: {
                    from: Issues.collection.name,
                    localField: "issueId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                title: 1,
                                description: 1,
                                category: 1,
                                district: 1,
                                address: 1,
                                image: 1,
                                status: 1,
                                departmentId: 1,
                            },
                        },
                    ],
                    as: "issue",
                },
            },
            {
                $unwind: "$issue",
            },
            {
                $lookup: {
                    from: Users.collection.name,
                    localField: "contractorId",
                    foreignField: "_id",
                    pipeline: [
                        {
                            $project: {
                                name: 1,
                                email: 1,
                                phoneNumber: 1,
                                "profilePic.url": 1,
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
                $lookup: {
                    from: Inspections.collection.name,
                    localField: "_id",
                    foreignField: "projectId",
                    pipeline: [
                        {
                            $lookup: {
                                from: Users.collection.name,
                                localField: "inspectorId",
                                foreignField: "_id",
                                pipeline: [
                                    {
                                        $project: {
                                            name: 1,
                                            email: 1,
                                            phoneNumber: 1,
                                        },
                                    },
                                ],
                                as: "inspector",
                            },
                        },
                        {
                            $unwind: {
                                path: "$inspector",
                                preserveNullAndEmptyArrays: true,
                            },
                        },
                        {
                            $sort: {
                                visitDate: -1,
                            },
                        },
                    ],
                    as: "inspections",
                },
            },
            {
                $project: {
                    auctionId: 0,
                    selectedBidId: 0,
                    contractorId: 0,
                    companyId: 0,
                    "issue.image.publicId": 0,
                    "progressUpdates.image.publicId": 0,
                    "completionSubmission.image.publicId": 0,
                    "inspections.image.publicId": 0,
                },
            },
        ])
    ])

    const projectDetails = Array.isArray(project) ? project[0] : project;

    if (!projectDetails) {
        throw new ApiErrors(404, "Project not found");
    }

    if (!projectDetails.issue || !projectDetails.issue.departmentId) {
        throw new ApiErrors(404, "project issue is not found")
    }

    if (projectDetails.issue.district.toString() !== userDistrict.toString()) {
        throw new ApiErrors(401, "user is not authorized for this project")
    }

    if (user?.departmentId?.toString() !== projectDetails.issue.departmentId.toString()) {
        throw new ApiErrors(400, "this project is not this officer department")
    }

    await redis.set(redisKey, JSON.stringify(projectDetails), "EX", 600)

    const { inspections, ...projectData } = projectDetails;

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                { project: projectData, inspections, totalInspections: inspections.length },
                "Project monitoring details fetched successfully"
            )
        );
});

export const viewAllAvailableInspector = AsyncHandler(async (req, res) => {
    const officerDistrict = req.user?.district;

    if (!officerDistrict) {
        throw new ApiErrors(400, "Officer district is not assigned");
    }

    const { name } = req.query;

    const busyInspectorIds = await Inspections.distinct("inspectorId", {
        result: null
    });

    // 2. Build query
    const query: Record<string, any> = {
        district: officerDistrict,
        role: "inspector",
        _id: {
            $nin: busyInspectorIds
        }
    };

    // 3. Search by name
    if (typeof name === "string" && name.trim()) {
        const escapedName = name
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        query.name = {
            $regex: escapedName,
            $options: "i"
        };
    }

    // 4. Fetch available inspectors
    const inspectors = await Users.find(query)
        .select("_id name profilePic.url phoneNumber")
        .sort({ name: 1 })
        .limit(5)
        .lean();

    return res.status(200).json(
        new ApiResponse(
            200,
            inspectors,
            "Available inspectors fetched successfully"
        )
    );
});

export const allocateInspectorForProject = AsyncHandler(async (req, res) => {
    const officerId = req.user?._id;

    if (!officerId) {
        throw new ApiErrors(401, "User is unauthorized");
    }

    const { projectId, inspectorId, date } = req.body;

    // 1. Validate required fields
    if (!projectId || !inspectorId || !date) {
        throw new ApiErrors(400, "All fields are required");
    }

    if (
        !mongoose.isValidObjectId(projectId) ||
        !mongoose.isValidObjectId(inspectorId)
    ) {
        throw new ApiErrors(400, "Invalid projectId or inspectorId");
    }

    // 2. Validate inspection date
    const visitDate = new Date(date);

    if (
        Number.isNaN(visitDate.getTime()) ||
        visitDate <= new Date()
    ) {
        throw new ApiErrors(400, "Please provide a valid future inspection date");
    }

    // 3. Fetch officer, project and inspector
    const [officer, project, inspector] = await Promise.all([
        Users.findById(officerId)
            .select("departmentId district"),

        Projects.findById(projectId)
            .populate({
                path: "issueId",
                select: "departmentId district"
            }),

        Users.findById(inspectorId)
            .select("_id name role district")
    ]);

    if (!officer) {
        throw new ApiErrors(404, "Officer not found");
    }

    if (!project) {
        throw new ApiErrors(404, "Project not found");
    }

    if (!inspector) {
        throw new ApiErrors(404, "Inspector not found");
    }

    // 4. Validate project issue
    const projectIssue = project.issueId as unknown as {
        departmentId: typeof officer.departmentId;
        district: string;
    } | null;

    if (!projectIssue) {
        throw new ApiErrors(404, "Project issue not found");
    }

    // 5. Department authorization
    if (
        !officer.departmentId ||
        String(officer.departmentId) !== String(projectIssue.departmentId)
    ) {
        throw new ApiErrors(
            403,
            "Officer does not belong to project department"
        );
    }

    // 6. Inspector validation
    if (inspector.role !== "inspector") {
        throw new ApiErrors(400, "Selected user is not an inspector");
    }

    if (inspector.district !== projectIssue.district) {
        throw new ApiErrors(
            400,
            "Inspector does not belong to project district"
        );
    }

    // 7. Validate project status
    if (project.status !== "WORK_SUBMITTED") {
        throw new ApiErrors(400, "Project work is not submitted");
    }

    // 8. Check existing project inspection
    const [existingProjectInspection, existingInspectorAssignment] = await Promise.all([
        Inspections.findOne({
            projectId,
            result: null
        }),

        Inspections.findOne({
            inspectorId,
            result: null
        })
    ])

    if (existingProjectInspection) {
        throw new ApiErrors(
            409,
            "This project already has a pending inspection"
        );
    }

    // 9. Check inspector availability

    if (existingInspectorAssignment) {
        throw new ApiErrors(
            409,
            "Inspector is already assigned to another project"
        );
    }

    // 10. Create inspection
    let inspection;

    try {
        inspection = await Inspections.create({
            projectId,
            inspectorId,
            visitDate
        });
    } catch (error: any) {
        if (error?.code === 11000) {
            throw new ApiErrors(
                409,
                "Inspector or project already has a pending inspection"
            );
        }

        throw error;
    }

    // 11. Invalidate Redis cache
    await Promise.all([
        redis.del(`officer:${officerId}:${projectId}`),
        redis.del(`staff:project:${project.projectStaffId}:${projectId}`),
        redis.del(`contractor:project:${project.contractorId}:${projectId}`)
    ]);

    // 12. Prepare notifications
    const recipients = [
        {
            recipient: inspectorId,
            title: "New Inspection Assigned",
            message: "You have been assigned a new project inspection."
        },
        {
            recipient: project.contractorId,
            title: "Project Inspection Assigned",
            message: "An inspector has been assigned to inspect your project."
        },
        {
            recipient: project.projectStaffId,
            title: "Project Inspection Assigned",
            message: "An inspector has been assigned to your project."
        }
    ].filter(
        (item, index, arr) =>
            item.recipient &&
            arr.findIndex(
                x => String(x.recipient) === String(item.recipient)
            ) === index
    );

    const notifications = recipients.map(item => ({
        recipient: item.recipient,
        sender: officerId,
        type: NOTIFICATION_TYPES.INSPECTION_ASSIGNED,
        title: item.title,
        message: item.message,
        relatedId: projectId,
        relatedModel: "Project"
    }));

    // 13. Create notifications
    try {
        const createdNotifications = await Notifications.insertMany(
            notifications
        );

        const io = req.app.get("io");

        for (const noti of createdNotifications) {
            io.to(`user:${noti.recipient.toString()}`)
                .emit("updateNotification", noti);
        }
    } catch (error) {
        console.error("Inspection notification failed:", error);
    }

    const finalResponse = {
        _id: inspection._id,
        inspectorId: inspector._id,
        inspector: {
            _id: inspector._id,
            name: inspector.name,
            email: inspector.email,
            phoneNumber: inspector.phoneNumber,
            profilePic: {
                url: inspector.profilePic?.url,
            },
        },
    }

    // 14. Response
    return res.status(201).json(
        new ApiResponse(
            201,
            finalResponse,
            "Inspector allocated successfully"
        )
    );
});

export const getDepartmentAllProject = AsyncHandler(async (req, res) => {
    const userId = req.user?._id;

    if (!userId) {
        throw new ApiErrors(401, "User is unauthorized");
    }

    const user = await Users.findById(userId)
        .select("departmentId")
        .lean();

    if (!user) {
        throw new ApiErrors(404, "User not found");
    }

    if (!user.departmentId) {
        throw new ApiErrors(403, "Department is not assigned");
    }

    // Pagination
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = 10;
    const skip = (page - 1) * limit;

    // Filters
    const search =
        typeof req.query.search === "string"
            ? req.query.search.trim()
            : "";

    const status =
        typeof req.query.status === "string"
            ? req.query.status
            : "ALL";

    if (
        status !== "ALL" &&
        !PROJECT_STATUS.includes(status as any)
    ) {
        throw new ApiErrors(400, "Invalid project status");
    }

    // Escape regex special characters
    const escapedSearch = search.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

    const issueMatch: Record<string, any> = {
        departmentId: user.departmentId,
        projectId: { $ne: null }
    };

    if (escapedSearch) {
        issueMatch.title = {
            $regex: escapedSearch,
            $options: "i"
        };
    }

    const pipeline: any[] = [
        // 1. Get only this department's issues
        {
            $match: issueMatch
        },

        // 2. Join corresponding project
        {
            $lookup: {
                from: Projects.collection.name,
                let: { issueId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $eq: ["$issueId", "$$issueId"]
                            }
                        }
                    },

                    ...(status !== "ALL"
                        ? [
                            {
                                $match: {
                                    status: status
                                }
                            }
                        ]
                        : [])
                ],
                as: "project"
            }
        },

        // 3. Remove issues without matching projects
        {
            $unwind: "$project"
        },

        // 4. Sort latest projects first
        {
            $sort: {
                "project.createdAt": -1
            }
        },

        // 5. Pagination and count in one aggregation
        {
            $facet: {
                metadata: [
                    {
                        $count: "totalProjects"
                    }
                ],

                projects: [
                    {
                        $skip: skip
                    },
                    {
                        $limit: limit
                    },

                    // 6. Return only required fields
                    {
                        $project: {
                            _id: "$project._id",

                            status: "$project.status",

                            plannedDurationDays:
                                "$project.plannedDurationDays",

                            plannedStartDate:
                                "$project.plannedStartDate",

                            plannedEndDate:
                                "$project.plannedEndDate",

                            completedAt:
                                "$project.completedAt",

                            createdAt: "$project.createdAt",
                            updatedAt: "$project.updatedAt",

                            // Latest progress percentage
                            progressPercentage: {
                                $ifNull: [
                                    {
                                        $arrayElemAt: [
                                            "$project.progressUpdates.progressPercentage",
                                            -1
                                        ]
                                    },
                                    0
                                ]
                            },

                            // Issue information
                            issue: {
                                _id: "$_id",
                                title: "$title",
                                category: "$category",
                                address: "$address",
                                location: "$location",

                                // Only image URLs
                                image: {
                                    $map: {
                                        input: {
                                            $ifNull: ["$image", []]
                                        },
                                        as: "img",
                                        in: "$$img.url"
                                    }
                                }
                            }
                        }
                    }
                ]
            }
        }
    ];

    const [result] = await Issues.aggregate(pipeline);

    const totalProjects =
        result?.metadata?.[0]?.totalProjects || 0;

    const totalPages = Math.ceil(totalProjects / limit);

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                projects: result?.projects || [],

                pagination: {
                    totalProjects,
                    currentPage: page,
                    totalPages,
                    limit,
                    hasNextPage: page < totalPages,
                    hasPrevPage: page > 1
                }
            },
            "Department projects fetched successfully"
        )
    );
});