export default (sequelize, DataTypes) => {
  const ProductVersion = sequelize.define('ProductVersion', {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    productVersion: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: '1.0.0',
      
    }
  }, {
    tableName: 'ProductVersion',
    timestamps: true
  });

  return ProductVersion;
};
