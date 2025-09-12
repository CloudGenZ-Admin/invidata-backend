import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { Op } from 'sequelize';

const Payout = db.Payout;
const Commission = db.Commission;
const Partner = db.Partner;
const User = db.User;


export const getMonthlyPayoutRequests = async (req, res) => {
  const { year } = req.query;

  try {
    const payouts = await Payout.findAll({
      where: { year },
      include: [{ model: Partner, as: 'Partner', attributes: ['fullName', 'email', 'tier'] }],
      order: [['month', 'ASC'], ['createdAt', 'DESC']]
    });


    res.status(200).json({ 
      count: payouts.length, 
      payouts,
    });
  } catch (err) {
    logger.error(`Error fetching yearly payouts for ${year}:`, err);
    res.status(500).json({ message: 'Failed to fetch yearly payouts.' });
  }
};


export const getPartnerCommissionDetails = async (req, res) => {
  const { payoutID } = req.params;

  try {
    const payout = await Payout.findByPk(payoutID, {
      include: [{ model: Partner, as: 'Partner', attributes: ['fullName', 'email'] }]
    });

    if (!payout) return res.status(404).json({ message: 'Payout request not found.' });
    
    
    const commissions = await Commission.findAll({
      where: { payoutID: payoutID },
      include: [{ model: User, as: 'Client', attributes: ['userFullname', 'userEmail'] }]
    });

    res.status(200).json({ payout, commissions });
  } catch (err) {
    logger.error(`Error fetching partner commissions for payout ${payoutID}:`, err);
    res.status(500).json({ message: 'Failed to fetch partner commission details.' });
  }
};


export const reviewPayoutRequest = async (req, res) => {
  const { payoutID } = req.params;
  const { action, reason } = req.body; 

  const transaction = await db.sequelize.transaction();
  try {
    const payout = await Payout.findByPk(payoutID, { transaction });
    if (!payout) {
        await transaction.rollback();
        return res.status(404).json({ message: 'Payout request not found.' });
    }
    
    if (payout.status !== 'Pending Review') {
        await transaction.rollback();
        return res.status(400).json({ message: `Cannot ${action} a payout that is already ${payout.status}.` });
    }

    const newStatus = action === 'approve' ? 'Approved' : 'Rejected';
    payout.status = newStatus;
    if (newStatus === 'Rejected') {
      payout.rejectionReason = reason; 
    }
    await payout.save({ transaction });
    
  
   await Commission.update(
      { status: newStatus, paymentDate: new Date()},
      { where: { payoutID: payoutID }, transaction }
    );

    await transaction.commit();
    res.status(200).json({ message: `Payout request has been ${newStatus.toLowerCase()}.` });

  } catch (err) {
    await transaction.rollback();
    logger.error(`Error reviewing payout ${payoutID}:`, err);
    res.status(500).json({ message: 'Failed to review payout request.' });
  }
};


export const processPayoutPayment = async (req, res) => {
  const { payoutID } = req.params;
  const transaction = await db.sequelize.transaction();

  try {
    const payout = await Payout.findByPk(payoutID, { transaction });
    if (!payout) {
        await transaction.rollback();
        return res.status(404).json({ message: 'Payout not found.' });
    }

    if (payout.status !== 'Approved') {
      await transaction.rollback();
      return res.status(400).json({ message: 'Payout must be approved before processing payment.' });
    }

  
    payout.status = 'Paid';
    payout.processedDate = new Date();
    await payout.save({ transaction });


    await Commission.update(
      { paymentDate: new Date() },
      { where: { payoutID: payoutID }, transaction }
    );

    await transaction.commit();
    res.status(200).json({ message: 'Payout marked as paid successfully.' });
    
  } catch (err) {
    await transaction.rollback();
    logger.error(`Error processing payout payment ${payoutID}:`, err);
    res.status(500).json({ message: 'Failed to process payout payment.' });
  }
};


export const getAdminPartnerCommissions = async (req, res) => {
  const { partnerID } = req.params;
  const { month, year } = req.query;

  try {
    let dateFilter = {};
    if (month && year) {
      const start = new Date(year, month - 1, 1);
      const end = new Date(year, month, 0, 23, 59, 59);
      dateFilter.commissionDate = { [Op.between]: [start, end] };
    }

    const commissions = await Commission.findAll({
      where: { partnerID, ...dateFilter },
      include: [
        { model: User, as: 'Client', attributes: ['fullName', 'email'] }
      ],
      order: [['commissionDate', 'DESC']]
    });

    const pendingCommissions = commissions.filter(c => c.status === 'Pending Review' || c.status === 'Pending');
    const pastCommissions = commissions.filter(c => c.status === 'Approved' || c.status === 'Rejected');

    res.status(200).json({
      success: true,
      data: { pendingCommissions, pastCommissions }
    });

  } catch (err) {
    logger.error(`Error fetching admin view of partner ${partnerID} commissions:`, err);
    res.status(500).json({ success: false, message: 'Failed to fetch partner commissions.' });
  }
};


export const reviewIndividualCommission = async (req, res) => {
  const { commissionID } = req.params;
  const { action } = req.body;

  try {
    const commission = await Commission.findByPk(commissionID);
    if (!commission) return res.status(404).json({ message: 'Commission not found' });

    const status = action === 'approve' ? 'Approved' : 'Rejected';
    commission.status = status;
    if (status === 'Approved') commission.paymentDate = new Date();

    await commission.save();

    res.status(200).json({ message: `Commission ${status.toLowerCase()}.`, commission });

  } catch (err) {
    logger.error(`Error reviewing commission ${commissionID}:`, err);
    res.status(500).json({ message: 'Failed to update commission status.' });
  }
};