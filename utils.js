// utils.js
const bs58 = require("bs58");
const nacl = require("tweetnacl");
const { PublicKey } = require("@solana/web3.js");

const SYSTEM_PROGRAM_ID = new PublicKey("11111111111111111111111111111111");
const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);
const ATA_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
);

function encodeBase58(buf) {
  return bs58.encode(buf);
}

function decodeBase58(str) {
  return Buffer.from(bs58.decode(str));
}

function encodeBase64(buf) {
  return buf.toString("base64");
}

function decodeBase64(str) {
  return Buffer.from(str, "base64");
}

function readU64LE(buf, offset = 0) {
  return buf.readBigUInt64LE(offset);
}

function writeU64LE(value) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(value), 0);
  return b;
}

function readU32LE(buf, offset = 0) {
  if (buf.length < offset + 4) {
    throw new Error(`Buffer too short for U32 at offset ${offset}`);
  }
  return buf.readUInt32LE(offset);
}

function writeU32LE(value) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value, 0);
  return b;
}

// PDA derivation like getAssociatedTokenAddress
async function deriveATA(ownerPubkey, mintPubkey) {
  const seeds = [
    ownerPubkey.toBuffer(),
    TOKEN_PROGRAM_ID.toBuffer(),
    mintPubkey.toBuffer(),
  ];
  const [ata] = await PublicKey.findProgramAddress(seeds, ATA_PROGRAM_ID);
  return ata;
}

module.exports = {
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  ATA_PROGRAM_ID,
  encodeBase58,
  decodeBase58,
  encodeBase64,
  decodeBase64,
  readU64LE,
  writeU64LE,
  readU32LE,
  writeU32LE,
  deriveATA,
};
