import mongoose from "mongoose"
import dotenv from "dotenv"
dotenv.config()

const connectDB = async () => {
    try {
        const mongoURL = process.env.MONGODB_URL

        if (!mongoURL) {
            throw new Error("MONGODB_URL is missing in production")
        }

        await mongoose.connect(mongoURL, {
            dbName: "shohoros",
            serverSelectionTimeoutMS: 10000,
        })

        console.log("MongoDB connected successfully")
        console.log("Database:", mongoose.connection.name)
        console.log("Host:", mongoose.connection.host)

    } catch (error) {
        console.error("MongoDB connection failed:", error)
        throw error
    }
}

export default connectDB