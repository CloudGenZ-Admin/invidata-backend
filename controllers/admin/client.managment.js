import db from '../../models/index.js';
import { Op } from 'sequelize';
import bcrypt from 'bcrypt';
import logger from '../../utils/logger.js';

import { sendClientCreatedByAdminEmail , sendClientAssignedToPartnerEmail} from '../../utils/sendEmail.js';

const User = db.User;
const Partner = db.Partner;

export const getClientDashboardStats = async (req, res) => {
  try {
    const totalClients = await User.count();
    const activeClients = await User.count({ where: { isVerified: true, registrationStatus: 'Completed' } });
    const unassignedClients = await User.count({ where: { partnerID: null } });

    res.status(200).json({ totalClients, activeClients, unassignedClients });
  } catch (error) {
    logger.error('Error fetching client dashboard stats:', error);
    res.status(500).json({ message: 'Failed to fetch dashboard stats.' });
  }
};

export const getAllClients = async (req, res) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    const { count, rows } = await User.findAndCountAll({
      include: [{ model: Partner, as: 'Partner', attributes: ['partnerID', 'fullName', 'companyName'] }],
      attributes: { exclude: ['userPassword', 'userEmailOtp', 'userMobileOtp', 'resetToken'] },
      limit: parseInt(limit), offset: parseInt(offset), order: [['createdAt', 'DESC']],
    });
    res.status(200).json({ totalItems: count, totalPages: Math.ceil(count / limit), currentPage: parseInt(page), clients: rows });
  } catch (error) {
    logger.error('Error fetching all clients for admin:', error);
    res.status(500).json({ message: 'Failed to fetch clients.' });
  }
};

export const getClientById = async (req, res) => {
  try {
    const { id } = req.params;
    const client = await User.findByPk(id, {
      attributes: { exclude: ['userPassword'] },
      include: [{ model: Partner, as: 'Partner', attributes: ['partnerID', 'fullName'] }]
    });
    if (!client) return res.status(404).json({ message: 'Client not found.' });
    res.status(200).json(client);
  } catch (error) {
    logger.error(`Error fetching client by ID ${req.params.id}:`, error);
    res.status(500).json({ message: 'Failed to fetch client details.' });
  }
};


export const createClientByAdmin = async (req, res) => {
  try {
   
    const {
      userFullname,
      userName,
      userEmail,
      userMobile,
      userPassword,
      addressStreet,
      addressCity,
      addressState,
      addressPincode,
      country,
      userType = 'Single User', 
      maxSubUser,
      ...rest
    } = req.body;

    // Handle conditional state and pincode based on country
    const finalAddressState = country === 'India' ? addressState : null;
    const finalAddressPincode = country === 'India' ? addressPincode : null;

  
    if (await User.findOne({ where: { userEmail } })) {
      return res.status(409).json({ message: 'Email already exists.' });
    }
    if (await User.findOne({ where: { userName } })) {
      return res.status(409).json({ message: 'Username already exists.' });
    }

    // Only check mobile number duplicates if mobile number is provided
    if (userMobile && userMobile.trim()) {
      if (await User.findOne({ where: { userMobile: userMobile.trim() } })) {
        return res.status(409).json({ message: 'Mobile number already exists.' });
      }
    }

    
    let planName;
    let finalMaxSubUser = 0;

    if (userType === 'Multiple User') {
      planName = 'Multiple UserPlan';
      const maxSubUserNum = parseInt(maxSubUser, 10);
      
     
      if (isNaN(maxSubUserNum) || maxSubUserNum < 1 || maxSubUserNum > 9) {
        return res.status(400).json({ message: 'For a "Multiple User" plan, maxSubUser must be a number between 1 and 9.' });
      }
      finalMaxSubUser = maxSubUserNum;

    } else if (userType === 'Single User') {
      planName = 'Single UserPlan';
      finalMaxSubUser = 0;
    } else {
    
      return res.status(400).json({ message: "Invalid userType provided. Must be 'Single User' or 'Multiple User'." });
    }
    
  
    const hashedPassword = await bcrypt.hash(userPassword, 12);

    // Handle optional mobile number
    const finalUserMobile = userMobile && userMobile.trim() ? userMobile.trim() : null;

    
    const newClient = await User.create({
      ...rest,
      userFullname,
      userName,
      userEmail,
      userMobile: finalUserMobile,
      addressStreet,
      addressCity,
      addressState: finalAddressState,
      addressPincode: finalAddressPincode,
      addressCountry: country,
      userPassword: hashedPassword,
      userType,
      planName,
      maxSubUser: finalMaxSubUser,
      userEmailOTPVerified: 'No', 
      userMobileOTPVerified: finalUserMobile ? 'No' : 'Yes', 
      isVerified: true, 
      registrationStatus: 'Completed',
    });

    
    const clientData = newClient.toJSON();
    delete clientData.userPassword;

  
    await sendClientCreatedByAdminEmail(userEmail, userName);

    res.status(201).json({ message: 'Client created successfully.', client: clientData });
  } catch (error) {
   
    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({ message: error.errors.map(e => e.message).join(', ') });
    }
    logger.error('Error creating client by admin:', error);
    res.status(500).json({ message: 'Failed to create client.' });
  }
};



