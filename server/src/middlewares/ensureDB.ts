import { Request, Response, NextFunction } from "express"
import mongoose from "mongoose"
import connectDB from "../config/db.js"

export const ensureDB = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    if (req.path === "/health") {
        return next()
    }

    if (mongoose.connection.readyState === 1) {
        return next()
    }

    try {
        await connectDB()
        return next()
    } catch (error) {
        return res.status(503).json({
            success: false,
            message: "Database connection failed",
            error: error instanceof Error ? error.message : String(error),
        })
    }
}