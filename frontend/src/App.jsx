import { useState } from "react";
import { ethers } from "ethers";
import OpenVaultABI from "./OpenVaultABI.json";

const CONTRACT_ADDRESS = "0x39dD11C243Ac4Ac250980FA3AEa016f73C509f37";

function App() {
  const [files, setFiles] = useState([]);
  const [input, setInput] = useState("");
  const [friend, setFriend] = useState("");
  const [accessList, setAccessList] = useState([]);

  async function getContract() {
    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    return new ethers.Contract(CONTRACT_ADDRESS, OpenVaultABI, signer);
  }

  async function storeFile() {
    if (!window.ethereum) return alert("Install MetaMask!");
    const contract = await getContract();
    const tx = await contract.storeFile(await contract.signer.getAddress(), input);
    await tx.wait();
    alert("File stored!");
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

  return (
    <div>
      <h1>OpenVault dApp</h1>

      {/* Store and Get Files */}
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Enter IPFS link"
      />
      <button onClick={storeFile}>Store File</button>
      <button onClick={getFiles}>Get Files</button>
      <ul>
        {files.map((f, i) => (
          <li key={i}>{f}</li>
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
