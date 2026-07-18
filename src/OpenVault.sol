// SPDX-License-Identifier: GPL-3.0
pragma solidity ^0.8.13;

contract OpenVault {
    // 🔑 Struct for access records
    struct Access {
        address user;
        bool granted;
    }

    // 📂 Storage mappings
    mapping(address => string[]) private files;
    mapping(address => mapping(address => bool)) private permissions;
    mapping(address => Access[]) private accessRecords;

    // ⚡ Custom errors (gas-efficient)
    error AccessDenied();
    error NotOwner();

    // 📢 Events for frontend
    event FileStored(address indexed owner, string url);
    event AccessChanged(address indexed owner, address indexed user, bool granted);

    // 🔒 Modifier for ownership checks
    modifier onlyOwner(address _user) {
        if (_user != msg.sender) revert NotOwner();
        _;
    }

    // 📝 Store a file (IPFS URL)
    function storeFile(address _user, string memory url) external onlyOwner(_user) {
        files[_user].push(url);
        emit FileStored(_user, url);
    }

    // ✅ Grant access to another user
    function grantAccess(address user) external {
        permissions[msg.sender][user] = true;
        Access[] storage records = accessRecords[msg.sender];
        bool found = false;

        for (uint i = 0; i < records.length; i++) {
            if (records[i].user == user) {
                records[i].granted = true;
                found = true;
                break;
            }
        }
        if (!found) {
            records.push(Access(user, true));
        }

        emit AccessChanged(msg.sender, user, true);
    }

    // ❌ Revoke access
    function revokeAccess(address user) external {
        permissions[msg.sender][user] = false;
        Access[] storage records = accessRecords[msg.sender];

        for (uint i = 0; i < records.length; i++) {
            if (records[i].user == user) {
                records[i].granted = false;
                break;
            }
        }

        emit AccessChanged(msg.sender, user, false);
    }

    // 📂 Get files (only owner or allowed user)
    function getFiles(address _user) external view returns (string[] memory) {
        if (_user != msg.sender && !permissions[_user][msg.sender]) {
            revert AccessDenied();
        }
        return files[_user];
    }

    // 📜 List all access records
    function listAccess() external view returns (Access[] memory) {
        return accessRecords[msg.sender];
    }
}
