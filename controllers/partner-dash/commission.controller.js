import db from '../../models/index.js';
import logger from '../../utils/logger.js';
import { calculateCommissionData, isPartnerSubscriptionActive } from '../../utils/commissionCalculator.js';
import { Op } from 'sequelize';

const { Commission, User, Partner } = db;


export const calculateCommission = async (clientID, paymentAmount) => {
  try {
    const client = await User.findByPk(clientID, {
      include: [{
        model: Partner,
        as: 'Partner'
      }]
    });
    
    if (!client || !client.Partner) {
      return { commissions: [], message: 'No partner associated with client' };
    }
    
    await client.increment('paymentFrequency');
    await client.reload();
    
    const paymentFrequency = client.paymentFrequency;
    const directPartner = client.Partner;
    
    let parentPartner = null;
    if (directPartner.parentPartnerID) {
      parentPartner = await Partner.findByPk(directPartner.parentPartnerID);
    }
    
    const commissionData = calculateCommissionData(paymentAmount, paymentFrequency, directPartner, parentPartner);
    
    if (commissionData.commissions.length === 0) {
      return commissionData;
    }
    
    const createdCommissions = [];
    for (const commission of commissionData.commissions) {
      const newCommission = await Commission.create({
        clientID,
        ...commission
      });
      createdCommissions.push(newCommission);
    }
    
    return { 
      commissions: createdCommissions, 
      message: `${createdCommissions.length} commission(s) created successfully` 
    };
    
  } catch (error) {
    logger.error('Error calculating commission:', error);
    throw error;
  }
};

export const validatePartnerEligibility = async (partnerID) => {
  try {
    const partner = await Partner.findByPk(partnerID);
    if (!partner) {
      return { eligible: false, reason: 'Partner not found' };
    }
    
    if (!isPartnerSubscriptionActive(partner)) {
      return { eligible: false, reason: 'Partner subscription is not active' };
    }
    
    if (!partner.tier) {
      return { eligible: false, reason: 'Partner tier not set' };
    }
    
    return { eligible: true, partner };
    
  } catch (error) {
    logger.error('Error validating partner eligibility:', error);
    return { eligible: false, reason: 'Validation error' };
  }
};

export const getPartnerCommissions = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;
    const { 
      page = 1, 
      limit = 10, 
      status, 
      search
    } = req.query;

    const offset = (page - 1) * limit;
    const whereClause = { partnerID: partnerId };

    // Filter by status if provided
    if (status && status !== 'all') {
      whereClause.status = status;
    }

    // Search by client name or ID
    const includeClause = [{
      model: User,
      as: 'Client',
      attributes: ['userID', 'userFullname', 'userName', 'userEmail'],
      where: search ? {
        [Op.or]: [
          { userFullname: { [Op.like]: `%${search}%` } },
          { userName: { [Op.like]: `%${search}%` } },
          { userEmail: { [Op.like]: `%${search}%` } }
        ]
      } : undefined
    }];

    const { count, rows: commissions } = await Commission.findAndCountAll({
      where: whereClause,
      include: includeClause,
      order: [['commissionDate', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    res.status(200).json({
      success: true,
      data: {
        commissions,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalRecords: count,
          limit: parseInt(limit)
        }
      }
    });

  } catch (error) {
    logger.error('Error fetching partner commissions:', {
      partnerId: req.partner?.partnerID,
      error: error.message,
      stack: error.stack
    });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch commissions'
    });
  }
};

export const updateCommissionStatus = async (commissionID, status, paymentDate = null) => {
  try {
    const updateData = { status };
    
    if (status === 'Approved' && paymentDate) {
      updateData.paymentDate = paymentDate;
    }
    
    const commission = await Commission.findByPk(commissionID);
    if (!commission) {
      throw new Error('Commission not found');
    }
    
    await commission.update(updateData);
    return commission;
    
  } catch (error) {
    logger.error('Error updating commission status:', error);
    throw error;
  }
};

export const submitCommissionReceipt = async (commissionID, partnerID) => {
  try {
    const commission = await Commission.findOne({
      where: {
        commissionID,
        partnerID,
        status: 'Pending'
      }
    });
    
    if (!commission) {
      throw new Error('Commission not found or not in pending status');
    }
    
    await commission.update({
      status: 'Pending Review',
      receiptSubmitted: true,
      receiptSubmissionDate: new Date()
    });
    
    return commission;
    
  } catch (error) {
    logger.error('Error submitting commission receipt:', error);
    throw error;
  }
};


export const submitReceipt = async (req, res) => {
  try {
    const partnerId = req.partner.partnerID;
    const { commissionId } = req.params;

    const commission = await submitCommissionReceipt(commissionId, partnerId);

    res.status(200).json({
      success: true,
      message: 'Receipt submitted successfully. Commission status updated to Pending Review.',
      data: commission
    });

  } catch (error) {
    logger.error('Error submitting commission receipt:', {
      partnerId: req.partner?.partnerID,
      commissionId: req.params.commissionId,
      error: error.message,
      stack: error.stack
    });
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to submit receipt'
    });
  }
};

