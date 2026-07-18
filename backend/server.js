import express from "express";
import cors from "cors";
import multer from "multer";
import axios from "axios";
import FormData from "form-data";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const upload = multer({ limits: { fileSize: 25 * 1024 * 1024 } }); // 25MB cap

// Allow the Vite dev server (and anything set via FRONTEND_ORIGIN) to call this API.
// Vite's default port shifts (5173, 5174, ...) if one is already taken, so
// allow the common local dev ports plus whatever's explicitly configured.
const allowedOrigins = [
  process.env.FRONTEND_ORIGIN,
  "http://localhost:5173",
  "http://localhost:5174",
].filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
  })
);

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    pinataConfigured: Boolean(process.env.PINATA_API_KEY && process.env.PINATA_API_SECRET),
  });
});

app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file was received." });
    }
    if (!process.env.PINATA_API_KEY || !process.env.PINATA_API_SECRET) {
      return res.status(500).json({ error: "Pinata credentials aren't configured on the server." });
    }

    console.log("Received file:", req.file.originalname, `(${req.file.size} bytes)`);

    const data = new FormData();
    data.append("file", req.file.buffer, req.file.originalname);
    data.append(
      "pinataMetadata",
      JSON.stringify({ name: req.file.originalname })
    );

    const result = await axios.post(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      data,
      {
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        headers: {
          ...data.getHeaders(),
          pinata_api_key: process.env.PINATA_API_KEY,
          pinata_secret_api_key: process.env.PINATA_API_SECRET,
        },
      }
    );

    console.log("Pinata response:", result.data);
    res.json({
      ipfsHash: result.data.IpfsHash,
      url: `https://gateway.pinata.cloud/ipfs/${result.data.IpfsHash}`,
    });
  } catch (err) {
    if (err.response) {
      console.error("Pinata rejected the upload:", err.response.status, err.response.data);
      res
        .status(502)
        .json({ error: err.response.data?.error?.details || err.response.data?.error || "Pinata rejected the upload." });
    } else {
      console.error("Upload failed:", err.message);
      res.status(500).json({ error: "Upload failed — check server logs." });
    }
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`OpenVault backend running on port ${PORT}`));