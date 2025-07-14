import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sequelize from '../database/sequelize.js';
import { DataTypes } from 'sequelize';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = {sequelize};

// For Auto-load All The Models Files
fs.readdirSync(__dirname)
  .filter(file => file !== 'index.js' && file.endsWith('.js'))
  .forEach(file => {
    const model = require(path.join(__dirname, file));
    const definedModel = model.default(sequelize, DataTypes);
    db[definedModel.name] = definedModel;
  });


// Setup associations (if any)
Object.keys(db).forEach(name => {
  if (db[name].associate) {
    db[name].associate(db);
  }
});


export default db;