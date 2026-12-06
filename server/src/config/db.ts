import mongoose from "mongoose";
import dotenv from "dotenv"
dotenv.config()

const connectDB = async ()=>{
    try {
        await mongoose.connect(`${process.env.MONGODB_URL}/shohoros`)
            .then(()=>{
                console.log('database is connected at http://localhost:27018')
            })
    } catch (error) {
        console.log('database connection failed')
    }
}

export default connectDB