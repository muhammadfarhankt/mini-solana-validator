const {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
} = require("@solana/web3.js");
const {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} = require("@solana/spl-token");

const conn = new Connection("http://127.0.0.1:3000");

(async () => {
  const payer = Keypair.generate();
  console.log("Payer:", payer.publicKey.toBase58());

  // Airdrop SOL
  // await conn.requestAirdrop(payer.publicKey, 2 * LAMPORTS_PER_SOL);
  await conn.requestAirdrop(payer.publicKey, 10 * LAMPORTS_PER_SOL); // 10 SOL

  const bal = await conn.getBalance(payer.publicKey);
  console.log("Payer SOL after airdrop:", bal / LAMPORTS_PER_SOL);

  // Create mint (9 decimals)
  const mint = await createMint(
    conn,
    payer, // payer
    payer.publicKey, // mint authority
    null, // freeze authority
    9 // decimals
  );
  console.log("Mint:", mint.toBase58());

  // Get ATA
  const tokenAccount = await getOrCreateAssociatedTokenAccount(
    conn,
    payer,
    mint,
    payer.publicKey
  );
  console.log("Token Account:", tokenAccount.address.toBase58());

  // Mint 1000 tokens
  await mintTo(
    conn,
    payer,
    mint,
    tokenAccount.address,
    payer,
    1000 * 10 ** 9 // 1000 tokens * 10^9
  );

  console.log("✅ Token minted and ATA funded!");
})();