export const updateClientByAdmin = async (req, res) => {
  const { id } = req.params;
  const t = await db.sequelize.transaction();

  try {
    const client = await User.findByPk(id, { transaction: t });
    if (!client) {
      await t.rollback();
      return res.status(404).json({ message: 'Client not found.' });
    }

    const originalUserType = client.userType;
    const updateData = { ...req.body }; 
    const newUserType = updateData.userType;

    // Handle country-specific address logic
    const { country } = updateData;
    if (country) {
      if (country === 'India') {
     
        updateData.addressCountry = country;
      } else {
        
        updateData.addressCountry = country;
        updateData.addressState = null;
        updateData.addressPincode = null;
      }
    }

    //  DOWNGRADE (Multiple -> Single)
    if (originalUserType === 'Multiple User' && newUserType === 'Single User') {
      logger.info(`Admin is DOWNGRADING client ${id}. Detaching all sub-users.`);

    
      await User.update(
        { 
          parentUserID: null, 
          userType: 'Single User'
        },
        { where: { parentUserID: id }, transaction: t }
      );

      updateData.maxSubUser = 0;
      updateData.planName = 'Single UserPlan';
      updateData.planPrice = 199.00; 
    }
    
    //  UPGRADE (Single -> Multiple)
    else if (originalUserType === 'Single User' && newUserType === 'Multiple User') {
      logger.info(`Admin is UPGRADING client ${id} to Multiple User.`);
      
      
      updateData.planName = 'Multiple UserPlan';
      updateData.planPrice = 999.00; 
    }

    
    await client.update(updateData, { transaction: t });

    await t.commit();
    
    res.status(200).json({ message: 'Client details updated successfully.' });

  } catch (error) {
    await t.rollback();
    logger.error(`Error updating client ID ${id}:`, error);

    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({ message: error.errors.map(e => e.message).join(', ') });
    }
    res.status(500).json({ message: 'Failed to update client.' });
  }
};

export const assignClientToPartner = async (req, res) => {
  try {
    const { userID, partnerID } = req.body;

    const client = await User.findByPk(userID);
    if (!client) return res.status(404).json({ message: 'Client (User) not found.' });

    const partner = await Partner.findByPk(partnerID);
    if (!partner) return res.status(404).json({ message: 'Partner not found.' });

    client.partnerID = partnerID;
    await client.save();

    await sendClientAssignedToPartnerEmail(
      client.userEmail,
      client.userFullname,
      partner.partnerFullname
    );

    logger.info(`Admin (${req.admin.userEmail}) assigned Client ID ${userID} to Partner ID ${partnerID}`);
    res.status(200).json({ message: `Client '${client.userFullname}' successfully assigned to partner '${partner.fullName}'.` });
  } catch (error) {
    logger.error(`Error assigning client:`, error);
    res.status(500).json({ message: 'Failed to assign client.' });
  }
};



export const unassignClientFromPartner = async (req, res) => {
  try {
    const { clientId } = req.params;
    const client = await User.findByPk(clientId);
    if (!client) return res.status(404).json({ message: 'Client not found.' });
    if (!client.partnerID) return res.status(400).json({ message: 'Client is not assigned to any partner.' });

    client.partnerID = null;
    await client.save();

    logger.info(`Admin (${req.admin.userEmail}) unassigned Client ID ${clientId} from their partner.`);
    res.status(200).json({ message: 'Client has been unassigned successfully.' });
  } catch (error) {
    logger.error(`Error unassigning client ${req.params.clientId}:`, error);
    res.status(500).json({ message: 'Failed to unassign client.' });
  }
};


