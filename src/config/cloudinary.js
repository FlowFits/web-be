require('dotenv').config();

const { v2: cloudinary } = require('cloudinary');

const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

const avatarFolder = (process.env.CLOUDINARY_AVATAR_FOLDER || 'flowfits/avatars').trim();

cloudinary.config({
  cloud_name: cloudName,
  api_key: apiKey,
  api_secret: apiSecret,
  secure: true,
});

function isConfigured() {
  return Boolean(cloudName && apiKey && apiSecret);
}

module.exports = { cloudinary, avatarFolder, isConfigured };
