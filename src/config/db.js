import mongoose from 'mongoose';

export const connectDB = async (customUri) => {
  const uri = customUri || process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/market_project';
  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of hanging
    });
    console.log(`[MongoDB] Connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    console.error(`[MongoDB] Connection Warning: ${error.message}`);
    console.warn(`[MongoDB] Running in offline database mode. Ensure MongoDB is running locally or provide a valid MONGODB_URI in .env`);
  }
};
