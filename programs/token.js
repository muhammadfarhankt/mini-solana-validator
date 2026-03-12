// programs/token.js
const { PublicKey } = require("@solana/web3.js");
const { TOKEN_PROGRAM_ID, readU64LE, readU32LE } = require("../utils");

// Token account layout offsets
const TOKEN_ACCOUNT_SIZE = 165;
const TOKEN_MINT_SIZE = 82;

function decodeMint(buf) {
  return {
    mintAuthorityOption: readU32LE(buf, 0),
    mintAuthority: new PublicKey(buf.slice(4, 36)),
    supply: readU64LE(buf, 36),
    decimals: buf[44],
    isInitialized: buf[45] === 1,
    freezeAuthorityOption: readU32LE(buf, 46),
    freezeAuthority: new PublicKey(buf.slice(50, 82)),
  };
}

function encodeMint(mint) {
  const buf = Buffer.alloc(TOKEN_MINT_SIZE);
  buf.writeUInt32LE(mint.mintAuthorityOption, 0);
  mint.mintAuthority.toBuffer().copy(buf, 4);
  buf.writeBigUInt64LE(mint.supply, 36);
  buf[44] = mint.decimals;
  buf[45] = mint.isInitialized ? 1 : 0;
  buf.writeUInt32LE(mint.freezeAuthorityOption, 46);
  mint.freezeAuthority.toBuffer().copy(buf, 50);
  return buf;
}

function decodeTokenAccount(buf) {
  return {
    mint: new PublicKey(buf.slice(0, 32)),
    owner: new PublicKey(buf.slice(32, 64)),
    amount: readU64LE(buf, 64),
    state: buf[101],
  };
}

function encodeTokenAccount(acc, prev) {
  const buf = prev ? Buffer.from(prev) : Buffer.alloc(TOKEN_ACCOUNT_SIZE);
  acc.mint.toBuffer().copy(buf, 0);
  acc.owner.toBuffer().copy(buf, 32);
  buf.writeBigUInt64LE(acc.amount, 64);
  // leave delegate/others as zero
  buf[101] = acc.state;
  return buf;
}

function requireSigner(meta) {
  if (!meta.isSigner) {
    throw new Error("Signer required");
  }
}

