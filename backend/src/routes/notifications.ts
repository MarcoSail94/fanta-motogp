import { Router } from 'express';
import * as notificationsController from '../controllers/notificationsController';
import { authenticate, authenticateCron } from '../middleware/auth';

const router = Router();

router.get('/cron/lineup-reminders', authenticateCron, notificationsController.runLineupReminders);

router.use(authenticate);
router.get('/', notificationsController.getNotificationSettings);
router.put('/', notificationsController.updateNotificationSettings);
router.post('/devices', notificationsController.registerDevice);
router.delete('/devices', notificationsController.removeDevice);
router.post('/test', notificationsController.sendTestNotification);

export default router;
