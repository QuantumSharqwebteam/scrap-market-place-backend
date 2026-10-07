import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import http from 'http';
import productRoutes from './routes/productRoutes.js';
import authRoutes from './routes/authRoutes.js';
import vendorRoutes from './routes/vendorRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import conversationRoutes from './routes/conversationRoutes.js';
import bidRoutes from './routes/bidRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import purchaseHistoryRoutes from './routes/purchaseHistoryRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import lotRoutes from './routes/lotRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import vendorPortalRoutes from './routes/vendorPortalRoutes.js';
import { initSocket } from './socket.js';
import { corsOptions, getAllowedOrigins } from './config/cors.js';
import { errorHandler } from './middleware/errorHandler.js';

// Load environment variables
dotenv.config();

// Ensure critical JWT_SECRET is configured
if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
  console.error('\n❌ FATAL: JWT_SECRET environment variable is not defined in .env');
  console.error('The server cannot start securely without a configured JWT signing secret.\n');
  if (process.env.NODE_ENV !== 'test') {
    process.exit(1);
  }
}

// Password reset emails are sent through Gmail; the credentials must be configured
if (!process.env.EMAIL_USER?.trim() || !process.env.EMAIL_PASS?.trim()) {
  console.error('\n❌ FATAL: EMAIL_USER and EMAIL_PASS environment variables are not defined in .env');
  console.error('They are required to email password reset codes (use a Gmail App Password for EMAIL_PASS).\n');
  if (process.env.NODE_ENV !== 'test') {
    process.exit(1);
  }
}

// In production the browser origin (e.g. the Amplify URL) must be listed in CLIENT_URL
if (process.env.NODE_ENV === 'production' && getAllowedOrigins().length === 0) {
  console.error('CLIENT_URL is not set: every browser request from your frontend will be blocked by CORS.');
  console.error('Set CLIENT_URL to your deployed frontend URL (comma-separate several origins).');
}

// Connect to MongoDB
connectDB();

const app = express();
const httpServer = http.createServer(app);

// Initialize Socket.io
initSocket(httpServer);

// Middleware
app.use(cors(corsOptions));
app.use(express.json());

// API Status Route
app.get('/api/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.status(200).json({
    status: 'ok',
    message: 'Market API is operational',
    database: dbStatus,
  });
});

// Resource Routes
app.use('/api/auth', authRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/bids', bidRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/purchase-history', purchaseHistoryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/lots', lotRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/products', productRoutes);
app.use('/api/vendor-portal', vendorPortalRoutes);
app.use('/api/vendor', vendorPortalRoutes);

// Error handling middleware
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
if (process.env.NODE_ENV !== 'test') {
  httpServer.listen(PORT, () => {
    console.log(`Server & Socket.io running in ${process.env.NODE_ENV || 'development'} mode on http://localhost:${PORT}`);
  });
}

export { httpServer, app };
export default app;
