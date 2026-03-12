const { PublicKey } = require("@solana/web3.js");
const { ATAPROGRAM_ID, TOKEN_PROGRAM_ID, deriveATA } = require("../utils.js");
const { TOKEN_ACCOUNT_SIZE, encodeTokenAccount } = require("./token.js");

async function processATAInstruction(ledger, ix, accountMetas) {
  const data = ix.data;
  console.log("ATA ix data hex first 16:", data.slice(0, 16).toString("hex"));
  // Discriminator is u8 or empty for Create (0)
  if (data.length > 0 && data.readUInt8(0) !== 0) {
    throw new Error(
      `Unsupported ATA instruction discriminator: ${data.readUInt8(0)}`
    );
  }

  const payerMeta = accountMetas[ix.keys[0]];
  const ataMeta = accountMetas[ix.keys[1]];
  const ownerMeta = accountMetas[ix.keys[2]];
  const mintMeta = accountMetas[ix.keys[3]];
  const systemMeta = accountMetas[ix.keys[4]];
  const tokenProgramMeta = accountMetas[ix.keys[5]];

  if (tokenProgramMeta.pubkey !== TOKEN_PROGRAM_ID.toBase58()) {
    throw new Error("Invalid token program");
  }

  const ownerPk = new PublicKey(ownerMeta.pubkey);
  const mintPk = new PublicKey(mintMeta.pubkey);
  const [derived] = await deriveATA(ownerPk, mintPk);
  if (derived.toBase58() !== ataMeta.pubkey) {
    throw new Error("ATA address mismatch");
  }

  const existing = ledger.getAccount(ataMeta.pubkey);
  if (existing && (existing.lamports > 0n || existing.data.length > 0)) {
    throw new Error("ATA already exists");
  }

  const payerAcc = ledger.ensureAccount(payerMeta.pubkey);
  const rent = ledger.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_SIZE);
  if (payerAcc.lamports < rent) {
    throw new Error("Insufficient funds for ATA rent");
  }
  payerAcc.lamports -= rent;
  ledger.saveAccount(payerMeta.pubkey, payerAcc);

  const tokenData = encodeTokenAccount({
    mint: mintPk,
    owner: ownerPk,
    amount: 0n,
    state: 1,
  });
  ledger.saveAccount(ataMeta.pubkey, {
    lamports: rent,
    owner: TOKEN_PROGRAM_ID,
    data: tokenData,
    executable: false,
    rentEpoch: 0,
  });

  console.log("✅ ATA created and initialized");
}

module.exports = { ATAPROGRAM_ID, processATAInstruction };
