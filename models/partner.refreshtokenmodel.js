export default (sequelize, DataTypes) => {
  const PartnerRefreshToken = sequelize.define('PartnerRefreshToken', {
    token: { type: DataTypes.STRING, allowNull: false, unique: true },
    partnerId: { type: DataTypes.INTEGER, allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
  }, { tableName: 'PartnerRefreshTokens' });

  PartnerRefreshToken.associate = (models) => {
    PartnerRefreshToken.belongsTo(models.Partner, { foreignKey: 'partnerId', onDelete: 'CASCADE' });
  };

  return PartnerRefreshToken;
}; 