function processTokenInstruction(ledger, ix, accountMetas) {
  const data = ix.data;
  const disc = data[0];

  if (disc === 20) {
    // InitializeMint2
    const decimals = data[1];
    const mintAuthority = new PublicKey(data.slice(2, 34));
    const hasFreeze = data[34];
    const freezeAuthority = hasFreeze
      ? new PublicKey(data.slice(35, 67))
      : PublicKey.default;

    const mintMeta = accountMetas[ix.keys[0]];
    const mintAcc = ledger.ensureAccount(mintMeta.pubkey);
    if (mintAcc.data.length !== TOKEN_MINT_SIZE) {
      mintAcc.data = Buffer.alloc(TOKEN_MINT_SIZE);
    }
    const existing = decodeMint(mintAcc.data);
    if (existing.isInitialized) {
      throw new Error("Mint already initialized");
    }
    const mint = {
      mintAuthorityOption: 1,
      mintAuthority,
      supply: 0n,
      decimals,
      isInitialized: true,
      freezeAuthorityOption: hasFreeze ? 1 : 0,
      freezeAuthority: hasFreeze
        ? freezeAuthority
        : new PublicKey(Buffer.alloc(32)),
    };
    mintAcc.data = encodeMint(mint);
    ledger.saveAccount(mintMeta.pubkey, mintAcc);
  } else if (disc === 18) {
    // InitializeAccount3
    const owner = new PublicKey(data.slice(1, 33));
    const tokenMeta = accountMetas[ix.keys[0]];
    const mintMeta = accountMetas[ix.keys[1]];

    const tokenAcc = ledger.ensureAccount(tokenMeta.pubkey);
    tokenAcc.data = encodeTokenAccount(
      {
        mint: new PublicKey(mintMeta.pubkey),
        owner,
        amount: 0n,
        state: 1,
      },
      tokenAcc.data
    );
    ledger.saveAccount(tokenMeta.pubkey, tokenAcc);
  } else if (disc === 7) {
    // MintTo
    const amount = readU64LE(data, 1);
    const mintMeta = accountMetas[ix.keys[0]];
    const destMeta = accountMetas[ix.keys[1]];
    const authorityMeta = accountMetas[ix.keys[2]];

    requireSigner(authorityMeta);

    const mintAcc = ledger.ensureAccount(mintMeta.pubkey);
    const tokAcc = ledger.ensureAccount(destMeta.pubkey);

    const mint = decodeMint(mintAcc.data);
    if (!mint.isInitialized) throw new Error("Mint not initialized");
    if (!mint.mintAuthority.equals(new PublicKey(authorityMeta.pubkey))) {
      throw new Error("Mint authority mismatch");
    }

    const ta = decodeTokenAccount(tokAcc.data);
    if (!ta.mint.equals(new PublicKey(mintMeta.pubkey))) {
      throw new Error("Destination mint mismatch");
    }

    ta.amount += amount;
    mint.supply += amount;

    tokAcc.data = encodeTokenAccount(ta, tokAcc.data);
    mintAcc.data = encodeMint(mint);

    ledger.saveAccount(destMeta.pubkey, tokAcc);
    ledger.saveAccount(mintMeta.pubkey, mintAcc);
  } else if (disc === 3 || disc === 12) {
    // Transfer / TransferChecked
    const amount = readU64LE(data, 1);
    let decimals = null;
    if (disc === 12) {
      decimals = data[9];
    }

    const sourceMeta = accountMetas[ix.keys[0]];
    const destinationMeta = accountMetas[ix.keys[disc === 12 ? 2 : 1]];
    const ownerMeta = accountMetas[ix.keys[disc === 12 ? 3 : 2]];

    requireSigner(ownerMeta);

    const sourceAcc = ledger.ensureAccount(sourceMeta.pubkey);
    const destAcc = ledger.ensureAccount(destinationMeta.pubkey);

    const sourceTA = decodeTokenAccount(sourceAcc.data);
    const destTA = decodeTokenAccount(destAcc.data);

    if (!sourceTA.owner.equals(new PublicKey(ownerMeta.pubkey))) {
      throw new Error("Owner mismatch");
    }
    if (sourceTA.amount < amount) {
      throw new Error("Insufficient token balance");
    }
    if (disc === 12) {
      const mintMeta = accountMetas[ix.keys[1]];
      const mintAcc = ledger.ensureAccount(mintMeta.pubkey);
      const mint = decodeMint(mintAcc.data);
      if (mint.decimals !== decimals) {
        throw new Error("Decimals mismatch");
      }
    }

    sourceTA.amount -= amount;
    destTA.amount += amount;

    sourceAcc.data = encodeTokenAccount(sourceTA, sourceAcc.data);
    destAcc.data = encodeTokenAccount(destTA, destAcc.data);

    ledger.saveAccount(sourceMeta.pubkey, sourceAcc);
    ledger.saveAccount(destinationMeta.pubkey, destAcc);
  } else if (disc === 8) {
    // Burn
    const amount = readU64LE(data, 1);
    const tokenMeta = accountMetas[ix.keys[0]];
    const mintMeta = accountMetas[ix.keys[1]];
    const ownerMeta = accountMetas[ix.keys[2]];

    requireSigner(ownerMeta);

    const tokAcc = ledger.ensureAccount(tokenMeta.pubkey);
    const mintAcc = ledger.ensureAccount(mintMeta.pubkey);

    const ta = decodeTokenAccount(tokAcc.data);
    const mint = decodeMint(mintAcc.data);

    if (!ta.owner.equals(new PublicKey(ownerMeta.pubkey))) {
      throw new Error("Owner mismatch");
    }
    if (ta.amount < amount) {
      throw new Error("Insufficient balance to burn");
    }

    ta.amount -= amount;
    mint.supply -= amount;

    tokAcc.data = encodeTokenAccount(ta, tokAcc.data);
    mintAcc.data = encodeMint(mint);

    ledger.saveAccount(tokenMeta.pubkey, tokAcc);
    ledger.saveAccount(mintMeta.pubkey, mintAcc);
  } else if (disc === 9) {
    // CloseAccount
    const accMeta = accountMetas[ix.keys[0]];
    const destMeta = accountMetas[ix.keys[1]];
    const ownerMeta = accountMetas[ix.keys[2]];

    requireSigner(ownerMeta);

    const acc = ledger.ensureAccount(accMeta.pubkey);
    const ta = decodeTokenAccount(acc.data);
    if (ta.amount !== 0n) {
      throw new Error("Non-zero balance");
    }

    const dest = ledger.ensureAccount(destMeta.pubkey);
    dest.lamports += acc.lamports;
    acc.lamports = 0n;
    acc.data = Buffer.alloc(TOKEN_ACCOUNT_SIZE);

    ledger.saveAccount(destMeta.pubkey, dest);
    ledger.saveAccount(accMeta.pubkey, acc);
  } else {
    throw new Error("Unsupported token instruction");
  }
}

module.exports = {
  TOKEN_PROGRAM_ID,
  TOKEN_ACCOUNT_SIZE,
  TOKEN_MINT_SIZE,
  decodeTokenAccount,
  decodeMint,
  encodeTokenAccount,
  processTokenInstruction,
};

// module.exports = {
// 	TOKEN_PROGRAM_ID,
// 	TOKEN_ACCOUNT_SIZE,
// 	TOKEN_MINT_SIZE,
// 	decodeTokenAccount,
// 	decodeMint,
// 	encodeTokenAccount,
// 	processTokenInstruction,
//   };
