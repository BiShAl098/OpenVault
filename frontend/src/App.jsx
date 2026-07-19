// App.jsx
import { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";
import axios from "axios";
import OpenVaultABI from "./OpenVaultABI.json";
import "./App.css";

const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS;
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

/**
 * Build a BrowserProvider with a static network object to avoid ENS probing issues
 * on custom/local chains (Anvil, Hardhat, etc).
 */
async function buildProvider() {
  if (!window.ethereum) throw new Error("MetaMask isn't installed.");
  const chainIdHex = await window.ethereum.request({ method: "eth_chainId" });
  const chainId = parseInt(chainIdHex, 16);
  return new ethers.BrowserProvider(window.ethereum, { chainId, name: "custom" });
}

function truncateAddress(address) {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function extractError(err) {
  // Pull the most useful message out of an ethers/MetaMask error
  try {
    return (
      err?.reason ||
      err?.shortMessage ||
      err?.data?.message ||
      err?.info?.error?.message ||
      err?.message ||
      String(err)
    );
  } catch {
    return "Unknown error";
  }
}

function safeIsAddress(addr) {
  try {
    return ethers.isAddress(addr);
  } catch {
    return false;
  }
}

function App() {
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [friend, setFriend] = useState("");
  const [accessList, setAccessList] = useState([]);
  const [account, setAccount] = useState(null);
  const [network, setNetwork] = useState(null);
  const [status, setStatus] = useState({ text: "", tone: "idle" });
  const [busy, setBusy] = useState(null);

  // pollingRef holds the interval id for periodic refresh
  const pollingRef = useRef(null);

  function setMsg(text, tone = "idle") {
    setStatus({ text, tone });
  }

  // ---------- wallet ----------

  async function connectWallet() {
    if (!window.ethereum) {
      setMsg("MetaMask isn't installed. Install it to use OpenVault.", "error");
      return;
    }
    try {
      const provider = await buildProvider();
      const accounts = await provider.send("eth_requestAccounts", []);
      if (!accounts || accounts.length === 0) {
        setMsg("No accounts returned by wallet.", "error");
        return;
      }
      setAccount(accounts[0]);
      setNetwork(await provider.getNetwork());
      setMsg("Wallet connected.", "success");
    } catch (err) {
      console.error("Wallet connect error:", err);
      setMsg(`Connect failed — ${extractError(err)}`, "error");
    }
  }

  async function switchAccount() {
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({
        method: "wallet_requestPermissions",
        params: [{ eth_accounts: {} }],
      });
      const provider = await buildProvider();
      const accounts = await provider.send("eth_requestAccounts", []);
      if (accounts && accounts.length > 0) {
        setAccount(accounts[0]);
        setMsg(`Switched to ${truncateAddress(accounts[0])}.`, "success");
      }
    } catch (err) {
      console.error("Switch account error:", err);
      setMsg(`Couldn't switch account — ${extractError(err)}`, "error");
    }
  }

  function disconnectWallet() {
    setAccount(null);
    setFiles([]);
    setAccessList([]);
    setMsg("Wallet disconnected.", "idle");
    // stop polling if any
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }

  async function getContractAndSigner() {
    if (!window.ethereum) throw new Error("MetaMask isn't installed.");
    if (!CONTRACT_ADDRESS) throw new Error("CONTRACT_ADDRESS is not set.");
    const provider = await buildProvider();
    const signer = await provider.getSigner();
    if (!signer) throw new Error("No signer available. Connect your wallet.");
    const contract = new ethers.Contract(CONTRACT_ADDRESS, OpenVaultABI.abi, signer);
    return { contract, signer, provider };
  }

  // ---------- files ----------

  async function uploadAndStore() {
    if (!account) return setMsg("Connect your wallet first.", "error");
    if (!selectedFile) return setMsg("Choose a file first.", "error");

    try {
      setBusy("upload");
      setMsg("Uploading to backend...", "pending");

      const data = new FormData();
      data.append("file", selectedFile);

      const res = await axios.post(`${BACKEND_URL}/upload`, data, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 30_000,
      });

      const ipfsHash = res.data?.ipfsHash;
      if (!ipfsHash) {
        setMsg("Upload failed — no hash returned from server.", "error");
        return;
      }

      const url = `https://gateway.pinata.cloud/ipfs/${ipfsHash}`;

      setMsg("Confirm the transaction in MetaMask...", "pending");
      const { contract, signer } = await getContractAndSigner();
      const ownerAddress = await signer.getAddress();
      const tx = await contract.storeFile(ownerAddress, url);
      setMsg("Storing on-chain — waiting for confirmation...", "pending");
      await tx.wait();

      setMsg(`Uploaded successfully. IPFS: ${ipfsHash}`, "success");
      setSelectedFile(null);
      await getFilesFor(ownerAddress);
    } catch (err) {
      console.error("Upload error:", err);
      if (axios.isAxiosError(err) && err.code === "ECONNREFUSED") {
        setMsg("Upload failed — backend not running (connection refused).", "error");
      } else {
        setMsg(`Upload failed — ${extractError(err)}`, "error");
      }
    } finally {
      setBusy(null);
    }
  }

  const getFilesFor = useCallback(
    async (address) => {
      if (!address || !safeIsAddress(address)) {
        setMsg("Enter a valid wallet address.", "error");
        return;
      }
      try {
        setBusy("files");
        const { contract } = await getContractAndSigner();
        // call as a static call (view) — ethers will do this automatically for view functions
        const result = await contract.getFiles(address);
        // normalize result to array of strings
        const normalized = Array.isArray(result) ? result.map(String) : [];
        setFiles(normalized);
        setMsg(normalized.length === 0 ? "No files found for that address." : `Loaded ${normalized.length} file(s).`, "success");
      } catch (err) {
        console.error("GetFilesFor error:", err);
        const msg = extractError(err);
        // handle common revert reasons gracefully
        if (String(msg).includes("AccessDenied") || String(msg).toLowerCase().includes("access denied")) {
          setFiles([]);
          setMsg("Couldn't load files — access denied for that address.", "error");
        } else if (String(msg).includes("missing revert data") || String(msg).includes("Internal JSON-RPC error")) {
          setFiles([]);
          setMsg("Couldn't load files — RPC error from provider. Try switching network or restarting MetaMask.", "error");
        } else {
          setFiles([]);
          setMsg(`Couldn't load files — ${msg}`, "error");
        }
      } finally {
        setBusy(null);
      }
    },
    []
  );

  // ---------- access control ----------

  async function grantAccess() {
    if (!safeIsAddress(friend)) return setMsg("Enter a valid friend address.", "error");
    try {
      setBusy("grant");
      setMsg("Confirm the transaction in MetaMask...", "pending");
      const { contract } = await getContractAndSigner();
      const tx = await contract.grantAccess(ethers.getAddress(friend));
      setMsg("Granting access — waiting for confirmation...", "pending");
      await tx.wait();
      setMsg(`Access granted to ${truncateAddress(friend)}.`, "success");
      await listAccess();
    } catch (err) {
      console.error("GrantAccess error:", err);
      setMsg(`Grant failed — ${extractError(err)}`, "error");
    } finally {
      setBusy(null);
    }
  }

  async function revokeAccess() {
    if (!safeIsAddress(friend)) return setMsg("Enter a valid friend address.", "error");
    try {
      setBusy("revoke");
      setMsg("Confirm the transaction in MetaMask...", "pending");
      const { contract } = await getContractAndSigner();
      const tx = await contract.revokeAccess(ethers.getAddress(friend));
      setMsg("Revoking access — waiting for confirmation...", "pending");
      await tx.wait();
      setMsg(`Access revoked for ${truncateAddress(friend)}.`, "success");
      await listAccess();
    } catch (err) {
      console.error("RevokeAccess error:", err);
      setMsg(`Revoke failed — ${extractError(err)}`, "error");
    } finally {
      setBusy(null);
    }
  }

  const listAccess = useCallback(async () => {
    try {
      setBusy("list");
      const { contract } = await getContractAndSigner();
      const result = await contract.listAccess();
      // result may be array of structs; normalize to { user, granted }
      const normalized = Array.isArray(result)
        ? result.map((r) => {
            // r might be an object or array; try to extract fields safely
            if (r && typeof r === "object") {
              return {
                user: r.user ?? r[0] ?? "",
                granted: Boolean(r.granted ?? r[1]),
              };
            }
            return { user: String(r), granted: true };
          })
        : [];
      setAccessList(normalized);
      if (normalized.length === 0) setMsg("No access entries yet.", "idle");
    } catch (err) {
      console.error("ListAccess error:", err);
      const msg = extractError(err);
      if (String(msg).includes("AccessDenied")) {
        setAccessList([]);
        setMsg("Couldn't load access list — access denied.", "error");
      } else {
        setAccessList([]);
        setMsg(`Couldn't load access list — ${msg}`, "error");
      }
    } finally {
      setBusy(null);
    }
  }, []);

  // ---------- lifecycle ----------

  // Auto-connect check and wallet event handlers
  useEffect(() => {
    if (!window.ethereum) return;

    async function checkExistingConnection() {
      try {
        const provider = await buildProvider();
        const accounts = await provider.send("eth_accounts", []);
        if (accounts.length > 0) {
          setAccount(accounts[0]);
          setNetwork(await provider.getNetwork());
        }
      } catch (err) {
        console.error("Auto-connect check failed:", err);
      }
    }
    checkExistingConnection();

    function handleAccountsChanged(accounts) {
      if (!accounts || accounts.length === 0) {
        disconnectWallet();
      } else {
        setAccount(accounts[0]);
        setMsg(`Active account changed to ${truncateAddress(accounts[0])}.`, "idle");
      }
    }
    function handleChainChanged() {
      // simplest: reload so provider/contract assumptions reset
      window.location.reload();
    }

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      try {
        window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
        window.ethereum.removeListener("chainChanged", handleChainChanged);
      } catch {
        // ignore if provider removed or not present
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Instead of using contract.on (which can create provider filters and cause RPC errors
  // on some providers), use a simple polling loop to refresh files and access list.
  useEffect(() => {
    // clear any existing polling
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }

    if (!account) return;

    // immediate fetch
    getFilesFor(account);
    listAccess();

    // poll every 12 seconds (adjustable)
    pollingRef.current = setInterval(() => {
      // don't overlap calls
      if (!busy) {
        getFilesFor(account).catch((e) => console.error("poll getFilesFor error:", e));
        listAccess().catch((e) => console.error("poll listAccess error:", e));
      }
    }, 12_000);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [account, getFilesFor, listAccess, busy]);

  // ---------- UI ----------

  return (
    <div id="center">
      <span className="eyebrow">Decentralized file vault</span>
      <h1>OpenVault</h1>

      {!account ? (
        <button className="seal" onClick={connectWallet}>
          <span className="dot" />
          Connect wallet
        </button>
      ) : (
        <div className="wallet-row">
          <span className="seal connected" title={account}>
            <span className="dot" />
            {truncateAddress(account)}
          </span>
          {network && (
            <span className="chain-pill">
              {network.name !== "unknown" ? network.name : `chain ${network.chainId}`}
            </span>
          )}
          <button className="ghost small" onClick={switchAccount}>
            Switch account
          </button>
          <button className="ghost small danger" onClick={disconnectWallet}>
            Disconnect
          </button>
        </div>
      )}

      <p className={`status ${status.tone}`}>{status.text}</p>

      <div id="spacer" />

      <div id="next-steps">
        <div id="docs" className="panel">
          <h2>// Files</h2>
          <p className="hint">Encrypted uploads stored on IPFS, indexed on-chain.</p>
          <div className="actions">
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              disabled={!account || busy === "upload"}
            />
            <button
              className="primary"
              onClick={uploadAndStore}
              disabled={!account || busy === "upload"}
            >
              {busy === "upload" ? "Uploading..." : "Upload & store"}
            </button>
            <button onClick={() => getFilesFor(account)} disabled={!account || busy === "files"}>
              View My Files
            </button>
            <button onClick={() => getFilesFor(friend)} disabled={!account || busy === "files"}>
              View Friend's Files
            </button>
          </div>
          <ul className="item-list">
            {files.length === 0 ? (
              <li className="empty">No files yet</li>
            ) : (
              files.map((f, i) => (
                <li key={i}>
                  <a href={f} target="_blank" rel="noopener noreferrer">
                    {f}
                  </a>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="panel">
          <h2>// Manage access</h2>
          <p className="hint">Grant or revoke a wallet's permission to view your files.</p>
          <div className="actions">
            <input
              type="text"
              value={friend}
              onChange={(e) => setFriend(e.target.value.trim())}
              placeholder="Friend's address (0x...)"
              disabled={!account}
            />
            <button className="primary" onClick={grantAccess} disabled={!account || busy === "grant"}>
              {busy === "grant" ? "Granting..." : "Grant"}
            </button>
            <button className="danger" onClick={revokeAccess} disabled={!account || busy === "revoke"}>
              {busy === "revoke" ? "Revoking..." : "Revoke"}
            </button>
            <button onClick={listAccess} disabled={!account || busy === "list"}>
              List access
            </button>
          </div>
          <ul className="item-list">
            {accessList.length === 0 ? (
              <li className="empty">No access entries yet</li>
            ) : (
              accessList.map((a, i) => (
                <li key={i}>
                  <span>{truncateAddress(a.user)}</span>
                  <span className={`pill ${a.granted ? "granted" : "revoked"}`}>
                    {a.granted ? "Granted" : "Revoked"}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default App;
