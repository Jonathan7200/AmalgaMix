// imports
import dotenv from "dotenv";
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
import mongoose from "mongoose";

mongoose.set("debug", true);

// connecting to database: checking to make sure it connects properly
const connectDB = async () => {
    try {
        // const conn = await mongoose.connect(config.env.MONGO, {
        //     //must add in order to not get any error messages:
        //     useUnifiedTopology: true,
        //     useNewUrlParser: true
        // });
        const mongoUri = process.env.MONGO_URI || process.env.MONGO;
        if (!mongoUri) {
            throw new Error("MONGO_URI is not set in environment.");
        }
        const conn = await mongoose.connect(mongoUri);
        console.log(`mongo database is connected!!! ${conn.connection.host} `);
    } catch (error) {
        console.error(`Error: ${error} `);
    }
};


export default {
    connectDB
};
