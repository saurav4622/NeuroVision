// Script to reset admin users in the database
require('dotenv').config();
const crypto = require('crypto');
const mongoose = require('mongoose');
const readline = require('readline');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const { config } = require('./config');
const { setServers } = require('node:dns/promises');
setServers(['8.8.8.8', '1.1.1.1']);

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

async function prompt(question) {
  return new Promise(resolve => rl.question(question, resolve));
}

async function main() {
  const secret = process.env.ADMIN_CREATION_SECRET;
  if (!secret) {
    console.error('ADMIN_CREATION_SECRET is not set in environment variables.');
    rl.close();
    process.exit(1);
  }

  const secretArg = process.argv.find(arg => arg.startsWith('--secret='));
  const providedSecret = secretArg ? secretArg.slice('--secret='.length) : await prompt('Enter ADMIN_CREATION_SECRET: ');

  const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
  if (!crypto.timingSafeEqual(sha(providedSecret), sha(secret))) {
    console.error('Invalid ADMIN_CREATION_SECRET. Aborting.');
    rl.close();
    process.exit(1);
  }

  const confirmation = await prompt('WARNING: This will delete all existing admin users. Type "RESET_ALL_ADMINS" to proceed: ');
  if (confirmation !== 'RESET_ALL_ADMINS') {
    console.log('Confirmation did not match. Aborting.');
    rl.close();
    return;
  }

  await mongoose.connect(config.MONGODB_URI, { useNewUrlParser: true, useUnifiedTopology: true });
  console.log('Connected to MongoDB');

  // Delete all admin users
  await User.deleteMany({ role: 'admin' });
  console.log('All admin users deleted.');

  // Prompt to create a new admin
  const name = await prompt('New Admin Name: ');
  const email = await prompt('New Admin Email: ');
  const password = await prompt('New Admin Password: ');
  const hashedPassword = await bcrypt.hash(password, 10);
  const admin = new User({
    name,
    email,
    password: hashedPassword,
    role: 'admin',
    isEmailVerified: true
  });
  await admin.save();
  console.log('New admin created and verified!');
  rl.close();
  mongoose.disconnect();
}

main().catch(err => {
  console.error(err);
  rl.close();
  mongoose.disconnect();
});