// Client Softdelete Done
export const deleteClientByAdmin = async (req, res) => {
  const t = await db.sequelize.transaction();
  try {
    const { id } = req.params;
    const client = await User.findByPk(id, { transaction: t });

    if (!client) {
      await t.rollback();
      return res.status(404).json({ message: 'Client not found.' });
    }

   
    await User.update(
      { parentUserID: null },
      { where: { parentUserID: id }, transaction: t }
    );

  
    await client.destroy({ transaction: t });

    await t.commit();
    logger.info(
      `Admin (${req.admin.userEmail}) soft-deleted Client ID ${id} and detached their sub-users.`
    );
    res
      .status(200)
      .json({ message: 'Client soft-deleted and sub-users are now independent.' });
  } catch (error) {
    await t.rollback();
    logger.error(`Error soft-deleting client ID ${req.params.id}:`, error);
    res.status(500).json({ message: 'Failed to delete client.' });
  }
};

// Get active users with time period filters
export const getActiveUsers = async (req, res) => {
  try {
    const { period, search, expiryDateFrom, expiryDateTo, page = 1, limit = 10 } = req.query;

    // Calculate pagination
    const pageNum = parseInt(page);
    const pageSize = parseInt(limit);
    const offset = (pageNum - 1) * pageSize;  

    // Calculate time periods
    const now = new Date();
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const last2Weeks = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Get counts for EXCLUSIVE time periods
    const counts = {
      // Only last 24 hours
      last24Hours: await User.count({
        where: {
          lastActivity: { [Op.gte]: last24Hours },
          registrationStatus: 'Completed',
          isVerified: true
        }
      }),
      // Between 1 day and 7 days ago (exclusive of last 24 hours)
      lastWeek: await User.count({
        where: {
          lastActivity: {
            [Op.gte]: lastWeek,
            [Op.lt]: last24Hours
          },
          registrationStatus: 'Completed',
          isVerified: true
        }
      }),
      // Between 7 days and 14 days ago (exclusive of last week)
      last2Weeks: await User.count({
        where: {
          lastActivity: {
            [Op.gte]: last2Weeks,
            [Op.lt]: lastWeek
          },
          registrationStatus: 'Completed',
          isVerified: true
        }
      }),
      // Between 14 days and 30 days ago (exclusive of last 2 weeks)
      last30Days: await User.count({
        where: {
          lastActivity: {
            [Op.gte]: last30Days,
            [Op.lt]: last2Weeks
          },
          registrationStatus: 'Completed',
          isVerified: true
        }
      })
    };

    // Build where clause for user data query
    const whereClause = {
      registrationStatus: 'Completed',
      isVerified: true
    };

    // Apply period filter with EXCLUSIVE ranges
    if (period) {
      switch (period) {
        case '24hours':
          whereClause.lastActivity = { [Op.gte]: last24Hours };
          break;
        case 'week':
          whereClause.lastActivity = {
            [Op.gte]: lastWeek,
            [Op.lt]: last24Hours
          };
          break;
        case '2weeks':
          whereClause.lastActivity = {
            [Op.gte]: last2Weeks,
            [Op.lt]: lastWeek
          };
          break;
        case '30days':
          whereClause.lastActivity = {
            [Op.gte]: last30Days,
            [Op.lt]: last2Weeks
          };
          break;
        default:
          break;
      }
    }

    // Apply search filter (search by name or email)
    if (search) {
      whereClause[Op.or] = [
        { userFullname: { [Op.like]: `%${search}%` } },
        { userEmail: { [Op.like]: `%${search}%` } }
      ];
    }

    // Apply expiry date filter
    if (expiryDateFrom || expiryDateTo) {
      const dateFilter = {};
      if (expiryDateFrom) {
        dateFilter[Op.gte] = new Date(expiryDateFrom);
      }
      if (expiryDateTo) {
        dateFilter[Op.lte] = new Date(expiryDateTo);
      }
      whereClause.subscriptionExpiryDate = dateFilter;
    }

    // Fetch user data
    const users = await User.findAll({
      where: whereClause,
      attributes: [
        'userID',
        'userFullname',
        'userEmail',
        'planName',
        'subscriptionExpiryDate',
        'subscriptionStatus',
        'lastActivity',
        'createdAt'
      ],
      include: [
        {
          model: Partner,
          as: 'Partner',
          attributes: ['partnerID', 'fullName', 'companyName']
        }
      ],
      order: [['lastActivity', 'DESC']],
      limit: pageSize,
      offset: offset
    });

    // Get total count for pagination
    const totalItems = await User.count({ where: whereClause });
    const totalPages = Math.ceil(totalItems / pageSize);

    res.status(200).json({
      counts,
      users,
      pagination: {
        currentPage: pageNum,
        pageSize: pageSize,
        totalItems: totalItems,
        totalPages: totalPages
      }
    });
  } catch (error) {
    logger.error('Error fetching active users:', error);
    res.status(500).json({ message: 'Failed to fetch active users.' });
  }
};