import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { Op, literal, fn, col } from 'sequelize';
import { sendPayoutSubmissionEmail } from '../../utils/sendEmail.js';
const Commission = db.Commission;
const Partner = db.Partner;
const Payout = db.Payout;
const User = db.User;


export const getClientCommissionHistory = async (req, res) => {
  const { partnerID } = req.partner;
  const { clientID, month, year } = req.query;

  try {
    const whereClause = { partnerID };
    if (clientID) whereClause.clientID = clientID;
    if (month && year) {
      const start = new Date(year, month - 1, 1);
      const end = new Date(year, month, 0, 23, 59, 59);
      whereClause.commissionDate = { [Op.between]: [start, end] };
    }

    const commissions = await Commission.findAll({
      where: whereClause,
      include: [{ 
        model: db.User, 
        as: 'Client', 
        attributes: ['userFullname', 'userEmail'],
        required: false // Include commissions even if clientID is null (Manual, Bonus)
      }],
      order: [['commissionDate', 'DESC']]
    });

    const totalAmount = commissions.reduce((sum, c) => sum + parseFloat(c.amount), 0);

    res.status(200).json({ totalAmount, commissions });
  } catch (err) {
    logger.error(`Error fetching client commission history for partner ${partnerID}:`, err);
    res.status(500).json({ message: 'Failed to fetch commission history.' });
  }
};


export const generateMonthlyPayout = async (req, res) => {
  const { partnerID } = req.partner;
  const { month, year } = req.body;

  try {

    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);

    const commissions = await Commission.findAll({
      where: {
        partnerID,
        status: 'Approved',
        commissionDate: { [Op.between]: [start, end] }
      }
    });

    const totalAmount = commissions.reduce((sum, c) => sum + parseFloat(c.amount), 0);


    const subDistributors = await Partner.findAll({
      where: { parentPartnerID: partnerID, status: 'Approved' },
      attributes: ['partnerID'],
      raw: true
    });

    if (subDistributors.length > 0) {
      const subDistributorIds = subDistributors.map(p => p.partnerID);
      const subCommissions = await Commission.findAll({
        where: {
          partnerID: { [Op.in]: subDistributorIds },
          status: 'Approved',
          commissionDate: { [Op.between]: [start, end] }
        },
        raw: true
      });
      const subTotal = subCommissions.reduce((sum, c) => sum + parseFloat(c.amount), 0);
      totalAmount += subTotal;
    }

    const payout = await Payout.create({ partnerID, month, year, totalAmount, status: 'Pending' });

    res.status(200).json({ message: 'Monthly payout generated.', payout });
  } catch (err) {
    logger.error(`Error generating payout for partner ${partnerID}:`, err);
    res.status(500).json({ message: 'Failed to generate payout.' });
  }
};


export const submitPayoutRequest = async (req, res) => {
  const { partnerID } = req.partner;
  const { month, year, commissionIDs, totalAmount } = req.body;


  if (!month || !year || !commissionIDs || !Array.isArray(commissionIDs) || commissionIDs.length === 0 || !totalAmount) {
    return res.status(400).json({ message: 'Missing required fields for payout submission.' });
  }

  const transaction = await db.sequelize.transaction();

  try {

    const commissions = await Commission.findAll({
      where: {
        commissionID: { [Op.in]: commissionIDs },
        partnerID: partnerID,
        status: 'Pending',
        payoutID: null
      },
      transaction
    });

    if (commissions.length !== commissionIDs.length) {
      await transaction.rollback();
      return res.status(400).json({ message: 'One or more commissions are invalid or already submitted.' });
    }


    const payout = await Payout.create({
      partnerID,
      month,
      year,
      totalAmount,
      status: 'Pending Review',
      submissionDate: new Date(),
    }, { transaction });


    await Commission.update(
      {
        status: 'Pending Review',
        payoutID: payout.payoutID
      },
      {
        where: {
          commissionID: { [Op.in]: commissionIDs }
        },
        transaction
      }
    );

    await transaction.commit();

    const partner = await Partner.findByPk(partnerID);

    if (!partner) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Partner not found.' });
    }

   
    sendPayoutSubmissionEmail(partner.userName, month, year, totalAmount)
      .catch(emailErr => logger.error(`Failed to send payout email: ${emailErr.message}`));


    res.status(201).json({ message: 'Payout request submitted successfully.', payout });

  } catch (err) {
    await transaction.rollback();
    logger.error(`Error submitting payout for partner ${partnerID}:`, err);
    res.status(500).json({ message: 'Failed to submit payout request.' });
  }
};


export const getPartnerCommissions = async (req, res) => {
  const { partnerID } = req.partner;
  const { month, year } = req.query;

  try {
    if (!month || !year) {
      return res.status(400).json({ message: 'Month and year are required.' });
    }

    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);


    const pendingCommissions = await Commission.findAll({
      where: {
        partnerID,
        status: 'Pending',
        commissionDate: { [Op.between]: [start, end] }
      },
      include: [{ model: User, as: 'Client', attributes: ['userFullname', 'userEmail'] }],
      order: [['commissionDate', 'ASC']]
    });


    const pastPayouts = await Payout.findAll({
      where: {
        partnerID,
        month,
        year
      },
      order: [['submissionDate', 'DESC']]
    });


    res.status(200).json({
      data: { pendingCommissions, pastPayouts }
    });

  } catch (err) {
    logger.error(`Error fetching partner commissions for partner ${partnerID}:`, err);
    res.status(500).json({ message: 'Failed to fetch partner commissions.' });
  }
};