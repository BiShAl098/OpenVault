// server.js
import express from "express";
import cors from "cors";
import multer from "multer";
import axios from "axios";
import FormData from "form-data";
import { ethers } from "ethers";
import dotenv from "dotenv";
import { readFileSync } from "fs";

dotenv.config();
const { abi: OpenVaultABI } = JSON.parse(
  readFileSync(new URL("./OpenVaultABI.json", import.meta.url))
);

const app = express();
app.use(cors());
app.use(express.json());
const upload = multer();

// --- Read-only chain connection (no private key needed, this only reads) ---
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const RPC_URL = process.env.RPC_URL; // e.g. an Alchemy/Infura/Sepolia URL, or your local node
const provider = new ethers.JsonRpcProvider(RPC_URL);
const contract = new ethers.Contract(CONTRACT_ADDRESS, OpenVaultABI, provider);

// Signed access requests older than this are rejected (replay protection)
const ACCESS_MESSAGE_TTL_MS = 5 * 60 * 1000;

// -----------------------------------------------------------------
// UPLOAD — pin privately on Pinata. Only the CID goes on-chain, and
// the CID alone can no longer be resolved on any public IPFS gateway.
// -----------------------------------------------------------------
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file provided" });

    const data = new FormData();
    data.append("file", req.file.buffer, req.file.originalname);
    data.append("network", "private"); // <-- the important change

    const result = await axios.post(
      "https://uploads.pinata.cloud/v3/files",
      data,
      {
        maxBodyLength: Infinity,
        headers: {
          ...data.getHeaders(),
          Authorization: `Bearer ${process.env.PINATA_JWT}`,
        },
      }
    );

    res.json({ cid: result.data.data.cid });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: "Upload failed" });
  }
});

// -----------------------------------------------------------------
// DOWNLOAD — the trust chain for every request:
//   1. Recover who actually signed the message (not who the client claims)
//   2. Reject stale/replayed signatures
//   3. Re-check permission ourselves, directly against the contract
//   4. Only then mint a short-lived Pinata link, scoped to this one CID
// -----------------------------------------------------------------
app.post("/request-access", async (req, res) => {
  try {
    const { owner, cid, requester, signature, timestamp } = req.body;
    if (!owner || !cid || !requester || !signature || !timestamp) {
      return res.status(400).json({ error: "Missing fields" });
    }

    if (Date.now() - Number(timestamp) > ACCESS_MESSAGE_TTL_MS) {
      return res.status(401).json({ error: "Request expired, please retry" });
    }

    const message = `Requesting access to file ${cid} owned by ${owner} at ${timestamp}`;
    const recovered = ethers.verifyMessage(message, signature);
    if (recovered.toLowerCase() !== requester.toLowerCase()) {
      return res.status(401).json({ error: "Signature does not match requester" });
    }

    // Simulate getFiles() as if `recovered` were msg.sender.
    // The contract itself reverts with AccessDenied() if unauthorized —
    // we don't trust the frontend's own judgement on this at all.
    try {
      await contract.getFiles(owner, { from: recovered });
    } catch {
      return res.status(403).json({ error: "Access denied on-chain" });
    }

    const linkRes = await axios.post(
      "https://api.pinata.cloud/v3/files/private/download_link",
      {
        url: `https://${process.env.PINATA_GATEWAY_URL}/files/${cid}`,
        expires: 60, // seconds — deliberately short-lived
        date: Math.floor(Date.now() / 1000),
        method: "GET",
      },
      { headers: { Authorization: `Bearer ${process.env.PINATA_JWT}` } }
    );

    res.json({ url: linkRes.data.data });
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: "Access link generation failed" });
  }
});

app.listen(5000, () => console.log("Server running on port 5000"));