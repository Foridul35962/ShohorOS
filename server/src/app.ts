import express from "express"
import cors from "cors"
import cookieParser from "cookie-parser"
import { rateLimit } from "express-rate-limit"
import morgan from "morgan"
import errorHandler from "./helpers/ErrorHandler.js"
import authRouter from "./routes/auth.route.js"
import moderatorRouter from "./routes/moderator.route.js"
import adminRouter from "./routes/admin.route.js"
import issueRouter from "./routes/issue.route.js"
import contractorRouter from "./routes/contractor.route.js"
import notificationRouter from "./routes/notification.route.js"
import staffRouter from "./routes/staff.route.js"
import officerRouter from "./routes/officer.route.js"
import inspectorRouter from "./routes/inspector.route.js"
import dashboardRouter from "./routes/dashboard.route.js"
import mongoose from "mongoose"
import connectDB from "./config/db.js"
import { ensureDB } from "./middlewares/ensureDB.js"

const app = express()
app.set("trust proxy", 1)

app.use(cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true
}))

app.use(cookieParser())

app.use(express.json())
app.use(express.urlencoded({ extended: false }))

app.use(morgan("dev"))

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.RATE_LIMIT_MAX ?? 500),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many requests. Please try again later.",
    },
})

app.use(limiter)

app.get("/", (req, res) => {
    res.send("shohorOS server is running...")
})

app.get("/health", async (req, res) => {
    const states: Record<number, string> = {
        0: "disconnected",
        1: "connected",
        2: "connecting",
        3: "disconnecting",
    }

    let dbErrorMessage: string | null = null

    if (mongoose.connection.readyState !== 1) {
        try {
            await connectDB()
        } catch (error) {
            dbErrorMessage = error instanceof Error ? error.message : String(error)
        }
    }

    const readyState = mongoose.connection.readyState

    if (readyState !== 1 || !mongoose.connection.db) {
        return res.status(503).json({
            success: false,
            status: "unhealthy",
            db: states[readyState] ?? "unknown",
            error: dbErrorMessage || "Database is not connected",
            timestamp: new Date().toISOString(),
        })
    }

    try {
        await mongoose.connection.db.admin().ping()

        return res.status(200).json({
            success: true,
            status: "healthy",
            db: "connected",
            timestamp: new Date().toISOString(),
        })
    } catch (error) {
        return res.status(503).json({
            success: false,
            status: "unhealthy",
            db: states[readyState] ?? "error",
            error: error instanceof Error ? error.message : String(error),
            timestamp: new Date().toISOString(),
        })
    }
})

app.use(ensureDB)

app.use("/api/auth", authRouter)
app.use("/api/moderator", moderatorRouter)
app.use("/api/admin", adminRouter)
app.use("/api/issue", issueRouter)
app.use("/api/contractor", contractorRouter)
app.use("/api/notification", notificationRouter)
app.use("/api/staff", staffRouter)
app.use("/api/officer", officerRouter)
app.use("/api/inspector", inspectorRouter)
app.use("/api/dashboard", dashboardRouter)

app.use(errorHandler)

export default app