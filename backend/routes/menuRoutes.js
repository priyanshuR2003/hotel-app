const express = require('express');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const MenuItem = require('../models/MenuItem');
const OCRTask = require('../models/OCRTask');
const {
  authenticateToken,
  requireOwner,
  getUserRestaurant,
} = require('../middleware/auth');
const { validate } = require('../middleware/validation');
const { createAuditLog } = require('../services/auditService');
const ocrService = require('../services/ocrService');
const router = express.Router();

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype.startsWith('image/') ||
      file.mimetype === 'application/pdf'
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only images and PDF files are allowed'), false);
    }
  },
});

// Apply authentication middleware to all menu routes
router.use(authenticateToken, requireOwner, getUserRestaurant);

// POST /menu/ocr-upload - Upload menu image/PDF (start OCR+AI pipeline)
router.post('/ocr-upload', upload.single('menuFile'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Menu file is required' });
    }

    // Upload to Cloudinary
    const uploadResult = await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'auto',
          folder: 'menu-uploads',
          public_id: `menu-${req.restaurant._id}-${Date.now()}`,
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      uploadStream.end(req.file.buffer);
    });

    // Create OCR task
    const ocrTask = new OCRTask({
      restaurantId: req.restaurant._id,
      fileUrl: uploadResult.secure_url,
      fileName: req.file.originalname,
      fileType: req.file.mimetype,
      fileSize: req.file.size,
      status: 'processing',
      processingSteps: [
        {
          step: 'file_upload',
          status: 'completed',
          startTime: new Date(),
          endTime: new Date(),
        },
      ],
    });

    await ocrTask.save();

    // Start OCR processing asynchronously
    ocrService.processMenuFile(ocrTask._id).catch((error) => {
      console.error('OCR processing error:', error);
    });

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_OCR_UPLOAD',
      resource: 'ocr_task',
      resourceId: ocrTask._id,
      metadata: {
        fileName: req.file.originalname,
        fileSize: req.file.size,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.status(201).json({
      message: 'Menu file uploaded successfully. Processing started.',
      taskId: ocrTask._id,
      status: 'processing',
    });
  } catch (error) {
    console.error('OCR upload error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /menu/ocr-tasks - List OCR tasks (pending_review, approved)
router.get('/ocr-tasks', async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const skip = (page - 1) * limit;

    // Build query
    const query = { restaurantId: req.restaurant._id };
    if (status) query.status = status;

    // Get OCR tasks
    const tasks = await OCRTask.find(query)
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await OCRTask.countDocuments(query);

    res.json({
      tasks,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get OCR tasks error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /menu/ocr-tasks/:id/approve - Approve AI extracted menu
router.patch('/ocr-tasks/:id/approve', async (req, res) => {
  try {
    const { selectedItems } = req.body;

    const ocrTask = await OCRTask.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!ocrTask) {
      return res.status(404).json({ error: 'OCR task not found' });
    }

    if (ocrTask.status !== 'pending_review') {
      return res.status(400).json({ error: 'Task is not pending review' });
    }

    // Create menu items from approved AI output
    const menuItems = [];
    const itemsToCreate =
      selectedItems || ocrTask.aiStructuredOutput?.items || [];

    for (const item of itemsToCreate) {
      const menuItem = new MenuItem({
        restaurantId: req.restaurant._id,
        name: item.name,
        price: item.price,
        category: item.category || 'General',
        description: item.description || '',
        availability: true,
      });

      await menuItem.save();
      menuItems.push(menuItem);
    }

    // Update OCR task status
    ocrTask.status = 'approved';
    ocrTask.reviewedBy = req.user._id;
    ocrTask.approvedItemsCount = menuItems.length;
    await ocrTask.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_OCR_APPROVED',
      resource: 'ocr_task',
      resourceId: ocrTask._id,
      metadata: {
        approvedItemsCount: menuItems.length,
        fileName: ocrTask.fileName,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: `Successfully created ${menuItems.length} menu items`,
      menuItems,
      task: ocrTask,
    });
  } catch (error) {
    console.error('Approve OCR task error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /menu/ocr-tasks/:id/reject - Reject OCR draft
router.patch('/ocr-tasks/:id/reject', async (req, res) => {
  try {
    const { reason } = req.body;

    const ocrTask = await OCRTask.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!ocrTask) {
      return res.status(404).json({ error: 'OCR task not found' });
    }

    if (ocrTask.status !== 'pending_review') {
      return res.status(400).json({ error: 'Task is not pending review' });
    }

    // Update OCR task status
    ocrTask.status = 'rejected';
    ocrTask.reviewedBy = req.user._id;
    ocrTask.reviewNotes = reason || 'No reason provided';
    await ocrTask.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_OCR_REJECTED',
      resource: 'ocr_task',
      resourceId: ocrTask._id,
      metadata: {
        reason: reason || 'No reason provided',
        fileName: ocrTask.fileName,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: 'OCR task rejected successfully',
      task: ocrTask,
    });
  } catch (error) {
    console.error('Reject OCR task error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /menu/items - Add manual menu item
router.post('/items', validate('menuItem'), async (req, res) => {
  try {
    const menuItemData = req.validatedData;

    // Create menu item
    const menuItem = new MenuItem({
      ...menuItemData,
      restaurantId: req.restaurant._id,
    });

    await menuItem.save();

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_ITEM_CREATED',
      resource: 'menu_item',
      resourceId: menuItem._id,
      metadata: {
        itemName: menuItem.name,
        price: menuItem.price,
        category: menuItem.category,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.status(201).json({
      message: 'Menu item created successfully',
      menuItem,
    });
  } catch (error) {
    console.error('Create menu item error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /menu/items - List menu items (owner view, all items)
router.get('/items', async (req, res) => {
  try {
    const { category, availability, page = 1, limit = 20, search } = req.query;
    const skip = (page - 1) * limit;

    // Build query
    const query = { restaurantId: req.restaurant._id };
    if (category) query.category = category;
    if (availability !== undefined)
      query.availability = availability === 'true';
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    // Get menu items
    const menuItems = await MenuItem.find(query)
      .sort({ category: 1, name: 1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await MenuItem.countDocuments(query);

    // Get categories for filtering
    const categories = await MenuItem.distinct('category', {
      restaurantId: req.restaurant._id,
    });

    res.json({
      menuItems,
      categories,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get menu items error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /menu/items/:id - Edit menu item
router.patch('/items/:id', validate('menuItem'), async (req, res) => {
  try {
    const updateData = req.validatedData;

    const menuItem = await MenuItem.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!menuItem) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    // Update menu item
    Object.assign(menuItem, updateData);
    await menuItem.save();

    // Notify visitors about menu changes via Socket.IO
    if (req.io) {
      req.io.to(`restaurant:${req.restaurant._id}`).emit('menu:itemUpdated', {
        itemId: menuItem._id,
        name: menuItem.name,
        price: menuItem.price,
        availability: menuItem.availability,
      });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_ITEM_UPDATED',
      resource: 'menu_item',
      resourceId: menuItem._id,
      metadata: {
        itemName: menuItem.name,
        updatedFields: Object.keys(updateData),
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: 'Menu item updated successfully',
      menuItem,
    });
  } catch (error) {
    console.error('Update menu item error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /menu/items/:id/toggle - Toggle availability
router.patch('/items/:id/toggle', async (req, res) => {
  try {
    const menuItem = await MenuItem.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!menuItem) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    // Toggle availability
    menuItem.availability = !menuItem.availability;
    await menuItem.save();

    // Notify visitors about availability change via Socket.IO
    if (req.io) {
      req.io
        .to(`restaurant:${req.restaurant._id}`)
        .emit('menu:availabilityChanged', {
          itemId: menuItem._id,
          name: menuItem.name,
          availability: menuItem.availability,
        });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_ITEM_AVAILABILITY_TOGGLED',
      resource: 'menu_item',
      resourceId: menuItem._id,
      metadata: {
        itemName: menuItem.name,
        newAvailability: menuItem.availability,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: `Menu item ${
        menuItem.availability ? 'enabled' : 'disabled'
      } successfully`,
      menuItem,
    });
  } catch (error) {
    console.error('Toggle menu item error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /menu/items/:id - Delete item
router.delete('/items/:id', async (req, res) => {
  try {
    const menuItem = await MenuItem.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!menuItem) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    // Delete menu item
    await MenuItem.findByIdAndDelete(menuItem._id);

    // Notify visitors about menu changes via Socket.IO
    if (req.io) {
      req.io.to(`restaurant:${req.restaurant._id}`).emit('menu:itemDeleted', {
        itemId: menuItem._id,
        name: menuItem.name,
      });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'MENU_ITEM_DELETED',
      resource: 'menu_item',
      resourceId: menuItem._id,
      metadata: {
        itemName: menuItem.name,
        category: menuItem.category,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      severity: 'medium',
    });

    res.json({
      message: 'Menu item deleted successfully',
    });
  } catch (error) {
    console.error('Delete menu item error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /inventory - List all menu items with stock (alias for menu items)
router.get('/inventory', async (req, res) => {
  try {
    const menuItems = await MenuItem.find({ restaurantId: req.restaurant._id })
      .select('name category price availability stock')
      .sort({ category: 1, name: 1 });

    res.json({
      inventory: menuItems.map((item) => ({
        _id: item._id,
        name: item.name,
        category: item.category,
        price: item.price,
        availability: item.availability,
        stock: item.stock,
        status: item.availability
          ? item.stock === 0
            ? 'out_of_stock'
            : 'available'
          : 'disabled',
      })),
    });
  } catch (error) {
    console.error('Get inventory error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /inventory/:id/out-of-stock - Mark item unavailable
router.patch('/inventory/:id/out-of-stock', async (req, res) => {
  try {
    const menuItem = await MenuItem.findOne({
      _id: req.params.id,
      restaurantId: req.restaurant._id,
    });

    if (!menuItem) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    // Mark as out of stock
    menuItem.availability = false;
    menuItem.stock = 0;
    await menuItem.save();

    // Notify visitors about stock change via Socket.IO
    if (req.io) {
      req.io
        .to(`restaurant:${req.restaurant._id}`)
        .emit('inventory:outOfStock', {
          itemId: menuItem._id,
          name: menuItem.name,
        });
    }

    // Create audit log
    await createAuditLog({
      actor: req.user._id,
      restaurantId: req.restaurant._id,
      action: 'INVENTORY_OUT_OF_STOCK',
      resource: 'menu_item',
      resourceId: menuItem._id,
      metadata: {
        itemName: menuItem.name,
      },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({
      message: 'Item marked as out of stock',
      menuItem,
    });
  } catch (error) {
    console.error('Mark out of stock error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
