// models/teamUser.js
export default (sequelize, DataTypes) => {
  const TeamUser = sequelize.define('TeamUser', {
    teamUserID: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    userID: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false
    }
  }, {
    tableName: 'TeamUsers'
  });

  TeamUser.associate = (models) => {
    TeamUser.belongsTo(models.User, { foreignKey: 'userID', onDelete: 'CASCADE' });
  };

  return TeamUser;
};
