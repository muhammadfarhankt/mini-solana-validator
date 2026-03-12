const { Connection, Keypair, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const conn = new Connection("http://127.0.0.1:3000", {
  commitment: "confirmed",
});

(async () => {
  const kp = Keypair.generate();
  console.log("PUBKEY:", kp.publicKey.toBase58()); // <= ADD THIS LINE
  const sig = await conn.requestAirdrop(kp.publicKey, LAMPORTS_PER_SOL);
  console.log("airdrop sig", sig);

  const bal = await conn.getBalance(kp.publicKey);
  console.log("balance", bal);
})();
