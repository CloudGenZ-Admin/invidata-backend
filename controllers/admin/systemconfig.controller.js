import db from '../../models/index.js';
const  SystemConfig = db.SystemConfig


export const getSystemConfigs = async (req, res) => {
  try {
    let config = await SystemConfig.findOne();

    if (!config) {
    
      config = await SystemConfig.create({});
    }

    res.status(200).json({
      success: true,
      data: config,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};


export const createOrUpdateSystemConfig = async (req, res) => {
  try {
    let config = await SystemConfig.findOne();

    if (!config) {
      config = await SystemConfig.create(req.body);
    } else {
      await config.update(req.body);
    }

    res.status(200).json({
      success: true,
      message: "System Configuration updated successfully",
      data: config,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
