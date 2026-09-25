import mongoose from 'mongoose';
import dns from 'dns';

export const connectDB = async (customUri) => {
  const uri = customUri || process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/market_project';

  // If using MongoDB Atlas SRV URI, ensure public DNS servers (Google / Cloudflare)
  // are available to avoid Windows/ISP local querySrv ECONNREFUSED issues.
  if (uri.startsWith('mongodb+srv://')) {
    try {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    } catch {
      // Fallback silently if custom DNS cannot be set
    }
  }

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log(`[MongoDB] Connected: ${conn.connection.host} (${conn.connection.name})`);
    return conn;
  } catch (error) {
    console.error(`[MongoDB] Connection Error: ${error.message}`);
    console.warn(`[MongoDB] Ensure MongoDB is reachable or verify MONGODB_URI in .env`);
  }
};
