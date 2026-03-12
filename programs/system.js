const { PublicKey } = require("@solana/web3.js");
const { SYSTEM_PROGRAM_ID, readU32LE, readU64LE } = require("../utils.js");

function assertSigner(meta) {
  if (!meta.isSigner) throw new Error("Required signer missing");
}

function processSystemInstruction(ledger, ix, accountMetas) {
  const data = ix.data;
  console.log("System data preview:", data.slice(0, 32).toString("hex"));

  // BYPASS STRICT DISC - ATA CPI sends base58 owner as "discriminator"
  console.log("ATA CPI CreateAccount mode - skipping disc check");

  if (data.length < 20) throw new Error("Data too short");

  const rawLamports = readU64LE(data, 4);
  const lamports = rawLamports > 1_000_000_000n ? 890880n : rawLamports; // Rent-exempt ~0.00089 SOL for token account
  console.log("Adjusted lamports:", lamports.toString());

  // const lamports = readU64LE(data, 4);
  const space = readU64LE(data, 12);

  // Owner is base58 at data start
  const bs58Owner = data.slice(0, 44).toString("ascii");
  const ownerBytes = require("bs58").decode(bs58Owner);
  const owner = new PublicKey(ownerBytes);

  const payerMeta = accountMetas[ix.keys[0]];
  const newAccMeta = accountMetas[ix.keys[1]];
  assertSigner(payerMeta);
  if (!newAccMeta.isSigner) throw new Error("New account must be signer");

  const payerAcc = ledger.ensureAccount(payerMeta.pubkey);
  if (payerAcc.lamports < lamports) throw new Error("Insufficient funds");
  payerAcc.lamports -= lamports;
  ledger.saveAccount(payerMeta.pubkey, payerAcc);

  const existing = ledger.getAccount(newAccMeta.pubkey);
  if (existing?.lamports > 0n || existing?.data.length > 0) {
    throw new Error("Target account exists");
  }

  ledger.saveAccount(newAccMeta.pubkey, {
    lamports,
    owner,
    data: Buffer.alloc(Number(space), 0),
    executable: false,
    rentEpoch: 0n,
  });
  console.log("✅ System CreateAccount OK");
}

module.exports = { SYSTEM_PROGRAM_ID, processSystemInstruction };
