import mongoose from "mongoose"
import dotenv from "dotenv"
dotenv.config()

const connectDB = async () => {
    try {
        console.log("[DB] Starting MongoDB connection...")
        console.log("[DB] MONGODB_URL exists:", Boolean(process.env.MONGODB_URL))

        if (!process.env.MONGODB_URL) {
            throw new Error("MONGODB_URL is missing")
        }

        await mongoose.connect(process.env.MONGODB_URL, {
            dbName: "shohoros",
            serverSelectionTimeoutMS: 10000,
        })

        console.log("[DB] Connected successfully")
        console.log("[DB] Database:", mongoose.connection.name)
        console.log("[DB] Host:", mongoose.connection.host)

    } catch (error) {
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