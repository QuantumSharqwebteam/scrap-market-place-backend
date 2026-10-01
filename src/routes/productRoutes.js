import express from 'express';
import {
  getProducts,
  getProductById,
  createProduct,
  deleteProduct,
} from '../controllers/productController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

// Products were previously open to anyone; reading needs a login, changing them is operator-only
router.use(protect);

router.route('/')
  .get(getProducts)
  .post(authorize('operator'), createProduct);

router.route('/:id')
  .get(getProductById)
  .delete(authorize('operator'), deleteProduct);

export default router;
