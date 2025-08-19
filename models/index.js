import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import sequelize from '../database/sequelize.js';
import { DataTypes } from 'sequelize';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = { sequelize };

const files = fs.readdirSync(__dirname)
  .filter(file => file !== 'index.js' && file.endsWith('.js'));

for (const file of files) {
  const filePath = pathToFileURL(path.join(__dirname, file)).href;
  const { default: modelDef } = await import(filePath);
  const model = modelDef(sequelize, DataTypes);
  db[model.name] = model;
}

db.Admin.hasMany(db.AdminPermission, { foreignKey: 'adminID', as: 'Permissions' });
db.AdminPermission.belongsTo(db.Admin, { foreignKey: 'adminID', as: 'Admin' });

// Associations
Object.keys(db).forEach(name => {
  if (db[name].associate) {
    db[name].associate(db);
  }
});

export default db;
