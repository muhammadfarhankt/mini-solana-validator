// const crypto = require('crypto').webcrypto;
const crypto = require("crypto");
const bs58 = require("bs58");

const { PublicKey } = require("@solana/web3.js");
const { SYSTEM_PROGRAM_ID } = require("./utils");

class Ledger {
  constructor() {
    this.accounts = new Map(); // pubkeyBase58 -> { lamports, owner: PublicKey, data: Buffer, executable, rentEpoch }
    this.slot = 1;
    this.blockHeight = 1;
    this.issuedBlockhashes = new Set(); // base58 strings
    this.txStatuses = new Map(); // sigBase58 -> status object
  }

  getSlot() {
    return this.slot;
  }

  incrementSlotAndBlock() {
    this.slot += 1;
    this.blockHeight += 1;
  }

  getBlockHeight() {
    return this.blockHeight;
  }

  newBlockhash() {
    const rand = crypto.randomBytes(32); // Buffer
    const hash = bs58.encode(rand);
    this.issuedBlockhashes.add(hash);
    return {
      blockhash: hash,
      lastValidBlockHeight: this.blockHeight + 1000,
    };
  }

  // newBlockhash() {
  //   // Any random 32 bytes encoded as base58 is fine, but track it
  //   const rand = crypto.getRandomValues(new Uint8Array(32));
  //   const buf = Buffer.from(rand);
  //   const hash = require('bs58').encode(buf);
  //   this.issuedBlockhashes.add(hash);
  //   return {
  //     blockhash: hash,
  //     lastValidBlockHeight: this.blockHeight + 1000,
  //   };
  // }

  isKnownBlockhash(blockhash) {
    return this.issuedBlockhashes.has(blockhash);
  }

  getAccount(pubkey) {
    const key = pubkey instanceof PublicKey ? pubkey.toBase58() : pubkey;
    const acc = this.accounts.get(key);
    if (!acc) return null;
    return {
      pubkey: key,
      lamports: acc.lamports,
      owner: acc.owner,
      data: Buffer.from(acc.data),
      executable: acc.executable,
      rentEpoch: acc.rentEpoch,
    };
  }

  saveAccount(pubkey, account) {
    const key = pubkey instanceof PublicKey ? pubkey.toBase58() : pubkey;
    this.accounts.set(key, {
      lamports: account.lamports ?? 0n,
      owner: account.owner ?? SYSTEM_PROGRAM_ID,
      data: account.data ?? Buffer.alloc(0),
      executable: account.executable ?? false,
      rentEpoch: account.rentEpoch ?? 0,
    });
  }

  ensureAccount(pubkey) {
    let acc = this.getAccount(pubkey);
    if (!acc) {
      acc = {
        lamports: 0n,
        owner: SYSTEM_PROGRAM_ID,
        data: Buffer.alloc(0),
        executable: false,
        rentEpoch: 0,
      };
      this.saveAccount(pubkey, acc);
    }
    return this.getAccount(pubkey);
  }

  getBalance(pubkey) {
    const acc = this.getAccount(pubkey);
    return acc ? Number(acc.lamports) : 0;
  }

  // simple rent formula
  getMinimumBalanceForRentExemption(dataSize) {
    return (dataSize + 128) * 2;
  }
}

module.exports = {
  Ledger,
};
