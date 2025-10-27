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
    
    // Fetch ALL approved commissions for this partner for the payout's month/year
    const start = new Date(payout.year, payout.month - 1, 1);
    const end = new Date(payout.year, payout.month, 0, 23, 59, 59);
    
    const commissions = await Commission.findAll({
      where: {
        partnerID: payout.partnerID,
        status: 'Approved',
        commissionDate: { [Op.between]: [start, end] }
      },
      include: [{ 
        model: User, 
        as: 'Client', 
        attributes: ['userFullname', 'userEmail'],
        required: false // Include Manual/Bonus with null clientID
      }],
      order: [['commissionDate', 'ASC']]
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

export const createManualCommission = async (req, res) => {
  const { partnerID, amount } = req.body;

  try {
    // Validate partner exists
    const partner = await Partner.findByPk(partnerID);
    if (!partner) {
      return res.status(404).json({ message: 'Partner not found.' });
    }

    const currentDate = new Date();
    const month = currentDate.getMonth() + 1;
    const year = currentDate.getFullYear();

    // Create manual commission
    const commission = await Commission.create({
      clientID: null,
      partnerID: partnerID,
      percentage: 0,
      amount: parseFloat(amount),
      commissionDate: currentDate,
      status: 'Approved',
      invoiceType: 'Manual',
      originalAmount: parseFloat(amount)
    });

    // Calculate month date range
    const monthStart = new Date(year, month - 1, 1);
    const monthEnd = new Date(year, month, 0, 23, 59, 59);
    
    // Get ALL approved commissions for this partner this month
    const allMonthCommissions = await Commission.findAll({
      where: {
        partnerID: partnerID,
        status: 'Approved',
        commissionDate: { [Op.between]: [monthStart, monthEnd] }
      }
    });

    // Calculate total and check commission types
    const totalAmount = allMonthCommissions.reduce((sum, c) => sum + parseFloat(c.amount), 0);
    const hasRegularCommissions = allMonthCommissions.some(c => 
      c.invoiceType === 'First' || c.invoiceType === 'Subsequent'
    );
    
    // Determine payout status: Auto-approve if ONLY Manual/Bonus
    const payoutStatus = hasRegularCommissions ? 'Pending Review' : 'Approved';

    // Find or create payout for this month
    const [payout, payoutCreated] = await Payout.findOrCreate({
      where: { partnerID, month, year },
      defaults: { totalAmount, status: payoutStatus }
    });

    // If payout already existed, update it
    if (!payoutCreated) {
      payout.totalAmount = totalAmount;
      // Auto-approve if all commissions are Manual/Bonus and currently Pending Review
      if (!hasRegularCommissions && payout.status === 'Pending Review') {
        payout.status = 'Approved';
      }
      await payout.save();
    }

    // Link ALL approved commissions for this month to the payout
    await Commission.update(
      { payoutID: payout.payoutID },
      { 
        where: {
          partnerID: partnerID,
          status: 'Approved',
          commissionDate: { [Op.between]: [monthStart, monthEnd] },
          payoutID: null  // Only update ones not already linked
        }
      }
    );

    // Include partner details in response
    const commissionWithPartner = await Commission.findByPk(commission.commissionID, {
      include: [{ model: Partner, as: 'Partner', attributes: ['fullName', 'email', 'tier'] }]
    });

    logger.info(`Manual commission created`, { 
      commissionID: commission.commissionID, 
      partnerID, 
      amount,
      payoutID: payout.payoutID,
      payoutCreated,
      payoutStatus: payout.status,
      adminID: req.admin.userID
    });

    res.status(201).json({ 
      message: 'Manual commission created successfully.', 
      commission: commissionWithPartner,
      payout: {
        payoutID: payout.payoutID,
        month: payout.month,
        year: payout.year,
        totalAmount: payout.totalAmount,
        status: payout.status
      }
    });
  } catch (err) {
    logger.error('Error creating manual commission:', err);
    res.status(500).json({ message: 'Failed to create manual commission.' });
  }
};