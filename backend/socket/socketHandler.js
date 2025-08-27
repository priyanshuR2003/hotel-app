const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Restaurant = require('../models/Restaurant');

const setupSocket = (io) => {
  // Socket authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      
      if (!token) {
        // Allow visitor connections without auth
        socket.isVisitor = true;
        return next();
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId).select('-password');
      
      if (!user || !user.isActive) {
        return next(new Error('Authentication failed'));
      }

      socket.user = user;
      
      // Get restaurant info for owners
      if (user.role === 'owner') {
        const restaurant = await Restaurant.findOne({ 'owner.userId': user._id });
        socket.restaurant = restaurant;
      }
      
      next();
    } catch (error) {
      // Allow visitor connections even if token is invalid
      socket.isVisitor = true;
      next();
    }
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);
    
    if (socket.user) {
      console.log(`User connected: ${socket.user.email} (${socket.user.role})`);
      
      // Join user-specific room
      socket.join(`user:${socket.user._id}`);
      
      // Owner joins restaurant room
      if (socket.user.role === 'owner' && socket.restaurant) {
        socket.join(`restaurant:${socket.restaurant._id}`);
        console.log(`Owner joined restaurant room: ${socket.restaurant._id}`);
      }
    } else if (socket.isVisitor) {
      console.log(`Visitor connected: ${socket.id}`);
    }

    // Handle visitor joining table room for order updates
    socket.on('join_table', ({ restaurantId, tableId, sessionId }) => {
      if (restaurantId && tableId) {
        const tableRoom = `table:${restaurantId}:${tableId}`;
        socket.join(tableRoom);
        socket.tableRoom = tableRoom;
        socket.visitorSessionId = sessionId;
        console.log(`Visitor joined table room: ${tableRoom}`);
        
        socket.emit('joined_table', { restaurantId, tableId });
      }
    });

    // Handle visitor leaving table
    socket.on('leave_table', () => {
      if (socket.tableRoom) {
        socket.leave(socket.tableRoom);
        console.log(`Visitor left table room: ${socket.tableRoom}`);
        socket.tableRoom = null;
      }
    });

    // Handle order status updates from restaurant owners
    socket.on('order_status_update', (data) => {
      if (socket.user?.role === 'owner' && socket.restaurant) {
        const { orderId, status, tableId, message } = data;
        const tableRoom = `table:${socket.restaurant._id}:${tableId}`;
        
        // Notify visitors at the table
        io.to(tableRoom).emit('order:statusChanged', {
          orderId,
          status,
          message,
          timestamp: new Date().toISOString()
        });
        
        console.log(`Order status update sent to table room: ${tableRoom}`);
      }
    });

    // Handle typing indicators for customer support
    socket.on('typing', ({ restaurantId, tableId, isTyping }) => {
      if (socket.user?.role === 'owner') {
        const tableRoom = `table:${restaurantId}:${tableId}`;
        socket.to(tableRoom).emit('owner_typing', { isTyping });
      } else if (socket.isVisitor && socket.tableRoom) {
        const restaurantRoom = socket.tableRoom.replace('table:', 'restaurant:').split(':')[0] + ':' + socket.tableRoom.split(':')[1];
        socket.to(restaurantRoom).emit('visitor_typing', { 
          tableId: socket.tableRoom.split(':')[2], 
          isTyping 
        });
      }
    });

    socket.on('disconnect', (reason) => {
      console.log(`Socket disconnected: ${socket.id}, reason: ${reason}`);
    });

    socket.on('error', (error) => {
      console.error(`Socket error: ${socket.id}`, error);
    });
  });

  return io;
};

module.exports = setupSocket;