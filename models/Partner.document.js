import { DataTypes } from 'sequelize';

export default (sequelize) => {
    const PartnerDocument = sequelize.define('PartnerDocument', {
        docID: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true
        },

        partnerID: {
            type: DataTypes.INTEGER,
            allowNull: false
        },

        documentType: {
            type: DataTypes.STRING(50),
            allowNull: false
        },
        filePath: {
            type: DataTypes.STRING(255),
            allowNull: false
        },
        fileOriginalName: {
            type: DataTypes.STRING(255),
            allowNull: false
        },
        fileMimeType: {
            type: DataTypes.STRING(100),
            allowNull: false
        },
        version: {
            type: DataTypes.INTEGER, allowNull: false,
            defaultValue: 1
        },
        isLatest: {
            type: DataTypes.BOOLEAN, allowNull: false,
            defaultValue: true
        }

    }, {
        tableName: 'partner_documents',
        timestamps: true, // `createdAt` and `updatedAt`
    });

    return PartnerDocument;
}; 