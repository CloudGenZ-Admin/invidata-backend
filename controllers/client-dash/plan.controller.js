import db from '../../models/index.js';

export const getAllPlans = async (req, res) => {
  try {
    const plans = await db.Plan.findAll({
      attributes: { exclude: ['createdAt', 'updatedAt'] },
      order: [['price', 'ASC']]
    });

    return res.json({ success: true, plans });
  } catch (err) {
    console.error('Error fetching plans:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
