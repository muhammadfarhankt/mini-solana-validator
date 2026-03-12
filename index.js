// index.js
const express = require("express");
const bodyParser = require("body-parser");
const crypto = require("crypto");

const { PublicKey } = require("@solana/web3.js");
const Transaction = require("@solana/web3.js").Transaction;
const VersionedTransaction = require("@solana/web3.js").VersionedTransaction;

const {
  encodeBase64,
  decodeBase64,
  encodeBase58,
  decodeBase58,
} = require("./utils");
const { Ledger } = require("./ledger");
const {
  TOKEN_PROGRAM_ID,
  TOKEN_ACCOUNT_SIZE,
  decodeTokenAccount,
} = require("./programs/token");
const { executeTransaction } = require("./tx");

const app = express();
app.use(bodyParser.json());

const ledger = new Ledger();

function rpcError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message },
  };
}

function rpcResult(id, result) {
  return {
    jsonrpc: "2.0",
    id,
    result,
  };
}

app.post("/", async (req, res) => {
  const { id, method, params } = req.body || {};
  if (!req.body || req.body.jsonrpc !== "2.0" || typeof method !== "string") {
    return res.json(rpcError(id ?? null, -32600, "Invalid request"));
  }

  try {
    switch (method) {
      case "getVersion": {
        return res.json(
          rpcResult(id, {
            "solana-core": "mini-validator-1.0.0",
            "feature-set": 0,
          })
        );
      }
      case "getSlot": {
        return res.json(rpcResult(id, ledger.getSlot()));
      }
      case "getBlockHeight": {
        return res.json(rpcResult(id, ledger.getBlockHeight()));
      }
      case "getHealth": {
        return res.json(rpcResult(id, "ok"));
      }
      case "getLatestBlockhash": {
        const info = ledger.newBlockhash();
        return res.json(
          rpcResult(id, {
            context: { slot: ledger.getSlot() },
            value: {
              blockhash: info.blockhash,
              lastValidBlockHeight: info.lastValidBlockHeight,
            },
          })
        );
      }
      case "getBalance": {
        const [pkBase58] = params;
        const lamports = ledger.getBalance(pkBase58);
        return res.json(
          rpcResult(id, {
            context: { slot: ledger.getSlot() },
            value: lamports,
          })
        );
      }
      case "getAccountInfo": {
        const [pkBase58] = params;
        const acc = ledger.getAccount(pkBase58);
        if (!acc) {
          return res.json(
            rpcResult(id, {
              context: { slot: ledger.getSlot() },
              value: null,
            })
          );
        }
        return res.json(
          rpcResult(id, {
            context: { slot: ledger.getSlot() },
            value: {
              data: [encodeBase64(acc.data), "base64"],
              executable: acc.executable,
              lamports: Number(acc.lamports),
              owner: acc.owner.toBase58(),
              rentEpoch: acc.rentEpoch,
            },
          })
        );
      }
      case "getMinimumBalanceForRentExemption": {
        const [dataSize] = params;
        const v = ledger.getMinimumBalanceForRentExemption(dataSize);
        return res.json(rpcResult(id, v));
      }
      case "getTokenAccountBalance": {
        const [pkBase58] = params;
        const acc = ledger.getAccount(pkBase58);
        if (!acc || acc.owner.toBase58() !== TOKEN_PROGRAM_ID.toBase58()) {
          return res.json(
            rpcError(id, -32003, "Account not found or not token account")
          );
        }
        if (acc.data.length !== TOKEN_ACCOUNT_SIZE) {
          return res.json(rpcError(id, -32003, "Invalid token account size"));
        }
        const ta = decodeTokenAccount(acc.data);
        const amountStr = ta.amount.toString();
        const decimals = 0; // we could look up mint decimals via mint account
        return res.json(
          rpcResult(id, {
            context: { slot: ledger.getSlot() },
            value: {
              amount: amountStr,
              decimals,
              uiAmount: Number(amountStr),
            },
          })
        );
      }
      case "getTokenAccountsByOwner": {
        const [ownerBase58, filter] = params;
        const ownerPk = new PublicKey(ownerBase58);

        let mintFilter = null;
        let programFilter = null;
        if (filter.mint) mintFilter = filter.mint;
        if (filter.programId) programFilter = filter.programId;

        const value = [];
        for (const [pubkey, acc] of ledger.accounts.entries()) {
          if (acc.owner.toBase58() !== TOKEN_PROGRAM_ID.toBase58()) continue;
          if (acc.data.length !== TOKEN_ACCOUNT_SIZE) continue;
          const ta = decodeTokenAccount(acc.data);
          if (!ta.owner.equals(ownerPk)) continue;
          if (mintFilter && ta.mint.toBase58() !== mintFilter) continue;
          if (programFilter && acc.owner.toBase58() !== programFilter) continue;

          value.push({
            pubkey,
            account: {
              data: [encodeBase64(acc.data), "base64"],
              executable: acc.executable,
              lamports: Number(acc.lamports),
              owner: acc.owner.toBase58(),
              rentEpoch: acc.rentEpoch,
            },
          });
        }

        return res.json(
          rpcResult(id, {
            context: { slot: ledger.getSlot() },
            value,
          })
        );
      }
      case "requestAirdrop": {
        const [pkBase58, lamports] = params;
        const acc = ledger.ensureAccount(pkBase58);
        acc.lamports += BigInt(lamports);
        ledger.saveAccount(pkBase58, acc);
        const sig = encodeBase58(crypto.randomBytes(64));

        // const sig = encodeBase58(crypto.randomBytes(64));
        ledger.txStatuses.set(sig, {
          slot: ledger.getSlot(),
          confirmations: null,
          err: null,
          confirmationStatus: "confirmed",
        });
        return res.json(rpcResult(id, sig));
      }
      // case 'sendTransaction': {
      //   const [encodedTx] = params;
      //   const buf = decodeBase64(encodedTx);
      //   const tx = Transaction.from(buf);

      //   try {
      //     await executeTransaction(ledger, tx);
      //   } catch (e) {
      //     return res.json(
      //       rpcError(id, -32003, `Transaction failed: ${e.message}`)
      //     );
      //   }

      //   const sig = tx.signatures[0].signature;
      //   const sigBase58 = encodeBase58(Buffer.from(sig));
      //   ledger.txStatuses.set(sigBase58, {
      //     slot: ledger.getSlot(),
      //     confirmations: null,
      //     err: null,
      //     confirmationStatus: 'confirmed',
      //   });
      //   return res.json(rpcResult(id, sigBase58));
      // }

      case "sendTransaction": {
        const [encodedTx] = params;
        const buf = decodeBase64(encodedTx);
        console.log("Tx bytes:", buf.length);

        let tx;
        const {
          Transaction,
          VersionedTransaction,
        } = require("@solana/web3.js");

        // ALWAYS try Versioned first (spl-token uses v0)
        try {
          tx = VersionedTransaction.deserialize(buf);
          console.log("✅ Parsed VersionedTransaction (deserialize)");
        } catch (e1) {
          console.log("Versioned deserialize failed:", e1.message);
          try {
            tx = Transaction.from(buf);
            console.log("✅ Parsed Legacy Transaction");
          } catch (e2) {
            console.log("Legacy failed:", e2.message);
            return res.json(
              rpcError(id, -32003, "Failed to deserialize transaction")
            );
          }
        }

        console.log("tx.signatures:", tx.signatures?.length || "missing");
        console.log("tx.message:", !!tx.message);

        if (!tx.message) {
          return res.json(
            rpcError(id, -32003, "Invalid transaction: no message")
          );
        }

        try {
          await executeTransaction(ledger, tx);
          console.log("✅ Transaction executed");
        } catch (e) {
          console.log("❌ Execution error:", e.message);
          return res.json(
            rpcError(id, -32003, `Transaction failed: ${e.message}`)
          );
        }

        const sigBuf = tx.signatures[0];
        const sigBase58 = encodeBase58(Buffer.from(sigBuf));
        ledger.txStatuses.set(sigBase58, {
          slot: ledger.getSlot(),
          confirmations: null,
          err: null,
          confirmationStatus: "confirmed",
        });
        return res.json(rpcResult(id, sigBase58));
      }

      case "getSignatureStatuses": {
        const [sigs] = params;
        const arr = sigs.map((s) => ledger.txStatuses.get(s) || null);
        return res.json(
          rpcResult(id, {
            context: { slot: ledger.getSlot() },
            value: arr,
          })
        );
      }
      default:
        return res.json(rpcError(id, -32601, "Method not found"));
    }
  } catch (e) {
    return res.json(rpcError(id, -32602, e.message));
  }
});

app.listen(3000, () => {
  console.log("Mini Solana validator listening on :3000");
});
