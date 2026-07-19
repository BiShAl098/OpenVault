import { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";
import axios from "axios";
import OpenVaultABI from "./OpenVaultABI.json";
import "./App.css";

const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

// Explicitly tell ethers what network this is instead of letting BrowserProvider
// auto-detect it. On unrecognized custom chains (like Anvil's 31337), ethers v6's
// auto-detection probes for network features — including an ENS registry — and
// throws "network does not support ENS" on every call when that probe fails.
// Passing a static network object skips that probing entirely.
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

// Pull the most useful message out of an ethers/MetaMask error
function extractError(err) {
  return (
    err?.reason ||
    err?.shortMessage ||
    err?.data?.message ||
    err?.info?.error?.message ||
    err?.message ||
    "Unknown error"
  );
}

function App() {
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [friend, setFriend] = useState("");
  const [accessList, setAccessList] = useState([]);
  const [account, setAccount] = useState(null);
  const [network, setNetwork] = useState(null);
  const [status, setStatus] = useState({ text: "", tone: "idle" });
  const [busy, setBusy] = useState(null); // name of the in-flight action, or null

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
      setAccount(accounts[0]);
      const net = await provider.getNetwork();
      setNetwork(net);
      setMsg("Wallet connected.", "success");
    } catch (err) {
      console.error("Wallet connect error:", err);
      setMsg(`Connect failed — ${extractError(err)}`, "error");
    }
  }

  // Force MetaMask's account picker so the user can switch accounts.
  // MetaMask has no direct "switch active account" call — re-requesting
  // permissions is the standard way to reopen the picker.
  async function switchAccount() {
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({
        method: "wallet_requestPermissions",
        params: [{ eth_accounts: {} }],
      });
      const provider = await buildProvider();
      const accounts = await provider.send("eth_requestAccounts", []);
      setAccount(accounts[0]);
      setMsg(`Switched to ${truncateAddress(accounts[0])}.`, "success");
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
  }

  async function getContractAndSigner() {
    if (!window.ethereum) throw new Error("MetaMask isn't installed.");
    const provider = await buildProvider();
    const signer = await provider.getSigner();
    const contract = new ethers.Contract(CONTRACT_ADDRESS, OpenVaultABI.abi, signer);
    return { contract, signer, provider };
  }

  // ---------- files ----------

  async function uploadAndStore() {
    if (!account) return setMsg("Connect your wallet first.", "error");
    if (!selectedFile) return setMsg("Choose a file first.", "error");

    try {
      setBusy("upload");
      setMsg("Uploading to Pinata...", "pending");

      const data = new FormData();
      data.append("file", selectedFile);

      const res = await axios.post(`${BACKEND_URL}/upload`, data);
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
      if (err.response) {
        setMsg(`Upload failed — ${err.response.data?.error || "server error"}.`, "error");
      } else {
        setMsg(`Upload failed — ${extractError(err)}`, "error");
      }
    } finally {
      setBusy(null);
    }
  }

  const getFilesFor = useCallback(async (address) => {
    if (!address || !ethers.isAddress(address)) {
      setMsg("Enter a valid wallet address.", "error");
      return;
    }
    try {
      setBusy("files");
      const { contract } = await getContractAndSigner();
      const result = await contract.getFiles(address);
      setFiles(result);
      if (result.length === 0) {
        setMsg("No files found for that address (or you don't have access).", "idle");
      } else {
        setMsg(`Loaded ${result.length} file(s).`, "success");
      }
    } catch (err) {
      console.error("GetFilesFor error:", err);
      setMsg(`Couldn't load files — ${extractError(err)}`, "error");
    } finally {
      setBusy(null);
    }
  }, []);

  // ---------- access control ----------

  async function grantAccess() {
    if (!ethers.isAddress(friend)) return setMsg("Enter a valid friend address.", "error");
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
    if (!ethers.isAddress(friend)) return setMsg("Enter a valid friend address.", "error");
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
      setAccessList(result);
    } catch (err) {
      console.error("ListAccess error:", err);
      setMsg(`Couldn't load access list — ${extractError(err)}`, "error");
    } finally {
      setBusy(null);
    }
  }, []);

  // ---------- lifecycle ----------

  // Reconnect silently on load if the site already has permission, and react
  // to the user switching or locking accounts from inside MetaMask itself.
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
      if (accounts.length === 0) {
        disconnectWallet();
      } else {
        setAccount(accounts[0]);
        setMsg(`Active account changed to ${truncateAddress(accounts[0])}.`, "idle");
      }
    }
    function handleChainChanged() {
      // Safest option: contract state assumptions can change across chains.
      window.location.reload();
    }

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, []);

  // Listen for on-chain events emitted by the contract itself.
  useEffect(() => {
    if (!window.ethereum || !account) return;
    let contractRef;

    async function setupListeners() {
      const { contract } = await getContractAndSigner();
      contractRef = contract;

      contract.on("FileStored", (owner) => {
        if (owner.toLowerCase() === account.toLowerCase()) getFilesFor(owner);
      });
      contract.on("AccessChanged", (owner) => {
        if (owner.toLowerCase() === account.toLowerCase()) listAccess();
      });
    }
    setupListeners();

    return () => {
      if (contractRef) contractRef.removeAllListeners();
    };
  }, [account, getFilesFor, listAccess]);

  // Load "my" files and access list automatically whenever the active account changes.
  useEffect(() => {
    if (account) {
      getFilesFor(account);
      listAccess();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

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
              onChange={(e) => setSelectedFile(e.target.files[0])}
              disabled={!account || busy === "upload"}
            />
            <button
              className="primary"
              onClick={uploadAndStore}
              disabled={!account || busy === "upload"}
            >
              {busy === "upload" ? "Uploading..." : "Upload & store"}
            </button>
            <button
              onClick={() => getFilesFor(account)}
              disabled={!account || busy === "files"}
            >
              View My Files
            </button>
            <button
              onClick={() => getFilesFor(friend)}
              disabled={!account || busy === "files"}
            >
              View Friend's Files
            </button>
          </div>
          <ul className="item-list">
            {files.length === 0 ? (
              <li className="empty">No files yet</li>
            ) : (
              files.map((f, i) => (
                <li key={i}>
                  <a href={f} target="_blank" rel="noopener noreferrer">{f}</a>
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
            <button
              className="primary"
              onClick={grantAccess}
              disabled={!account || busy === "grant"}
            >
              {busy === "grant" ? "Granting..." : "Grant"}
            </button>
            <button
              className="danger"
              onClick={revokeAccess}
              disabled={!account || busy === "revoke"}
            >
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