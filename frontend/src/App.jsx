import { useState, useEffect } from "react";
import { ethers } from "ethers";
import axios from "axios";
import OpenVaultABI from "./OpenVaultABI.json";
import "./App.css";

const CONTRACT_ADDRESS = "0x39Dd11C243Ac4Ac259080FA3AEa0167f3C59f37";

function truncateAddress(address) {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function App() {
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [friend, setFriend] = useState("");
  const [accessList, setAccessList] = useState([]);
  const [account, setAccount] = useState(null);

  async function connectWallet() {
    if (!window.ethereum) return alert("Install MetaMask!");
    const provider = new ethers.BrowserProvider(window.ethereum);
    const accounts = await provider.send("eth_requestAccounts", []);
    setAccount(accounts[0]);
    alert(`Connected: ${accounts[0]}`);
  }

  // Returns both the contract (connected to the signer) and the signer
  // itself, since ethers v6 Contract instances don't expose `.signer`.
  async function getContractAndSigner() {
    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    const contract = new ethers.Contract(CONTRACT_ADDRESS, OpenVaultABI, signer);
    return { contract, signer };
  }

  async function uploadAndStore() {
    if (!selectedFile) return alert("No file selected!");

    // send file to backend
    const data = new FormData();
    data.append("file", selectedFile);

    const res = await axios.post("http://localhost:5000/upload", data);
    const ipfsHash = res.data.ipfsHash;
    const url = `https://gateway.pinata.cloud/ipfs/${ipfsHash}`;

    // store in contract
    const { contract, signer } = await getContractAndSigner();
    const ownerAddress = await signer.getAddress();
    const tx = await contract.storeFile(ownerAddress, url);
    await tx.wait();
    alert("File uploaded & stored!");
  }

  async function getFiles() {
    const { contract, signer } = await getContractAndSigner();
    const ownerAddress = await signer.getAddress();
    const result = await contract.getFiles(ownerAddress);
    setFiles(result);
  }

  async function grantAccess() {
    const { contract } = await getContractAndSigner();
    const tx = await contract.grantAccess(friend);
    await tx.wait();
    alert("Access granted!");
  }

  async function revokeAccess() {
    const { contract } = await getContractAndSigner();
    const tx = await contract.revokeAccess(friend);
    await tx.wait();
    alert("Access revoked!");
  }

  async function listAccess() {
    const { contract } = await getContractAndSigner();
    const result = await contract.listAccess();
    setAccessList(result);
  }

  useEffect(() => {
    let contractRef;

    async function setupListeners() {
      if (!window.ethereum) return;
      const { contract } = await getContractAndSigner();
      contractRef = contract;

      contract.on("FileStored", (owner, url) => {
        console.log("FileStored:", owner, url);
        getFiles();
      });

      contract.on("AccessChanged", (owner, user, granted) => {
        console.log("AccessChanged:", owner, user, granted);
        listAccess();
      });
    }
    setupListeners();

    // Clean up listeners on unmount (important under React StrictMode,
    // which mounts/unmounts effects twice in development).
    return () => {
      if (contractRef) {
        contractRef.removeAllListeners("FileStored");
        contractRef.removeAllListeners("AccessChanged");
      }
    };
  }, []);

  return (
    <div id="center">
      <span className="eyebrow">Decentralized file vault</span>
      <h1>OpenVault</h1>

      {/* Connect Wallet */}
      {!account ? (
        <button className="seal" onClick={connectWallet}>
          <span className="dot" />
          Connect wallet
        </button>
      ) : (
        <span className="seal connected" title={account}>
          <span className="dot" />
          {truncateAddress(account)}
        </span>
      )}

      <div id="spacer" />

      <div id="next-steps">
        {/* File Upload / Files */}
        <div id="docs" className="panel">
          <h2>Files</h2>
          <p className="hint">Encrypted uploads stored on IPFS, indexed on-chain.</p>
          <div className="actions">
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files[0])}
            />
            <button className="primary" onClick={uploadAndStore}>Upload & store</button>
            <button onClick={getFiles}>Get files</button>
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

        {/* Access Management */}
        <div className="panel">
          <h2>Manage access</h2>
          <p className="hint">Grant or revoke a wallet's permission to view your files.</p>
          <div className="actions">
            <input
              type="text"
              value={friend}
              onChange={(e) => setFriend(e.target.value)}
              placeholder="Friend's address"
            />
            <button className="primary" onClick={grantAccess}>Grant</button>
            <button className="danger" onClick={revokeAccess}>Revoke</button>
            <button onClick={listAccess}>List access</button>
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

      <div className="ticks" />
    </div>
  );
}

export default App;