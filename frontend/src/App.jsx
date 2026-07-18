import { useState, useEffect } from "react";
import { ethers } from "ethers";
import axios from "axios";
import OpenVaultABI from "./OpenVaultABI.json";

const CONTRACT_ADDRESS = "0x39Dd11C243Ac4Ac259080FA3AEa0167f3C59f37";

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

  async function getContract() {
    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    return new ethers.Contract(CONTRACT_ADDRESS, OpenVaultABI, signer);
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
    const contract = await getContract();
    const tx = await contract.storeFile(await contract.signer.getAddress(), url);
    await tx.wait();
    alert("File uploaded & stored!");
  }

  async function getFiles() {
    const contract = await getContract();
    const result = await contract.getFiles(await contract.signer.getAddress());
    setFiles(result);
  }

  async function grantAccess() {
    const contract = await getContract();
    const tx = await contract.grantAccess(friend);
    await tx.wait();
    alert("Access granted!");
  }

  async function revokeAccess() {
    const contract = await getContract();
    const tx = await contract.revokeAccess(friend);
    await tx.wait();
    alert("Access revoked!");
  }

  async function listAccess() {
    const contract = await getContract();
    const result = await contract.listAccess();
    setAccessList(result);
  }

  useEffect(() => {
    async function setupListeners() {
      if (!window.ethereum) return;
      const contract = await getContract();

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
  }, []);

  return (
    <div>
      <h1>OpenVault dApp</h1>

      {/* Connect Wallet */}
      {!account ? (
        <button onClick={connectWallet}>Connect Wallet</button>
      ) : (
        <p>Connected: {account}</p>
      )}

      {/* File Upload */}
      <input
        type="file"
        onChange={(e) => setSelectedFile(e.target.files[0])}
      />
      <button onClick={uploadAndStore}>Upload & Store</button>

      {/* Get Files */}
      <button onClick={getFiles}>Get Files</button>
      <ul>
        {files.map((f, i) => (
          <li key={i}>
            <a href={f} target="_blank" rel="noopener noreferrer">{f}</a>
          </li>
        ))}
      </ul>

      {/* Access Management */}
      <h2>Manage Access</h2>
      <input
        value={friend}
        onChange={(e) => setFriend(e.target.value)}
        placeholder="Friend's address"
      />
      <button onClick={grantAccess}>Grant Access</button>
      <button onClick={revokeAccess}>Revoke Access</button>
      <button onClick={listAccess}>List Access</button>
      <ul>
        {accessList.map((a, i) => (
          <li key={i}>
            {a.user} → {a.granted ? "✅ Granted" : "❌ Revoked"}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default App;
