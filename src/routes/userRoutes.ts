import express from 'express';
import { asyncHandler } from '../middlewares/asyncHandler';
import { getAllUsers, updateRole, updateSalesExecutive, deleteUser } from '../controllers/userController';
import { adminAuthMiddleware } from '../middlewares/adminAuthMiddleware';

const router = express.Router();

router.get('/', asyncHandler(getAllUsers));
router.patch('/:userId/role', adminAuthMiddleware, asyncHandler(updateRole));
router.patch('/:userId/team-lead', adminAuthMiddleware, asyncHandler(updateSalesExecutive));
router.delete('/:userId', adminAuthMiddleware, asyncHandler(deleteUser));

export default router;
