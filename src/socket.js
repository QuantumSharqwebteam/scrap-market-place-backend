import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from './models/User.js';

let io = null;

/**
 * Initialize Socket.io server with authentication and room management
 * @param {import('http').Server} httpServer
 */
export const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
    pingTimeout: 60000,
  });

  // Socket authentication middleware
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.split(' ')[1] ||
        socket.handshake.query?.token;

      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }

      const jwtSecret = process.env.JWT_SECRET;
      if (!jwtSecret) {
        return next(new Error('Authentication error: Server JWT_SECRET is not configured'));
      }

      const decoded = jwt.verify(token, jwtSecret);

      const user = await User.findById(decoded.id).select('-password');
      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }
      if (user.accessRevoked) {
        return next(new Error('Authentication error: Access revoked'));
      }

      socket.user = user;
      next();
    } catch (err) {
      next(new Error(`Authentication error: ${err.message}`));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    console.log(`🔌 Socket connected: ${socket.user.fullName} (${userId}) [Socket ID: ${socket.id}]`);

    // Join personal user room for direct notifications
    socket.join(`user_${userId}`);

    // Join a specific conversation room
    socket.on('join_conversation', (conversationId) => {
      if (conversationId) {
        const roomName = `conversation_${conversationId}`;
        socket.join(roomName);
        console.log(`👤 User ${socket.user.fullName} joined room: ${roomName}`);
      }
    });

    // Leave a specific conversation room
    socket.on('leave_conversation', (conversationId) => {
      if (conversationId) {
        const roomName = `conversation_${conversationId}`;
        socket.leave(roomName);
        console.log(`👋 User ${socket.user.fullName} left room: ${roomName}`);
      }
    });

    // Typing indicators
    socket.on('typing', ({ conversationId }) => {
      if (conversationId) {
        socket.to(`conversation_${conversationId}`).emit('user_typing', {
          conversationId,
          userId,
          userName: socket.user.fullName,
        });
      }
    });

    socket.on('stop_typing', ({ conversationId }) => {
      if (conversationId) {
        socket.to(`conversation_${conversationId}`).emit('user_stop_typing', {
          conversationId,
          userId,
        });
      }
    });

    socket.on('disconnect', () => {
      console.log(`🔌 Socket disconnected: ${socket.user?.fullName} [Socket ID: ${socket.id}]`);
    });
  });

  return io;
};

/**
 * Retrieve active Socket.io instance
 */
export const getIO = () => {
  return io;
};

/**
 * Emit event to a specific conversation room
 */
export const emitToConversation = (conversationId, event, data) => {
  if (io && conversationId) {
    io.to(`conversation_${conversationId}`).emit(event, data);
  }
};

/**
 * Emit event to a specific user's personal room
 */
export const emitToUser = (userId, event, data) => {
  if (io && userId) {
    io.to(`user_${userId}`).emit(event, data);
  }
};
