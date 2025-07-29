import db from '../../models/index.js';
import { createSubscriptionSchema, cancelSubscriptionSchema } from '../../validators/subscription.validator.js';
import { Op } from 'sequelize';



//  Create paid subscription
export const createSubscription = async (req, res) => {
  try {
    const { error } = createSubscriptionSchema.validate(req.body);
    if (error)
      return res.status(400).json({ success: false, message: error.details[0].message });

    const { planID, productID } = req.body;
    const user = req.user;

    const plan = await db.Plan.findByPk(planID);
    if (!plan)
      return res.status(404).json({ success: false, message: 'Plan not found' });

    const purchaseDate = new Date();
    const expiryDate = new Date();
    expiryDate.setMonth(purchaseDate.getMonth() + plan.durationMonths);

   
    const newSub = await db.Subscription.create({
      userID: user.userID,
      planID,
      productID,
      usersubscriptionPurDate: purchaseDate,
      usersubscriptionExpDate: expiryDate,
      usersubscriptionCancel: 'No',
    });

  
    const newUserType =
      plan.planName === 'Single User'
        ? 'Single User'
        : plan.planName === 'Multi User'
        ? 'Multiple User'
        : 'Default User'; 

    await db.User.update(
      { userType: newUserType },
      { where: { userID: user.userID } }
    );

    return res.json({ success: true, subscription: newSub });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};


//  Get my subscriptions
export const getMySubscriptions = async (req, res) => {
  try {
    const user = req.user;

    const subs = await db.Subscription.findAll({
      where: { userID: user.userID },
      include: [
        {
          model: db.Plan,
          attributes: { exclude: ['createdAt', 'updatedAt'] }
        }
      ]
    });

    return res.json({ success: true, subscriptions: subs });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};


// Cancel subscription
export const cancelSubscription = async (req, res) => {
  try {
    const { error } = cancelSubscriptionSchema.validate(req.params);
    if (error)
      return res.status(400).json({ success: false, message: error.details[0].message });

    const { id } = req.params;

    // 1. Find subscription by ID
    const sub = await db.Subscription.findByPk(id);
    if (!sub)
      return res.status(404).json({ success: false, message: 'Subscription not found' });

    // 2. Cancel the subscription
    sub.usersubscriptionCancel = 'Yes';
    sub.usersubscriptionCancelDate = new Date();
    await sub.save();

    // 3. Update userType to 'Default User'
    await db.User.update(
      { userType: 'Default User' },
      { where: { userID: sub.userID } }
    );

    return res.json({ success: true, message: 'Subscription cancelled successfully' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
