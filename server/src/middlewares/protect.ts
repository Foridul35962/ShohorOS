import ApiErrors from "../helpers/ApiErrors.js";
import AsyncHandler from "../helpers/AsyncHandler.js";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

declare module "express-serve-static-core" {
    interface Request {
        user?: {
            _id: string;
            role:
            | "citizen"
            | "moderator"
            | "department-officer"
            | "city-admin"
            | "contractor"
            | "project-staff"
            | "inspector";
            district: string;
        };
    }
}

const protect = AsyncHandler(async (req, res, next) => {
    const { token } = req.cookies ?? {};

    if (!token) {
        throw new ApiErrors(401, "User is not authenticated");
    }

    const tokenSecret = process.env.TOKEN_SECRET;

    if (!tokenSecret) {
        throw new ApiErrors(500, "Token secret is not configured");
    }

    let decodedToken: jwt.JwtPayload;

    try {
        const decoded = jwt.verify(token, tokenSecret);

        if (typeof decoded === "string") {
            throw new ApiErrors(401, "Invalid authentication token");
        }

        decodedToken = decoded;
    } catch (error: unknown) {
        if (error instanceof ApiErrors) {
            throw error;
        }

        if (
            error instanceof jwt.JsonWebTokenError ||
            error instanceof jwt.TokenExpiredError ||
            error instanceof jwt.NotBeforeError
        ) {
            throw new ApiErrors(401, "Invalid or expired authentication token");
        }

        throw error;
    }

    const { userId, role, district } = decodedToken;

    if (
        typeof userId !== "string" ||
        typeof role !== "string"
    ) {
        throw new ApiErrors(401, "Invalid authentication token");
    }

    if (typeof district !== "string" || !district.trim()) {
        throw new ApiErrors(403, "User is not authorized");
    }

    const roles = [
        "citizen",
        "moderator",
        "department-officer",
        "city-admin",
        "contractor",
        "project-staff",
        "inspector"
    ] as const;

    if (!roles.includes(role as typeof roles[number])) {
        throw new ApiErrors(401, "Invalid authentication role");
    }

    if (!mongoose.isValidObjectId(userId)) {
        throw new ApiErrors(401, "Invalid authentication token");
    }

    req.user = {
        _id: userId,
        role: role as typeof roles[number],
        district
    };
    next();
});

export default protect;