import mongoose from "mongoose"
import dotenv from "dotenv"
dotenv.config()

let cachedConnection: typeof mongoose | null = null
let connectionPromise: Promise<typeof mongoose> | null = null

const connectDB = async () => {
    if (cachedConnection && mongoose.connection.readyState === 1) {
        return cachedConnection
    }

    if (!process.env.MONGODB_URL) {
        throw new Error("MONGODB_URL is missing")
    }

    if (!connectionPromise) {
        console.log("[DB] Starting MongoDB connection...")
        connectionPromise = mongoose.connect(process.env.MONGODB_URL, {
            dbName: "shohoros",
            serverSelectionTimeoutMS: 10000,
            bufferCommands: false,
        })
    }

    try {
        cachedConnection = await connectionPromise
        console.log("[DB] Connected successfully")
        console.log("[DB] Database:", mongoose.connection.name)
        console.log("[DB] Host:", mongoose.connection.host)
        return cachedConnection
    } catch (error) {
        connectionPromise = null
        if (error instanceof Error) {
            console.error("[DB] Connection failed:", {
                name: error.name,
                message: error.message,
                cause: error.cause,
            })
        } else {
            console.error("[DB] Connection failed:", error)
        }
        throw error
    }
}

export default connectDB