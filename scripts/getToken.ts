import mongoose from 'mongoose';
import { createSecurityModule } from '@tredops/security';
import config from '../src/config/index.js';

const accessTokenId = process.argv[2];
if (!accessTokenId) {
  console.error('Usage: npx tsx scripts/getToken.ts <accessTokenId>');
  process.exit(1);
}

async function main() {
  await mongoose.connect(config.database.url);

  const security = createSecurityModule({
    mongoose,
    config: {
      jwt: { secret: config.jwt.secret, expiresIn: config.jwt.expiresIn },
      accessToken: { encryptionSecret: config.accessToken.encryptionSecret },
    },
  });

  const token = await security.getDecryptedToken(accessTokenId);
  if (!token) {
    console.error(`No active token found for AccessToken: ${accessTokenId}`);
    process.exit(1);
  }

  console.log(token);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
