// tx.js
const nacl = require("tweetnacl");
const { PublicKey } = require("@solana/web3.js");
const { SYSTEM_PROGRAM_ID } = require("./programs/system");
const {
  TOKEN_PROGRAM_ID,
  processTokenInstruction,
} = require("./programs/token");
const { ATA_PROGRAM_ID, processATAInstruction } = require("./programs/ata");

function verifySignatures(tx) {
  if (!tx || !tx.message) {
    throw new Error("Invalid transaction: no message");
  }

  let msgData;
  if ("staticAccountKeys" in tx.message) {
    // VersionedTransaction v0
    msgData = tx.message.serialize();
  } else {
    // Legacy
    msgData = tx.serializeMessage();
  }

  const pks =
    "staticAccountKeys" in tx.message
      ? tx.message.staticAccountKeys
      : tx.message.accountKeys;

  for (let i = 0; i < tx.signatures.length; i++) {
    const sig = tx.signatures[i];
    const pk = pks[i];
    if (!sig || sig.every((b) => b === 0)) {
      throw new Error("Invalid/missing signature");
    }
    const ok = nacl.sign.detached.verify(
      new Uint8Array(msgData),
      new Uint8Array(sig),
      pk.toBytes()
    );
    if (!ok) {
      throw new Error("Signature verification failed");
    }
  }
}

async function executeTransaction(ledger, tx) {
  console.log("=== Tx Debug ===");
  console.log("- signatures:", tx.signatures?.length || "missing");
  console.log("- instructions:", tx.message.instructions.length);

  verifySignatures(tx);

  let message, accountKeys, header;

  if ("staticAccountKeys" in tx.message) {
    // VersionedTransaction v0
    message = tx.message;
    accountKeys = message.staticAccountKeys.map((k) => k.toBase58());
    header = message.header;
    console.log("✅ VersionedTransaction");
  } else {
    // Legacy Transaction
    message = tx.message;
    accountKeys = message.accountKeys.map((k) => k.toBase58());
    header = message.header;
    console.log("✅ Legacy Transaction");
  }

  console.log("- accountKeys:", accountKeys.length);

  console.log("- accountKeys:", accountKeys.join(", "));

  // console.log('- accountKeys list:', accountKeys);

  console.log("- recentBlockhash:", message.recentBlockhash);

  if (!ledger.isKnownBlockhash(message.recentBlockhash)) {
    throw new Error("Unknown blockhash");
  }

  const accountMetas = accountKeys.map((pk, i) => {
    const isSigner = i < header.numRequiredSignatures;
    const isWritable =
      i < header.numRequiredSignatures + header.numReadonlySignedAccounts ||
      (i >= header.numRequiredSignatures &&
        i < accountKeys.length - header.numReadonlyUnsignedAccounts);
    return { pubkey: pk, isSigner, isWritable };
  });

  for (let ixIdx = 0; ixIdx < message.instructions.length; ixIdx++) {
    const ix = message.instructions[ixIdx];
    console.log(`\n--- Instruction ${ixIdx} ---`);
    console.log("- programIdIndex:", ix.programIdIndex);
    console.log("- accounts:", ix.accounts);
    console.log("- data hex:", Buffer.from(ix.data).toString("hex"));

    const programId = new PublicKey(accountKeys[ix.programIdIndex]);

    console.log("- program pubkey:", programId.toBase58());

    const programData = Buffer.from(ix.data);
    const keys = ix.accounts;

    const ctxIx = {
      programId,
      data: programData,
      keys,
    };

    try {
      if (programId.equals(SYSTEM_PROGRAM_ID)) {
        require("./programs/system").processSystemInstruction(
          ledger,
          ctxIx,
          accountMetas
        );
        console.log("✅ System OK");
      } else if (programId.equals(TOKEN_PROGRAM_ID)) {
        processTokenInstruction(ledger, ctxIx, accountMetas);
        console.log("✅ Token OK");
      } else if (programId.equals(ATA_PROGRAM_ID)) {
        await processATAInstruction(ledger, ctxIx, accountMetas);
        console.log("✅ ATA OK");
      } else {
        console.log("❌ Unsupported program:", programId.toBase58());
        throw new Error("Unsupported program");
      }
    } catch (e) {
      console.log("❌ Instruction failed:", e.message);
      throw e;
    }
  }

  console.log("✅ All instructions executed");
  ledger.incrementSlotAndBlock();
}

module.exports = {
  executeTransaction,
};
